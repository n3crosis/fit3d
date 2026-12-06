#!/usr/bin/env node
/**
 * Builds the 5 optimized Technogym Free Weights GLB assets from official Drive CAD GLBs:
 *   1. public/models/equipment/barbell_shaft.glb     (from wall_bar_storage.glb)
 *   2. public/models/equipment/barbell_plates.glb    (from inclined_bench.glb)
 *   3. public/models/equipment/dumbbell.glb          (from hex_dumbbell_rack_6p.glb)
 *   4. public/models/equipment/kettlebell.glb        (from kettlebell_set_rack.glb)
 *   5. public/models/equipment/deadlift_platform.glb (from platform_60mm.glb)
 *
 * Exact Geometric Contracts (verified against GymEquipment.js, CollisionEngine.js & HalfPhysicsSolver.js):
 *   - barbell_shaft.glb:
 *       Centered at (0, 0, 0), length along local X ([-1.100, +1.100] m, 2.20 m total).
 *       Grip shaft radius 0.0145 m (29 mm dia), clear grip span X = [-0.665, +0.665] m between collars,
 *       50 mm Olympic loading sleeves X = [±0.705, ±1.100] m.
 *   - barbell_plates.glb:
 *       Centered at (0, 0, 0) along local X, 2 pairs of 44 cm (r = 0.2200 m) Technogym 20 kg grip plates
 *       + outer locking collars seated cleanly on sleeves outside ±0.705 m (X = [±0.707, ±0.810] m).
 *       Outer radius strictly 0.2200 m so bar at Y = 0.225 m leaves +5 mm floor clearance.
 *   - dumbbell.glb:
 *       Exact handle grip midpoint at (0, 0, 0), handle axis along local Z axis!
 *       Clear handle grip span ~0.122 m, hex head centers at Z ≈ ±0.101 m, head outer radius ~0.061 m,
 *       total length ~0.281 m — exact match for CollisionEngine (Z = ±0.105, r = 0.064) & HalfPhysicsSolver.
 *   - kettlebell.glb:
 *       Exact top handle grip bar center at (0, 0, 0), handle bar along local X axis (X ≈ ±0.103 m),
 *       matte-black Technogym 20 kg body hanging downward in -Y (body center Y ≈ -0.173 m, r ≈ 0.090 m).
 *   - deadlift_platform.glb:
 *       Rotated 90° around Y so the 3.06 m platform width (left drop zone + solid center stance deck +
 *       right drop zone) spans local X under the 2.20 m Olympic barbell, and 2.08 m depth spans local Z.
 *       Centered in XZ, top lifting surface strictly flush at Y = 0.000 m (Y = -0.059..0.000 m).
 */

import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadGlbDoc,
  cloneDoc,
  computeBounds,
  computeDocBounds,
  splitPartComponents,
  explodeDocComponents,
  mergePartsByMaterial,
  transformDoc,
  simplifyDocGeometry,
  compressDocImages,
  saveGlbDoc,
} from './glb_toolkit.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_RAW_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';
const RAW_DIR = process.env.DRIVE_RAW_DIR || DEFAULT_RAW_DIR;
const OUT_DIR = path.join(ROOT_DIR, 'public/models/equipment');

const fmt = (n) => Number(n).toFixed(4);
const fmtVec = (a) => `[${a.map(fmt).join(', ')}]`;

function translatePart(part, dx, dy, dz) {
  const pos = part.positions;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] += dx;
    pos[i + 1] += dy;
    pos[i + 2] += dz;
  }
  part.bounds = computeBounds(pos);
}

function scalePartAround(part, sx, sy, sz, cx = 0, cy = 0, cz = 0) {
  const pos = part.positions;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = cx + (pos[i] - cx) * sx;
    pos[i + 1] = cy + (pos[i + 1] - cy) * sy;
    pos[i + 2] = cz + (pos[i + 2] - cz) * sz;
  }
  // If non-uniformly scaled, renormalize normals inversely
  if (part.normals && (sx !== sy || sy !== sz)) {
    const n = part.normals;
    const isx = 1 / sx, isy = 1 / sy, isz = 1 / sz;
    for (let i = 0; i < n.length; i += 3) {
      const nx = n[i] * isx;
      const ny = n[i + 1] * isy;
      const nz = n[i + 2] * isz;
      const len = Math.hypot(nx, ny, nz) || 1;
      n[i] = nx / len;
      n[i + 1] = ny / len;
      n[i + 2] = nz / len;
    }
  }
  part.bounds = computeBounds(pos);
}

