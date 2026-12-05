#!/usr/bin/env node
/**
 * Lower-Body & Smith Commercial Gym Machinery GLB Processing Pipeline (Wave 1: eq-strength-lower)
 *
 * Processes official Technogym glTF 2.0 `.glb` models into studio-calibrated,
 * floor-grounded (min.y === 0.000 m), web-optimized `.glb` assets under
 * `public/models/equipment/lm_*.glb` with REAL split articulated moving parts!
 *
 * Convention:
 *   - Athlete faces +Z, centered at X = 0.000 m, floor strictly Y = 0.000 m.
 *   - Weight stacks / single-sided lever arms sit on the far -X side whenever
 *     asymmetric so hero cameras (+X, +Z) have an unobstructed view of the athlete.
 *   - Every moving part GLB has its local origin (0,0,0) baked STRICTLY at its
 *     mechanical pivot axle or linear-rail rest anchor so runtime `sync()` only
 *     sets `rotation` or slides along `railDir`!
 *
 * Built assets (22 GLBs across 9 commercial machines):
 *   1. Smith Machine (`multipower.glb`):
 *        lm_smith_frame.glb + lm_smith_bar.glb
 *   2. Hack Squat Sled (`hack_squat_pure.glb`):
 *        lm_hack_squat_frame.glb + lm_hack_squat_sled.glb
 *   3. Seated Leg Curl (`artis_leg_curl.glb`):
 *        lm_seated_curl_frame.glb + lm_seated_curl_arm.glb
 *   4. Hip Abductor (`artis_abductor.glb`):
 *        lm_hip_abductor_frame.glb + lm_hip_abductor_pad_l.glb + lm_hip_abductor_pad_r.glb
 *   5. Hip Adductor (`artis_adductor.glb`):
 *        lm_hip_adductor_frame.glb + lm_hip_adductor_pad_l.glb + lm_hip_adductor_pad_r.glb
 *   6. Seated Calf Raise (`seated_calf_pure.glb`):
 *        lm_seated_calf_frame.glb + lm_seated_calf_arm.glb
 *   7. Standing Calf Raise (`standing_calf_sel900.glb`):
 *        lm_standing_calf_frame.glb + lm_standing_calf_arm.glb
 *   8. Rear Kick / Glute Kickback (`rear_kick_pure.glb`):
 *        lm_rear_kick_frame.glb + lm_rear_kick_arm.glb
 *   9. Hip Thrust (`hip_thrust_pure.glb`):
 *        lm_hip_thrust_frame.glb + lm_hip_thrust_arm.glb
 *  10. Leverage Deadlift / Shrug (`deadlift_pure.glb`):
 *        lm_deadlift_frame.glb + lm_deadlift_arm.glb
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

const fmt = (n) => Number(n.toFixed(4));
const fmtArr = (a) => `[${a.map((x) => x.toFixed(3)).join(', ')}]`;

function resolveRawFile(filename) {
  for (const dir of [PROBE_DIR, RAW_DIR]) {
    const p = path.join(dir, filename);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Missing raw GLB ${filename} in ${PROBE_DIR} or ${RAW_DIR}`);
}

/**
 * Mirrors a doc across the X=0 plane while flipping triangle winding so normals & faces remain valid.
 */
function mirrorDocX(doc) {
  for (const part of doc.parts) {
    const pos = part.positions;
    const norm = part.normals;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = -pos[i];
      if (norm) norm[i] = -norm[i];
    }
    const idx = part.indices;
    for (let i = 0; i < idx.length; i += 3) {
      const tmp = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = tmp;
    }
    part.bounds = computeBounds(pos);
  }
  return doc;
}

/**
 * Applies a transform to a single 3D point matching `transformDoc` (preTranslate -> rotateY -> mirrorX -> scale -> translate).
 */
function transformPoint(
  pt,
  { preTranslate = [0, 0, 0], rotateY = 0, scale = 1, mirrorX = false, translate = [0, 0, 0] }
) {
  const sx = Array.isArray(scale) ? scale[0] : scale;
  const sy = Array.isArray(scale) ? scale[1] : scale;
  const sz = Array.isArray(scale) ? scale[2] : scale;
  const v = new THREE.Vector3(pt[0] + preTranslate[0], pt[1] + preTranslate[1], pt[2] + preTranslate[2]);
  v.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotateY);
  if (mirrorX) v.x = -v.x;
  v.set(v.x * sx + translate[0], v.y * sy + translate[1], v.z * sz + translate[2]);
  return [v.x, v.y, v.z];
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

function makeCylinderPart(p0, p1, radius, materialIndex, name, radialSegments = 16) {
  const a = new THREE.Vector3(...p0);
  const b = new THREE.Vector3(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments, 1);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  geom.applyQuaternion(quat);
  geom.translate(mid.x, mid.y, mid.z);
  return makeGeometryPart(geom, materialIndex, name);
}

/**
 * Component-aware simplification matching `scripts/build_eq_machinery.mjs`:
 *   1. Strips microscopic CAD bolts/washers (`maxExtent < dropTinyDim`).
 *   2. Protects real low-poly structural beams, guide rods & tubes so Meshopt NEVER collapses them.
 *   3. Simplifies dense components cleanly to hit strict web KB & tri budgets.
 */
