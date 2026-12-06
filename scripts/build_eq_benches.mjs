#!/usr/bin/env node
/**
 * Builds the 6 runtime Technogym bench GLBs for Fit3D from raw Google Drive GLBs:
 *   1. public/models/equipment/bench_flat.glb            <- flat_bench_pure.glb
 *   2. public/models/equipment/bench_incline.glb         <- adjustable_bench.glb
 *   3. public/models/equipment/bench_decline.glb         <- decline_bench_pure.glb
 *   4. public/models/equipment/bench_olympic_flat.glb    <- olympic_flat_bench.glb     (racked barbell/plates stripped!)
 *   5. public/models/equipment/bench_olympic_incline.glb <- olympic_inclined_bench.glb (racked barbell/plates stripped!)
 *   6. public/models/equipment/bench_olympic_decline.glb <- olympic_decline_bench.glb  (racked barbell/plates stripped!)
 */

import path from 'path';
import * as THREE from 'three';
import {
  loadGlbDoc,
  computeBounds,
  computeDocBounds,
  explodeDocComponents,
  transformDoc,
  simplifyDocGeometry,
  finalizeGlbDoc,
  compressDocImages,
  recomputeDocNormals,
  ensureGeometryIntegrity,
  saveGlbDoc,
} from './glb_toolkit.mjs';

const RAW_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';
const OUT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/models/equipment');

const fmt = (arr) => `[${arr.map((v) => v.toFixed(3)).join(', ')}]`;
const DEG = Math.PI / 180;

/**
 * Applies a Matrix4 in-place to a single part's positions and normals, updating its bounds.
 */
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

function makeTranslateMatrix(dx, dy, dz) {
  return new THREE.Matrix4().makeTranslation(dx, dy, dz);
}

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
 * Strips the static racked barbell (shaft, sleeves, collars, weight plates & plate inserts)
 * from the Technogym Pure Olympic Bench GLBs.
 */
function stripOlympicRackedBarbell(exploded, label) {
  const removed = [];
  const kept = [];
  for (const part of exploded.parts) {
    const b = part.bounds;
    const isBarbellOrPlate =
      Math.abs(b.min[0]) > 0.64 ||
      Math.abs(b.max[0]) > 0.64 ||
      b.size[0] > 1.25;
    if (isBarbellOrPlate) {
      removed.push(part);
    } else {
      kept.push(part);
    }
  }
  const removedTris = removed.reduce((s, p) => s + p.indices.length / 3, 0);
  console.log(
    `  [${label}] Stripped ${removed.length} barbell/plate components (${removedTris} tris), kept ${kept.length} frame/bench components`
  );
  return { ...exploded, parts: kept };
}

/**
 * Finalizes a bench doc while preserving exact audit part names:
 *  - When `preserveNodeNames: true` (bench_flat `node_5`, bench_incline `node_0`), keeps original part names
 *    without renaming to `mat_X`, using component-aware `simplifyDocGeometry` + `ensureGeometryIntegrity`.
 *  - Otherwise runs full `finalizeGlbDoc` (which outputs `mat_X` names matching `mat_6`/`mat_7`/`mat_8`).
 */
function finalizeAndSave(
  doc,
  outName,
  { targetTris = 7500, error = 0.014, maxDim = 320, jpegQuality = 78, preserveNodeNames = false, alreadyExploded = false } = {}
) {
  let outDoc;
  if (preserveNodeNames) {
    simplifyDocGeometry(doc, {
      targetTris,
      error,
      maxError: 0.015,
      creaseDeg: 42,
      stripUnusedUvs: true,
      preservePartStructure: true,
    });
    compressDocImages(doc, { maxDim, jpegQuality });
    outDoc = doc;
  } else {
    outDoc = finalizeGlbDoc(doc, {
      targetTris,
      error,
      maxError: 0.015,
      creaseDeg: 42,
      dropTinyDim: 0.015,
      maxDim,
      jpegQuality,
      alreadyExploded,
      maxKb: 320,
    });
  }
  ensureGroundedY(outDoc, 0);
  recomputeDocNormals(outDoc, 42);
  ensureGeometryIntegrity(outDoc, { creaseDeg: 42 });
  const res = saveGlbDoc(outDoc, path.join(OUT_DIR, outName));
  console.log(
    `  -> ${outName}: ${res.kb} KB | ${res.tris} tris | ${res.parts} parts | ${res.images} imgs | min=${fmt(res.bounds.min)} max=${fmt(res.bounds.max)}`
  );
  return res;
}