function logResult(label, info, extra = '') {
  console.log(`\n[build_eq_free_weights] ${label}: ${path.basename(info.outPath)}`);
  console.log(`  Size:   ${info.kb} KB | Tris: ${info.tris} | Parts: ${info.parts} | Images: ${info.images}`);
  console.log(`  Min:    ${fmtVec(info.bounds.min)}`);
  console.log(`  Max:    ${fmtVec(info.bounds.max)}`);
  console.log(`  Size3D: ${fmtVec(info.bounds.size)}`);
  if (extra) console.log(`  Notes:  ${extra}`);
}

/**
 * 1. Olympic Barbell Shaft + Sleeves (`barbell_shaft.glb`)
 *    Extracted from the center Olympic barbell inside `wall_bar_storage.glb`.
 */
function buildBarbellShaft() {
  const src = loadGlbDoc(path.join(RAW_DIR, 'wall_bar_storage.glb'));
  // part[2] holds all 3 vertical chrome Olympic bars; pick the center bar (|center.x| < 0.04)
  const barComps = splitPartComponents(src.parts[2]).filter(
    (c) => Math.abs(c.bounds.center[0]) < 0.04
  );
  if (barComps.length !== 3) {
    throw new Error(`Expected 3 center bar components in wall_bar_storage.glb, found ${barComps.length}`);
  }

  // Sort bottom-to-top along Y: [lowerSleeve, centerShaft, upperSleeve]
  barComps.sort((a, b) => a.bounds.center[1] - b.bounds.center[1]);
  const [sleeveNeg, gripShaft, sleevePos] = barComps;

  // Build fresh clean doc with 2 distinct metallic PBR materials (knurled steel shaft + polished chrome sleeves)
  const doc = cloneDoc(src, [sleeveNeg, gripShaft, sleevePos]);
  doc.materials = [
    {
      name: 'OlympicChromeSleeves',
      pbrMetallicRoughness: {
        baseColorFactor: [0.80, 0.83, 0.87, 1.0],
        metallicFactor: 0.88,
        roughnessFactor: 0.22,
      },
    },
    {
      name: 'OlympicKnurledShaft',
      pbrMetallicRoughness: {
        baseColorFactor: [0.62, 0.65, 0.70, 1.0],
        metallicFactor: 0.78,
        roughnessFactor: 0.36,
      },
    },
  ];
  doc.textures = [];
  doc.samplers = [];
  doc.images = [];
  doc.parts[0].materialIndex = 0; // negative sleeve + collar
  doc.parts[1].materialIndex = 1; // grip shaft
  doc.parts[2].materialIndex = 0; // positive sleeve + collar
  for (const p of doc.parts) p.uvs = null;

  // Center axis on origin and rotate from +Y onto +X (rotateZ: -PI/2 maps +Y -> +X)
  const shaftCenter = doc.parts[1].bounds.center;
  transformDoc(doc, {
    preTranslate: [-shaftCenter[0], -shaftCenter[1], -shaftCenter[2]],
    rotateZ: -Math.PI / 2,
  });

  // Refine exact Olympic barbell dimensions:
  //   - Grip shaft: clear span X = [-0.665, +0.665] m (>= [-0.66, +0.66]), radius 0.0145 m (29 mm dia)
  //   - Inner collar flanges: X = [±0.665, ±0.705] m (r = 0.0375 m)
  //   - 50 mm sleeves: X = [±0.705, ±1.100] m (total bar length strictly 2.200 m)
  const [negPart, shaftPart, posPart] = doc.parts;

  const curHalfGrip = shaftPart.bounds.size[0] * 0.5; // ~0.655 m
  const curShaftRad = shaftPart.bounds.size[1] * 0.5; // ~0.0142 m
  const targetHalfGrip = 0.665;
  const targetShaftRad = 0.0145;
  scalePartAround(
    shaftPart,
    targetHalfGrip / curHalfGrip,
    targetShaftRad / curShaftRad,
    targetShaftRad / curShaftRad
  );

  // Shift collar flange outward by 0.010 m (0.655 -> 0.665) while keeping sleeve outer tip strictly at ±1.100 m
  const adjustSleeve = (part, sign) => {
    const pos = part.positions;
    const oldInner = 0.655;
    const oldCollarEnd = 0.695;
    const oldOuter = 1.100;
    const newInner = 0.665;
    const newCollarEnd = 0.705;
    const newOuter = 1.100;
    for (let i = 0; i < pos.length; i += 3) {
      const ax = Math.abs(pos[i]);
      let nx;
      if (ax <= oldCollarEnd + 1e-4) {
        nx = ax + (newInner - oldInner);
      } else {
        const t = (ax - oldCollarEnd) / (oldOuter - oldCollarEnd);
        nx = newCollarEnd + t * (newOuter - newCollarEnd);
      }
      pos[i] = sign * nx;
    }
    part.bounds = computeBounds(pos);
  };
  adjustSleeve(negPart, -1);
  adjustSleeve(posPart, +1);

  const merged = mergePartsByMaterial(doc);
  const outPath = path.join(OUT_DIR, 'barbell_shaft.glb');
  const info = saveGlbDoc(merged, outPath);

  if (info.kb >= 150) throw new Error(`barbell_shaft.glb too large: ${info.kb} KB`);
  logResult(
    'Barbell Shaft',
    info,
    `gripSpan=[-${targetHalfGrip}, +${targetHalfGrip}] m, shaftDia=${(targetShaftRad * 2 * 1000).toFixed(1)} mm`
  );
  return info;
}