function finalizeAndSave(
  doc,
  filename,
  {
    targetTris = 6500,
    protectTris = 220,
    protectMinDim = 0.16,
    dropTinyDim = 0.032,
    error = 0.024,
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
    const maxExtent = Math.max(p.bounds.size[0], p.bounds.size[1], p.bounds.size[2]);
    if (p.forceProtect || (t <= protectTris && maxExtent >= protectMinDim)) {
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
    `  SAVED ${filename.padEnd(28)} | ${String(res.kb).padStart(4)} KB | ${String(res.tris).padStart(5)} tris | ${res.parts} mats | ${res.images} imgs | min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)}`
  );
  return res;
}

// ============================================================================
// 1. SMITH MACHINE (`lm_smith_frame.glb` + `lm_smith_bar.glb` <- `multipower.glb`)
// ============================================================================
function buildSmithMachineAssets() {
  console.log('\n[1/10] Building lm_smith_frame.glb + lm_smith_bar.glb from multipower.glb ...');
  const raw = loadGlbDoc(resolveRawFile('multipower.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const barParts = [];
  const frameParts = [];
  let strippedPad = 0;

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];

    // Strip bulky central foam pad (`node_2_c4`: |cx|<0.05, sz=[0.45,0.08,0.08] around bar center)
    // so naked 28mm Olympic chrome shaft clears chest/neck/traps cleanly across all 48 Smith moves!
    if (
      p.materialIndex === 2 &&
      Math.abs(cx) < 0.05 &&
      cy > 1.48 &&
      cy < 1.62 &&
      cz > 0.34 &&
      cz < 0.46 &&
      b.size[0] > 0.30 &&
      b.size[0] < 0.60
    ) {
      strippedPad++;
      continue;
    }

    // Moving Smith bar assembly (shaft + sleeves + collars + linear carriages + loaded bar plates)
    const isBarShaft = p.materialIndex === 3 && b.size[0] > 1.5 && cy > 1.45 && cy < 1.65;
    const isBarSleeveOrCollar =
      p.materialIndex === 2 &&
      cy > 1.44 &&
      cy < 1.65 &&
      cz > 0.20 &&
      cz < 0.60 &&
      Math.abs(cx) > 0.65;
    const isCarriage =
      p.materialIndex === 1 &&
      cy > 1.38 &&
      cy < 1.72 &&
      cz > 0.28 &&
      cz < 0.52 &&
      Math.abs(cx) > 0.52;
    const isLoadedPlate =
      (p.materialIndex === 5 || p.materialIndex === 6) &&
      cy > 1.30 &&
      cy < 1.80 &&
      cz > 0.15 &&
      cz < 0.65 &&
      Math.abs(cx) > 0.72;
    const isTinyCarriageHardware =
      Math.max(...b.size) < 0.12 &&
      cy > 1.40 &&
      cy < 1.70 &&
      cz > 0.30 &&
      cz < 0.50 &&
      Math.abs(cx) > 0.54;

    if (isBarShaft || isBarSleeveOrCollar || isCarriage || isLoadedPlate || isTinyCarriageHardware) {
      // Keep only inner 2 plates per side on the Smith bar (strip outermost 3rd plate `|cx| > 0.81`)
      // to keep bar sleek and strictly <= 100 KB while looking loaded!
      if ((isLoadedPlate || isBarSleeveOrCollar) && Math.abs(cx) > 0.805 && b.size[0] < 0.10) {
        continue;
      }
      if (isBarShaft) p.forceProtect = true;
      barParts.push(p);
    } else {
      // Protect vertical chrome guide rods (`node_3_c1/c2`) and frame crossbars
      if (p.materialIndex === 3 && b.size[1] > 1.5) p.forceProtect = true;
      if (p.materialIndex === 0 && (b.size[0] > 0.8 || b.size[1] > 1.5 || b.size[2] > 0.8)) {
        p.forceProtect = true;
      }
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, bar=${barParts.length}, strippedFoamPad=${strippedPad}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const barDoc = cloneDoc(raw, barParts);

  // Raw bar center = [-0.001, 1.548, 0.399]; raw vertical guide rods at X = ±0.633, Z = 0.443 (pure vertical!)
  // Scale sx=1.06 widens clear interior width between uprights from 1.175m -> 1.246m (>= 1.20m!)
  // Translate so guide-rail bar center sits strictly on X = 0.000, Z = 0.000, floor grounded Y = 0.000!
  const barCenterRaw = [-0.001, 1.548, 0.399];
  const sx = 1.06;
  const sy = 1.0;
  const sz = 1.0;

  transformDoc(frameDoc, {
    preTranslate: [-barCenterRaw[0], 0, -barCenterRaw[2]],
    scale: [sx, sy, sz],
    groundY: 0,
  });

  // Bake bar local origin strictly at bar shaft center (0, 0, 0) with exact same sx so carriages ride guide rods!
  transformDoc(barDoc, {
    preTranslate: [-barCenterRaw[0], -barCenterRaw[1], -barCenterRaw[2]],
    scale: [sx, sy, sz],
  });

  const fRes = finalizeAndSave(frameDoc, 'lm_smith_frame.glb', {
    targetTris: 6200,
    protectTris: 460,
    dropTinyDim: 0.032,
    error: 0.026,
    maxDim: 256,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const bRes = finalizeAndSave(barDoc, 'lm_smith_bar.glb', {
    targetTris: 2000,
    protectTris: 200,
    dropTinyDim: 0.022,
    error: 0.022,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    bRes,
    meta: {
      railZ: 0.0,
      railAngleDeg: 0.0,
      railDir: [0, 1, 0],
      clearInteriorWidthM: fmt(1.175 * sx),
      guideRodX: fmt(0.633 * sx),
      barMinY: 0.23,
      barMaxY: 2.04,
      barRestY: 1.42,
      barRadiusM: 0.015,
      plateRadiusM: 0.22,
      benchFrameZ: {
        smithMachine: 0.0,
        smithBenchFlat: -0.28,
        smithBenchIncline: -0.18,
        smithBenchDecline: -0.22,
      },
    },
  };
}

// ============================================================================
// 2. HACK SQUAT SLED (`lm_hack_squat_frame.glb` + `lm_hack_squat_sled.glb` <- `hack_squat_pure.glb`)
// ============================================================================
function buildHackSquatAssets() {
  console.log('\n[2/10] Building lm_hack_squat_frame.glb + lm_hack_squat_sled.glb from hack_squat_pure.glb ...');
  const raw = loadGlbDoc(resolveRawFile('hack_squat_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Twin chrome rails (`node_4_c8/c9`): (y=0.382, z=0.441) -> (y=1.735, z=-1.158)
  // Slope dy/dz = -0.84615 -> dRail > 0 is above rails (sled body & pads)
  const railSlope = 0.84615;
  const normLen = Math.hypot(1, railSlope);
  const dRailOf = (b) => (b.center[1] + railSlope * b.center[2] - 0.7551) / normLen;

  const sledParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    const b = p.bounds;
    const dr = dRailOf(b);
    const inSledZ = b.center[2] > -0.78 && b.center[2] < 0.18;
    const isLongGuideRail = p.materialIndex === 4 && b.size[1] > 1.0;

    const isSled =
      !isLongGuideRail &&
      inSledZ &&
      (p.materialIndex === 0 || // bumper plates on sled horns
        p.materialIndex === 1 || // yellow release handles
        p.materialIndex === 5 || // yellow sled carriage
        p.materialIndex === 7 || // backrest, headrest, twin shoulder pads
        p.materialIndex === 8 || // Pure Strength side decal
        (p.materialIndex === 4 && b.min[1] > 0.75 && dr > -0.05) || // chrome rail bushings + weight horns
        (p.materialIndex === 2 && b.min[1] > 0.90 && dr > -0.03) || // rubber stops & horn collars
        (p.materialIndex === 6 && b.min[1] > 0.90 && dr > -0.04)); // side handle brackets & carriage flanges

    if (isSled) {
      sledParts.push(p);
    } else {
      if (isLongGuideRail) p.forceProtect = true;
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, sled=${sledParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const sledDoc = cloneDoc(raw, sledParts);

  // Already faces +Z! Scale uniformly s=0.96 so distance along 40.2° rail from footplate center
  // to shoulder pads matches 1.75m HumanBodyRig standing height (~1.40m).
  // Shift dz = -0.60 so athlete's standing feet on footplate sit near Z = +0.41, pelvis near Z = 0!
  const s = 0.96;
  const dz = -0.60;

  transformDoc(frameDoc, { scale: s });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  // Sled rest anchor = center between underside of twin shoulder pads (`[0, 1.24, -0.31]` raw)
  const restShoulderRaw = [0, 1.24, -0.31];
  const restShoulderWorld = transformPoint(restShoulderRaw, { scale: s, translate: [0, dy, dz] });

  transformDoc(sledDoc, {
    preTranslate: [-restShoulderRaw[0], -restShoulderRaw[1], -restShoulderRaw[2]],
    scale: s,
  });

  // Rail direction pointing UP-BACK along the 40.2° rails (positive slideU = stand up / lockout)
  const railDirVec = new THREE.Vector3(0, 1.353, -1.599).normalize();
  const railDir = [fmt(railDirVec.x), fmt(railDirVec.y), fmt(railDirVec.z)];
  const footplateCenterWorld = transformPoint([0, 0.680, 1.053], { scale: s, translate: [0, dy, dz] });
  const backrestCenterWorld = transformPoint([0, 0.977, -0.140], { scale: s, translate: [0, dy, dz] });

  const fRes = finalizeAndSave(frameDoc, 'lm_hack_squat_frame.glb', {
    targetTris: 6200,
    protectTris: 240,
    dropTinyDim: 0.032,
    error: 0.026,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  const sRes = finalizeAndSave(sledDoc, 'lm_hack_squat_sled.glb', {
    targetTris: 1850,
    protectTris: 140,
    dropTinyDim: 0.028,
    error: 0.026,
    maxDim: 160,
    jpegQuality: 70,
    alreadyExploded: true,
  });

  return {
    fRes,
    sRes,
    meta: {
      restAnchorWorld: restShoulderWorld.map(fmt),
      railDir,
      railAngleDeg: fmt(THREE.MathUtils.radToDeg(Math.atan2(railDirVec.y, -railDirVec.z))),
      footplateCenterWorld: footplateCenterWorld.map(fmt),
      backrestCenterWorld: backrestCenterWorld.map(fmt),
      shoulderPadHalfSpacingX: fmt(0.187 * s),
      slideRangeM: [-0.48, 0.16],
    },
  };
}

// ============================================================================
// 3. SEATED LEG CURL (`lm_seated_curl_frame.glb` + `lm_seated_curl_arm.glb` <- `artis_leg_curl.glb`)
// ============================================================================
function buildSeatedLegCurlAssets() {
  console.log('\n[3/10] Building lm_seated_curl_frame.glb + lm_seated_curl_arm.glb from artis_leg_curl.glb ...');
  const raw = loadGlbDoc(resolveRawFile('artis_leg_curl.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Raw seat centered at X = +0.268, faces +Z, weight stack on far -X (`X < -0.24`)!
  // Cam pivot drum (`node_6_c20`, `node_18_c3`, `node_10_c24`) centered at Y = 0.750, Z = 0.246.
  // Moving lower calf-roller lever arm: `node_10_c10` (arm), `node_10_c18`/`node_6_c15` (knuckle),
  // `node_7_c0`/`node_4_c2`/`node_4_c1`/`node_19_c0` (roller bracket), `node_11_c2` (lower roller),
  // `node_6_c0/c1`/`node_7_c4`/`node_7_c3`/`node_13_c0` (caps), plus cam drum `node_6_c20` & pivot cap `node_18_c3`.
  const armParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];

    const isLowerRoller =
      (p.materialIndex === 11 || p.materialIndex === 6 || p.materialIndex === 7 || p.materialIndex === 13) &&
      cy > 0.36 &&
      cy < 0.50 &&
      cz > -0.03 &&
      cz < 0.12 &&
      cx > -0.02;
    const isRollerBracket =
      (p.materialIndex === 7 || p.materialIndex === 4 || p.materialIndex === 10 || p.materialIndex === 6 || p.materialIndex === 19) &&
      cx > -0.16 &&
      cx < 0.04 &&
      cy > 0.33 &&
      cy < 0.52 &&
      cz > -0.01 &&
      cz < 0.19;
    const isSwingStrut =
      p.materialIndex === 10 &&
      cx > -0.16 &&
      cx < -0.05 &&
      cy > 0.40 &&
      cy < 0.76 &&
      cz > 0.10 &&
      cz < 0.28;
    const isCamDrum =
      (p.materialIndex === 6 && cx > -0.19 && cx < -0.06 && cy > 0.60 && cy < 0.90 && cz > 0.09 && cz < 0.40) ||
      (p.materialIndex === 18 && cx > -0.09 && cx < 0.02 && cy > 0.72 && cy < 0.78 && cz > 0.22 && cz < 0.28);

    if (isLowerRoller || isRollerBracket || isSwingStrut || isCamDrum) {
      if (p.materialIndex === 11) p.forceProtect = true;
      armParts.push(p);
    } else {
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  // Align seat center to X = 0 (`preTranslate = [-0.268, 0, 0]`)
  // Scale frame so seat cushion top (raw 0.68..0.708 -> sitting contour ~0.65) lands strictly <= 0.462m!
  // Seat cushion raw maxY=0.708 -> sy = 0.652 -> maxY = 0.4616m!
  // Shift dz = +0.260 so seated athlete pelvis at Z=0.14 sits snugly against backrest (`Z ≈ 0.00..0.11`)
  // and knees align right at the pivot (`Z ≈ 0.47`, `Y ≈ 0.49`)!
  const preTranslate = [-0.268, 0, 0];
  const frameScale = [0.90, 0.652, 0.88];
  const armScale = [0.90, 0.90, 0.90]; // circular roller & cam in YZ!
  const dz = 0.260;

  transformDoc(frameDoc, { preTranslate, scale: frameScale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  // Lift the static upper thigh hold-down roller (`node_11_c1` & its end-caps/mount at raw Y=0.605, Z=0.300)
  // upward by +0.282m so its bottom sits cleanly at Y = 0.634m right ON TOP of seated athlete thighs (zero thigh collision!)
  const thighRollerLiftY = 0.282;
  let liftedThighParts = 0;
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    const isThighRoller =
      b.center[1] > 0.34 &&
      b.center[1] < 0.45 &&
      b.center[2] > 0.45 &&
      b.center[2] < 0.60 &&
      b.min[0] > -0.40 &&
      b.max[0] < 0.32;
    if (isThighRoller) {
      for (let i = 1; i < p.positions.length; i += 3) p.positions[i] += thighRollerLiftY;
      p.bounds = computeBounds(p.positions);
      liftedThighParts++;
    }
  }
  const pivotRaw = [0.268, 0.750, 0.246];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: frameScale, translate: [0, dy, dz] });

  // Bolt the lifted thigh hold-down roller bracket cleanly back to the cam pivot housing via steel strut!
  const thighMountEnd = transformPoint([-0.076, 0.605, 0.300], { preTranslate, scale: frameScale, translate: [0, dy + thighRollerLiftY, dz] });
  const thighMountBase = transformPoint([-0.155, 0.750, 0.246], { preTranslate, scale: frameScale, translate: [0, dy, dz] });
  frameDoc.parts.push(
    makeCylinderPart(thighMountBase, thighMountEnd, 0.022, 10, 'seated_curl_thigh_pad_strut')
  );
  console.log(`  Lifted ${liftedThighParts} upper thigh-stabilizer roller parts by +${thighRollerLiftY}m + bolted strut`);

  // Bake arm local origin strictly at pivotRaw!
  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale: armScale,
  });

  const rollerRaw = [0.268, 0.430, 0.044];
  const rollerRestLocal = [
    (rollerRaw[0] - pivotRaw[0]) * armScale[0],
    (rollerRaw[1] - pivotRaw[1]) * armScale[1],
    (rollerRaw[2] - pivotRaw[2]) * armScale[2],
  ];

  const fRes = finalizeAndSave(frameDoc, 'lm_seated_curl_frame.glb', {
    targetTris: 6200,
    protectTris: 260,
    dropTinyDim: 0.036,
    error: 0.026,
    maxDim: 256,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_seated_curl_arm.glb', {
    targetTris: 1800,
    protectTris: 160,
    dropTinyDim: 0.018,
    error: 0.022,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      rollerRestLocal: rollerRestLocal.map(fmt),
      armLenM: fmt(Math.hypot(rollerRestLocal[1], rollerRestLocal[2])),
      seatTopY: 0.461,
      seatCenterZ: fmt(-0.012 * frameScale[2] + dz),
      backrestFrontZ: fmt(-0.185 * frameScale[2] + dz),
      thighPadBottomY: fmt(0.540 * frameScale[1] + dy + thighRollerLiftY),
    },
  };
}

// ============================================================================
// 4 & 5. HIP ABDUCTOR & HIP ADDUCTOR (`artis_abductor.glb` + `artis_adductor.glb`)
// ============================================================================
function buildArtisHipMachine({ rawFile, prefix, seatCenterXRaw, padMatIdx, shellMatIdx, tubeMatIdx, footMatIdx, mode }) {
  console.log(`\nBuilding ${prefix}_{frame,pad_l,pad_r}.glb from ${rawFile} ...`);
  const raw = loadGlbDoc(resolveRawFile(rawFile));
  const exp = explodeDocComponents(raw, 2e-4);

  // Raw seat is centered at X = seatCenterXRaw, Z = +0.26, backrest at +Z (0.47..0.70), stack at -Z (-0.72..-0.51).
  // Two vertical pivot shafts sit at X = seatCenterXRaw ± 0.105, Z = +0.310!
  // We rotateY = Math.PI so backrest sits at -Z, athlete faces +Z, swing arms extend forward (+Z)!
  // Note: After rotateY = Math.PI, raw +X (right of raw seat) maps to -X (athlete's RIGHT side = pad_r),
  // and raw -X (left of raw seat) maps to +X (athlete's LEFT side = pad_l)!
  const pivotPosXRaw = seatCenterXRaw + 0.105; // -> becomes -X (Right side after rotY=PI)
  const pivotNegXRaw = seatCenterXRaw - 0.105; // -> becomes +X (Left side after rotY=PI)
  const pivotZRaw = 0.310;
  const pivotYRaw = 0.180;

  const padRParts = []; // raw +X side -> becomes athlete Right (-X) after rotY = PI
  const padLParts = []; // raw -X side -> becomes athlete Left (+X) after rotY = PI
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    const relX = cx - seatCenterXRaw;

    // Thigh pad cushion + backing shell + angled swing tube + lower footrest bar + BOTH pairs of foot pegs
    const isPadOrShell =
      (p.materialIndex === padMatIdx || p.materialIndex === shellMatIdx) &&
      cy > 0.54 &&
      cy < 0.76 &&
      cz > -0.25 &&
      cz < 0.16 &&
      Math.abs(relX) > 0.12;
    const isUpperSwingTube =
      p.materialIndex === tubeMatIdx &&
      cy > 0.18 &&
      cy < 0.72 &&
      cz > -0.15 &&
      cz < 0.34 &&
      b.size[1] > 0.30 &&
      Math.abs(relX) > 0.08;
    const isLowerFootArm =
      p.materialIndex === tubeMatIdx &&
      cy > 0.08 &&
      cy < 0.36 &&
      cz > -0.32 &&
      cz < 0.12 &&
      Math.abs(relX) > 0.12;
    const isFootPeg =
      p.materialIndex === footMatIdx &&
      cy > 0.10 &&
      cy < 0.27 &&
      cz > -0.32 &&
      cz < -0.02 &&
      Math.abs(relX) > 0.08;
    const isArmHardware =
      Math.max(...b.size) < 0.12 &&
      cy > 0.10 &&
      cy < 0.72 &&
      cz > -0.30 &&
      cz < 0.12 &&
      Math.abs(relX) > 0.15;

    if (isPadOrShell || isUpperSwingTube || isLowerFootArm || isFootPeg || isArmHardware) {
      if (p.materialIndex === padMatIdx || isUpperSwingTube || isLowerFootArm) p.forceProtect = true;
      if (relX > 0) padRParts.push(p);
      else padLParts.push(p);
    } else {
      // Protect structural floor rail, seat pedestal, and pivot shafts so Meshopt never gaps them!
      if (p.materialIndex === tubeMatIdx && Math.max(...b.size) > 0.14 && p.indices.length / 3 <= 600) {
        p.forceProtect = true;
      }
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, padL=${padLParts.length}, padR=${padRParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const padLDoc = cloneDoc(raw, padLParts);
  const padRDoc = cloneDoc(raw, padRParts);

  // Calibrate seat top (raw maxY=0.621 -> sitting contour ~0.60) to Y <= 0.462m: sy = 0.742 -> maxY = 0.4608m!
  // Shift dz = +0.44 so seated pelvis sits comfortably at Z = +0.16, backrest at Z = -0.12..+0.02, knees at Z = +0.52!
  const preTranslate = [-seatCenterXRaw, 0, 0];
  const rotateY = Math.PI;
  const scale = [0.94, 0.742, 0.92];
  const dz = 0.440;

  transformDoc(frameDoc, { preTranslate, rotateY, scale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotLWorld = transformPoint([pivotNegXRaw, pivotYRaw, pivotZRaw], {
    preTranslate,
    rotateY,
    scale,
    translate: [0, dy, dz],
  });
  const pivotRWorld = transformPoint([pivotPosXRaw, pivotYRaw, pivotZRaw], {
    preTranslate,
    rotateY,
    scale,
    translate: [0, dy, dz],
  });

  // Bake each swing pad's origin strictly at its vertical Y pivot shaft!
  transformDoc(padLDoc, {
    preTranslate: [-pivotNegXRaw, -pivotYRaw, -pivotZRaw],
    rotateY,
    scale,
  });
  transformDoc(padRDoc, {
    preTranslate: [-pivotPosXRaw, -pivotYRaw, -pivotZRaw],
    rotateY,
    scale,
  });

  const padLBounds = computeDocBounds(padLDoc);
  const padRBounds = computeDocBounds(padRDoc);

  const fRes = finalizeAndSave(frameDoc, `${prefix}_frame.glb`, {
    targetTris: 6200,
    protectTris: 480,
    protectMinDim: 0.12,
    dropTinyDim: 0.036,
    error: 0.025,
    maxDim: 256,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const lRes = finalizeAndSave(padLDoc, `${prefix}_pad_l.glb`, {
    targetTris: 1450,
    protectTris: 320,
    dropTinyDim: 0.015,
    error: 0.02,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const rRes = finalizeAndSave(padRDoc, `${prefix}_pad_r.glb`, {
    targetTris: 1450,
    protectTris: 320,
    dropTinyDim: 0.015,
    error: 0.02,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    lRes,
    rRes,
    meta: {
      mode,
      pivotL: pivotLWorld.map(fmt),
      pivotR: pivotRWorld.map(fmt),
      padCenterLocalL: padLBounds.center.map(fmt),
      padCenterLocalR: padRBounds.center.map(fmt),
      seatTopY: 0.461,
      seatCenterZ: fmt(-0.26 * scale[2] + dz),
      backrestFrontZ: fmt(-0.47 * scale[2] + dz),
    },
  };
}

// ============================================================================
// 6. SEATED CALF RAISE (`lm_seated_calf_frame.glb` + `lm_seated_calf_arm.glb` <- `seated_calf_pure.glb`)
// ============================================================================
function buildSeatedCalfAssets() {
  console.log('\n[6/10] Building lm_seated_calf_frame.glb + lm_seated_calf_arm.glb from seated_calf_pure.glb ...');
  const raw = loadGlbDoc(resolveRawFile('seated_calf_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const armParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cy = b.center[1], cz = b.center[2];

    const isSeatOrSeatPost =
      p.materialIndex === 8 ||
      (cz > 0.40 && cy > 0.20 && p.materialIndex === 5 && b.size[2] < 0.38) ||
      (p.materialIndex === 5 && b.min[1] < 0.14) ||
      (p.materialIndex === 7 && b.min[1] < 0.10) ||
      (p.materialIndex === 3 && b.min[1] < 0.12 && b.size[0] > 0.65);

    const isStaticStop =
      (p.materialIndex === 5 && b.min[0] < -0.10 && cz > -0.26 && cz < -0.10) ||
      (p.materialIndex === 7 && b.max[1] < 0.41 && cz > -0.26 && cz < -0.10);

    const isArm =
      !isSeatOrSeatPost &&
      !isStaticStop &&
      (p.materialIndex === 0 ||
        p.materialIndex === 1 ||
        p.materialIndex === 2 ||
        p.materialIndex === 4 ||
        p.materialIndex === 6 ||
        p.materialIndex === 9 ||
        (p.materialIndex === 5 && cy > 0.34 && cz < 0.56) ||
        (p.materialIndex === 3 && cy > 0.34) ||
        (p.materialIndex === 7 && cy > 0.41));

    if (isArm) {
      if (p.materialIndex === 2) p.forceProtect = true;
      armParts.push(p);
    } else {
      if (p.materialIndex === 8) p.forceProtect = true;
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const rotateY = Math.PI;
  const frameScale = [0.95, 0.87, 0.95];
  const armScale = [0.95, 0.95, 0.95];
  const dz = 0.44;

  transformDoc(frameDoc, { rotateY, scale: frameScale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [0, 0.390, 0.556];
  const pivotPos = transformPoint(pivotRaw, { rotateY, scale: frameScale, translate: [0, dy, dz] });

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    rotateY,
    scale: armScale,
  });

  const kneePadRaw = [0, 0.579, 0.215];
  const kneePadRelRaw = [kneePadRaw[0] - pivotRaw[0], kneePadRaw[1] - pivotRaw[1], kneePadRaw[2] - pivotRaw[2]];
  const kneePadLocal = transformPoint(kneePadRelRaw, { rotateY, scale: armScale });
  const footplateTopWorld = transformPoint([0, 0.198, -0.023], { rotateY, scale: frameScale, translate: [0, dy, dz] });

  const fRes = finalizeAndSave(frameDoc, 'lm_seated_calf_frame.glb', {
    targetTris: 5000,
    protectTris: 260,
    dropTinyDim: 0.025,
    error: 0.022,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_seated_calf_arm.glb', {
    targetTris: 1800,
    protectTris: 160,
    dropTinyDim: 0.022,
    error: 0.024,
    maxDim: 160,
    jpegQuality: 70,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      kneePadBottomLocal: kneePadLocal.map(fmt),
      seatTopY: fmt(0.530 * frameScale[1] + dy),
      seatCenterZ: fmt(-0.581 * frameScale[2] + dz),
      footplateTopWorld: footplateTopWorld.map(fmt),
    },
  };
}

// ============================================================================
// 7. STANDING CALF (`lm_standing_calf_frame.glb` + `lm_standing_calf_arm.glb` <- `standing_calf_sel900.glb`)
// ============================================================================
function buildStandingCalfAssets() {
  console.log('\n[7/10] Building lm_standing_calf_frame.glb + lm_standing_calf_arm.glb from standing_calf_sel900.glb ...');
  const raw = loadGlbDoc(resolveRawFile('standing_calf_sel900.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const armParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const isYoke =
      p.materialIndex === 5 ||
      (b.min[1] > 0.99 && b.min[0] > -0.16 && b.max[2] > -0.32);

    if (isYoke) {
      armParts.push(p);
    } else {
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const preTranslate = [-0.169, 0, 0];
  const rotateY = Math.PI;
  const scale = [1.02, 1.08, 1.02];
  const dz = 0.12;
  const yokeTelescopeRaiseY = 0.215;

  transformDoc(frameDoc, { preTranslate, rotateY });
  mirrorDocX(frameDoc);
  transformDoc(frameDoc, { scale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [0.169, 1.058, -0.217];
  const pivotBase = transformPoint(pivotRaw, { preTranslate, rotateY, mirrorX: true, scale, translate: [0, dy, dz] });
  const pivotPos = [pivotBase[0], pivotBase[1] + yokeTelescopeRaiseY, pivotBase[2]];

  frameDoc.parts.push(
    makeCylinderPart(
      [pivotBase[0], pivotBase[1] - 0.08, pivotBase[2]],
      [pivotPos[0], pivotPos[1] + 0.01, pivotPos[2]],
      0.024,
      6,
      'standing_calf_telescope_post'
    )
  );

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    rotateY,
  });
  mirrorDocX(armDoc);
  transformDoc(armDoc, { scale });

  const padUnderRelRaw = [0, 1.256 - pivotRaw[1], 0.083 - pivotRaw[2]];
  const padUnderLocal = transformPoint(padUnderRelRaw, { rotateY, mirrorX: true, scale });
  const footBlockTopWorld = transformPoint([0.169, 0.135, 0.060], {
    preTranslate,
    rotateY,
    mirrorX: true,
    scale,
    translate: [0, dy, dz],
  });

  const fRes = finalizeAndSave(frameDoc, 'lm_standing_calf_frame.glb', {
    targetTris: 5800,
    protectTris: 160,
    dropTinyDim: 0.042,
    error: 0.035,
    maxDim: 224,
    jpegQuality: 70,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_standing_calf_arm.glb', {
    targetTris: 1850,
    protectTris: 120,
    dropTinyDim: 0.028,
    error: 0.032,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      shoulderPadBottomLocal: padUnderLocal.map(fmt),
      shoulderPadBottomWorldRestY: fmt(pivotPos[1] + padUnderLocal[1]),
      shoulderPadHalfSpacingX: fmt(0.169 * scale[0]),
      footBlockTopWorld: footBlockTopWorld.map(fmt),
      handleWorldRest: transformPoint([0.169 + 0.25, 1.28, -0.14], {
        preTranslate,
        rotateY,
        mirrorX: true,
        scale,
        translate: [0, dy + yokeTelescopeRaiseY, dz],
      }).map(fmt),
    },
  };
}

// ============================================================================
// 8. REAR KICK / GLUTE KICKBACK (`lm_rear_kick_frame.glb` + `lm_rear_kick_arm.glb` <- `rear_kick_pure.glb`)
// ============================================================================
function buildRearKickAssets() {
  console.log('\n[8/10] Building lm_rear_kick_frame.glb + lm_rear_kick_arm.glb from rear_kick_pure.glb ...');
  const raw = loadGlbDoc(resolveRawFile('rear_kick_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const armParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];

    const isYellowOrPlate =
      p.materialIndex === 2 || p.materialIndex === 4 || p.materialIndex === 5 || p.materialIndex === 7;
    const isFootplateAssembly =
      p.materialIndex === 3 && cz > 0.22 && cy > 0.22 && cy < 1.22;
    const isFootplateBracket =
      (p.materialIndex === 1 || p.materialIndex === 0) &&
      cz > 0.19 &&
      cy > 0.18 &&
      cy < 0.76 &&
      cx < 0.26;

    if (isYellowOrPlate || isFootplateAssembly || isFootplateBracket) {
      if (p.materialIndex === 2) p.forceProtect = true;
      armParts.push(p);
    } else {
      if (p.materialIndex === 6) p.forceProtect = true;
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const preTranslate = [0.189, 0, 0];
  const rotateY = Math.PI;
  const scale = [0.96, 0.96, 0.96];
  const dz = 0.04;

  transformDoc(frameDoc, { preTranslate, rotateY, scale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [0.184, 1.595, 0.101];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, rotateY, scale, translate: [0, dy, dz] });

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    rotateY,
    scale,
  });

  const footplateRelRaw = [-0.189 - pivotRaw[0], 0.445 - pivotRaw[1], 0.307 - pivotRaw[2]];
  const footplateRestLocal = transformPoint(footplateRelRaw, { rotateY, scale });
  const chestPadWorld = transformPoint([-0.189, 0.930, -0.281], { preTranslate, rotateY, scale, translate: [0, dy, dz] });

  const fRes = finalizeAndSave(frameDoc, 'lm_rear_kick_frame.glb', {
    targetTris: 5500,
    protectTris: 300,
    dropTinyDim: 0.02,
    error: 0.02,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_rear_kick_arm.glb', {
    targetTris: 1650,
    protectTris: 120,
    dropTinyDim: 0.018,
    error: 0.026,
    maxDim: 160,
    jpegQuality: 68,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      footplateRestLocal: footplateRestLocal.map(fmt),
      chestPadCenterWorld: chestPadWorld.map(fmt),
      standingPlatformY: fmt(0.105 * scale[1] + dy),
    },
  };
}

// ============================================================================
// 9. HIP THRUST (`lm_hip_thrust_frame.glb` + `lm_hip_thrust_arm.glb` <- `hip_thrust_pure.glb`)
// ============================================================================
function buildHipThrustAssets() {
  console.log('\n[9/10] Building lm_hip_thrust_frame.glb + lm_hip_thrust_arm.glb from hip_thrust_pure.glb ...');
  const raw = loadGlbDoc(resolveRawFile('hip_thrust_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const armParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];

    const isArmMat =
      p.materialIndex === 0 ||
      p.materialIndex === 1 ||
      p.materialIndex === 2 ||
      p.materialIndex === 4 ||
      p.materialIndex === 8;
    const isHipRollerPad = p.materialIndex === 3 && b.min[1] > 0.70 && cz > -0.20;
    const isRollerMountOrHorn =
      (p.materialIndex === 5 || p.materialIndex === 6 || p.materialIndex === 7) &&
      b.min[1] > 0.72 &&
      cz > -0.25 &&
      cz < 0.56 &&
      !(cx < -0.27 && b.size[1] > 0.30);

    const isStaticRearPivotMount =
      (p.materialIndex === 5 && cz < -0.50) ||
      (p.materialIndex === 7 && cz < -0.25) ||
      (p.materialIndex === 5 && cx < -0.27 && b.max[1] < 0.82 && cz < -0.09);

    if ((isArmMat || isHipRollerPad || isRollerMountOrHorn) && !isStaticRearPivotMount) {
      armParts.push(p);
    } else {
      if (p.materialIndex === 3) p.forceProtect = true;
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const preTranslate = [-0.217, 0, 0];
  const s = 0.90;
  const dz = 0.05;

  transformDoc(frameDoc, { preTranslate, scale: s });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [-0.195, 0.910, -0.710];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: s, translate: [0, dy, dz] });

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale: s,
  });

  const rollerRestLocal = [
    (0.217 - pivotRaw[0]) * s,
    (0.831 - pivotRaw[1]) * s,
    (-0.048 - pivotRaw[2]) * s,
  ];
  const backPadTopWorld = transformPoint([0.217, 0.821, -0.379], { preTranslate, scale: s, translate: [0, dy, dz] });
  const footplateCenterWorld = transformPoint([0.217, 0.454, 0.500], { preTranslate, scale: s, translate: [0, dy, dz] });

  const fRes = finalizeAndSave(frameDoc, 'lm_hip_thrust_frame.glb', {
    targetTris: 5800,
    protectTris: 260,
    dropTinyDim: 0.028,
    error: 0.024,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_hip_thrust_arm.glb', {
    targetTris: 1650,
    protectTris: 120,
    dropTinyDim: 0.024,
    error: 0.028,
    maxDim: 160,
    jpegQuality: 68,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      rollerRestLocal: rollerRestLocal.map(fmt),
      rollerRadiusM: fmt(0.090 * s),
      backPadFrontTopWorld: backPadTopWorld.map(fmt),
      footplateCenterWorld: footplateCenterWorld.map(fmt),
    },
  };
}

// ============================================================================
// 10. LEVERAGE DEADLIFT / SHRUG (`lm_deadlift_frame.glb` + `lm_deadlift_arm.glb` <- `deadlift_pure.glb`)
// ============================================================================
function buildDeadliftMachineAssets() {
  console.log('\n[10/10] Building lm_deadlift_frame.glb + lm_deadlift_arm.glb from deadlift_pure.glb ...');
  const raw = loadGlbDoc(resolveRawFile('deadlift_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const armParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cy = b.center[1], cz = b.center[2];

    const isArmMat =
      p.materialIndex === 2 ||
      p.materialIndex === 8 ||
      p.materialIndex === 9 ||
      p.materialIndex === 10;
    const isHandlesOrHorns =
      p.materialIndex === 1 && cz > 0.20 && cy > 0.16;
    const isHandleBracketOrCollar =
      (p.materialIndex === 5 && cz > 0.30 && cy > 0.22) ||
      (p.materialIndex === 6 && cz > 0.20 && cy > 0.24) ||
      (p.materialIndex === 3 && cz > 0.22 && cz < 0.33 && cy > 0.17 && cy < 0.27);

    if (isArmMat || isHandlesOrHorns || isHandleBracketOrCollar) {
      armParts.push(p);
    } else {
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  const scale = [1.12, 1.15, 1.00];
  const dz = -0.57;

  transformDoc(frameDoc, { scale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [0, 0.673, -0.5255];
  const pivotPos = transformPoint(pivotRaw, { scale, translate: [0, dy, dz] });

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale,
  });

  const lowHandleLocal = [
    0.295 * scale[0],
    (0.220 - pivotRaw[1]) * scale[1],
    (0.648 - pivotRaw[2]) * scale[2],
  ];
  const highHandleLocal = [
    0.350 * scale[0],
    (0.410 - pivotRaw[1]) * scale[1],
    (0.570 - pivotRaw[2]) * scale[2],
  ];

  const fRes = finalizeAndSave(frameDoc, 'lm_deadlift_frame.glb', {
    targetTris: 5400,
    protectTris: 180,
    dropTinyDim: 0.036,
    error: 0.032,
    maxDim: 224,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_deadlift_arm.glb', {
    targetTris: 1950,
    protectTris: 140,
    dropTinyDim: 0.028,
    error: 0.03,
    maxDim: 160,
    jpegQuality: 70,
    alreadyExploded: true,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      lowHandleLocalL: lowHandleLocal.map(fmt),
      highHandleLocalL: highHandleLocal.map(fmt),
      lowHandleWorldRestL: [
        fmt(pivotPos[0] + lowHandleLocal[0]),
        fmt(pivotPos[1] + lowHandleLocal[1]),
        fmt(pivotPos[2] + lowHandleLocal[2]),
      ],
      highHandleWorldRestL: [
        fmt(pivotPos[0] + highHandleLocal[0]),
        fmt(pivotPos[1] + highHandleLocal[1]),
        fmt(pivotPos[2] + highHandleLocal[2]),
      ],
      innerClearWidthM: fmt(0.499 * scale[0]),
    },
  };
}

// ============================================================================
// RUN ALL BUILDS & EMIT CALIBRATED METADATA
// ============================================================================
console.log(`Building Lower-Body Machinery GLBs\n  PROBE_DIR: ${PROBE_DIR}\n  OUT_DIR:   ${OUT_DIR}`);

const smith = buildSmithMachineAssets();
const hackSquat = buildHackSquatAssets();
const seatedCurl = buildSeatedLegCurlAssets();

console.log('\n[4/10] Artis Hip Abductor ...');
const hipAbductor = buildArtisHipMachine({
  rawFile: 'artis_abductor.glb',
  prefix: 'lm_hip_abductor',
  seatCenterXRaw: 0.142,
  padMatIdx: 7,
  shellMatIdx: 4,
  tubeMatIdx: 5,
  footMatIdx: 10,
  mode: 'abductor',
});

console.log('\n[5/10] Artis Hip Adductor ...');
const hipAdductor = buildArtisHipMachine({
  rawFile: 'artis_adductor.glb',
  prefix: 'lm_hip_adductor',
  seatCenterXRaw: 0.055,
  padMatIdx: 15,
  shellMatIdx: 3,
  tubeMatIdx: 10,
  footMatIdx: 14,
  mode: 'adductor',
});

const seatedCalf = buildSeatedCalfAssets();
const standingCalf = buildStandingCalfAssets();
const rearKick = buildRearKickAssets();
const hipThrust = buildHipThrustAssets();
const deadlift = buildDeadliftMachineAssets();

const summary = {
  smith: smith.meta,
  hackSquat: hackSquat.meta,
  seatedLegCurl: seatedCurl.meta,
  hipAbductor: hipAbductor.meta,
  hipAdductor: hipAdductor.meta,
  seatedCalf: seatedCalf.meta,
  standingCalf: standingCalf.meta,
  rearKick: rearKick.meta,
  hipThrust: hipThrust.meta,
  leverageDeadlift: deadlift.meta,
};

console.log('\n=== CALIBRATED METADATA FOR src/equipment/categories/lowerBodyMachines.js ===');
console.log(JSON.stringify(summary, null, 2));
