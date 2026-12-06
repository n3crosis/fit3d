#!/usr/bin/env node
/**
 * Upper-Body Commercial Strength Machines Drive GLB Processing Pipeline
 * (All Articulated Moving Arms & Sliding Counterweight Pad Split at Exact Mechanical Pivots!)
 *
 * Processes official Technogym Pure Strength / Selection 700 / Artis glTF 2.0 `.glb` models
 * into studio-calibrated, floor-grounded (Y = 0.000 m), athlete-facing-+Z, web-optimized `.glb`
 * assets under `public/models/equipment/sm_*.glb`:
 *
 *   1. Chest Press Pure         -> sm_chest_press_{frame,arm_l,arm_r}.glb
 *   2. Incline Chest Press Pure -> sm_incline_chest_{frame,arm_l,arm_r}.glb
 *   3. Shoulder Press Pure      -> sm_shoulder_press_{frame,arm_l,arm_r}.glb
 *   4. Dual Pec / Reverse Fly   -> sm_pec_fly_{frame,arm_l,arm_r}.glb
 *   5. Delts / Lateral Raise    -> sm_lateral_raise_{frame,arm_l,arm_r}.glb
 *   6. Low Row Pure (Iso-Row)   -> sm_row_{frame,arm_l,arm_r}.glb
 *   7. T-Row Bar                -> sm_tbar_row_{frame,arm}.glb
 *   8. Pulldown Pure            -> sm_pulldown_{frame,arm_l,arm_r}.glb
 *   9. Pullover Pure            -> sm_pullover_{frame,arm}.glb
 *  10. Artis Arm Curl           -> sm_arm_curl_{frame,arm}.glb
 *  11. Artis Arm Extension      -> sm_arm_ext_{frame,arm}.glb
 *  12. Seated Dip Pure          -> sm_seated_dip_{frame,arm_l,arm_r}.glb
 *  13. Kneeling Easy Chin Dip   -> sm_assisted_dip_{frame,pad}.glb
 *
 * Naming & Coordinate Invariants:
 *   - Floor grounded strictly at min.y === 0.000 m (±1 mm).
 *   - Athlete centerline at X = 0.000 m, facing +Z.
 *   - arm_l is ALWAYS on the +X (athlete left) side; arm_r is ALWAYS on the -X (athlete right) side.
 *   - Single-sided weight stacks sit on the far -X side so the (+X, +Y, +Z) hero camera is unobstructed.
 *   - Every moving arm/pad GLB has its local origin (0,0,0) baked STRICTLY at its mechanical pivot / slide anchor.
 *   - Adjustable seats & thigh rollers are calibrated to a 1.75 m adult `HumanBodyRig` (seatTopY ~ 0.455–0.475 m).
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
const PROBE_DIR =
  process.env.SCOUT_PROBE_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/scout_probe';
const RAW_DIR =
  process.env.DRIVE_RAW_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';

const fmt = (n) => Number(n.toFixed(4));
const fmtArr = (a) => `[${a.map((x) => x.toFixed(3)).join(', ')}]`;

function resolveSource(filename) {
  const p1 = path.join(PROBE_DIR, filename);
  if (fs.existsSync(p1)) return p1;
  const p2 = path.join(RAW_DIR, filename);
  if (fs.existsSync(p2)) return p2;
  throw new Error(`Missing raw Drive GLB: ${filename} (checked ${PROBE_DIR} and ${RAW_DIR})`);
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

function shiftPartsY(parts, dy) {
  if (!dy) return;
  for (const p of parts) {
    const pos = p.positions;
    for (let i = 1; i < pos.length; i += 3) pos[i] += dy;
    p.bounds = computeBounds(pos);
  }
}

function makeBoxPart(min, max, materialIndex, name, { forceProtect = true } = {}) {
  const sx = Math.max(1e-4, max[0] - min[0]);
  const sy = Math.max(1e-4, max[1] - min[1]);
  const sz = Math.max(1e-4, max[2] - min[2]);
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

function makeHorizontalBarPart(
  xMin,
  xMax,
  y,
  z,
  radius,
  materialIndex,
  name,
  { radialSegments = 20, forceProtect = true } = {}
) {
  const len = Math.max(1e-3, xMax - xMin);
  const cx = (xMin + xMax) * 0.5;
  const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments, 1, false);
  geom.rotateZ(Math.PI * 0.5);
  geom.translate(cx, y, z);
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

function transformPoint(pt, { preTranslate = [0, 0, 0], rotateY = 0, scale = 1, mirrorX = false, translate = [0, 0, 0] }) {
  const sx = Array.isArray(scale) ? scale[0] : scale;
  const sy = Array.isArray(scale) ? scale[1] : scale;
  const sz = Array.isArray(scale) ? scale[2] : scale;
  const v = new THREE.Vector3(pt[0] + preTranslate[0], pt[1] + preTranslate[1], pt[2] + preTranslate[2]);
  if (rotateY) v.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotateY);
  if (mirrorX) v.x = -v.x;
  v.set(v.x * sx + translate[0], v.y * sy + translate[1], v.z * sz + translate[2]);
  return [v.x, v.y, v.z];
}

function transformDirection(dir, { rotateY = 0, mirrorX = false }) {
  const v = new THREE.Vector3(...dir);
  if (rotateY) v.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotateY);
  if (mirrorX) v.x = -v.x;
  v.normalize();
  return [v.x, v.y, v.z];
}

/**
 * Component-aware finalize pipeline powered by `finalizeGlbDoc()` from `glb_toolkit.mjs`:
 *   - Simplifies PER CONNECTED COMPONENT before merging (zero denseBudget starvation!)
 *   - Automatically strips back-to-back CAD duplicate twins & preserves outward 2-manifold shells
 *   - Strictly enforces Meshopt error <= 0.015, per-component triangle floors & area/extent guards
 *   - Automatically repairs inverted closed shells, flipped normals, and open thin sheet `doubleSided`
 *   - Keeps every GLB strictly <= 400 KB (frames <= 380 KB, moving arms <= 160 KB) via KHR_mesh_quantization
 */
function finalizeAndSave(
  doc,
  filename,
  {
    targetTris = 10000,
    dropTinyDim = 0.025,
    error = 0.015,
    maxError = 0.015,
    maxDim = 256,
    jpegQuality = 78,
    creaseDeg = 44,
    alreadyExploded = true,
    pruneDust = false,
    pruneDustOpts = {},
    maxKb = filename.includes('_frame.') ? 380 : 180,
  } = {}
) {
  const safeErr = Math.min(error, maxError, 0.015);
  const finalized = finalizeGlbDoc(doc, {
    targetTris,
    error: safeErr,
    maxError: Math.min(maxError, 0.015),
    creaseDeg,
    dropTinyDim,
    pruneDust,
    pruneDustOpts,
    maxDim,
    jpegQuality,
    alreadyExploded,
    weldEps: 2e-4,
    maxKb,
    quantize: true,
  });
  const outPath = path.join(OUT_DIR, filename);
  const res = saveGlbDoc(finalized, outPath, { ensureIntegrity: true, quantize: true, deduplicate: true });
  const kbTag = res.kb > 400 ? ' [!OVER400]' : res.kb > maxKb ? ` [!OVER${maxKb}]` : '';
  console.log(
    `  SAVED ${filename.padEnd(30)} | ${String(res.kb).padStart(5)} KB${kbTag} | ${String(res.tris).padStart(5)} tris | ${res.parts} mats | ${res.images} imgs | min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)}`
  );
  return res;
}

