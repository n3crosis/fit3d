#!/usr/bin/env node
/**
 * Core & Bench Stations Drive GLB Processing Pipeline (Wave 1: `eq-core-stations`)
 *
 * Builds 10 commercial Technogym glTF 2.0 `.glb` assets under `public/models/equipment/`
 * with floor grounding `Y = 0.000 m`, athlete facing `+Z`, and split articulated moving parts
 * whose local origin `(0, 0, 0)` is baked strictly at the exact mechanical pivot axis:
 *
 *   1. cs_preacher_bench.glb       <- Scott Bench.glb (static EZ-bar & plates stripped; seat & 45° pad calibrated)
 *   2. cs_roman_chair.glb          <- Lower Back Bench.glb (45° Roman chair / hyperextension bench)
 *   3. cs_ghd_bench.glb            <- GHD Bench.glb (Glute-Ham Developer bench)
 *   4. cs_ab_crunch_frame.glb      <- Artis Total Abdominal.glb (static chassis, seat, shin roller, lumbar pad, stack)
 *      cs_ab_crunch_arm.glb        <- Artis Total Abdominal.glb (pivoting upper crunch harness + shoulder pad + handles)
 *   5. cs_rotary_torso_frame.glb   <- Artis Rotary Torso.glb (static chassis, footrest, anchored upper chest/arm pads, stack)
 *      cs_rotary_torso_seat.glb    <- Artis Rotary Torso.glb (pivoting lower seat + knee bolsters rotating around Y axis)
 *   6. cs_lower_back_frame.glb     <- Artis Lower Back.glb (static chassis, seat, pelvic pad, footrest, stack)
 *      cs_lower_back_arm.glb       <- Artis Lower Back.glb (pivoting padded rear backrest roller arm)
 *   7. cs_utility_bench.glb        <- Vertical Bench.glb (upright 80° utility bench; barbell/plates/uprights stripped)
 *   8. (Bench Dip Station reuses existing `bench_flat.glb` transversely — zero new GLB needed!)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import {
  loadGlbDoc,
  cloneDoc,
  explodeDocComponents,
  mergePartsByMaterial,
  transformDoc,
  simplifyDocGeometry,
  compressDocImages,
  saveGlbDoc,
  computeBounds,
  computeDocBounds,
} from './glb_toolkit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public/models/equipment');
const SCRATCH_BASE =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch';
const PROBE_DIR = process.env.SCOUT_PROBE_DIR || path.join(SCRATCH_BASE, 'scout_probe');
const RAW_DIR = process.env.DRIVE_RAW_DIR || path.join(SCRATCH_BASE, 'drive_raw');

const DEG = Math.PI / 180;
const fmt = (n) => Number(n.toFixed(4));
const fmtArr = (a) => `[${a.map((x) => x.toFixed(3)).join(', ')}]`;

function resolveSource(filename) {
  const candidates = [path.join(PROBE_DIR, filename), path.join(RAW_DIR, filename)];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) return fp;
  }
  throw new Error(`Source GLB not found in scout_probe/ or drive_raw/: ${filename}`);
}

function applyMatrixToPart(part, mat4) {
  const pos = part.positions;
  const norm = part.normals;
  const nMat = new THREE.Matrix3().getNormalMatrix(mat4);
  const v = new THREE.Vector3();
  const vc = pos.length / 3;
  for (let i = 0; i < vc; i++) {
    v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(mat4);
    pos[i * 3] = v.x;
    pos[i * 3 + 1] = v.y;
    pos[i * 3 + 2] = v.z;
    if (norm) {
      v.set(norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]).applyMatrix3(nMat).normalize();
      norm[i * 3] = v.x;
      norm[i * 3 + 1] = v.y;
      norm[i * 3 + 2] = v.z;
    }
  }
  part.bounds = computeBounds(pos);
}

function makePivotRotXMatrix(pivotY, pivotZ, angleRad) {
  const m1 = new THREE.Matrix4().makeTranslation(0, -pivotY, -pivotZ);
  const mr = new THREE.Matrix4().makeRotationX(angleRad);
  const m2 = new THREE.Matrix4().makeTranslation(0, pivotY, pivotZ);
  return m2.multiply(mr).multiply(m1);
}

function makeScaleYAroundMatrix(anchorY, scaleY) {
  const m1 = new THREE.Matrix4().makeTranslation(0, -anchorY, 0);
  const ms = new THREE.Matrix4().makeScale(1, scaleY, 1);
  const m2 = new THREE.Matrix4().makeTranslation(0, anchorY, 0);
  return m2.multiply(ms).multiply(m1);
}

function transformPoint(pt, { preTranslate = [0, 0, 0], rotateY = 0, scale = 1, translate = [0, 0, 0] }) {
  const sx = Array.isArray(scale) ? scale[0] : scale;
  const sy = Array.isArray(scale) ? scale[1] : scale;
  const sz = Array.isArray(scale) ? scale[2] : scale;
  const v = new THREE.Vector3(pt[0] + preTranslate[0], pt[1] + preTranslate[1], pt[2] + preTranslate[2]);
  v.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotateY);
  v.set(v.x * sx + translate[0], v.y * sy + translate[1], v.z * sz + translate[2]);
  return [v.x, v.y, v.z];
}

function makeBoxPart(min, max, materialIndex, name, { forceProtect = true } = {}) {
  const sx = max[0] - min[0];
  const sy = max[1] - min[1];
  const sz = max[2] - min[2];
  const cx = (min[0] + max[0]) * 0.5;
  const cy = (min[1] + max[1]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  const geom = new THREE.BoxGeometry(sx, sy, sz);
  geom.translate(cx, cy, cz);
  const posAttr = geom.getAttribute('position');
  const normAttr = geom.getAttribute('normal');
  const idxAttr = geom.getIndex();
  const positions = new Float32Array(posAttr.array);
  const normals = normAttr ? new Float32Array(normAttr.array) : null;
  const indices = idxAttr ? new Uint32Array(idxAttr.array) : new Uint32Array(posAttr.count).map((_, i) => i);
  geom.dispose();
  return {
    name,
    nodeIndex: -1,
    materialIndex,
    positions,
    normals,
    uvs: null,
    indices,
    bounds: computeBounds(positions),
    forceProtect,
  };
}

function makeGeometryPart(geom, materialIndex, name, { forceProtect = true } = {}) {
  const posAttr = geom.getAttribute('position');
  const normAttr = geom.getAttribute('normal');
  const idxAttr = geom.getIndex();
  const positions = new Float32Array(posAttr.array);
  const normals = normAttr ? new Float32Array(normAttr.array) : null;
  let indices;
  if (idxAttr) {
    indices = new Uint32Array(idxAttr.array);
  } else {
    indices = new Uint32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) indices[i] = i;
  }
  geom.dispose();
  return {
    name,
    nodeIndex: -1,
    materialIndex,
    positions,
    normals,
    uvs: null,
    indices,
    bounds: computeBounds(positions),
    forceProtect,
  };
}

function makeTubePart(pointsArr, radius, tubularSegs, radialSegs, materialIndex, name) {
  const curve = new THREE.CatmullRomCurve3(pointsArr.map((p) => new THREE.Vector3(...p)));
  const geom = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
  return makeGeometryPart(geom, materialIndex, name, { forceProtect: true });
}

function makeGripCylPart(center, radius, length, axis, materialIndex, name) {
  const geom = new THREE.CylinderGeometry(radius, radius, length, 16);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...axis).normalize());
  geom.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
  geom.translate(center[0], center[1], center[2]);
  return makeGeometryPart(geom, materialIndex, name, { forceProtect: true });
}

/**
 * Component-aware simplification BEFORE merging by material (matching `build_eq_machinery.mjs`):
 *   - Drops tiny CAD fasteners/nuts/bolts that bloat triangle budgets
 *   - Protects structural steel tubes/rails/beams so Meshopt never collapses thin supports
 *   - Simplifies dense meshes proportionally to stay well inside strict KB budgets
 */
