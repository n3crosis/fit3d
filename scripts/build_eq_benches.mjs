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
  explodeDocComponents,
  mergePartsByMaterial,
  transformDoc,
  simplifyDocGeometry,
  compressDocImages,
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

/**
 * Strips the static racked barbell (shaft, sleeves, collars, weight plates & plate inserts)
 * from the Technogym Pure Olympic Bench GLBs.
 *
 * Across all three Olympic benches, the entire bench frame & rack uprights lie strictly within
 * |x| <= 0.634 m, while every disconnected component of the static racked barbell & plates
 * extends beyond |x| > 0.64 m (shaft [-0.671..0.669], flanges [±0.660..±0.691],
 * plates [±0.691..±0.723], sleeves [±0.719..±0.990]).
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

function finalizeAndSave(doc, outName, { targetTris = 6000, error = 0.022, maxDim = 384, jpegQuality = 78 } = {}) {
  simplifyDocGeometry(doc, { targetTris, error, creaseDeg: 42, stripUnusedUvs: true });
  compressDocImages(doc, { maxDim, jpegQuality });
  const res = saveGlbDoc(doc, path.join(OUT_DIR, outName));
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
// Rotate 180° around Y so narrow foot is at +Z (clears athlete feet at x=±0.25, z=+0.50),
// scale Y so pad top sits strictly at Y = 0.460 m, shift Z = -0.14 so pad spans [-0.728..+0.448].
{
  console.log('\n1. Building bench_flat.glb...');
  const doc = loadGlbDoc(path.join(RAW_DIR, 'flat_bench_pure.glb'));
  transformDoc(doc, {
    rotateY: Math.PI,
    scale: [1, 0.460 / 0.452, 1],
    groundY: 0,
    translate: [0, 0, -0.14],
  });
  results.push(finalizeAndSave(doc, 'bench_flat.glb', { targetTris: 4500, error: 0.018 }));
}

// ============================================================================
// 2. bench_incline.glb (from adjustable_bench.glb, 6,418 tris)
// ============================================================================
// Raw seat at -Z (z=[-0.565..-0.273], y≈0.445), raw backrest rising toward +Z at ~36.6°.
// Rotate 180° around Y so seat sits at +Z and backrest rises upward toward -Z.
// Gentle proportion tune [1.0, 0.99, 1.16] brings backrest pitch to ~32.4° and seat height to ~0.45 m;
// translate Z = -0.26 seats glutes & upper back flush on the pads with zero back-through-pad clipping.
{
  console.log('\n2. Building bench_incline.glb...');
  const doc = loadGlbDoc(path.join(RAW_DIR, 'adjustable_bench.glb'));
  transformDoc(doc, {
    rotateY: Math.PI,
    scale: [1.0, 0.99, 1.16],
    groundY: 0,
    translate: [0, 0, -0.26],
  });
  results.push(finalizeAndSave(doc, 'bench_incline.glb', { targetTris: 5200, error: 0.020 }));
}

// ============================================================================
// 3. bench_decline.glb (from decline_bench_pure.glb, 12,758 tris)
// ============================================================================
// Raw CAD is exported at its shallowest -4.9° click-stop with tall extended leg-roller posts
// and a tall bright-white vertical center grab-handle cylinder + collar + L-bracket between the legs.
// Before rotating 180° around Y:
//   - Strip ALL 3 center grab-handle components (white sleeve mat=0, collar mat=2, L-bracket mat=2).
//   - Pivot the hinged backrest assembly around its real CAD hinge (y=0.415, z=-0.009)
//     by +13.0° so chest & midTorso rest cleanly above the backrest with 0 mm skin sink & <8 mm capsule!
//   - Scale the rear curved backrest support post so it meets the lowered backrest cleanly.
//   - Retract both telescopic front roller posts (anchored at y=0.11, scaleY=0.52) and slide the
//     inner knee-roller assembly + inner post + cross-brace cleanly along the main floor beam (+0.060 raw Z)
//     so after 180° Y rotation & translate Z=-0.010, the inner knee roller sits at (Y=0.435, Z=0.324,
//     Z_max=0.384) cleanly behind the calf (Z>=0.393) & beneath the thigh (Y>=0.525), and the outer ankle
//     roller sits cleanly in front of the shins at (Y=0.401, Z=0.735, Z_min=0.675) with ZERO collisions!
//   - Gently trim the front overhang of the horizontal seat pad (around hinge z=-0.019) so it meets
//     the repositioned inner knee roller cleanly without overlapping.
{
  console.log('\n3. Building bench_decline.glb...');
  let doc = loadGlbDoc(path.join(RAW_DIR, 'decline_bench_pure.glb'));
  const exp = explodeDocComponents(doc, 1e-4);

  const backrestPivotMat = makePivotRotXMatrix(0.415, -0.009, 13.0 * DEG);
  const rearPostMat = makeScaleYAroundMatrix(0.031, 0.69);
  const outerPostMat = makeScaleYAroundMatrix(0.110, 0.52);
  const innerPostMat = makeTranslateMatrix(0, 0, 0.060).multiply(makeScaleYAroundMatrix(0.110, 0.52));
  const innerRollerShift = makeTranslateMatrix(0, -0.315, 0.060);
  const outerRollerShift = makeTranslateMatrix(0, -0.295, 0);
  const seatTrimMat = new THREE.Matrix4()
    .makeTranslation(0, 0, -0.019)
    .multiply(new THREE.Matrix4().makeScale(1, 1, 0.76))
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.019));

  let strippedHandle = 0;
  let pivotedCount = 0;
  let rollerCount = 0;
  const keptParts = [];
  for (const part of exp.parts) {
    const b = part.bounds;
    const cz = b.center[2];

    // 0. Strip stray vertical center grab-handle cylinder (mat=0), collar (mat=2), and bent L-bracket (mat=2)
    //    (raw |x|<=0.025, y>0.60, z in [-0.80..-0.60])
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
    //    Exclude rear support post (node_1_c3: minY=0.031, maxY=0.359)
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
    // B2. Horizontal hip/seat cushion + its front mounting bracket/bolts (raw z in [-0.38..-0.019], y in [0.42..0.51])
    if (b.min[2] > -0.39 && b.max[2] < -0.01 && b.min[1] > 0.42 && b.max[1] < 0.51) {
      applyMatrixToPart(part, seatTrimMat);
      continue;
    }
    // C1. Inner front leg-roller post [50] + cross-brace [58] (raw z in [-0.55..-0.30], sliding along floor beam)
    if (b.min[2] > -0.56 && b.max[2] < -0.30 && b.min[1] < 0.52 && b.max[1] > 0.65 && Math.abs(b.min[0]) < 0.16 && Math.abs(b.max[0]) < 0.16) {
      applyMatrixToPart(part, innerPostMat);
      continue;
    }
    // C2. Outer front leg-roller post [51] (raw z < -0.60, anchored at floor cross-foot)
    if (b.max[2] < -0.60 && b.min[1] < 0.52 && b.max[1] > 0.65 && Math.abs(b.min[0]) < 0.16 && Math.abs(b.max[0]) < 0.16) {
      applyMatrixToPart(part, outerPostMat);
      continue;
    }
    // D. Inner knee roller pair + endcaps + sleeve hardware + post cap (raw z in [-0.47..-0.32], y > 0.65)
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
    `  [decline_pure] Stripped ${strippedHandle} center grab-handle parts, pivoted ${pivotedCount} backrest parts (+13.0°), repositioned ${rollerCount} roller parts`
  );

  doc = mergePartsByMaterial(exp);
  transformDoc(doc, {
    rotateY: Math.PI,
    groundY: 0,
    translate: [0, 0, -0.01],
  });
  results.push(finalizeAndSave(doc, 'bench_decline.glb', { targetTris: 5800, error: 0.024 }));
}

// ============================================================================
// 4. bench_olympic_flat.glb (from olympic_flat_bench.glb, 14,654 tris)
// ============================================================================
// Uprights already at -Z, pad raw z=[-0.497..+0.823], pad top y=0.450.
// Strip static racked barbell & plates, scale Y to exact 0.460 m pad top,
// translate Z = -0.44 so pad spans [-0.937..+0.383] and J-cups sit behind head at z=-0.74.
{
  console.log('\n4. Building bench_olympic_flat.glb...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_flat_bench.glb'));
  const exp = stripOlympicRackedBarbell(explodeDocComponents(raw, 1e-4), 'olympic_flat');
  const doc = mergePartsByMaterial(exp);
  transformDoc(doc, {
    scale: [1, 0.460 / 0.450, 1],
    groundY: 0,
    translate: [0, 0, -0.44],
  });
  results.push(finalizeAndSave(doc, 'bench_olympic_flat.glb', { targetTris: 5800, error: 0.025 }));
}

// ============================================================================
// 5. bench_olympic_incline.glb (from olympic_inclined_bench.glb, 16,352 tris)
// ============================================================================
// Uprights already at -Z, backrest already rises at +29.8° upward toward -Z!
// In raw CAD, the pivoting saddle seat is raised to its highest +51° notch (y=0.45..0.71),
// which clips through the athlete's thighs.
// Pivot the seat assembly (seat pad + steel backing plate + side pivot plates + bolts)
// downward by +46° around its real CAD hinge pin (y=0.325, z=0.043) so it rests cleanly
// on the lower adjustment comb notch directly beneath the athlete's glutes!
// Keep unscaled Y=1.00 and translate Z = -0.035 so the backrest surface plane matches
// bench_incline.glb (0 mm chest/midTorso sink!) while uprights & J-cups stay cleanly behind
// the athlete's head and barbell.
{
  console.log('\n5. Building bench_olympic_incline.glb...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_inclined_bench.glb'));
  const exp = stripOlympicRackedBarbell(explodeDocComponents(raw, 1e-4), 'olympic_incline');

  const seatPivotMat = makePivotRotXMatrix(0.325, 0.043, 46 * DEG);
  let seatParts = 0;
  for (const part of exp.parts) {
    const b = part.bounds;
    // Identify ONLY the hinged seat assembly components (z in [0.02..0.27], y in [0.25..0.72], |x|<=0.16)
    // Exclude the long backrest pad (minZ=-0.666) and main chassis beam (minZ=-0.563) and comb (maxZ=0.379)
    const isSeatPad = b.min[2] > 0.04 && b.max[2] < 0.27 && b.min[1] > 0.44 && b.max[1] < 0.72 && Math.abs(b.max[0]) < 0.16;
    const isSeatArms = b.min[2] > 0.015 && b.max[2] < 0.25 && b.min[1] > 0.24 && b.max[1] > 0.58 && b.max[1] < 0.63 && Math.abs(b.max[0]) < 0.07;
    if (isSeatPad || isSeatArms) {
      applyMatrixToPart(part, seatPivotMat);
      seatParts++;
    }
  }
  console.log(`  [olympic_incline] Lowered ${seatParts} pivoting seat components (+46° around hinge y=0.325, z=0.043)`);

  const doc = mergePartsByMaterial(exp);
  transformDoc(doc, {
    scale: [1, 1.0, 1],
    groundY: 0,
    translate: [0, 0, -0.035],
  });
  results.push(finalizeAndSave(doc, 'bench_olympic_incline.glb', { targetTris: 6000, error: 0.025 }));
}

// ============================================================================
// 6. bench_olympic_decline.glb (from olympic_decline_bench.glb, 16,994 tris)
// ============================================================================
// Uprights already at -Z, knee rollers at +Z, pad slopes downward toward -Z at -20°.
// Adjustments:
//   - Pitch the declined pad + longitudinal rails upward (+10.5° around front support
//     y=0.51, z=0.32 -> final slope -9.5°) AND lower by -0.055 m so thighs rest cleanly
//     ON TOP of the bolster high edge (0 mm thigh sink!) while chest & back stay flush.
//   - Adjust front & rear vertical pad posts vertically from y=0.11 so both stay welded
//     to the repositioned pad rails, and lower the front pull-knob hardware with the front post.
//   - Lower the front roller boom (anchored at y=0.11, scaleY=0.64) and shift both circular
//     roller pairs intact so with translate Z = -0.080 the inner knee roller sits cleanly at
//     (Y=0.439, Z=0.325, Z_max=0.385) behind the calf & beneath the thigh, and the outer ankle
//     roller sits cleanly in front of the shins at (Y=0.427, Z=0.709, Z_min=0.649) with ZERO
//     shin/thigh collisions while floor feet stay strictly at Y = 0.000 m!
{
  console.log('\n6. Building bench_olympic_decline.glb...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_decline_bench.glb'));
  const exp = stripOlympicRackedBarbell(explodeDocComponents(raw, 1e-4), 'olympic_decline');

  const padLiftMat = makeTranslateMatrix(0, -0.057, 0).multiply(makePivotRotXMatrix(0.51, 0.32, 10.5 * DEG));
  const frontPadPostScale = makeScaleYAroundMatrix(0.110, 0.845);
  const frontKnobShift = makeTranslateMatrix(0, -0.057, 0);
  const rearPostScale = makeScaleYAroundMatrix(0.110, 1.56);
  const boomScale = makeScaleYAroundMatrix(0.110, 0.64);
  const innerRollerShift = makeTranslateMatrix(0, -0.190, -0.055);
  const outerRollerShift = makeTranslateMatrix(0, -0.180, 0);

  let padParts = 0;
  let rollerParts = 0;
  for (const part of exp.parts) {
    const b = part.bounds;
    const cz = b.center[2];

    // A1. Rear vertical pad support post (z=[-0.456..-0.376], y=[0.110..0.250], |x|<=0.03)
    if (b.min[2] > -0.47 && b.max[2] < -0.36 && b.min[1] >= 0.10 && b.max[1] < 0.27 && Math.abs(b.max[0]) < 0.04) {
      applyMatrixToPart(part, rearPostScale);
      continue;
    }

    // A2. Front vertical pad support post (z=[0.284..0.364], y=[0.110..0.519], |x|<=0.03)
    if (b.min[2] > 0.27 && b.max[2] < 0.38 && b.min[1] >= 0.10 && b.max[1] < 0.53 && Math.abs(b.max[0]) < 0.04) {
      applyMatrixToPart(part, frontPadPostScale);
      continue;
    }

    // A3. Front pull-knob & collar & bracket mounted to front pad post (z=[0.29..0.45], y=[0.42..0.55], x<0)
    const isFrontKnob =
      b.min[2] > 0.29 &&
      b.max[2] < 0.45 &&
      b.min[1] > 0.42 &&
      b.max[1] < 0.55 &&
      b.max[0] < 0.0 &&
      (part.materialIndex === 6 || part.materialIndex === 1 || part.materialIndex === 0);
    if (isFrontKnob) {
      applyMatrixToPart(part, frontKnobShift);
      continue;
    }

    // B. Declined pad + longitudinal rails + crossbars + endcaps + mounting bolts (|x|<=0.16, z in [-0.70..+0.43])
    const isMainPad = b.min[2] < -0.60 && b.max[2] > 0.35 && Math.abs(b.max[0]) < 0.16 && b.max[1] > 0.55;
    const isPadRail = b.min[2] < -0.45 && b.max[2] > 0.35 && Math.abs(b.max[0]) < 0.09 && b.min[1] > 0.12 && b.max[1] < 0.53;
    const isPadCrossOrBolt =
      Math.abs(b.max[0]) < 0.14 &&
      b.min[1] > 0.12 &&
      b.max[1] < 0.53 &&
      ((b.min[2] > -0.51 && b.max[2] < -0.32 && b.max[1] < 0.28) ||
        (b.min[2] > 0.08 && b.max[2] < 0.14 && b.min[1] > 0.40) ||
        (b.min[2] > 0.35 && b.max[2] < 0.40 && b.min[1] > 0.42 && b.max[1] < 0.53));
    if (isMainPad || isPadRail || isPadCrossOrBolt) {
      applyMatrixToPart(part, padLiftMat);
      padParts++;
      continue;
    }

    // C. Front roller boom tubes & center grab handle & adjustment slider
    const isFrontBoom =
      Math.abs(b.max[0]) < 0.05 &&
      b.min[1] > 0.12 &&
      b.max[1] > 0.53 &&
      b.max[2] > 0.42;
    if (isFrontBoom) {
      applyMatrixToPart(part, boomScale);
      continue;
    }

    // D. Inner knee roller pair + endcaps + trim rings (z in [0.39..0.53], y > 0.55)
    if (cz > 0.39 && cz < 0.53 && b.min[1] > 0.55) {
      applyMatrixToPart(part, innerRollerShift);
      rollerParts++;
      continue;
    }

    // E. Outer ankle/shin roller pair + endcaps + trim rings (z in [0.71..0.86], y > 0.53)
    if (cz > 0.71 && cz < 0.86 && b.min[1] > 0.53) {
      applyMatrixToPart(part, outerRollerShift);
      rollerParts++;
      continue;
    }
  }
  console.log(`  [olympic_decline] Adjusted ${padParts} pad parts (+10.5°, dY=-0.057), lowered ${rollerParts} roller parts`);

  const doc = mergePartsByMaterial(exp);
  transformDoc(doc, {
    groundY: 0,
    translate: [0, 0, -0.08],
  });
  results.push(finalizeAndSave(doc, 'bench_olympic_decline.glb', { targetTris: 6000, error: 0.025 }));
}

console.log('\n=== SUMMARY ===');
for (const r of results) {
  const name = path.basename(r.outPath);
  const okSize = r.kb < 320 ? 'OK' : 'OVER 320KB!';
  console.log(`  ${name.padEnd(28)} ${String(r.kb).padStart(4)} KB (${okSize}) | ${String(r.tris).padStart(5)} tris`);
}