function splitAndTransformBilateral({
  rawFile,
  frameName,
  armLName,
  armRName,
  isArmPart,
  omitFramePart = null,
  isSeatShiftPart = null,
  seatShiftY = 0,
  isExtraShiftPart = null,
  extraShiftY = 0,
  preTranslate = [0, 0, 0],
  rotateY = 0,
  mirrorX = false,
  scale = 1,
  dz = 0,
  rawPivotPosSide,
  rawPivotNegSide,
  rawAxisPosSide,
  rawAxisNegSide,
  rawHandlePosSide,
  rawHandleNegSide,
  frameOpts = {},
  armOpts = {},
  protectArmPart = null,
  protectFramePart = null,
}) {
  const raw = loadGlbDoc(resolveSource(rawFile));
  const exp = explodeDocComponents(raw, 2e-4);

  const frameParts = [];
  const rawPosArmParts = [];
  const rawNegArmParts = [];

  for (const p of exp.parts) {
    if (isArmPart(p)) {
      if (protectArmPart && protectArmPart(p)) p.forceProtect = true;
      if (p.bounds.center[0] >= -preTranslate[0]) rawPosArmParts.push(p);
      else rawNegArmParts.push(p);
    } else {
      if (omitFramePart && omitFramePart(p)) continue;
      if (protectFramePart && protectFramePart(p)) p.forceProtect = true;
      frameParts.push(p);
    }
  }

  if (isSeatShiftPart && seatShiftY !== 0) {
    const shifted = frameParts.filter(isSeatShiftPart);
    shiftPartsY(shifted, seatShiftY);
    console.log(`  Adjusted seat assembly (${shifted.length} parts) by dy=${seatShiftY.toFixed(3)}m`);
  }
  if (isExtraShiftPart && extraShiftY !== 0) {
    const shifted = frameParts.filter(isExtraShiftPart);
    shiftPartsY(shifted, extraShiftY);
    console.log(`  Adjusted secondary pad assembly (${shifted.length} parts) by dy=${extraShiftY.toFixed(3)}m`);
  }

  const frameDoc = cloneDoc(raw, frameParts);
  transformDoc(frameDoc, { preTranslate, rotateY });
  if (mirrorX) mirrorDocX(frameDoc);
  transformDoc(frameDoc, { scale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const xformCfg = { preTranslate, rotateY, mirrorX, scale, translate: [0, dy, dz] };
  const pA = transformPoint(rawPivotPosSide, xformCfg);
  const pB = transformPoint(rawPivotNegSide, xformCfg);
  const aA = transformDirection(rawAxisPosSide, { rotateY, mirrorX });
  const aB = transformDirection(rawAxisNegSide, { rotateY, mirrorX });
  const hA = transformPoint(rawHandlePosSide, xformCfg);
  const hB = transformPoint(rawHandleNegSide, xformCfg);

  const posIsLeft = pA[0] >= pB[0];
  const leftParts = posIsLeft ? rawPosArmParts : rawNegArmParts;
  const rightParts = posIsLeft ? rawNegArmParts : rawPosArmParts;
  const rawPivotL = posIsLeft ? rawPivotPosSide : rawPivotNegSide;
  const rawPivotR = posIsLeft ? rawPivotNegSide : rawPivotPosSide;
  const pivotL = posIsLeft ? pA : pB;
  const pivotR = posIsLeft ? pB : pA;
  let axisL = posIsLeft ? aA : aB;
  let axisR = posIsLeft ? aB : aA;
  const handleWorldL = posIsLeft ? hA : hB;
  const handleWorldR = posIsLeft ? hB : hA;

  const canonAxis = (ax) => {
    const abs = ax.map(Math.abs);
    if (abs[0] >= abs[1] && abs[0] >= abs[2] && ax[0] < 0) return ax.map((v) => -v);
    if (abs[1] >= abs[0] && abs[1] >= abs[2] && ax[1] < 0) return ax.map((v) => -v);
    if (abs[2] >= abs[0] && abs[2] >= abs[1] && ax[2] < 0) return ax.map((v) => -v);
    return ax;
  };
  axisL = canonAxis(axisL);
  axisR = canonAxis(axisR);

  if (!(pivotL[0] > 0 && pivotR[0] < 0)) {
    throw new Error(`[${frameName}] Expected pivotL.x > 0 & pivotR.x < 0, got L=${fmtArr(pivotL)} R=${fmtArr(pivotR)}`);
  }

  const bakeArm = (parts, rawPiv) => {
    const d = cloneDoc(raw, parts);
    transformDoc(d, { preTranslate: [-rawPiv[0], -rawPiv[1], -rawPiv[2]], rotateY });
    if (mirrorX) mirrorDocX(d);
    transformDoc(d, { scale });
    return d;
  };

  const armLDoc = bakeArm(leftParts, rawPivotL);
  const armRDoc = bakeArm(rightParts, rawPivotR);

  const handleRestLocalL = [
    handleWorldL[0] - pivotL[0],
    handleWorldL[1] - pivotL[1],
    handleWorldL[2] - pivotL[2],
  ];
  const handleRestLocalR = [
    handleWorldR[0] - pivotR[0],
    handleWorldR[1] - pivotR[1],
    handleWorldR[2] - pivotR[2],
  ];

  console.log(
    `  Split: frame=${frameParts.length}, armL=${leftParts.length}, armR=${rightParts.length} | pivotL=${fmtArr(pivotL)} axisL=${fmtArr(axisL)} handleWorldL=${fmtArr(handleWorldL)}`
  );

  const fRes = finalizeAndSave(frameDoc, frameName, { targetTris: 9500, dropTinyDim: 0.025, error: 0.015, maxKb: 380, ...frameOpts });
  const lRes = finalizeAndSave(armLDoc, armLName, { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxDim: 192, jpegQuality: 76, maxKb: 160, ...armOpts });
  const rRes = finalizeAndSave(armRDoc, armRName, { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxDim: 192, jpegQuality: 76, maxKb: 160, ...armOpts });

  return {
    files: { [frameName]: fRes.kb, [armLName]: lRes.kb, [armRName]: rRes.kb },
    frameBounds: { min: fRes.bounds.min.map(fmt), max: fRes.bounds.max.map(fmt) },
    pivotL: pivotL.map(fmt),
    pivotR: pivotR.map(fmt),
    axisL: axisL.map(fmt),
    axisR: axisR.map(fmt),
    handleRestLocalL: handleRestLocalL.map(fmt),
    handleRestLocalR: handleRestLocalR.map(fmt),
    handleWorldL: handleWorldL.map(fmt),
    handleWorldR: handleWorldR.map(fmt),
    dy: fmt(dy),
    dz: fmt(dz),
  };
}

// ============================================================================
// 1. CHEST PRESS PURE (`sm_chest_press_{frame,arm_l,arm_r}.glb`)
// ============================================================================
function buildChestPress() {
  console.log('\n[1/13] Chest Press Pure -> sm_chest_press_{frame,arm_l,arm_r}.glb');
  const dz = 0.06;
  const meta = splitAndTransformBilateral({
    rawFile: 'chest_press_pure.glb',
    frameName: 'sm_chest_press_frame.glb',
    armLName: 'sm_chest_press_arm_l.glb',
    armRName: 'sm_chest_press_arm_r.glb',
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      if (m === 4 || m === 3 || m === 6 || m === 7) return true;
      if (m === 1 && Math.abs(b.center[0]) > 0.22 && b.center[1] > 0.84) {
        if (b.size[0] > 0.15 || (b.center[1] < 1.0 && Math.abs(b.center[0]) < 0.48)) return true;
      }
      if (m === 0 && Math.abs(b.center[0]) > 0.42 && b.center[1] > 0.88 && b.center[1] < 1.48) return true;
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 2 && b.center[1] < 0.60) return true;
      if (p.materialIndex === 0 && b.center[1] > 0.42 && b.center[1] < 0.50 && b.size[2] > 0.30) return true;
      if (p.materialIndex === 5 && Math.abs(b.center[0]) > 0.04 && Math.abs(b.center[0]) < 0.14 && b.center[1] > 0.35 && b.center[1] < 0.49 && b.size[2] > 0.40) return true;
      return false;
    },
    seatShiftY: -0.165,
    dz,
    rawPivotPosSide: [0.5869, 1.6813, 0.0014],
    rawPivotNegSide: [-0.5869, 1.6813, 0.0014],
    rawAxisPosSide: [0.9211, 0, 0.3893],
    rawAxisNegSide: [0.9211, 0, -0.3893],
    rawHandlePosSide: [0.357, 0.923, -0.015],
    rawHandleNegSide: [-0.357, 0.923, -0.015],
    frameOpts: { targetTris: 8500, dropTinyDim: 0.025, error: 0.015, maxKb: 360 },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxKb: 160 },
  });
  return { ...meta, seatTopY: 0.415, seatCenterZ: 0.09, backrestFrontZ: -0.18 };
}

