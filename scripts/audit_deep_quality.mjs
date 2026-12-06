#!/usr/bin/env node
/**
 * Deep Pure-Node 5-Gate Quality Auditor (`npm run audit:deep`)
 *
 * Strictly enforces 5 biomechanical, geometric, texture & synchronization gates
 * across ALL unique exercise trajectories (394 unique covering all 1,324 exercises)
 * x 21 phases AND ALL 121 equipment GLBs in pure Node.js (~15–25 s):
 *
 *   Gate 1 — Zero IK Grip Detachments:
 *            anchorResidual <= 10 mm, straight-bar centerline <= 18 mm, surface <= 22 mm
 *   Gate 2 — Zero Wrong Grip Orientations / Backwards Palms / Broken Wrists:
 *            axisDot >= 0.72, palmDot >= 0, wristBend <= 82 deg (<= 95 deg flat-palm support)
 *   Gate 3 — Zero Seat / Bench Levitation or Deep Sink:
 *            seated/lying glute skin vertical gap strictly in [-16 mm .. +18 mm]
 *   Gate 4 — Zero Untextured / Unbranded Weight Plates (ALL 121 GLBs):
 *            every plate-loaded GLB's outer & inner plate faces must have valid Technogym
 *            logo texture (pixel stddev >= 25), valid UVs & outward face normals
 *   Gate 5 — Zero Floating/Sinking Feet & Zero Support Gaps/Penetrations:
 *            grounded feet in [-15 mm .. +20 mm], support contacts gap <= 25 mm & pen <= 16 mm
 *
 * CLI Options:
 *   --mode=unique|curated|full    Trajectory set (default: unique = 394 covering all 1,324)
 *   --ids=0577,0588,0180          Explicit exercise ID subset
 *   --phases=21                   Phase sample count across [0.00..1.00] (default: 21)
 *   --out=/path/report.json       JSON output path (default: /tmp/fit3d_deep_quality_audit.json)
 *   --skip-plates                 Skip Gate 4 GLB texture/logo check (useful with --ids)
 *   --no-fail                     Print report & exit 0 even if gate failures exist
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { loadGlbDoc, explodeDocComponents } from './glb_toolkit.mjs';
import { HumanBodyRig } from '../src/body/HumanBodyRig.js';
import { GymEquipmentManager } from '../src/equipment/GymEquipment.js';
import { getAuditMeta as getPulleysAuditMeta } from '../src/equipment/categories/pulleys.js';
import { COMMERCIAL_GYM_LIBRARY, COMMERCIAL_BY_ID } from '../src/engine/CommercialGymCatalog.js';
import { compileExerciseAnimation } from '../src/engine/ExerciseCompiler.js';
import { HalfPhysicsSolver } from '../src/physics/HalfPhysicsSolver.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const EQ_DIR = path.join(REPO_ROOT, 'public/models/equipment');

const args = process.argv.slice(2);
function readArg(prefix, fallback = null) {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const MODE = (readArg('--mode=', 'unique') || 'unique').toLowerCase();
const IDS_ARG = readArg('--ids=', null);
const PHASE_COUNT = Math.max(2, Math.min(81, parseInt(readArg('--phases=', '21'), 10) || 21));
const OUT_JSON = path.resolve(
  readArg('--out=', path.join(os.tmpdir(), 'fit3d_deep_quality_audit.json'))
);
const SKIP_PLATES = args.includes('--skip-plates');
const NO_FAIL = args.includes('--no-fail');

// Strict Quality Gate Thresholds
const THRESHOLDS = {
  maxAnchorResidualMm: 10,
  maxCenterlineDistMm: 18,
  maxGripSurfaceDistMm: 22,
  minAxisDot: 0.72,
  minPalmDot: 0.0,
  maxWristBendDeg: 82,
  maxFlatPalmWristDeg: 95,
  maxSeatHoverMm: 18,
  maxSeatSinkMm: 16,
  minPlateLogoStd: 25,
  maxFootHoverMm: 20,
  maxFootSinkMm: 15,
  maxSupportGapMm: 25,
  maxSupportPenMm: 16,
};

const t0Global = Date.now();

// ============================================================================
// 1. FULL SKINNED RIG LOADER (REAL VERTICES + SKIN WEIGHTS + INVERSE BIND MATS)
// ============================================================================
function readAccessorTypedArray(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const numComp =
    acc.type === 'SCALAR'
      ? 1
      : acc.type === 'VEC2'
        ? 2
        : acc.type === 'VEC3'
          ? 3
          : acc.type === 'VEC4'
            ? 4
            : acc.type === 'MAT4'
              ? 16
              : 1;
  const compSize =
    acc.componentType === 5126 || acc.componentType === 5125
      ? 4
      : acc.componentType === 5123 || acc.componentType === 5122
        ? 2
        : 1;
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || numComp * compSize;
  const out = new Float32Array(acc.count * numComp);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < acc.count; i++) {
    const base = byteOffset + i * stride;
    for (let c = 0; c < numComp; c++) {
      const off = base + c * compSize;
      let val = 0;
      if (acc.componentType === 5126) val = dv.getFloat32(off, true);
      else if (acc.componentType === 5125) val = dv.getUint32(off, true);
      else if (acc.componentType === 5123) val = dv.getUint16(off, true);
      else if (acc.componentType === 5121) val = dv.getUint8(off);
      if (acc.normalized && acc.componentType === 5121) val /= 255.0;
      else if (acc.normalized && acc.componentType === 5123) val /= 65535.0;
      out[i * numComp + c] = val;
    }
  }
  return out;
}

function loadFullRigInNode() {
  const glbPath = path.join(REPO_ROOT, 'public/models/human_body_rigged.glb');
  const musclesPath = path.join(REPO_ROOT, 'public/data/muscles.json');
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binStart);
  const bin = buf.subarray(binStart + 8, binStart + 8 + binLen);
  const musclesData = JSON.parse(fs.readFileSync(musclesPath, 'utf8'));

  const nodes = gltf.nodes;
  const skin = gltf.skins[0];
  const jointSet = new Set(skin.joints);
  const objects = nodes.map((n, idx) => {
    const obj = jointSet.has(idx) ? new THREE.Bone() : new THREE.Group();
    obj.name = n.name || `node_${idx}`;
    if (n.translation) obj.position.fromArray(n.translation);
    if (n.rotation) obj.quaternion.fromArray(n.rotation);
    if (n.scale) obj.scale.fromArray(n.scale);
    return obj;
  });
  nodes.forEach((n, idx) => {
    for (const c of n.children || []) objects[idx].add(objects[c]);
  });
  const scene = new THREE.Group();
  for (const rootIdx of gltf.scenes[gltf.scene || 0].nodes) scene.add(objects[rootIdx]);

  const prim = gltf.meshes[0].primitives[0];
  const posArr = readAccessorTypedArray(gltf, bin, prim.attributes.POSITION);
  const jiArr = readAccessorTypedArray(gltf, bin, prim.attributes.JOINTS_0);
  const wtArr = readAccessorTypedArray(gltf, bin, prim.attributes.WEIGHTS_0);
  for (let i = 0; i < wtArr.length; i += 4) {
    const s = wtArr[i] + wtArr[i + 1] + wtArr[i + 2] + wtArr[i + 3];
    if (s > 1e-6 && Math.abs(s - 1) > 0.02) {
      wtArr[i] /= s;
      wtArr[i + 1] /= s;
      wtArr[i + 2] /= s;
      wtArr[i + 3] /= s;
    }
  }

  const ibmArr = readAccessorTypedArray(gltf, bin, skin.inverseBindMatrices);
  const bones = skin.joints.map((ni) => objects[ni]);
  const boneInverses = [];
  for (let i = 0; i < bones.length; i++) {
    const m = new THREE.Matrix4();
    m.fromArray(ibmArr, i * 16);
    boneInverses.push(m);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geom.setAttribute('skinIndex', new THREE.BufferAttribute(jiArr, 4));
  geom.setAttribute('skinWeight', new THREE.BufferAttribute(wtArr, 4));

  const mesh = new THREE.SkinnedMesh(geom, new THREE.MeshStandardMaterial());
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones, boneInverses));
  scene.add(mesh);

  const rig = new HumanBodyRig({ scene }, musclesData);
  const skinProbes = buildRegionSkinProbes(rig, posArr, jiArr, wtArr);
  return { rig, skinProbes };
}

function buildRegionSkinProbes(rig, posArr, jiArr, wtArr) {
  const skel = rig.skinnedMesh.skeleton;
  const boneNames = skel.bones.map((b) => {
    const raw = b.name;
    const m = raw.match(/^(.+?)([LR])$/);
    return raw.includes('.') ? raw : m ? `${m[1]}.${m[2]}` : raw;
  });

  const nVerts = posArr.length / 3;
  const regions = {
    pelvisGlutes: new Map(),
    footSoleL: new Map(),
    footSoleR: new Map(),
    kneeL: new Map(),
    kneeR: new Map(),
    thighL: new Map(),
    thighR: new Map(),
    shinL: new Map(),
    shinR: new Map(),
    chestBack: new Map(),
    chestFront: new Map(),
    elbowL: new Map(),
    elbowR: new Map(),
    upperArmL: new Map(),
    upperArmR: new Map(),
    forearmL: new Map(),
    forearmR: new Map(),
    shoulderL: new Map(),
    shoulderR: new Map(),
  };

  const pelvRest = rig.restWorldPos.get('pelvis');
  const kneeLRest = rig.restWorldPos.get('shin.L');
  const kneeRRest = rig.restWorldPos.get('shin.R');
  const elbowLRest = rig.restWorldPos.get('forearm.L');
  const elbowRRest = rig.restWorldPos.get('forearm.R');

  const putMin = (map, key, val, score) => {
    const prev = map.get(key);
    if (!prev || score < prev._score) {
      val._score = score;
      map.set(key, val);
    }
  };
  const putMax = (map, key, val, score) => {
    const prev = map.get(key);
    if (!prev || score > prev._score) {
      val._score = score;
      map.set(key, val);
    }
  };
  const grid = (a, b, step = 0.022) => `${Math.round(a / step)},${Math.round(b / step)}`;

  for (let i = 0; i < nVerts; i++) {
    const x = posArr[i * 3],
      y = posArr[i * 3 + 1],
      z = posArr[i * 3 + 2];
    const j0 = Math.round(jiArr[i * 4]),
      j1 = Math.round(jiArr[i * 4 + 1]),
      j2 = Math.round(jiArr[i * 4 + 2]),
      j3 = Math.round(jiArr[i * 4 + 3]);
    const w0 = wtArr[i * 4],
      w1 = wtArr[i * 4 + 1],
      w2 = wtArr[i * 4 + 2],
      w3 = wtArr[i * 4 + 3];

    let domJ = j0,
      domW = w0;
    if (w1 > domW) { domJ = j1; domW = w1; }
    if (w2 > domW) { domJ = j2; domW = w2; }
    if (w3 > domW) { domJ = j3; domW = w3; }
    const bn = boneNames[domJ] || '';
    const vtx = { x, y, z, j0, j1, j2, j3, w0, w1, w2, w3 };

    if (
      (bn === 'pelvis' || ((bn === 'thigh.L' || bn === 'thigh.R') && y > pelvRest.y - 0.14)) &&
      y < pelvRest.y + 0.05 &&
      Math.abs(x) < 0.22
    ) {
      putMin(regions.pelvisGlutes, 'y_' + grid(x, z, 0.022), { ...vtx }, y);
      putMin(regions.pelvisGlutes, 'z_' + grid(x, y, 0.024), { ...vtx }, z);
    }

    if ((bn === 'foot.L' || bn === 'toes.L') && y < 0.095) {
      putMin(regions.footSoleL, grid(x, z, 0.018), { ...vtx }, y);
    }
    if ((bn === 'foot.R' || bn === 'toes.R') && y < 0.095) {
      putMin(regions.footSoleR, grid(x, z, 0.018), { ...vtx }, y);
    }

    if (Math.hypot(x - kneeLRest.x, y - kneeLRest.y, z - kneeLRest.z) < 0.095) {
      putMax(regions.kneeL, 'f_' + grid(x, y, 0.022), { ...vtx }, z);
      putMin(regions.kneeL, 'b_' + grid(x, y, 0.022), { ...vtx }, z);
    }
    if (Math.hypot(x - kneeRRest.x, y - kneeRRest.y, z - kneeRRest.z) < 0.095) {
      putMax(regions.kneeR, 'f_' + grid(x, y, 0.022), { ...vtx }, z);
      putMin(regions.kneeR, 'b_' + grid(x, y, 0.022), { ...vtx }, z);
    }

    if (bn === 'thigh.L') {
      putMax(regions.thighL, 'f_' + grid(x, y, 0.032), { ...vtx }, z);
      putMin(regions.thighL, 'b_' + grid(x, y, 0.032), { ...vtx }, z);
      putMax(regions.thighL, 'o_' + grid(z, y, 0.032), { ...vtx }, x);
      putMin(regions.thighL, 'i_' + grid(z, y, 0.032), { ...vtx }, x);
    }
    if (bn === 'thigh.R') {
      putMax(regions.thighR, 'f_' + grid(x, y, 0.032), { ...vtx }, z);
      putMin(regions.thighR, 'b_' + grid(x, y, 0.032), { ...vtx }, z);
      putMin(regions.thighR, 'o_' + grid(z, y, 0.032), { ...vtx }, x);
      putMax(regions.thighR, 'i_' + grid(z, y, 0.032), { ...vtx }, x);
    }

    if (bn === 'shin.L') {
      putMax(regions.shinL, 'f_' + grid(x, y, 0.030), { ...vtx }, z);
      putMin(regions.shinL, 'b_' + grid(x, y, 0.030), { ...vtx }, z);
    }
    if (bn === 'shin.R') {
      putMax(regions.shinR, 'f_' + grid(x, y, 0.030), { ...vtx }, z);
      putMin(regions.shinR, 'b_' + grid(x, y, 0.030), { ...vtx }, z);
    }

    if (bn === 'spine_01' || bn === 'spine_02' || bn === 'spine_03') {
      if (z < 0.0) putMin(regions.chestBack, grid(x, y, 0.028), { ...vtx }, z);
      if (z > 0.0) putMax(regions.chestFront, grid(x, y, 0.028), { ...vtx }, z);
    }

    if (Math.hypot(x - elbowLRest.x, y - elbowLRest.y, z - elbowLRest.z) < 0.08) {
      putMin(regions.elbowL, 'b_' + grid(x, y, 0.024), { ...vtx }, z);
      putMax(regions.elbowL, 'o_' + grid(z, y, 0.024), { ...vtx }, x);
    }
    if (Math.hypot(x - elbowRRest.x, y - elbowRRest.y, z - elbowRRest.z) < 0.08) {
      putMin(regions.elbowR, 'b_' + grid(x, y, 0.024), { ...vtx }, z);
      putMin(regions.elbowR, 'o_' + grid(z, y, 0.024), { ...vtx }, x);
    }
    if (bn === 'upperarm.L') {
      putMin(regions.upperArmL, 'b_' + grid(x, y, 0.032), { ...vtx }, z);
      putMax(regions.upperArmL, 'f_' + grid(x, y, 0.032), { ...vtx }, z);
      putMax(regions.upperArmL, 'o_' + grid(z, y, 0.032), { ...vtx }, x);
    }
    if (bn === 'upperarm.R') {
      putMin(regions.upperArmR, 'b_' + grid(x, y, 0.032), { ...vtx }, z);
      putMax(regions.upperArmR, 'f_' + grid(x, y, 0.032), { ...vtx }, z);
      putMin(regions.upperArmR, 'o_' + grid(z, y, 0.032), { ...vtx }, x);
    }
    if (bn === 'forearm.L' || bn === 'forearm_twist.L') {
      putMin(regions.forearmL, 'b_' + grid(x, y, 0.032), { ...vtx }, z);
      putMax(regions.forearmL, 'f_' + grid(x, y, 0.032), { ...vtx }, z);
    }
    if (bn === 'forearm.R' || bn === 'forearm_twist.R') {
      putMin(regions.forearmR, 'b_' + grid(x, y, 0.032), { ...vtx }, z);
      putMax(regions.forearmR, 'f_' + grid(x, y, 0.032), { ...vtx }, z);
    }
    if ((bn === 'clavicle.L' || bn === 'spine_03' || bn === 'upperarm.L') && x > 0.06 && y > 1.38 && y < 1.52) {
      putMax(regions.shoulderL, grid(x, z, 0.022), { ...vtx }, y);
    }
    if ((bn === 'clavicle.R' || bn === 'spine_03' || bn === 'upperarm.R') && x < -0.06 && y > 1.38 && y < 1.52) {
      putMax(regions.shoulderR, grid(x, z, 0.022), { ...vtx }, y);
    }
  }

  const out = {};
  for (const [k, m] of Object.entries(regions)) out[k] = Array.from(m.values());
  return out;
}

const _boneSkinMats = [];
function updateBoneSkinMats(rig) {
  const skel = rig.skinnedMesh.skeleton;
  const bones = skel.bones;
  const invs = skel.boneInverses;
  while (_boneSkinMats.length < bones.length) _boneSkinMats.push(new THREE.Matrix4());
  for (let i = 0; i < bones.length; i++) {
    _boneSkinMats[i].multiplyMatrices(bones[i].matrixWorld, invs[i]);
  }
}

function skinPoints(probes) {
  const n = probes.length;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = probes[i];
    let wx = 0, wy = 0, wz = 0;
    const acc = (ji, w) => {
      if (w <= 0) return;
      const e = _boneSkinMats[ji].elements;
      wx += (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) * w;
      wy += (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) * w;
      wz += (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]) * w;
    };
    acc(p.j0, p.w0);
    acc(p.j1, p.w1);
    acc(p.j2, p.w2);
    acc(p.j3, p.w3);
    out[i * 3] = wx;
    out[i * 3 + 1] = wy;
    out[i * 3 + 2] = wz;
  }
  return out;
}

// ============================================================================
// 2. PCA, RAYCAST & DISTANCE MATH
// ============================================================================
function jacobiEigen3x3(a00, a01, a02, a11, a12, a22) {
  const A = [[a00, a01, a02], [a01, a11, a12], [a02, a12, a22]];
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let iter = 0; iter < 24; iter++) {
    let p = 0, q = 1, maxOff = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxOff) { p = 0; q = 2; maxOff = Math.abs(A[0][2]); }
    if (Math.abs(A[1][2]) > maxOff) { p = 1; q = 2; maxOff = Math.abs(A[1][2]); }
    if (maxOff < 1e-12) break;
    const diff = A[q][q] - A[p][p];
    let t;
    if (Math.abs(A[p][q]) < Math.abs(diff) * 1e-18) {
      t = A[p][q] / diff;
    } else {
      const phi = diff / (2 * A[p][q]);
      t = 1 / (Math.abs(phi) + Math.sqrt(phi * phi + 1));
      if (phi < 0) t = -t;
    }
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;
    const tau = s / (1 + c);
    const h = t * A[p][q];
    A[p][p] -= h; A[q][q] += h; A[p][q] = A[q][p] = 0;
    for (let r = 0; r < 3; r++) {
      if (r === p || r === q) continue;
      const arp = A[r][p], arq = A[r][q];
      A[r][p] = A[p][r] = arp - s * (arq + tau * arp);
      A[r][q] = A[q][r] = arq + s * (arp - tau * arq);
    }
    for (let r = 0; r < 3; r++) {
      const vrp = V[r][p], vrq = V[r][q];
      V[r][p] = vrp - s * (vrq + tau * vrp);
      V[r][q] = vrq + s * (vrp - tau * vrq);
    }
  }
  return [0, 1, 2]
    .map((i) => ({ val: A[i][i], vec: [V[0][i], V[1][i], V[2][i]] }))
    .sort((a, b) => b.val - a.val);
}

function analyzeComponentPca(positions, indices) {
  const n = positions.length / 3;
  if (n < 3) return null;
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < positions.length; i += 3) {
    mx += positions[i]; my += positions[i + 1]; mz += positions[i + 2];
  }
  mx /= n; my /= n; mz /= n;
  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dx = positions[i] - mx, dy = positions[i + 1] - my, dz = positions[i + 2] - mz;
    cxx += dx * dx; cxy += dx * dy; cxz += dx * dz;
    cyy += dy * dy; cyz += dy * dz; czz += dz * dz;
  }
  const eig = jacobiEigen3x3(cxx / n, cxy / n, cxz / n, cyy / n, cyz / n, czz / n);
  const u1 = eig[0].vec, u2 = eig[1].vec, u3 = eig[2].vec;
  let minT1 = Infinity, maxT1 = -Infinity;
  let minT2 = Infinity, maxT2 = -Infinity;
  let minT3 = Infinity, maxT3 = -Infinity;
  let sumRadSq = 0, maxRad = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dx = positions[i] - mx, dy = positions[i + 1] - my, dz = positions[i + 2] - mz;
    const t1 = dx * u1[0] + dy * u1[1] + dz * u1[2];
    const t2 = dx * u2[0] + dy * u2[1] + dz * u2[2];
    const t3 = dx * u3[0] + dy * u3[1] + dz * u3[2];
    if (t1 < minT1) minT1 = t1; if (t1 > maxT1) maxT1 = t1;
    if (t2 < minT2) minT2 = t2; if (t2 > maxT2) maxT2 = t2;
    if (t3 < minT3) minT3 = t3; if (t3 > maxT3) maxT3 = t3;
    const r2 = t2 * t2 + t3 * t3;
    sumRadSq += r2;
    const r = Math.sqrt(r2);
    if (r > maxRad) maxRad = r;
  }
  const length = maxT1 - minT1;
  const span2 = maxT2 - minT2;
  const span3 = maxT3 - minT3;
  const rmsRadius = Math.sqrt(sumRadSq / n);
  const elongation = eig[0].val / Math.max(eig[1].val, 1e-8);
  return {
    centroid: [mx, my, mz],
    u1, u2, u3,
    lambda: [eig[0].val, eig[1].val, eig[2].val],
    spans: [length, span2, span3],
    elongation,
    length,
    rmsRadius,
    maxRadius: maxRad,
    pA: [mx + u1[0] * minT1, my + u1[1] * minT1, mz + u1[2] * minT1],
    pB: [mx + u1[0] * maxT1, my + u1[1] * maxT1, mz + u1[2] * maxT1],
    // Strict straight cylindrical handle bar (excludes flat slabs, spheres, and wide U-loop arches!)
    isStraightBar: elongation >= 2.2 && length >= 0.055 && rmsRadius <= 0.036 && maxRad <= 0.045,
    triCount: indices ? indices.length / 3 : 0,
  };
}

function pointToSegmentDist(px, py, pz, ax, ay, az, bx, by, bz, outPt) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-12) {
    t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + t * abx, cy = ay + t * aby, cz = az + t * abz;
  if (outPt) { outPt[0] = cx; outPt[1] = cy; outPt[2] = cz; }
  return Math.hypot(px - cx, py - cy, pz - cz);
}

function closestPointOnTriSq(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    if (out) { out[0] = ax; out[1] = ay; out[2] = az; }
    return apx * apx + apy * apy + apz * apz;
  }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    if (out) { out[0] = bx; out[1] = by; out[2] = bz; }
    return bpx * bpx + bpy * bpy + bpz * bpz;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const qx = ax + v * abx, qy = ay + v * aby, qz = az + v * abz;
    if (out) { out[0] = qx; out[1] = qy; out[2] = qz; }
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return dx * dx + dy * dy + dz * dz;
  }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    if (out) { out[0] = cx; out[1] = cy; out[2] = cz; }
    return cpx * cpx + cpy * cpy + cpz * cpz;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const qx = ax + w * acx, qy = ay + w * acy, qz = az + w * acz;
    if (out) { out[0] = qx; out[1] = qy; out[2] = qz; }
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return dx * dx + dy * dy + dz * dz;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const qx = bx + w * (cx - bx), qy = by + w * (cy - by), qz = bz + w * (cz - bz);
    if (out) { out[0] = qx; out[1] = qy; out[2] = qz; }
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return dx * dx + dy * dy + dz * dz;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  const qx = ax + abx * v + acx * w;
  const qy = ay + aby * v + acy * w;
  const qz = az + abz * v + acz * w;
  if (out) { out[0] = qx; out[1] = qy; out[2] = qz; }
  const dx = px - qx, dy = py - qy, dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

function aabbPointDistSq(px, py, pz, b) {
  const dx = px < b[0] ? b[0] - px : px > b[3] ? px - b[3] : 0;
  const dy = py < b[1] ? b[1] - py : py > b[4] ? py - b[4] : 0;
  const dz = pz < b[2] ? b[2] - pz : pz > b[5] ? pz - b[5] : 0;
  return dx * dx + dy * dy + dz * dz;
}

// 3-axis majority-vote ray-parity test (+Y, +X, +Z) — eliminates single-ray false positives on open shells!
function isPointInsideMeshWorld(px, py, pz, m) {
  const b = m.aabb;
  if (px < b[0] || px > b[3] || py < b[1] || py > b[4] || pz < b[2] || pz > b[5]) return false;
  let hitsY = 0, hitsX = 0, hitsZ = 0;
  const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
  for (let i = 0; i < n; i++) {
    const bi = i * 6;
    const o = i * 9;
    const ax = wt[o], ay = wt[o + 1], az = wt[o + 2];
    const bx = wt[o + 3], by = wt[o + 4], bz = wt[o + 5];
    const cx = wt[o + 6], cy = wt[o + 7], cz = wt[o + 8];

    // +Y ray (XZ plane)
    if (px >= tb[bi] && px <= tb[bi + 3] && pz >= tb[bi + 2] && pz <= tb[bi + 5] && tb[bi + 4] >= py) {
      const v0x = cx - ax, v0z = cz - az, v1x = bx - ax, v1z = bz - az, v2x = px - ax, v2z = pz - az;
      const det = v0x * v1z - v1x * v0z;
      if (Math.abs(det) > 1e-12) {
        const inv = 1 / det;
        const u = (v2x * v1z - v1x * v2z) * inv;
        const v = (v0x * v2z - v2x * v0z) * inv;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && ay + u * (cy - ay) + v * (by - ay) > py) hitsY++;
      }
    }
    // +X ray (YZ plane)
    if (py >= tb[bi + 1] && py <= tb[bi + 4] && pz >= tb[bi + 2] && pz <= tb[bi + 5] && tb[bi + 3] >= px) {
      const v0y = cy - ay, v0z = cz - az, v1y = by - ay, v1z = bz - az, v2y = py - ay, v2z = pz - az;
      const det = v0y * v1z - v1y * v0z;
      if (Math.abs(det) > 1e-12) {
        const inv = 1 / det;
        const u = (v2y * v1z - v1y * v2z) * inv;
        const v = (v0y * v2z - v2y * v0z) * inv;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && ax + u * (cx - ax) + v * (bx - ax) > px) hitsX++;
      }
    }
    // +Z ray (XY plane)
    if (px >= tb[bi] && px <= tb[bi + 3] && py >= tb[bi + 1] && py <= tb[bi + 4] && tb[bi + 5] >= pz) {
      const v0x = cx - ax, v0y = cy - ay, v1x = bx - ax, v1y = by - ay, v2x = px - ax, v2y = py - ay;
      const det = v0x * v1y - v1x * v0y;
      if (Math.abs(det) > 1e-12) {
        const inv = 1 / det;
        const u = (v2x * v1y - v1x * v2y) * inv;
        const v = (v0x * v2y - v2x * v0y) * inv;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && az + u * (cz - az) + v * (bz - az) > pz) hitsZ++;
      }
    }
  }
  return ((hitsY & 1) + (hitsX & 1) + (hitsZ & 1)) >= 2;
}

// ============================================================================
// 3. MOUNT ALL 121 GLBs INTO PURE-NODE GymEquipmentManager
// ============================================================================
const glbCache = new Map();
function loadCachedGlbGroup(filename) {
  if (!glbCache.has(filename)) {
    const fp = path.join(EQ_DIR, filename);
    if (!fs.existsSync(fp)) {
      glbCache.set(filename, null);
      return null;
    }
    const doc = loadGlbDoc(fp);
    const exp = explodeDocComponents(doc, 2e-4);
    const compsByPartName = new Map();
    for (const cp of exp.parts) {
      const baseName = cp.name.replace(/_c\d+$/, '');
      const pca = analyzeComponentPca(cp.positions, cp.indices);
      if (!pca) continue;
      if (!compsByPartName.has(baseName)) compsByPartName.set(baseName, []);
      compsByPartName.get(baseName).push({
        compName: cp.name,
        pca,
        bounds: cp.bounds,
        positions: cp.positions,
        indices: cp.indices,
      });
    }
    const partsData = doc.parts.map((p) => {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      if (p.indices) geom.setIndex(new THREE.BufferAttribute(p.indices, 1));
      return {
        name: p.name,
        materialIndex: p.materialIndex,
        geom,
        components: compsByPartName.get(p.name) || [],
      };
    });
    glbCache.set(filename, { filename, partsData });
  }
  const cached = glbCache.get(filename);
  if (!cached) return null;
  const g = new THREE.Group();
  g.name = `GLB_${filename}`;
  for (const pd of cached.partsData) {
    const mesh = new THREE.Mesh(pd.geom);
    mesh.name = pd.name;
    mesh.userData._glbFile = filename;
    mesh.userData._components = pd.components;
    g.add(mesh);
  }
  return g;
}

const EAGER_MOUNT_TABLE = {
  TechnogymFloorMat: [{ file: 'floor_mat.glb' }],
  TechnogymPureFlatBench: [{ file: 'bench_flat.glb' }],
  TechnogymAdjustableInclineBench: [{ file: 'bench_incline.glb' }],
  TechnogymPureDeclineBench: [{ file: 'bench_decline.glb' }],
  TechnogymOlympicFlatBench: [{ file: 'bench_olympic_flat.glb' }],
  TechnogymOlympicInclineBench: [{ file: 'bench_olympic_incline.glb' }],
  TechnogymOlympicDeclineBench: [{ file: 'bench_olympic_decline.glb' }],
  TechnogymOlympicBarbellShaft: [{ file: 'barbell_shaft.glb' }],
  TechnogymUrethanePlates: [{ file: 'barbell_plates.glb' }],
  'Dumbbell.L': [{ file: 'dumbbell.glb' }],
  'Dumbbell.R': [{ file: 'dumbbell.glb' }],
  'Kettlebell.Center': [{ file: 'kettlebell.glb', scale: 1.06 }],
  'Kettlebell.L': [{ file: 'kettlebell.glb', scale: 0.94 }],
  'Kettlebell.R': [{ file: 'kettlebell.glb', scale: 0.94 }],
  TechnogymDeadliftPlatform: [{ file: 'deadlift_platform.glb' }],
  TechnogymDipStation: [{ file: 'dip_station.glb' }],
  TechnogymPullUpRig: [{ file: 'pullup_rig.glb' }],
  TechnogymSquatRack: [{ file: 'squat_rack.glb' }],
  LegExtensionFrame: [{ file: 'leg_extension_frame.glb' }],
  LegExtensionArm: [{ file: 'leg_extension_arm.glb' }],
  LegCurlFrame: [{ file: 'leg_curl_frame.glb' }],
  LegCurlArm: [{ file: 'leg_curl_arm.glb' }],
  LegPressFrame: [{ file: 'leg_press_frame.glb' }],
  LegPressSled: [{ file: 'leg_press_sled.glb' }],
  TechnogymLatPulldownMachine: [{ file: 'lat_pulldown_machine.glb' }],
  TechnogymLatPulldownBar: [{ file: 'lat_pulldown_bar.glb' }],
  CableTowerFrame: [{ file: 'cable_tower.glb' }],
  CableTowerCarriage: [{ file: 'cable_carriage.glb' }],
  DualPulleyFrame: [{ file: 'dual_pulley.glb' }],
  'DualPulleyCarriage.L': [{ file: 'cable_carriage.glb', position: [0, 0, 0.226], scale: 1.0 }],
  'DualPulleyCarriage.R': [{ file: 'cable_carriage.glb', position: [0, 0, 0.226], scale: 1.0 }],
  TechnogymSelectionRowMachine: [{ file: 'pulley_row_machine.glb' }],
};

function mountAllEquipmentGlbsInNode(equipment) {
  const targets = [];
  equipment.root.traverse((obj) => {
    if (obj.userData?._lazyMounts?.length) {
      for (const e of obj.userData._lazyMounts) targets.push({ obj, file: e.filename, opts: e.opts || {} });
    }
    if (EAGER_MOUNT_TABLE[obj.name]) {
      for (const e of EAGER_MOUNT_TABLE[obj.name]) targets.push({ obj, file: e.file, opts: e });
    }
  });
  for (const t of targets) {
    const clone = loadCachedGlbGroup(t.file);
    if (!clone) continue;
    const o = t.opts || {};
    if (o.position) clone.position.set(o.position[0], o.position[1], o.position[2]);
    if (o.rotation) clone.rotation.set(o.rotation[0], o.rotation[1], o.rotation[2]);
    if (o.scale !== undefined && o.scale !== null) {
      if (Array.isArray(o.scale)) clone.scale.set(o.scale[0], o.scale[1], o.scale[2]);
      else clone.scale.setScalar(o.scale);
    }
    t.obj.add(clone);
  }
  return glbCache.size;
}

function getPartGroupName(mesh, eqRoot) {
  let cur = mesh.parent;
  let best = mesh.name || 'mesh';
  while (cur && cur !== eqRoot) {
    if (cur.name && !cur.name.startsWith('GLB_') && !cur.name.endsWith('Category') && cur.name !== 'GymEquipmentRoot') {
      best = cur.name;
      if (
        cur.name.includes('_') || cur.name.includes('.') ||
        /^(Technogym|Leg|Smith|Hack|Seated|Standing|Hip|Rear|Leverage|Cable|Dual|FP_|CM_|CS_)/.test(cur.name)
      ) {
        return cur.name;
      }
    }
    cur = cur.parent;
  }
  return best;
}

function collectVisibleWorldMeshes(equipment) {
  const meshes = [];
  function walk(obj) {
    if (!obj.visible) return;
    if (obj.isMesh && obj.geometry) {
      const posAttr = obj.geometry.getAttribute('position');
      if (posAttr && posAttr.count >= 3) {
        const idxAttr = obj.geometry.getIndex();
        const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
        const worldTris = new Float32Array(triCount * 9);
        const triBounds = new Float32Array(triCount * 6);
        const e = obj.matrixWorld.elements;
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        const xf = (vi, dst, off) => {
          const x = posAttr.getX(vi), y = posAttr.getY(vi), z = posAttr.getZ(vi);
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
          const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
          const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          dst[off] = wx; dst[off + 1] = wy; dst[off + 2] = wz;
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        };
        for (let t = 0; t < triCount; t++) {
          const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
          const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
          const o = t * 9;
          xf(i0, worldTris, o);
          xf(i1, worldTris, o + 3);
          xf(i2, worldTris, o + 6);
          const bi = t * 6;
          triBounds[bi] = Math.min(worldTris[o], worldTris[o + 3], worldTris[o + 6]);
          triBounds[bi + 1] = Math.min(worldTris[o + 1], worldTris[o + 4], worldTris[o + 7]);
          triBounds[bi + 2] = Math.min(worldTris[o + 2], worldTris[o + 5], worldTris[o + 8]);
          triBounds[bi + 3] = Math.max(worldTris[o], worldTris[o + 3], worldTris[o + 6]);
          triBounds[bi + 4] = Math.max(worldTris[o + 1], worldTris[o + 4], worldTris[o + 7]);
          triBounds[bi + 5] = Math.max(worldTris[o + 2], worldTris[o + 5], worldTris[o + 8]);
        }
        const partGroup = getPartGroupName(obj, equipment.root);
        let comps = obj.userData._components;
        if (!comps) {
          const posArr = new Float32Array(posAttr.array);
          const idxArr = idxAttr ? new Uint32Array(idxAttr.array) : null;
          const pca = analyzeComponentPca(posArr, idxArr);
          comps = pca ? [{ compName: obj.name || partGroup, pca }] : [];
          obj.userData._components = comps;
        }
        meshes.push({
          partGroup,
          meshName: obj.name || 'mesh',
          meshKey: `${partGroup}::${obj.name || 'mesh'}`,
          matrixWorld: obj.matrixWorld,
          components: comps,
          triCount,
          worldTris,
          triBounds,
          aabb: [minX, minY, minZ, maxX, maxY, maxZ],
        });
      }
    }
    for (const ch of obj.children) walk(ch);
  }
  walk(equipment.root);
  return meshes;
}

function matchesTargetSpec(m, specStr) {
  if (!specStr) return false;
  return specStr.includes('::') ? m.meshKey === specStr : m.partGroup === specStr || m.meshName === specStr;
}

function getLegacyAuditMeta(kind) {
  switch (kind) {
    case 'dipTower':
      return {
        gripParts: ['TechnogymDipStation::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymDipStation::mat_0'], label: 'dipBarL' },
          { body: 'hand.R', targetParts: ['TechnogymDipStation::mat_0'], label: 'dipBarR' },
        ],
      };
    case 'pullupRig':
      return {
        gripParts: ['TechnogymPullUpRig::mat_1', 'TechnogymPullUpRig::mat_2', 'TechnogymPullUpRig::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymPullUpRig::mat_1', 'TechnogymPullUpRig::mat_2', 'TechnogymPullUpRig::mat_0'], label: 'pullupBarL' },
          { body: 'hand.R', targetParts: ['TechnogymPullUpRig::mat_1', 'TechnogymPullUpRig::mat_2', 'TechnogymPullUpRig::mat_0'], label: 'pullupBarR' },
        ],
      };
    case 'benchPress':
      return {
        cushionMeshes: ['TechnogymOlympicFlatBench::mat_8'],
        gripParts: ['TechnogymOlympicBarbellShaft::mat_1', 'TechnogymOlympicBarbellShaft::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barL' },
          { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barR' },
          { body: 'pelvis', targetParts: ['TechnogymOlympicFlatBench::mat_8'], label: 'benchPelvis' },
          { body: 'chest', targetParts: ['TechnogymOlympicFlatBench::mat_8'], label: 'benchBack' },
        ],
      };
    case 'benchFlatBarbell':
      return {
        cushionMeshes: ['TechnogymPureFlatBench::node_5'],
        gripParts: ['TechnogymOlympicBarbellShaft::mat_1', 'TechnogymOlympicBarbellShaft::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barL' },
          { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barR' },
          { body: 'pelvis', targetParts: ['TechnogymPureFlatBench::node_5'], label: 'benchPelvis' },
        ],
      };
    case 'benchInclinePress':
      return {
        cushionMeshes: ['TechnogymOlympicInclineBench::mat_7'],
        gripParts: ['TechnogymOlympicBarbellShaft::mat_1', 'TechnogymOlympicBarbellShaft::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barL' },
          { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barR' },
          { body: 'pelvis', targetParts: ['TechnogymOlympicInclineBench::mat_7'], label: 'inclineSeat' },
          { body: 'chest', targetParts: ['TechnogymOlympicInclineBench::mat_7'], label: 'inclineBack' },
        ],
      };
    case 'benchDeclinePress':
      return {
        cushionMeshes: ['TechnogymOlympicDeclineBench::mat_7'],
        gripParts: ['TechnogymOlympicBarbellShaft::mat_1', 'TechnogymOlympicBarbellShaft::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barL' },
          { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barR' },
          { body: 'pelvis', targetParts: ['TechnogymOlympicDeclineBench::mat_7'], label: 'declineSeat' },
          { body: 'chest', targetParts: ['TechnogymOlympicDeclineBench::mat_7'], label: 'declineBack' },
        ],
      };
    case 'benchDumbbells':
      return {
        cushionMeshes: ['TechnogymPureFlatBench::node_5'],
        gripParts: ['Dumbbell.L::mat_7', 'Dumbbell.R::mat_7', 'Dumbbell.L::mat_10', 'Dumbbell.R::mat_10'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['Dumbbell.L::mat_7', 'Dumbbell.L::mat_10'], label: 'dbL' },
          { body: 'hand.R', targetParts: ['Dumbbell.R::mat_7', 'Dumbbell.R::mat_10'], label: 'dbR' },
          { body: 'pelvis', targetParts: ['TechnogymPureFlatBench::node_5'], label: 'benchSeat' },
        ],
      };
    case 'benchInclineDumbbells':
      return {
        cushionMeshes: ['TechnogymAdjustableInclineBench::node_0'],
        gripParts: ['Dumbbell.L::mat_7', 'Dumbbell.R::mat_7', 'Dumbbell.L::mat_10', 'Dumbbell.R::mat_10'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['Dumbbell.L::mat_7', 'Dumbbell.L::mat_10'], label: 'dbL' },
          { body: 'hand.R', targetParts: ['Dumbbell.R::mat_7', 'Dumbbell.R::mat_10'], label: 'dbR' },
          { body: 'pelvis', targetParts: ['TechnogymAdjustableInclineBench::node_0'], label: 'inclineSeat' },
          { body: 'chest', targetParts: ['TechnogymAdjustableInclineBench::node_0'], label: 'inclineBack' },
        ],
      };
    case 'benchDeclineDumbbells':
      return {
        cushionMeshes: ['TechnogymPureDeclineBench::mat_6'],
        gripParts: ['Dumbbell.L::mat_7', 'Dumbbell.R::mat_7', 'Dumbbell.L::mat_10', 'Dumbbell.R::mat_10'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['Dumbbell.L::mat_7', 'Dumbbell.L::mat_10'], label: 'dbL' },
          { body: 'hand.R', targetParts: ['Dumbbell.R::mat_7', 'Dumbbell.R::mat_10'], label: 'dbR' },
          { body: 'pelvis', targetParts: ['TechnogymPureDeclineBench::mat_6'], label: 'declineSeat' },
        ],
      };
    case 'benchOnly':
      return {
        cushionMeshes: ['TechnogymPureFlatBench::node_5'],
        contactTargets: [{ body: 'pelvis', targetParts: ['TechnogymPureFlatBench::node_5'], label: 'benchSeat' }],
      };
    case 'squatRack':
    case 'deadliftPlatform':
    case 'freeBarbell':
    case 'floorMatBarbell':
      return {
        cushionMeshes: kind === 'floorMatBarbell' ? ['TechnogymFloorMat::node_1'] : [],
        gripParts: ['TechnogymOlympicBarbellShaft::mat_1', 'TechnogymOlympicBarbellShaft::mat_0'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barL' },
          { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft::mat_1'], label: 'barR' },
        ],
      };
    case 'dumbbells':
      return {
        gripParts: ['Dumbbell.L::mat_7', 'Dumbbell.R::mat_7', 'Dumbbell.L::mat_10', 'Dumbbell.R::mat_10'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['Dumbbell.L::mat_7', 'Dumbbell.L::mat_10'], label: 'dbL' },
          { body: 'hand.R', targetParts: ['Dumbbell.R::mat_7', 'Dumbbell.R::mat_10'], label: 'dbR' },
        ],
      };
    case 'kettlebellSingle':
      return {
        gripParts: ['Kettlebell.Center::mat_7', 'Kettlebell.Center::mat_3'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['Kettlebell.Center::mat_7'], label: 'kbL' },
          { body: 'hand.R', targetParts: ['Kettlebell.Center::mat_7'], label: 'kbR' },
        ],
      };
    case 'kettlebellDouble':
      return {
        gripParts: ['Kettlebell.L::mat_7', 'Kettlebell.R::mat_7'],
        contactTargets: [
          { body: 'hand.L', targetParts: ['Kettlebell.L::mat_7'], label: 'kbL' },
          { body: 'hand.R', targetParts: ['Kettlebell.R::mat_7'], label: 'kbR' },
        ],
      };
    case 'legExtensionMachine':
      return {
        cushionMeshes: ['LegExtensionFrame::mat_8', 'LegExtensionArm::mat_8'],
        contactTargets: [
          { body: 'pelvis', targetParts: ['LegExtensionFrame::mat_8'], label: 'legExtSeat' },
          { body: 'chest', targetParts: ['LegExtensionFrame::mat_8'], label: 'legExtBack' },
          { body: 'shin.L', targetParts: ['LegExtensionArm::mat_8'], label: 'legExtRollerL' },
          { body: 'shin.R', targetParts: ['LegExtensionArm::mat_8'], label: 'legExtRollerR' },
        ],
      };
    case 'legCurlMachine':
      return {
        cushionMeshes: ['LegCurlFrame::mat_9', 'LegCurlArm::mat_9'],
        contactTargets: [
          { body: 'pelvis', targetParts: ['LegCurlFrame::mat_9'], label: 'legCurlBench' },
          { body: 'shin.L', targetParts: ['LegCurlArm::mat_9'], label: 'legCurlRollerL' },
          { body: 'shin.R', targetParts: ['LegCurlArm::mat_9'], label: 'legCurlRollerR' },
        ],
      };
    case 'legPressMachine':
      return {
        cushionMeshes: ['LegPressFrame::mat_7'],
        footplateParts: ['LegPressSled::mat_6', 'LegPressSled::mat_8'],
        contactTargets: [
          { body: 'pelvis', targetParts: ['LegPressFrame::mat_7'], label: 'legPressSeat' },
          { body: 'chest', targetParts: ['LegPressFrame::mat_7'], label: 'legPressBack' },
          { body: 'foot.L', targetParts: ['LegPressSled::mat_6', 'LegPressSled::mat_8'], label: 'legPressFootL' },
          { body: 'foot.R', targetParts: ['LegPressSled::mat_6', 'LegPressSled::mat_8'], label: 'legPressFootR' },
        ],
      };
    default:
      return null;
  }
}

// ============================================================================
// 4. GATE 4: WEIGHT-PLATE LOGO, TEXTURE VARIANCE & NORMAL AUDIT (ALL 121 GLBs)
// ============================================================================
const PLATE_LOADED_GLBS = new Set([
  'barbell_plates.glb',
  'lm_smith_bar.glb',
  'lm_smith_frame.glb',
  'fp_weight_plate.glb',
  'fp_ez_bar.glb',
  'fp_trap_bar.glb',
  'leg_extension_arm.glb',
  'leg_press_sled.glb',
  'sm_chest_press_arm_l.glb',
  'sm_chest_press_arm_r.glb',
  'sm_incline_chest_arm_l.glb',
  'sm_incline_chest_arm_r.glb',
  'sm_shoulder_press_arm_l.glb',
  'sm_shoulder_press_arm_r.glb',
  'sm_row_arm_l.glb',
  'sm_row_arm_r.glb',
  'sm_tbar_row_arm.glb',
  'sm_pulldown_arm_l.glb',
  'sm_pulldown_arm_r.glb',
  'sm_pullover_frame.glb',
  'sm_seated_dip_arm_l.glb',
  'sm_seated_dip_arm_r.glb',
  'lm_hack_squat_sled.glb',
  'lm_seated_calf_arm.glb',
  'lm_rear_kick_arm.glb',
  'lm_hip_thrust_arm.glb',
  'lm_deadlift_arm.glb',
]);

function checkDiscFaceNormalsPca(positions, indices, centroid, u3, span3) {
  if (span3 < 0.005) return { flippedPosFace: false, flippedNegFace: false };
  let posOut = 0, posIn = 0, negOut = 0, negIn = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2];
    const bx = positions[i1], by = positions[i1 + 1], bz = positions[i1 + 2];
    const cx = positions[i2], cy = positions[i2 + 1], cz = positions[i2 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen < 1e-9) continue;
    const nDot = (nx * u3[0] + ny * u3[1] + nz * u3[2]) / nLen;
    if (Math.abs(nDot) < 0.60) continue;
    const mx = (ax + bx + cx) / 3 - centroid[0];
    const my = (ay + by + cy) / 3 - centroid[1];
    const mz = (az + bz + cz) / 3 - centroid[2];
    const proj = mx * u3[0] + my * u3[1] + mz * u3[2];
    if (proj > span3 * 0.22) {
      if (nDot > 0) posOut++; else posIn++;
    } else if (proj < -span3 * 0.22) {
      if (nDot < 0) negOut++; else negIn++;
    }
  }
  return {
    posOut, posIn, negOut, negIn,
    flippedPosFace: posIn > posOut && posIn >= 4,
    flippedNegFace: negIn > negOut && negIn >= 4,
  };
}

function runGate4WeightPlates() {
  const allGlbs = fs.readdirSync(EQ_DIR).filter((f) => f.endsWith('.glb')).sort();
  const imgTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fit3d-plate-tex-'));
  const docs = new Map();
  const imgKeys = [];

  try {
    for (const f of allGlbs) {
      if (!PLATE_LOADED_GLBS.has(f)) continue;
      const doc = loadGlbDoc(path.join(EQ_DIR, f));
      const imgs = [];
      (doc.images || []).forEach((img, idx) => {
        const data = img.data || img.bytes || img.buffer;
        if (!data) return;
        const ext = img.mimeType?.includes('png') ? 'png' : 'jpg';
        const key = `${f.replace('.glb', '')}__img${idx}.${ext}`;
        fs.writeFileSync(path.join(imgTmpDir, key), Buffer.from(data));
        imgs.push({ idx, key, bytes: data.length });
        imgKeys.push(key);
      });
      docs.set(f, { doc, imgs });
    }

    let pilStats = {};
    if (imgKeys.length > 0) {
      const pyOut = execFileSync(
        'python3',
        [
          '-c',
          `
import os, json
from PIL import Image, ImageStat
d = ${JSON.stringify(imgTmpDir)}
res = {}
for fn in sorted(os.listdir(d)):
    try:
        im = Image.open(os.path.join(d, fn)).convert('RGB')
        st = ImageStat.Stat(im)
        res[fn] = {'w': im.size[0], 'h': im.size[1], 'mean': [round(x,1) for x in st.mean], 'maxStd': round(max(st.stddev), 2)}
    except Exception as e:
        res[fn] = {'error': str(e)}
print(json.dumps(res))
`,
        ],
        { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }
      );
      pilStats = JSON.parse(pyOut);
    }

    const defects = [];
    let platesAudited = 0;

    for (const [f, { doc, imgs }] of docs.entries()) {
      const imgByIdx = new Map(imgs.map((x) => [x.idx, { ...x, ...(pilStats[x.key] || {}) }]));
      const exp = explodeDocComponents(doc, 2e-4);
      const plates = [];

      for (const p of exp.parts) {
        const pca = analyzeComponentPca(p.positions, p.indices);
        if (!pca || pca.triCount < 16) continue;
        // Tilt-invariant weight-plate disc detection via PCA spans + radial rim circularity!
        const [d1, d2, thick] = pca.spans;
        const pos = p.positions;
        const nv = pos.length / 3;
        let maxR = 0;
        const rs = new Float32Array(nv);
        for (let vi = 0; vi < nv; vi++) {
          const r = Math.hypot(
            pos[vi * 3] - pca.centroid[0],
            pos[vi * 3 + 1] - pca.centroid[1],
            pos[vi * 3 + 2] - pca.centroid[2]
          );
          rs[vi] = r;
          if (r > maxR) maxR = r;
        }
        let nearRimCnt = 0;
        for (let vi = 0; vi < nv; vi++) if (rs[vi] > 0.78 * maxR) nearRimCnt++;
        const nearRim = nearRimCnt / Math.max(1, nv);

        const isDedicated = /barbell_plates|smith_bar|smith_frame|weight_plate|ez_bar|trap_bar/.test(f);
        const isCircularDisc =
          d1 >= 0.28 &&
          d1 <= 0.48 &&
          d2 >= 0.28 &&
          d1 / Math.max(d2, 1e-4) <= 1.14 &&
          thick >= 0.014 &&
          thick <= 0.095 &&
          d2 / Math.max(thick, 1e-4) >= 3.2 &&
          nearRim >= 0.70;
        if (!isCircularDisc) continue;

        // Ignore yellow structural frames and centerline leather cushions (< 0.35 m at X=0 on non-dedicated machines)
        const mat = doc.materials[p.materialIndex] || {};
        const pbr = mat.pbrMetallicRoughness || {};
        const baseCol = pbr.baseColorFactor;
        const isYellowFrame = baseCol && baseCol[0] > 0.35 && baseCol[1] > 0.25 && baseCol[2] < 0.08;
        if (isYellowFrame) continue;
        if (!isDedicated && d1 < 0.35 && Math.abs(p.bounds.center[0]) < 0.12) continue;

        const texRef = pbr.baseColorTexture;
        const imgStat = texRef && doc.textures?.[texRef.index] ? imgByIdx.get(doc.textures[texRef.index].source) : null;
        const hasUv = Boolean(p.uvs && p.uvs.length > 0);
        const normals = checkDiscFaceNormalsPca(p.positions, p.indices, pca.centroid, pca.u3, thick);
        const maxStd = imgStat?.maxStd ?? null;
        const hasLogo = Boolean(texRef && hasUv && maxStd !== null && maxStd >= THRESHOLDS.minPlateLogoStd);

        plates.push({
          compName: p.name,
          center: p.bounds.center.map((x) => +x.toFixed(3)),
          diameter: +d1.toFixed(3),
          thick: +thick.toFixed(3),
          hasTex: Boolean(texRef),
          hasUv,
          maxStd,
          imgBytes: imgStat?.bytes ?? null,
          baseColor: baseCol ? baseCol.slice(0, 3).map((x) => +x.toFixed(3)) : null,
          hasLogo,
          normals,
        });
      }

      // Group stacked plates per horn to identify outer & inner exposed faces (middle sandwiched plates on 3-plate storage horns aren't exposed faces!)
      const clusters = new Map();
      for (const pl of plates) {
        const side = pl.center[0] >= 0 ? '+X' : '-X';
        const key = `${side}_${Math.round(pl.center[1] * 4)}_${Math.round(pl.center[2] * 4)}`;
        if (!clusters.has(key)) clusters.set(key, []);
        clusters.get(key).push(pl);
      }
      for (const list of clusters.values()) {
        list.sort((a, b) => Math.abs(b.center[0]) - Math.abs(a.center[0]));
        list[0].role = 'outer';
        if (list.length > 1) list[list.length - 1].role = 'inner';
        for (let k = 1; k < list.length - 1; k++) list[k].role = 'sandwiched_middle';
      }

      for (const pl of plates) {
        platesAudited++;
        if (pl.role === 'sandwiched_middle') continue;
        if (!pl.hasLogo || pl.normals.flippedPosFace || pl.normals.flippedNegFace) {
          defects.push({
            glb: f,
            compName: pl.compName,
            role: pl.role || 'standalone',
            center: pl.center,
            diameter: pl.diameter,
            reason: !pl.hasTex
              ? `untextured_plate (baseColor=${JSON.stringify(pl.baseColor)})`
              : !pl.hasUv
                ? 'missing_uvs'
                : pl.maxStd === null || pl.maxStd < THRESHOLDS.minPlateLogoStd
                  ? `unbranded_or_solid_texture (maxStd=${pl.maxStd} < ${THRESHOLDS.minPlateLogoStd}, ${pl.imgBytes}B)`
                  : `flipped_normals`,
          });
        }
      }
    }

    return { totalGlbs: allGlbs.length, plateGlbsChecked: docs.size, platesAudited, defects };
  } finally {
    fs.rmSync(imgTmpDir, { recursive: true, force: true });
  }
}

// ============================================================================
// 5. SELECT TRAJECTORIES & RUN GATES 1, 2, 3, 5 ACROSS 21 PHASES
// ============================================================================
const { rig, skinProbes } = loadFullRigInNode();
const scene = new THREE.Scene();
const equipment = new GymEquipmentManager(scene);
const physics = new HalfPhysicsSolver();
scene.add(rig.root);
const uniqueGlbsMounted = mountAllEquipmentGlbsInNode(equipment);

const allRaw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/exercises.json'), 'utf8'));
const byId = new Map(allRaw.map((e) => [e.id, e]));

function selectTargetTrajectories() {
  if (IDS_ARG) {
    return IDS_ARG.split(',')
      .map((s) => s.trim())
      .filter((id) => byId.has(id))
      .map((id) => {
        const ex = byId.get(id);
        const spec = compileExerciseAnimation(ex);
        return {
          id,
          name: ex.name,
          title: COMMERCIAL_BY_ID.get(id)?.title || ex.name,
          equipmentKind: spec.equipmentKind || 'none',
          archetype: spec.archetype,
          curated: COMMERCIAL_BY_ID.has(id),
          coveredIds: [id],
          spec,
        };
      });
  }
  if (MODE === 'curated') {
    return COMMERCIAL_GYM_LIBRARY.map((c) => byId.get(c.id))
      .filter(Boolean)
      .map((ex) => {
        const spec = compileExerciseAnimation(ex);
        return {
          id: ex.id,
          name: ex.name,
          title: COMMERCIAL_BY_ID.get(ex.id)?.title || ex.name,
          equipmentKind: spec.equipmentKind || 'none',
          archetype: spec.archetype,
          curated: true,
          coveredIds: [ex.id],
          spec,
        };
      });
  }
  if (MODE === 'full') {
    return allRaw.map((ex) => {
      const spec = compileExerciseAnimation(ex);
      return {
        id: ex.id,
        name: ex.name,
        title: COMMERCIAL_BY_ID.get(ex.id)?.title || ex.name,
        equipmentKind: spec.equipmentKind || 'none',
        archetype: spec.archetype,
        curated: COMMERCIAL_BY_ID.has(ex.id),
        coveredIds: [ex.id],
        spec,
      };
    });
  }

  // Default: mode=unique (394 unique trajectories covering all 1,324 exercises!)
  const hashBones = ['pelvis', 'spine_03', 'head', 'hand.L', 'hand.R', 'foot.L', 'foot.R'];
  const vTmp = new THREE.Vector3();
  const q3 = (n) => Math.round(n * 200);
  const ordered = [
    ...COMMERCIAL_GYM_LIBRARY.map((c) => byId.get(c.id)).filter(Boolean),
    ...allRaw.filter((e) => !COMMERCIAL_BY_ID.has(e.id)),
  ];
  const picked = [];
  const sigToIds = new Map();
  const seenIds = new Set();

  for (const ex of ordered) {
    if (seenIds.has(ex.id)) continue;
    seenIds.add(ex.id);
    const spec = compileExerciseAnimation(ex);
    const kind = spec.equipmentKind || 'none';
    equipment.setActive(kind);

    const poseParts = [];
    for (const ph of [0.0, 0.5]) {
      rig.resetPose();
      spec.evaluate(rig, equipment, ph);
      scene.updateMatrixWorld(true);
      physics.resolveAndAudit(rig, equipment, kind, { enforce: true, audit: false });
      equipment.syncDynamicProps(rig, kind);
      scene.updateMatrixWorld(true);
      for (const bn of hashBones) {
        rig.getBoneWorldPosition(bn, vTmp);
        poseParts.push(q3(vTmp.x), q3(vTmp.y), q3(vTmp.z));
      }
    }
    const cam = spec.camera
      ? [...(spec.camera.pos || []), ...(spec.camera.target || [])].map((n) => Math.round(n * 20)).join(',')
      : '';
    const sig = `${kind}|${cam}|${poseParts.join(',')}`;
    const isCurated = COMMERCIAL_BY_ID.has(ex.id);
    if (!sigToIds.has(sig)) sigToIds.set(sig, []);
    sigToIds.get(sig).push(ex.id);
    if (isCurated || sigToIds.get(sig).length === 1) {
      picked.push({
        id: ex.id,
        name: ex.name,
        title: COMMERCIAL_BY_ID.get(ex.id)?.title || ex.name,
        equipmentKind: kind,
        archetype: spec.archetype,
        curated: isCurated,
        sig,
        spec,
      });
    }
  }
  for (const u of picked) u.coveredIds = sigToIds.get(u.sig) || [u.id];
  return picked;
}

const targets = selectTargetTrajectories();
const PHASES = Array.from({ length: PHASE_COUNT }, (_, i) => +(i / (PHASE_COUNT - 1)).toFixed(4));
console.log(
  `[audit:deep] Mode=${MODE} | trajectories=${targets.length} × ${PHASES.length} phases (${targets.length * PHASES.length} frames) | GLBs mounted=${uniqueGlbsMounted}`
);

const gate4 = SKIP_PLATES ? { totalGlbs: 0, plateGlbsChecked: 0, platesAudited: 0, defects: [] } : runGate4WeightPlates();

// Helper functions for Gates 1, 2, 3, 5
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _u1 = new THREE.Vector3();
const _hQ = new THREE.Quaternion();
const _fPos = new THREE.Vector3();
const _wPos = new THREE.Vector3();
const _gPos = new THREE.Vector3();
const _handBarAxis = new THREE.Vector3();
const _handPalmDir = new THREE.Vector3();
const _handFingerDir = new THREE.Vector3();
const _forearmDir = new THREE.Vector3();
const _vToHandle = new THREE.Vector3();
const _tmpPt3 = [0, 0, 0];

function measurePointToMeshes(px, py, pz, meshes) {
  let minD2 = Infinity;
  let bestMeshKey = null;
  let bestPt = null;
  for (let mi = 0; mi < meshes.length; mi++) {
    const m = meshes[mi];
    if (isPointInsideMeshWorld(px, py, pz, m)) {
      return { distM: 0, inside: true, meshKey: m.meshKey, pt: [px, py, pz] };
    }
    if (aabbPointDistSq(px, py, pz, m.aabb) >= minD2) continue;
    const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
    for (let ti = 0; ti < n; ti++) {
      const bi = ti * 6;
      const dx = px < tb[bi] ? tb[bi] - px : px > tb[bi + 3] ? px - tb[bi + 3] : 0;
      const dy = py < tb[bi + 1] ? tb[bi + 1] - py : py > tb[bi + 4] ? py - tb[bi + 4] : 0;
      const dz = pz < tb[bi + 2] ? tb[bi + 2] - pz : pz > tb[bi + 5] ? pz - tb[bi + 5] : 0;
      if (dx * dx + dy * dy + dz * dz >= minD2) continue;
      const o = ti * 9;
      const d2 = closestPointOnTriSq(
        px, py, pz,
        wt[o], wt[o + 1], wt[o + 2],
        wt[o + 3], wt[o + 4], wt[o + 5],
        wt[o + 6], wt[o + 7], wt[o + 8],
        _tmpPt3
      );
      if (d2 < minD2) {
        minD2 = d2;
        bestMeshKey = m.meshKey;
        bestPt = [_tmpPt3[0], _tmpPt3[1], _tmpPt3[2]];
      }
    }
  }
  return { distM: minD2 < Infinity ? Math.sqrt(minD2) : Infinity, inside: false, meshKey: bestMeshKey, pt: bestPt };
}

function measureVerticalSeatGap(skinXYZ, cushionMeshes) {
  const nPts = skinXYZ.length / 3;
  if (nPts === 0 || cushionMeshes.length === 0) return null;
  let minSkinY = Infinity;
  for (let i = 1; i < skinXYZ.length; i += 3) if (skinXYZ[i] < minSkinY) minSkinY = skinXYZ[i];

  let bestSignedGap = Infinity;
  let deepestSinkM = 0;
  let matchedTopY = null;
  let matchedMeshKey = null;
  let directHits = 0;

  for (let i = 0; i < nPts; i++) {
    const vx = skinXYZ[i * 3], vy = skinXYZ[i * 3 + 1], vz = skinXYZ[i * 3 + 2];
    if (vy > minSkinY + 0.050) continue;
    let topSurfYHere = -Infinity;
    let hitKey = null;
    for (let mi = 0; mi < cushionMeshes.length; mi++) {
      const m = cushionMeshes[mi];
      const b = m.aabb;
      if (vx < b[0] - 0.005 || vx > b[3] + 0.005 || vz < b[2] - 0.005 || vz > b[5] + 0.005) continue;
      const wt = m.worldTris, tb = m.triBounds, tc = m.triCount;
      for (let ti = 0; ti < tc; ti++) {
        const bi = ti * 6;
        if (vx < tb[bi] - 1e-4 || vx > tb[bi + 3] + 1e-4 || vz < tb[bi + 2] - 1e-4 || vz > tb[bi + 5] + 1e-4) continue;
        const o = ti * 9;
        const ax = wt[o], ay = wt[o + 1], az = wt[o + 2];
        const bx = wt[o + 3], by = wt[o + 4], bz = wt[o + 5];
        const cx = wt[o + 6], cy = wt[o + 7], cz = wt[o + 8];
        const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
        const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen < 1e-9 || ny / nLen < 0.35) continue;
        const v0x = cx - ax, v0z = cz - az, v1x = bx - ax, v1z = bz - az, v2x = vx - ax, v2z = vz - az;
        const det = v0x * v1z - v1x * v0z;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det;
        const u = (v2x * v1z - v1x * v2z) * inv;
        const v = (v0x * v2z - v2x * v0z) * inv;
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1 + 1e-4) {
          const yHit = ay + u * (cy - ay) + v * (by - ay);
          if (yHit < vy + 0.12 && yHit > topSurfYHere) {
            topSurfYHere = yHit;
            hitKey = m.meshKey;
          }
        }
      }
    }
    if (topSurfYHere > -Infinity) {
      directHits++;
      const gap = vy - topSurfYHere;
      if (gap < bestSignedGap) { bestSignedGap = gap; matchedTopY = topSurfYHere; matchedMeshKey = hitKey; }
      if (gap < 0 && -gap > deepestSinkM) deepestSinkM = -gap;
    }
  }

  if (directHits === 0) {
    let bestD = Infinity;
    let skinYAtBest = minSkinY;
    for (let i = 0; i < nPts; i++) {
      const vx = skinXYZ[i * 3], vy = skinXYZ[i * 3 + 1], vz = skinXYZ[i * 3 + 2];
      if (vy > minSkinY + 0.05) continue;
      const r = measurePointToMeshes(vx, vy, vz, cushionMeshes);
      if (r.distM < bestD) {
        bestD = r.distM;
        matchedMeshKey = r.meshKey;
        skinYAtBest = vy;
        matchedTopY = r.pt ? r.pt[1] : null;
      }
    }
    if (bestD < Infinity) bestSignedGap = matchedTopY !== null ? skinYAtBest - matchedTopY : bestD;
  }

  if (!Number.isFinite(bestSignedGap)) return null;
  return {
    directHits,
    gapMm: Math.round(bestSignedGap * 1000),
    sinkMm: Math.round(deepestSinkM * 1000),
    minGluteSkinY: +minSkinY.toFixed(4),
    seatTopY: matchedTopY !== null ? +matchedTopY.toFixed(4) : null,
    meshKey: matchedMeshKey,
  };
}

function measureCloudToMeshes(skinXYZ, targetMeshes) {
  const nPts = skinXYZ.length / 3;
  if (nPts === 0 || targetMeshes.length === 0) return null;
  let minDistM = Infinity, maxPenM = 0, insideCount = 0, bestMeshKey = null;
  for (let i = 0; i < nPts; i++) {
    const px = skinXYZ[i * 3], py = skinXYZ[i * 3 + 1], pz = skinXYZ[i * 3 + 2];
    const r = measurePointToMeshes(px, py, pz, targetMeshes);
    if (r.inside) {
      insideCount++;
      minDistM = 0;
      bestMeshKey = r.meshKey;
      let bMinD2 = Infinity;
      for (const m of targetMeshes) {
        if (m.meshKey !== r.meshKey) continue;
        const wt = m.worldTris, tb = m.triBounds, tc = m.triCount;
        for (let ti = 0; ti < tc; ti++) {
          const bi = ti * 6;
          const dx = px < tb[bi] ? tb[bi] - px : px > tb[bi + 3] ? px - tb[bi + 3] : 0;
          const dy = py < tb[bi + 1] ? tb[bi + 1] - py : py > tb[bi + 4] ? py - tb[bi + 4] : 0;
          const dz = pz < tb[bi + 2] ? tb[bi + 2] - pz : pz > tb[bi + 5] ? pz - tb[bi + 5] : 0;
          if (dx * dx + dy * dy + dz * dz >= bMinD2) continue;
          const o = ti * 9;
          const d2 = closestPointOnTriSq(px, py, pz, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8], null);
          if (d2 < bMinD2) bMinD2 = d2;
        }
      }
      if (bMinD2 < Infinity && Math.sqrt(bMinD2) > maxPenM) maxPenM = Math.sqrt(bMinD2);
    } else if (r.distM < minDistM) {
      minDistM = r.distM;
      bestMeshKey = r.meshKey;
    }
  }
  return { gapMm: minDistM < Infinity ? Math.round(minDistM * 1000) : 9999, penMm: Math.round(maxPenM * 1000), insideCount, meshKey: bestMeshKey };
}

function inspectGripAgainstMeshes(rigObj, side, gripMeshes) {
  rigObj.getGripWorldPosition(side, _gPos);
  rigObj.getBoneWorldPosition(`hand.${side}`, _wPos);
  rigObj.getBoneWorldPosition(`forearm.${side}`, _fPos);
  rigObj.bones.get(`hand.${side}`).getWorldQuaternion(_hQ);

  _handBarAxis.set(1, 0, 0).applyQuaternion(_hQ).normalize();
  _handFingerDir.set(0, 1, 0).applyQuaternion(_hQ).normalize();
  _handPalmDir.set(0, 0, 1).applyQuaternion(_hQ).normalize();
  _forearmDir.subVectors(_wPos, _fPos).normalize();
  const wristAngleDeg = +(Math.acos(THREE.MathUtils.clamp(_forearmDir.dot(_handFingerDir), -1, 1)) * 180 / Math.PI).toFixed(1);

  let anchorResidualMm = 0;
  let ikClampReason = null;
  const anchor = rigObj.anchors?.get(`hand.${side}`);
  if (anchor && anchor.anchorPos) {
    anchorResidualMm = +(_gPos.distanceTo(anchor.anchorPos) * 1000).toFixed(1);
    if (anchorResidualMm > 5.0) {
      const sh = rigObj.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
      const curArmLen = sh.distanceTo(_wPos);
      const maxArm = rigObj.metrics.upperArmLen + rigObj.metrics.forearmLen;
      const maxBend = anchor.opts?.maxBendDeg ?? 108;
      const physMin = Math.sqrt(
        Math.max(
          0.0004,
          rigObj.metrics.upperArmLen ** 2 +
            rigObj.metrics.forearmLen ** 2 -
            2 * rigObj.metrics.upperArmLen * rigObj.metrics.forearmLen * Math.cos(((180 - maxBend) * Math.PI) / 180)
        )
      );
      if (Math.abs(curArmLen - physMin) < 0.008) ikClampReason = `elbow_maxBendDeg_clamp(${maxBend}deg)`;
      else if (curArmLen > maxArm - 0.015) ikClampReason = 'arm_overstretched';
      else ikClampReason = 'ik_residual';
    }
  }

  const surf = measurePointToMeshes(_gPos.x, _gPos.y, _gPos.z, gripMeshes);
  const surfDistMm = surf.distM < Infinity ? +(surf.distM * 1000).toFixed(1) : 9999;

  let bestComp = null, bestCenterDist = Infinity, bestClosestPt = null, bestAxisWorld = null, bestMeshKey = null;
  for (const m of gripMeshes) {
    const mw = m.matrixWorld;
    for (const c of m.components || []) {
      const pca = c.pca;
      if (!pca || pca.triCount < 8) continue;
      if (pca.length < 0.035 && m.components.length > 1) continue;
      _pA.set(pca.pA[0], pca.pA[1], pca.pA[2]).applyMatrix4(mw);
      _pB.set(pca.pB[0], pca.pB[1], pca.pB[2]).applyMatrix4(mw);
      const pt = [0, 0, 0];
      const d = pointToSegmentDist(_gPos.x, _gPos.y, _gPos.z, _pA.x, _pA.y, _pA.z, _pB.x, _pB.y, _pB.z, pt);
      if (d < bestCenterDist) {
        bestCenterDist = d;
        bestComp = c;
        bestClosestPt = pt;
        _u1.subVectors(_pB, _pA);
        if (_u1.lengthSq() > 1e-10) _u1.normalize(); else _u1.set(1, 0, 0);
        bestAxisWorld = [_u1.x, _u1.y, _u1.z];
        bestMeshKey = `${m.meshKey}[${c.compName}]`;
      }
    }
  }

  const isStraightBar = Boolean(bestComp?.pca?.isStraightBar);
  const centerlineDistMm = bestCenterDist < Infinity ? +(bestCenterDist * 1000).toFixed(1) : 9999;
  let axisDot = null, axisAngleDeg = null, palmDot = null;
  if (bestComp && bestAxisWorld) {
    axisDot = +Math.abs(
      _handBarAxis.x * bestAxisWorld[0] + _handBarAxis.y * bestAxisWorld[1] + _handBarAxis.z * bestAxisWorld[2]
    ).toFixed(3);
    axisAngleDeg = +(Math.acos(THREE.MathUtils.clamp(axisDot, 0, 1)) * 180 / Math.PI).toFixed(1);
    const palmBaseX = _wPos.x + _handFingerDir.x * 0.055;
    const palmBaseY = _wPos.y + _handFingerDir.y * 0.055;
    const palmBaseZ = _wPos.z + _handFingerDir.z * 0.055;
    _vToHandle.set(bestClosestPt[0] - palmBaseX, bestClosestPt[1] - palmBaseY, bestClosestPt[2] - palmBaseZ);
    if (_vToHandle.lengthSq() > 1e-6) {
      _vToHandle.normalize();
      palmDot = +_handPalmDir.dot(_vToHandle).toFixed(3);
    }
  }

  return {
    side,
    anchorResidualMm,
    ikClampReason,
    surfDistMm,
    centerlineDistMm,
    isStraightBar,
    axisDot,
    axisAngleDeg,
    palmDot,
    wristAngleDeg,
    handleMesh: bestMeshKey,
  };
}

function resolveSkinProbesForBody(bodyKey) {
  const map = {
    pelvis: skinProbes.pelvisGlutes,
    'foot.L': skinProbes.footSoleL, 'foot.R': skinProbes.footSoleR,
    'knee.L': skinProbes.kneeL, 'knee.R': skinProbes.kneeR,
    'thigh.L': skinProbes.thighL, 'thigh.R': skinProbes.thighR,
    'shin.L': skinProbes.shinL, 'shin.R': skinProbes.shinR,
    chest: [...skinProbes.chestBack, ...skinProbes.chestFront],
    spine_03: [...skinProbes.chestBack, ...skinProbes.chestFront],
    back: skinProbes.chestBack, upperBack: skinProbes.chestBack,
    midTorso: [...skinProbes.chestBack, ...skinProbes.chestFront],
    'elbow.L': skinProbes.elbowL, 'elbow.R': skinProbes.elbowR,
    'upperArm.L': skinProbes.upperArmL, 'upperArm.R': skinProbes.upperArmR,
    'forearm.L': skinProbes.forearmL, 'forearm.R': skinProbes.forearmR,
    'shoulder.L': skinProbes.shoulderL, 'shoulder.R': skinProbes.shoulderR,
  };
  return map[bodyKey] || null;
}

function splitPairedGripMeshes(allGripMeshes) {
  const left = [], right = [], shared = [];
  for (const m of allGripMeshes) {
    if (/_ArmL|_PadL|\.L\b|HandleL|Handle\.L|Dumbbell\.L|Kettlebell\.L/i.test(m.meshKey)) left.push(m);
    else if (/_ArmR|_PadR|\.R\b|HandleR|Handle\.R|Dumbbell\.R|Kettlebell\.R/i.test(m.meshKey)) right.push(m);
    else shared.push(m);
  }
  return { L: left.length ? [...left, ...shared] : allGripMeshes, R: right.length ? [...right, ...shared] : allGripMeshes };
}

const NON_SEAT_KINDS = new Set([
  'none', 'floorMat', 'floorMatWide', 'floorMatBarbell',
  'assistedPullupMachine', 'assistedDipMachine', 'tbarRowMachine',
  'romanChair', 'ghdBench', 'standingCalfMachine', 'rearKickMachine',
  'leverageDeadliftMachine', 'hackSquatMachine', 'bosuBall', 'bosuBallDumbbells',
  'foamRoller', 'plyoBox', 'plyoBoxDumbbells', 'abWheel', 'dipTower', 'pullupRig',
  'squatRack', 'deadliftPlatform', 'freeBarbell', 'dumbbells', 'kettlebellSingle', 'kettlebellDouble',
  'cableFly', 'cablePushdown', 'cableRopePushdown', 'cableOverheadRope', 'cableCrunch', 'cableAnkle', 'cableAnkleOut',
]);

const NON_FLOOR_FOOT_KINDS = new Set([
  'dipTower', 'pullupRig', 'assistedPullupMachine', 'assistedDipMachine',
  'legExtensionMachine', 'legCurlMachine', 'legPressMachine', 'hackSquatMachine',
  'seatedLegCurlMachine', 'seatedCalfMachine', 'standingCalfMachine', 'rearKickMachine',
  'tbarRowMachine', 'cableRow', 'romanChair', 'ghdBench', 'abCrunchMachine',
  'rotaryTorsoMachine', 'lowerBackMachine', 'stationaryBike', 'ellipticalMachine',
  'stepmillMachine', 'treadmillMachine', 'rowingMachine', 'plyoBox', 'plyoBoxDumbbells',
  'bosuBall', 'bosuBallDumbbells', 'ropeClimb', 'jumpRope',
  'benchDeclinePress', 'benchDeclineDumbbells', 'smithBenchDecline', 'ezBarDecline',
]);

const SOFT_OR_NONBAR_GRIP_RE =
  /pulloverMachine|cableRope|cableCrunch|jumpRope|battleRope|ropeClimb|stretchStrap|band|medicineBall|weightPlate|tireFlip|plyoBox|bosuBall|benchDip/i;
const FLAT_PALM_SUPPORT_RE = /benchDip|pushup|plyoBox|bosuBall/i;
const ONE_ARM_EXERCISE_RE = /\b(one[- ]arm|single[- ]arm|one[- ]hand)\b/i;
const UNILATERAL_LEG_PRESS_RE = /\b(one[- ]leg|single[- ]leg|alternate)\b/i;
const SINGLE_LEG_OR_ONE_FOOT_RE =
  /pistol|single[- ]leg|one[- ]leg|bulgarian|split|side lying|side hip abduction|leg concentration curl|hip_kickback|cableAnkle|bandAnkle/i;
const AIR_OR_SUPINE_FOOT_RE = /jump|burpee|high_knee|skater|mountain|plank|side_plank|crunch|situp|leg_raise|flutter|bicycle|bridge|thrust|superman|bird_dog|back_extension|stretch|kick|donkey|lunge|step_up|calf|run|sprint|walk/i;

const gate1Fails = [];
const gate2Fails = [];
const gate3Fails = [];
const gate5SupportFails = [];
const gate5FootFails = [];
const vTmpPos = new THREE.Vector3();

for (const u of targets) {
  const kind = u.equipmentKind;
  equipment.setActive(kind);
  const baseMeta = equipment.collectAuditMeta(kind) || getPulleysAuditMeta(kind) || getLegacyAuditMeta(kind) || null;

  const worstGrip = { L: null, R: null };
  const worstOrient = { L: null, R: null };
  let worstSeatHover = null, worstSeatSink = null;
  const worstSupport = new Map();
  let worstFootHover = null, worstFootSink = null;
  const isOneArmExercise = ONE_ARM_EXERCISE_RE.test(u.name);
  const isStandingBenchSquat = u.archetype === 'squat' && /bench/i.test(kind);
  const isUnilateralLegPress = kind === 'legPressMachine' && UNILATERAL_LEG_PRESS_RE.test(u.name);

  for (const ph of PHASES) {
    rig.resetPose();
    u.spec.evaluate(rig, equipment, ph);
    scene.updateMatrixWorld(true);
    physics.resolveAndAudit(rig, equipment, kind, { enforce: true, audit: false });
    equipment.syncDynamicProps(rig, kind);
    scene.updateMatrixWorld(true);
    updateBoneSkinMats(rig);

    const visibleMeshes = collectVisibleWorldMeshes(equipment);
    const liveMeta = equipment.collectAuditMeta(kind) || getPulleysAuditMeta(kind) || baseMeta;
    const contactTargets = liveMeta?.contactTargets || [];
    const gripPartSpecs = liveMeta?.gripParts || [];
    const cushionSpecs = liveMeta?.cushionMeshes || [];

    // --- GATE 1 & GATE 2: GRIP DISTANCE + ORIENTATION ---
    const handCT = {
      L: contactTargets.find((ct) => ct.body === 'hand.L' || ct.body === 'handL'),
      R: contactTargets.find((ct) => ct.body === 'hand.R' || ct.body === 'handR'),
    };
    const hasGrips = Boolean(handCT.L || handCT.R || (!liveMeta?.skipAutoGripLinkage && gripPartSpecs.length > 0));
    if (hasGrips) {
      const autoGripMeshes = visibleMeshes.filter((m) => gripPartSpecs.some((s) => matchesTargetSpec(m, s)));
      const pairedAuto = splitPairedGripMeshes(autoGripMeshes);

      const hasAnchorL = Boolean(rig.anchors?.has('hand.L'));
      const hasAnchorR = Boolean(rig.anchors?.has('hand.R'));
      const sideGripResults = {};

      for (const side of ['L', 'R']) {
        // Skip resting non-working hand on explicit one-arm exercises when only the working arm is anchored
        if (isOneArmExercise && hasAnchorL !== hasAnchorR) {
          if (side === 'L' && !hasAnchorL) continue;
          if (side === 'R' && !hasAnchorR) continue;
        }
        const ct = handCT[side];
        if (ct?.phases?.length && !ct.phases.some((ep) => Math.abs(ep - ph) < 0.03)) continue;
        const targetMeshes = ct
          ? visibleMeshes.filter((m) =>
              (Array.isArray(ct.targetParts) ? ct.targetParts : [ct.targetParts]).some((s) => matchesTargetSpec(m, s))
            )
          : pairedAuto[side];
        if (targetMeshes.length === 0) continue;
        sideGripResults[side] = inspectGripAgainstMeshes(rig, side, targetMeshes);
      }

      // On explicit one-arm exercises, audit strictly the active working hand (closest to grip bar/handle)
      // so the non-working idle/bracing hand is never false-flagged even when passing near the bar.
      if (isOneArmExercise && sideGripResults.L && sideGripResults.R) {
        const gL = sideGripResults.L, gR = sideGripResults.R;
        const scoreL = gL.surfDistMm + (gL.isStraightBar ? gL.centerlineDistMm : 0);
        const scoreR = gR.surfDistMm + (gR.isStraightBar ? gR.centerlineDistMm : 0);
        if (scoreL <= scoreR) delete sideGripResults.R;
        else delete sideGripResults.L;
      }

      for (const side of ['L', 'R']) {
        const gRes = sideGripResults[side];
        if (!gRes) continue;
        const failAnchor = gRes.anchorResidualMm > THRESHOLDS.maxAnchorResidualMm;
        const failSurf = gRes.surfDistMm > THRESHOLDS.maxGripSurfaceDistMm;
        const failCenterline = gRes.isStraightBar && gRes.centerlineDistMm > THRESHOLDS.maxCenterlineDistMm;

        if (failAnchor || failSurf || failCenterline) {
          const score = Math.max(gRes.anchorResidualMm, gRes.surfDistMm, gRes.isStraightBar ? gRes.centerlineDistMm : 0);
          if (!worstGrip[side] || score > worstGrip[side]._score) {
            worstGrip[side] = { phase: ph, _score: score, ...gRes };
          }
        }

        const isSoftOrNonBar = SOFT_OR_NONBAR_GRIP_RE.test(kind);
        const isFlatPalm = FLAT_PALM_SUPPORT_RE.test(`${kind} ${u.archetype}`);
        const maxWrist = isFlatPalm ? THRESHOLDS.maxFlatPalmWristDeg : THRESHOLDS.maxWristBendDeg;

        const failAxis =
          !isSoftOrNonBar && gRes.isStraightBar && gRes.surfDistMm <= 35 && gRes.axisDot !== null && gRes.axisDot < THRESHOLDS.minAxisDot;
        const failPalm =
          !isSoftOrNonBar && gRes.isStraightBar && gRes.surfDistMm <= 35 && gRes.palmDot !== null && gRes.palmDot < THRESHOLDS.minPalmDot;
        const failWrist = !isSoftOrNonBar && gRes.surfDistMm <= 35 && gRes.wristAngleDeg > maxWrist;

        if (failAxis || failPalm || failWrist) {
          const sev = (failAxis ? (1 - gRes.axisDot) * 100 : 0) + (failPalm ? 50 : 0) + (failWrist ? gRes.wristAngleDeg - maxWrist : 0);
          if (!worstOrient[side] || sev > worstOrient[side]._score) {
            worstOrient[side] = {
              phase: ph,
              _score: sev,
              flags: [
                ...(failAxis ? [`axis_misaligned(dot=${gRes.axisDot},${gRes.axisAngleDeg}deg)`] : []),
                ...(failPalm ? [`palm_backwards(palmDot=${gRes.palmDot})`] : []),
                ...(failWrist ? [`wrist_bent(${gRes.wristAngleDeg}deg>${maxWrist}deg)`] : []),
              ],
              ...gRes,
            };
          }
        }
      }
    }

    // --- GATE 3: SEATED / LYING SEAT & BENCH CONTACT ---
    const hasPelvisTarget = contactTargets.some((ct) => ct.body === 'pelvis');
    const isSeatCandidate = !NON_SEAT_KINDS.has(kind) && cushionSpecs.length > 0;
    const pelvPos = rig.getBoneWorldPosition('pelvis', vTmpPos);
    if (!isStandingBenchSquat && (isSeatCandidate || hasPelvisTarget) && pelvPos.y < 0.80) {
      const cushionMeshes = visibleMeshes.filter((m) => cushionSpecs.some((s) => matchesTargetSpec(m, s)));
      if (cushionMeshes.length > 0) {
        const sc = measureVerticalSeatGap(skinPoints(skinProbes.pelvisGlutes), cushionMeshes);
        // Require either direct vertical overlap over cushion OR explicit pelvis contactTarget
        if (sc && (sc.directHits > 0 || hasPelvisTarget)) {
          if (sc.gapMm > THRESHOLDS.maxSeatHoverMm && (!worstSeatHover || sc.gapMm > worstSeatHover.gapMm)) {
            worstSeatHover = { phase: ph, ...sc };
          }
          if (sc.sinkMm > THRESHOLDS.maxSeatSinkMm && (!worstSeatSink || sc.sinkMm > worstSeatSink.sinkMm)) {
            worstSeatSink = { phase: ph, ...sc };
          }
        }
      }
    }

    // --- GATE 5A: SUPPORT CONTACT GAPS & PENETRATIONS ---
    const legPressFootResults = [];
    for (const ct of contactTargets) {
      if (!ct || !ct.body || ct.body === 'hand.L' || ct.body === 'hand.R' || ct.body === 'handL' || ct.body === 'handR') continue;
      if (isStandingBenchSquat && ct.body === 'pelvis') continue;
      if (ct.phases?.length && !ct.phases.some((ep) => Math.abs(ep - ph) < 0.03)) continue;
      const probes = resolveSkinProbesForBody(ct.body);
      if (!probes || probes.length === 0) continue;
      const tSpecs = Array.isArray(ct.targetParts) ? ct.targetParts : [ct.targetParts];
      const tMeshes = visibleMeshes.filter((m) => tSpecs.some((s) => matchesTargetSpec(m, s)));
      if (tMeshes.length === 0) continue;

      const res = measureCloudToMeshes(skinPoints(probes), tMeshes);
      if (!res) continue;
      const label = ct.label || `${ct.body}->${tSpecs[0]}`;
      if (isUnilateralLegPress && (ct.body === 'foot.L' || ct.body === 'foot.R')) {
        legPressFootResults.push({ body: ct.body, label, ...res });
        continue;
      }
      if (res.gapMm > THRESHOLDS.maxSupportGapMm || res.penMm > THRESHOLDS.maxSupportPenMm) {
        const score = Math.max(res.gapMm - THRESHOLDS.maxSupportGapMm, res.penMm - THRESHOLDS.maxSupportPenMm);
        const prev = worstSupport.get(label);
        if (!prev || score > prev._score) {
          worstSupport.set(label, { phase: ph, body: ct.body, label, gapMm: res.gapMm, penMm: res.penMm, insideCount: res.insideCount, meshKey: res.meshKey, _score: score });
        }
      }
    }
    if (isUnilateralLegPress && legPressFootResults.length > 0) {
      // Strictly verify the active working foot (closest to sled) stays flush without penetrating!
      legPressFootResults.sort((a, b) => a.gapMm - b.gapMm);
      const active = legPressFootResults[0];
      if (active.gapMm > THRESHOLDS.maxSupportGapMm || active.penMm > THRESHOLDS.maxSupportPenMm) {
        const score = Math.max(active.gapMm - THRESHOLDS.maxSupportGapMm, active.penMm - THRESHOLDS.maxSupportPenMm);
        const prev = worstSupport.get('legPressWorkingFoot');
        if (!prev || score > prev._score) {
          worstSupport.set('legPressWorkingFoot', {
            phase: ph, body: active.body, label: 'legPressWorkingFoot',
            gapMm: active.gapMm, penMm: active.penMm, insideCount: active.insideCount, meshKey: active.meshKey, _score: score,
          });
        }
      }
    }

    // --- GATE 5B: FOOT-TO-FLOOR GROUNDING ---
    const hasFootCT = contactTargets.some((ct) => ct.body === 'foot.L' || ct.body === 'foot.R');
    const isAirMove = AIR_OR_SUPINE_FOOT_RE.test(`${u.archetype} ${u.name}`);
    if (!NON_FLOOR_FOOT_KINDS.has(kind) && !hasFootCT && !isAirMove) {
      const fL = skinPoints(skinProbes.footSoleL);
      const fR = skinPoints(skinProbes.footSoleR);
      let minYL = Infinity, minYR = Infinity;
      for (let i = 1; i < fL.length; i += 3) if (fL[i] < minYL) minYL = fL[i];
      for (let i = 1; i < fR.length; i += 3) if (fR[i] < minYR) minYR = fR[i];
      const isSingleLeg = SINGLE_LEG_OR_ONE_FOOT_RE.test(`${u.archetype} ${u.name} ${kind}`);
      const hoverM = isSingleLeg ? Math.min(minYL, minYR) : Math.max(minYL, minYR);
      const sinkM = Math.max(-minYL, -minYR);
      const hoverMm = Math.round(hoverM * 1000);
      const sinkMm = Math.round(sinkM * 1000);

      if (hoverMm > THRESHOLDS.maxFootHoverMm && hoverMm < 240 && (!worstFootHover || hoverMm > worstFootHover.hoverMm)) {
        worstFootHover = { phase: ph, hoverMm, minSoleLY_mm: Math.round(minYL * 1000), minSoleRY_mm: Math.round(minYR * 1000) };
      }
      if (sinkMm > THRESHOLDS.maxFootSinkMm && (!worstFootSink || sinkMm > worstFootSink.sinkMm)) {
        worstFootSink = { phase: ph, sinkMm, minSoleLY_mm: Math.round(minYL * 1000), minSoleRY_mm: Math.round(minYR * 1000) };
      }
    }
  }

  if (worstGrip.L || worstGrip.R) {
    gate1Fails.push({
      id: u.id, title: u.title, curated: u.curated, equipmentKind: kind, archetype: u.archetype, coveredCount: u.coveredIds.length,
      L: worstGrip.L ? (({ _score, ...r }) => r)(worstGrip.L) : null,
      R: worstGrip.R ? (({ _score, ...r }) => r)(worstGrip.R) : null,
    });
  }
  if (worstOrient.L || worstOrient.R) {
    gate2Fails.push({
      id: u.id, title: u.title, curated: u.curated, equipmentKind: kind, archetype: u.archetype, coveredCount: u.coveredIds.length,
      L: worstOrient.L ? (({ _score, ...r }) => r)(worstOrient.L) : null,
      R: worstOrient.R ? (({ _score, ...r }) => r)(worstOrient.R) : null,
    });
  }
  if (worstSeatHover || worstSeatSink) {
    gate3Fails.push({
      id: u.id, title: u.title, curated: u.curated, equipmentKind: kind, archetype: u.archetype, coveredCount: u.coveredIds.length,
      hover: worstSeatHover, sink: worstSeatSink,
    });
  }
  if (worstSupport.size > 0) {
    gate5SupportFails.push({
      id: u.id, title: u.title, curated: u.curated, equipmentKind: kind, archetype: u.archetype, coveredCount: u.coveredIds.length,
      issues: Array.from(worstSupport.values()).map(({ _score, ...r }) => r),
    });
  }
  if (worstFootHover || worstFootSink) {
    gate5FootFails.push({
      id: u.id, title: u.title, curated: u.curated, equipmentKind: kind, archetype: u.archetype, coveredCount: u.coveredIds.length,
      hover: worstFootHover, sink: worstFootSink,
    });
  }
}

const totalGateFailures =
  gate1Fails.length +
  gate2Fails.length +
  gate3Fails.length +
  gate4.defects.length +
  gate5SupportFails.length +
  gate5FootFails.length;

const report = {
  timestamp: new Date().toISOString(),
  elapsedSec: +((Date.now() - t0Global) / 1000).toFixed(1),
  mode: MODE,
  thresholds: THRESHOLDS,
  scope: {
    trajectoriesAudited: targets.length,
    phasesPerTrajectory: PHASES.length,
    totalFrames: targets.length * PHASES.length,
    glbsMounted: uniqueGlbsMounted,
    plateGlbsChecked: gate4.plateGlbsChecked,
    platesAudited: gate4.platesAudited,
  },
  counts: {
    gate1_gripDetachment: gate1Fails.length,
    gate2_gripOrientationWrist: gate2Fails.length,
    gate3_seatHoverSink: gate3Fails.length,
    gate4_unbrandedWeightPlates: gate4.defects.length,
    gate5_supportGapsPens: gate5SupportFails.length,
    gate5_footFloorGrounding: gate5FootFails.length,
    totalGateFailures,
  },
  gate1_gripDetachment: gate1Fails,
  gate2_gripOrientationWrist: gate2Fails,
  gate3_seatHoverSink: gate3Fails,
  gate4_weightPlates: gate4,
  gate5_supportContacts: gate5SupportFails,
  gate5_footFloorGrounding: gate5FootFails,
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2));

console.log('\n========================================================================');
console.log(`  DEEP 5-GATE QUALITY AUDIT SUMMARY (${report.elapsedSec}s)`);
console.log('========================================================================');
console.log(`Scope:                        ${targets.length} trajectories × ${PHASES.length} phases (${targets.length * PHASES.length} frames)`);
console.log(`Gate 1 (Grip Detachment):     ${gate1Fails.length} fail(s)  [anchor<=${THRESHOLDS.maxAnchorResidualMm}mm, ctr<=${THRESHOLDS.maxCenterlineDistMm}mm, surf<=${THRESHOLDS.maxGripSurfaceDistMm}mm]`);
console.log(`Gate 2 (Grip Axis/Wrist):     ${gate2Fails.length} fail(s)  [dot>=${THRESHOLDS.minAxisDot}, palm>=${THRESHOLDS.minPalmDot}, wrist<=${THRESHOLDS.maxWristBendDeg}deg]`);
console.log(`Gate 3 (Seat Hover/Sink):     ${gate3Fails.length} fail(s)  [-${THRESHOLDS.maxSeatSinkMm}mm..+${THRESHOLDS.maxSeatHoverMm}mm]`);
console.log(`Gate 4 (Weight-Plate Logos):  ${gate4.defects.length} fail(s)  [${gate4.platesAudited} plates / ${gate4.plateGlbsChecked} GLBs, std>=${THRESHOLDS.minPlateLogoStd}]`);
console.log(`Gate 5a (Support Gap/Pen):    ${gate5SupportFails.length} fail(s)  [gap<=${THRESHOLDS.maxSupportGapMm}mm, pen<=${THRESHOLDS.maxSupportPenMm}mm]`);
console.log(`Gate 5b (Foot-Floor Ground):  ${gate5FootFails.length} fail(s)  [-${THRESHOLDS.maxFootSinkMm}mm..+${THRESHOLDS.maxFootHoverMm}mm]`);
console.log(`Full JSON saved to:           ${OUT_JSON}`);
console.log(
  totalGateFailures === 0
    ? '\nRESULT: PASS — ALL 5 DEEP QUALITY GATES CLEAR!'
    : `\nRESULT: FAIL — ${totalGateFailures} gate failure(s) detected.`
);

process.exit(NO_FAIL || totalGateFailures === 0 ? 0 : 1);