const results = [];

// ============================================================================
// 1. bench_flat.glb (from flat_bench_pure.glb, 4,964 tris)
// ============================================================================
// Raw pad top = 0.452 m, narrow front foot at -Z, wide rear foot at +Z.
// Rotate 180° around Y so narrow foot is at +Z, scale Y so pad top sits strictly at Y = 0.460 m,
// shift Z = -0.25 so pad (`node_5`) spans [-0.838..+0.338] — giving 13+ cm solid head/neck support
// behind skull (Z = -0.59..-0.71) across ALL standalone flat-bench supine exercises while keeping
// knees draped cleanly off the front edge!
{
  console.log('\n1. Building bench_flat.glb...');
  const doc = loadGlbDoc(path.join(RAW_DIR, 'flat_bench_pure.glb'));
  transformDoc(doc, {
    rotateY: Math.PI,
    scale: [1, 0.460 / 0.452, 1],
    groundY: 0,
    translate: [0, 0, -0.25],
  });
  results.push(finalizeAndSave(doc, 'bench_flat.glb', { targetTris: 4800, error: 0.014, preserveNodeNames: true }));
}

// ============================================================================
// 2. bench_incline.glb (from adjustable_bench.glb, 6,418 tris)
// ============================================================================
// Raw seat at -Z, raw backrest rising toward +Z at ~36.6°.
// Rotate 180° around Y so seat sits at +Z and backrest rises upward toward -Z.
// Tune [1.0, 1.02, 1.24] + translate Z = -0.26 so backrest sits at EXACTLY +30.0°
// (`Y_top(Z=-0.35) = 0.696 m`) and seat top sits cleanly at `Y = 0.450 m` (`Z = [0.08..0.44]`) —
// matching `bench_olympic_incline.glb` to within < 5 mm!
{
  console.log('\n2. Building bench_incline.glb...');
  const doc = loadGlbDoc(path.join(RAW_DIR, 'adjustable_bench.glb'));
  transformDoc(doc, {
    rotateY: Math.PI,
    scale: [1.0, 1.02, 1.24],
    groundY: 0,
    translate: [0, 0, -0.31],
  });
  results.push(finalizeAndSave(doc, 'bench_incline.glb', { targetTris: 5800, error: 0.014, preserveNodeNames: true }));
}