// ============================================================================
// 2. INCLINE CHEST PRESS PURE (`sm_incline_chest_{frame,arm_l,arm_r}.glb`)
// ============================================================================
function buildInclineChestPress() {
  console.log('\n[2/13] Incline Chest Press Pure -> sm_incline_chest_{frame,arm_l,arm_r}.glb');
  const dz = -0.18;
  const meta = splitAndTransformBilateral({
    rawFile: 'incline_chest_press_pure.glb',
    frameName: 'sm_incline_chest_frame.glb',
    armLName: 'sm_incline_chest_arm_l.glb',
    armRName: 'sm_incline_chest_arm_r.glb',
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      if (m === 3 || m === 2 || m === 6 || m === 7) return true;
      if (m === 4 && Math.abs(b.center[0]) > 0.20 && b.center[1] > 0.80) {
        if (b.size[0] > 0.15 || (b.center[1] < 0.95 && Math.abs(b.center[0]) < 0.46)) return true;
      }
      if (m === 0 && Math.abs(b.center[0]) > 0.38 && b.center[1] > 1.12 && b.center[1] < 1.44 && b.center[2] > -0.20) return true;
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 5 && b.center[1] < 0.56) return true;
      if (p.materialIndex === 0 && b.center[1] > 0.38 && b.center[1] < 0.44 && b.size[2] > 0.30) return true;
      if (p.materialIndex === 1 && Math.abs(b.center[0]) > 0.04 && Math.abs(b.center[0]) < 0.14 && b.center[1] > 0.32 && b.center[1] < 0.45 && b.size[2] > 0.40) return true;
      return false;
    },
    seatShiftY: -0.110,
    dz,
    rawPivotPosSide: [0.5288, 1.6371, -0.3509],
    rawPivotNegSide: [-0.5288, 1.6371, -0.3509],
    rawAxisPosSide: [0.9551, 0.1739, 0.2400],
    rawAxisNegSide: [0.9551, -0.1739, -0.2400],
    rawHandlePosSide: [0.343, 0.877, 0.205],
    rawHandleNegSide: [-0.343, 0.877, 0.205],
    frameOpts: { targetTris: 8500, dropTinyDim: 0.025, error: 0.015, maxKb: 360 },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxKb: 160 },
  });
  return { ...meta, seatTopY: 0.415, seatCenterZ: 0.066, backrestFrontZ: -0.16 };
}

// ============================================================================
// 3. SHOULDER PRESS PURE (`sm_shoulder_press_{frame,arm_l,arm_r}.glb`)
// ============================================================================
function buildShoulderPress() {
  console.log('\n[3/13] Shoulder Press Pure -> sm_shoulder_press_{frame,arm_l,arm_r}.glb');
  const dz = -0.36;
  const meta = splitAndTransformBilateral({
    rawFile: 'shoulder_press_pure.glb',
    frameName: 'sm_shoulder_press_frame.glb',
    armLName: 'sm_shoulder_press_arm_l.glb',
    armRName: 'sm_shoulder_press_arm_r.glb',
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      if (m === 7 || m === 8 || m === 3 || m === 4) return true;
      if (m === 1 && Math.abs(b.center[0]) > 0.20 && b.center[1] > 1.04) {
        if (b.size[0] > 0.15 || (b.center[1] < 1.15 && Math.abs(b.center[0]) < 0.46)) return true;
      }
      if (m === 0 && Math.abs(b.center[0]) > 0.22 && b.center[1] > 1.05 && b.center[2] > -0.20) return true;
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 6 && b.center[1] < 0.50) return true;
      if (p.materialIndex === 2 && b.center[1] > 0.28 && b.center[1] < 0.36 && b.size[2] > 0.32) return true;
      return false;
    },
    seatShiftY: -0.030,
    dz,
    rawPivotPosSide: [0.2841, 1.3900, -0.5716],
    rawPivotNegSide: [-0.2841, 1.3900, -0.5716],
    rawAxisPosSide: [0.9850, 0.1724, -0.0012],
    rawAxisNegSide: [0.9850, -0.1724, 0.0012],
    rawHandlePosSide: [0.335, 1.104, 0.422],
    rawHandleNegSide: [-0.335, 1.104, 0.422],
    frameOpts: { targetTris: 8800, dropTinyDim: 0.025, error: 0.015, maxKb: 360 },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxKb: 160 },
  });
  return { ...meta, seatTopY: 0.415, seatCenterZ: 0.055, backrestFrontZ: -0.149 };
}

// ============================================================================
// 4. DUAL PEC FLY / REVERSE FLY (`sm_pec_fly_{frame,arm_l,arm_r}.glb`)
// ============================================================================
function buildPecFly() {
  console.log('\n[4/13] Dual Pectoral-Reverse Fly Sel 700 -> sm_pec_fly_{frame,arm_l,arm_r}.glb');
  const dz = -0.52;
  const meta = splitAndTransformBilateral({
    rawFile: 'dual_pec_revfly_sel700.glb',
    frameName: 'sm_pec_fly_frame.glb',
    armLName: 'sm_pec_fly_arm_l.glb',
    armRName: 'sm_pec_fly_arm_r.glb',
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      const ax = Math.abs(b.center[0]);
      if (ax > 0.30 && b.min[1] > 0.78 && b.center[2] > 0.20) return true;
      if ((m === 5 || m === 9) && ax > 0.13 && ax < 0.22 && b.min[1] > 1.72 && b.center[2] > 0.35 && b.max[2] < 0.58) {
        if (b.center[1] > 1.835 || b.center[2] > 0.435) return true;
      }
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      // Strictly shift ONLY upper seat cushion, seat pan, seat bracket, yellow lever & lever pin (minY >= 0.31 so dy === 0.000!)
      if (p.materialIndex === 7 && b.center[1] < 0.65 && b.min[1] > 0.45) return true;
      if (p.materialIndex === 12 && b.center[1] < 0.60 && b.min[1] > 0.40) return true;
      if (p.materialIndex === 11 && Math.abs(b.center[0]) < 0.08 && b.center[1] > 0.45 && b.center[1] < 0.60 && b.center[2] > 0.50) return true;
      if (p.materialIndex === 5 && Math.abs(b.center[0]) < 0.14 && b.min[1] > 0.30 && b.max[1] < 0.64 && b.center[2] > 0.37) return true;
      return false;
    },
    seatShiftY: -0.241,
    dz,
    rawPivotPosSide: [0.170, 1.880, 0.396],
    rawPivotNegSide: [-0.170, 1.880, 0.396],
    rawAxisPosSide: [0, 1, 0],
    rawAxisNegSide: [0, 1, 0],
    rawHandlePosSide: [0.784, 0.920, 0.429],
    rawHandleNegSide: [-0.784, 0.920, 0.429],
    frameOpts: { targetTris: 14000, dropTinyDim: 0.025, error: 0.015, maxDim: 200, jpegQuality: 74, maxKb: 365, pruneDust: true },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxDim: 192, jpegQuality: 76, maxKb: 140, pruneDust: true },
  });
  return {
    ...meta,
    seatTopY: 0.418,
    seatCenterZ: 0.076,
    backrestFrontZ: -0.126,
    revFlyHandleLocalL: [fmt(0.790 - 0.170), fmt(1.019 - 1.880), fmt(0.315 - 0.396)],
    revFlyHandleLocalR: [fmt(-0.790 + 0.170), fmt(1.019 - 1.880), fmt(0.315 - 0.396)],
  };
}

// ============================================================================
// 5. DELTS / LATERAL RAISE MACHINE (`sm_lateral_raise_{frame,arm_l,arm_r}.glb`)
// ============================================================================
function buildLateralRaise() {
  console.log('\n[5/13] Delts Machine Sel 700 -> sm_lateral_raise_{frame,arm_l,arm_r}.glb');
  const seatX = 0.144;
  const dz = -0.12;
  const meta = splitAndTransformBilateral({
    rawFile: 'delts_sel700.glb',
    frameName: 'sm_lateral_raise_frame.glb',
    armLName: 'sm_lateral_raise_arm_l.glb',
    armRName: 'sm_lateral_raise_arm_r.glb',
    preTranslate: [-seatX, 0, 0],
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      const dx = Math.abs(b.center[0] - seatX);
      if (b.center[0] < -0.45) return false;
      if ((m === 0 || m === 6) && dx > 0.25 && b.center[1] > 0.98 && b.center[2] > -0.10 && b.center[2] < 0.30) return true;
      if ((m === 2 || m === 5 || m === 6) && dx > 0.14 && b.center[1] > 0.88 && b.center[2] > -0.40) {
        if (dx < 0.17 && b.center[2] < -0.20) return false;
        return true;
      }
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      const dx = Math.abs(b.center[0] - seatX);
      if (dx > 0.22) return false;
      if (p.materialIndex === 0 && b.center[1] < 0.65 && b.center[2] > 0.02) return true;
      if (p.materialIndex === 9 && b.center[1] < 0.58) return true;
      if (p.materialIndex === 1 && b.center[1] > 0.50 && b.center[1] < 0.60 && b.center[2] > 0.02) return true;
      if (p.materialIndex === 2 && b.min[1] > 0.28 && b.center[1] < 0.59 && b.center[2] > -0.06 && b.size[1] < 0.35) return true;
      return false;
    },
    seatShiftY: -0.219,
    dz,
    rawPivotPosSide: [seatX + 0.151, 1.037, -0.365],
    rawPivotNegSide: [seatX - 0.151, 1.037, -0.365],
    rawAxisPosSide: [0, 0, 1],
    rawAxisNegSide: [0, 0, 1],
    rawHandlePosSide: [0.501, 0.919, 0.433],
    rawHandleNegSide: [-0.219, 0.919, 0.433],
    frameOpts: { targetTris: 13000, dropTinyDim: 0.025, error: 0.015, maxDim: 192, jpegQuality: 74, maxKb: 360, pruneDust: true },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxDim: 192, jpegQuality: 76, maxKb: 140, pruneDust: true },
  });
  return {
    ...meta,
    seatTopY: 0.410,
    seatCenterZ: 0.054,
    backrestFrontZ: -0.075,
    elbowPadLocalL: [fmt(0.590 - (seatX + 0.151)), fmt(1.067 - 1.037), fmt(0.106 - (-0.365))],
    elbowPadLocalR: [fmt(-0.308 - (seatX - 0.151)), fmt(1.067 - 1.037), fmt(0.106 - (-0.365))],
  };
}

