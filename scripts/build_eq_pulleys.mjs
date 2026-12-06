#!/usr/bin/env node
/**
 * Build & Optimize Technogym Pulleys & Cable Systems Equipment GLBs (with Moving Parts!)
 *
 * Processes official Technogym CAD `.glb` assets from Google Drive into web-ready,
 * world-aligned, component-aware simplified & texture-compressed `.glb` files in
 * `public/models/equipment/`:
 *   1. `cable_tower.glb`          (from `adjustable_pulley.glb`, strict 1:1 scale, static carriage & stirrup stripped)
 *   2. `cable_carriage.glb`       (extracted moving pulley carriage centered at pulley wheel (0,0,0), strict 1:1 scale)
 *   3. `dual_pulley.glb`          (from `dual_adjustable_pulley.glb`, facing +Z, strict 1:1 scale, static carriages stripped)
 *   4. `pulley_row_machine.glb`   (from `pulley_selection_900.glb`, facing +Z, strict 1:1 scale, resting handle stripped)
 *   5. `lat_pulldown_machine.glb` (from `lat_machine_selection_700.glb`, facing +Z, strict 1:1 scale, telescoping thigh-roller & seat tuned, static bar stripped)
 *   6. `lat_pulldown_bar.glb`     (extracted moving Selection 700 angled lat bar centered at hub (0,0,0), strict 1:1 scale)
 */

import path from 'path';
import { MeshoptSimplifier } from 'meshoptimizer';
import {
  loadGlbDoc,
  cloneDoc,
  explodeDocComponents,
  filterDocTriangles,
  mergePartsByMaterial,
  transformDoc,
  simplifyDocGeometry,
  compressDocImages,
  saveGlbDoc,
  computeBounds,
} from './glb_toolkit.mjs';

await MeshoptSimplifier.ready;

const RAW_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';
const OUT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/models/equipment');

const fmtArr = (a) => '[' + a.map((n) => n.toFixed(4)).join(', ') + ']';

function printSummary(label, res, extra = '') {
  console.log(
    `[OK] ${label.padEnd(26)} | ${String(res.kb).padStart(4)} KB | ${String(res.tris).padStart(6)} tris | parts=${res.parts} imgs=${res.images}` +
      `\n     min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)} size=${fmtArr(res.bounds.size)}` +
      (extra ? `\n     ${extra}` : '')
  );
}

function materialUsesTextures(mat) {
  if (!mat) return false;
  return Boolean(
    mat.pbrMetallicRoughness?.baseColorTexture ||
      mat.pbrMetallicRoughness?.metallicRoughnessTexture ||
      mat.normalTexture ||
      mat.occlusionTexture ||
      mat.emissiveTexture
  );
}

/**
 * Simplifies a single tiny dense component (e.g. 48k-tri 3cm bolt/washer) cleanly below 80 tris
 * using MeshoptSimplifier so microscopic CAD fasteners don't steal triangle budget from structural beams!
 */
