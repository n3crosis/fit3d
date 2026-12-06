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
  finalizeGlbDoc,
  pruneFloatingDust,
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
 * Component-aware simplification & integrity repair via `glb_toolkit.mjs#finalizeGlbDoc`:
 *   - 2-manifold back-to-back CAD deduplication (fixes Selection 700/900 & Pure Strength shrouds)
 *   - Per-component simplification with hard triangle floors, <= 0.015 error cap & area/extent guards
 *   - Automatic inverted-shell / flipped-normal repair + `doubleSided: true` on open thin shells
 *   - Lossless vertex dedup + `KHR_mesh_quantization` strictly <= `maxKb` (<= 400 KB)
 */
function finalizeAndSave(
  doc,
  filename,
  {
    targetTris = 11000,
    dropTinyDim = 0.025,
    pruneDust = false,
    pruneDustOpts = {},
    error = 0.015,
    maxError = 0.015,
    maxDim = 256,
    jpegQuality = 78,
    creaseDeg = 44,
    alreadyExploded = false,
    maxKb = 365,
  } = {}
) {
  const finalDoc = finalizeGlbDoc(doc, {
    targetTris,
    error: Math.min(error, maxError),
    maxError,
    creaseDeg,
    dropTinyDim,
    pruneDust,
    pruneDustOpts,
    maxDim,
    jpegQuality,
    alreadyExploded,
    maxKb,
  });
  const outPath = path.join(OUT_DIR, filename);
  const res = saveGlbDoc(finalDoc, outPath, { ensureIntegrity: false, quantize: true, deduplicate: true });
  const inv = finalDoc._lastIntegrityStats?.invertedShellsFixed || 0;
  console.log(
    `  SAVED ${filename.padEnd(28)} | ${String(res.kb).padStart(4)} KB | ${String(res.tris).padStart(5)} tris | ${res.parts} mats | ${res.images} imgs | invFixed=${inv} | min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)}`
  );
  return res;
}