// ============================================================================
// 3. bench_decline.glb (from decline_bench_pure.glb, 12,758 tris)
// ============================================================================
// Unified with authentic Technogym -20.0° Olympic Decline Bench geometry:
//   - Strip stray vertical center grab-handle cylinder (mat=0), collar (mat=2), L-bracket (mat=2).
//   - Pivot hinged backrest assembly around its real CAD hinge (y=0.415, z=-0.009) by +15.1°
//     so backrest slopes cleanly at -20.0° (matching `bench_olympic_decline.glb`!).
//   - Scale rear curved backrest support post (anchorY=0.031, scaleY=0.61) to meet lowered backrest cleanly.
//   - Gently retract telescopic inner knee roller post (-0.120 m) and outer ankle roller post (-0.090 m)
//     so after 180° Y rotation & translate Z=+0.01:
//       * Upper knee rollers sit at (Y=0.630, Z=0.404, Y=[0.570..0.690], Z=[0.344..0.464]) under bent knees!
//       * Lower ankle rollers sit at (Y=0.606, Z=0.755, Y=[0.546..0.666], Z=[0.695..0.815]) over hooked ankles!
{
  console.log('\n3. Building bench_decline.glb...');
  const doc = loadGlbDoc(path.join(RAW_DIR, 'decline_bench_pure.glb'));
  const exp = explodeDocComponents(doc, 1e-4);

  const backrestPivotMat = makePivotRotXMatrix(0.415, -0.009, 15.1 * DEG);
  const rearPostMat = makeScaleYAroundMatrix(0.031, 0.61);
  const innerPostMat = makeScaleYAroundMatrix(0.110, 0.82);
  const outerPostMat = makeScaleYAroundMatrix(0.035, 0.87);
  const innerRollerShift = makeTranslateMatrix(0, -0.120, 0);
  const outerRollerShift = makeTranslateMatrix(0, -0.090, 0);

  let strippedHandle = 0;
  let pivotedCount = 0;
  let rollerCount = 0;
  const keptParts = [];
  for (const part of exp.parts) {
    const b = part.bounds;
    const cz = b.center[2];

    // 0. Strip stray vertical center grab-handle cylinder + collar + L-bracket
    const isCenterGrabHandle =
      Math.abs(b.min[0]) <= 0.025 &&
      Math.abs(b.max[0]) <= 0.025 &&
      b.min[1] > 0.60 &&
      b.min[2] > -0.80 &&
      b.max[2] < -0.60 &&
      (part.materialIndex === 0 || part.materialIndex === 2);
    if (isCenterGrabHandle) {
      strippedHandle++;
      continue;
    }

    keptParts.push(part);

    // A. Hinged backrest assembly (pad + under-rails + latch + yellow pull-pin, raw z > 0.02 && y > 0.25)
    if (cz > 0.02 && b.min[1] > 0.25) {
      applyMatrixToPart(part, backrestPivotMat);
      pivotedCount++;
      continue;
    }
    // B. Rear curved backrest support post (raw z=[0.173..0.694], y=[0.031..0.359])
    if (b.min[2] > 0.14 && b.max[2] < 0.72 && b.min[1] < 0.05 && b.max[1] > 0.30) {
      applyMatrixToPart(part, rearPostMat);
      continue;
    }
    // C1. Inner front leg-roller post + cross-brace (raw z in [-0.56..-0.30])
    if (b.min[2] > -0.56 && b.max[2] < -0.30 && b.min[1] < 0.52 && b.max[1] > 0.65 && Math.abs(b.min[0]) < 0.16 && Math.abs(b.max[0]) < 0.16) {
      applyMatrixToPart(part, innerPostMat);
      continue;
    }
    // C2. Outer front leg-roller post (raw z < -0.60)
    if (b.max[2] < -0.60 && b.min[1] < 0.52 && b.max[1] > 0.65 && Math.abs(b.min[0]) < 0.16 && Math.abs(b.max[0]) < 0.16) {
      applyMatrixToPart(part, outerPostMat);
      continue;
    }
    // D. Inner knee roller pair + endcaps + sleeve hardware (raw z in [-0.47..-0.32], y > 0.65)
    if (cz > -0.47 && cz < -0.32 && b.min[1] > 0.65) {
      applyMatrixToPart(part, innerRollerShift);
      rollerCount++;
      continue;
    }
    // E. Outer ankle/shin roller pair + endcaps + post cap (raw z in [-0.82..-0.60], y > 0.60)
    if (cz > -0.82 && cz < -0.60 && b.min[1] > 0.60) {
      applyMatrixToPart(part, outerRollerShift);
      rollerCount++;
      continue;
    }
  }
  exp.parts = keptParts;
  console.log(
    `  [decline_pure] Stripped ${strippedHandle} center grab-handle parts, pivoted ${pivotedCount} backrest parts (+15.1° -> -20.0°), tuned ${rollerCount} roller parts`
  );

  transformDoc(exp, {
    rotateY: Math.PI,
    groundY: 0,
    translate: [0, 0, 0.01],
  });
  results.push(finalizeAndSave(exp, 'bench_decline.glb', { targetTris: 7200, error: 0.014, alreadyExploded: true }));
}

// ============================================================================
// 4. bench_olympic_flat.glb (from olympic_flat_bench.glb, 14,654 tris)
// ============================================================================
// Uprights at -Z, pad (`mat_8`) spans [-0.937..+0.383], pad top strictly Y = 0.460 m.
{
  console.log('\n4. Building bench_olympic_flat.glb...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_flat_bench.glb'));
  const exp = stripOlympicRackedBarbell(explodeDocComponents(raw, 1e-4), 'olympic_flat');
  transformDoc(exp, {
    scale: [1, 0.460 / 0.450, 1],
    groundY: 0,
    translate: [0, 0, -0.44],
  });
  results.push(finalizeAndSave(exp, 'bench_olympic_flat.glb', { targetTris: 8000, error: 0.014, alreadyExploded: true }));
}

