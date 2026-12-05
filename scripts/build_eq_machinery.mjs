#!/usr/bin/env node
/**
 * Machinery & Racks Drive GLB Processing Pipeline (with Real Split Moving Parts!)
 *
 * Processes official Technogym glTF 2.0 `.glb` models from Google Drive into
 * studio-calibrated, floor-grounded, web-optimized `.glb` assets under
 * `public/models/equipment/`:
 *
 *   1. dip_station.glb            <- leg_raise_dip.glb (handles at X=±0.30, Y=1.08, Z=+0.08)
 *   2. pullup_rig.glb             <- olympic_half_rack.glb (stripped bar/plates/dip-arms; bar at Y=2.18, Z=+0.16)
 *   3. squat_rack.glb             <- squat_rack.glb (stripped static barbell/plates/sleeves; open front +Z)
 *   4. leg_extension_frame.glb    <- leg_extension_pure.glb (static chassis, seat, backrest, handles)
 *      leg_extension_arm.glb      <- leg_extension_pure.glb (pivoting yellow cam arm + ankle roller + horn + plate, origin at cam pivot!)
 *   5. leg_curl_frame.glb         <- prone_leg_curl_sel900.glb (mirrored so weight stack sits on far -X side!)
 *      leg_curl_arm.glb           <- prone_leg_curl_sel900.glb (pivoting lever arm + ankle roller, origin at cam pivot!)
 *   6. leg_press_frame.glb        <- linear_leg_press_pure.glb (reclined seat/backrest + twin 45° chrome guide rails)
 *      leg_press_sled.glb         <- linear_leg_press_pure.glb (sliding yellow 45° footplate sled + horns + plates, origin at rest rail anchor!)
 */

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
  computeBounds,
  computeDocBounds,
} from './glb_toolkit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public/models/equipment');
const RAW_DIR =
  process.env.DRIVE_RAW_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5bb05488-3e6b-438d-aa45-c30c83dd90c9/scratch/drive_raw';