function simplifyTinyPart(part, targetTris, hasTex) {
  if (!hasTex) part.uvs = null;
  const origV = part.positions.length / 3;
  const weldMap = new Map();
  const remap = new Uint32Array(origV);
  const kept = [];
  for (let i = 0; i < origV; i++) {
    const key = `${Math.round(part.positions[i * 3] * 2500)},${Math.round(part.positions[i * 3 + 1] * 2500)},${Math.round(part.positions[i * 3 + 2] * 2500)}`;
    let nv = weldMap.get(key);
    if (nv === undefined) {
      nv = kept.length;
      weldMap.set(key, nv);
      kept.push(i);
    }
    remap[i] = nv;
  }
  const wvCount = kept.length;
  const wPos = new Float32Array(wvCount * 3);
  const wNorm = part.normals ? new Float32Array(wvCount * 3) : null;
  const wUv = part.uvs ? new Float32Array(wvCount * 2) : null;
  for (let n = 0; n < wvCount; n++) {
    const o = kept[n];
    wPos[n * 3] = part.positions[o * 3];
    wPos[n * 3 + 1] = part.positions[o * 3 + 1];
    wPos[n * 3 + 2] = part.positions[o * 3 + 2];
    if (wNorm) {
      wNorm[n * 3] = part.normals[o * 3];
      wNorm[n * 3 + 1] = part.normals[o * 3 + 1];
      wNorm[n * 3 + 2] = part.normals[o * 3 + 2];
    }
    if (wUv) {
      wUv[n * 2] = part.uvs[o * 2];
      wUv[n * 2 + 1] = part.uvs[o * 2 + 1];
    }
  }
  const cleanIdx = [];
  for (let i = 0; i < part.indices.length; i += 3) {
    const a = remap[part.indices[i]];
    const b = remap[part.indices[i + 1]];
    const c = remap[part.indices[i + 2]];
    if (a !== b && b !== c && c !== a) cleanIdx.push(a, b, c);
  }
  if (!cleanIdx.length) return;
  const wIdx = new Uint32Array(cleanIdx);
  const b = part.bounds;
  const maxDim = Math.max(b.size[0], b.size[1], b.size[2], 1e-4);
  const normPos = new Float32Array(wvCount * 3);
  for (let i = 0; i < wvCount; i++) {
    normPos[i * 3] = (wPos[i * 3] - b.center[0]) / maxDim;
    normPos[i * 3 + 1] = (wPos[i * 3 + 1] - b.center[1]) / maxDim;
    normPos[i * 3 + 2] = (wPos[i * 3 + 2] - b.center[2]) / maxDim;
  }
  const tgtIdx = Math.max(36, Math.min(wIdx.length, Math.round(targetTris) * 3));
  let [simplified] = MeshoptSimplifier.simplify(wIdx, normPos, 3, tgtIdx, 0.08, []);
  if (simplified.length > tgtIdx * 1.8) {
    [simplified] = MeshoptSimplifier.simplify(wIdx, normPos, 3, tgtIdx, 0.25, []);
  }
  if (!hasTex && simplified.length > tgtIdx * 2.0) {
    const [sloppy] = MeshoptSimplifier.simplifySloppy(wIdx, normPos, 3, null, tgtIdx, 0.15);
    if (sloppy.length >= 24) simplified = sloppy;
  }
  if (!simplified.length) return;
  const oldToNew = new Int32Array(wvCount).fill(-1);
  const newToOld = [];
  const outIdx = new Uint32Array(simplified.length);
  for (let i = 0; i < simplified.length; i++) {
    const ov = simplified[i];
    let nv = oldToNew[ov];
    if (nv === -1) {
      nv = newToOld.length;
      oldToNew[ov] = nv;
      newToOld.push(ov);
    }
    outIdx[i] = nv;
  }
  const nvCount = newToOld.length;
  const cPos = new Float32Array(nvCount * 3);
  const cNorm = wNorm ? new Float32Array(nvCount * 3) : null;
  const cUv = wUv ? new Float32Array(nvCount * 2) : null;
  for (let n = 0; n < nvCount; n++) {
    const o = newToOld[n];
    cPos[n * 3] = wPos[o * 3];
    cPos[n * 3 + 1] = wPos[o * 3 + 1];
    cPos[n * 3 + 2] = wPos[o * 3 + 2];
    if (cNorm) {
      cNorm[n * 3] = wNorm[o * 3];
      cNorm[n * 3 + 1] = wNorm[o * 3 + 1];
      cNorm[n * 3 + 2] = wNorm[o * 3 + 2];
    }
    if (cUv) {
      cUv[n * 2] = wUv[o * 2];
      cUv[n * 2 + 1] = wUv[o * 2 + 1];
    }
  }
  part.positions = cPos;
  part.normals = cNorm;
  part.uvs = cUv;
  part.indices = outIdx;
  part.bounds = computeBounds(cPos);
}

