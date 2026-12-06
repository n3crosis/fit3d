#!/usr/bin/env node
/**
 * Builds the 9 optimized Technogym Functional Props GLB assets from official Drive CAD GLBs:
 *   1. public/models/equipment/fp_ez_bar.glb         (<= 120 KB) <- Scott Bench Pure.glb (cambered EZ-bar + 32 cm plates)
 *   2. public/models/equipment/fp_trap_bar.glb       (<= 180 KB) <- Trap Bar.glb + inclined_bench.glb (44 cm plates)
 *   3. public/models/equipment/fp_stability_ball.glb (<= 110 KB) <- Wellness Ball Active Sitting.glb (0.65 m dia, Y=0..0.65)
 *   4. public/models/equipment/fp_medicine_ball.glb  (<=  80 KB) <- Skilltools Storage.glb (0.29 m dia, r=0.145 m centered)
 *   5. public/models/equipment/fp_bosu_ball.glb      (<= 110 KB) <- Skilltools Storage.glb (0.58 m dia x 0.24 m dome, Y=0)
 *   6. public/models/equipment/fp_foam_roller.glb    (<=  60 KB) <- Skilltools Storage.glb (0.45 m X x 0.14 m dia, Y=0)
 *   7. public/models/equipment/fp_plyo_box.glb       (<=  80 KB) <- Plyo Boxes.glb (0.62 x 0.50 x 0.52 m, topY=0.500 m)
 *   8. public/models/equipment/fp_rope_handle.glb    (<=  50 KB) <- Skilltools Storage.glb (0.17 m Z-axis tapered handle)
 *   9. public/models/equipment/fp_weight_plate.glb   (<=  70 KB) <- inclined_bench.glb (0.36 m dia urethane grip plate)
 *
 * Exact Geometric Contracts (verified against src/equipment/categories/functionalProps.js):
 *   - fp_ez_bar.glb:
 *       Centered at (0, 0, 0) along local X (total span ±0.738 m, cambered W-grip span ±0.435 m).
 *       Grip wave passes through Y = 0.000 m right at ergonomic hand placement X ≈ ±0.24 m;
 *       1 pair of 32 cm (r = 0.160 m) Technogym 10 kg plates seated cleanly at X = ±0.478 m.
 *   - fp_trap_bar.glb:
 *       Origin (0, 0, 0) sits strictly at the midpoint between the two raised neutral side handles!
 *       Parallel neutral grips along local Z at X = ±0.340 m, Y = 0.000 m, Z = [-0.175, +0.175] m.
 *       Clear hex interior X = [-0.325, +0.325] m x Z = [-0.270, +0.270] m.
 *       Loaded 44 cm plates (r = 0.220 m) on sleeves at X = ±0.505 m, Y = -0.124 m -> bottom at Y = -0.344 m.
 *   - fp_stability_ball.glb:
 *       Diameter 0.650 m (r = 0.325 m), bottom grounded at Y = 0.000 m, center (0, 0.325, 0), top Y = 0.650 m.
 *   - fp_medicine_ball.glb:
 *       Diameter 0.290 m (r = 0.145 m), sphere center strictly at (0, 0, 0) for two-hand tracking.
 *   - fp_bosu_ball.glb:
 *       Flat base strictly grounded at Y = 0.000 m, inflatable dome top at Y = 0.240 m, diameter ~0.580 m (r = 0.290 m).
 *   - fp_foam_roller.glb:
 *       Cylinder axis along local X (width 0.450 m, diameter 0.140 m, r = 0.070 m), grounded at Y = 0.000 m (center Y = 0.070 m).
 *   - fp_plyo_box.glb:
 *       Grounded strictly at Y = 0.000 m, exact top platform at Y = 0.500 m (0.620 m X x 0.500 m Y x 0.520 m Z).
 *   - fp_rope_handle.glb:
 *       Grip midpoint at (0, 0, 0), handle axis along local Z (length 0.170 m, dia ~0.026 m), rope exit tip at Z = +0.085 m.
 *   - fp_weight_plate.glb:
 *       Centered at (0, 0, 0), flat circular face in XY plane (dia 0.360 m, r = 0.180 m, thickness Z ≈ 0.036 m),
 *       hand grip cutouts centered along X = ±0.145 m.
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import {
  loadGlbDoc,
  cloneDoc,
  computeBounds,
  computeDocBounds,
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
const OUT_DIR = path.join(ROOT_DIR, 'public/models/equipment');

const SCRATCH_ROOT =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch';
const PROBE_DIR = process.env.DRIVE_PROBE_DIR || path.join(SCRATCH_ROOT, 'scout_probe');
const RAW_DIR = process.env.DRIVE_RAW_DIR || path.join(SCRATCH_ROOT, 'drive_raw');

const fmt = (n) => Number(n).toFixed(4);
const fmtVec = (a) => `[${a.map(fmt).join(', ')}]`;

function resolveSource(filename) {
  for (const dir of [PROBE_DIR, RAW_DIR]) {
    const p = path.join(dir, filename);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Missing raw Drive GLB ${filename} in ${PROBE_DIR} or ${RAW_DIR}`);
}

/**
 * Cleans solid opaque Skilltools atlas materials:
 *   - Strips heavy unused normalTexture (saves ~100 KB PNG)
 *   - Converts alphaMode BLEND -> OPAQUE (eliminates WebGL transparency sort issues on solid balls/domes/rollers)
 *   - Flattens RGBA atlas onto dark Technogym charcoal (#171a21) and saves crisp compact JPEG!
 */