function translatePartX(part, dx) {
  const pos = part.positions;
  for (let i = 0; i < pos.length; i += 3) pos[i] += dx;
  part.bounds = computeBounds(pos);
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
  let strippedUnbrandedBarPlates = 0;
  let strippedUnbrandedStoragePlates = 0;
  let keptCenterSleeve = 0;

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    const maxSize = Math.max(...b.size);

    // Center barbell sleeve (`node_2_c4`: |cx|<0.05, sz=[0.45,0.08,0.08]):
    // Raw 80mm-dia bulky foam pad collides with chest/neck on Smith bench/squat, so slim it radially
    // onto the 28mm Olympic shaft as a sleek 34mm-dia black center collar sleeve (zero chest clip, intact sleeve!).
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
      const pos = p.positions;
      const radialScale = 0.017 / 0.040;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] = 1.548 + (pos[i + 1] - 1.548) * radialScale;
        pos[i + 2] = 0.399 + (pos[i + 2] - 0.399) * radialScale;
      }
      p.bounds = computeBounds(pos);
      p.forceProtect = true;
      barParts.push(p);
      keptCenterSleeve++;
      continue;
    }

    // Static frame catch-pin lugs along the vertical columns (`node_1_c12..c20` & `node_1_c41..c49` at cz=0.341, sz<=0.04)
    // MUST stay on the static frame so 0 floating lock-pin stubs detach into `lm_smith_bar.glb`!
    const isStaticCatchPin =
      p.materialIndex === 1 &&
      cz < 0.36 &&
      maxSize < 0.06 &&
      Math.abs(cx) > 0.54 &&
      Math.abs(cx) < 0.62;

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
      !isStaticCatchPin &&
      p.materialIndex === 1 &&
      cy > 1.38 &&
      cy < 1.72 &&
      cz > 0.36 &&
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
      !isStaticCatchPin &&
      maxSize < 0.12 &&
      cy > 1.40 &&
      cy < 1.70 &&
      cz > 0.36 &&
      cz < 0.50 &&
      Math.abs(cx) > 0.54;

    if (isBarShaft || isBarSleeveOrCollar || isCarriage || isLoadedPlate || isTinyCarriageHardware) {
      // USER BUG #2 FIX: Raw Smith bar sandwiches an unbranded flat-grey `mat[5]` middle plate
      // (`|cx| ≈ 0.790`) between two real `mat[6]` TECHNOGYM 20 plates (`|cx| ≈ 0.756` inner & `0.824` outer)!
      // Strip the unbranded middle `mat[5]` plate + its middle grip inserts, and slide the outer `mat[6]`
      // TECHNOGYM 20 plate + its grip inserts inward by 0.034m flush against the inner `mat[6]` plate!
      if (isLoadedPlate && p.materialIndex === 5) {
        strippedUnbrandedBarPlates++;
        continue;
      }
      if (isBarSleeveOrCollar && b.size[0] < 0.06 && Math.abs(cx) > 0.773 && Math.abs(cx) < 0.806) {
        continue; // middle mat[5] plate's grip inserts
      }
      if ((isLoadedPlate || (isBarSleeveOrCollar && b.size[0] < 0.06)) && Math.abs(cx) > 0.806) {
        translatePartX(p, cx > 0 ? -0.034 : 0.034);
      }
      if (isBarShaft || isLoadedPlate) p.forceProtect = true;
      barParts.push(p);
    } else {
      // GATE 4 FIX: Strip the 6 unbranded middle `mat[5]` storage plates (`|cx| ≈ 0.738`, `cz < 0`)
      // and slide the 6 outermost `mat[6]` TECHNOGYM 20 storage plates (`|cx| > 0.745`, `cz < 0`)
      // inward by 0.025m flush against the inner `mat[6]` storage plates (100% branded Technogym plates!).
      if (p.materialIndex === 5 && cz <= 0.15) {
        strippedUnbrandedStoragePlates++;
        continue;
      }
      if (p.materialIndex === 6 && cz <= 0.15 && Math.abs(cx) > 0.745) {
        translatePartX(p, cx > 0 ? -0.025 : 0.025);
      }
      // Seat the 6 storage pegs (`node_2_c11/14/19/22/25/76`) & their plates flush into the rear frame uprights
      // (eliminating the 23.4mm peg/plate gap without clipping the rear brace)!
      if (p.materialIndex === 2 && cz < -0.20 && Math.abs(cx) > 0.65 && b.size[0] > 0.10 && b.size[0] < 0.22) {
        const pos = p.positions;
        const innerExtend = cx > 0 ? -0.045 : 0.045;
        for (let i = 0; i < pos.length; i += 3) {
          if (Math.abs(pos[i]) < 0.72) pos[i] += innerExtend;
        }
        p.bounds = computeBounds(pos);
        p.forceProtect = true;
      }
      // Protect vertical chrome guide rods (`node_3_c1/c2`) and frame crossbars
      if (p.materialIndex === 3 && b.size[1] > 1.5) p.forceProtect = true;
      if (p.materialIndex === 0 && (b.size[0] > 0.8 || b.size[1] > 1.5 || b.size[2] > 0.8)) {
        p.forceProtect = true;
      }
      frameParts.push(p);
    }
  }
  console.log(
    `  Split: frame=${frameParts.length}, bar=${barParts.length}, centerSleeve=${keptCenterSleeve}, strippedUnbranded(bar=${strippedUnbrandedBarPlates}, storage=${strippedUnbrandedStoragePlates})`
  );

  const frameDoc = cloneDoc(raw, frameParts);
  const barDoc = cloneDoc(raw, barParts);

  // Raw bar center = [-0.001, 1.548, 0.399]; raw vertical guide rods at X = ±0.633, Z = 0.443 (pure vertical!)
  // Strict 1:1 real-world uniform scale (1.0, 1.0, 1.0): raw clear interior width = 1.175m (>= 0.88m max grip!).
  // Translate so guide-rail bar center sits strictly on X = 0.000, Z = 0.000, floor grounded Y = 0.000!
  const barCenterRaw = [-0.001, 1.548, 0.399];
  const sx = 1.0;
  const sy = 1.0;
  const sz = 1.0;

  transformDoc(frameDoc, {
    preTranslate: [-barCenterRaw[0], 0, -barCenterRaw[2]],
    scale: [sx, sy, sz],
    groundY: 0,
  });

  // Bake bar local origin strictly at bar shaft center (0, 0, 0) at strict 1:1 scale!
  transformDoc(barDoc, {
    preTranslate: [-barCenterRaw[0], -barCenterRaw[1], -barCenterRaw[2]],
    scale: [sx, sy, sz],
  });

  const fRes = finalizeAndSave(frameDoc, 'lm_smith_frame.glb', {
    targetTris: 12000,
    dropTinyDim: 0.022,
    pruneDust: true,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 365,
  });
  const bRes = finalizeAndSave(barDoc, 'lm_smith_bar.glb', {
    targetTris: 4800,
    dropTinyDim: 0.018,
    pruneDust: true,
    error: 0.012,
    maxDim: 256,
    jpegQuality: 80,
    alreadyExploded: true,
    maxKb: 185,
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

  // Strict 1:1 real-world uniform scale (1.0, 1.0, 1.0)!
  // Shift dz = -0.60 so athlete's standing feet on footplate sit near Z = +0.45, pelvis near Z = -0.40!
  const s = 1.0;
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
    targetTris: 12000,
    dropTinyDim: 0.024,
    pruneDust: true,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 360,
  });
  const sRes = finalizeAndSave(sledDoc, 'lm_hack_squat_sled.glb', {
    targetTris: 4200,
    dropTinyDim: 0.020,
    error: 0.014,
    maxDim: 224,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 185,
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
// 3. SEATED LEG CURL (`lm_seated_curl_frame.glb` + `lm_seated_curl_arm.glb` <- `leg_curl_sel700.glb`)
// ============================================================================
function buildSeatedLegCurlAssets() {
  console.log('\n[3/10] Building lm_seated_curl_frame.glb + lm_seated_curl_arm.glb from leg_curl_sel700.glb (1:1 scale) ...');
  const raw = loadGlbDoc(resolveRawFile('leg_curl_sel700.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Raw `leg_curl_sel700.glb` already faces +Z!
  // Seat cushion center X = +0.231, Y = 0.494..0.648, Z = -0.242..+0.125; weight stack on -X (-0.329).
  // Cam pivot axle sits at raw [0.231, 0.752, 0.419] (`node_5_c9` hub center)!
  const seatCenterXRaw = 0.231;
  const pivotRaw = [seatCenterXRaw, 0.752, 0.419];

  const armParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    const maxDim = Math.max(...b.size);

    const isLowerRoller = p.materialIndex === 10 && cy < 0.48 && cz > 0.30;
    const isLowerArmBeam =
      p.materialIndex === 6 &&
      cx > -0.26 &&
      cx < 0.08 &&
      cy > 0.33 &&
      cy < 0.62 &&
      cz > 0.36;
    const isLowerRollerCaps =
      (p.materialIndex === 5 || p.materialIndex === 4) &&
      cy > 0.32 &&
      cy < 0.46 &&
      cz > 0.36 &&
      cx > -0.16;
    const isLowerSmallHardware =
      maxDim < 0.09 &&
      cy > 0.30 &&
      cy < 0.48 &&
      cz > 0.36 &&
      cx > -0.22;

    if (isLowerRoller || isLowerArmBeam || isLowerRollerCaps || isLowerSmallHardware) {
      armParts.push(p);
    } else {
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  // Strict 1:1 real-world uniform scale (1.0, 1.0, 1.0)!
  const preTranslate = [-seatCenterXRaw, 0, 0];
  const dz = 0.12;

  transformDoc(frameDoc, { preTranslate, scale: 1.0 });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: 1.0, translate: [0, dy, dz] });

  // REAL ADJUSTABLE SETTING 1: Slide backrest carriage (+0.06m Z, +0.019m Y) along sloped chrome rail
  // so rear seat pocket stays roomy (Z=-0.095..+0.09) with back flush & knees aligned to cam pivot!
  const backSlideZ = 0.06;
  const backSlideY = backSlideZ * 0.319;
  let slidBackParts = 0;
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    const isBackrestCarriage =
      Math.abs(b.center[0]) < 0.25 &&
      b.center[1] > 0.40 + dy &&
      b.center[2] < -0.10 + dz &&
      b.max[2] < 0.05 + dz;
    if (isBackrestCarriage) {
      for (let i = 0; i < p.positions.length; i += 3) {
        p.positions[i + 1] += backSlideY;
        p.positions[i + 2] += backSlideZ;
      }
      p.bounds = computeBounds(p.positions);
      slidBackParts++;
    }
  }

  // REAL ADJUSTABLE SETTING 2: Pivot the ENTIRE upper thigh hold-down roller assembly (cushion `node_10_c1`,
  // endcaps `node_3_c48`/`node_5_c10`/`node_5_c31`, AND its horizontal steel connecting arm `node_6_c11`!)
  // together around cam pivot `pivotPos` by -2.96 rad (-169.6°) so the pad swings cleanly OVER & FLUSH ON TOP
  // of the seated athlete's distal quads (bottomY≈0.818m) with knees aligned on cam pivot!
  const thighArmRotX = -2.96;
  const cT = Math.cos(thighArmRotX);
  const sT = Math.sin(thighArmRotX);
  let rotatedThighParts = 0;
  let thighPadBottomY = 0.755;
  let thighPadCenterZ = 0.41;
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    const isThighRollerArm =
      b.center[0] > -0.46 &&
      b.center[2] > 0.42 + dz &&
      b.center[1] > 0.58 + dy &&
      b.center[1] < 0.75 + dy;
    if (isThighRollerArm) {
      const pos = p.positions;
      const norm = p.normals;
      for (let i = 0; i < pos.length; i += 3) {
        const ly = pos[i + 1] - pivotPos[1];
        const lz = pos[i + 2] - pivotPos[2];
        pos[i + 1] = pivotPos[1] + ly * cT - lz * sT;
        pos[i + 2] = pivotPos[2] + ly * sT + lz * cT;
        if (norm) {
          const ny = norm[i + 1];
          const nz = norm[i + 2];
          norm[i + 1] = ny * cT - nz * sT;
          norm[i + 2] = ny * sT + nz * cT;
        }
      }
      p.bounds = computeBounds(pos);
      if (p.materialIndex === 10) {
        thighPadBottomY = p.bounds.min[1];
        thighPadCenterZ = p.bounds.center[2];
      }
      if (p.materialIndex === 6) p.forceProtect = true;
      rotatedThighParts++;
    }
  }
  console.log(
    `  Real Sel700 adjustments: slid ${slidBackParts} backrest parts (+${backSlideZ}m), pivoted ${rotatedThighParts} thigh-roller parts (${thighArmRotX} rad, bottomY=${fmt(thighPadBottomY)}m, centerZ=${fmt(thighPadCenterZ)}m)`
  );

  let handleWorldL = [0.269, 0.528 + dy, -0.106 + dz];
  for (const p of frameDoc.parts) {
    if (p.materialIndex === 5 && p.bounds.center[0] > 0.22 && p.bounds.center[1] > 0.45 && p.bounds.center[1] < 0.60) {
      handleWorldL = p.bounds.center.map(fmt);
      break;
    }
  }

  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale: 1.0,
  });

  // REAL ADJUSTABLE SETTING 3: Set the 5-hole shin-length pull-pin on the ankle roller carriage (+0.032m up the
  // swing arm from lowest hole) so roller radius (0.346m) matches a 1.75m adult's knee-to-Achilles length 1:1!
  const shinPinLiftY = 0.032;
  for (const p of armDoc.parts) {
    if (p.bounds.center[1] < -0.32 && p.bounds.size[1] < 0.22) {
      for (let i = 1; i < p.positions.length; i += 3) p.positions[i] += shinPinLiftY;
      p.bounds = computeBounds(p.positions);
    }
  }

  const rollerRaw = [0.238, 0.374 + shinPinLiftY, 0.436];
  const rollerRestLocal = [0, rollerRaw[1] - pivotRaw[1], rollerRaw[2] - pivotRaw[2]];

  const fRes = finalizeAndSave(frameDoc, 'lm_seated_curl_frame.glb', {
    targetTris: 14500,
    dropTinyDim: 0.025,
    pruneDust: true,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 365,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_seated_curl_arm.glb', {
    targetTris: 3400,
    dropTinyDim: 0.016,
    error: 0.014,
    maxDim: 192,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 145,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      rollerRestLocal: rollerRestLocal.map(fmt),
      armLenM: fmt(Math.hypot(rollerRestLocal[1], rollerRestLocal[2])),
      seatTopY: fmt(0.606 + dy),
      seatCenterZ: fmt(-0.059 + dz),
      backrestFrontZ: fmt(-0.275 + dz + backSlideZ),
      thighPadBottomY: fmt(thighPadBottomY),
      handleWorldL,
    },
  };
}