function simplifyWithLockedEnds(part, origPos, origNorm, origUv, origIdx, origBounds, targetTris, hasTex) {
  const origV = origPos.length / 3;
  const weldMap = new Map();
  const remap = new Uint32Array(origV);
  const kept = [];
  for (let i = 0; i < origV; i++) {
    const key = `${Math.round(origPos[i * 3] * 5000)},${Math.round(origPos[i * 3 + 1] * 5000)},${Math.round(origPos[i * 3 + 2] * 5000)}`;
    let nv = weldMap.get(key);
    if (nv === undefined) {
      nv = kept.length;
      weldMap.set(key, nv);
      kept.push(i);
    }
    remap[i] = nv;
  }
  const wv = kept.length;
  const wPos = new Float32Array(wv * 3);
  const wNorm = origNorm ? new Float32Array(wv * 3) : null;
  const wUv = hasTex && origUv ? new Float32Array(wv * 2) : null;
  const maxD = Math.max(origBounds.size[0], origBounds.size[1], origBounds.size[2], 1e-4);
  const normPos = new Float32Array(wv * 3);
  const vLock = new Uint8Array(wv);
  for (let n = 0; n < wv; n++) {
    const o = kept[n];
    for (let k = 0; k < 3; k++) {
      const val = origPos[o * 3 + k];
      wPos[n * 3 + k] = val;
      normPos[n * 3 + k] = (val - origBounds.center[k]) / maxD;
      if (origBounds.size[k] > 0.15 && (val - origBounds.min[k] < 0.004 || origBounds.max[k] - val < 0.004)) {
        vLock[n] = 1;
      }
    }
    if (wNorm) {
      wNorm[n * 3] = origNorm[o * 3];
      wNorm[n * 3 + 1] = origNorm[o * 3 + 1];
      wNorm[n * 3 + 2] = origNorm[o * 3 + 2];
    }
    if (wUv) {
      wUv[n * 2] = origUv[o * 2];
      wUv[n * 2 + 1] = origUv[o * 2 + 1];
    }
  }
  const cleanIdx = [];
  for (let i = 0; i < origIdx.length; i += 3) {
    const a = remap[origIdx[i]], b = remap[origIdx[i + 1]], c = remap[origIdx[i + 2]];
    if (a !== b && b !== c && c !== a) cleanIdx.push(a, b, c);
  }
  if (!cleanIdx.length) return;
  const wIdx = new Uint32Array(cleanIdx);
  const tgtIdx = Math.max(96, Math.min(wIdx.length, Math.round(targetTris) * 3));
  const [simp] = MeshoptSimplifier.simplifyWithAttributes(
    wIdx,
    normPos,
    3,
    new Float32Array(0),
    0,
    [],
    vLock,
    tgtIdx,
    0.06,
    []
  );
  if (!simp.length) return;
  const oldToNew = new Int32Array(wv).fill(-1);
  const newToOld = [];
  const outIdx = new Uint32Array(simp.length);
  for (let i = 0; i < simp.length; i++) {
    const ov = simp[i];
    let nv = oldToNew[ov];
    if (nv === -1) {
      nv = newToOld.length;
      oldToNew[ov] = nv;
      newToOld.push(ov);
    }
    outIdx[i] = nv;
  }
  const nvCount = newToOld.length;
  const cPos = new Float32Array(nvCount * 3);
  const cNorm = wNorm ? new Float32Array(nvCount * 3) : null;
  const cUv = wUv ? new Float32Array(nvCount * 2) : null;
  for (let n = 0; n < nvCount; n++) {
    const o = newToOld[n];
    cPos[n * 3] = wPos[o * 3];
    cPos[n * 3 + 1] = wPos[o * 3 + 1];
    cPos[n * 3 + 2] = wPos[o * 3 + 2];
    if (cNorm) {
      cNorm[n * 3] = wNorm[o * 3];
      cNorm[n * 3 + 1] = wNorm[o * 3 + 1];
      cNorm[n * 3 + 2] = wNorm[o * 3 + 2];
    }
    if (cUv) {
      cUv[n * 2] = wUv[o * 2];
      cUv[n * 2 + 1] = wUv[o * 2 + 1];
    }
  }
  part.positions = cPos;
  part.normals = cNorm;
  part.uvs = cUv;
  part.indices = outIdx;
  part.bounds = computeBounds(cPos);
}

/**
 * Component-aware CAD simplification:
 * Simplifies EACH connected component BEFORE `mergePartsByMaterial`, allocating triangles by
 * physical visual size (diagonal) so structural tubes, stanchions, and booms NEVER collapse
 * while ultra-dense small CAD fasteners/weight-bricks simplify cleanly to hit tight KB budgets!
 */
