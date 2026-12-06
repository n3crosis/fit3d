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
import {
  loadGlbDoc,
  cloneDoc,
  explodeDocComponents,
  filterDocTriangles,
  transformDoc,
  finalizeGlbDoc,
  recomputeDocNormals,
  ensureGeometryIntegrity,
  saveGlbDoc,
  computeBounds,
  computeDocBounds,
} from './glb_toolkit.mjs';

const RAW_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';
const OUT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/models/equipment');

const fmtArr = (a) => '[' + a.map((n) => n.toFixed(4)).join(', ') + ']';

function printSummary(label, res, extra = '') {
  const integ = res.integrity
    ? ` | invFix=${res.integrity.invertedShellsFixed || 0} flipFix=${res.integrity.flippedPartsFixed || 0} ds=${res.integrity.doubleSidedMarked || 0}`
    : '';
  console.log(
    `[OK] ${label.padEnd(26)} | ${String(res.kb).padStart(4)} KB | ${String(res.tris).padStart(6)} tris | parts=${res.parts} imgs=${res.images}${integ}` +
      `\n     min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)} size=${fmtArr(res.bounds.size)}` +
      (extra ? `\n     ${extra}` : '')
  );
}

/**
 * Grounds a finalized doc cleanly to `groundY = 0` without re-baking rotations/normals.
 */
function ensureGroundedY(doc, targetY = 0) {
  const b = computeDocBounds(doc);
  const dy = targetY - b.min[1];
  if (Math.abs(dy) > 1e-6) {
    for (const part of doc.parts) {
      const pos = part.positions;
      for (let i = 1; i < pos.length; i += 3) pos[i] += dy;
      part.bounds = computeBounds(pos);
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

  // Component-aware simplification via fixed glb_toolkit.mjs (zero simplifySloppy on structural panels/bases,
  // recomputeCreaseNormals -> 0.0% flipped normals, KHR_mesh_quantization <= 360 KB!)
  towerDoc = finalizeGlbDoc(towerDoc, {
    targetTris: 12000,
    error: 0.014,
    maxError: 0.015,
    creaseDeg: 42,
    dropTinyDim: 0.022,
    maxDim: 288,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 360,
  });
  ensureGroundedY(towerDoc, 0);
  recomputeDocNormals(towerDoc, 42);
  ensureGeometryIntegrity(towerDoc, { creaseDeg: 42 });
  const towerRes = saveGlbDoc(towerDoc, path.join(OUT_DIR, 'cable_tower.glb'));

  // Build moving sliding pulley carriage centered STRICTLY at its pulley wheel cable outlet (0, 0, 0)
  let carriageDoc = cloneDoc(raw, carriageParts);
  transformDoc(carriageDoc, {
    preTranslate: [0, -PULLEY_RAW_Y, -PULLEY_RAW_Z],
    scale: TOWER_SCALE,
  });
  carriageDoc = finalizeGlbDoc(carriageDoc, {
    targetTris: 2200,
    error: 0.012,
    maxError: 0.015,
    creaseDeg: 42,
    dropTinyDim: 0.012,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 160,
  });
  recomputeDocNormals(carriageDoc, 42);
  ensureGeometryIntegrity(carriageDoc, { creaseDeg: 42 });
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

  doc = finalizeGlbDoc(doc, {
    targetTris: 12000,
    error: 0.014,
    maxError: 0.015,
    creaseDeg: 42,
    dropTinyDim: 0.022,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
    maxKb: 360,
  });
  ensureGroundedY(doc, 0);
  recomputeDocNormals(doc, 42);
  ensureGeometryIntegrity(doc, { creaseDeg: 42 });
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

  doc = finalizeGlbDoc(doc, {
    targetTris: 12000,
    error: 0.014,
    maxError: 0.015,
    creaseDeg: 42,
    dropTinyDim: 0.020,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
    maxKb: 360,
  });
  ensureGroundedY(doc, 0);
  recomputeDocNormals(doc, 42);
  ensureGeometryIntegrity(doc, { creaseDeg: 42 });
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
 *            `node_8_c0` + shaft stubs + end caps + twin foam rollers `node_6_c0/c1`) slid down `-0.082 m` inside
 *            the fixed outer sleeve (`node_0_c12`) so rollers sit cleanly atop 1.75 m athlete distal thighs
 *            (`<= 15 mm` gap, `0 mm` quad/patella penetration).
 *          - Seat cushion + base shell (`node_6_c2`, `node_4_c0`, mounting bolts) elevated `+0.009 m` on its frame
 *            saddle (`seatTopY = 0.452 m`, flush under seated glutes with zero thigh penetration).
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
    'node_0_c5',  // telescoping inner vertical post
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
    'node_4_c0', // molded seat base pan (raw Y=0.343..0.417)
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

  const ROLLER_SHIFT_Y = -0.082; // +13mm clearance vs old -0.095 -> rollerBotY = 0.564m cleanly atop distal quads (0mm quad/patella pen!)
  const SEAT_SHIFT_Y = 0.009;    // +9 mm seat riser -> seat top Y = 0.452 m (flush under glutes)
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

  machineDoc = finalizeGlbDoc(machineDoc, {
    targetTris: 12000,
    error: 0.014,
    maxError: 0.015,
    creaseDeg: 42,
    dropTinyDim: 0.020,
    maxDim: 288,
    jpegQuality: 76,
    alreadyExploded: true,
    maxKb: 360,
  });
  ensureGroundedY(machineDoc, 0);
  recomputeDocNormals(machineDoc, 42);
  ensureGeometryIntegrity(machineDoc, { creaseDeg: 42 });
  const machineRes = saveGlbDoc(machineDoc, path.join(OUT_DIR, 'lat_pulldown_machine.glb'));

  // Moving Selection 700 angled lat bar at strict 1:1 scale, centered at bar hub (0, 1.953, 0.1978)
  let barDoc = cloneDoc(raw, barParts);
  transformDoc(barDoc, {
    preTranslate: [0, -1.953, -0.1978],
    rotateY: Math.PI,
    scale: 1.0,
  });
  barDoc = finalizeGlbDoc(barDoc, {
    targetTris: 1800,
    error: 0.012,
    maxError: 0.015,
    creaseDeg: 42,
    dropTinyDim: 0,
    maxDim: 256,
    jpegQuality: 78,
    alreadyExploded: true,
    maxKb: 120,
  });
  recomputeDocNormals(barDoc, 42);
  ensureGeometryIntegrity(barDoc, { creaseDeg: 42 });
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