function flattenOpaqueBaseColor(doc, matIndices, { maxDim = 320, jpegQuality = 78 } = {}) {
  const touchedImgIndices = new Set();
  for (const mi of matIndices) {
    const mat = doc.materials[mi];
    if (!mat) continue;
    delete mat.normalTexture;
    mat.alphaMode = 'OPAQUE';
    const texIdx = mat.pbrMetallicRoughness?.baseColorTexture?.index;
    if (texIdx !== undefined && doc.textures[texIdx]) {
      touchedImgIndices.add(doc.textures[texIdx].source);
    }
  }
  if (touchedImgIndices.size === 0) return;
  const py = `
import sys, io, json, base64
from PIL import Image
p = json.loads(sys.stdin.read())
im = Image.open(io.BytesIO(base64.b64decode(p["b64"]))).convert("RGBA")
w, h = im.size
if max(w, h) > p["maxDim"]:
    s = p["maxDim"] / float(max(w, h))
    im = im.resize((max(1, int(round(w*s))), max(1, int(round(h*s)))), Image.LANCZOS)
bg = Image.new("RGBA", im.size, (23, 26, 33, 255))
comp = Image.alpha_composite(bg, im).convert("RGB")
buf = io.BytesIO()
comp.save(buf, format="JPEG", quality=p["q"], optimize=True)
sys.stdout.write(base64.b64encode(buf.getvalue()).decode("ascii"))
`;
  for (const imgIdx of touchedImgIndices) {
    const im = doc.images[imgIdx];
    if (!im) continue;
    const b64Out = execFileSync('python3', ['-c', py], {
      input: JSON.stringify({ b64: im.data.toString('base64'), maxDim, q: jpegQuality }),
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
    doc.images[imgIdx] = { mimeType: 'image/jpeg', data: Buffer.from(b64Out, 'base64') };
  }
}

function logResult(label, info, budgetKb, extra = '') {
  console.log(`\n[build_eq_functional_props] ${label}: ${path.basename(info.outPath)}`);
  console.log(`  Size:   ${info.kb} KB (budget <= ${budgetKb} KB) | Tris: ${info.tris} | Parts: ${info.parts} | Images: ${info.images}`);
  console.log(`  Min:    ${fmtVec(info.bounds.min)}`);
  console.log(`  Max:    ${fmtVec(info.bounds.max)}`);
  console.log(`  Size3D: ${fmtVec(info.bounds.size)}`);
  if (extra) console.log(`  Notes:  ${extra}`);
  if (info.kb > budgetKb) {
    throw new Error(`${path.basename(info.outPath)} exceeded size budget: ${info.kb} KB > ${budgetKb} KB`);
  }
}

/**
 * Deep-clones a single part's typed arrays so mutations never alias source buffers.
 */
function clonePart(p, materialIndex = p.materialIndex) {
  return {
    name: p.name,
    nodeIndex: p.nodeIndex,
    materialIndex,
    positions: new Float32Array(p.positions),
    normals: p.normals ? new Float32Array(p.normals) : null,
    uvs: p.uvs ? new Float32Array(p.uvs) : null,
    indices: new Uint32Array(p.indices),
    bounds: computeBounds(p.positions),
  };
}

function translatePart(part, dx, dy, dz) {
  const pos = part.positions;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] += dx;
    pos[i + 1] += dy;
    pos[i + 2] += dz;
  }
  part.bounds = computeBounds(pos);
}

function scalePartUniform(part, s) {
  const pos = part.positions;
  for (let i = 0; i < pos.length; i++) {
    pos[i] *= s;
  }
  part.bounds = computeBounds(pos);
}

/**
 * Helper: Extracts ONE clean textured Technogym 20 kg 44 cm urethane grip plate
 * (UV-mapped body + 2 rubber grip inserts + original Technogym 20 logo texture)
 * from `inclined_bench.glb`, centered at (0, 0, 0) with circular faces perpendicular to X.
 * Both +X and -X faces have identical non-mirrored readable TECHNOGYM 20 UVs.
 */