function finalizeAndSave(
  doc,
  filename,
  {
    targetTris = 6200,
    protectTris = 260,
    beamProtectTris = 0,
    protectMinDim = 0.16,
    dropTinyDim = 0.032,
    error = 0.022,
    maxDim = 256,
    jpegQuality = 74,
    creaseDeg = 48,
    alreadyExploded = false,
  } = {}
) {
  const work = alreadyExploded ? doc : explodeDocComponents(doc, 2e-4);

  const hasTexture = (mat) =>
    Boolean(
      mat?.pbrMetallicRoughness?.baseColorTexture ||
        mat?.pbrMetallicRoughness?.metallicRoughnessTexture ||
        mat?.normalTexture ||
        mat?.occlusionTexture ||
        mat?.emissiveTexture
    );

  const kept = [];
  for (const part of work.parts) {
    const mat = work.materials[part.materialIndex];
    const isTex = hasTexture(mat);
    const maxExtent = Math.max(part.bounds.size[0], part.bounds.size[1], part.bounds.size[2]);
    const tris = part.indices.length / 3;
    if (!part.forceProtect && !isTex && dropTinyDim > 0 && maxExtent < dropTinyDim && tris >= 16) {
      continue;
    }
    if (!isTex) part.uvs = null;
    kept.push(part);
  }

  const protectedParts = [];
  const simplifiableParts = [];
  let protectedTriCount = 0;
  let simplifiableTriCount = 0;
  for (const p of kept) {
    const t = p.indices.length / 3;
    const dims = [...p.bounds.size].sort((a, b) => b - a);
    const maxExtent = dims[0];
    const midExtent = dims[1];
    const isStructuralBeam = beamProtectTris > 0 && maxExtent >= 0.25 && midExtent <= 0.80 && t <= beamProtectTris;
    if (p.forceProtect || (t <= protectTris && maxExtent >= protectMinDim) || isStructuralBeam) {
      protectedParts.push(p);
      protectedTriCount += t;
    } else {
      simplifiableParts.push(p);
      simplifiableTriCount += t;
    }
  }

  const denseBudget = Math.max(320, targetTris - protectedTriCount);
  let simplifiedDenseParts = simplifiableParts;
  if (simplifiableParts.length > 0 && simplifiableTriCount > denseBudget) {
    const denseDoc = mergePartsByMaterial({ ...work, parts: simplifiableParts });
    simplifyDocGeometry(denseDoc, {
      targetTris: denseBudget,
      error,
      creaseDeg,
      stripUnusedUvs: true,
    });
    simplifiedDenseParts = denseDoc.parts;
  }

  const combined = { ...work, parts: [...protectedParts, ...simplifiedDenseParts] };
  const merged = mergePartsByMaterial(combined);
  compressDocImages(merged, { maxDim, jpegQuality });
  const outPath = path.join(OUT_DIR, filename);
  const res = saveGlbDoc(merged, outPath);
  console.log(
    `  SAVED ${filename.padEnd(28)} | ${String(res.kb).padStart(5)} KB | ${String(res.tris).padStart(5)} tris | ${res.parts} mats | ${res.images} imgs | min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)}`
  );
  return res;
}