/**
 * 2. Olympic Barbell Weight Plates + Outer Locking Collars (`barbell_plates.glb`)
 *    Extracted from authentic Technogym 44 cm (r = 0.220 m) 20 kg grip plates in `inclined_bench.glb`.
 */
function buildBarbellPlates() {
  const src = loadGlbDoc(path.join(RAW_DIR, 'inclined_bench.glb'));
  const exp = explodeDocComponents(src);

  // Locate barbell centerline (sy, sz) from the shaft node (mat=6)
  const shaft = exp.parts.find((p) => p.materialIndex === 6);
  if (!shaft) throw new Error('Could not find barbell shaft in inclined_bench.glb');
  const sy = shaft.bounds.center[1];
  const sz = shaft.bounds.center[2];

  // Collect the 4 Technogym 20 kg plates in mat=4 (2 on -X, 2 on +X), each 0.440 m dia (r = 0.2200 m)
  const platesNeg = exp.parts
    .filter((p) => p.materialIndex === 4 && p.bounds.center[0] < 0)
    .sort((a, b) => b.bounds.center[0] - a.bounds.center[0]); // inner (-0.713) first, outer (-0.781) second
  const platesPos = exp.parts
    .filter((p) => p.materialIndex === 4 && p.bounds.center[0] > 0)
    .sort((a, b) => a.bounds.center[0] - b.bounds.center[0]); // inner (+0.708) first, outer (+0.776) second

  if (platesNeg.length !== 2 || platesPos.length !== 2) {
    throw new Error(`Expected 2+2 plates in inclined_bench.glb mat=4, got ${platesNeg.length}+${platesPos.length}`);
  }

  // Find the 2 dark rubber grip-cutout inserts (mat=0, 130 tris each) belonging to each selected plate
  const allHandles = exp.parts.filter(
    (p) =>
      p.materialIndex === 0 &&
      p.indices.length / 3 === 130 &&
      Math.abs(p.bounds.center[1] - sy) < 0.04
  );
  const handlesForPlate = (plate) =>
    allHandles.filter((h) => Math.abs(h.bounds.center[0] - plate.bounds.center[0]) < 0.005);

  // Find the 2 collar rings in mat=0 (144 tris each, diameter ~0.09 m) to repurpose as outer locking collars
  const collars = exp.parts
    .filter(
      (p) =>
        p.materialIndex === 0 &&
        p.indices.length / 3 === 144 &&
        Math.abs(p.bounds.size[1] - 0.09) < 0.01 &&
        Math.abs(p.bounds.center[1] - sy) < 0.03
    )
    .sort((a, b) => a.bounds.center[0] - b.bounds.center[0]);
  if (collars.length !== 2) {
    throw new Error(`Expected 2 collar rings in inclined_bench.glb, found ${collars.length}`);
  }

  // Assemble cloned parts aligned symmetrically outside shaft collar flanges (±0.705 m):
  //   Inner plates: ±[0.707, 0.740] (center ±0.7235)
  //   Outer plates: ±[0.744, 0.777] (center ±0.7605, crisp 4 mm gap between twin 20 kg plates)
  //   Outer collars: ±[0.779, 0.810] (center ±0.7945, radius 0.036 m snug on 50 mm sleeve)
  const assembledParts = [];
  const placePlateWithHandles = (plate, targetCenterX) => {
    const dx = targetCenterX - plate.bounds.center[0];
    const items = [plate, ...handlesForPlate(plate)];
    for (const item of items) {
      const copy = {
        ...item,
        positions: new Float32Array(item.positions),
        normals: item.normals ? new Float32Array(item.normals) : null,
        uvs: item.uvs ? new Float32Array(item.uvs) : null,
        indices: new Uint32Array(item.indices),
        bounds: { ...item.bounds },
      };
      translatePart(copy, dx, -sy, -sz);
      assembledParts.push(copy);
    }
  };

  placePlateWithHandles(platesNeg[0], -0.7235);
  placePlateWithHandles(platesNeg[1], -0.7605);
  placePlateWithHandles(platesPos[0], +0.7235);
  placePlateWithHandles(platesPos[1], +0.7605);

  // Add outer locking collars with a dedicated brushed-anthracite metallic material index
  const collarMatIdx = src.materials.length;
  for (const [collar, targetCenterX] of [
    [collars[0], -0.7945],
    [collars[1], +0.7945],
  ]) {
    const copy = {
      ...collar,
      materialIndex: collarMatIdx,
      positions: new Float32Array(collar.positions),
      normals: collar.normals ? new Float32Array(collar.normals) : null,
      uvs: null,
      indices: new Uint32Array(collar.indices),
      bounds: { ...collar.bounds },
    };
    translatePart(copy, targetCenterX - collar.bounds.center[0], -sy, -sz);
    // Scale radial diameter from 90 mm down to sleek 72 mm Olympic spring/lock collar around 50 mm sleeve
    scalePartAround(copy, 1.0, 0.80, 0.80, targetCenterX, 0, 0);
    assembledParts.push(copy);
  }

  const doc = cloneDoc(src, assembledParts);
  // Polish materials for dark ACES studio contrast
  doc.materials[0] = {
    name: 'PlateRubberGripInserts',
    pbrMetallicRoughness: {
      baseColorFactor: [0.055, 0.058, 0.066, 1.0],
      metallicFactor: 0.08,
      roughnessFactor: 0.72,
    },
  };
  doc.materials[4].name = 'Technogym20kgPlateFace';
  doc.materials[4].pbrMetallicRoughness.metallicFactor = 0.14;
  doc.materials[4].pbrMetallicRoughness.roughnessFactor = 0.50;
  doc.materials.push({
    name: 'OlympicLockingCollar',
    pbrMetallicRoughness: {
      baseColorFactor: [0.18, 0.20, 0.24, 1.0],
      metallicFactor: 0.72,
      roughnessFactor: 0.34,
    },
  });

  // Merge by material, simplify cleanly to ~2.8k tris while preserving plate UVs & circular rim, compress texture
  let merged = mergePartsByMaterial(doc);
  simplifyDocGeometry(merged, {
    targetTris: 2800,
    error: 0.014,
    lockBorder: false,
    creaseDeg: 40,
    stripUnusedUvs: true,
  });

  // Enforce exact 0.2200 m outer radius (clamp/normalize YZ strictly to 0.2200 m)
  const b = computeDocBounds(merged);
  const maxRad = Math.max(Math.abs(b.min[1]), Math.abs(b.max[1]), Math.abs(b.min[2]), Math.abs(b.max[2]));
  if (Math.abs(maxRad - 0.220) > 1e-4) {
    const s = 0.220 / maxRad;
    transformDoc(merged, { scale: [1.0, s, s] });
  }

  compressDocImages(merged, { maxDim: 512, jpegQuality: 80 });

  const outPath = path.join(OUT_DIR, 'barbell_plates.glb');
  const info = saveGlbDoc(merged, outPath);

  if (info.kb >= 150) throw new Error(`barbell_plates.glb too large: ${info.kb} KB`);
  if (info.bounds.max[1] > 0.2205 || info.bounds.min[1] < -0.2205) {
    throw new Error(`Expected barbell_plates outer radius === 0.220 m, got Y=[${info.bounds.min[1]}, ${info.bounds.max[1]}]`);
  }
  logResult('Barbell Plates', info, `outerRadius=${fmt(info.bounds.max[1])} m (4x 20kg plates + 2 locking collars)`);
  return info;
}