// ============================================================================
// 6. LOW ROW PURE (`sm_row_{frame,arm_l,arm_r}.glb`, kind: 'isoRowMachine')
// ============================================================================
function buildIsoRow() {
  console.log('\n[6/13] Low Row Pure -> sm_row_{frame,arm_l,arm_r}.glb');
  const dz = 0.40;
  const meta = splitAndTransformBilateral({
    rawFile: 'low_row_pure.glb',
    frameName: 'sm_row_frame.glb',
    armLName: 'sm_row_arm_l.glb',
    armRName: 'sm_row_arm_r.glb',
    rotateY: Math.PI,
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      const maxDim = Math.max(b.size[0], b.size[1], b.size[2]);
      if (m === 3 || m === 4 || m === 5 || m === 6) return true;
      // Exclude the 8 tiny static frame bolts (node_1_c6..c13 at |x|≈0.06, y=1.07..1.16) that previously floated in front of yellow arms!
      if (m === 1 && b.center[1] > 0.56) {
        if (maxDim < 0.025 && Math.abs(b.center[0]) < 0.08 && b.center[1] > 1.00 && b.center[1] < 1.25) return false;
        return true;
      }
      if (m === 0 && Math.abs(b.center[0]) > 0.08 && b.center[1] > 0.58 && b.center[1] < 1.48) return true;
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 7 && b.center[1] < 0.60) return true;
      if (p.materialIndex === 0 && b.center[1] > 0.37 && b.center[1] < 0.43 && b.size[2] > 0.25) return true;
      if (p.materialIndex === 2 && Math.abs(b.center[0]) > 0.04 && Math.abs(b.center[0]) < 0.08 && b.center[1] > 0.30 && b.center[1] < 0.48 && b.size[2] > 0.35) return true;
      return false;
    },
    seatShiftY: -0.101,
    dz,
    rawPivotPosSide: [0.1703, 1.6004, -0.3045],
    rawPivotNegSide: [-0.1703, 1.6004, -0.3045],
    rawAxisPosSide: [0.9665, 0, -0.2567],
    rawAxisNegSide: [0.9665, 0, 0.2567],
    rawHandlePosSide: [0.233, 0.760, -0.296],
    rawHandleNegSide: [-0.233, 0.760, -0.296],
    frameOpts: { targetTris: 8500, dropTinyDim: 0.025, error: 0.015, maxKb: 360, pruneDust: true },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxKb: 160, pruneDust: true, pruneDustOpts: { maxDim: 0.022, minGap: 0.020 } },
  });
  return {
    ...meta,
    seatTopY: 0.417,
    seatCenterZ: -0.037,
    chestPadRearZ: 0.069,
    chestPadYRange: [0.829, 1.144],
    // Real vertical neutral handles (node_1_c20/c21) in transformed world & arm-local coordinates!
    narrowHandleWorldL: [0.063, 0.695, 0.634],
    narrowHandleWorldR: [-0.063, 0.695, 0.634],
    narrowHandleRestLocalL: [fmt(0.063 - meta.pivotL[0]), fmt(0.695 - meta.pivotL[1]), fmt(0.634 - meta.pivotL[2])],
    narrowHandleRestLocalR: [fmt(-0.063 - meta.pivotR[0]), fmt(0.695 - meta.pivotR[1]), fmt(0.634 - meta.pivotR[2])],
  };
}

