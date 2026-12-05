#!/usr/bin/env node
/**
 * Builds the optimized Technogym Floor Exercise Mat GLB (`public/models/equipment/floor_mat.glb`)
 * from the official Drive Technogym Yoga Mat asset (`yoga_mat.glb`, 634 tris).
 *
 * Processing steps:
 *   1. Load raw `yoga_mat.glb` via `loadGlbDoc`
 *   2. Scale X/Z to ~0.84 m wide x ~1.94 m long (preserving 6 mm thickness in Y)
 *   3. Bake exact grounding: `recenterXZ: true`, `topY: 0.000`, `translate: [0, 0, 0.02]`
 *      so the top surface sits strictly at Y = 0.000 m (Y = -0.006..0.000 m) for 0.00 mm penetration
 *   4. Compress embedded textures (`maxDim: 384`, `jpegQuality: 80`) to stay < 100 KB with crisp logo
 *   5. Save clean standard glTF 2.0 binary to `public/models/equipment/floor_mat.glb`
 */

import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadGlbDoc,
  computeDocBounds,
  transformDoc,
  compressDocImages,
  saveGlbDoc,
} from './glb_toolkit.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_RAW_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';
const RAW_DIR = process.env.DRIVE_RAW_DIR || DEFAULT_RAW_DIR;
const INPUT_PATH = path.join(RAW_DIR, 'yoga_mat.glb');
const OUTPUT_PATH = path.join(ROOT_DIR, 'public/models/equipment/floor_mat.glb');

const TARGET_WIDTH_X = 0.84;
const TARGET_LENGTH_Z = 1.94;

function fmtVec(arr) {
  return `[${arr.map((n) => Number(n).toFixed(4)).join(', ')}]`;
}

function main() {
  const doc = loadGlbDoc(INPUT_PATH);
  const rawBounds = computeDocBounds(doc);

  const scaleX = TARGET_WIDTH_X / rawBounds.size[0];
  const scaleZ = TARGET_LENGTH_Z / rawBounds.size[2];

  transformDoc(doc, {
    scale: [scaleX, 1.0, scaleZ],
    recenterXZ: true,
    topY: 0.0,
    translate: [0, 0, 0.02],
  });

  compressDocImages(doc, { maxDim: 384, jpegQuality: 80 });

  const info = saveGlbDoc(doc, OUTPUT_PATH);

  console.log('[build_eq_floor_mat] Built:', info.outPath);
  console.log(`  Size:   ${info.kb} KB`);
  console.log(`  Tris:   ${info.tris}`);
  console.log(`  Parts:  ${info.parts}`);
  console.log(`  Images: ${info.images}`);
  console.log(`  Bounds min:    ${fmtVec(info.bounds.min)}`);
  console.log(`  Bounds max:    ${fmtVec(info.bounds.max)}`);
  console.log(`  Bounds size:   ${fmtVec(info.bounds.size)}`);
  console.log(`  Bounds center: ${fmtVec(info.bounds.center)}`);

  if (info.kb >= 100) {
    throw new Error(`Expected output < 100 KB, got ${info.kb} KB`);
  }
  if (Math.abs(info.bounds.max[1]) > 1e-5) {
    throw new Error(`Expected topY === 0.000 m, got ${info.bounds.max[1]}`);
  }
}

main();
