#!/usr/bin/env node
/**
 * Cardio Machines Drive GLB Processing Pipeline (with Real Split Articulated Moving Parts!)
 *
 * Processes 7 official Technogym glTF 2.0 `.glb` cardio models into studio-calibrated,
 * floor-grounded (Y = 0.000 m), athlete-facing-+Z, web-optimized `.glb` assets under
 * `public/models/equipment/cm_*.glb`:
 *
 *   1. Stationary Bike (`bike_rev.glb`):
 *        - `cm_bike_frame.glb`      (static frame, handlebars, console, saddle lowered ergonomically for 1.71 m rider)
 *        - `cm_bike_crank.glb`      (rotating bottom-bracket crank arms + spindles; origin at crank axle, rotX=0 -> L pin +Z)
 *        - `cm_bike_pedal_l.glb`    (level-orbiting Left pedal + cage; origin at pedal spindle)
 *        - `cm_bike_pedal_r.glb`    (level-orbiting Right pedal + cage; origin at pedal spindle)
 *   2. Elliptical / Cross Trainer (`artis_synchro.glb`):
 *        - `cm_elliptical_frame.glb`    (static chassis, console, rear flywheel housing; athlete facing +Z)
 *        - `cm_elliptical_arm_l.glb`    (Left upper swing arm + grip; origin at upper pivot, un-rotated neutral)
 *        - `cm_elliptical_arm_r.glb`    (Right upper swing arm + grip; origin at upper pivot, un-rotated neutral)
 *        - `cm_elliptical_pedal_l.glb`  (Left horizontal footplate + grip ribs; origin at top-center of sole)
 *        - `cm_elliptical_pedal_r.glb`  (Right horizontal footplate + grip ribs; origin at top-center of sole)
 *   3. Stepmill / Stair Climber (`artis_climb.glb`):
 *        - `cm_stepmill_frame.glb`  (static chassis, side cowls, console, handrails, dark inner stair-well backing)
 *        - `cm_stepmill_steps.glb`  (single pristine Technogym stair step unit — instanced 4x along cycling incline!)
 *   4. Treadmill (`my_run.glb`):
 *        - `cm_treadmill_frame.glb` (floor grounded, runner facing +Z, belt deck flat at Y = 0.160 m)
 *   5. SkiErg Machine (`skillup_wall_mounted.glb`):
 *        - `cm_skierg_frame.glb`    (grounded vertical tower + floor baseplate at Z = +0.72 m facing -Z; static cords/handles stripped)
 *        - `cm_skierg_handle.glb`   (extracted ergonomic ski handle, centered at palm grip; instanced L/R + live twin cables)
 *   6. Upper Body Ergometer / "Hands Bike" (`top_excite.glb`):
 *        - `cm_upper_erg_frame.glb` (static seat + column + console at scale 0.94, athlete seated facing +Z)
 *        - `cm_upper_erg_crank.glb` (rotating dual hand-crank arms + grips at chest height; origin at crank axle, rotX=0 -> L grip +Z)
 *   7. Rowing Ergometer (`skillrow.glb`):
 *        - `cm_rower_frame.glb`     (static monorail + flywheel + footstretchers + console; docked handle & seat stripped)
 *        - `cm_rower_seat.glb`      (sculpted sliding seat; origin at seat top-center on monorail)
 *        - `cm_rower_handle.glb`    (extracted ergonomic rowing bar; origin at handle midpoint + live taut cable)
 *
 * Emits exact ergonomic calibration JSON metadata to stdout for `src/equipment/categories/cardioMachines.js`
 * and Wave 2 `arch-cardio`.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import {
  loadGlbDoc,
  cloneDoc,
  explodeDocComponents,
  filterDocTriangles,
  mergePartsByMaterial,
  transformDoc,
  simplifyDocGeometry,
  finalizeGlbDoc,
  compressDocImages,
  saveGlbDoc,
  computeBounds,
  computeDocBounds,
} from './glb_toolkit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public/models/equipment');
const SCOUT_PROBE_DIR =
  process.env.SCOUT_PROBE_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/scout_probe';
const RAW_DIR =
  process.env.DRIVE_RAW_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';

fs.mkdirSync(OUT_DIR, { recursive: true });

const fmt = (n) => Number(n.toFixed(4));
const fmtArr = (a) => `[${a.map((x) => x.toFixed(3)).join(', ')}]`;

function resolveSourceGlb(filename) {
  for (const dir of [SCOUT_PROBE_DIR, RAW_DIR]) {
    const p = path.join(dir, filename);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Missing raw source GLB: ${filename} (searched ${SCOUT_PROBE_DIR} and ${RAW_DIR})`);
}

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

function makeBoxPart(min, max, materialIndex, name) {
  const sx = max[0] - min[0];
  const sy = max[1] - min[1];
  const sz = max[2] - min[2];
  const cx = (min[0] + max[0]) * 0.5;
  const cy = (min[1] + max[1]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  const geom = new THREE.BoxGeometry(sx, sy, sz);
  geom.translate(cx, cy, cz);
  return makeGeometryPart(geom, materialIndex, name);
}

function makeTiltedBoxPart(center, size, rotX, materialIndex, name) {
  const geom = new THREE.BoxGeometry(size[0], size[1], size[2]);
  geom.rotateX(rotX);
  geom.translate(center[0], center[1], center[2]);
  return makeGeometryPart(geom, materialIndex, name);
}

function makeCylPartX(xMin, xMax, y, z, radius, materialIndex, name, segs = 16) {
  const len = Math.abs(xMax - xMin);
  const geom = new THREE.CylinderGeometry(radius, radius, len, segs);
  geom.rotateZ(Math.PI / 2);
  geom.translate((xMin + xMax) * 0.5, y, z);
  return makeGeometryPart(geom, materialIndex, name, { forceProtect: true });
}

/**
 * Component-aware simplification, 2-manifold dedup, geometry integrity repair & quantization
 * via `finalizeGlbDoc()` — guarantees zero missing columns/shrouds, zero inverted shells,
 * zero floating dust, and strict `<= 400 KB` per GLB.
 */