// ============================================================================
// 7. T-ROW BAR (`sm_tbar_row_frame.glb` + `sm_tbar_row_arm.glb`)
// ============================================================================
function buildTBarRow() {
  console.log('\n[7/13] T-Row Bar -> sm_tbar_row_frame.glb + sm_tbar_row_arm.glb');
  // Preserve raw textured mat[5] knurled rubber grips! (Never strip mat[5] texture!)
  const raw = loadGlbDoc(resolveSource('t_row_bar.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Stationary front-upright rest cradle/stopper assembly bolted to node_0_c10:
  // MUST stay on frameParts (NOT rotated with straightened arm -> eliminates floating triangular shard on front upright!)
  const stationaryStopperNames = new Set([
    'node_5_c6', 'node_12_c0', 'node_4_c7', 'node_2_c1', 'node_1_c66', 'node_1_c73',
  ]);

  const isArmPart = (p) => {
    if (stationaryStopperNames.has(p.name)) return false;
    const m = p.materialIndex;
    const b = p.bounds;
    const [cx, cy, cz] = b.center;
    if (m === 9) return true; // bumper plates on T-bar horn
    if (m === 5) return true; // textured rubber T-bar handles (c2..c5) & weight horn (c0/c1)
    if (m === 4 && cy > 0.85 && cz < -0.25) return true; // top handle caps
    if (m === 6 && cz < -0.25) return true; // horn collars & handle collars
    if (m === 0 && (p.name === 'node_0_c5' || p.name === 'node_0_c3')) return true; // main lever beam + handle V-bar
    if (m === 1 && cx < -0.10 && cy > 0.45 && cz < -0.15) return true; // bolts on lever arm (exclude lower stopper bolts)
    return false;
  };

  const frameParts = [];
  const armParts = [];
  for (const p of exp.parts) {
    // Keep one clean Technogym bumper plate on the horn (drop redundant second stacked plate node_9_c1 for web budget)
    if (p.materialIndex === 9 && p.name === 'node_9_c1') continue;
    if (isArmPart(p)) {
      if (p.name === 'node_0_c5') p.forceProtect = true;
      armParts.push(p);
    } else {
      frameParts.push(p);
    }
  }

  const rawCenterX = 0.139;
  const rawPivot = [0.139, 0.244, 0.539];
  const dz = 0.25;

  const frameDoc = cloneDoc(raw, frameParts);
  transformDoc(frameDoc, { preTranslate: [-rawCenterX, 0, 0], rotateY: Math.PI });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotWorld = transformPoint(rawPivot, {
    preTranslate: [-rawCenterX, 0, 0],
    rotateY: Math.PI,
    translate: [0, dy, dz],
  });

  const hWideA = exp.parts.find((p) => p.name === 'node_5_c3').bounds.center;
  const hWideB = exp.parts.find((p) => p.name === 'node_5_c4').bounds.center;
  const hNarrowA = exp.parts.find((p) => p.name === 'node_5_c2').bounds.center;
  const hNarrowB = exp.parts.find((p) => p.name === 'node_5_c5').bounds.center;
  const straightenYaw = Math.atan2(-(hWideB[2] - hWideA[2]), hWideB[0] - hWideA[0]);
  const armRotY = Math.PI - straightenYaw;

  const armDoc = cloneDoc(raw, armParts);
  transformDoc(armDoc, {
    preTranslate: [-rawPivot[0], -rawPivot[1], -rawPivot[2]],
    rotateY: armRotY,
  });

  const xformHandleLocal = (pt) =>
    transformPoint([pt[0] - rawPivot[0], pt[1] - rawPivot[1], pt[2] - rawPivot[2]], { rotateY: armRotY });
  const wA = xformHandleLocal(hWideA);
  const wB = xformHandleLocal(hWideB);
  const nA = xformHandleLocal(hNarrowA);
  const nB = xformHandleLocal(hNarrowB);
  const handleWideLocalL = wA[0] > wB[0] ? wA : wB;
  const handleWideLocalR = wA[0] > wB[0] ? wB : wA;
  const handleNarrowLocalL = nA[0] > nB[0] ? nA : nB;
  const handleNarrowLocalR = nA[0] > nB[0] ? nB : nA;
  const handleMidLocal = [
    (handleWideLocalL[0] + handleWideLocalR[0]) * 0.5,
    (handleWideLocalL[1] + handleWideLocalR[1]) * 0.5,
    (handleWideLocalL[2] + handleWideLocalR[2]) * 0.5,
  ];
  if (Math.abs(handleMidLocal[0]) > 1e-3) {
    transformDoc(armDoc, { translate: [-handleMidLocal[0], 0, 0] });
    handleWideLocalL[0] -= handleMidLocal[0];
    handleWideLocalR[0] -= handleMidLocal[0];
    handleNarrowLocalL[0] -= handleMidLocal[0];
    handleNarrowLocalR[0] -= handleMidLocal[0];
    handleMidLocal[0] = 0;
  }

  console.log(
    `  Split: frame=${frameParts.length}, arm=${armParts.length} | straightenYaw=${((straightenYaw * 180) / Math.PI).toFixed(2)}deg | pivot=${fmtArr(pivotWorld)} | wideL=${fmtArr(handleWideLocalL)} wideR=${fmtArr(handleWideLocalR)}`
  );

  const fRes = finalizeAndSave(frameDoc, 'sm_tbar_row_frame.glb', {
    targetTris: 10500,
    dropTinyDim: 0.025,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    maxKb: 360,
    pruneDust: true,
  });
  const aRes = finalizeAndSave(armDoc, 'sm_tbar_row_arm.glb', {
    targetTris: 4200,
    dropTinyDim: 0.020,
    error: 0.015,
    maxError: 0.015,
    maxDim: 192,
    jpegQuality: 74,
    maxKb: 220,
    pruneDust: true,
  });

  return {
    files: { 'sm_tbar_row_frame.glb': fRes.kb, 'sm_tbar_row_arm.glb': aRes.kb },
    frameBounds: { min: fRes.bounds.min.map(fmt), max: fRes.bounds.max.map(fmt) },
    pivot: pivotWorld.map(fmt),
    axis: [1, 0, 0],
    handleRestLocal: handleMidLocal.map(fmt),
    handleWideLocalL: handleWideLocalL.map(fmt),
    handleWideLocalR: handleWideLocalR.map(fmt),
    handleNarrowLocalL: handleNarrowLocalL.map(fmt),
    handleNarrowLocalR: handleNarrowLocalR.map(fmt),
    chestPadRearZ: fmt(0.25 - 0.098),
    chestPadTopY: fmt(1.208 + dy),
    footplateTopY: fmt(0.20 + dy),
    footplateZ: fmt(0.25 - 0.745),
  };
}

// ============================================================================
// 8. PULLDOWN PURE (`sm_pulldown_{frame,arm_l,arm_r}.glb`, kind: 'leveragePulldownMachine')
// ============================================================================
function buildPulldown() {
  console.log('\n[8/13] Pulldown Pure -> sm_pulldown_{frame,arm_l,arm_r}.glb');
  const dz = 0.75;
  const meta = splitAndTransformBilateral({
    rawFile: 'pulldown_pure.glb',
    frameName: 'sm_pulldown_frame.glb',
    armLName: 'sm_pulldown_arm_l.glb',
    armRName: 'sm_pulldown_arm_r.glb',
    rotateY: Math.PI,
    isArmPart: (p) => {
      const m = p.materialIndex;
      const b = p.bounds;
      const tris = p.indices.length / 3;
      if (m === 2 || m === 5 || m === 6 || m === 7) return true; // yellow arms, bumper plates, inserts, decals
      // ONLY true moving chrome handles (c16/c17, c40/c41) and weight horns (c50/c51) — exclude static upright bolts!
      if (m === 3 && tris >= 60 && Math.abs(b.center[0]) > 0.16 && b.center[1] > 0.84) return true;
      // ONLY handle mount brackets (c23/c24) and weight horn collars (c7/c8, c16/c17)
      if (m === 0 && tris >= 100 && Math.abs(b.center[0]) > 0.16 && b.center[1] > 0.80) return true;
      return false;
    },
    // Remove stray dangling vertical rod (node_0_c19) hanging into mid-air from the underside of the thigh-roller arch!
    omitFramePart: (p) => p.name === 'node_0_c19',
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 4 && b.center[1] < 0.48) return true;
      if (p.materialIndex === 1 && b.center[1] > 0.25 && b.center[1] < 0.36 && b.center[2] > 0.58) return true;
      return false;
    },
    seatShiftY: -0.025,
    isExtraShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 4 && b.center[1] > 0.50 && b.center[1] < 0.76) return true;
      if (p.materialIndex === 0 && b.center[1] > 0.56 && b.center[1] < 0.70 && b.center[2] > 0.44 && b.center[2] < 0.56) return true;
      return false;
    },
    extraShiftY: 0.008,
    dz,
    rawPivotPosSide: [0.1900, 1.2154, -0.2201],
    rawPivotNegSide: [-0.1900, 1.2154, -0.2201],
    rawAxisPosSide: [0.9953, 0.0973, 0.0011],
    rawAxisNegSide: [0.9953, -0.0973, -0.0011],
    rawHandlePosSide: [0.306, 1.947, 0.426],
    rawHandleNegSide: [-0.306, 1.947, 0.426],
    frameOpts: { targetTris: 8500, dropTinyDim: 0.025, error: 0.015, maxKb: 360, pruneDust: true },
    armOpts: { targetTris: 2600, dropTinyDim: 0.015, error: 0.015, maxKb: 160, pruneDust: true },
  });
  return {
    ...meta,
    seatTopY: 0.410,
    seatCenterZ: -0.030,
    thighRollerBottomY: 0.549,
    thighRollerZ: 0.244,
  };
}