// ============================================================================
// 1. PREACHER / SCOTT CURL BENCH (`cs_preacher_bench.glb` <- `scott_bench.glb`)
// ============================================================================
function buildPreacherBenchAsset() {
  console.log('\n[1/7] Building cs_preacher_bench.glb from scott_bench.glb ...');
  const raw = loadGlbDoc(resolveSource('scott_bench.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Strip 100% of static racked EZ-bar (mat=6), bumper plates (mat=3, mat=5),
  // and sleeves/collars/plate-inserts (mat=1 with |cx| > 0.40).
  // Keep rubber catch saddles (`node_1_c0`, `node_1_c17` at |cx| = 0.32), tubular frame (mat=0),
  // seat + 45° preacher arm pad (mat=2), and rubber floor feet (mat=4).
  const kept = [];
  let stripped = 0;
  for (const p of exp.parts) {
    const cx = Math.abs(p.bounds.center[0]);
    const isStaticBarOrPlate =
      p.materialIndex === 3 ||
      p.materialIndex === 5 ||
      p.materialIndex === 6 ||
      (p.materialIndex === 1 && cx > 0.40);
    if (isStaticBarOrPlate) {
      stripped++;
      continue;
    }
    kept.push(p);
  }
  console.log(`  Stripped ${stripped} static EZ-bar/plate/collar components, kept ${kept.length} bench components`);

  // Ergonomic calibration for 1.75 m HumanBodyRig:
  //   - Keep 45° preacher pad (`node_2_c1`) at full real-world height (crest Y = 0.960 m, bottom lip Y = 0.551 m,
  //     exact 45° slope from Z=-0.04 to Z=+0.27) so seated armpits clear the crest cleanly and triceps rest flush!
  //   - Lower adjustable seat cushion (`node_2_c0`) along its diagonal telescoping seat tube (`node_0_c3`)
  //     by (0, -0.068, +0.036) so seat top sits at ~0.50 m (front lip 0.481 m, flat feet on floor Y = 0.000 m!)
  //     and trim the diagonal seat tube `node_0_c3` cleanly under the seat so it never pokes through.
  const seatShiftMat = new THREE.Matrix4().makeTranslation(0, -0.030, 0.016);
  const postTrimMat = makeScaleYAroundMatrix(0.248, 0.86);

  for (const p of kept) {
    const b = p.bounds;
    // Seat cushion (`node_2_c0`: mat=2, maxZ < -0.15)
    if (p.materialIndex === 2 && b.max[2] < -0.15) {
      applyMatrixToPart(p, seatShiftMat);
    }
    // Diagonal seat support post (`node_0_c3`: mat=0, minY > 0.20, maxY < 0.55, maxZ < -0.10)
    if (p.materialIndex === 0 && b.min[1] > 0.20 && b.max[1] < 0.55 && b.max[2] < -0.10) {
      applyMatrixToPart(p, postTrimMat);
    }
  }

  // Translate Z by +0.16 so athlete seated pelvis sits near Z = -0.14 (centered nicely on camera target Z ≈ 0)
  const dz = 0.16;
  const cleanDoc = cloneDoc(raw, kept);
  transformDoc(cleanDoc, { groundY: 0, translate: [0, 0, dz] });

  // Measure exact calibrated seat & preacher pad geometry after transform
  const seatPart = cleanDoc.parts.find((p) => p.materialIndex === 2 && p.bounds.max[2] < 0.05);
  const padPart = cleanDoc.parts.find((p) => p.materialIndex === 2 && p.bounds.max[2] > 0.10);

  const res = finalizeAndSave(cleanDoc, 'cs_preacher_bench.glb', {
    targetTris: 4200,
    protectTris: 850,
    dropTinyDim: 0.012,
    error: 0.018,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
  });

  return {
    res,
    meta: {
      seatTopY: fmt(seatPart.bounds.max[1] - 0.022), // center seat surface height (rear lip slightly contoured)
      seatFrontLipY: fmt(seatPart.bounds.min[1] + 0.090),
      seatZRange: [fmt(seatPart.bounds.min[2]), fmt(seatPart.bounds.max[2])],
      seatCenterZ: fmt(seatPart.bounds.center[2]),
      padTopCrest: [0, fmt(padPart.bounds.max[1]), fmt(padPart.bounds.min[2] + 0.095)],
      padBottomEdge: [0, fmt(padPart.bounds.min[1] + 0.095), fmt(padPart.bounds.max[2])],
      padHalfWidth: fmt(padPart.bounds.max[0]),
      padSlopeDeg: 45.0,
      padSurfaceNormal: [0, fmt(Math.SQRT1_2), fmt(Math.SQRT1_2)],
      catchBarPos: [0, 0.487, fmt(0.282 + dz)],
    },
  };
}

// ============================================================================
// 2. 45° ROMAN CHAIR / HYPEREXTENSION (`cs_roman_chair.glb` <- `lower_back_bench.glb`)
// ============================================================================
function buildRomanChairAsset() {
  console.log('\n[2/7] Building cs_roman_chair.glb from lower_back_bench.glb (strict 1:1 scale=1.0 + chrome rail pin slide) ...');
  const raw = loadGlbDoc(resolveSource('lower_back_bench.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Strict 1:1 real-world scale (`scale = 1.0`, ZERO frame squashing!):
  // Slide the adjustable upper hip-pad carriage (`node_1_c0/c1` pads, `node_0_c1/c2` mount yoke,
  // `node_3_c0/c1` front side handles) DOWN 2 pin notches along the real 45° chrome telescoping post
  // (`node_4_c0`: Δy = -0.092 m, Δz = -0.092 m) so hip pad crest sits at Y = 0.734 m (exact 1.71 m leg fit!).
  const hipSlideMat = new THREE.Matrix4().makeTranslation(0, -0.092, -0.092);
  for (const p of exp.parts) {
    const b = p.bounds;
    const isUpperCarriage =
      p.materialIndex === 4 ||
      (p.materialIndex === 1 && b.center[2] > 0.05) ||
      (p.materialIndex === 0 && b.min[1] > 0.55 && b.center[2] > 0.15) ||
      (p.materialIndex === 3 && b.min[1] > 0.60 && b.center[2] > 0.25);
    if (isUpperCarriage) {
      applyMatrixToPart(p, hipSlideMat);
    }
  }

  const dz = 0.05;
  const doc = cloneDoc(raw, exp.parts);
  transformDoc(doc, { scale: 1.0, groundY: 0, translate: [0, 0, dz] });

  // Measure exact transformed pad, roller, and footplate bounds
  const hipPad = doc.parts.find((p) => p.materialIndex === 1 && p.bounds.center[2] > 0.05 && p.bounds.center[0] > 0);
  const ankleRoller = doc.parts.find((p) => p.materialIndex === 1 && p.bounds.center[2] < -0.10 && p.bounds.center[0] > 0);
  const footplate = doc.parts.find((p) => p.materialIndex === 3 && p.bounds.center[2] < -0.10);

  const res = finalizeAndSave(doc, 'cs_roman_chair.glb', {
    targetTris: 3600,
    protectTris: 260,
    dropTinyDim: 0.014,
    error: 0.024,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    res,
    meta: {
      hipPadBounds: {
        xMin: fmt(-hipPad.bounds.max[0]),
        xMax: fmt(hipPad.bounds.max[0]),
        yMin: fmt(hipPad.bounds.min[1]),
        yMax: fmt(hipPad.bounds.max[1]),
        zMin: fmt(hipPad.bounds.min[2]),
        zMax: fmt(hipPad.bounds.max[2]),
      },
      hipPadCrest: [0, fmt(hipPad.bounds.max[1]), fmt(hipPad.bounds.max[2] - 0.045)],
      hipPadSurfaceNormal: [0, fmt(Math.cos(42 * DEG)), fmt(-Math.sin(42 * DEG))],
      ankleRollerCenter: [0, fmt(ankleRoller.bounds.center[1]), fmt(ankleRoller.bounds.center[2])],
      ankleRollerRadius: fmt((ankleRoller.bounds.size[1] + ankleRoller.bounds.size[2]) * 0.25),
      footplateCenter: [0, fmt(footplate.bounds.center[1]), fmt(footplate.bounds.center[2])],
      benchAngleDeg: 45.0,
    },
  };
}

// ============================================================================
// 3. GLUTE-HAM DEVELOPER (GHD) BENCH (`cs_ghd_bench.glb` <- `ghd_bench.glb`)
// ============================================================================
function buildGhdBenchAsset() {
  console.log('\n[3/7] Building cs_ghd_bench.glb from ghd_bench.glb (strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSource('ghd_bench.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Strict 1:1 real-world Technogym GHD scale (`scale = 1.0`, ZERO squashing!):
  //   - Circular thigh bolsters stay 100% circular (`bolsterTopY = 1.243 m`, `r = 0.140 m`)
  //   - Open ankle-clamp roller gap widens cleanly to 89 mm (`Y = 1.066..1.155 m`, ZERO shin piercing!)
  //   - Rear footplate at `Z = -0.477 m` matches our 1.71 m HumanBodyRig shin+sole (`0.463 m`) within 6 mm!
  const doc = cloneDoc(raw, exp.parts);
  transformDoc(doc, { scale: 1.0, groundY: 0, translate: [0, 0, 0] });

  const bolster = doc.parts.find((p) => p.materialIndex === 10 && p.bounds.center[2] > 0.12 && p.bounds.center[0] > 0);
  const kneePad = doc.parts.find((p) => p.materialIndex === 10 && Math.abs(p.bounds.center[2]) < 0.08);
  const lowerRoller = doc.parts.find((p) => p.materialIndex === 10 && p.bounds.center[2] < -0.15 && p.bounds.center[1] < 1.08 && p.bounds.center[0] > 0);
  const upperRoller = doc.parts.find((p) => p.materialIndex === 10 && p.bounds.center[2] < -0.15 && p.bounds.center[1] > 1.12 && p.bounds.center[0] > 0);
  const footplate = doc.parts.find((p) => p.materialIndex === 0 && p.bounds.center[2] < -0.42 && p.bounds.min[1] > 0.85);

  const res = finalizeAndSave(doc, 'cs_ghd_bench.glb', {
    targetTris: 4600,
    protectTris: 260,
    dropTinyDim: 0.032,
    error: 0.028,
    maxDim: 192,
    jpegQuality: 70,
    alreadyExploded: true,
  });

  return {
    res,
    meta: {
      bolsterCenter: [0, fmt(bolster.bounds.center[1]), fmt(bolster.bounds.center[2])],
      bolsterTopY: fmt(bolster.bounds.max[1]),
      bolsterRadius: fmt(bolster.bounds.size[1] * 0.5),
      bolsterHalfWidth: fmt(bolster.bounds.max[0]),
      kneePadTopY: fmt(kneePad.bounds.max[1]),
      kneePadZRange: [fmt(kneePad.bounds.min[2]), fmt(kneePad.bounds.max[2])],
      ankleClampCenter: [
        0,
        fmt((lowerRoller.bounds.max[1] + upperRoller.bounds.min[1]) * 0.5),
        fmt((lowerRoller.bounds.center[2] + upperRoller.bounds.center[2]) * 0.5),
      ],
      ankleLowerRollerY: fmt(lowerRoller.bounds.center[1]),
      ankleUpperRollerY: fmt(upperRoller.bounds.center[1]),
      footplateFrontZ: fmt(footplate.bounds.max[2]),
    },
  };
}

// ============================================================================
// 4. ABDOMINAL CRUNCH MACHINE (`cs_ab_crunch_frame.glb` + `cs_ab_crunch_arm.glb`)
// ============================================================================
function buildAbCrunchAssets() {
  console.log('\n[4/7] Building cs_ab_crunch_frame.glb + cs_ab_crunch_arm.glb from ab_crunch_sel700.glb (strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSource('ab_crunch_sel700.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isArmPart = (p) => {
    const b = p.bounds;
    return (
      (b.center[1] > 0.85 && b.center[2] < -0.50 && b.min[0] > -0.10) ||
      (p.materialIndex === 3 && b.center[1] > 0.72 && b.center[2] < -0.30 && b.max[0] < 0.08 && b.min[0] > -0.25) ||
      ((p.materialIndex === 4 || p.materialIndex === 10) && b.center[1] > 0.70 && b.center[1] < 0.85 && b.max[1] > 0.90 && b.min[0] > 0.02)
    );
  };

  const armParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isArmPart(p)) armParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, arm=${armParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const seatCenterXRaw = 0.244;
  const preTranslate = [-seatCenterXRaw, 0, 0];
  const dz = 0.080;

  transformDoc(frameDoc, { preTranslate, scale: 1.0 });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const abFootMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CS_AbCrunchFootplate',
    pbrMetallicRoughness: { baseColorFactor: [0.04, 0.042, 0.048, 1.0], metallicFactor: 0.15, roughnessFactor: 0.75 },
  });
  let footTagged = 0;
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    if (p.materialIndex === 1 && b.center[2] > 0.45 && b.center[1] > 0.18 && b.center[1] < 0.34 && b.size[0] > 0.35) {
      p.materialIndex = abFootMatIdx;
      p.forceProtect = true;
      footTagged++;
    }
  }
  console.log(`  Tagged ${footTagged} Sel700 ab crunch footplate part as dedicated mat_${abFootMatIdx}`);

  const pivotRaw = [seatCenterXRaw, 0.702, -0.237];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: 1.0, translate: [0, dy, dz] });

  const restPreRotX = 54 * DEG;
  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    rotateX: restPreRotX,
    scale: 1.0,
  });

  const rotXPoint = (loc, ang) => {
    const c = Math.cos(ang), sn = Math.sin(ang);
    return [loc[0], loc[1] * c - loc[2] * sn, loc[1] * sn + loc[2] * c];
  };

  const abGripMatIdx = armDoc.materials.length;
  armDoc.materials.push({
    name: 'CS_AbCrunchHandleGrip',
    pbrMetallicRoughness: { baseColorFactor: [0.045, 0.048, 0.055, 1.0], metallicFactor: 0.08, roughnessFactor: 0.78 },
  });
  const handleRestLocalL = [0.245, 0.595, 0.485];
  const handleRestLocalR = [-0.245, 0.595, 0.485];
  const handleAxis = [0, 0.94, -0.34];
  const handleLen = 0.145;
  for (const [side, sgn] of [['L', 1], ['R', -1]]) {
    armDoc.parts.push(
      makeTubePart(
        [
          [sgn * 0.205, 0.415, -0.025],
          [sgn * 0.242, 0.515, 0.120],
          [sgn * 0.248, 0.570, 0.325],
          [sgn * 0.245, 0.640, 0.462],
        ],
        0.0145,
        16,
        10,
        3,
        `ab_crunch_horn_${side}`
      ),
      makeGripCylPart(
        [sgn * handleRestLocalL[0], handleRestLocalL[1], handleRestLocalL[2]],
        0.0175,
        handleLen,
        handleAxis,
        abGripMatIdx,
        `ab_crunch_grip_${side}`
      ),
      makeGripCylPart(
        [sgn * handleRestLocalL[0], handleRestLocalL[1] + 0.070, handleRestLocalL[2] - 0.025],
        0.0195,
        0.014,
        handleAxis,
        7,
        `ab_crunch_cap_top_${side}`
      ),
      makeGripCylPart(
        [sgn * handleRestLocalL[0], handleRestLocalL[1] - 0.070, handleRestLocalL[2] + 0.025],
        0.0195,
        0.014,
        handleAxis,
        7,
        `ab_crunch_cap_bot_${side}`
      )
    );
  }

  const rawUpperPadRel = [0, 0.925 - pivotRaw[1], -0.593 - pivotRaw[2]];
  const upperPadRestLocal = rotXPoint(rawUpperPadRel, restPreRotX);
  const handleWorldL = handleRestLocalL.map((v, i) => v + pivotPos[i]);
  const handleWorldR = handleRestLocalR.map((v, i) => v + pivotPos[i]);

  const seatPad = frameDoc.parts.find((p) => p.materialIndex === 4 && p.bounds.center[2] > -0.10);
  const lumbarPad = frameDoc.parts.find((p) => p.materialIndex === 4 && p.bounds.center[2] < -0.15);
  const footplate = frameDoc.parts.find((p) => p.materialIndex === abFootMatIdx);

  const fRes = finalizeAndSave(frameDoc, 'cs_ab_crunch_frame.glb', {
    targetTris: 5600,
    protectTris: 140,
    beamProtectTris: 260,
    dropTinyDim: 0.036,
    error: 0.032,
    maxDim: 160,
    jpegQuality: 68,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'cs_ab_crunch_arm.glb', {
    targetTris: 2500,
    protectTris: 280,
    dropTinyDim: 0.016,
    error: 0.022,
    maxDim: 160,
    jpegQuality: 70,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      seatTopY: fmt(seatPad ? seatPad.bounds.max[1] : 0.548),
      seatCenterZ: fmt(seatPad ? seatPad.bounds.center[2] : 0.0),
      lumbarPadCenter: lumbarPad ? lumbarPad.bounds.center.map(fmt) : [0, 0.655, -0.318],
      footrestCenter: footplate ? footplate.bounds.center.map(fmt) : [0, 0.255, 0.604],
      shinRollerCenter: [0, 0.255, 0.604],
      shinRollerRadius: 0.05,
      handleRestWorldL: handleWorldL.map(fmt),
      handleRestWorldR: handleWorldR.map(fmt),
      handleRestLocalL: handleRestLocalL.map(fmt),
      handleRestLocalR: handleRestLocalR.map(fmt),
      upperPadRestLocal: upperPadRestLocal.map(fmt),
      crunchRotRangeDeg: [-4, 34],
      gripMatName: `mat_${abGripMatIdx}`,
      footplateMatName: `mat_${abFootMatIdx}`,
    },
  };
}

// ============================================================================
// 5. ROTARY TORSO MACHINE (`cs_rotary_torso_frame.glb` + `cs_rotary_torso_seat.glb`)
// ============================================================================
function buildRotaryTorsoAssets() {
  console.log('\n[5/7] Building cs_rotary_torso_frame.glb + cs_rotary_torso_seat.glb from rotary_torso_sel900.glb (strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSource('rotary_torso_sel900.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isUpperCarriage = (p) => {
    const b = p.bounds;
    return (
      b.min[0] > -0.02 && (
        b.center[1] > 0.85 ||
        (b.center[1] > 0.50 && b.center[2] < -0.30) ||
        (p.materialIndex === 0 && b.center[2] < -0.30 && b.min[1] > 0.21 && b.max[1] > 0.60)
      )
    );
  };

  const carriageParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isUpperCarriage(p)) carriageParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, rotatingUpperCarriage=${carriageParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const carriageDoc = cloneDoc(raw, carriageParts);

  const pivotXRaw = 0.283;
  const pivotZRaw = -0.270;
  const preTranslate = [-pivotXRaw, 0, -pivotZRaw];

  transformDoc(frameDoc, { preTranslate, scale: 1.0 });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, 0] });

  const kneeMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CS_RotaryKneePommel',
    pbrMetallicRoughness: { baseColorFactor: [0.04, 0.042, 0.048, 1.0], metallicFactor: 0.08, roughnessFactor: 0.82 },
  });
  const footMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CS_RotaryFootrest',
    pbrMetallicRoughness: { baseColorFactor: [0.045, 0.048, 0.052, 1.0], metallicFactor: 0.14, roughnessFactor: 0.76 },
  });
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    if (p.materialIndex === 2 && b.size[0] > 0.14 && b.center[1] > 0.50 && b.center[1] < 0.68 && b.center[2] > 0.40 && b.center[2] < 0.60) {
      p.materialIndex = kneeMatIdx;
      p.forceProtect = true;
    } else if (p.materialIndex === 2 && b.size[0] > 0.35 && b.center[1] > 0.12 && b.center[1] < 0.24 && b.center[2] > 0.60) {
      p.materialIndex = footMatIdx;
      p.forceProtect = true;
    }
  }

  transformDoc(carriageDoc, { preTranslate, scale: 1.0, translate: [0, dy, 0] });

  // Pitch upper curved shoulder-handle yoke +14° forward around its real hinge `(Y=0.984, Z=-0.276)`
  // and add sleek ergonomic front vertical grab handles sprouting cleanly from the front tips (`[±0.16, 1.32, +0.14]`)
  // forward to `[±0.220, 1.215, +0.340]` (dedicated `mat_12`!) so BOTH hands grip comfortably at ~95° elbow bend!
  const handlePivotMat = makePivotRotXMatrix(0.984 + dy, -0.546 - pivotZRaw, 14 * DEG);
  const rotaryGripMatIdx = carriageDoc.materials.length;
  carriageDoc.materials.push({
    name: 'CS_RotaryHandleGrip',
    pbrMetallicRoughness: { baseColorFactor: [0.05, 0.054, 0.06, 1.0], metallicFactor: 0.10, roughnessFactor: 0.76 },
  });
  for (const p of carriageDoc.parts) {
    const b = p.bounds;
    if (b.min[1] > 1.02 || (p.materialIndex === 2 && b.center[1] > 1.02)) {
      applyMatrixToPart(p, handlePivotMat);
    }
  }
  const handleLocalL = [0.220, 1.235, 0.435];
  const handleLocalR = [-0.220, 1.235, 0.435];
  const rotaryGripAxis = [0, 0.96, -0.28];
  for (const [side, sgn] of [['L', 1], ['R', -1]]) {
    carriageDoc.parts.push(
      makeTubePart(
        [
          [sgn * 0.160, 1.315, 0.110],
          [sgn * 0.205, 1.320, 0.280],
          [sgn * 0.220, 1.300, 0.415],
        ],
        0.015,
        12,
        10,
        0,
        `rotary_grip_arm_${side}`
      ),
      makeGripCylPart(
        [sgn * handleLocalL[0], handleLocalL[1], handleLocalL[2]],
        0.018,
        0.145,
        rotaryGripAxis,
        rotaryGripMatIdx,
        `rotary_grip_sleeve_${side}`
      ),
      makeGripCylPart(
        [sgn * handleLocalL[0], handleLocalL[1] + 0.072, handleLocalL[2] - 0.021],
        0.020,
        0.014,
        rotaryGripAxis,
        4,
        `rotary_grip_cap_top_${side}`
      ),
      makeGripCylPart(
        [sgn * handleLocalL[0], handleLocalL[1] - 0.072, handleLocalL[2] + 0.021],
        0.020,
        0.014,
        rotaryGripAxis,
        4,
        `rotary_grip_cap_bot_${side}`
      )
    );
  }

  const seatPad = frameDoc.parts.find((p) => p.materialIndex === 6);
  const kneePad = frameDoc.parts.find((p) => p.materialIndex === kneeMatIdx);
  const footPad = frameDoc.parts.find((p) => p.materialIndex === footMatIdx);
  const upperBackPad = carriageDoc.parts.find((p) => p.materialIndex === 6 && p.bounds.center[1] > 0.80);

  const fRes = finalizeAndSave(frameDoc, 'cs_rotary_torso_frame.glb', {
    targetTris: 5600,
    protectTris: 140,
    beamProtectTris: 260,
    dropTinyDim: 0.036,
    error: 0.032,
    maxDim: 160,
    jpegQuality: 68,
    alreadyExploded: true,
  });
  const sRes = finalizeAndSave(carriageDoc, 'cs_rotary_torso_seat.glb', {
    targetTris: 2100,
    protectTris: 160,
    dropTinyDim: 0.024,
    error: 0.030,
    maxDim: 160,
    jpegQuality: 68,
    alreadyExploded: true,
  });

  return {
    fRes,
    sRes,
    meta: {
      pivotPos: [0, 0, 0],
      seatTopY: fmt(seatPad ? seatPad.bounds.max[1] : 0.492),
      seatCenterZ: fmt(seatPad ? seatPad.bounds.center[2] : 0.131),
      kneePadCenter: kneePad ? kneePad.bounds.center.map(fmt) : [0, 0.593, 0.503],
      kneePadHalfWidth: fmt(kneePad ? kneePad.bounds.size[0] * 0.5 : 0.10),
      backPadFront: upperBackPad ? [0, fmt(upperBackPad.bounds.center[1]), fmt(upperBackPad.bounds.max[2])] : [0, 0.95, -0.082],
      armPadCenterL: handleLocalL.map(fmt),
      handleWorldL: handleLocalL.map(fmt),
      handleWorldR: handleLocalR.map(fmt),
      footrestCenter: footPad ? footPad.bounds.center.map(fmt) : [0, 0.173, 0.74],
      twistRotYRangeDeg: [-36, 36],
      gripMatName: `mat_${rotaryGripMatIdx}`,
      kneeMatName: `mat_${kneeMatIdx}`,
      footMatName: `mat_${footMatIdx}`,
    },
  };
}