function finalizeAndSave(
  doc,
  filename,
  {
    targetTris = 11000,
    dropTinyDim = 0.018,
    pruneDust = true,
    pruneDustOpts = {},
    error = 0.015,
    maxError = 0.015,
    maxDim = 256,
    jpegQuality = 78,
    creaseDeg = 44,
    alreadyExploded = false,
    maxKb = 360,
  } = {}
) {
  const merged = finalizeGlbDoc(doc, {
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
  const res = saveGlbDoc(merged, outPath, { ensureIntegrity: true, quantize: true, deduplicate: true });
  console.log(
    `  SAVED ${filename.padEnd(28)} | ${String(res.kb).padStart(5)} KB | ${String(res.tris).padStart(5)} tris | ${res.parts} mats | ${res.images} imgs | min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)}`
  );
  return res;
}

// ============================================================================
// 1. STATIONARY BIKE (`technogym_cycle.glb` — basic zero-TV My-line upright bike, strict 1:1!)
//    -> cm_bike_frame.glb, cm_bike_crank.glb, cm_bike_pedal_l.glb, cm_bike_pedal_r.glb
// ============================================================================
function buildStationaryBikeAssets() {
  console.log('\n[1/7] Building Stationary Bike (Technogym Cycle.glb, strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSourceGlb('technogym_cycle.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Raw Technogym Cycle has saddle at +Z and handlebars/phone-ledge at -Z -> rotateY(PI) so athlete faces +Z!
  // Exact bottom-bracket axle in raw coords: `(0, 0.297, +0.184)` -> world `(0, 0.297, -0.184)`!
  // Left pedal (raw -X -> world +X): spindle at raw `[-0.0905, 0.365, +0.030]` -> world `[+0.0905, 0.365, -0.030]`!
  // Right pedal (raw +X -> world -X): spindle at raw `[+0.0905, 0.229, +0.338]` -> world `[-0.0905, 0.229, -0.338]`!
  const CRANK_CENTER_RAW = [0, 0.297, 0.184];
  const SPINDLE_L_RAW = [-0.0905, 0.365, 0.030];
  const SPINDLE_R_RAW = [0.0905, 0.229, 0.338];
  const CRANK_DY = SPINDLE_L_RAW[1] - CRANK_CENTER_RAW[1]; // +0.068
  const CRANK_DZ_WORLD = -(SPINDLE_L_RAW[2] - CRANK_CENTER_RAW[2]); // +0.154 (after rotY=PI)
  const CRANK_RADIUS = Math.hypot(CRANK_DY, CRANK_DZ_WORLD); // 0.16835 m
  const CRANK_REST_ANGLE = Math.atan2(CRANK_DY, CRANK_DZ_WORLD); // +0.4158 rad (+23.82 deg)

  const crankParts = [];
  const pedalLParts = []; // raw -X -> world +X
  const pedalRParts = []; // raw +X -> world -X
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    const tris = p.indices.length / 3;

    // Crank disks (`node_14_c0/c1`) + left/right crank arms (`node_9_c2`, `node_10_c3`) + crank bolts
    const isHub = p.materialIndex === 14 && cy > 0.22 && cy < 0.38 && cz > 0.10 && cz < 0.27;
    const isCrankArm =
      (p.materialIndex === 9 && cx < -0.04 && cx > -0.10 && cy > 0.24 && cy < 0.40 && cz > -0.02 && cz < 0.25) ||
      (p.materialIndex === 10 && cx > 0.04 && cx < 0.10 && cy > 0.19 && cy < 0.36 && cz > 0.12 && cz < 0.38);

    // Omit closed over-instep plastic toe-cage strap arch (`tris === 1384` `node_8_c6` / `node_10_c1`)
    // so rider's shoes rest cleanly flat on the commercial platform pedals with 0 instep/toe piercing!
    const isToeCage = tris === 1384 && Math.abs(cx) > 0.10 && cy < 0.44;
    const isPedalL = !isCrankArm && !isHub && !isToeCage && cx < -0.085 && cy > 0.26 && cy < 0.45 && cz > -0.05 && cz < 0.14;
    const isPedalR = !isCrankArm && !isHub && !isToeCage && cx > 0.085 && cy > 0.14 && cy < 0.32 && cz > 0.24 && cz < 0.44;

    if (isHub || isCrankArm) {
      crankParts.push(p);
    } else if (isPedalL) {
      pedalLParts.push(p);
    } else if (isPedalR) {
      pedalRParts.push(p);
    } else if (isToeCage) {
      // Stripped cleanly (open flat commercial platform pedals)
    } else {
      frameParts.push(p);
    }
  }
  console.log(
    `  Split: frame=${frameParts.length}, crank=${crankParts.length}, pedalL=${pedalLParts.length}, pedalR=${pedalRParts.length}`
  );

  const frameDoc = cloneDoc(raw, frameParts);
  const crankDoc = cloneDoc(raw, crankParts);
  const pedalLDoc = cloneDoc(raw, pedalLParts);
  const pedalRDoc = cloneDoc(raw, pedalRParts);

  // Rotate frame 180 deg around Y (strict 1:1 `scale = 1.0`, athlete sits at -Z facing +Z!) and ground Y = 0
  transformDoc(frameDoc, { rotateY: Math.PI, groundY: 0 });
  const rawBounds = computeDocBounds(raw);
  const dyFrame = -rawBounds.min[1];
  const crankCenterWorld = [0, CRANK_CENTER_RAW[1] + dyFrame, -CRANK_CENTER_RAW[2]];

  // Slide the real telescoping saddle + seatpost cleanly DOWN the seat tube (`ΔY = -0.178 m, ΔZ = +0.062 m`)
  // so saddle top sits at Y = 0.850 m (ideal 1.71 m leg extension at strict 1:1 scale!)
  const SADDLE_DROP_Y = -0.178;
  const SADDLE_DROP_Z = 0.062;
  const bikeSaddleMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CM_BikeSaddleCushion',
    pbrMetallicRoughness: { baseColorFactor: [0.04, 0.042, 0.048, 1.0], metallicFactor: 0.06, roughnessFactor: 0.82 },
  });
  let loweredSaddleCount = 0;
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    const isSaddleAssembly =
      (b.min[1] > 0.64 && b.max[2] < -0.18) ||
      (p.materialIndex === 5 && b.max[2] < -0.18) ||
      (p.materialIndex === 6 && b.max[2] < -0.18);
    if (isSaddleAssembly) {
      const pos = p.positions;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] += SADDLE_DROP_Y;
        pos[i + 2] += SADDLE_DROP_Z;
      }
      p.bounds = computeBounds(pos);
      if (p.materialIndex === 5 || (p.materialIndex === 8 && p.bounds.size[0] > 0.16)) {
        p.materialIndex = bikeSaddleMatIdx;
        p.forceProtect = true;
      }
      loweredSaddleCount++;
    }
  }
  console.log(`  Lowered ${loweredSaddleCount} Technogym Cycle saddle/seatpost parts (dedicated saddle mat_${bikeSaddleMatIdx})`);

  // Assign a dedicated grip material EXCLUSIVELY to the outer handlebar grip sleeves (`|cx| > 0.22, cy > 1.12, cz > 0.26`)!
  const bikeGripMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CM_BikeHandlebarGrip',
    pbrMetallicRoughness: { baseColorFactor: [0.05, 0.052, 0.058, 1.0], metallicFactor: 0.10, roughnessFactor: 0.78 },
  });
  let bikeGripTagged = 0;
  for (const p of frameDoc.parts) {
    const b = p.bounds;
    if (p.materialIndex === 8 && Math.abs(b.center[0]) > 0.22 && b.center[1] > 1.12 && b.center[2] > 0.26) {
      p.materialIndex = bikeGripMatIdx;
      p.forceProtect = true;
      bikeGripTagged++;
    }
  }
  console.log(`  Tagged ${bikeGripTagged} bike handlebar grip parts as dedicated mat_${bikeGripMatIdx}`);

  // Crank: shift axle to (0,0,0), rotateY(PI), then rotateX(+CRANK_REST_ANGLE) so rotX=0 puts L (+X) pin at +Z!
  transformDoc(crankDoc, {
    preTranslate: [-CRANK_CENTER_RAW[0], -CRANK_CENTER_RAW[1], -CRANK_CENTER_RAW[2]],
    rotateY: Math.PI,
  });
  transformDoc(crankDoc, { rotateX: CRANK_REST_ANGLE });

  // Solid bottom-bracket central axle + Left/Right pedal spindles bridging crank hubs -> arms -> pedals (0 floating islands!)
  const PEDAL_CENTER_X = 0.157;
  crankDoc.parts.push(
    makeCylPartX(-0.084, 0.084, 0, 0, 0.016, 14, 'bike_bb_axle', 16),
    makeCylPartX(0.068, PEDAL_CENTER_X + 0.008, 0, CRANK_RADIUS, 0.0095, 9, 'bike_pedal_spindle_L', 14),
    makeCylPartX(-PEDAL_CENTER_X - 0.008, -0.068, 0, -CRANK_RADIUS, 0.0095, 9, 'bike_pedal_spindle_R', 14)
  );

  // Pedals: build symmetric solid 3-part platform pedals (mirroring complete pedalRDoc to pedalLDoc so BOTH sides
  // have full visible metallic chassis + rubber tread — fixing the 1-part hollow left pedal!), leveled flat!
  const PEDAL_TILT_FIX = -0.077;
  transformDoc(pedalRDoc, {
    preTranslate: [-PEDAL_CENTER_X, -SPINDLE_R_RAW[1], -SPINDLE_R_RAW[2]],
    rotateY: Math.PI,
  });
  transformDoc(pedalRDoc, { rotateX: PEDAL_TILT_FIX });
  const pedalLDocSym = cloneDoc(pedalRDoc);
  mirrorDocX(pedalLDocSym);

  // Measure exact saddle top & center Z
  let saddleTopY = -9, saddleCenterZ = 0, sN = 0;
  for (const p of frameDoc.parts) {
    if (p.materialIndex === bikeSaddleMatIdx) {
      for (let i = 0; i < p.positions.length; i += 3) {
        if (Math.abs(p.positions[i]) < 0.05 && p.positions[i + 1] > 0.78) {
          if (p.positions[i + 1] > saddleTopY) saddleTopY = p.positions[i + 1];
          saddleCenterZ += p.positions[i + 2];
          sN++;
        }
      }
    }
  }
  const pedalLBounds = computeDocBounds(pedalLDocSym);
  const pedalSoleOffsetY = Math.max(0.014, pedalLBounds.max[1]);

  const fRes = finalizeAndSave(frameDoc, 'cm_bike_frame.glb', {
    targetTris: 12000,
    dropTinyDim: 0.018,
    pruneDust: true,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 360,
  });
  const cRes = finalizeAndSave(crankDoc, 'cm_bike_crank.glb', {
    targetTris: 1800,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 100,
  });
  const pLRes = finalizeAndSave(pedalLDocSym, 'cm_bike_pedal_l.glb', {
    targetTris: 900,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 60,
  });
  const pRRes = finalizeAndSave(pedalRDoc, 'cm_bike_pedal_r.glb', {
    targetTris: 900,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 60,
  });

  return {
    files: [fRes, cRes, pLRes, pRRes],
    meta: {
      saddleTopY: fmt(saddleTopY > 0 ? saddleTopY : 0.850),
      saddleSeatY: fmt(saddleTopY > 0 ? saddleTopY : 0.850),
      saddleZ: fmt(sN ? saddleCenterZ / sN : -0.308),
      crankCenter: crankCenterWorld.map(fmt),
      crankRadius: fmt(CRANK_RADIUS),
      pedalX: fmt(PEDAL_CENTER_X),
      pedalSoleOffsetY: fmt(pedalSoleOffsetY),
      pedalBoundsLocal: { min: pedalLBounds.min.map(fmt), max: pedalLBounds.max.map(fmt) },
      handlebarGripL: [0.252, 1.195, 0.315],
      handlebarGripR: [-0.252, 1.195, 0.315],
      handlebarTopGripL: [0.252, 1.210, 0.315],
      handlebarTopGripR: [-0.252, 1.210, 0.315],
      saddleMatName: `mat_${bikeSaddleMatIdx}`,
      gripMatName: `mat_${bikeGripMatIdx}`,
    },
  };
}