// ============================================================================
// 9. PULLOVER PURE (`sm_pullover_frame.glb` + `sm_pullover_arm.glb`)
// ============================================================================
function buildPullover() {
  console.log('\n[9/13] Pullover Pure -> sm_pullover_frame.glb + sm_pullover_arm.glb');
  const raw = loadGlbDoc(resolveSource('pullover_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isArmPart = (p) => {
    const m = p.materialIndex;
    const b = p.bounds;
    if (m === 7 || m === 4) return true; // yellow pullover arms + decals
    // Twin overhead elbow pads & brackets (node_8_c2/c3/c5/c6: y > 1.20, |x| > 0.22)
    if (m === 8 && Math.abs(b.center[0]) > 0.22 && b.min[1] > 1.18) return true;
    // Note: keep rear headrest frame arch (node_1_c111/c60/c61) & side belt-cam pulleys (node_2_c21/c22) STATIC on frame!
    // Bolts on yellow arms (y > 1.20, |x| > 0.30, z > -0.22)
    if (m === 5 && b.min[1] > 1.20 && Math.abs(b.center[0]) > 0.30 && b.center[2] > -0.22) return true;
    return false;
  };

  const frameParts = [];
  const armParts = [];
  for (const p of exp.parts) {
    if (isArmPart(p)) armParts.push(p);
    // Omit loose unfastened lap-belt loops (node_2_c8/c9) & buckle (m=5 at y=0.60..0.72, z=-0.08..0.04) crossing empty abdomen space
    else if (p.materialIndex === 2 && (p.name === 'node_2_c8' || p.name === 'node_2_c9')) continue;
    else if (p.materialIndex === 5 && p.bounds.center[0] > 0.05 && p.bounds.center[0] < 0.22 && p.bounds.center[1] > 0.60 && p.bounds.center[1] < 0.72 && Math.abs(p.bounds.center[2] + 0.04) < 0.12) continue;
    else frameParts.push(p);
  }

  // Restore/add the horizontal cylindrical steel grip crossbar connecting the two black lever arm tips
  // (node_8_c2 at x=+0.29..+0.38, node_8_c3 at x=-0.38..-0.29) at y=1.565, z=-0.205 (raw space)
  // so hands have a real cylindrical steel bar at exact anatomical forearm reach (0.0mm overstretch!)
  const crossbarRawY = 1.565;
  const crossbarRawZ = -0.205;
  armParts.push(
    makeHorizontalBarPart(-0.355, 0.355, crossbarRawY, crossbarRawZ, 0.017, 5, 'pullover_grip_crossbar', {
      radialSegments: 24,
      forceProtect: true,
    })
  );

  const seatParts = frameParts.filter((p) => {
    const b = p.bounds;
    if (p.materialIndex === 8 && b.center[1] < 0.72 && b.center[2] > -0.18) return true;
    if (p.materialIndex === 1 && Math.abs(b.center[0]) < 0.20 && b.center[1] > 0.44 && b.center[1] < 0.62 && b.center[2] > -0.15) return true;
    return false;
  });
  shiftPartsY(seatParts, -0.280);
  const seatRailParts = frameParts.filter((p) => {
    const b = p.bounds;
    return p.materialIndex === 2 && Math.abs(b.center[0]) < 0.08 && b.min[1] > 0.20 && b.max[1] < 0.54 && b.center[2] > -0.22 && b.center[2] < 0.02;
  });
  shiftPartsY(seatRailParts, -0.180);

  const dz = 0.04;
  const frameDoc = cloneDoc(raw, frameParts);
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const rawPivot = [0, 1.055, -0.204];
  const pivotWorld = [0, rawPivot[1] + dy, rawPivot[2] + dz];
  const armDoc = cloneDoc(raw, armParts);
  transformDoc(armDoc, { preTranslate: [-rawPivot[0], -rawPivot[1], -rawPivot[2]] });

  const handleRestLocal = [0, crossbarRawY - rawPivot[1], crossbarRawZ - rawPivot[2]];

  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length} | pivot=${fmtArr(pivotWorld)} | gripCrossbarLocal=${fmtArr(handleRestLocal)}`);
  const fRes = finalizeAndSave(frameDoc, 'sm_pullover_frame.glb', {
    targetTris: 10500,
    dropTinyDim: 0.025,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    maxKb: 360,
    pruneDust: true,
  });
  const aRes = finalizeAndSave(armDoc, 'sm_pullover_arm.glb', {
    targetTris: 3200,
    dropTinyDim: 0.018,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    maxKb: 160,
    pruneDust: true,
  });

  return {
    files: { 'sm_pullover_frame.glb': fRes.kb, 'sm_pullover_arm.glb': aRes.kb },
    frameBounds: { min: fRes.bounds.min.map(fmt), max: fRes.bounds.max.map(fmt) },
    pivot: pivotWorld.map(fmt),
    axis: [1, 0, 0],
    handleRestLocal: handleRestLocal.map(fmt),
    seatTopY: fmt(0.697 - 0.280 + dy),
    seatCenterZ: fmt(0.0 + dz),
    backrestFrontZ: fmt(-0.139 + dz),
  };
}

// ============================================================================
// 10. PURE STRENGTH BICEPS PREACHER CURL (`sm_arm_curl_frame.glb` + `sm_arm_curl_arm.glb`)
//     Swapped from luxury Artis monolith -> basic open-frame yellow Pure Strength plate-loaded
//     preacher curl at STRICT 1:1 uniform scale = 1.0!
// ============================================================================
function buildBicepsPure() {
  console.log('\n[10/13] Biceps Pure -> sm_arm_curl_frame.glb + sm_arm_curl_arm.glb (1:1 scale)');
  const raw = loadGlbDoc(resolveSource('biceps_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  // Raw model faces -Z with seat centered at X=-0.115.
  // Moving curl arm pivots around its real mechanical elbow bearing at Y=0.850, Z=-0.151 (node_1_c1).
  // Swiveling EZ-curl handles (node_2_c81/c82 + brackets node_1_c10/c11 + endcaps node_2_c74/c75)
  // are rotated inward around their real swivel crossbar pin (Y=0.565, Z=-0.337) into ergonomic grip position!
  const swivelHandleNames = new Set([
    'node_1_c10', 'node_1_c11',
    'node_2_c81', 'node_2_c82',
    'node_2_c74', 'node_2_c75',
  ]);
  const armPartNames = new Set([
    ...swivelHandleNames,
    'node_1_c0', 'node_1_c1', 'node_1_c26', 'node_1_c30', 'node_2_c41',
    'node_0_c1', 'node_1_c8', 'node_2_c57', 'node_0_c13',
  ]);

  const frameParts = [];
  const armParts = [];
  for (const p of exp.parts) {
    if (armPartNames.has(p.name)) {
      // Rotate swiveling handles +85 deg around X at crossbar swivel pin (Y=0.565, Z=-0.337)
      // so the handles angle naturally upward/inward toward the athlete's wrists on the preacher pad!
      if (swivelHandleNames.has(p.name)) {
        const py = 0.565, pz = -0.337;
        const ang = 1.48; // +85 deg around +X in raw -Z-facing space tilts handles UP & toward athlete (+Z_raw)
        const c = Math.cos(ang), s = Math.sin(ang);
        for (let i = 0; i < p.positions.length; i += 3) {
          const y = p.positions[i + 1] - py;
          const z = p.positions[i + 2] - pz;
          p.positions[i + 1] = py + y * c - z * s;
          p.positions[i + 2] = pz + y * s + z * c;
        }
        if (p.normals) {
          for (let i = 0; i < p.normals.length; i += 3) {
            const ny = p.normals[i + 1];
            const nz = p.normals[i + 2];
            p.normals[i + 1] = ny * c - nz * s;
            p.normals[i + 2] = ny * s + nz * c;
          }
        }
      }
      armParts.push(p);
    } else {
      frameParts.push(p);
    }
  }

  // Adjust telescoping seat down by -0.145 m along chrome seatpost (seatTopY = 0.521 m) so seated 1.75 m
  // athlete's armpits clear the 1.002 m preacher pad crest and upper arms rest 100% FLUSH on the sloped deck!
  const seatParts = frameParts.filter((p) => {
    const b = p.bounds;
    if (Math.abs(b.center[0] - (-0.115)) > 0.24) return false;
    if (p.materialIndex === 5 && b.center[1] < 0.72 && b.center[2] > 0.08) return true; // seat cushion node_5_c1
    if (p.materialIndex === 1 && b.center[1] > 0.50 && b.center[1] < 0.65 && b.center[2] > 0.14) return true; // seat pan node_1_c25
    if (p.materialIndex === 1 && b.min[1] > 0.24 && b.max[1] < 0.62 && b.center[2] > 0.10) return true; // side plates node_1_c35/36
    if (p.materialIndex === 0 && b.min[1] > 0.22 && b.max[1] < 0.54 && b.center[2] > -0.04 && b.center[2] < 0.10) return true; // lever pin
    return false;
  });
  shiftPartsY(seatParts, -0.110);

  // Rotate 180 deg around Y (now facing +Z, weight plate horn on -X away from +X/+Z hero camera!),
  // center seat at X = 0.000, ground strictly at Y = 0.000, shift Z by +0.20!
  const dz = 0.20;
  const seatXRaw = -0.115;
  const frameDoc = cloneDoc(raw, frameParts);
  transformDoc(frameDoc, { preTranslate: [-seatXRaw, 0, 0], rotateY: Math.PI });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  // Pivot in transformed world space (strict 1:1 uniform scale = 1.0!)
  const rawPivot = [seatXRaw, 0.850, -0.151];
  const pivotWorld = [0, rawPivot[1] + dy, -rawPivot[2] + dz]; // [0, 0.850, +0.351]

  const armDoc = cloneDoc(raw, armParts);
  transformDoc(armDoc, { preTranslate: [-rawPivot[0], -rawPivot[1], -rawPivot[2]], rotateY: Math.PI });

  // Measure exact transformed silver handle centers (mat=2, node_2_c81/c82) in arm local space!
  const gripParts = armDoc.parts.filter((p) => p.materialIndex === 2 && p.indices.length > 1000);
  let sumY = 0, sumZ = 0, cnt = 0;
  for (const gp of gripParts) {
    for (let i = 0; i < gp.positions.length; i += 3) {
      sumY += gp.positions[i + 1];
      sumZ += gp.positions[i + 2];
      cnt++;
    }
  }
  const avgY = cnt ? sumY / cnt : -0.20;
  const avgZ = cnt ? sumZ / cnt : 0.24;
  const handleLocalL = [0.185, avgY, avgZ];
  const handleLocalR = [-0.185, avgY, avgZ];
  const handleRestLocal = [0, avgY, avgZ];

  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length} | pivot=${fmtArr(pivotWorld)} | handleLocalL=${fmtArr(handleLocalL)}`);
  const fRes = finalizeAndSave(frameDoc, 'sm_arm_curl_frame.glb', {
    targetTris: 11500,
    dropTinyDim: 0.025,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    maxKb: 360,
    pruneDust: true,
  });
  const aRes = finalizeAndSave(armDoc, 'sm_arm_curl_arm.glb', {
    targetTris: 3000,
    dropTinyDim: 0.018,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    maxKb: 160,
    pruneDust: true,
  });

  return {
    files: { 'sm_arm_curl_frame.glb': fRes.kb, 'sm_arm_curl_arm.glb': aRes.kb },
    frameBounds: { min: fRes.bounds.min.map(fmt), max: fRes.bounds.max.map(fmt) },
    pivot: pivotWorld.map(fmt),
    axis: [1, 0, 0],
    handleRestLocal: handleRestLocal.map(fmt),
    handleLocalL: handleLocalL.map(fmt),
    handleLocalR: handleLocalR.map(fmt),
    seatTopY: fmt(0.666 - 0.110 + dy),
    seatCenterZ: fmt(-0.273 + dz),
  };
}