// ============================================================================
// 6. SEATED LOWER BACK EXTENSION (`cs_lower_back_frame.glb` + `cs_lower_back_arm.glb`)
// ============================================================================
function buildLowerBackAssets() {
  console.log('\n[6/7] Building cs_lower_back_frame.glb + cs_lower_back_arm.glb from lower_back_sel700.glb (strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSource('lower_back_sel700.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isArmPart = (p) => {
    const b = p.bounds;
    return (
      b.min[0] > -0.25 && (
        (b.center[1] > 0.95 && b.center[2] < -0.30) ||
        (p.materialIndex === 4 && b.center[1] > 0.80 && b.center[2] < -0.30 && b.min[0] > -0.24 && b.max[0] < 0.05)
      )
    );
  };

  const armParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isArmPart(p)) armParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, arm=${armParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const seatCenterXRaw = 0.236;
  const preTranslate = [-seatCenterXRaw, 0, 0];
  const dz = 0.132;

  transformDoc(frameDoc, { preTranslate, scale: 1.0 });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const lbFootMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CS_LowerBackFootplate',
    pbrMetallicRoughness: { baseColorFactor: [0.04, 0.042, 0.048, 1.0], metallicFactor: 0.14, roughnessFactor: 0.76 },
  });
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    if (p.materialIndex === 3 && b.center[2] > 0.45 && b.center[1] > 0.18 && b.center[1] < 0.34 && b.size[0] > 0.35) {
      p.materialIndex = lbFootMatIdx;
      p.forceProtect = true;
    }
  }

  const pivotRaw = [seatCenterXRaw, 0.702, -0.288];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: 1.0, translate: [0, dy, dz] });

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale: 1.0,
  });

  const rollerPart = armDoc.parts.find((p) => p.materialIndex === 0);
  const rollerLocal = rollerPart ? rollerPart.bounds.center : [0, 0.363, -0.109];
  const rollerWorld = rollerLocal.map((v, i) => v + pivotPos[i]);
  const seatPad = frameDoc.parts.find((p) => p.materialIndex === 0 && p.bounds.center[2] > -0.10);
  const pelvicPad = frameDoc.parts.find((p) => p.materialIndex === 0 && p.bounds.center[2] < -0.15);
  const footPad = frameDoc.parts.find((p) => p.materialIndex === lbFootMatIdx);

  const fRes = finalizeAndSave(frameDoc, 'cs_lower_back_frame.glb', {
    targetTris: 5600,
    protectTris: 140,
    beamProtectTris: 260,
    dropTinyDim: 0.036,
    error: 0.032,
    maxDim: 160,
    jpegQuality: 68,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'cs_lower_back_arm.glb', {
    targetTris: 2200,
    protectTris: 260,
    dropTinyDim: 0.018,
    error: 0.022,
    maxDim: 160,
    jpegQuality: 70,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      rollerRestWorld: rollerWorld.map(fmt),
      rollerRestLocal: rollerLocal.map(fmt),
      rollerRadius: fmt(rollerPart ? rollerPart.bounds.size[1] * 0.5 : 0.0645),
      armLen: fmt(Math.hypot(rollerLocal[1], rollerLocal[2])),
      seatTopY: fmt(seatPad ? seatPad.bounds.max[1] : 0.548),
      seatCenterZ: fmt(seatPad ? seatPad.bounds.center[2] : 0.0),
      pelvicPadFront: pelvicPad ? [0, fmt(pelvicPad.bounds.center[1]), fmt(pelvicPad.bounds.max[2])] : [0, 0.655, -0.225],
      footrestCenter: footPad ? footPad.bounds.center.map(fmt) : [0, 0.255, 0.604],
      extensionRotXRangeDeg: [-42, 24],
      footplateMatName: `mat_${lbFootMatIdx}`,
    },
  };
}