// ============================================================================
// 2. ELLIPTICAL / CROSS TRAINER (`technogym_elliptical.glb` — basic zero-TV My-line, strict 1:1!)
//    -> cm_elliptical_frame.glb, cm_elliptical_arm_l/r.glb, cm_elliptical_pedal_l/r.glb
// ============================================================================
function buildEllipticalAssets() {
  console.log('\n[2/7] Building Elliptical / Cross Trainer (Technogym Elliptical.glb, strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSourceGlb('technogym_elliptical.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Raw Technogym Elliptical ALREADY faces +Z (phone ledge console at Z=+0.23, front arm mast at Z=+0.26,
  // pedals at Z=-0.59..-0.19)! Shift +0.39 m in Z so standing athlete centers squarely around world Z = 0.00!
  const Z_SHIFT_WORLD = 0.39;
  const ARM_PIVOT_RAW = [0, 0.985, 0.260];

  const armLParts = []; // raw +X moving swing arm
  const armRParts = []; // raw -X moving swing arm
  const flatPedalParts = []; // raw -X horizontal foot platform (`node_1_c29` + `node_1_c4`)
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];

    // 1. Flat rear footplate (`node_1_c29` & `node_1_c4`: cx≈-0.126, y=[0.24..0.33], z=[-0.38..0.00])
    const isFlatPedal =
      p.materialIndex === 1 && cx < -0.08 && cx > -0.16 && cy > 0.23 && cy < 0.34 && cz < -0.05 && cz > -0.35;
    // 2. Tilted opposing footplate (`node_1_c1`) + long moving stride beams (`node_1_c36/41/43/23`) + roller joints
    const isStrideBeamOrTiltedPedal =
      (p.materialIndex === 1 && cx > 0.08 && cx < 0.16 && cy > 0.28 && cy < 0.42 && cz < -0.35) ||
      (p.materialIndex === 1 && b.size[2] > 0.65 && cy > 0.15 && cy < 0.62 && Math.abs(cx) > 0.07) ||
      (Math.abs(cx) > 0.18 && cy > 0.14 && cy < 0.40 && (cz > 0.55 || cz < 0.36));

    // 3. Moving Left (+X) & Right (-X) swing arms (upper rubber grip + silver trim + mid-arm + lower link)
    const isArmL =
      !isStrideBeamOrTiltedPedal &&
      cx > 0.175 &&
      cy > 0.14 &&
      b.min[2] > 0.04 &&
      b.max[2] < 0.40 &&
      (cy > 0.96 || (cy > 0.40 && b.max[1] > 0.90));
    const isArmR =
      !isStrideBeamOrTiltedPedal &&
      cx < -0.175 &&
      cy > 0.14 &&
      b.min[2] > -0.10 &&
      b.max[2] < 0.78 &&
      (cy > 0.96 || (cy > 0.40 && b.max[1] > 0.90));

    if (isArmL) {
      if (cy > 1.25) p._isEllipGrip = true;
      armLParts.push(p);
    } else if (isArmR) {
      armRParts.push(p);
    } else if (isFlatPedal) {
      flatPedalParts.push(p);
    } else if (isStrideBeamOrTiltedPedal) {
      // Stripped cleanly from static frame (replaced by symmetric orbiting pedals + dynamic linkage bars!)
    } else {
      frameParts.push(p);
    }
  }
  console.log(
    `  Split: frame=${frameParts.length}, armL=${armLParts.length}, armR=${armRParts.length}, flatPedalSrc=${flatPedalParts.length}`
  );

  const frameDoc = cloneDoc(raw, frameParts);
  const armLDoc = cloneDoc(raw, armLParts);
  const pedalRDoc = cloneDoc(raw, flatPedalParts);

  // Transform static frame at strict 1:1 `scale = 1.0`, grounded at Y = 0.000, shifted +0.39 m in Z!
  transformDoc(frameDoc, { groundY: 0, translate: [0, 0, Z_SHIFT_WORLD] });
  const rawBounds = computeDocBounds(raw);
  const dyFrame = -rawBounds.min[1];
  const armPivotWorld = [0, ARM_PIVOT_RAW[1] + dyFrame, ARM_PIVOT_RAW[2] + Z_SHIFT_WORLD];

  // Tag ONLY the upper vertical rubber grip sleeve on `armLDoc` as dedicated `mat_9` before un-rotating & mirroring!
  const ellipGripMatIdx = armLDoc.materials.length;
  armLDoc.materials.push({
    name: 'CM_EllipticalHandleGrip',
    pbrMetallicRoughness: { baseColorFactor: [0.052, 0.056, 0.064, 1.0], metallicFactor: 0.10, roughnessFactor: 0.74 },
  });
  for (const p of armLDoc.parts) {
    if (p._isEllipGrip || p.bounds.center[1] > 1.26) {
      p.materialIndex = ellipGripMatIdx;
      p.forceProtect = true;
    }
  }

  // Un-rotate armL by -10.5 deg around `ARM_PIVOT_RAW` so the lower arm leg stays cleanly behind the front
  // shroud contour (never poking out the front shroud into mid-air!) while the upper handle sweeps ergonomically
  // in front of the shoulders; mirror across X for 100.0% exact Left/Right symmetry!
  const HALF_SWING_RAD = -10.5 * (Math.PI / 180);
  transformDoc(armLDoc, {
    preTranslate: [-ARM_PIVOT_RAW[0], -ARM_PIVOT_RAW[1], -ARM_PIVOT_RAW[2]],
    rotateX: HALF_SWING_RAD,
  });
  const armRDocSym = cloneDoc(armLDoc);
  mirrorDocX(armRDocSym);

  // Measure EXACT ergonomic hand grip centerline on `mat_9` around local y = 0.43 m (world Y ≈ 1.415 m)
  // AND exact bottom clevis tip of the lower arm leg (`mat_1`) so stride linkages attach with 0.0 mm gap!
  const measureArmPoints = (doc) => {
    let gx = 0, gy = 0, gz = 0, gn = 0;
    let minY = Infinity;
    for (const p of doc.parts) {
      const pos = p.positions;
      if (p.materialIndex === ellipGripMatIdx) {
        for (let i = 0; i < pos.length; i += 3) {
          if (pos[i + 1] >= 0.39 && pos[i + 1] <= 0.47) {
            gx += pos[i]; gy += pos[i + 1]; gz += pos[i + 2]; gn++;
          }
        }
      } else {
        for (let i = 0; i < pos.length; i += 3) {
          if (pos[i + 1] < minY) minY = pos[i + 1];
        }
      }
    }
    let lx = 0, ly = 0, lz = 0, ln = 0;
    for (const p of doc.parts) {
      if (p.materialIndex === ellipGripMatIdx) continue;
      const pos = p.positions;
      for (let i = 0; i < pos.length; i += 3) {
        if (pos[i + 1] <= minY + 0.04) {
          lx += pos[i]; ly += pos[i + 1]; lz += pos[i + 2]; ln++;
        }
      }
    }
    const grip = gn ? [gx / gn, gy / gn, gz / gn] : [0.264, 0.430, -0.140];
    const lower = ln ? [lx / ln, ly / ln, lz / ln] : [0.210, -0.800, 0.180];
    return { grip, lower };
  };
  const ptsL = measureArmPoints(armLDoc);
  const ptsR = measureArmPoints(armRDocSym);
  const gripLocalL = ptsL.grip;
  const gripLocalR = ptsR.grip;
  const lowerLocalL = ptsL.lower;
  const lowerLocalR = ptsR.lower;
  console.log(
    `  Arm pivot world=${fmtArr(armPivotWorld)} | gripLocalL=${fmtArr(gripLocalL)} | lowerLocalL=${fmtArr(lowerLocalL)}`
  );

  // Center extracted flat pedal tray with exact TOP-CENTER tread at (0, 0, 0) and mirror symmetrically!
  const pb = computeDocBounds(pedalRDoc);
  const pedalTopYRaw = pb.max[1];
  const pedalCtrXRaw = (pb.min[0] + pb.max[0]) * 0.5;
  const pedalCtrZRaw = (pb.min[2] + pb.max[2]) * 0.5;
  transformDoc(pedalRDoc, {
    preTranslate: [-pedalCtrXRaw, -pedalTopYRaw, -pedalCtrZRaw],
  });
  const pedalLDoc = cloneDoc(pedalRDoc);
  mirrorDocX(pedalLDoc);

  // Calibrated 1:1 Technogym Elliptical pedal orbit & front drive hub in world space:
  const pedalEllipseCenter = [0, 0.285, 0.040];
  const pedalEllipseRadii = [0.082, 0.195];
  const pedalX = 0.126;
  const flywheelHubWorld = [0, 0.220, 0.720];

  const fRes = finalizeAndSave(frameDoc, 'cm_elliptical_frame.glb', {
    targetTris: 13000,
    dropTinyDim: 0.018,
    pruneDust: true,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 360,
  });
  const aLRes = finalizeAndSave(armLDoc, 'cm_elliptical_arm_l.glb', {
    targetTris: 2600,
    dropTinyDim: 0.010,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 120,
  });
  const aRRes = finalizeAndSave(armRDocSym, 'cm_elliptical_arm_r.glb', {
    targetTris: 2600,
    dropTinyDim: 0.010,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 120,
  });
  const pLRes = finalizeAndSave(pedalLDoc, 'cm_elliptical_pedal_l.glb', {
    targetTris: 1000,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 60,
  });
  const pRRes = finalizeAndSave(pedalRDoc, 'cm_elliptical_pedal_r.glb', {
    targetTris: 1000,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 60,
  });

  return {
    files: [fRes, aLRes, aRRes, pLRes, pRRes],
    meta: {
      armPivotWorld: armPivotWorld.map(fmt),
      armGripLocalL: gripLocalL.map(fmt),
      armGripLocalR: gripLocalR.map(fmt),
      armLowerLocalL: lowerLocalL.map(fmt),
      armLowerLocalR: lowerLocalR.map(fmt),
      armNeutralGripWorldL: [
        fmt(armPivotWorld[0] + gripLocalL[0]),
        fmt(armPivotWorld[1] + gripLocalL[1]),
        fmt(armPivotWorld[2] + gripLocalL[2]),
      ],
      armNeutralGripWorldR: [
        fmt(armPivotWorld[0] + gripLocalR[0]),
        fmt(armPivotWorld[1] + gripLocalR[1]),
        fmt(armPivotWorld[2] + gripLocalR[2]),
      ],
      armSwingMaxRad: fmt(0.16),
      pedalX: fmt(pedalX),
      pedalEllipseCenter: pedalEllipseCenter.map(fmt),
      pedalEllipseRy: fmt(pedalEllipseRadii[0]),
      pedalEllipseRz: fmt(pedalEllipseRadii[1]),
      flywheelHubWorld: flywheelHubWorld.map(fmt),
      gripMatName: `mat_${ellipGripMatIdx}`,
    },
  };
}