// ============================================================================
// 11. SELECTION 900 ARM EXTENSION (`sm_arm_ext_frame.glb` + `sm_arm_ext_arm.glb`)
//     Swapped from luxury Artis monolith -> open-frame Selection 900 at STRICT 1:1 uniform scale = 1.0!
// ============================================================================
function buildArmExtensionSel900() {
  console.log('\n[11/13] Arm Extension Selection 900 -> sm_arm_ext_frame.glb + sm_arm_ext_arm.glb (1:1 scale)');
  const raw = loadGlbDoc(resolveSource('arm_extension_sel900.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const seatX = 0.142;
  // Moving arm parts: curved twin side arms (node_4_c4/c5), elbow joints (node_0_c79/c80),
  // handle shafts (node_2_c6/c7), black rubber grips (node_0_c24/c25), endcaps (node_2_c4/c5),
  // and concentric pivot collars (node_0_c84/c85, node_4_c32/c33).
  const armPartNames = new Set([
    'node_4_c4', 'node_4_c5',
    'node_0_c79', 'node_0_c80',
    'node_2_c6', 'node_2_c7',
    'node_0_c24', 'node_0_c25',
    'node_2_c4', 'node_2_c5',
    'node_0_c84', 'node_0_c85',
    'node_4_c32', 'node_4_c33',
  ]);

  const frameParts = [];
  const armParts = [];
  for (const p of exp.parts) {
    if (armPartNames.has(p.name)) armParts.push(p);
    else frameParts.push(p);
  }

  // Slide adjustable seat cushion + pan + yellow lever + slide bracket down -0.245 m along seatpost -> seatTopY=0.417 m!
  const seatParts = frameParts.filter((p) => {
    const b = p.bounds;
    if (Math.abs(b.center[0] - seatX) > 0.24) return false;
    if (p.materialIndex === 1 && b.center[1] < 0.67 && b.center[2] > -0.02) return true; // seat cushion node_1_c3
    if (p.materialIndex === 0 && b.min[1] > 0.50 && b.max[1] < 0.64 && b.center[2] > -0.02) return true; // seat pan node_0_c115
    if (p.materialIndex === 3 && b.min[1] > 0.50 && b.max[1] < 0.60 && b.center[2] > 0.10) return true; // yellow lever node_3_c4
    if (p.materialIndex === 2 && b.min[1] > 0.50 && b.max[1] < 0.54 && b.center[2] > 0.10) return true; // lever pin node_2_c43
    if (p.materialIndex === 4 && b.min[1] > 0.30 && b.max[1] < 0.63 && b.center[2] > -0.02) return true; // under-seat brackets node_4_c41/42/50/51
    return false;
  });
  shiftPartsY(seatParts, -0.245);

  const dz = -0.05;
  const frameDoc = cloneDoc(raw, frameParts);
  transformDoc(frameDoc, { preTranslate: [-seatX, 0, 0] });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const rawPivot = [seatX, 0.785, -0.135];
  const pivotWorld = [0, rawPivot[1] + dy, rawPivot[2] + dz]; // [0, 0.785, -0.185]
  const armDoc = cloneDoc(raw, armParts);
  transformDoc(armDoc, { preTranslate: [-rawPivot[0], -rawPivot[1], -rawPivot[2]] });

  // Exact rubber grip centers node_0_c24/c25 (raw [0.396 / -0.114, 1.183, -0.144])
  const handleLocalL = [0.396 - rawPivot[0], 1.175 - rawPivot[1], -0.135 - rawPivot[2]];
  const handleLocalR = [-0.114 - rawPivot[0], 1.175 - rawPivot[1], -0.135 - rawPivot[2]];
  const handleRestLocal = [0, handleLocalL[1], handleLocalL[2]];

  console.log(`  Split: frame=${frameParts.length}, arm=${armParts.length} | pivot=${fmtArr(pivotWorld)} | handleLocalL=${fmtArr(handleLocalL)}`);
  const fRes = finalizeAndSave(frameDoc, 'sm_arm_ext_frame.glb', {
    targetTris: 13000,
    dropTinyDim: 0.025,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 74,
    maxKb: 360,
    pruneDust: true,
  });
  const aRes = finalizeAndSave(armDoc, 'sm_arm_ext_arm.glb', {
    targetTris: 3200,
    dropTinyDim: 0.015,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    maxKb: 160,
    pruneDust: true,
  });

  return {
    files: { 'sm_arm_ext_frame.glb': fRes.kb, 'sm_arm_ext_arm.glb': aRes.kb },
    frameBounds: { min: fRes.bounds.min.map(fmt), max: fRes.bounds.max.map(fmt) },
    pivot: pivotWorld.map(fmt),
    axis: [1, 0, 0],
    handleRestLocal: handleRestLocal.map(fmt),
    handleLocalL: handleLocalL.map(fmt),
    handleLocalR: handleLocalR.map(fmt),
    seatTopY: fmt(0.662 - 0.245 + dy),
    seatCenterZ: fmt(0.090 + dz),
    backrestFrontZ: fmt(-0.214 + dz),
  };
}

// ============================================================================
// 12. SEATED DIP PURE (`sm_seated_dip_{frame,arm_l,arm_r}.glb`)
// ============================================================================
function buildSeatedDip() {
  console.log('\n[12/13] Seated Dip Pure -> sm_seated_dip_{frame,arm_l,arm_r}.glb');
  const dz = 0.65;
  const meta = splitAndTransformBilateral({
    rawFile: 'seated_dip_pure.glb',
    frameName: 'sm_seated_dip_frame.glb',
    armLName: 'sm_seated_dip_arm_l.glb',
    armRName: 'sm_seated_dip_arm_r.glb',
    rotateY: Math.PI,
    isArmPart: (p) => {
      const m = p.materialIndex;
      const tris = p.indices.length / 3;
      if (m === 6 || m === 4 || m === 2 || m === 5) return true; // yellow dip arms, decals, plates, plate inserts
      // ONLY the 4 true chrome moving parts (c0/c1 weight horns + c2/c3 dip handles) — ZERO floor bolts!
      if (m === 0 && tris >= 400) return true;
      // ONLY handle mounting tubes/endcaps & rear horn collars — ZERO floor feet or thigh-roller caps!
      if (m === 1 && ['node_1_c0', 'node_1_c1', 'node_1_c2', 'node_1_c3', 'node_1_c8', 'node_1_c9', 'node_1_c11', 'node_1_c12'].includes(p.name)) return true;
      return false;
    },
    isSeatShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 7 && b.center[1] < 0.45) return true;
      if (p.materialIndex === 3 && Math.abs(b.center[0]) < 0.16 && b.center[1] > 0.22 && b.center[1] < 0.34 && b.center[2] > 0.45) return true;
      return false;
    },
    seatShiftY: 0.010,
    isExtraShiftPart: (p) => {
      const b = p.bounds;
      if (p.materialIndex === 7 && b.center[1] > 0.54) return true;
      if (p.materialIndex === 1 && b.center[1] > 0.60 && b.center[1] < 0.70 && b.center[2] > 0.32 && b.center[2] < 0.44) return true;
      if (p.materialIndex === 3 && b.center[1] > 0.62 && b.center[1] < 0.67 && b.center[2] > 0.35 && b.center[2] < 0.40) return true;
      return false;
    },
    extraShiftY: -0.015,
    dz,
    rawPivotPosSide: [0.3412, 0.8600, -0.1658],
    rawPivotNegSide: [-0.3412, 0.8600, -0.1658],
    rawAxisPosSide: [1, 0, 0],
    rawAxisNegSide: [1, 0, 0],
    rawHandlePosSide: [0.295, 0.891, 0.655],
    rawHandleNegSide: [-0.293, 0.891, 0.655],
    frameOpts: { targetTris: 10500, dropTinyDim: 0.025, error: 0.015, maxKb: 360, pruneDust: true },
    armOpts: { targetTris: 3000, dropTinyDim: 0.015, error: 0.015, maxKb: 160, pruneDust: true },
  });
  return {
    ...meta,
    seatTopY: 0.413,
    seatCenterZ: 0.000,
    thighRollerBottomY: 0.550,
    thighRollerZ: 0.276,
  };
}