function simplifyComponentsSmart(doc, { targetTris = 8000, error = 0.03, creaseDeg = 42 } = {}) {
  // First strip unused UVs on untextured materials across all parts
  for (const part of doc.parts) {
    if (!materialUsesTextures(doc.materials[part.materialIndex])) {
      part.uvs = null;
    }
  }

  // Compute physical importance weight per component (diagonal^1.25 * origTris^0.35 capped)
  const items = doc.parts.map((part) => {
    const origTris = part.indices.length / 3;
    const s = part.bounds.size;
    const diag = Math.hypot(s[0], s[1], s[2]);
    const sizeWeight = Math.pow(Math.max(diag, 0.02), 1.25);
    const polyWeight = Math.pow(Math.min(origTris, 4000), 0.35);
    return { part, origTris, diag, weight: sizeWeight * polyWeight };
  });

  // Iteratively allocate budgets so low-poly components don't waste surplus budget
  const fixed = new Array(items.length).fill(false);
  const budgets = new Array(items.length).fill(0);
  let remainingTris = targetTris;

  for (let pass = 0; pass < 4; pass++) {
    let sumW = 0;
    for (let i = 0; i < items.length; i++) {
      if (!fixed[i]) sumW += items[i].weight;
    }
    if (sumW <= 0) break;
    let changed = false;
    for (let i = 0; i < items.length; i++) {
      if (fixed[i]) continue;
      const rawAlloc = (items[i].weight / sumW) * remainingTris;
      const minFloor = items[i].diag > 0.35 ? 48 : items[i].diag > 0.12 ? 28 : 16;
      const desired = Math.max(minFloor, Math.round(rawAlloc));
      if (items[i].origTris <= desired) {
        budgets[i] = items[i].origTris;
        remainingTris -= budgets[i];
        fixed[i] = true;
        changed = true;
      } else {
        budgets[i] = desired;
      }
    }
    if (!changed) break;
  }

  for (let i = 0; i < items.length; i++) {
    const { part, origTris } = items[i];
    const budget = budgets[i];
    if (origTris <= budget) continue;
    const hasTex = materialUsesTextures(doc.materials[part.materialIndex]);

    // Snapshot original geometry in case an open-ended curved tube shrinks under standard simplification
    const origPos = new Float32Array(part.positions);
    const origNorm = part.normals ? new Float32Array(part.normals) : null;
    const origUv = part.uvs ? new Float32Array(part.uvs) : null;
    const origIdx = new Uint32Array(part.indices);
    const origBounds = {
      min: [...part.bounds.min],
      max: [...part.bounds.max],
      size: [...part.bounds.size],
      center: [...part.bounds.center],
    };

    if (budget < 85) {
      simplifyTinyPart(part, budget, hasTex);
    } else {
      const miniDoc = {
        parts: [part],
        materials: doc.materials,
        textures: doc.textures,
        samplers: doc.samplers,
        images: doc.images,
      };
      simplifyDocGeometry(miniDoc, {
        targetTris: budget,
        error,
        creaseDeg,
        stripUnusedUvs: true,
      });
    }

    // Check if any structural tube (>25cm) collapsed by >8%; if so, re-simplify with locked ends!
    let shrank = false;
    for (let k = 0; k < 3; k++) {
      if (origBounds.size[k] > 0.25 && part.bounds.size[k] < origBounds.size[k] * 0.92) {
        shrank = true;
        break;
      }
    }
    if (shrank) {
      simplifyWithLockedEnds(part, origPos, origNorm, origUv, origIdx, origBounds, Math.max(budget, 220), hasTex);
    }
  }
  return doc;
}

/**
 * 1 & 2. Single Adjustable Pulley Tower (`cable_tower.glb`) + Sliding Pulley Carriage (`cable_carriage.glb`)
 *        Source: `adjustable_pulley.glb` (Technogym sleek single adjustable pulley, strict 1:1 scale = 1.0, faces +Z)
 */