const fmt = (n) => Number(n.toFixed(4));
const fmtArr = (a) => `[${a.map((x) => x.toFixed(3)).join(', ')}]`;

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
function transformPoint(pt, { preTranslate = [0, 0, 0], rotateY = 0, scale = 1, mirrorX = false, translate = [0, 0, 0] }) {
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
 * Component-aware simplification BEFORE merging by material:
 *   1. Drops microscopic hidden CAD fasteners/bolts (maxDim < `dropTinyDim`) that waste thousands of tris.
 *   2. Preserves ALL low-poly structural beams, tubes & rails (`tris <= protectTris`) 100% intact so
 *      Meshopt NEVER deletes thin structural columns!
 *   3. Simplifies ONLY dense individual components (`tris > protectTris`) proportionally to hit `targetTris`,
 *      then merges by material for minimal draw calls and compresses embedded textures.
 */
function finalizeAndSave(
  doc,
  filename,
  {
    targetTris = 7000,
    protectTris = 260,
    protectMinDim = 0.16,
    dropTinyDim = 0.032,
    error = 0.022,
    maxDim = 256,
    jpegQuality = 75,
    creaseDeg = 50,
    alreadyExploded = false,
  } = {}
) {
  const work = alreadyExploded ? doc : explodeDocComponents(doc, 2e-4);

  const hasTexture = (mat) =>
    Boolean(
      mat?.pbrMetallicRoughness?.baseColorTexture ||
        mat?.pbrMetallicRoughness?.metallicRoughnessTexture ||
        mat?.normalTexture ||
        mat?.occlusionTexture ||
        mat?.emissiveTexture
    );

  // 1. Strip microscopic invisible CAD nuts/bolts/washers (never touch textured decals/logos or forceProtect parts)
  const kept = [];
  for (const part of work.parts) {
    const mat = work.materials[part.materialIndex];
    const isTex = hasTexture(mat);
    const maxExtent = Math.max(part.bounds.size[0], part.bounds.size[1], part.bounds.size[2]);
    const tris = part.indices.length / 3;
    if (!part.forceProtect && !isTex && dropTinyDim > 0 && maxExtent < dropTinyDim && tris >= 16) {
      continue;
    }
    if (!isTex) part.uvs = null;
    kept.push(part);
  }

  // 2. Protect real structural columns/tubes/rails (`maxExtent >= protectMinDim && tris <= protectTris`)
  //    so Meshopt NEVER deletes thin structural steel beams! Everything else is eligible for simplification.
  const protectedParts = [];
  const simplifiableParts = [];
  let protectedTriCount = 0;
  let simplifiableTriCount = 0;
  for (const p of kept) {
    const t = p.indices.length / 3;
    const maxExtent = Math.max(p.bounds.size[0], p.bounds.size[1], p.bounds.size[2]);
    if (p.forceProtect || (t <= protectTris && maxExtent >= protectMinDim)) {
      protectedParts.push(p);
      protectedTriCount += t;
    } else {
      simplifiableParts.push(p);
      simplifiableTriCount += t;
    }
  }

  // 3. Merge simplifiable parts by material before simplifying so small 50-150 tri collars/brackets
  //    don't each get clamped to the 80-tri per-part minimum floor!
  const denseBudget = Math.max(350, targetTris - protectedTriCount);
  let simplifiedDenseParts = simplifiableParts;
  if (simplifiableParts.length > 0 && simplifiableTriCount > denseBudget) {
    const denseDoc = mergePartsByMaterial({ ...work, parts: simplifiableParts });
    simplifyDocGeometry(denseDoc, {
      targetTris: denseBudget,
      error,
      creaseDeg,
      stripUnusedUvs: true,
    });
    simplifiedDenseParts = denseDoc.parts;
  }

  const combined = { ...work, parts: [...protectedParts, ...simplifiedDenseParts] };
  const merged = mergePartsByMaterial(combined);
  compressDocImages(merged, { maxDim, jpegQuality });
  const outPath = path.join(OUT_DIR, filename);
  const res = saveGlbDoc(merged, outPath);
  console.log(
    `  SAVED ${filename.padEnd(26)} | ${String(res.kb).padStart(4)} KB | ${String(res.tris).padStart(5)} tris | ${res.parts} mats | ${res.images} imgs | min=${fmtArr(res.bounds.min)} max=${fmtArr(res.bounds.max)}`
  );
  return res;
}

// ============================================================================
// 1. DIP STATION (`dip_station.glb` <- `leg_raise_dip.glb`)
// ============================================================================
function buildDipStationAsset() {
  console.log('\n[1/6] Building dip_station.glb from leg_raise_dip.glb ...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'leg_raise_dip.glb'));

  // Outer parallel dip handles (`node_0_c12/c13`) at Z_raw = 0.50 (5 cm behind front end-cap 0.55):
  //   X_raw = ±0.348, Y_raw = 1.295
  // Target Chest Dip (0009) locked hand anchors: X = ±0.300, Y = 1.080, Z = +0.080
  // Gives >= 7 cm daylight clearance between athlete's rear toes (Z = -0.596) and backrest/rear crossbar!
  const sx = 0.300 / 0.348; // 0.8621
  const sy = 1.080 / 1.295; // 0.8340
  const sz = 1.02;
  const dz = 0.080 - 0.50 * sz; // -0.4300

  transformDoc(raw, {
    scale: [sx, sy, sz],
    groundY: 0,
    translate: [0, 0, dz],
  });

  const handleCheck = transformPoint([0.348, 1.295, 0.50], { scale: [sx, sy, sz], translate: [0, 0, dz] });
  console.log(`  Verified dip handle anchor (+X): ${fmtArr(handleCheck)} (target [0.300, 1.080, 0.080])`);
  // protectTris=1600 keeps BOTH the 336-tri dip handle bars AND 1472-tri longitudinal U-base floor rails
  // 100% intact while still simplifying the 2604-tri step plates & small endcaps nicely (< 300 KB).
  return finalizeAndSave(raw, 'dip_station.glb', {
    targetTris: 8800,
    protectTris: 1600,
    dropTinyDim: 0.015,
    error: 0.02,
    maxDim: 256,
    jpegQuality: 76,
  });
}

// ============================================================================
// 2. PULL-UP RIG (`pullup_rig.glb` <- `olympic_half_rack.glb`, stripped!)
// ============================================================================
function buildPullUpRigAsset() {
  console.log('\n[2/6] Building pullup_rig.glb from olympic_half_rack.glb ...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'olympic_half_rack.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const kept = exp.parts.filter((p) => {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1];
    // 1. Strip static racked Olympic barbell plates (`mat 4`, `mat 5`)
    if (p.materialIndex === 4 || p.materialIndex === 5) return false;
    // 2. Strip static barbell shaft (`node_7_c1`: spans X > 0.8 at Y~1.78)
    if (p.materialIndex === 7 && b.size[0] > 0.8) return false;
    // 3. Strip static barbell sleeves & collars (`|cx| > 0.65` and `cy > 1.50`)
    if (Math.abs(cx) > 0.65 && cy > 1.50) return false;
    // 4. Strip J-cups sticking out in front of main uprights around barbell height (`Y in [1.65, 1.98]`, `maxZ > 0.004`)
    if (cy > 1.65 && cy < 1.98 && b.max[2] > 0.004) return false;
    // 5. Strip protruding front dip attachments & spotter arms (`maxZ > 0.04` and `Y in [0.55, 1.05]`)
    if (b.max[2] > 0.04 && cy > 0.55 && cy < 1.05) return false;
    // Strip front spotter/dip mounting collars wrapping front upright at Y in [0.60, 0.90]
    if (b.max[2] > 0.005 && cy > 0.60 && cy < 0.90) return false;
    return true;
  });

  console.log(`  Kept ${kept.length}/${exp.parts.length} components (stripped static barbell, plates, J-cups, front dip/spotter arms)`);
  const cleanDoc = cloneDoc(raw, kept);

  // Pull-up bar (`node_2_c88`) at X = ±0.35: avgY = 2.306, avgZ = -0.072
  // Target locked hand anchors for Pull-Up (0652) & Hanging Leg Raise (0472): Y = 2.180, Z = +0.160
  const s = 2.180 / 2.306; // 0.94536
  const dz = 0.160 - (-0.072 * s); // +0.2281

  transformDoc(cleanDoc, {
    scale: s,
    groundY: 0,
    translate: [0, 0, dz],
  });

  // Elevate the upper horizontal crossbeam (`mat_1`, originally Y=[2.151,2.226], Z=[-0.118,-0.071])
  // plus its side gusset plates & bolts upward by +0.270m to Y=[2.421,2.496] so the athlete's head
  // during peak Pull-Up / Chin-Up (0652 / 1326 p=0.5, head center [0, 2.166, -0.191], r=0.092) has
  // >= +155mm clearance, while keeping the front pull-up bar strictly locked at Y=2.180, Z=+0.160!
  const crossbeamRaiseY = 0.270;
  let raisedCount = 0;
  for (const p of cleanDoc.parts) {
    const b = p.bounds;
    const isUpperCrossbeamAssembly =
      b.min[1] > 2.14 &&
      b.max[1] < 2.24 &&
      b.min[2] > -0.17 &&
      b.max[2] < -0.02 &&
      (p.materialIndex === 1 || p.materialIndex === 0);
    if (isUpperCrossbeamAssembly) {
      const pos = p.positions;
      for (let i = 1; i < pos.length; i += 3) pos[i] += crossbeamRaiseY;
      p.bounds = computeBounds(pos);
      if (p.materialIndex === 1) p.forceProtect = true;
      raisedCount++;
    }
  }
  // Connect the elevated crossbeam cleanly back to the left & right side rails, anchor the
  // rear of the two neutral-grip handles up to the elevated crossbeam, and anchor the outer
  // ends of the curved front pull-up bar solidly into the main front vertical uprights.
  cleanDoc.parts.push(
    makeBoxPart([-0.577, 2.220, -0.150], [-0.529, 2.496, -0.040], 1, 'pullup_riser_R'),
    makeBoxPart([0.529, 2.220, -0.150], [0.577, 2.496, -0.040], 1, 'pullup_riser_L'),
    makeCylinderPart([-0.235, 2.192, -0.087], [-0.235, 2.430, -0.087], 0.017, 2, 'pullup_hanger_R'),
    makeCylinderPart([0.238, 2.192, -0.087], [0.238, 2.430, -0.087], 0.017, 2, 'pullup_hanger_L'),
    makeCylinderPart([-0.535, 2.158, 0.160], [-0.480, 2.158, 0.160], 0.014, 2, 'pullup_bar_stub_R'),
    makeCylinderPart([0.480, 2.158, 0.160], [0.535, 2.158, 0.160], 0.014, 2, 'pullup_bar_stub_L')
  );
  console.log(`  Elevated ${raisedCount} upper crossbeam parts by +${crossbeamRaiseY.toFixed(3)}m + added 6 structural connectors`);

  const barCheck = transformPoint([0.36, 2.306, -0.072], { scale: s, translate: [0, 0, dz] });
  console.log(`  Verified pull-up bar grip (+X): ${fmtArr(barCheck)} (target [0.340, 2.180, 0.160])`);
  return finalizeAndSave(cleanDoc, 'pullup_rig.glb', {
    targetTris: 6300,
    protectTris: 180,
    dropTinyDim: 0.036,
    error: 0.025,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
  });
}

// ============================================================================
// 3. SQUAT RACK (`squat_rack.glb` <- `squat_rack.glb`, stripped static barbell!)
// ============================================================================
function buildSquatRackAsset() {
  console.log('\n[3/6] Building squat_rack.glb from squat_rack.glb ...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'squat_rack.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const kept = exp.parts.filter((p) => {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1];
    // Strip static weight plates (mat 5) and barbell shaft (mat 6)
    if (p.materialIndex === 5 || p.materialIndex === 6) return false;
    // Strip barbell sleeves, collars & plate inserts in mat 2 around Y=1.81 (`|cx| > 0.64 && cy > 1.65`)
    if (Math.abs(cx) > 0.64 && cy > 1.65) return false;
    return true;
  });

  console.log(`  Kept ${kept.length}/${exp.parts.length} components (100% static barbell + plates + sleeves stripped)`);
  const cleanDoc = cloneDoc(raw, kept);

  const sx = 1.08;
  const dz = -0.58;
  transformDoc(cleanDoc, {
    preTranslate: [-0.002, 0, 0],
    scale: [sx, 1.0, 1.0],
    groundY: 0,
    translate: [0, 0, dz],
  });

  return finalizeAndSave(cleanDoc, 'squat_rack.glb', {
    targetTris: 6600,
    protectTris: 220,
    dropTinyDim: 0.025,
    error: 0.022,
    maxDim: 256,
    jpegQuality: 76,
    alreadyExploded: true,
  });
}

// ============================================================================
// 4. LEG EXTENSION (`leg_extension_frame.glb` + `leg_extension_arm.glb` <- `leg_extension_pure.glb`)
// ============================================================================
function buildLegExtensionAssets() {
  console.log('\n[4/6] Building leg_extension_frame.glb + leg_extension_arm.glb from leg_extension_pure.glb ...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'leg_extension_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isArmPart = (p) => {
    const b = p.bounds;
    // Yellow pivoting lever arm (mat=3), Pure Strength side decals on arm (mat=5)
    if (p.materialIndex === 3 || p.materialIndex === 5) return true;
    // Bumper plate (mat=0) and its inner grip inserts (mat=6) mounted on arm's weight horn
    if (p.materialIndex === 0 || p.materialIndex === 6) return true;
    // Chrome weight horn extending -X from yellow arm (`node_1_c16`: minX < -0.50, cy in [0.48, 0.65])
    if (p.materialIndex === 1 && b.min[0] < -0.50 && b.center[1] > 0.48 && b.center[1] < 0.65) return true;
    // Padded ankle roller (`node_8_c1`: mat=8, minZ > 0.25, maxY < 0.55)
    if (p.materialIndex === 8 && b.min[2] > 0.25 && b.max[1] < 0.55) return true;
    // Roller end caps (`node_4_c17`, `node_4_c24`) + horn collar (`node_4_c22`) + inner horn cap (`node_4_c1`)
    if (p.materialIndex === 4) {
      if (b.center[2] > 0.40 && b.center[1] > 0.48) return true;
      if (b.center[2] > 0.30 && b.center[2] < 0.42 && b.center[1] > 0.35 && b.center[1] < 0.46 && b.center[0] > -0.07) return true;
    }
    return false;
  };

  const armParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isArmPart(p)) armParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, arm=${armParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  // Aligns seat center to X=0, seat cushion top strictly <= 0.463m (zero thigh/knee sink!),
  // front lip retracted to Z=0.545m (clears knees & hanging shins at p=0.0!), backrest snug at Z=0.102m.
  // Arm uses sx=0.84 (flush in frame clevis!) and sy=sz=0.94 (100% circular plate & roller, 0.330m reach to ankles!).
  const preTranslate = [-0.180, 0, 0];
  const frameScale = [0.84, 0.655, 0.80];
  const armScale = [0.84, 0.94, 0.94];
  const dz = 0.320;

  transformDoc(frameDoc, { preTranslate, scale: frameScale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [0.180, 0.747, 0.301];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, scale: frameScale, translate: [0, dy, dz] });

  // Shift raw arm so raw pivot sits at (0,0,0), then apply armScale so local origin (0,0,0) IS the cam pivot!
  transformDoc(armDoc, {
    preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]],
    scale: armScale,
  });

  const rollerRaw = [0.180, 0.401, 0.359];
  const rollerRestLocal = [
    (rollerRaw[0] - pivotRaw[0]) * armScale[0],
    (rollerRaw[1] - pivotRaw[1]) * armScale[1],
    (rollerRaw[2] - pivotRaw[2]) * armScale[2],
  ];

  console.log(`  pivotPos=${fmtArr(pivotPos)} | rollerRestLocal=${fmtArr(rollerRestLocal)} | armLen=${Math.hypot(rollerRestLocal[1], rollerRestLocal[2]).toFixed(3)}m`);

  const fRes = finalizeAndSave(frameDoc, 'leg_extension_frame.glb', {
    targetTris: 6200,
    protectTris: 260,
    dropTinyDim: 0.035,
    error: 0.022,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'leg_extension_arm.glb', {
    targetTris: 1850,
    protectTris: 140,
    dropTinyDim: 0.015,
    error: 0.02,
    maxDim: 192,
    jpegQuality: 72,
    alreadyExploded: true,
  });
  return { fRes, aRes, pivotPos: pivotPos.map(fmt), rollerRestLocal: rollerRestLocal.map(fmt) };
}

// ============================================================================
// 5. LYING LEG CURL (`leg_curl_frame.glb` + `leg_curl_arm.glb` <- `prone_leg_curl_sel900.glb`)
// ============================================================================
function buildLegCurlAssets() {
  console.log('\n[5/6] Building leg_curl_frame.glb + leg_curl_arm.glb from prone_leg_curl_sel900.glb ...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'prone_leg_curl_sel900.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const isArmPart = (p) => {
    const b = p.bounds;
    const cx = b.center[0], cy = b.center[1], cz = b.center[2];
    if (p.materialIndex === 9 && b.max[0] < -0.70) return true;
    if (b.max[0] < -0.70 && b.min[1] > 0.35) return true;
    if (p.materialIndex === 5 && b.min[0] < -0.80 && b.max[0] < -0.45 && b.max[2] < -0.05) return true;
    if (p.materialIndex === 1 && cx < -0.55 && cx > -0.60 && cy > 0.61 && cy < 0.66 && cz > -0.25 && cz < -0.20) return true;
    return false;
  };

  const armParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isArmPart(p)) armParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, arm=${armParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const armDoc = cloneDoc(raw, armParts);

  // Rotate -90 deg + mirrorX -> head at +Z, knees/roller at -Z, weight-stack tower on FAR -X side!
  // Frame scale [0.84, 0.618, 0.90], dz = -0.275 keeps prone pad apex strictly <= 0.462m (zero pelvis/midTorso sink!)
  // and metal frame spine <= 0.415m while keeping feet strictly at Y=0 and cam pivot at (0, 0.400, -0.706)!
  // Arm uses sx=0.84 (mates flush with cam bearing!) and sy=sz=1.24 (100% circular roller, 0.469m reach to Achilles/calves!).
  const preTranslate = [0, 0, -0.231];
  const rotateY = -Math.PI / 2;
  const frameScale = [0.84, 0.618, 0.90];
  const armScale = [0.84, 1.24, 1.24];
  const dz = -0.275;

  transformDoc(frameDoc, { preTranslate, rotateY });
  mirrorDocX(frameDoc);
  transformDoc(frameDoc, { scale: frameScale });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const pivotRaw = [-0.479, 0.647, 0.231];
  const pivotPos = transformPoint(pivotRaw, { preTranslate, rotateY, mirrorX: true, scale: frameScale, translate: [0, dy, dz] });

  transformDoc(armDoc, { preTranslate: [-pivotRaw[0], -pivotRaw[1], -pivotRaw[2]], rotateY });
  mirrorDocX(armDoc);
  transformDoc(armDoc, { scale: armScale });

  const rollerRaw = [-0.833, 0.513, 0.238];
  const rollerRelRaw = [rollerRaw[0] - pivotRaw[0], rollerRaw[1] - pivotRaw[1], rollerRaw[2] - pivotRaw[2]];
  const rollerRestLocal = transformPoint(rollerRelRaw, { rotateY, mirrorX: true, scale: armScale });

  console.log(`  pivotPos=${fmtArr(pivotPos)} | rollerRestLocal=${fmtArr(rollerRestLocal)} | armLen=${Math.hypot(rollerRestLocal[1], rollerRestLocal[2]).toFixed(3)}m`);

  const fRes = finalizeAndSave(frameDoc, 'leg_curl_frame.glb', {
    targetTris: 5700,
    protectTris: 180,
    dropTinyDim: 0.042,
    error: 0.034,
    maxDim: 192,
    jpegQuality: 68,
    alreadyExploded: true,
  });
  const aRes = finalizeAndSave(armDoc, 'leg_curl_arm.glb', {
    targetTris: 2000,
    protectTris: 140,
    dropTinyDim: 0.015,
    error: 0.022,
    maxDim: 192,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  return { fRes, aRes, pivotPos: pivotPos.map(fmt), rollerRestLocal: rollerRestLocal.map(fmt) };
}

// ============================================================================
// 6. 45° LINEAR LEG PRESS (`leg_press_frame.glb` + `leg_press_sled.glb` <- `linear_leg_press_pure.glb`)
// ============================================================================
function buildLegPressAssets() {
  console.log('\n[6/6] Building leg_press_frame.glb + leg_press_sled.glb from linear_leg_press_pure.glb ...');
  const raw = loadGlbDoc(path.join(RAW_DIR, 'linear_leg_press_pure.glb'));
  const exp = explodeDocComponents(raw, 2e-4);

  const railNormLen = Math.hypot(1, 0.8383);
  const dRailOf = (b) => (b.center[1] + 0.8383 * b.center[2] - 0.5474) / railNormLen;

  const isSledPart = (p) => {
    const b = p.bounds;
    const dRail = dRailOf(b);
    if (p.materialIndex === 6 || p.materialIndex === 5 || p.materialIndex === 8 || p.materialIndex === 3) return true;
    if (
      p.materialIndex === 1 &&
      b.size[2] < 0.15 &&
      b.min[2] > -0.82 &&
      b.max[2] < -0.20 &&
      Math.abs(b.center[0]) > 0.24 &&
      Math.abs(b.center[0]) < 0.36 &&
      Math.abs(dRail) < 0.02
    ) {
      return true;
    }
    if (dRail > 0.055 && b.min[2] > -0.90 && b.max[2] < 0.10) return true;
    return false;
  };

  const sledParts = [];
  const frameParts = [];
  for (const p of exp.parts) {
    if (isSledPart(p)) sledParts.push(p);
    else frameParts.push(p);
  }
  console.log(`  Split: frame=${frameParts.length} components, sled=${sledParts.length} components`);

  const frameDoc = cloneDoc(raw, frameParts);
  const sledDoc = cloneDoc(raw, sledParts);

  // Rotate 180 deg around Y; uniform scale s=1.06, dz=+0.70 centers athlete's soles DEAD CENTER
  // on the yellow 45° footplate while backrest cradles spine/head cleanly and sled stays 100% on twin chrome rails!
  const rotateY = Math.PI;
  const s = 1.06;
  const dz = 0.70;

  transformDoc(frameDoc, { rotateY, scale: s });
  const fb0 = computeDocBounds(frameDoc);
  const dy = -fb0.min[1];
  transformDoc(frameDoc, { translate: [0, dy, dz] });

  const restFootplateWorld = transformPoint([0, 1.097, -0.126], { rotateY, scale: s, translate: [0, dy, dz] });
  transformDoc(sledDoc, {
    rotateY,
    scale: s,
    translate: [-restFootplateWorld[0], dy - restFootplateWorld[1], dz - restFootplateWorld[2]],
  });

  const railDir = [0, 0.6424, 0.7664];
  const plateNormal = [0, 0.423, 0.906];
  console.log(`  restFootplateWorld=${fmtArr(restFootplateWorld)} | railDir=${fmtArr(railDir)} | plateNormal=${fmtArr(plateNormal)}`);

  const fRes = finalizeAndSave(frameDoc, 'leg_press_frame.glb', {
    targetTris: 7000,
    protectTris: 160,
    dropTinyDim: 0.036,
    error: 0.025,
    maxDim: 256,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  const sRes = finalizeAndSave(sledDoc, 'leg_press_sled.glb', {
    targetTris: 2300,
    protectTris: 150,
    dropTinyDim: 0.028,
    error: 0.022,
    maxDim: 192,
    jpegQuality: 74,
    alreadyExploded: true,
  });
  return { fRes, sRes, restFootplateWorld: restFootplateWorld.map(fmt), railDir, plateNormal };
}

console.log(`Building Machinery & Racks GLBs from:\n  ${RAW_DIR}\ninto:\n  ${OUT_DIR}`);
buildDipStationAsset();
buildPullUpRigAsset();
buildSquatRackAsset();
const extMeta = buildLegExtensionAssets();
const curlMeta = buildLegCurlAssets();
const pressMeta = buildLegPressAssets();

console.log('\n=== SUMMARY METADATA FOR src/equipment/categories/machinery.js ===');
console.log(
  JSON.stringify(
    {
      legExtension: { pivotPos: extMeta.pivotPos, rollerRestLocal: extMeta.rollerRestLocal },
      legCurl: { pivotPos: curlMeta.pivotPos, rollerRestLocal: curlMeta.rollerRestLocal },
      legPress: {
        restFootplateWorld: pressMeta.restFootplateWorld,
        railDir: pressMeta.railDir,
        plateNormal: pressMeta.plateNormal,
      },
    },
    null,
    2
  )
);
