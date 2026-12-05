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
  const seatShiftMat = new THREE.Matrix4().makeTranslation(0, -0.068, 0.036);
  const postTrimMat = makeScaleYAroundMatrix(0.248, 0.72);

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
  console.log('\n[2/7] Building cs_roman_chair.glb from lower_back_bench.glb ...');
  const raw = loadGlbDoc(resolveSource('lower_back_bench.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Calibrate to 1.75 m HumanBodyRig leg length (shinLen 0.398 + thighLen 0.398 = 0.796 m):
  // Uniform scale 0.90 maps sole-to-hip-pad-crest to ~0.77 m so anterior upper thighs rest flush
  // on the twin 45° hip pads (`Y_max = 0.743 m`) while the hip crease clears the upper pad edge
  // cleanly for smooth 0°..75° forward flexion and back extension, and Achilles hook behind ankle rollers!
  const scale = [0.92, 0.90, 0.90];
  const dz = 0.04;
  const doc = cloneDoc(raw, exp.parts);
  transformDoc(doc, { scale, groundY: 0, translate: [0, 0, dz] });

  // Measure exact transformed pad, roller, and footplate bounds
  const hipPad = doc.parts.find((p) => p.materialIndex === 1 && p.bounds.center[2] > 0.10 && p.bounds.center[0] > 0);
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
  console.log('\n[3/7] Building cs_ghd_bench.glb from ghd_bench.glb ...');
  const raw = loadGlbDoc(resolveSource('ghd_bench.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Scale [0.94, 0.90, 0.95]:
  //   - Curved thigh/hip bolster top Y = 1.119 m (gives >= 0.34 m head clearance above floor in full GHD sit-up hang!)
  //   - Horizontal knee pad top Y = 0.917 m, Z = [-0.105..+0.069]
  //   - Upper/lower ankle roller clamp at Z = -0.30, vertical gap Y = [0.959..1.040] (8.1 cm ankle clearance!)
  //   - Footplate at Z = -0.50 (distance from footplate to bolster crest = 0.70 m -> exact 1.75 m leg fit!)
  const scale = [0.94, 0.90, 0.95];
  const dz = 0.0;
  const doc = cloneDoc(raw, exp.parts);
  transformDoc(doc, { scale, groundY: 0, translate: [0, 0, dz] });

  const bolster = doc.parts.find((p) => p.materialIndex === 10 && p.bounds.center[2] > 0.12 && p.bounds.center[0] > 0);
  const kneePad = doc.parts.find((p) => p.materialIndex === 10 && Math.abs(p.bounds.center[2]) < 0.08);
  const lowerRoller = doc.parts.find((p) => p.materialIndex === 10 && p.bounds.center[2] < -0.15 && p.bounds.center[1] < 0.98 && p.bounds.center[0] > 0);
  const upperRoller = doc.parts.find((p) => p.materialIndex === 10 && p.bounds.center[2] < -0.15 && p.bounds.center[1] > 1.02 && p.bounds.center[0] > 0);
  const footplate = doc.parts.find((p) => p.materialIndex === 0 && p.bounds.center[2] < -0.40 && p.bounds.min[1] > 0.75);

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
  console.log('\n[4/7] Building cs_ab_crunch_frame.glb + cs_ab_crunch_arm.glb from artis_total_abdominal.glb ...');
  const raw = loadGlbDoc(resolveSource('artis_total_abdominal.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Split moving upper crunch lever + shoulder harness + upper back roller + overhead grab handles
  // pivoting around exact circular cam hub `(X_seat=0.224, Y=0.877, Z=-0.403)`.
  // Keep weight stack (X < -0.25), screen boom (Z > 0.25), seat (Y < 0.77), shin rollers (Y < 0.45),
  // lower lumbar stabilizer roller (Y <= 0.90, Z in [-0.61..-0.47]), and cam drum housing on static frame!
  const isArmPart = (p) => {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    // Exclude anything on the weight stack tower or front Unity screen boom (Z > 0.0)
    if (b.max[0] < -0.22 || cz > -0.20) return false;
    // Main pivoting crank tube from -X pivot drum across behind upper pad (`node_12_c7`)
    if (p.materialIndex === 12 && b.min[1] > 0.85 && b.max[1] > 1.25 && cz < -0.35) {
      p.forceProtect = true;
      return true;
    }
    // Upper overhead grab handles + endcaps + upper shoulder pad + bracket (`cy > 1.05 && cz < -0.35 && cx > -0.05`)
    if (cy > 1.05 && cz < -0.35 && cx > -0.05) return true;
    // Twin vertical sculpted shoulder harness rails & straps (`node_0_c0/c1`, `node_18_c0..c5`)
    if ((p.materialIndex === 0 || p.materialIndex === 18) && b.min[1] > 0.86 && cz < -0.35 && cx > 0.0) return true;
    return false;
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

  // Center seat X from +0.224 -> 0.000 (weight stack stays cleanly on far -X side!).
  // Uniform scale 0.92 gives exact 1.75 m HumanBodyRig seated fit:
  //   - Seat top Y = 0.700 m (elevated floating-feet crunch seat; knees ~0.74 m, ankles ~0.35 m behind shin rollers at Y=0.325 m!)
  //   - Shoulders ~1.30 m -> overhead handles at Y = 1.247 m, upper back pad at Y = 1.103 m, lumbar pad at Y = 0.765 m!
  const seatCenterXRaw = 0.224;
  const preTranslate = [-seatCenterXRaw, 0, 0];
  const s = 0.92;
  const dz = 0.24;

  transformDoc(frameDoc, { preTranslate, scale: s });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [seatCenterXRaw, 0.877, -0.403];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: s, translate: [0, dy, dz] });

  // Bake arm local origin STRICTLY at `pivotRaw`, pre-rotated +16° forward around its real cam pivot
  // so at `rotX = 0°` (start of rep) the upper shoulder pad sits flush behind an upright seated athlete's
  // upper back (Z = -0.195) and the twin overhead handles sit comfortably right above/beside shoulders!
  const restPreRotX = 16 * DEG;
  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    rotateX: restPreRotX,
    scale: s,
  });

  const rotXPoint = (loc, ang) => {
    const c = Math.cos(ang), sn = Math.sin(ang);
    return [loc[0], loc[1] * c - loc[2] * sn, loc[1] * sn + loc[2] * c];
  };

  // Measure outer handle grip (X = ±0.190) & upper pad rest positions after +16° pivot alignment
  const rawHandleRelL = [(0.425 - seatCenterXRaw) * s, (1.355 - pivotRaw[1]) * s, (-0.646 - pivotRaw[2]) * s];
  const rawHandleRelR = [(0.023 - seatCenterXRaw) * s, (1.355 - pivotRaw[1]) * s, (-0.646 - pivotRaw[2]) * s];
  const rawUpperPadRel = [0, (1.199 - pivotRaw[1]) * s, (-0.567 - pivotRaw[2]) * s];

  const handleRestLocalL = rotXPoint(rawHandleRelL, restPreRotX);
  const handleRestLocalR = rotXPoint(rawHandleRelR, restPreRotX);
  const upperPadRestLocal = rotXPoint(rawUpperPadRel, restPreRotX);

  const handleWorldL = handleRestLocalL.map((v, i) => v + pivotPos[i]);
  const handleWorldR = handleRestLocalR.map((v, i) => v + pivotPos[i]);
  const lumbarPadWorld = transformPoint([seatCenterXRaw, 0.832, -0.541], { preTranslate, scale: s, translate: [0, dy, dz] });
  const seatTopWorld = transformPoint([seatCenterXRaw, 0.761, -0.263], { preTranslate, scale: s, translate: [0, dy, dz] });
  const shinRollerWorld = transformPoint([seatCenterXRaw, 0.353, 0.018], { preTranslate, scale: s, translate: [0, dy, dz] });

  const fRes = finalizeAndSave(frameDoc, 'cs_ab_crunch_frame.glb', {
    targetTris: 5800,
    protectTris: 220,
    beamProtectTris: 550,
    dropTinyDim: 0.036,
    error: 0.028,
    maxDim: 224,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'cs_ab_crunch_arm.glb', {
    targetTris: 2200,
    protectTris: 460,
    dropTinyDim: 0.016,
    error: 0.020,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      seatTopY: fmt(seatTopWorld[1]),
      seatCenterZ: fmt(seatTopWorld[2]),
      lumbarPadCenter: lumbarPadWorld.map(fmt),
      shinRollerCenter: shinRollerWorld.map(fmt),
      shinRollerRadius: fmt(0.086 * s),
      handleRestWorldL: handleWorldL.map(fmt),
      handleRestWorldR: handleWorldR.map(fmt),
      handleRestLocalL: handleRestLocalL.map(fmt),
      handleRestLocalR: handleRestLocalR.map(fmt),
      upperPadRestLocal: upperPadRestLocal.map(fmt),
      crunchRotRangeDeg: [0, 38],
    },
  };
}

// ============================================================================
// 5. ROTARY TORSO MACHINE (`cs_rotary_torso_frame.glb` + `cs_rotary_torso_seat.glb`)
// ============================================================================
function buildRotaryTorsoAssets() {
  console.log('\n[5/7] Building cs_rotary_torso_frame.glb + cs_rotary_torso_seat.glb from artis_rotary_torso.glb ...');
  const raw = loadGlbDoc(resolveSource('artis_rotary_torso.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Exact vertical Y rotation shaft in raw coords: (X = 0.200, Z = -0.149).
  // Split moving lower seat + twin knee bolsters + front knee post + range-adjust handles + turret yoke
  // from static floor chassis, U-footrest, rear upright, anchored upper arm/chest pads, and weight stack!
  const isSeatPart = (p) => {
    const b = p.bounds;
    const cy = b.center[1], cz = b.center[2];
    // Exclude weight stack tower & screen
    if (b.max[0] < -0.05) return false;
    // Exclude static floor U-footrest & floor beam (`node_13_c0` minY < 0.05, `node_11_c4` maxY < 0.14)
    if (b.min[1] < 0.14) return false;
    // Exclude static upper arm/chest pads & everything on the static rear column (`cz < -0.24`)
    if (cy > 0.68 || cz < -0.24) return false;
    // Exclude static lower circular base turret discs sitting directly on floor beam (`cy < 0.176`)
    if (cy < 0.176) return false;
    // Protect structural curved knee post & range-adjust bar
    if (p.materialIndex === 13 && (b.size[2] > 0.28 || b.size[0] > 0.35)) {
      p.forceProtect = true;
    }
    return true;
  };

  const seatParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isSeatPart(p)) seatParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, seat=${seatParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const seatDoc = cloneDoc(raw, seatParts);

  // Place vertical Y rotation shaft strictly at world (X = 0.000, Z = 0.000) with uniform scale 0.95!
  const pivotXRaw = 0.200;
  const pivotZRaw = -0.149;
  const s = 0.95;
  const preTranslate = [-pivotXRaw, 0, -pivotZRaw];

  transformDoc(frameDoc, { preTranslate, scale: s });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, 0] });

  // Seat GLB local origin sits strictly at (0, 0, 0) = vertical Y pivot axis at floor level!
  transformDoc(seatDoc, { preTranslate, scale: s, translate: [0, dy, 0] });

  const seatTopWorld = transformPoint([pivotXRaw, 0.506, -0.035], { preTranslate, scale: s, translate: [0, dy, 0] });
  const kneePadCenter = transformPoint([pivotXRaw, 0.536, 0.306], { preTranslate, scale: s, translate: [0, dy, 0] });
  const backPadFront = transformPoint([pivotXRaw, 0.656, -0.248], { preTranslate, scale: s, translate: [0, dy, 0] });
  const handleWorldL = transformPoint([0.506, 0.887, -0.018], { preTranslate, scale: s, translate: [0, dy, 0] });
  const handleWorldR = transformPoint([-0.106, 0.887, -0.018], { preTranslate, scale: s, translate: [0, dy, 0] });
  const armPadCenterL = transformPoint([0.475, 0.857, -0.134], { preTranslate, scale: s, translate: [0, dy, 0] });
  const footrestCenter = transformPoint([pivotXRaw, 0.125, 0.434], { preTranslate, scale: s, translate: [0, dy, 0] });

  const fRes = finalizeAndSave(frameDoc, 'cs_rotary_torso_frame.glb', {
    targetTris: 5800,
    protectTris: 220,
    beamProtectTris: 550,
    dropTinyDim: 0.036,
    error: 0.028,
    maxDim: 224,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const sRes = finalizeAndSave(seatDoc, 'cs_rotary_torso_seat.glb', {
    targetTris: 2200,
    protectTris: 360,
    dropTinyDim: 0.018,
    error: 0.020,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    sRes,
    meta: {
      pivotPos: [0, 0, 0],
      seatTopY: fmt(seatTopWorld[1]),
      seatCenterZ: fmt(seatTopWorld[2]),
      kneePadCenter: kneePadCenter.map(fmt),
      kneePadHalfWidth: fmt(0.089 * s),
      backPadFront: backPadFront.map(fmt),
      armPadCenterL: armPadCenterL.map(fmt),
      handleWorldL: handleWorldL.map(fmt),
      handleWorldR: handleWorldR.map(fmt),
      footrestCenter: footrestCenter.map(fmt),
      twistRotYRangeDeg: [-42, 42],
    },
  };
}

// ============================================================================
// 6. SEATED LOWER BACK EXTENSION (`cs_lower_back_frame.glb` + `cs_lower_back_arm.glb`)
// ============================================================================
function buildLowerBackAssets() {
  console.log('\n[6/7] Building cs_lower_back_frame.glb + cs_lower_back_arm.glb from artis_lower_back.glb ...');
  const raw = loadGlbDoc(resolveSource('artis_lower_back.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Exact mechanical pivot center in raw coords: (X_seat = 0.268, Y = 0.751, Z = -0.413).
  // Split curved lever boom + linkage plate + padded cylindrical upper-back roller + endcaps!
  const isArmPart = (p) => {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    // Exclude weight stack & screen boom (Z > 0.0)
    if (b.max[0] < -0.18 || cz > -0.05) return false;
    // Padded upper-back roller + bracket + linkage + endcaps (`cy > 0.96 && cx > -0.16 && cz < -0.10`)
    if (cy > 0.96 && cx > -0.16 && cz < -0.10) return true;
    // Curved lever boom rising from cam hub (`node_9_c4`: mat=9, minY > 0.74, maxY > 1.05, cx in [-0.16..-0.04])
    if (p.materialIndex === 9 && b.min[1] > 0.74 && b.max[1] > 1.05 && cx > -0.16 && cx < -0.04) {
      p.forceProtect = true;
      return true;
    }
    return false;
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

  // Center seat X from +0.268 -> 0.000, uniform scale 0.90, dz = +0.236 (seat centered at Z = 0.000).
  const seatCenterXRaw = 0.268;
  const preTranslate = [-seatCenterXRaw, 0, 0];
  const s = 0.90;
  const dz = 0.236;

  transformDoc(frameDoc, { preTranslate, scale: s });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [seatCenterXRaw, 0.751, -0.413];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: s, translate: [0, dy, dz] });

  // Bake arm local origin STRICTLY at `pivotRaw`!
  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale: s,
  });

  const rollerWorld = transformPoint([seatCenterXRaw, 1.121, -0.200], { preTranslate, scale: s, translate: [0, dy, dz] });
  const seatTopWorld = transformPoint([seatCenterXRaw, 0.545, -0.262], { preTranslate, scale: s, translate: [0, dy, dz] });
  const pelvicPadFront = transformPoint([seatCenterXRaw, 0.697, -0.480], { preTranslate, scale: s, translate: [0, dy, dz] });
  const footrestCenter = transformPoint([seatCenterXRaw, 0.311, 0.348], { preTranslate, scale: s, translate: [0, dy, dz] });

  const fRes = finalizeAndSave(frameDoc, 'cs_lower_back_frame.glb', {
    targetTris: 5800,
    protectTris: 220,
    beamProtectTris: 550,
    dropTinyDim: 0.036,
    error: 0.028,
    maxDim: 224,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'cs_lower_back_arm.glb', {
    targetTris: 2200,
    protectTris: 360,
    dropTinyDim: 0.016,
    error: 0.018,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      rollerRestWorld: rollerWorld.map(fmt),
      rollerRestLocal: rollerWorld.map((v, i) => fmt(v - pivotPos[i])),
      rollerRadius: fmt(0.064 * s),
      armLen: fmt(Math.hypot(rollerWorld[1] - pivotPos[1], rollerWorld[2] - pivotPos[2])),
      seatTopY: fmt(seatTopWorld[1]),
      seatCenterZ: fmt(seatTopWorld[2]),
      pelvicPadFront: pelvicPadFront.map(fmt),
      footrestCenter: footrestCenter.map(fmt),
      extensionRotXRangeDeg: [-42, 4],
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

  // Ergonomic calibration for 1.75 m HumanBodyRig:
  //   - Center backrest X offset (+0.0085) so entire bench is strictly symmetric on X = 0
  //   - Lower seat (`node_6_c1`) & seat gusset (`node_3_c0`) by -0.072 m in raw space so after scaling
  //     `scale = [0.96, 0.84, 0.84]`, seat top sits cleanly at `Y = 0.470 m` (flat feet on floor!)
  //   - Pitch backrest (`node_6_c0`, `node_4_c2`, `node_3_c1`) forward +6.5° around its lower base `(Y=0.64, Z=0.14)`
  //     so final backrest angle is an authentic ~80° upright utility bench with top at `Y ≈ 1.00 m` (clears shoulders/head!)
  //   - Add clean Technogym-matched matte frame front & rear T-stabilizer cross-feet (`mat=3`, rubber pads `mat=4`)
  //     so the standalone utility bench sits rock-solid on Y = 0.000 m!
  const seatDropMat = new THREE.Matrix4().makeTranslation(0, -0.072, -0.015);
  const backTiltMat = makePivotRotXMatrix(0.64, 0.14, 6.5 * DEG);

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
    // Pitch upright backrest cushion (`node_6_c0`), molded shell (`node_4_c2`), & rear bracket (`node_3_c1`) to 80°
    if (
      (p.materialIndex === 6 && b.center[2] < 0.22) ||
      (p.materialIndex === 4 && b.min[1] > 0.55) ||
      (p.materialIndex === 3 && b.min[1] > 0.75)
    ) {
      applyMatrixToPart(p, backTiltMat);
    }
  }

  // Add compact Technogym matte-steel front & rear stabilizer cross-feet (in raw coords before scaling)
  // Rear cross-bar at Z=[-0.105..-0.045], Front cross-bar at Z=[0.455..0.515]
  kept.push(
    makeBoxPart([-0.26, 0.018, -0.105], [0.26, 0.078, -0.045], 3, 'utility_rear_crossbar'),
    makeBoxPart([-0.27, 0.000, -0.115], [-0.19, 0.018, -0.035], 4, 'utility_rear_foot_R'),
    makeBoxPart([0.19, 0.000, -0.115], [0.27, 0.018, -0.035], 4, 'utility_rear_foot_L'),
    makeBoxPart([-0.22, 0.018, 0.455], [0.22, 0.078, 0.515], 3, 'utility_front_crossbar'),
    makeBoxPart([-0.23, 0.000, 0.445], [-0.15, 0.018, 0.525], 4, 'utility_front_foot_R'),
    makeBoxPart([0.15, 0.000, 0.445], [0.23, 0.018, 0.525], 4, 'utility_front_foot_L')
  );

  const cleanDoc = cloneDoc(raw, kept);
  // Shift Z so backrest front face sits cleanly behind seated athlete (`Z ≈ -0.12..-0.04`)
  // and seat sits centered around `Z = +0.10`!
  const scale = [0.96, 0.84, 0.84];
  const dz = -0.22;
  transformDoc(cleanDoc, { scale, groundY: 0, translate: [0, 0, dz] });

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