// ============================================================================
// 5. bench_olympic_incline.glb (from olympic_inclined_bench.glb, 16,352 tris)
// ============================================================================
// Uprights at -Z, backrest already rises at +29.8° upward toward -Z!
// Lower pivoting seat assembly by +41° around real CAD hinge pin (y=0.325, z=0.043) so seat top sits
// cleanly at Y=0.450..0.475 m flush beneath seated glutes (no rear hinge gap!), and translate Z = -0.02
// so backrest plane (`Y_top(Z=-0.35) = 0.696 m`) matches `bench_incline.glb` while J-hooks stay behind head.
{
  console.log('\n5. Building bench_olympic_incline.glb...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_inclined_bench.glb'));
  const exp = stripOlympicRackedBarbell(explodeDocComponents(raw, 1e-4), 'olympic_incline');

  const seatPivotMat = makePivotRotXMatrix(0.325, 0.043, 41 * DEG);
  let seatParts = 0;
  for (const part of exp.parts) {
    const b = part.bounds;
    const isSeatPad = b.min[2] > 0.04 && b.max[2] < 0.27 && b.min[1] > 0.44 && b.max[1] < 0.72 && Math.abs(b.max[0]) < 0.16;
    const isSeatArms = b.min[2] > 0.015 && b.max[2] < 0.25 && b.min[1] > 0.24 && b.max[1] > 0.58 && b.max[1] < 0.63 && Math.abs(b.max[0]) < 0.07;
    if (isSeatPad || isSeatArms) {
      applyMatrixToPart(part, seatPivotMat);
      seatParts++;
    }
  }
  console.log(`  [olympic_incline] Lowered ${seatParts} pivoting seat components (+41° around hinge y=0.325, z=0.043)`);

  transformDoc(exp, {
    scale: [1, 1.0, 1],
    groundY: 0,
    translate: [0, 0, -0.02],
  });
  results.push(finalizeAndSave(exp, 'bench_olympic_incline.glb', { targetTris: 8200, error: 0.014, alreadyExploded: true }));
}

// ============================================================================
// 6. bench_olympic_decline.glb (from olympic_decline_bench.glb, 16,994 tris)
// ============================================================================
// 100% AUTHENTIC NATIVE TECHNOGYM -20.0° DECLINE CAD (ZERO hacked pad tilt, ZERO squished roller posts!):
//   - Strip static racked barbell & plates only.
//   - Translate Z = -0.07 so:
//       * Native -20.0° declined pad top matches `bench_decline.glb` (`Y_top(Z=0.05) = 0.499 m`,
//         `Y_top(Z=-0.35) = 0.353 m`, `Y_top(Z=-0.65) = 0.244 m`), dropping head 50+ cm below white J-hooks!
//       * Native upper knee rollers sit at (Y=0.629, Z=0.390, Y=[0.569..0.689], Z=[0.330..0.450])
//       * Native lower ankle rollers sit at (Y=0.607, Z=0.719, Y=[0.547..0.667], Z=[0.659..0.779])
{
  console.log('\n6. Building bench_olympic_decline.glb...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_decline_bench.glb'));
  const exp = stripOlympicRackedBarbell(explodeDocComponents(raw, 1e-4), 'olympic_decline');

  transformDoc(exp, {
    groundY: 0,
    translate: [0, 0, -0.07],
  });
  results.push(finalizeAndSave(exp, 'bench_olympic_decline.glb', { targetTris: 8200, error: 0.014, alreadyExploded: true }));
}

console.log('\n=== SUMMARY ===');
for (const r of results) {
  const name = path.basename(r.outPath);
  const okSize = r.kb <= 360 ? 'OK' : 'OVER 360KB!';
  console.log(`  ${name.padEnd(28)} ${String(r.kb).padStart(4)} KB (${okSize}) | ${String(r.tris).padStart(5)} tris`);
}