function buildCableTowerAndCarriage() {
  const raw = loadGlbDoc(path.join(RAW_DIR, 'adjustable_pulley.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const TOWER_SCALE = 1.0; // Strict 1:1 real-world CAD meters (2.402 m tall)
  const RAIL_RAW_Z = 0.140; // front chrome rail (node_2_c0) centerline Z
  const PULLEY_RAW_Y = 2.059; // midpoint between twin swivel pulley wheels (node_7_c6 & c7)
  const PULLEY_RAW_Z = 0.366; // front exit edge of twin pulley wheels

  const isHangingHandle = (b) => b.max[1] < 1.915 && b.min[2] > 0.25;
  const isCarriagePart = (b) =>
    b.min[1] >= 1.90 &&
    b.max[1] <= 2.192 &&
    b.min[2] > 0.055 &&
    !(b.min[1] > 2.11 && b.max[2] < 0.20); // keep top rail rubber stopper (node_3_c30) on tower!

  const towerParts = [];
  const carriageParts = [];
  let strippedHandleCount = 0;

  for (const part of exp.parts) {
    const b = part.bounds;
    if (isHangingHandle(b)) {
      strippedHandleCount++;
      continue;
    }
    if (isCarriagePart(b)) {
      carriageParts.push(part);
      continue;
    }
    towerParts.push(part);
  }
  console.log(
    `adjustable_pulley split: tower=${towerParts.length} comps, carriage=${carriageParts.length} comps, strippedHandle=${strippedHandleCount} comps`
  );

  // Trim the static cable loop protruding forward into the removed static carriage (Z > 0.175, Y < 2.24)
  let towerDoc = cloneDoc(raw, towerParts);
  towerDoc = filterDocTriangles(towerDoc, (cx, cy, cz, part) => {
    if (part.materialIndex === 7 && cz > 0.175 && cy < 2.24) return false;
    return true;
  });

  // Align tower: front chrome rail at (0, Y, 0), weight stack behind at -Z, floor strictly at Y = 0
  transformDoc(towerDoc, {
    preTranslate: [0, 0, -RAIL_RAW_Z],
    scale: TOWER_SCALE,
    groundY: 0,
  });
  simplifyComponentsSmart(towerDoc, { targetTris: 5400, error: 0.03, creaseDeg: 42 });
  transformDoc(towerDoc, { groundY: 0 });
  towerDoc = mergePartsByMaterial(towerDoc);
  compressDocImages(towerDoc, { maxDim: 320, jpegQuality: 76 });
  const towerRes = saveGlbDoc(towerDoc, path.join(OUT_DIR, 'cable_tower.glb'));

  // Build moving sliding pulley carriage centered STRICTLY at its pulley wheel cable outlet (0, 0, 0)
  let carriageDoc = cloneDoc(raw, carriageParts);
  transformDoc(carriageDoc, {
    preTranslate: [0, -PULLEY_RAW_Y, -PULLEY_RAW_Z],
    scale: TOWER_SCALE,
  });
  simplifyComponentsSmart(carriageDoc, { targetTris: 1200, error: 0.03, creaseDeg: 42 });
  carriageDoc = mergePartsByMaterial(carriageDoc);
  compressDocImages(carriageDoc, { maxDim: 256, jpegQuality: 78 });
  const carriageRes = saveGlbDoc(carriageDoc, path.join(OUT_DIR, 'cable_carriage.glb'));

  const carriageZOffset = (PULLEY_RAW_Z - RAIL_RAW_Z) * TOWER_SCALE; // +0.2260 m forward from chrome rail
  const topRedirectY = 2.333 * TOWER_SCALE; // 2.333 m
  const topRedirectZ = (0.19 - RAIL_RAW_Z) * TOWER_SCALE; // 0.050 m

  printSummary(
    'cable_tower.glb',
    towerRes,
    `rail=(0, 0.113..2.171, 0) | carriageZOffset=${carriageZOffset.toFixed(4)} | topRedirect=(0, ${topRedirectY.toFixed(3)}, ${topRedirectZ.toFixed(3)})`
  );
  printSummary('cable_carriage.glb', carriageRes, 'pulley outlet centered at (0,0,0), rail clamp at Z=-0.2260');
}

/**
 * 3. Dual Adjustable Pulley (`dual_pulley.glb`)
 *    Source: `dual_adjustable_pulley.glb` (raw open front faces -Z; flipped to +Z at strict 1:1 uniform scale = 1.0)
 */
function buildDualPulley() {
  const raw = loadGlbDoc(path.join(RAW_DIR, 'dual_adjustable_pulley.glb'));
  const exp = explodeDocComponents(raw, 1e-4);

  const RAIL_MID_X = (-0.7055 + 0.6230) * 0.5; // -0.04125
  const RAIL_HALF_SPAN = (0.6230 - -0.7055) * 0.5; // 0.66425 (true 1:1 Technogym DAP column span = 1.3285 m)
  const RAIL_RAW_Z = -0.426;

  const isStaticCarriageOrHandle = (b) => {
    if (b.min[1] > 1.50 && b.max[1] < 2.13 && b.min[2] < -0.35) return true;
    if (b.size[0] < 0.012 && b.size[2] < 0.012 && b.max[2] < -0.34) return true;
    return false;
  };

  const keptParts = [];
  let stripped = 0;
  for (const part of exp.parts) {
    if (isStaticCarriageOrHandle(part.bounds)) {
      stripped++;
      continue;
    }
    keptParts.push(part);
  }
  console.log(`dual_adjustable_pulley split: kept=${keptParts.length} comps, stripped=${stripped} static carriage/handle/cable comps`);

  let doc = cloneDoc(raw, keptParts);
  transformDoc(doc, {
    preTranslate: [-RAIL_MID_X, 0, -RAIL_RAW_Z],
    rotateY: Math.PI,
    scale: 1.0,
    groundY: 0,
  });

  simplifyComponentsSmart(doc, { targetTris: 8400, error: 0.025, creaseDeg: 42 });
  transformDoc(doc, { groundY: 0 });
  doc = mergePartsByMaterial(doc);
  compressDocImages(doc, { maxDim: 288, jpegQuality: 74 });
  const res = saveGlbDoc(doc, path.join(OUT_DIR, 'dual_pulley.glb'));

  const railX = RAIL_HALF_SPAN; // ±0.66425 m (strict 1:1 uniform scale)
  printSummary(
    'dual_pulley.glb',
    res,
    `rails at X=±${railX.toFixed(4)}, Z=0.000, Y=0.116..2.156 | open front faces +Z (1:1 scale)`
  );
}

/**
 * 4. Seated Cable Row Machine (`pulley_row_machine.glb`)
 *    Source: `pulley_selection_900.glb` (Technogym Selection 900 Pulley Row, strict 1:1 uniform scale = 1.0)
 */
function buildPulleyRowMachine() {
  const raw = loadGlbDoc(path.join(RAW_DIR, 'pulley_selection_900.glb'));
  const exp = explodeDocComponents(raw, 1e-4);

  const isRestingHandleOrChain = (b) =>
    b.min[0] > -0.41 &&
    b.max[0] < -0.07 &&
    b.min[2] > 0.20 &&
    b.max[2] < 0.45 &&
    b.min[1] > 0.33 &&
    b.max[1] < 0.60;

  const keptParts = [];
  let stripped = 0;
  for (const part of exp.parts) {
    if (isRestingHandleOrChain(part.bounds)) {
      stripped++;
      continue;
    }
    keptParts.push(part);
  }
  console.log(`pulley_selection_900 split: kept=${keptParts.length} comps, stripped=${stripped} resting handle/chain/stopper comps`);

  let doc = cloneDoc(raw, keptParts);
  doc = filterDocTriangles(doc, (cx, cy, cz, part) => {
    if (part.name === 'node_3_c19' && cx > -0.68 && cz > 0.25 && cy < 0.52) return false;
    return true;
  });

  // Strict 1:1 uniform scale = 1.0; rigid Z translation (+0.415m) aligns built-in angled footplates under athlete soles
  const TRANS_Z = 0.415;

  transformDoc(doc, {
    preTranslate: [0, 0, -0.325],
    rotateY: Math.PI / 2,
    scale: 1.0,
    groundY: 0,
    translate: [0, 0, TRANS_Z],
  });

  let seatTopAtPelvis = -Infinity;
  for (const part of doc.parts) {
    if (part.materialIndex !== 1) continue;
    for (let i = 0; i < part.positions.length; i += 3) {
      const z = part.positions[i + 2];
      if (Math.abs(z - 0.215) < 0.04) {
        if (part.positions[i + 1] > seatTopAtPelvis) seatTopAtPelvis = part.positions[i + 1];
      }
    }
  }

  simplifyComponentsSmart(doc, { targetTris: 7800, error: 0.025, creaseDeg: 42 });
  transformDoc(doc, { groundY: 0 });
  doc = mergePartsByMaterial(doc);
  compressDocImages(doc, { maxDim: 288, jpegQuality: 72 });
  const res = saveGlbDoc(doc, path.join(OUT_DIR, 'pulley_row_machine.glb'));

  const pulleyWheelY = 0.495; // true 1:1 pulley wheel exit height
  const pulleyWheelZ = 0.700 + TRANS_Z; // 1.115 m
  printSummary(
    'pulley_row_machine.glb',
    res,
    `seatTop@pelvis=${seatTopAtPelvis.toFixed(3)}m | pulleyAnchor=(0, ${pulleyWheelY.toFixed(3)}, ${pulleyWheelZ.toFixed(3)}) (1:1 scale)`
  );
}

/**
 * 5 & 6. Lat Pulldown Machine (`lat_pulldown_machine.glb`) + Moving Lat Pulldown Bar (`lat_pulldown_bar.glb`)
 *        Source: `lat_machine_selection_700.glb` (Technogym Selection 700 Lat Machine — basic open tubular arch,
 *        slim tower, zero Artis monolith/screen, strict 1:1 uniform scale = 1.0!)
 *
 *        Real adjustable CAD mechanical settings tuned at 1:1 scale:
 *          - Telescoping thigh hold-down roller assembly (`node_0_c5` inner square post + numbered notch strip
 *            `node_8_c0` + shaft stubs + end caps + twin foam rollers `node_6_c0/c1`) slid down `-0.105 m` inside
 *            the fixed outer sleeve (`node_0_c12`) so rollers sit snugly above 1.75 m athlete distal thighs
 *            (`<= 20 mm` gap, `0 mm` penetration).
 *          - Seat cushion + base shell (`node_6_c2`, `node_4_c0`, mounting bolts) elevated `+0.012 m` on its frame
 *            saddle (`seatTopY = 0.455 m`, flush under seated glutes with zero thigh penetration).
 */
function buildLatPulldownAndBar() {
  const raw = loadGlbDoc(path.join(RAW_DIR, 'lat_machine_selection_700.glb'));
  const exp = explodeDocComponents(raw, 1e-4);

  // Extracted moving angled Selection 700 lat bar + center hub + chrome swivel carabiner
  const BAR_PART_NAMES = new Set([
    'node_4_c18', // left angled bar tube
    'node_4_c19', // right angled bar tube
    'node_4_c20', // center collar hub
    'node_2_c14', // bar swivel eyelet
    'node_2_c8',  // chrome carabiner hook
    'node_2_c9',  // top cable eye below rubber stopper
  ]);

  // Real telescoping thigh-roller pin assembly sliding inside fixed sleeve `node_0_c12` (Y=0.017..0.483)
  const ROLLER_SLIDER_PARTS = new Set([
    'node_0_c5',  // telescoping inner vertical post (raw Y=0.282..0.733 -> 0.177..0.628)
    'node_0_c15', // left roller steel stub
    'node_0_c16', // right roller steel stub
    'node_4_c9',  // left inner end cap
    'node_4_c10', // right inner end cap
    'node_4_c21', // inner post top cap
    'node_4_c22', // left outer end cap
    'node_4_c23', // right outer end cap
    'node_6_c0',  // left foam thigh roller
    'node_6_c1',  // right foam thigh roller
    'node_8_c0',  // chrome numbered height-scale strip
  ]);

  // Seat cushion + molded seat pan + fasteners (sits over curved support beam `node_0_c17` Y_top=0.387)
  const SEAT_PARTS = new Set([
    'node_6_c2', // foam seat pad (raw Y=0.399..0.443)
    'node_4_c0', // molded seat base pan (raw Y=0.343..0.417, wraps 32mm over frame tube after +0.012 shift)
    'node_2_c2', 'node_2_c3', 'node_2_c4', 'node_2_c5', // seat mounting bolts
  ]);

  const machineParts = [];
  const barParts = [];

  for (const part of exp.parts) {
    if (BAR_PART_NAMES.has(part.name)) {
      barParts.push(part);
    } else {
      machineParts.push(part);
    }
  }
  console.log(`lat_machine_selection_700 split: machine=${machineParts.length} comps, bar=${barParts.length} comps`);

  const ROLLER_SHIFT_Y = -0.095; // 4 notches down chrome strip -> roller bottom Y = 0.545 m (<= 15 mm gap, 0.0 mm pen!)
  const SEAT_SHIFT_Y = 0.009;    // +9 mm seat riser -> seat top Y = 0.452 m (flush under glutes, 0.0 mm thigh pen!)
  const LAT_TRANS_Z = 0.250;     // aligns top cable stopper at Z = +0.0522 m (dead-vertical over bar Z=0.050..0.060)

  // Apply real mechanical telescoping adjustments BEFORE rigid frame alignment
  let machineDoc = cloneDoc(raw, machineParts);
  for (const part of machineDoc.parts) {
    let dy = 0;
    if (ROLLER_SLIDER_PARTS.has(part.name)) dy = ROLLER_SHIFT_Y;
    else if (SEAT_PARTS.has(part.name)) dy = SEAT_SHIFT_Y;
    if (dy !== 0) {
      for (let i = 1; i < part.positions.length; i += 3) {
        part.positions[i] += dy;
      }
      part.bounds = computeBounds(part.positions);
    }
  }

  // Strict 1:1 uniform scale = 1.0, rotated 180 deg so weight stack sits in front (+Z) and athlete faces +Z
  transformDoc(machineDoc, {
    rotateY: Math.PI,
    scale: 1.0,
    groundY: 0,
    translate: [0, 0, LAT_TRANS_Z],
  });

  let seatTopY = -Infinity;
  let rollerBotY = Infinity;
  let stopperBottomY = Infinity;
  let stopperCenterZ = 0;
  for (const p of machineDoc.parts) {
    if (p.name === 'node_6_c2') seatTopY = p.bounds.max[1];
    if (p.name === 'node_6_c0' || p.name === 'node_6_c1') {
      rollerBotY = Math.min(rollerBotY, p.bounds.min[1]);
    }
    if (p.name === 'node_1_c11') {
      stopperBottomY = p.bounds.min[1];
      stopperCenterZ = p.bounds.center[2];
    }
  }

  simplifyComponentsSmart(machineDoc, { targetTris: 7800, error: 0.025, creaseDeg: 42 });
  transformDoc(machineDoc, { groundY: 0 });
  machineDoc = mergePartsByMaterial(machineDoc);
  compressDocImages(machineDoc, { maxDim: 320, jpegQuality: 76 });
  const machineRes = saveGlbDoc(machineDoc, path.join(OUT_DIR, 'lat_pulldown_machine.glb'));

  // Moving Selection 700 angled lat bar at strict 1:1 scale, centered at bar hub (0, 1.953, 0.1978)
  let barDoc = cloneDoc(raw, barParts);
  transformDoc(barDoc, {
    preTranslate: [0, -1.953, -0.1978],
    rotateY: Math.PI,
    scale: 1.0,
  });
  simplifyComponentsSmart(barDoc, { targetTris: 1400, error: 0.02, creaseDeg: 42 });
  barDoc = mergePartsByMaterial(barDoc);
  compressDocImages(barDoc, { maxDim: 256, jpegQuality: 78 });
  const barRes = saveGlbDoc(barDoc, path.join(OUT_DIR, 'lat_pulldown_bar.glb'));

  printSummary(
    'lat_pulldown_machine.glb',
    machineRes,
    `seatTopY=${seatTopY.toFixed(4)}m | rollerBotY=${rollerBotY.toFixed(4)}m | overheadAnchor=(0, ${stopperBottomY.toFixed(4)}, ${stopperCenterZ.toFixed(4)}) (1:1 Sel700)`
  );
  printSummary(
    'lat_pulldown_bar.glb',
    barRes,
    `hub centered at (0,0,0), swivel top Y=+${barRes.bounds.max[1].toFixed(4)}m (1:1 Sel700)`
  );
}

console.log('Building Technogym Pulleys & Cable Systems GLBs (strict 1:1 scale + Selection 700 Lat Machine)...');
buildCableTowerAndCarriage();
buildDualPulley();
buildPulleyRowMachine();
buildLatPulldownAndBar();
console.log('Done!');