/**
 * 3. Single Technogym Urethane Hex Dumbbell (`dumbbell.glb`)
 *    Extracted cleanly from the mid-weight top-row dumbbell in `hex_dumbbell_rack_6p.glb` (ZERO rack parts!).
 *    Handle grip midpoint strictly at (0, 0, 0), handle axis strictly along local Z!
 */
function buildDumbbell() {
  const src = loadGlbDoc(path.join(RAW_DIR, 'hex_dumbbell_rack_6p.glb'));
  const exp = explodeDocComponents(src);

  // Target dumbbell: top-row mid-weight 7.5 KG hex dumbbell at x ≈ 0.1251, y ≈ 0.7434
  // Materials belonging ONLY to this dumbbell:
  //   mat=3 (2 matte-black urethane hex heads), mat=4 (2 top weight badges),
  //   mat=7 (chrome contoured handle), mat=10 (2 Technogym side badges)
  const dbParts = exp.parts.filter(
    (p) =>
      (p.materialIndex === 3 ||
        p.materialIndex === 4 ||
        p.materialIndex === 7 ||
        p.materialIndex === 10) &&
      Math.abs(p.bounds.center[0] - 0.1251) < 0.03 &&
      p.bounds.center[1] > 0.60
  );
  if (dbParts.length !== 7) {
    throw new Error(`Expected 7 dumbbell sub-parts in hex_dumbbell_rack_6p.glb, got ${dbParts.length}`);
  }

  const doc = cloneDoc(src, dbParts);

  // Compute exact tilt angle from the 2 hex head centers so leveling is exact to 0.001°
  const heads = doc.parts.filter((p) => p.materialIndex === 3).sort((a, b) => a.bounds.center[2] - b.bounds.center[2]);
  const dy = heads[1].bounds.center[1] - heads[0].bounds.center[1];
  const dz = heads[1].bounds.center[2] - heads[0].bounds.center[2];
  const tiltRad = Math.atan2(dy, dz); // ~ -10.0° (-0.1745 rad)

  // Center strictly on the midpoint between the two heads (also the exact handle midpoint!)
  const midX = (heads[0].bounds.center[0] + heads[1].bounds.center[0]) * 0.5;
  const midY = (heads[0].bounds.center[1] + heads[1].bounds.center[1]) * 0.5;
  const midZ = (heads[0].bounds.center[2] + heads[1].bounds.center[2]) * 0.5;

  // Level to local Z axis (`rotateX: tiltRad` cancels the -10° slope since Rx(θ) rotates +Z by -θ toward Y)
  // Normalize scale: [1.02, 1.02, 0.93] ->
  //   head outer radius = 0.0611 m (exact 0.060..0.064 m),
  //   head centers = Z = ±0.1006 m (exact ±0.098..0.105 m),
  //   clear grip span = 0.121 m (~0.125 m),
  //   total length = 0.281 m (~0.27 m)!
  transformDoc(doc, {
    preTranslate: [-midX, -midY, -midZ],
    rotateX: tiltRad,
    scale: [1.02, 1.02, 0.93],
    recenterXYZ: true,
  });

  // Polish materials: authentic chrome ergonomic handle + rich matte-black beveled urethane hex heads
  doc.materials[3] = {
    name: 'TechnogymUrethaneHexHead',
    pbrMetallicRoughness: {
      baseColorFactor: [0.048, 0.052, 0.060, 1.0],
      metallicFactor: 0.12,
      roughnessFactor: 0.56,
    },
  };
  doc.materials[7] = {
    name: 'TechnogymChromeHandle',
    pbrMetallicRoughness: {
      baseColorFactor: [0.82, 0.85, 0.88, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.20,
    },
  };
  doc.materials[4].name = 'TechnogymWeightLabel';
  doc.materials[10].name = 'TechnogymEndLogo';

  let merged = mergePartsByMaterial(doc);
  simplifyDocGeometry(merged, {
    targetTris: 1900,
    error: 0.015,
    lockBorder: false,
    creaseDeg: 38,
    stripUnusedUvs: true,
  });
  compressDocImages(merged, { maxDim: 256, jpegQuality: 80 });

  const outPath = path.join(OUT_DIR, 'dumbbell.glb');
  const info = saveGlbDoc(merged, outPath);

  if (info.kb >= 120) throw new Error(`dumbbell.glb too large: ${info.kb} KB`);
  if (info.bounds.size[2] < 0.25 || info.bounds.size[2] > 0.30) {
    throw new Error(`Unexpected dumbbell Z length: ${info.bounds.size[2]}`);
  }
  logResult(
    'Dumbbell',
    info,
    `handleAxis=Z, headOuterRad=${fmt(info.bounds.max[0])} m, totalLenZ=${fmt(info.bounds.size[2])} m`
  );
  return info;
}

/**
 * 4. Single Technogym Matte-Black 20 kg Kettlebell (`kettlebell.glb`)
 *    Extracted cleanly from `kettlebell_set_rack.glb` (ZERO rack parts!).
 *    Exact top handle grip bar center at (0, 0, 0), handle along local X, body hanging in -Y.
 */
function buildKettlebell() {
  const src = loadGlbDoc(path.join(RAW_DIR, 'kettlebell_set_rack.glb'));
  const exp = explodeDocComponents(src);

  // Pick the iconic mid-large 20 kg Technogym kettlebell on the rear row (handle center ≈ [-0.041, 0.676, -0.109])
  const handle = exp.parts.find(
    (p) => p.materialIndex === 7 && Math.abs(p.bounds.center[0] - -0.041) < 0.025 && p.bounds.center[2] < 0
  );
  if (!handle) throw new Error('Could not find 20 kg kettlebell handle in kettlebell_set_rack.glb');

  const hx = handle.bounds.center[0];
  const hz = handle.bounds.center[2];

  // Collect ONLY this kettlebell's 5 components (excluding rack materials 6 and 8)
  const kbParts = exp.parts.filter(
    (p) =>
      p.materialIndex !== 6 &&
      p.materialIndex !== 8 &&
      Math.hypot(p.bounds.center[0] - hx, p.bounds.center[2] - hz) < 0.11
  );
  if (kbParts.length !== 5) {
    throw new Error(`Expected 5 components for 20 kg kettlebell, found ${kbParts.length}`);
  }

  const doc = cloneDoc(src, kbParts);

  // First rotate +60° around Y so the handle bar aligns strictly along local X axis (Z centered at 0)
  transformDoc(doc, {
    preTranslate: [-hx, 0, -hz],
    rotateY: (60 * Math.PI) / 180,
  });

  // Measure exact top handle grip bar centerline Y from vertices on top straight span (|x| <= 0.05, y > maxY - 0.04)
  const hPart = doc.parts.find((p) => p.materialIndex === 7);
  const hMaxY = hPart.bounds.max[1];
  let topMinY = Infinity;
  let topMaxY = -Infinity;
  const hp = hPart.positions;
  for (let i = 0; i < hp.length; i += 3) {
    if (Math.abs(hp[i]) <= 0.052 && hp[i + 1] > hMaxY - 0.042) {
      if (hp[i + 1] < topMinY) topMinY = hp[i + 1];
      if (hp[i + 1] > topMaxY) topMaxY = hp[i + 1];
    }
  }
  const gripCenterY = (topMinY + topMaxY) * 0.5;

  // Shift exact top grip centerline to (0, 0, 0) and apply subtle 1.03x scale so:
  //   - handle top grip bar center = (0, 0, 0), handle along local X ([-0.103, +0.103])
  //   - spherical body center = Y ≈ -0.173 m (matches -0.175 m), radius ≈ 0.090 m
  transformDoc(doc, {
    preTranslate: [0, -gripCenterY, 0],
    scale: 1.03,
  });

  // Polish materials: satin stainless-steel handle, matte-charcoal base collars, crisp Technogym urethane body
  doc.materials[7] = {
    name: 'KettlebellSteelHandle',
    pbrMetallicRoughness: {
      baseColorFactor: [0.54, 0.57, 0.62, 1.0],
      metallicFactor: 0.84,
      roughnessFactor: 0.25,
    },
  };
  doc.materials[3] = {
    name: 'KettlebellHandleCollar',
    pbrMetallicRoughness: {
      baseColorFactor: [0.045, 0.048, 0.056, 1.0],
      metallicFactor: 0.08,
      roughnessFactor: 0.64,
    },
  };
  // Slightly sharpen specular sheen on textured matte-black body halves so dark-studio rim highlights pop
  doc.materials[5].name = 'KettlebellBodyFrontLogo';
  doc.materials[5].pbrMetallicRoughness.roughnessFactor = 0.56;
  doc.materials[5].pbrMetallicRoughness.metallicFactor = 0.08;
  doc.materials[9].name = 'KettlebellBodyWeight20';
  doc.materials[9].pbrMetallicRoughness.roughnessFactor = 0.56;
  doc.materials[9].pbrMetallicRoughness.metallicFactor = 0.08;

  const merged = mergePartsByMaterial(doc);
  // Already 1,648 tris raw (ideal ~1k-2k tris range with silky-smooth curved handle & sphere!)
  compressDocImages(merged, { maxDim: 512, jpegQuality: 85 });

  const outPath = path.join(OUT_DIR, 'kettlebell.glb');
  const info = saveGlbDoc(merged, outPath);

  if (info.kb >= 100) throw new Error(`kettlebell.glb too large: ${info.kb} KB`);
  if (info.tris < 1000 || info.tris > 2200) {
    throw new Error(`Unexpected kettlebell tri count: ${info.tris}`);
  }
  logResult(
    'Kettlebell',
    info,
    `topGripCenter=(0,0,0), handleAxis=X, bodyBottomY=${fmt(info.bounds.min[1])} m`
  );
  return info;
}

/**
 * 5. Technogym 60mm Olympic Lifting / Deadlift Platform (`deadlift_platform.glb`)
 *    From `platform_60mm.glb`: strips invisible 1.8 cm 308-tri micro-bolts (7,392 tris),
 *    rotates +90° around Y so the 3.06 m lifting width spans local X under the 2.20 m barbell,
 *    differentiates center lifting deck vs side rubber drop tiles, grounds top flush at Y = 0.000 m.
 */
function buildDeadliftPlatform() {
  const src = loadGlbDoc(path.join(RAW_DIR, 'platform_60mm.glb'));
  const exp = explodeDocComponents(src);

  // Drop the 24 tiny 1.8 cm hex bolts (each 308 tris, size < 0.025 m) that waste 7,392 tris on invisible screws
  const kept = exp.parts.filter((p) => {
    const maxDim = Math.max(p.bounds.size[0], p.bounds.size[1], p.bounds.size[2]);
    return maxDim > 0.05;
  });

  // Identify the main center stance insert (largest piece in mat=1, ~1.96 m x 0.98 m)
  // vs the 16 side shock-absorbing rubber drop-zone tiles (0.49 m x 0.49 m)
  const doc = cloneDoc(src, kept);
  const centerDeckMatIdx = 2;
  doc.materials = [
    {
      name: 'PlatformBeveledSteelRim',
      pbrMetallicRoughness: {
        baseColorFactor: [0.044, 0.049, 0.058, 1.0],
        metallicFactor: 0.58,
        roughnessFactor: 0.38,
      },
    },
    {
      name: 'PlatformRubberDropTiles',
      pbrMetallicRoughness: {
        baseColorFactor: [0.022, 0.025, 0.031, 1.0],
        metallicFactor: 0.04,
        roughnessFactor: 0.82,
      },
    },
    {
      name: 'PlatformCenterLiftingDeck',
      pbrMetallicRoughness: {
        baseColorFactor: [0.042, 0.046, 0.054, 1.0],
        metallicFactor: 0.06,
        roughnessFactor: 0.56,
      },
    },
  ];

  // Flush-clamp the 2 rear edge connector brackets (which rise 2.8 mm above the 0.0592 m lifting surface)
  // so that `topY: 0.000` places BOTH overall maxY AND the center stance deck strictly at Y = 0.0000 m!
  const deckTopY = Math.max(
    ...doc.parts.filter((p) => p.materialIndex === 1).map((p) => p.bounds.max[1])
  );
  for (const p of doc.parts) {
    if (p.materialIndex === 1 && p.bounds.size[0] > 1.5) {
      p.materialIndex = centerDeckMatIdx;
    }
    if (p.materialIndex === 0 && p.bounds.max[1] > deckTopY) {
      const pos = p.positions;
      for (let i = 1; i < pos.length; i += 3) {
        if (pos[i] > deckTopY) pos[i] = deckTopY;
      }
      p.bounds = computeBounds(pos);
    }
    p.uvs = null;
  }

  // Rotate +90° around Y:
  //   - 3.06 m platform width (left drop zone + 1m center stance deck + right drop zone) -> local X
  //   - 2.08 m platform depth -> local Z (rear rack brackets at Z = -1.00 m behind lifter)
  //   - Recenter XZ, top surface strictly at Y = 0.000 m (Y = -0.0592..0.0000 m, ZERO foot penetration!)
  transformDoc(doc, {
    rotateY: Math.PI / 2,
    recenterXZ: true,
    topY: 0.0,
  });

  let merged = mergePartsByMaterial(doc);
  simplifyDocGeometry(merged, {
    targetTris: 1200,
    error: 0.02,
    lockBorder: false,
    creaseDeg: 35,
    stripUnusedUvs: true,
  });

  // Re-snap exact topY = 0.0000 in case simplification shifted a vertex by 0.0001 m
  transformDoc(merged, { recenterXZ: true, topY: 0.0 });

  const outPath = path.join(OUT_DIR, 'deadlift_platform.glb');
  const info = saveGlbDoc(merged, outPath);

  if (info.kb >= 80) throw new Error(`deadlift_platform.glb too large: ${info.kb} KB`);
  if (Math.abs(info.bounds.max[1]) > 1e-5) {
    throw new Error(`Expected deadlift_platform topY === 0.000 m, got ${info.bounds.max[1]}`);
  }
  logResult(
    'Deadlift Platform',
    info,
    `widthX=${fmt(info.bounds.size[0])} m, depthZ=${fmt(info.bounds.size[2])} m, topY=${fmt(info.bounds.max[1])} m`
  );
  return info;
}

function main() {
  console.log('[build_eq_free_weights] Source RAW_DIR:', RAW_DIR);
  console.log('[build_eq_free_weights] Output OUT_DIR:', OUT_DIR);

  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').filter(Boolean)) : null;

  const builders = {
    barbell_shaft: buildBarbellShaft,
    barbell_plates: buildBarbellPlates,
    dumbbell: buildDumbbell,
    kettlebell: buildKettlebell,
    deadlift_platform: buildDeadliftPlatform,
  };
  const results = {};
  for (const [key, fn] of Object.entries(builders)) {
    if (!onlySet || onlySet.has(key)) results[key] = fn();
  }

  console.log('\n=== Free Weights Build Summary ===');
  for (const [key, r] of Object.entries(results)) {
    console.log(
      `  ${key.padEnd(18)} | ${String(r.kb).padStart(3)} KB | ${String(r.tris).padStart(4)} tris | size=${fmtVec(r.bounds.size)} | y=[${fmt(r.bounds.min[1])}, ${fmt(r.bounds.max[1])}]`
    );
  }
}

main();