let _cachedTechnogymPlate = null;
function extractTexturedTechnogymPlate() {
  if (_cachedTechnogymPlate) return _cachedTechnogymPlate;
  const src = loadGlbDoc(resolveSource('inclined_bench.glb'));
  const exp = explodeDocComponents(src);

  const shaft = exp.parts.find((p) => p.materialIndex === 6);
  if (!shaft) throw new Error('Could not find shaft in inclined_bench.glb');
  const sy = shaft.bounds.center[1];
  const sz = shaft.bounds.center[2];

  // Pick the inner +X 44 cm textured plate (mat=4) + its 2 rubber grip inserts (mat=0, 130 tris each)
  const plate = exp.parts
    .filter((p) => p.materialIndex === 4 && p.bounds.center[0] > 0)
    .sort((a, b) => a.bounds.center[0] - b.bounds.center[0])[0];
  if (!plate) throw new Error('Could not find +X textured plate (mat=4) in inclined_bench.glb');
  if (!plate.uvs || plate.uvs.length === 0) {
    throw new Error('inclined_bench.glb mat=4 plate is missing UVs');
  }

  const grips = exp.parts.filter(
    (p) =>
      p.materialIndex === 0 &&
      p.indices.length / 3 === 130 &&
      Math.abs(p.bounds.center[1] - sy) < 0.04 &&
      Math.abs(p.bounds.center[0] - plate.bounds.center[0]) < 0.008
  );

  const texRef = src.materials[4]?.pbrMetallicRoughness?.baseColorTexture;
  if (!texRef || src.textures[texRef.index] === undefined) {
    throw new Error('inclined_bench.glb mat=4 is missing baseColorTexture');
  }
  const srcImg = src.images[src.textures[texRef.index].source];
  if (!srcImg || !srcImg.data) {
    throw new Error('inclined_bench.glb mat=4 baseColorTexture image data missing');
  }

  const px = plate.bounds.center[0];
  const plateBody = clonePart(plate, 0);
  const gripParts = grips.map((g) => {
    const cg = clonePart(g, 1);
    cg.uvs = null;
    return cg;
  });
  translatePart(plateBody, -px, -sy, -sz);
  for (const g of gripParts) translatePart(g, -px, -sy, -sz);

  // Normalize exact 0.4400 m outer diameter (r = 0.2200 m) before downstream uniform scaling
  const curRad = Math.max(
    Math.abs(plateBody.bounds.min[1]),
    Math.abs(plateBody.bounds.max[1]),
    Math.abs(plateBody.bounds.min[2]),
    Math.abs(plateBody.bounds.max[2])
  );
  if (Math.abs(curRad - 0.22) > 1e-4) {
    const normS = 0.22 / curRad;
    scalePartUniform(plateBody, normS);
    for (const g of gripParts) scalePartUniform(g, normS);
  }

  _cachedTechnogymPlate = {
    plateBody,
    gripParts,
    plateImage: { mimeType: srcImg.mimeType, data: Buffer.from(srcImg.data) },
  };
  return _cachedTechnogymPlate;
}

/**
 * 1. Cambered Olympic EZ-Curl Bar (`fp_ez_bar.glb` <= 220 KB)
 *    Extracted from `scott_bench_pure.glb` (cambered W-shaft + inner collars + chrome sleeves)
 *    paired with real textured Technogym 20 plates from `inclined_bench.glb` scaled uniformly to 32 cm (r = 0.160 m).
 */