// ============================================================================
// 3. STEPMILL / STAIR CLIMBER (`climb_excite.glb` — basic commercial climber, strict 1:1!)
//    -> cm_stepmill_frame.glb, cm_stepmill_steps.glb (single cycling step unit!)
// ============================================================================
function buildStepmillAssets() {
  console.log('\n[3/7] Building Stepmill / Stair Climber (Climb Excite.glb, strict 1:1 scale=1.0) ...');
  const raw = loadGlbDoc(resolveSourceGlb('climb_excite.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Classify ALL static stair steps (spanning X in [-0.24, +0.24] + cheek plates at X=±0.238)
  // and extract Step 3 (`Y_top = 0.694, Z_raw = [-0.087, +0.226]` + its front riser & side cheeks)
  // as ONE clean cycling step unit (`cm_stepmill_steps.glb`)!
  const singleStepParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const isStepSpan = b.min[0] < -0.22 && b.max[0] > 0.22 && b.size[0] < 0.48 && b.max[1] < 1.02;
    const isStepCheek =
      p.materialIndex === 1 &&
      p.indices.length / 3 === 124 &&
      Math.abs(b.center[0]) > 0.23 &&
      Math.abs(b.center[0]) < 0.245 &&
      b.max[1] < 1.02;

    if (isStepSpan || isStepCheek) {
      // Extract Step 3 cleanly:
      //   Tread: node_1_c25 (Y=0.664..0.694, Z=-0.087..0.063) + node_1_c24 (Y=0.664..0.694, Z=0.033..0.226)
      //   Front riser below Step 3 tread: node_1_c15 (Y=0.462..0.576, Z=0.172..0.211) + node_1_c17 (Y=0.547..0.690, Z=0.181..0.223)
      //   (Omit protruding upper cheek fins so step top sits flush at Y=0.000m!)
      const isStep3Tread = isStepSpan && b.max[1] > 0.68 && b.max[1] < 0.71;
      const isStep3Riser = isStepSpan && b.min[2] > 0.15 && b.max[2] < 0.24 && b.min[1] > 0.44 && b.max[1] < 0.70;
      if (isStep3Tread || isStep3Riser) {
        singleStepParts.push(p);
      }
      // All stair step parts are removed from `cm_stepmill_frame.glb` so cycling steps move cleanly!
    } else {
      // Protect main side shell housings, outer cowls & structural handrails from Meshopt collapse
      const tris = p.indices.length / 3;
      const maxExt = Math.max(b.size[0], b.size[1], b.size[2]);
      if (tris <= 1150 && maxExt >= 0.35) {
        p.forceProtect = true;
      }
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, singleStepUnit=${singleStepParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const stepDoc = cloneDoc(raw, singleStepParts);

  // Rotate 180 deg around Y so stairs climb UP toward +Z (console at +Z, entry at -Z)!
  transformDoc(frameDoc, { rotateY: Math.PI, groundY: 0 });

  // Add a sleek dark recessed inner stair-well backing panel inside the frame (`X=[-0.236, +0.236]`)
  // tilted along the 38.6° stair incline just behind the step risers so no hollow void is ever visible!
  const backingMatIdx = 0; // dark chassis matte
  frameDoc.parts.push(
    makeTiltedBoxPart([0, 0.48, 0.04], [0.472, 0.04, 1.06], -0.674, backingMatIdx, 'stepmill_inner_deck')
  );

  // Transform single step unit: rotY=PI, origin baked at exact TOP-CENTER of its flat tread!
  // Step 3 raw tread: Y_top = 0.694, Z_raw in [-0.087, +0.226] -> center Z_raw = +0.0695 -> after rotY=PI: Z = -0.0695
  const STEP3_TOP_Y = 0.694;
  const STEP3_CTR_Z_RAW = (-0.087 + 0.226) * 0.5; // +0.0695
  transformDoc(stepDoc, {
    preTranslate: [0, -STEP3_TOP_Y, -STEP3_CTR_Z_RAW],
    rotateY: Math.PI,
  });

  // Exact stair geometry in world space (after rotY=PI):
  //   Step pitch vector: dY = +0.2065 m, dZ = +0.2585 m (38.6 deg incline)
  //   Step slot base (Step 1 = lowest step): [0, 0.281, -0.5865]
  //   Step 2: [0, 0.4875, -0.3280]
  //   Step 3: [0, 0.6940, -0.0695]
  //   Step 4: [0, 0.9005, +0.1890]
  const STEP_PITCH = [0, 0.2065, 0.2585];
  const STEP_BASE = [0, 0.281, -0.5865];

  // Assign a dedicated grip material EXCLUSIVELY to the upper tubular handrails so `gripParts`
  // and `contactTargets` verify exact hand-to-handrail linkage (never shrouds or console!).
  const railGripMatIdx = frameDoc.materials.length;
  frameDoc.materials.push({
    name: 'CM_StepmillHandrailGrip',
    pbrMetallicRoughness: {
      baseColorFactor: [0.055, 0.058, 0.064, 1.0],
      metallicFactor: 0.14,
      roughnessFactor: 0.72,
    },
  });
  let railTagged = 0;
  // Clear Climb Excite's interior stairwell cross-web triangles (`node_1_c43`) that cut through the cycling step bay
  // (keeping 100% of outer side cowls `|x| > 0.23`, upper console, and floor baseplate intact!)
  const cleanedFrame = filterDocTriangles(frameDoc, (x, y, z) => {
    const inStepBayCrossWeb = Math.abs(x) < 0.235 && y > 0.35 && y < 0.82 && z > -0.24 && z < -0.10;
    return !inStepBayCrossWeb;
  });
  frameDoc.parts = cleanedFrame.parts;

  for (const p of frameDoc.parts) {
    const b = p.bounds;
    if (p.materialIndex === 1 && Math.abs(b.center[0]) > 0.14 && b.max[1] > 1.35 && b.min[1] > 0.50) {
      p.materialIndex = railGripMatIdx;
      p.forceProtect = true;
      railTagged++;
    }
  }
  console.log(`  Tagged ${railTagged} stepmill handrail parts as dedicated mat_${railGripMatIdx}`);

  const fRes = finalizeAndSave(frameDoc, 'cm_stepmill_frame.glb', {
    targetTris: 10000,
    dropTinyDim: 0.016,
    pruneDust: true,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 340,
  });
  const sRes = finalizeAndSave(stepDoc, 'cm_stepmill_steps.glb', {
    targetTris: 1100,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 60,
  });

  return {
    files: [fRes, sRes],
    meta: {
      stepPitch: STEP_PITCH.map(fmt),
      stepBaseWorld: STEP_BASE.map(fmt),
      stepCount: 4,
      stepWidth: fmt(0.470),
      stepDepth: fmt(0.313),
      activeClimbLowerStepWorld: [0, fmt(STEP_BASE[1] + STEP_PITCH[1]), fmt(STEP_BASE[2] + STEP_PITCH[2])], // [0, 0.4875, -0.328]
      activeClimbUpperStepWorld: [0, fmt(STEP_BASE[1] + 2 * STEP_PITCH[1]), fmt(STEP_BASE[2] + 2 * STEP_PITCH[2])], // [0, 0.694, -0.0695]
      handrailGripL: [0.305, 1.505, -0.04],
      handrailGripR: [-0.305, 1.505, -0.04],
      handrailHighGripL: [0.275, 1.585, 0.14],
      handrailHighGripR: [-0.275, 1.585, 0.14],
    },
  };
}

// ============================================================================
// 4. TREADMILL (`my_run.glb`)
//    -> cm_treadmill_frame.glb
// ============================================================================
function buildTreadmillAssets() {
  console.log('\n[4/7] Building Treadmill (My Run.glb) ...');
  const raw = loadGlbDoc(resolveSourceGlb('my_run.glb'));

  // Raw My Run has console at -X and deck extending to +X.
  // Rotate +90 deg around Y -> console at +Z, running deck along Z, runner faces +Z!
  // Shift +0.18 m forward in Z so runner centered at Z=0 stands squarely in the sweet spot of the belt
  // with >= 0.68 m rear stride deck and >= 0.58 m clear arm-swing space ahead of console!
  const TREADMILL_DZ = 0.18;
  transformDoc(raw, {
    rotateY: Math.PI / 2,
    groundY: 0,
    translate: [0, 0, TREADMILL_DZ],
  });

  // Measure exact belt top Y & Z bounds from part 9 (running belt)
  const beltPart = raw.parts[9];
  const bb = beltPart.bounds;
  const deckTopY = bb.max[1]; // 0.1600 m!

  const fRes = finalizeAndSave(raw, 'cm_treadmill_frame.glb', {
    targetTris: 9000,
    dropTinyDim: 0.010,
    pruneDust: true,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 78,
    maxKb: 320,
  });

  return {
    files: [fRes],
    meta: {
      deckTopY: fmt(deckTopY),
      beltMinX: fmt(bb.min[0]),
      beltMaxX: fmt(bb.max[0]),
      beltMinZ: fmt(bb.min[2]),
      beltMaxZ: fmt(bb.max[2]),
      sideRailX: fmt(0.372),
      handrailGripL: [0.365, 1.125, 0.42],
      handrailGripR: [-0.365, 1.125, 0.42],
      consoleFrontZ: fmt(0.58),
    },
  };
}

// ============================================================================
// 5. SKIERG MACHINE (`skillup_wall_mounted.glb`)
//    -> cm_skierg_frame.glb, cm_skierg_handle.glb
// ============================================================================
function buildSkiErgAssets() {
  console.log('\n[5/7] Building SkiErg Machine (Skillup Wall Mounted.glb) ...');
  const raw = loadGlbDoc(resolveSourceGlb('skillup_wall_mounted.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Strip static docked cords (`node_4_c0`, `node_4_c1`) AND docked ski handles (`node_7_c0`, `node_7_c4`, `node_7_c7`).
  // Extract `node_7_c0` as the crisp live Technogym `cm_skierg_handle.glb`!
  const handleParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const isStaticCord = p.materialIndex === 4 && b.min[1] > 1.50;
    const isDockedHandleL =
      p.materialIndex === 7 &&
      b.min[1] > 1.34 &&
      b.max[1] < 1.54 &&
      b.min[0] > -0.16 &&
      b.max[0] < -0.06 &&
      b.size[2] < 0.10;
    const isDockedHandleR =
      p.materialIndex === 7 &&
      b.min[1] > 1.34 &&
      b.max[1] < 1.54 &&
      b.min[0] > 0.06 &&
      b.max[0] < 0.16 &&
      b.size[2] < 0.10;

    if (isDockedHandleL) {
      handleParts.push(p);
    } else if (isDockedHandleR || isStaticCord) {
      // Stripped from static frame (live cables + instanced handles drive motion!)
    } else if (p.materialIndex === 0 && p.indices.length / 3 > 5000 && Math.max(...b.size) < 0.25) {
      // Internal CAD sub-bezel completely enclosed inside node_7_c1 monitor housing (9,728 tris saved -> <= 320 KB!)
    } else {
      if (p.materialIndex === 1) p.normals = null; // recompute clean normals on 99-tri display face (0% flipped!)
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, handle=${handleParts.length} (static cords & docked handles stripped)`);

  const frameDoc = cloneDoc(raw, frameParts);
  const handleDoc = cloneDoc(raw, handleParts);

  // Rotate 180 deg around Y so flywheel, display & top pulley horns face -Z toward the +Z-facing athlete!
  // Place tower at Z = +0.72 m (flywheel front at Z = +0.49 m -> 35 cm clear of athlete's toes!)
  const SKIERG_Z = 0.72;
  transformDoc(frameDoc, {
    rotateY: Math.PI,
    groundY: 0,
    translate: [0, 0, SKIERG_Z],
  });

  // Add a sleek Technogym dark floor baseplate (`Y = 0..0.024 m`) under the wall-mounted column
  // so it looks freestanding & solidly anchored in the studio without floating!
  frameDoc.parts.push(
    makeBoxPart([-0.32, 0.0, SKIERG_Z - 0.24], [0.32, 0.024, SKIERG_Z + 0.24], 0, 'skierg_floor_baseplate')
  );

  // Center extracted ski handle at palm grip (0, 0, 0), oriented vertically along Y (cord attaches at top +Y)
  transformDoc(handleDoc, {
    rotateY: Math.PI,
    recenterXYZ: true,
  });
  // Add a protected solid central ergonomic rubber grip shaft through (0, 0, 0) joining the
  // top & bottom handle caps so Meshopt never collapses the mid-shaft and palm linkage is 0 mm!
  const gripShaftGeom = new THREE.CylinderGeometry(0.0155, 0.0155, 0.136, 16);
  handleDoc.parts.push(makeGeometryPart(gripShaftGeom, 7, 'skierg_handle_grip_shaft', { forceProtect: true }));

  const hb = computeDocBounds(handleDoc);
  const handleCordOffsetY = hb.max[1] - 0.008;

  // Top pulley outlets (raw `node_9_c0/c1` centers at X=±0.235, Y=2.117, Z=+0.0025 -> after rotY=PI + translate Z=+0.72):
  const pulleyAnchorL = [0.235, 2.117, SKIERG_Z - 0.003];
  const pulleyAnchorR = [-0.235, 2.117, SKIERG_Z - 0.003];

  const fRes = finalizeAndSave(frameDoc, 'cm_skierg_frame.glb', {
    targetTris: 12000,
    dropTinyDim: 0.018,
    pruneDust: true,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 360,
  });
  const hRes = finalizeAndSave(handleDoc, 'cm_skierg_handle.glb', {
    targetTris: 700,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 50,
  });

  return {
    files: [fRes, hRes],
    meta: {
      frameZ: fmt(SKIERG_Z),
      flywheelFrontZ: fmt(SKIERG_Z - 0.231),
      pulleyAnchorL: pulleyAnchorL.map(fmt),
      pulleyAnchorR: pulleyAnchorR.map(fmt),
      handleCordOffsetY: fmt(handleCordOffsetY),
      standingFootZ: fmt(0.0),
    },
  };
}

// ============================================================================
// 6. UPPER BODY ERGOMETER / "HANDS BIKE" (`top_excite.glb`)
//    -> cm_upper_erg_frame.glb, cm_upper_erg_crank.glb
// ============================================================================
function buildUpperBodyErgAssets() {
  console.log('\n[6/7] Building Upper Body Ergometer (Top Excite.glb) ...');
  const raw = loadGlbDoc(resolveSourceGlb('top_excite.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Strict 1:1 real-world scale (`UBE_SCALE = 1.0`, ZERO frame shrinking!):
  // Slide the real adjustable seat carriage (`raw cz > 0.25, cy > 0.25`) forward along its horizontal floor track
  // (+0.115 m in world +Z, -0.035 m stem height) so all 4 crank quadrants sit cleanly within [0.32 m, 0.56 m] reach!
  const UBE_SCALE = 1.0;
  const CRANK_AXLE_RAW = [0, 1.032, -0.0375];
  const CRANK_DY_RAW = 1.175 - CRANK_AXLE_RAW[1]; // +0.143
  const CRANK_DZ_WORLD_RAW = -(-0.110 - CRANK_AXLE_RAW[2]); // +0.0725 (after rotY=PI)
  const CRANK_RADIUS_RAW = Math.hypot(CRANK_DY_RAW, CRANK_DZ_WORLD_RAW); // 0.16033 m
  const CRANK_REST_ANGLE = Math.atan2(CRANK_DY_RAW, CRANK_DZ_WORLD_RAW); // +1.1016 rad (+63.11 deg)

  const crankParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    const tris = p.indices.length / 3;

    // Slide the real adjustable seat carriage forward `-0.115 m` in raw Z (+0.115 m world +Z) & `-0.035 m` Y
    if (cz > 0.25 && cy > 0.25 && Math.abs(cx) < 0.24) {
      const pos = p.positions;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= 0.035;
        pos[i + 2] -= 0.115;
      }
      p.bounds = computeBounds(pos);
    }

    // Crank arms (`node_4_c6`, `node_4_c17`), cylindrical handle grips (`node_4_c7`, `node_4_c11`),
    // crank-end hubs (`node_4_c5`, `node_4_c8`), inner axle collars (`node_4_c9/10/12/13/15/16`),
    // yellow center hub discs (`node_2_c1/c2`).
    // Exclude swiveling outer hand-guard stirrups (`node_4_c14`, `node_4_c18`, tris=752) so rigid 360°
    // crank rotation NEVER clips the athlete's wrists/forearms!
    const isStirrup = p.materialIndex === 4 && tris === 752 && Math.abs(cx) > 0.20;
    const isCrankArm = p.materialIndex === 4 && tris === 460 && Math.abs(cx) > 0.10;
    const isCrankGrip = p.materialIndex === 4 && tris === 284 && Math.abs(cx) > 0.20;
    const isCrankEndCap = p.materialIndex === 4 && tris === 360 && Math.abs(cx) > 0.10;
    const isCrankHub =
      (p.materialIndex === 4 && tris >= 50 && tris <= 80 && Math.abs(cx) > 0.06 && cy > 0.96 && cy < 1.09 && cz > -0.10 && cz < 0.02) ||
      (p.materialIndex === 2 && tris === 28 && Math.abs(cx) > 0.15 && cy > 0.99 && cy < 1.07);

    if (isCrankGrip) {
      p._isUbeHandleGrip = true;
      p.forceProtect = true;
      crankParts.push(p);
    } else if (isCrankArm || isCrankEndCap || isCrankHub) {
      crankParts.push(p);
    } else if (isStirrup) {
      // Omitted cleanly so hands wrap unobstructed around cylindrical grips through full 360°!
    } else {
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, crank=${crankParts.length} (stirrups omitted for 0 wrist clip)`);

  const frameDoc = cloneDoc(raw, frameParts);
  const crankDoc = cloneDoc(raw, crankParts);

  // Assign a dedicated rubber-grip material EXCLUSIVELY to the two revolving cylindrical grips (`X=±0.266, Z=±0.1603`)
  // so `gripParts` and `contactTargets` verify exact hand-to-grip lock (NEVER the black arm housing or hub!).
  const ubeGripMatIdx = crankDoc.materials.length;
  crankDoc.materials.push({
    name: 'CM_UpperErgHandleGrip',
    pbrMetallicRoughness: {
      baseColorFactor: [0.055, 0.058, 0.066, 1.0],
      metallicFactor: 0.08,
      roughnessFactor: 0.78,
    },
  });
  let ubeGripTagged = 0;
  for (const p of crankDoc.parts) {
    if (p._isUbeHandleGrip || (p.materialIndex === 4 && p.indices.length / 3 === 284 && Math.abs(p.bounds.center[0]) > 0.20)) {
      p.materialIndex = ubeGripMatIdx;
      p.forceProtect = true;
      ubeGripTagged++;
    }
  }
  console.log(`  Tagged ${ubeGripTagged} UBE revolving cylindrical handle grips as dedicated mat_${ubeGripMatIdx}`);

  transformDoc(frameDoc, {
    rotateY: Math.PI,
    scale: UBE_SCALE,
    groundY: 0,
  });
  const rawBounds = computeDocBounds(raw);
  const dyFrame = -rawBounds.min[1] * UBE_SCALE;

  const crankCenterWorld = [
    0,
    CRANK_AXLE_RAW[1] * UBE_SCALE + dyFrame,
    -CRANK_AXLE_RAW[2] * UBE_SCALE,
  ];

  // Bake crank at origin (0,0,0) and zero-rotate so at rotX=0, Left (+X) grip is straight forward (+Z)!
  transformDoc(crankDoc, {
    preTranslate: [-CRANK_AXLE_RAW[0], -CRANK_AXLE_RAW[1], -CRANK_AXLE_RAW[2]],
    rotateY: Math.PI,
    scale: UBE_SCALE,
  });
  transformDoc(crankDoc, { rotateX: CRANK_REST_ANGLE });

  const crankRadiusWorld = CRANK_RADIUS_RAW * UBE_SCALE; // 0.1603 m
  const handleXWorld = 0.266 * UBE_SCALE; // 0.2660 m

  // Connect BOTH crank arms solidly through the central crank axle (fixing 132mm hub detach!)
  // AND connect BOTH rotary crank-end hubs directly into BOTH revolving handle grips (fixing 41mm handle float!)
  crankDoc.parts.push(
    makeCylPartX(-0.148, 0.148, 0, 0, 0.019, 4, 'ube_crank_axle', 18),
    makeCylPartX(0.116, handleXWorld + 0.008, 0, crankRadiusWorld, 0.0135, 4, 'ube_handle_spindle_L', 16),
    makeCylPartX(-handleXWorld - 0.008, -0.116, 0, -crankRadiusWorld, 0.0135, 4, 'ube_handle_spindle_R', 16)
  );

  // Measure seat cushion top Y & center Z after transform
  let seatTopY = -9, seatCenterZ = 0, sN = 0;
  for (const p of frameDoc.parts) {
    if (p.materialIndex === 6) {
      for (let i = 0; i < p.positions.length; i += 3) {
        if (Math.abs(p.positions[i]) < 0.08 && p.positions[i + 2] > -0.48 && p.positions[i + 2] < -0.34) {
          if (p.positions[i + 1] > seatTopY) seatTopY = p.positions[i + 1];
          seatCenterZ += p.positions[i + 2];
          sN++;
        }
      }
    }
  }

  const fRes = finalizeAndSave(frameDoc, 'cm_upper_erg_frame.glb', {
    targetTris: 10000,
    dropTinyDim: 0.016,
    pruneDust: true,
    error: 0.015,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 340,
  });
  const cRes = finalizeAndSave(crankDoc, 'cm_upper_erg_crank.glb', {
    targetTris: 2400,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 100,
  });

  return {
    files: [fRes, cRes],
    meta: {
      seatTopY: fmt(seatTopY > 0 ? seatTopY : 0.618),
      seatZ: fmt(sN ? seatCenterZ / sN : -0.414),
      crankCenter: crankCenterWorld.map(fmt),
      crankRadius: fmt(crankRadiusWorld),
      handleX: fmt(handleXWorld),
      footFloorX: fmt(0.24),
      footFloorZ: fmt(0.05),
    },
  };
}

// ============================================================================
// 7. ROWING ERGOMETER (`skillrow.glb`)
//    -> cm_rower_frame.glb, cm_rower_seat.glb, cm_rower_handle.glb
// ============================================================================
function buildRowerAssets() {
  console.log('\n[7/7] Building Rowing Ergometer (Skillrow.glb) ...');
  const raw = loadGlbDoc(resolveSourceGlb('skillrow.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const seatParts = [];
  const handleParts = [];
  const frameParts = [];

  for (const p of exp.parts) {
    const b = p.bounds;
    const tris = p.indices.length / 3;

    // Sculpted sliding seat (`node_1_c27`, 5520 tris, X=[-0.168..0.168], Y=[0.397..0.527], Z=[-0.113..0.128])
    const isSeat =
      p.materialIndex === 1 &&
      tris > 4500 &&
      b.min[0] < -0.15 &&
      b.max[0] > 0.15 &&
      b.min[1] > 0.38 &&
      b.max[1] < 0.55;

    // Docked ergonomic rowing handle (`node_1_c49`, `node_1_c50`, `node_2_c5`: Y=[0.98..1.05], Z=[-0.435..-0.385])
    const isHandle =
      ((p.materialIndex === 1 && tris === 560) || (p.materialIndex === 2 && tris === 336)) &&
      b.min[1] > 0.96 &&
      b.max[1] < 1.06 &&
      b.min[2] > -0.45 &&
      b.max[2] < -0.37;

    if (isSeat) {
      seatParts.push(p);
    } else if (isHandle) {
      handleParts.push(p);
    } else {
      const maxExt = Math.max(b.size[0], b.size[1], b.size[2]);
      if (
        (p.materialIndex === 1 && tris <= 1100 && (b.min[1] < 0.05 || maxExt >= 0.45)) ||
        (p.materialIndex === 2 && tris <= 500 && maxExt >= 0.30) ||
        p.materialIndex === 11
      ) {
        p.forceProtect = true;
      }
      frameParts.push(p);
    }
  }
  console.log(`  Split: frame=${frameParts.length}, seat=${seatParts.length}, handle=${handleParts.length}`);

  const frameDoc = cloneDoc(raw, frameParts);
  const seatDoc = cloneDoc(raw, seatParts);
  const handleDoc = cloneDoc(raw, handleParts);

  // Rotate 180 deg around Y -> monorail extends to -Z, footstretchers & flywheel at +Z, rower faces +Z!
  transformDoc(frameDoc, { rotateY: Math.PI, groundY: 0 });
  const rawBounds = computeDocBounds(raw);
  const dyFrame = -rawBounds.min[1];

  // Seat: rotate 180 deg around Y, bake origin at exact seating-hollow top-center `(0, 0.510, -0.008)`
  // so placing `seatGroup.position.set(0, seatTopY(z), z)` locks seat hollow directly under pelvis!
  const SEAT_TOP_Y_RAW = 0.5102;
  const SEAT_CTR_Z_RAW = 0.008;
  transformDoc(seatDoc, {
    preTranslate: [0, -SEAT_TOP_Y_RAW, -SEAT_CTR_Z_RAW],
    rotateY: Math.PI,
  });

  // Handle: rotate 180 deg around Y, recenter at exact midpoint (0, 0, 0)
  transformDoc(handleDoc, {
    rotateY: Math.PI,
    recenterXYZ: true,
  });

  // Monorail geometry in world space (after rotY=PI):
  //   Raw Z=-0.114 -> world Z=+0.114 (rail top Y = 0.4347)
  //   Raw Z=+1.193 -> world Z=-1.193 (rail top Y = 0.4689)
  //   Slope dY/dZ = (0.4347 - 0.4689) / (0.114 - (-1.193)) = -0.02617
  //   Seat top at raw Z=+0.008 (world Z=-0.008): Y = 0.5102
  const RAIL_SLOPE_DY_DZ = -0.02617;
  const SEAT_REF_Z = -SEAT_CTR_Z_RAW; // -0.008
  const SEAT_REF_TOP_Y = SEAT_TOP_Y_RAW + dyFrame; // 0.5102
  const CABLE_EXIT_WORLD = [0, 0.980 + dyFrame, 0.508];

  const fRes = finalizeAndSave(frameDoc, 'cm_rower_frame.glb', {
    targetTris: 10000,
    dropTinyDim: 0.018,
    pruneDust: true,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
    maxKb: 340,
  });
  const sRes = finalizeAndSave(seatDoc, 'cm_rower_seat.glb', {
    targetTris: 1400,
    dropTinyDim: 0.010,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 60,
  });
  const hRes = finalizeAndSave(handleDoc, 'cm_rower_handle.glb', {
    targetTris: 800,
    dropTinyDim: 0.008,
    pruneDust: false,
    error: 0.012,
    maxDim: 128,
    alreadyExploded: true,
    maxKb: 50,
  });

  return {
    files: [fRes, sRes, hRes],
    meta: {
      railMinZ: fmt(-0.96),
      railMaxZ: fmt(-0.14),
      railSlopeDyDz: fmt(RAIL_SLOPE_DY_DZ),
      seatRefZ: fmt(SEAT_REF_Z),
      seatRefTopY: fmt(SEAT_REF_TOP_Y),
      seatCatchZ: fmt(-0.22),
      seatFinishZ: fmt(-0.70),
      footstretcherX: fmt(0.114),
      footstretcherHeel: [0.114, 0.285, -0.045],
      footstretcherMid: [0.114, 0.365, 0.045],
      footstretcherToe: [0.114, 0.455, 0.140],
      footPitchDeg: fmt(44),
      cableExitWorld: CABLE_EXIT_WORLD.map(fmt),
      handleWidth: fmt(0.494),
    },
  };
}

// ============================================================================
// MAIN BUILD RUNNER
// ============================================================================
console.log(`Building Cardio Machines GLBs from:\n  ${SCOUT_PROBE_DIR}\ninto:\n  ${OUT_DIR}`);

const bike = buildStationaryBikeAssets();
const elliptical = buildEllipticalAssets();
const stepmill = buildStepmillAssets();
const treadmill = buildTreadmillAssets();
const skierg = buildSkiErgAssets();
const upperErg = buildUpperBodyErgAssets();
const rower = buildRowerAssets();

const allFiles = [
  ...bike.files,
  ...elliptical.files,
  ...stepmill.files,
  ...treadmill.files,
  ...skierg.files,
  ...upperErg.files,
  ...rower.files,
];
const totalKb = allFiles.reduce((s, f) => s + Number(f.kb), 0);
console.log(`\nBuilt ${allFiles.length} cm_*.glb files | Total = ${totalKb.toFixed(1)} KB`);

console.log('\n=== SUMMARY ERGONOMIC METADATA FOR src/equipment/categories/cardioMachines.js ===');
console.log(
  JSON.stringify(
    {
      stationaryBike: bike.meta,
      ellipticalMachine: elliptical.meta,
      stepmillMachine: stepmill.meta,
      treadmillMachine: treadmill.meta,
      skiergMachine: skierg.meta,
      upperBodyErg: upperErg.meta,
      rowErgMachine: rower.meta,
    },
    null,
    2
  )
);