// ============================================================================
// 13. KNEELING EASY CHIN DIP (`sm_assisted_dip_frame.glb` + `sm_assisted_dip_pad.glb`)
// ============================================================================
function buildAssistedDipChin() {
  console.log('\n[13/13] Kneeling Easy Chin Dip -> sm_assisted_dip_frame.glb + sm_assisted_dip_pad.glb');
  const raw = loadGlbDoc(resolveSource('kneeling_easy_chin_dip.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isPadPart = (p) => {
    const m = p.materialIndex;
    const b = p.bounds;
    const [cx, cy, cz] = b.center;
    if (m === 12) return true;
    if (m === 2 && p.name === 'node_2_c17') return true;
    if (m === 6 && p.name === 'node_6_c8') return true;
    if (m === 3 && p.name === 'node_3_c6') return true;
    if (m === 3 && ['node_3_c2','node_3_c3','node_3_c4','node_3_c9','node_3_c10','node_3_c13','node_3_c16','node_3_c17','node_3_c18','node_3_c19'].includes(p.name)) return true;
    if (m === 4 && (p.name === 'node_4_c0' || p.name === 'node_4_c5')) return true;
    if (m === 6 && (p.name === 'node_6_c4' || p.name === 'node_6_c5')) return true;
    if (m === 8 && p.name === 'node_8_c1') return true;
    if (m === 2 && ['node_2_c7','node_2_c8','node_2_c10','node_2_c49','node_2_c50'].includes(p.name)) return true;
    if (cx > -0.27 && cx < 0.08 && cy > 0.72 && cy < 1.18 && cz > -0.80 && cz < 0.24 && Math.max(...b.size) < 0.05) return true;
    return false;
  };

  const frameParts = [];
  const padParts = [];
  for (const p of exp.parts) {
    if (isPadPart(p)) {
      padParts.push(p);
      continue;
    }
    // Replace the 4 ultra-dense 5,208-tri diamond-tread step plates (20,832 tris!) with clean 12-tri
    // solid plates of the exact same bounding box!
    if (p.materialIndex === 2 && ['node_2_c29', 'node_2_c30', 'node_2_c45', 'node_2_c46'].includes(p.name)) {
      frameParts.push(makeBoxPart(p.bounds.min, p.bounds.max, 2, p.name + '_box', { forceProtect: true }));
      continue;
    }
    // Replace the 19 enclosed internal weight-stack plates (6,992 tris) with 1 clean solid weight block!
    if (p.materialIndex === 1) {
      if (p.name === 'node_1_c0') {
        frameParts.push(makeBoxPart([0.501, 0.157, -0.225], [0.681, 0.478, 0.305], 1, 'weight_stack_block', { forceProtect: true }));
      }
      continue;
    }
    // No forceProtect starvation: finalizeGlbDoc simplifies each connected component cleanly with hard floors,
    // preserving ALL 3 weight-stack shroud shells (node_3_c23/c27/c28), 63cm rear crossbeam (node_3_c11),
    // and ALL pull-up/dip bars & tower uprights 100% intact!
    frameParts.push(p);
  }

  const preTranslate = [0.096, 0, -0.107];
  const frameDoc = cloneDoc(raw, frameParts);
  transformDoc(frameDoc, { preTranslate });
  mirrorDocX(frameDoc);
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, 0] });

  const padRawTop = [-0.096, 1.269, 0.107];
  const padRestWorld = transformPoint(padRawTop, { preTranslate, mirrorX: true, translate: [0, dy, 0] });
  const padDoc = cloneDoc(raw, padParts);
  transformDoc(padDoc, { preTranslate: [-padRawTop[0], -padRawTop[1], -padRawTop[2]] });
  mirrorDocX(padDoc);

  console.log(`  Split: frame=${frameParts.length}, pad=${padParts.length} | padRestWorld=${fmtArr(padRestWorld)}`);
  const fRes = finalizeAndSave(frameDoc, 'sm_assisted_dip_frame.glb', {
    targetTris: 14000,
    dropTinyDim: 0.025,
    error: 0.015,
    maxDim: 224,
    jpegQuality: 76,
    maxKb: 380,
    pruneDust: true,
  });
  const pRes = finalizeAndSave(padDoc, 'sm_assisted_dip_pad.glb', {
    targetTris: 2800,
    dropTinyDim: 0.018,
    error: 0.015,
    maxDim: 192,
    jpegQuality: 76,
    maxKb: 160,
    pruneDust: true,
  });

  return {
    files: { 'sm_assisted_dip_frame.glb': fRes.kb, 'sm_assisted_dip_pad.glb': pRes.kb },
    frameBounds: { min: fRes.bounds.min.map(fmt), max: fRes.bounds.max.map(fmt) },
    padRestWorld: padRestWorld.map(fmt),
    slideRangeY: [0.24, 1.27],
    dipHandleL: [0.317, fmt(1.300 + dy), fmt(0.270 - 0.107)],
    dipHandleR: [-0.317, fmt(1.300 + dy), fmt(0.270 - 0.107)],
    pullupHandleWideL: [0.420, fmt(2.215 + dy), fmt(0.093 - 0.107)],
    pullupHandleWideR: [-0.420, fmt(2.215 + dy), fmt(0.093 - 0.107)],
    pullupHandleCloseL: [0.210, fmt(2.140 + dy), fmt(0.093 - 0.107)],
    pullupHandleCloseR: [-0.210, fmt(2.140 + dy), fmt(0.093 - 0.107)],
  };
}

// ============================================================================
// RUN ALL 13 MACHINES
// ============================================================================
fs.mkdirSync(OUT_DIR, { recursive: true });
console.log(`Building 13 Upper-Body Commercial Strength Machines (34 GLBs) into:\n  ${OUT_DIR}`);

const SUMMARY = {
  chestPress: buildChestPress(),
  inclineChestPress: buildInclineChestPress(),
  shoulderPress: buildShoulderPress(),
  pecFly: buildPecFly(),
  lateralRaise: buildLateralRaise(),
  isoRow: buildIsoRow(),
  tbarRow: buildTBarRow(),
  leveragePulldown: buildPulldown(),
  pullover: buildPullover(),
  armCurl: buildBicepsPure(),
  armExtension: buildArmExtensionSel900(),
  seatedDip: buildSeatedDip(),
  assistedDipChin: buildAssistedDipChin(),
};

let totalFiles = 0;
let totalKb = 0;
const overBudget = [];
for (const [k, v] of Object.entries(SUMMARY)) {
  for (const [fn, kb] of Object.entries(v.files)) {
    totalFiles++;
    totalKb += kb;
    if (kb > 400) overBudget.push(`${fn} (${kb} KB > 400 KB)`);
  }
}

console.log(`\n=== BUILT ${totalFiles} sm_*.glb FILES (TOTAL ${totalKb.toFixed(1)} KB) ===`);
if (overBudget.length) {
  console.warn('WARNING: Over-400KB files:', overBudget.join(', '));
} else {
  console.log('ALL 34 GLBs STRICTLY WITHIN BUDGET (ALL <= 400 KB)!');
}

const metaOutPath = path.join(
  '/home/antigravity/.gemini/jetski/brain/50c0fe5eb12a270f5c0168310cb01b29/scratch',
  'sm_build_metadata.json'
);
fs.mkdirSync(path.dirname(metaOutPath), { recursive: true });
fs.writeFileSync(metaOutPath, JSON.stringify(SUMMARY, null, 2));
console.log('\n=== CALIBRATED METADATA FOR src/equipment/categories/strengthMachines.js ===');
console.log(JSON.stringify(SUMMARY, null, 2));