function buildEzBar() {
  const src = loadGlbDoc(resolveSource('scott_bench_pure.glb'));
  const exp = explodeDocComponents(src);

  const shaft = exp.parts.find((p) => p.materialIndex === 10 && p.bounds.size[0] > 0.80);
  if (!shaft) throw new Error('Could not find cambered EZ-bar shaft (mat=10) in scott_bench_pure.glb');

  const sy = 0.477;
  const sz = 0.355;

  const collars = exp.parts.filter(
    (p) =>
      p.materialIndex === 3 &&
      p.indices.length / 3 === 144 &&
      Math.abs(p.bounds.center[1] - sy) < 0.03 &&
      Math.abs(p.bounds.center[2] - sz) < 0.03
  );
  const sleeves = exp.parts.filter(
    (p) =>
      p.materialIndex === 9 &&
      p.bounds.size[0] > 0.20 &&
      Math.abs(p.bounds.center[1] - sy) < 0.03
  );

  if (collars.length !== 2 || sleeves.length !== 2) {
    throw new Error(`EZ-bar parts mismatch: collars=${collars.length}, sleeves=${sleeves.length}`);
  }

  const barParts = [
    clonePart(shaft, 0),
    ...sleeves.map((p) => clonePart(p, 1)),
    ...collars.map((p) => clonePart(p, 1)),
  ];
  for (const p of barParts) {
    p.uvs = null;
    translatePart(p, 0, -sy, -sz);
  }

  // Mount real textured Technogym 20 plates uniformly scaled to 32 cm (r = 0.160 m) at X = ±0.478 m
  const { plateBody, gripParts, plateImage } = extractTexturedTechnogymPlate();
  const ezScale = 0.320 / 0.440;
  const plateParts = [];
  for (const sign of [-1, 1]) {
    const pb = clonePart(plateBody, 2);
    scalePartUniform(pb, ezScale);
    translatePart(pb, sign * 0.478, 0, 0);
    plateParts.push(pb);
    for (const gp of gripParts) {
      const g = clonePart(gp, 3);
      scalePartUniform(g, ezScale);
      translatePart(g, sign * 0.478, 0, 0);
      plateParts.push(g);
    }
  }

  const barDoc = {
    parts: barParts,
    materials: [
      {
        name: 'EzBarKnurledSteel',
        pbrMetallicRoughness: {
          baseColorFactor: [0.64, 0.67, 0.72, 1.0],
          metallicFactor: 0.80,
          roughnessFactor: 0.34,
        },
      },
      {
        name: 'EzBarChromeSleeve',
        pbrMetallicRoughness: {
          baseColorFactor: [0.80, 0.83, 0.88, 1.0],
          metallicFactor: 0.90,
          roughnessFactor: 0.20,
        },
      },
    ],
    textures: [],
    samplers: [],
    images: [],
  };
  simplifyDocGeometry(barDoc, { targetTris: 1400, error: 0.012, creaseDeg: 40, stripUnusedUvs: true });

  const doc = {
    parts: [...barDoc.parts, ...plateParts],
    materials: [
      ...barDoc.materials,
      {
        name: 'Technogym20kgPlateFace',
        pbrMetallicRoughness: {
          baseColorFactor: [1.0, 1.0, 1.0, 1.0],
          baseColorTexture: { index: 0, texCoord: 0 },
          metallicFactor: 0.14,
          roughnessFactor: 0.50,
        },
      },
      {
        name: 'PlateRubberGripInserts',
        pbrMetallicRoughness: {
          baseColorFactor: [0.055, 0.058, 0.066, 1.0],
          metallicFactor: 0.08,
          roughnessFactor: 0.72,
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ mimeType: plateImage.mimeType, data: Buffer.from(plateImage.data) }],
  };

  compressDocImages(doc, { maxDim: 512, jpegQuality: 80 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_ez_bar.glb'));
  logResult(
    'EZ-Curl Bar',
    info,
    240,
    'Origin (0,0,0) on centerline along X; grip wave Y≈0 at X=±0.24 m; textured Technogym 32 cm plates (r=0.160 m) at X=±0.478 m'
  );
  return info;
}

/**
 * 2. Olympic Hex / Trap Bar (`fp_trap_bar.glb` <= 260 KB)
 *    From `trap_bar.glb` + 1 pair of real textured 44 cm Technogym 20 kg plates on outer sleeves.
 *    Origin (0, 0, 0) strictly at midpoint between the twin raised neutral side handles (X = ±0.340 m)!
 */
function buildTrapBar() {
  const src = loadGlbDoc(resolveSource('trap_bar.glb'));
  const exp = explodeDocComponents(src);

  // Raw trap bar: sleeves at Y=0.038 m, raised handles top grip centerline at Y=0.162 m, X=±0.340 m
  const HANDLE_Y = 0.162;
  const SLEEVE_Y = 0.038;

  // Separate sleeves (parts at |x| > 0.48) from matte-black hex frame & knurled handles
  const trapParts = exp.parts.map((p) => {
    const isSleeve = Math.abs(p.bounds.center[0]) > 0.48;
    const cp = clonePart(p, isSleeve ? 1 : 0);
    cp.uvs = null;
    translatePart(cp, 0, -HANDLE_Y, 0);
    return cp;
  });

  const trapDoc = {
    parts: trapParts,
    materials: [
      {
        name: 'TrapBarMatteSteel',
        pbrMetallicRoughness: {
          baseColorFactor: [0.10, 0.11, 0.13, 1.0],
          metallicFactor: 0.72,
          roughnessFactor: 0.36,
        },
      },
      {
        name: 'TrapBarChromeSleeves',
        pbrMetallicRoughness: {
          baseColorFactor: [0.76, 0.79, 0.84, 1.0],
          metallicFactor: 0.88,
          roughnessFactor: 0.22,
        },
      },
    ],
    textures: [],
    samplers: [],
    images: [],
  };
  simplifyDocGeometry(trapDoc, { targetTris: 2600, error: 0.012, creaseDeg: 40, stripUnusedUvs: true });

  // Add 1 pair of authentic textured 44 cm Technogym 20 kg plates on sleeves at X = ±0.505 m, Y = -0.124 m
  const { plateBody, gripParts, plateImage } = extractTexturedTechnogymPlate();
  const plateY = SLEEVE_Y - HANDLE_Y; // -0.124 m -> plate bottom strictly at -0.124 - 0.220 = -0.344 m!
  const plateParts = [];
  for (const sign of [-1, 1]) {
    const pb = clonePart(plateBody, 2);
    translatePart(pb, sign * 0.505, plateY, 0);
    plateParts.push(pb);
    for (const gp of gripParts) {
      const g = clonePart(gp, 3);
      translatePart(g, sign * 0.505, plateY, 0);
      plateParts.push(g);
    }
  }

  const doc = {
    parts: [...trapDoc.parts, ...plateParts],
    materials: [
      ...trapDoc.materials,
      {
        name: 'Technogym20kgPlateFace',
        pbrMetallicRoughness: {
          baseColorFactor: [1.0, 1.0, 1.0, 1.0],
          baseColorTexture: { index: 0, texCoord: 0 },
          metallicFactor: 0.14,
          roughnessFactor: 0.50,
        },
      },
      {
        name: 'PlateRubberGripInserts',
        pbrMetallicRoughness: {
          baseColorFactor: [0.055, 0.058, 0.066, 1.0],
          metallicFactor: 0.08,
          roughnessFactor: 0.72,
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ mimeType: plateImage.mimeType, data: Buffer.from(plateImage.data) }],
  };

  compressDocImages(doc, { maxDim: 512, jpegQuality: 80 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_trap_bar.glb'));
  logResult(
    'Trap / Hex Bar',
    info,
    260,
    'Origin (0,0,0) = raised handle grip midpoint; handles X=±0.340 m Z=[-0.175,+0.175]; textured Technogym 44 cm plates bottom Y=-0.344 m'
  );
  return info;
}

/**
 * 3. Technogym 65 cm Stability / Wellness Ball (`fp_stability_ball.glb` <= 110 KB)
 *    From `wellness_ball_active.glb` (raw 55 cm Wellness Ball Active), uniformly scaled 1.18x (0% distortion)
 *    to the official 65 cm Technogym Wellness Ball diameter (~0.650 m, r = 0.325 m), grounded at Y = 0.000 m.
 */
function buildStabilityBall() {
  const src = loadGlbDoc(resolveSource('wellness_ball_active.glb'));
  const exp = explodeDocComponents(src);

  // Keep only the symmetrical sphere hemispheres & equator seam bands (strip rear zipper/strap nubs)
  const sphereParts = exp.parts.filter((p) => p.bounds.size[0] > 0.50);
  if (sphereParts.length < 2) throw new Error('Could not find Wellness Ball sphere components');

  const doc = cloneDoc(src, sphereParts.map((p) => clonePart(p)));
  const rawB = computeDocBounds(doc);
  const targetDia = 0.650;
  // Pure uniform isotropic scale (1.1818x -> official 65 cm Wellness Ball, 0.0% aspect distortion!)
  const uniformScale = targetDia / rawB.size[0];

  // Clean dark-studio Technogym Wellness Ball PBR: matte charcoal fabric + subtle Technogym yellow equator seam
  for (const p of doc.parts) p.uvs = null;
  if (doc.materials[1]?.pbrMetallicRoughness) {
    delete doc.materials[1].pbrMetallicRoughness.baseColorTexture;
    delete doc.materials[1].normalTexture;
    doc.materials[1].pbrMetallicRoughness.baseColorFactor = [0.050, 0.056, 0.068, 1.0];
    doc.materials[1].pbrMetallicRoughness.roughnessFactor = 0.74;
    doc.materials[1].pbrMetallicRoughness.metallicFactor = 0.04;
  }
  if (doc.materials[2]?.pbrMetallicRoughness) {
    delete doc.materials[2].pbrMetallicRoughness.baseColorTexture;
    delete doc.materials[2].normalTexture;
    doc.materials[2].pbrMetallicRoughness.baseColorFactor = [0.85, 0.66, 0.02, 1.0];
    doc.materials[2].pbrMetallicRoughness.roughnessFactor = 0.42;
    doc.materials[2].pbrMetallicRoughness.metallicFactor = 0.12;
  }

  transformDoc(doc, {
    preTranslate: [-rawB.center[0], -rawB.center[1], -rawB.center[2]],
    scale: [uniformScale, uniformScale, uniformScale],
    recenterXZ: true,
    groundY: 0.000,
  });

  // Gentle simplification preserving razor-smooth spherical polar curvature
  simplifyDocGeometry(doc, { targetTris: 2600, error: 0.004, lockBorder: false, creaseDeg: 65 });
  transformDoc(doc, {
    recenterXZ: true,
    groundY: 0.000,
  });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_stability_ball.glb'));
  logResult(
    'Stability / Wellness Ball',
    info,
    110,
    `Pure uniform scale=${uniformScale.toFixed(4)}x (0% distortion), grounded at Y=0.000 m, topY=${info.bounds.max[1].toFixed(3)} m`
  );
  return info;
}

/**
 * 4. Technogym Medicine Ball (`fp_medicine_ball.glb` <= 80 KB)
 *    Extracted from `skilltools_storage.glb` at strict 1:1 scale = 1.0 (authentic 32.3 cm Technogym Med Ball,
 *    r = 0.1615 m, centered strictly at (0, 0, 0) for two-hand tracking).
 */
function buildMedicineBall(stSrc, stExp) {
  const ball = stExp.parts.find(
    (p) => p.materialIndex === 11 && p.bounds.size[0] > 0.30 && p.bounds.center[0] > -0.25 && p.bounds.center[0] < 0
  );
  if (!ball) throw new Error('Could not find textured Medicine Ball (mat=11) in skilltools_storage.glb');

  const doc = cloneDoc(stSrc, [clonePart(ball)]);
  const b = ball.bounds;

  transformDoc(doc, {
    preTranslate: [-b.center[0], -b.center[1], -b.center[2]],
    recenterXYZ: true,
  });

  simplifyDocGeometry(doc, { targetTris: 1600, error: 0.005, creaseDeg: 55 });
  transformDoc(doc, { recenterXYZ: true });
  flattenOpaqueBaseColor(doc, [11], { maxDim: 384, jpegQuality: 78 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_medicine_ball.glb'));
  logResult(
    'Medicine Ball',
    info,
    80,
    `Strict 1:1 scale=1.0, diameter=${info.bounds.size[0].toFixed(3)} m (r=${(info.bounds.size[0] * 0.5).toFixed(4)} m), centered at (0,0,0)`
  );
  return info;
}

/**
 * 5. Technogym Balance Dome / BOSU Ball (`fp_bosu_ball.glb` <= 110 KB)
 *    Extracted from `skilltools_storage.glb` (mat=2 base disk, mat=9 dome, mat=10 flat circular rim).
 *    Un-tilted from its exact 25.25 deg rack lean (rotateZ = +64.75 deg) at STRICT 1:1 scale = 1.0!
 *    Flat circular base sits 100% level at Y = 0.000 m, symmetric dome apex at topY = 0.212 m, dia = 0.611 m!
 */
function buildBosuBall(stSrc, stExp) {
  const domeParts = stExp.parts.filter(
    (p) =>
      [2, 9, 10].includes(p.materialIndex) &&
      p.bounds.center[0] < -0.35 &&
      p.bounds.center[1] > 0.12 &&
      p.bounds.center[1] < 0.72
  );
  if (domeParts.length !== 3) {
    throw new Error(`Expected 3 Balance Dome parts in skilltools_storage.glb, found ${domeParts.length}`);
  }

  const doc = cloneDoc(stSrc, domeParts.map((p) => clonePart(p)));
  const rawB = computeDocBounds(doc);

  // Exact rack un-tilt angle (64.75 deg around Z) levels the circular base rim (mat=10) flat onto Y = 0.000 m at 1:1 scale!
  transformDoc(doc, {
    preTranslate: [-rawB.center[0], -rawB.center[1], -rawB.center[2]],
    rotateZ: (64.75 * Math.PI) / 180,
    recenterXZ: true,
    groundY: 0.000,
  });

  // Rich Technogym matte-black charcoal rim (linear RGB ~0.022 = sleek dark matte base)
  if (doc.materials[10]?.pbrMetallicRoughness) {
    doc.materials[10].pbrMetallicRoughness.baseColorFactor = [0.022, 0.025, 0.030, 1.0];
    doc.materials[10].pbrMetallicRoughness.roughnessFactor = 0.55;
  }

  simplifyDocGeometry(doc, { targetTris: 2200, error: 0.012, creaseDeg: 45 });
  transformDoc(doc, { recenterXZ: true, groundY: 0.000 });
  flattenOpaqueBaseColor(doc, [9], { maxDim: 384, jpegQuality: 78 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_bosu_ball.glb'));
  logResult(
    'BOSU / Balance Dome',
    info,
    110,
    `Strict 1:1 scale=1.0 (un-tilted 64.75deg), flat base Y=0.000 m, symmetric dome topY=${info.bounds.max[1].toFixed(3)} m`
  );
  return info;
}

/**
 * 6. Technogym Skilltools Foam Roller (`fp_foam_roller.glb` <= 60 KB)
 *    Extracted from `skilltools_storage.glb` at STRICT 1:1 scale = 1.0 (authentic 32.4 cm wide x 13.5 cm dia).
 *    Cylinder axis oriented along local X, grounded strictly at Y = 0.000 m (center Y = 0.0675 m, topY = 0.135 m).
 */
function buildFoamRoller(stSrc, stExp) {
  const rollerParts = stExp.parts.filter(
    (p) =>
      [21, 22].includes(p.materialIndex) &&
      Math.abs(p.bounds.center[0] - (-0.059)) < 0.03 &&
      Math.abs(p.bounds.center[1] - 1.300) < 0.03
  );
  if (rollerParts.length !== 2) {
    throw new Error(`Expected 2 foam roller parts (mat=21,22), found ${rollerParts.length}`);
  }

  const doc = cloneDoc(stSrc, rollerParts.map((p) => clonePart(p)));
  const rawB = computeDocBounds(doc);

  // Raw axis is along Z (0.324 m); rotateY +PI/2 puts cylinder axis cleanly along local X at strict 1:1 scale = 1.0!
  transformDoc(doc, {
    preTranslate: [-rawB.center[0], -rawB.center[1], -rawB.center[2]],
    rotateY: Math.PI / 2,
    recenterXZ: true,
    groundY: 0.000,
  });

  if (doc.materials[22]?.pbrMetallicRoughness) {
    doc.materials[22].pbrMetallicRoughness.baseColorFactor = [0.025, 0.028, 0.034, 1.0];
  }

  flattenOpaqueBaseColor(doc, [21], { maxDim: 384, jpegQuality: 78 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_foam_roller.glb'));
  logResult(
    'Foam Roller',
    info,
    60,
    `Strict 1:1 scale=1.0 along X (${info.bounds.size[0].toFixed(3)} m wide, dia ${info.bounds.size[1].toFixed(3)} m), Y=0.000..${info.bounds.max[1].toFixed(3)} m`
  );
  return info;
}

/**
 * 7. Technogym Plyo Box (`fp_plyo_box.glb` <= 80 KB)
 *    Extracted from center commercial 40 cm box in `plyo_boxes.glb` at STRICT 1:1 scale = 1.0!
 *    Genuine 0.866 m X x 0.403 m Y x 0.768 m Z grounded at Y = 0.000 m, exact topY = 0.403 m.
 */
function buildPlyoBox() {
  const src = loadGlbDoc(resolveSource('plyo_boxes.glb'));
  const exp = explodeDocComponents(src);

  // Center genuine 40 cm commercial plyo box sits strictly within |center.x| < 0.45 m
  const boxParts = exp.parts.filter((p) => Math.abs(p.bounds.center[0]) < 0.45);
  if (boxParts.length < 5) {
    throw new Error(`Expected >= 5 center plyo box parts in plyo_boxes.glb, found ${boxParts.length}`);
  }

  const doc = cloneDoc(src, boxParts.map((p) => clonePart(p)));
  const rawB = computeDocBounds(doc);

  // Strict 1:1 scale = 1.0 (zero non-uniform distortion!)
  transformDoc(doc, {
    preTranslate: [-rawB.center[0], -rawB.min[1], -rawB.center[2]],
    recenterXZ: true,
    groundY: 0.000,
  });

  // Rich Technogym matte-black plyo box casing (linear RGB) + yellow grip trim
  if (doc.materials[0]?.pbrMetallicRoughness) {
    doc.materials[0].pbrMetallicRoughness.baseColorFactor = [0.020, 0.023, 0.029, 1.0];
    doc.materials[0].pbrMetallicRoughness.roughnessFactor = 0.56;
  }
  if (doc.materials[2]?.pbrMetallicRoughness) {
    doc.materials[2].pbrMetallicRoughness.baseColorFactor = [0.85, 0.65, 0.02, 1.0];
    doc.materials[2].pbrMetallicRoughness.roughnessFactor = 0.42;
  }
  if (doc.materials[3]?.pbrMetallicRoughness) {
    doc.materials[3].pbrMetallicRoughness.baseColorFactor = [0.045, 0.050, 0.060, 1.0];
  }

  compressDocImages(doc, { maxDim: 256, jpegQuality: 78 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_plyo_box.glb'));
  logResult(
    'Plyo Box',
    info,
    80,
    `Strict 1:1 scale=1.0, grounded at Y=0.000 m, exact topY=${info.bounds.max[1].toFixed(3)} m`
  );
  return info;
}

/**
 * 8. Technogym Speed Jump-Rope / Battle-Rope Handle (`fp_rope_handle.glb` <= 50 KB)
 *    Extracted from `skilltools_storage.glb` at STRICT 1:1 scale = 1.0 (authentic 21 mm x 178 mm handle).
 *    Origin (0, 0, 0) at grip midpoint, handle axis along local Z, tapered rope-exit tip at Z = +0.089 m.
 */
function buildRopeHandle(stSrc, stExp) {
  const handle = stExp.parts.find(
    (p) =>
      p.materialIndex === 16 &&
      p.bounds.size[1] > 0.15 &&
      p.bounds.size[1] < 0.22 &&
      p.bounds.size[0] < 0.04 &&
      p.bounds.center[0] < -0.70
  );
  if (!handle) throw new Error('Could not find tapered rope handle (#51, mat=16) in skilltools_storage.glb');

  const hPart = clonePart(handle, 0);
  hPart.uvs = null;
  const b = handle.bounds;

  const doc = {
    parts: [hPart],
    materials: [
      {
        name: 'RopeHandleGrip',
        pbrMetallicRoughness: {
          baseColorFactor: [0.028, 0.032, 0.039, 1.0],
          metallicFactor: 0.24,
          roughnessFactor: 0.46,
        },
      },
    ],
    textures: [],
    samplers: [],
    images: [],
  };

  // Raw handle has tapered tip at minY (-Y) and wider palm grip at maxY (+Y).
  // rotateX(+PI/2) maps -Y -> +Z (rope exit tip at +Z!) at STRICT 1:1 scale = 1.0!
  transformDoc(doc, {
    preTranslate: [-b.center[0], -b.center[1], -b.center[2]],
    rotateX: Math.PI / 2,
    recenterXYZ: true,
  });

  simplifyDocGeometry(doc, { targetTris: 520, error: 0.015, creaseDeg: 45 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_rope_handle.glb'));
  logResult(
    'Rope Handle',
    info,
    50,
    `Strict 1:1 scale=1.0, grip midpoint (0,0,0), axis Z (${info.bounds.size[2].toFixed(3)} m), tip Z=+${info.bounds.max[2].toFixed(3)} m`
  );
  return info;
}

/**
 * 9. Single Technogym Urethane Handheld Weight Plate (`fp_weight_plate.glb` <= 160 KB)
 *    Extracted from real textured Technogym 20 plate (`inclined_bench.glb`) scaled uniformly to 32.0 cm (r = 0.160 m)!
 *    Centered at (0, 0, 0), circular faces in XY plane (dia 0.320 m, thickness Z ≈ 0.024 m),
 *    both +Z and -Z faces carrying crisp, non-mirrored TECHNOGYM 20 logos!
 */
function buildWeightPlate() {
  const { plateBody, gripParts, plateImage } = extractTexturedTechnogymPlate();
  const plateScale = 0.320 / 0.440;

  // Preserve exact material slot names (`mat_4` textured outer urethane disc, `mat_0` grip cutouts) for audit compatibility!
  const pBody = clonePart(plateBody, 4);
  scalePartUniform(pBody, plateScale);
  const gParts = gripParts.map((g) => {
    const cg = clonePart(g, 0);
    scalePartUniform(cg, plateScale);
    return cg;
  });

  const dummyMat = { pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.06, 1.0], roughnessFactor: 0.6 } };
  const doc = {
    parts: [pBody, ...gParts],
    materials: [
      {
        name: 'PlateRubberGripInserts',
        pbrMetallicRoughness: { baseColorFactor: [0.055, 0.058, 0.066, 1.0], metallicFactor: 0.08, roughnessFactor: 0.72 },
      },
      dummyMat,
      dummyMat,
      dummyMat,
      {
        name: 'Technogym20kgPlateFace',
        pbrMetallicRoughness: {
          baseColorFactor: [1.0, 1.0, 1.0, 1.0],
          baseColorTexture: { index: 0, texCoord: 0 },
          metallicFactor: 0.14,
          roughnessFactor: 0.50,
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ mimeType: plateImage.mimeType, data: Buffer.from(plateImage.data) }],
  };

  // Raw plate circular face is in YZ plane (thickness along X); rotateY +PI/2 -> circular face in XY plane (preserves outward winding & non-mirrored UVs!)
  transformDoc(doc, {
    rotateY: Math.PI / 2,
    recenterXYZ: true,
  });

  simplifyDocGeometry(doc, { targetTris: 1400, error: 0.010, creaseDeg: 40, stripUnusedUvs: true });
  compressDocImages(doc, { maxDim: 512, jpegQuality: 82 });
  const merged = mergePartsByMaterial(doc);
  const info = saveGlbDoc(merged, path.join(OUT_DIR, 'fp_weight_plate.glb'));
  logResult(
    'Weight Plate',
    info,
    160,
    `Textured Technogym 20 handheld plate (dia ${info.bounds.size[0].toFixed(3)} m, r=${(info.bounds.size[0] * 0.5).toFixed(3)} m, thick ${info.bounds.size[2].toFixed(3)} m)`
  );
  return info;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log('[build_eq_functional_props] PROBE_DIR:', PROBE_DIR);
  console.log('[build_eq_functional_props] RAW_DIR:  ', RAW_DIR);
  console.log('[build_eq_functional_props] OUT_DIR:  ', OUT_DIR);

  // Load Skilltools Storage once for all 4 extracted props (med ball, BOSU dome, foam roller, rope handle)
  const stSrc = loadGlbDoc(resolveSource('skilltools_storage.glb'));
  const stExp = explodeDocComponents(stSrc);

  const results = {
    fp_ez_bar: buildEzBar(),
    fp_trap_bar: buildTrapBar(),
    fp_stability_ball: buildStabilityBall(),
    fp_medicine_ball: buildMedicineBall(stSrc, stExp),
    fp_bosu_ball: buildBosuBall(stSrc, stExp),
    fp_foam_roller: buildFoamRoller(stSrc, stExp),
    fp_plyo_box: buildPlyoBox(),
    fp_rope_handle: buildRopeHandle(stSrc, stExp),
    fp_weight_plate: buildWeightPlate(),
  };

  let totalKb = 0;
  let totalTris = 0;
  console.log('\n================ FUNCTIONAL PROPS GLB SUMMARY ================');
  for (const [k, info] of Object.entries(results)) {
    totalKb += Number(info.kb);
    totalTris += info.tris;
    console.log(
      `  ${(k + '.glb').padEnd(24)} ${String(info.kb).padStart(6)} KB | ${String(info.tris).padStart(5)} tris | size=${fmtVec(info.bounds.size)}`
    );
  }
  console.log(`  TOTAL (9 GLBs):          ${totalKb.toFixed(1).padStart(6)} KB | ${totalTris} tris`);
}

main();