// ============================================================================
// 4 & 5. HIP ABDUCTOR & HIP ADDUCTOR (`abductor_sel900.glb` + `adductor_sel900.glb`, strict 1:1!)
// ============================================================================
function buildSel900HipMachine({ rawFile, prefix, seatCenterXRaw, pivotZRaw, padMatIdx, frameMatIdx, pegMatIdx, mode }) {
  console.log(`\nBuilding ${prefix}_{frame,pad_l,pad_r}.glb from ${rawFile} (1:1 scale) ...`);
  const raw = loadGlbDoc(resolveRawFile(rawFile));
  const exp = explodeDocComponents(raw, 2e-4);

  const pivotPosXRaw = seatCenterXRaw + 0.104; // -> becomes -X (Right side after rotY=PI)
  const pivotNegXRaw = seatCenterXRaw - 0.104; // -> becomes +X (Left side after rotY=PI)
  const pivotYRaw = 0.160;

  const padRParts = [];
  const padLParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    const relX = cx - seatCenterXRaw;
    const maxDim = Math.max(...b.size);

    const isThighPad =
      p.materialIndex === padMatIdx &&
      cy > 0.54 &&
      cy < 0.78 &&
      cz > -0.25 &&
      cz < 0.10 &&
      Math.abs(relX) > 0.06;
    const isVerticalPadArm =
      p.materialIndex === frameMatIdx &&
      cy > 0.24 &&
      cy < 0.44 &&
      cz > -0.26 &&
      cz < 0.04 &&
      b.size[1] > 0.35 &&
      Math.abs(relX) > 0.08;
    const isPadBracket =
      (p.materialIndex === frameMatIdx || p.materialIndex === pegMatIdx) &&
      cy > 0.48 &&
      cy < 0.58 &&
      cz > -0.22 &&
      cz < 0.05 &&
      b.size[1] < 0.18 &&
      b.size[2] < 0.28 &&
      Math.abs(relX) > 0.08;
    const isLowerSwingBeam =
      p.materialIndex === frameMatIdx &&
      cy > 0.24 &&
      cy < 0.36 &&
      cz > 0.04 &&
      cz < 0.25 &&
      b.size[2] > 0.24 &&
      Math.abs(relX) > 0.06;
    const isFootPeg =
      p.materialIndex === pegMatIdx &&
      cy > 0.09 &&
      cy < 0.26 &&
      cz > -0.32 &&
      cz < 0.03 &&
      Math.abs(relX) > 0.04;
    const isArmHardware =
      maxDim < 0.09 &&
      cy > 0.09 &&
      cy < 0.62 &&
      cz > -0.32 &&
      cz < 0.08 &&
      Math.abs(relX) > 0.07;

    if (isThighPad || isVerticalPadArm || isPadBracket || isLowerSwingBeam || isFootPeg || isArmHardware) {
      if (relX > 0) padRParts.push(p);
      else padLParts.push(p);
    } else {
      // Strip enclosed middle weight-stack slabs hidden behind the solid front/rear shroud (keeps top & bottom slabs!)
      const isStackPlate =
        p.materialIndex === pegMatIdx && b.size[0] > 0.45 && b.size[1] < 0.03 && b.size[2] < 0.14 && cy > 0.19 && cy < 0.50;
      if (isStackPlate) continue;
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, padL=${padLParts.length}, padR=${padRParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const padLDoc = cloneDoc(raw, padLParts);
  const padRDoc = cloneDoc(raw, padRParts);

  const preTranslate = [-seatCenterXRaw, 0, 0];
  const rotateY = Math.PI;
  const dz = 0.44;

  transformDoc(frameDoc, { preTranslate, rotateY, scale: 1.0 });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotLWorld = transformPoint([pivotNegXRaw, pivotYRaw, pivotZRaw], {
    preTranslate,
    rotateY,
    scale: 1.0,
    translate: [0, dy, dz],
  });
  const pivotRWorld = transformPoint([pivotPosXRaw, pivotYRaw, pivotZRaw], {
    preTranslate,
    rotateY,
    scale: 1.0,
    translate: [0, dy, dz],
  });

  transformDoc(padLDoc, {
    preTranslate: [-pivotNegXRaw, -pivotYRaw, -pivotZRaw],
    rotateY,
    scale: 1.0,
  });
  transformDoc(padRDoc, {
    preTranslate: [-pivotPosXRaw, -pivotYRaw, -pivotZRaw],
    rotateY,
    scale: 1.0,
  });

  function measurePadAndPeg(doc) {
    let padMin = [Infinity, Infinity, Infinity];
    let padMax = [-Infinity, -Infinity, -Infinity];
    let upperFootpegTop = null;
    let upperPegY = -Infinity;
    for (const p of doc.parts) {
      const b = p.bounds;
      if (p.materialIndex === padMatIdx && b.center[1] > 0.30) {
        for (let k = 0; k < 3; k++) {
          padMin[k] = Math.min(padMin[k], b.min[k]);
          padMax[k] = Math.max(padMax[k], b.max[k]);
        }
      } else if (p.materialIndex === pegMatIdx && b.center[1] > -0.05 && b.center[1] < 0.12 && b.size[1] < 0.08) {
        if (b.center[1] > upperPegY) {
          upperPegY = b.center[1];
          upperFootpegTop = [b.center[0], b.max[1], b.center[2]];
        }
      }
    }
    return {
      padCenter: [
        (padMin[0] + padMax[0]) * 0.5,
        (padMin[1] + padMax[1]) * 0.5,
        (padMin[2] + padMax[2]) * 0.5,
      ],
      upperFootpegTop: upperFootpegTop || [0, 0, 0],
    };
  }

  const mL = measurePadAndPeg(padLDoc);
  const mR = measurePadAndPeg(padRDoc);

  let handleWorldL = [0.268, 0.530 + dy, -0.341 + dz];
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    if (p.materialIndex === pegMatIdx && b.center[0] > 0.22 && b.center[1] > 0.48 && b.center[1] < 0.58 && b.center[2] > -0.05 && b.center[2] < 0.25) {
      handleWorldL = b.center.map(fmt);
      break;
    }
  }
  console.log(
    `  1:1 Selection 900 measured: padCenL=${fmtArr(mL.padCenter)} footpegL=${fmtArr(mL.upperFootpegTop)} handleL=${fmtArr(handleWorldL)}`
  );

  const fRes = finalizeAndSave(frameDoc, `${prefix}_frame.glb`, {
    targetTris: 14500,
    dropTinyDim: 0.026,
    pruneDust: true,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 74,
    alreadyExploded: true,
    maxKb: 375,
  });
  const lRes = finalizeAndSave(padLDoc, `${prefix}_pad_l.glb`, {
    targetTris: 3200,
    dropTinyDim: 0.015,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 140,
  });
  const rRes = finalizeAndSave(padRDoc, `${prefix}_pad_r.glb`, {
    targetTris: 3200,
    dropTinyDim: 0.015,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 140,
  });

  return {
    fRes,
    lRes,
    rRes,
    meta: {
      mode,
      pivotL: pivotLWorld.map(fmt),
      pivotR: pivotRWorld.map(fmt),
      padCenterLocalL: mL.padCenter.map(fmt),
      padCenterLocalR: mR.padCenter.map(fmt),
      footpegLocalL: mL.upperFootpegTop.map(fmt),
      footpegLocalR: mR.upperFootpegTop.map(fmt),
      handleWorldL,
      seatTopY: fmt(0.600 + dy),
      seatCenterZ: fmt(-0.271 + dz),
      backrestFrontZ: fmt(-0.433 + dz),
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
  const frameScale = [1.0, 1.0, 1.0];
  const armScale = [1.0, 1.0, 1.0];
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

  // REAL ADJUSTABLE SETTING: Raise telescoping knee-pad carriage (+0.125m along its real height-pin post)
  // from lowest shipping hole (Y=0.579m) to 1.75m adult seated distal-thigh height (Y=0.704m at 1:1 scale)!
  const carriageLiftY = 0.125;
  let liftedCarriage = 0;
  for (const p of armDoc.parts) {
    const b = p.bounds;
    const isCarriage =
      (p.materialIndex === 7 || p.materialIndex === 2) &&
      b.center[1] > 0.17 &&
      b.center[2] > 0.21 &&
      b.center[2] < 0.41;
    if (isCarriage) {
      for (let i = 1; i < p.positions.length; i += 3) p.positions[i] += carriageLiftY;
      p.bounds = computeBounds(p.positions);
      p.forceProtect = true;
      liftedCarriage++;
    }
  }
  armDoc.parts.push(
    makeCylinderPart([0, 0.24, 0.39], [0, 0.455, 0.39], 0.026, 2, 'seated_calf_telescope_post')
  );
  console.log(`  Raised ${liftedCarriage} telescoping seated-calf knee-pad carriage parts by +${carriageLiftY}m (1:1 scale)`);

  const kneePadRaw = [0, 0.579, 0.215];
  const kneePadRelRaw = [kneePadRaw[0] - pivotRaw[0], kneePadRaw[1] - pivotRaw[1], kneePadRaw[2] - pivotRaw[2]];
  const kneePadLocal = transformPoint(kneePadRelRaw, { rotateY, scale: armScale });
  kneePadLocal[1] += carriageLiftY;
  const footplateTopWorld = transformPoint([0, 0.198, -0.023], { rotateY, scale: frameScale, translate: [0, dy, dz] });

  let handleGripLocalL = [0.22, 0.535, 0.286];
  for (const p of armDoc.parts) {
    if (p.materialIndex === 7 && p.bounds.size[0] > 0.45 && p.bounds.size[1] < 0.06 && p.bounds.center[1] > 0.40) {
      handleGripLocalL = [0.22, fmt(p.bounds.center[1]), fmt(p.bounds.center[2])];
      break;
    }
  }

  const fRes = finalizeAndSave(frameDoc, 'lm_seated_calf_frame.glb', {
    targetTris: 9500,
    dropTinyDim: 0.022,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 320,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_seated_calf_arm.glb', {
    targetTris: 4200,
    dropTinyDim: 0.020,
    error: 0.014,
    maxDim: 224,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 185,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      kneePadBottomLocal: kneePadLocal.map(fmt),
      handleGripLocalL,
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
  const scale = [1.0, 1.0, 1.0];
  const dz = 0.12;
  const yokeTelescopeRaiseY = 0.265;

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

  let handleGripLocalL = [0.275, 0.138, 0.018];
  for (const p of armDoc.parts) {
    if (p.materialIndex === 7 && p.bounds.center[0] > 0.20 && p.bounds.size[1] > 0.10) {
      handleGripLocalL = [
        fmt((p.bounds.min[0] + p.bounds.max[0]) * 0.5 + 0.012),
        fmt(p.bounds.min[1] + 0.016),
        fmt(p.bounds.max[2] - 0.004),
      ];
      break;
    }
  }

  const fRes = finalizeAndSave(frameDoc, 'lm_standing_calf_frame.glb', {
    targetTris: 15500,
    dropTinyDim: 0.026,
    pruneDust: true,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 375,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_standing_calf_arm.glb', {
    targetTris: 3800,
    dropTinyDim: 0.020,
    pruneDust: true,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 165,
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
      handleGripLocalL,
      handleWorldRest: [
        fmt(pivotPos[0] + handleGripLocalL[0]),
        fmt(pivotPos[1] + handleGripLocalL[1]),
        fmt(pivotPos[2] + handleGripLocalL[2]),
      ],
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
  const scale = [1.0, 1.0, 1.0];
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
    targetTris: 9000,
    dropTinyDim: 0.018,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 320,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_rear_kick_arm.glb', {
    targetTris: 3400,
    dropTinyDim: 0.016,
    error: 0.014,
    maxDim: 224,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 165,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      footplateRestLocal: footplateRestLocal.map(fmt),
      chestPadCenterWorld: chestPadWorld.map(fmt),
      standingPlatformY: 0.0,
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
  const s = 1.0;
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

  let topHandleLocalY = 0.050;
  let topHandleLocalZ = 0.677;
  for (const p of armDoc.parts) {
    if (p.materialIndex === 7 && p.bounds.size[0] > 0.35 && p.bounds.size[1] < 0.06) {
      topHandleLocalY = fmt(p.bounds.center[1]);
      topHandleLocalZ = fmt(p.bounds.center[2]);
      break;
    }
  }

  const fRes = finalizeAndSave(frameDoc, 'lm_hip_thrust_frame.glb', {
    targetTris: 11000,
    dropTinyDim: 0.024,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 350,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_hip_thrust_arm.glb', {
    targetTris: 3600,
    dropTinyDim: 0.020,
    error: 0.014,
    maxDim: 224,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 165,
  });

  return {
    fRes,
    aRes,
    meta: {
      pivotPos: pivotPos.map(fmt),
      rollerRestLocal: rollerRestLocal.map(fmt),
      topHandleLocalY,
      topHandleLocalZ,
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
  console.log('\n[10/10] Building lm_deadlift_frame.glb + lm_deadlift_arm.glb from deadlift_pure.glb (1:1 scale) ...');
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

  const scale = [1.0, 1.0, 1.0];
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
    targetTris: 12000,
    dropTinyDim: 0.025,
    pruneDust: true,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 360,
  });
  const aRes = finalizeAndSave(armDoc, 'lm_deadlift_arm.glb', {
    targetTris: 4400,
    dropTinyDim: 0.020,
    error: 0.014,
    maxDim: 224,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 185,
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
// RUN ALL BUILDS & EMIT CALIBRATED 1:1 METADATA
// ============================================================================
const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7) || null;
const onlySet = onlyArg ? new Set(onlyArg.split(',').map((s) => s.trim())) : null;
const shouldBuild = (key) => !onlySet || onlySet.has(key);

console.log(`Building Lower-Body Machinery GLBs (STRICT 1:1 REAL-WORLD SCALE)\n  PROBE_DIR: ${PROBE_DIR}\n  OUT_DIR:   ${OUT_DIR}`);

const smith = shouldBuild('smith') ? buildSmithMachineAssets() : null;
const hackSquat = shouldBuild('hack_squat') ? buildHackSquatAssets() : null;
const seatedCurl = shouldBuild('seated_curl') ? buildSeatedLegCurlAssets() : null;

const hipAbductor = shouldBuild('hip_abductor')
  ? (console.log('\n[4/10] Selection 900 Hip Abductor (1:1) ...'),
    buildSel900HipMachine({
      rawFile: 'abductor_sel900.glb',
      prefix: 'lm_hip_abductor',
      seatCenterXRaw: -0.002,
      pivotZRaw: 0.319,
      padMatIdx: 1,
      frameMatIdx: 2,
      pegMatIdx: 0,
      mode: 'abductor',
    }))
  : null;

const hipAdductor = shouldBuild('hip_adductor')
  ? (console.log('\n[5/10] Selection 900 Hip Adductor (1:1) ...'),
    buildSel900HipMachine({
      rawFile: 'adductor_sel900.glb',
      prefix: 'lm_hip_adductor',
      seatCenterXRaw: -0.060,
      pivotZRaw: 0.307,
      padMatIdx: 5,
      frameMatIdx: 2,
      pegMatIdx: 0,
      mode: 'adductor',
    }))
  : null;

const seatedCalf = shouldBuild('seated_calf') ? buildSeatedCalfAssets() : null;
const standingCalf = shouldBuild('standing_calf') ? buildStandingCalfAssets() : null;
const rearKick = shouldBuild('rear_kick') ? buildRearKickAssets() : null;
const hipThrust = shouldBuild('hip_thrust') ? buildHipThrustAssets() : null;
const deadlift = shouldBuild('deadlift') ? buildDeadliftMachineAssets() : null;

const summary = {
  smith: smith?.meta,
  hackSquat: hackSquat?.meta,
  seatedLegCurl: seatedCurl?.meta,
  hipAbductor: hipAbductor?.meta,
  hipAdductor: hipAdductor?.meta,
  seatedCalf: seatedCalf?.meta,
  standingCalf: standingCalf?.meta,
  rearKick: rearKick?.meta,
  hipThrust: hipThrust?.meta,
  leverageDeadlift: deadlift?.meta,
};

console.log('\n=== CALIBRATED 1:1 METADATA FOR src/equipment/categories/lowerBodyMachines.js ===');
console.log(JSON.stringify(summary, null, 2));