// ============================================================================
// 7. SEATED UTILITY / SHOULDER BENCH (`cs_utility_bench.glb` <- `vertical_bench.glb`)
// ============================================================================
function buildUtilityBenchAsset() {
  console.log('\n[7/7] Building cs_utility_bench.glb from vertical_bench.glb ...');
  const raw = loadGlbDoc(resolveSource('vertical_bench.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Strip barbell, plates, storage horns, rear spotter steps, and tall side rack uprights
  // so seated lateral raises, seated curls, seated overhead triceps & seated presses have 100% open arms!
  // Keep ONLY the sleek central Technogym upright bench (seat, 80° backrest + rear shell, spine post, floor beam).
  const kept = [];
  let stripped = 0;
  for (const p of exp.parts) {
    const b = p.bounds;
    const isCentralBench =
      Math.abs(b.center[0]) < 0.05 &&
      b.size[0] < 0.45 &&
      p.materialIndex !== 0 &&
      p.materialIndex !== 1 &&
      p.materialIndex !== 5 &&
      p.materialIndex !== 7;
    if (isCentralBench) {
      kept.push(p);
    } else {
      stripped++;
    }
  }
  console.log(`  Stripped ${stripped} rack/barbell/plate/step parts, kept ${kept.length} central upright bench parts`);

  // Strict 1:1 real-world scale (`scale = 1.0`, ZERO non-uniform squashing!):
  //   - Center slight raw X asymmetry (+0.008 m) so entire bench is symmetric on X = 0
  //   - Slide seat (`node_6_c1`) & seat gusset (`node_3_c0`) down the spine post by Δy = -0.165 m
  //     so seat top sits at authentic commercial height Y = 0.471 m (flat feet on floor Y = 0.000 m!)
  //   - Slide upright backrest (`node_6_c0`, `node_4_c2`, `node_3_c1`) down by Δy = -0.155 m and pitch +6.5°
  //     to authentic 80° utility angle (backrest top Y = 1.03 m, cleanly clearing shoulders & overhead press!)
  //   - Trim central vertical spine post (`node_3_c6`) proportionally underneath backrest top (`scaleY = 0.85` from Y=0.01)
  const seatDropMat = new THREE.Matrix4().makeTranslation(0, -0.165, -0.020);
  const backDropMat = new THREE.Matrix4().makeTranslation(0, -0.155, 0.005);
  const backTiltMat = makePivotRotXMatrix(0.64, 0.14, 6.5 * DEG);
  const backCombinedMat = new THREE.Matrix4().multiplyMatrices(backDropMat, backTiltMat);
  const spineTrimMat = makeScaleYAroundMatrix(0.01, 0.84);

  for (const p of kept) {
    const b = p.bounds;
    // Recenter slight raw X asymmetry on backrest pad & shell
    if (Math.abs(b.center[0] + 0.008) < 0.003) {
      applyMatrixToPart(p, new THREE.Matrix4().makeTranslation(0.008, 0, 0));
    }
    // Lower seat cushion (`node_6_c1`) & seat support gusset (`node_3_c0`)
    if ((p.materialIndex === 6 && b.center[2] > 0.22) || (p.materialIndex === 3 && b.center[2] > 0.22 && b.min[1] > 0.25)) {
      applyMatrixToPart(p, seatDropMat);
    }
    // Trim vertical central spine post (`node_3_c6`) cleanly under lowered backrest
    if (p.materialIndex === 3 && b.min[1] < 0.05 && b.max[1] > 0.90) {
      applyMatrixToPart(p, spineTrimMat);
    }
    // Slide & pitch upright backrest cushion (`node_6_c0`), molded shell (`node_4_c2`), & rear bracket (`node_3_c1`)
    if (
      (p.materialIndex === 6 && b.center[2] < 0.22) ||
      (p.materialIndex === 4 && b.min[1] > 0.55) ||
      (p.materialIndex === 3 && b.min[1] > 0.75)
    ) {
      applyMatrixToPart(p, backCombinedMat);
    }
  }

  // Add compact Technogym matte-steel front & rear stabilizer cross-feet (in 1:1 world meters)
  kept.push(
    makeBoxPart([-0.26, 0.018, -0.105], [0.26, 0.078, -0.045], 3, 'utility_rear_crossbar'),
    makeBoxPart([-0.27, 0.000, -0.115], [-0.19, 0.018, -0.035], 4, 'utility_rear_foot_R'),
    makeBoxPart([0.19, 0.000, -0.115], [0.27, 0.018, -0.035], 4, 'utility_rear_foot_L'),
    makeBoxPart([-0.22, 0.018, 0.455], [0.22, 0.078, 0.515], 3, 'utility_front_crossbar'),
    makeBoxPart([-0.23, 0.000, 0.445], [-0.15, 0.018, 0.525], 4, 'utility_front_foot_R'),
    makeBoxPart([0.15, 0.000, 0.445], [0.23, 0.018, 0.525], 4, 'utility_front_foot_L')
  );

  const cleanDoc = cloneDoc(raw, kept);
  // Strict 1:1 scale=1.0; shift Z by -0.27 so backrest front face sits cleanly behind seated athlete (`Z ≈ -0.14..-0.05`)
  // and seat sits centered around `Z = +0.11`!
  const dz = -0.27;
  transformDoc(cleanDoc, { scale: 1.0, groundY: 0, translate: [0, 0, dz] });

  const seatPad = cleanDoc.parts.find((p) => p.materialIndex === 6 && p.bounds.center[2] > 0.02);
  const backPad = cleanDoc.parts.find((p) => p.materialIndex === 6 && p.bounds.center[2] < 0.02);

  // Measure actual backrest front plane after tilt & scale
  const backTopZ = backPad.bounds.min[2] + 0.052;
  const backBotZ = backPad.bounds.max[2];
  const backTopY = backPad.bounds.max[1];
  const backBotY = backPad.bounds.min[1];
  const backAngleDeg = Math.atan2(backTopY - backBotY, Math.max(0.01, backBotZ - backTopZ)) / DEG;

  const res = finalizeAndSave(cleanDoc, 'cs_utility_bench.glb', {
    targetTris: 3600,
    protectTris: 900,
    dropTinyDim: 0.012,
    error: 0.018,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
  });

  return {
    res,
    meta: {
      seatTopY: fmt(seatPad.bounds.max[1] - 0.005),
      seatZRange: [fmt(seatPad.bounds.min[2]), fmt(seatPad.bounds.max[2])],
      seatCenterZ: fmt(seatPad.bounds.center[2]),
      seatHalfWidth: fmt(seatPad.bounds.max[0]),
      backrestTopY: fmt(backTopY),
      backrestBotY: fmt(backBotY),
      backrestFrontBotZ: fmt(backBotZ),
      backrestFrontTopZ: fmt(backTopZ),
      backrestAngleDeg: fmt(backAngleDeg),
      backrestHalfWidth: fmt(backPad.bounds.max[0]),
    },
  };
}

// ============================================================================
// MAIN BUILD RUNNER
// ============================================================================
console.log(`Building Core & Bench Stations GLBs into:\n  ${OUT_DIR}`);
const preacher = buildPreacherBenchAsset();
const romanChair = buildRomanChairAsset();
const ghd = buildGhdBenchAsset();
const abCrunch = buildAbCrunchAssets();
const rotaryTorso = buildRotaryTorsoAssets();
const lowerBack = buildLowerBackAssets();
const utilityBench = buildUtilityBenchAsset();

const allFiles = [
  { name: 'cs_preacher_bench.glb', res: preacher.res, limit: 180 },
  { name: 'cs_roman_chair.glb', res: romanChair.res, limit: 160 },
  { name: 'cs_ghd_bench.glb', res: ghd.res, limit: 220 },
  { name: 'cs_ab_crunch_frame.glb', res: abCrunch.fRes, limit: 300 },
  { name: 'cs_ab_crunch_arm.glb', res: abCrunch.aRes, limit: 110 },
  { name: 'cs_rotary_torso_frame.glb', res: rotaryTorso.fRes, limit: 300 },
  { name: 'cs_rotary_torso_seat.glb', res: rotaryTorso.sRes, limit: 110 },
  { name: 'cs_lower_back_frame.glb', res: lowerBack.fRes, limit: 300 },
  { name: 'cs_lower_back_arm.glb', res: lowerBack.aRes, limit: 110 },
  { name: 'cs_utility_bench.glb', res: utilityBench.res, limit: 160 },
];

console.log('\n=== BUDGET & GROUNDING AUDIT ===');
let overBudget = 0;
for (const f of allFiles) {
  const okSize = f.res.kb <= f.limit;
  if (!okSize) overBudget++;
  console.log(
    `  ${f.name.padEnd(28)} ${String(f.res.kb).padStart(5)} KB / ${String(f.limit).padStart(3)} KB (${okSize ? 'OK' : 'OVER!'}) | ${String(f.res.tris).padStart(5)} tris | minY=${f.res.bounds.min[1].toFixed(3)}`
  );
}

console.log('\n=== CALIBRATED METADATA FOR src/equipment/categories/coreAndBenchStations.js ===');
console.log(
  JSON.stringify(
    {
      preacherBench: preacher.meta,
      romanChair: romanChair.meta,
      ghdBench: ghd.meta,
      abCrunch: abCrunch.meta,
      rotaryTorso: rotaryTorso.meta,
      lowerBack: lowerBack.meta,
      utilityBench: utilityBench.meta,
      benchDip: {
        reusesGlb: 'bench_flat.glb',
        position: [0.14, 0, -0.34],
        rotationY: fmt(Math.PI / 2),
        padTopY: 0.46,
        frontEdgeZ: -0.209,
        backEdgeZ: -0.471,
        halfWidthX: 0.588,
      },
    },
    null,
    2
  )
);

if (overBudget > 0) {
  console.error(`\nERROR: ${overBudget} GLB(s) exceeded KB budget!`);
  process.exit(1);
}
