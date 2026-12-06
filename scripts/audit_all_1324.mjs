#!/usr/bin/env node
/**
 * Tier-2 Exhaustive 1,324-Exercise Kinematics, Collision, Equipment & GLB Asset Auditor
 *
 * Compiles and sweeps ALL 1,324 exercises in `public/data/exercises.json`:
 *   1. Equipment GLB asset integrity (existence, glTF 2.0 header, <= 400 KB budget)
 *   2. `exercises.json` <-> `exercises.zbin` count parity
 *   3. Every compiled `equipmentKind` is registered in `GymEquipmentManager`
 *   4. Full L + R biomechanical kinematics + HalfPhysicsSolver + CollisionEngine +
 *      `equipment.syncDynamicProps()` + module `movingParts` articulation across N frames
 *   5. Raw equipment -> compiled `equipmentKind` coverage & `auto-fallback` breakdown
 *
 * Usage:
 *   node scripts/audit_all_1324.mjs [--frames=21] [--max-glb-kb=400] [--out=/path/report.json] [--strict-coverage]
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import * as THREE from 'three';
import { HumanBodyRig } from '../src/body/HumanBodyRig.js';
import { GymEquipmentManager } from '../src/equipment/GymEquipment.js';
import { getRegisteredEquipmentGlbs } from '../src/equipment/equipmentLoader.js';
import { MOTION_ARCHETYPES } from '../src/engine/MotionArchetypes.js';
import { COMMERCIAL_GYM_LIBRARY } from '../src/engine/CommercialGymCatalog.js';
import { compileExerciseAnimation } from '../src/engine/ExerciseCompiler.js';
import { HalfPhysicsSolver } from '../src/physics/HalfPhysicsSolver.js';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);

function readArg(prefix, fallback = null) {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const FRAMES = Math.max(11, parseInt(readArg('--frames=', '21'), 10) || 21);
const STEPS = FRAMES - 1;
const MAX_GLB_KB = parseFloat(readArg('--max-glb-kb=', '400')) || 400;
const OUT_PATH = readArg('--out=', null);
const STRICT_COVERAGE = args.includes('--strict-coverage');

// Calibrate step-dependent jump/jerk thresholds identically to audit_collisions.mjs (40 steps = 41 frames)
const STEP_SCALE = 40 / STEPS;
const JUMP_LIMIT_DEG = 14 * STEP_SCALE;
const JERK_LIMIT_DEG = 6.5 * STEP_SCALE * STEP_SCALE;

function loadRigInNode(glbPath, musclesPath) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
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

  const bones = skin.joints.map((ni) => objects[ni]);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  mesh.bind(new THREE.Skeleton(bones));
  scene.add(mesh);

  return new HumanBodyRig({ scene }, musclesData);
}

function twistDegOf(rig, name) {
  const b = rig.bones.get(name);
  const rq = rig.restQuat.get(name);
  const qDelta = rq.clone().invert().multiply(b.quaternion);
  const ty = new THREE.Quaternion(0, qDelta.y, 0, qDelta.w).normalize();
  return 2 * Math.acos(Math.min(1, Math.max(-1, Math.abs(ty.w)))) * (180 / Math.PI);
}

function measureBioLR(rig, isDip = false) {
  const issues = [];
  let maxBend = 0;
  let maxUaTwist = 0;
  for (const side of ['L', 'R']) {
    const sh = rig.bones.get(`upperarm.${side}`).getWorldPosition(new THREE.Vector3());
    const el = rig.bones.get(`forearm.${side}`).getWorldPosition(new THREE.Vector3());
    const wr = rig.bones.get(`hand.${side}`).getWorldPosition(new THREE.Vector3());
    const v1 = el.clone().sub(sh).normalize();
    const v2 = wr.clone().sub(el).normalize();
    const bend = Math.acos(Math.min(1, Math.max(-1, v1.dot(v2)))) * (180 / Math.PI);
    const uaTw = twistDegOf(rig, `upperarm.${side}`);
    const faTw = twistDegOf(rig, `forearm.${side}`);
    const thTw = twistDegOf(rig, `thigh.${side}`);

    if (bend > maxBend) maxBend = bend;
    if (uaTw > maxUaTwist) maxUaTwist = uaTw;
    if (bend > 114) issues.push({ key: `elbowBend.${side}`, detail: `${Math.round(bend)}deg` });
    if (uaTw > 54) issues.push({ key: `upperarmTwist.${side}`, detail: `${Math.round(uaTw)}deg` });
    if (faTw > 36) issues.push({ key: `forearmTwist.${side}`, detail: `${Math.round(faTw)}deg` });
    if (thTw > 48) issues.push({ key: `thighTwist.${side}`, detail: `${Math.round(thTw)}deg` });
    if (isDip && el.y > sh.y + 0.08) {
      issues.push({
        key: `dipElbowAboveShoulder.${side}`,
        detail: `+${Math.round((el.y - sh.y) * 100)}cm`,
      });
    }
  }
  return { maxBend, maxUaTwist, issues };
}

const tStart = Date.now();
const rig = loadRigInNode(
  path.join(rootDir, 'public/models/human_body_rigged.glb'),
  path.join(rootDir, 'public/data/muscles.json')
);
const dummyScene = new THREE.Scene();
const equipment = new GymEquipmentManager(dummyScene);
const physics = new HalfPhysicsSolver();
dummyScene.add(rig.root);

// 1. Dataset & zbin integrity
const exercisesPath = path.join(rootDir, 'public/data/exercises.json');
const zbinPath = path.join(rootDir, 'public/data/exercises.zbin');
const allExercises = JSON.parse(fs.readFileSync(exercisesPath, 'utf8'));
let zbinCount = null;
if (fs.existsSync(zbinPath)) {
  const raw = fs.readFileSync(zbinPath);
  const txt = raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  zbinCount = JSON.parse(txt).length;
}
const datasetErrors = [];
if (zbinCount !== null && zbinCount !== allExercises.length) {
  datasetErrors.push(`exercises.zbin (${zbinCount}) != exercises.json (${allExercises.length})`);
}

// 2. Equipment registration & GLB existence/size verification
const eqGlbDir = path.join(rootDir, 'public/models/equipment');
const diskGlbs = fs.readdirSync(eqGlbDir).filter((f) => f.endsWith('.glb')).sort();
const diskGlbSet = new Set(diskGlbs);
const registeredGlbs = getRegisteredEquipmentGlbs().sort();
const registeredKinds = new Set(equipment.getAllRegisteredKinds());

const glbIssues = [];
for (const f of registeredGlbs) {
  if (!diskGlbSet.has(f)) {
    glbIssues.push({ file: f, issue: 'missing_on_disk' });
  }
}
for (const f of diskGlbs) {
  const fp = path.join(eqGlbDir, f);
  const st = fs.statSync(fp);
  const kb = Number((st.size / 1024).toFixed(1));
  const hdr = Buffer.alloc(4);
  const fd = fs.openSync(fp, 'r');
  fs.readSync(fd, hdr, 0, 4, 0);
  fs.closeSync(fd);
  if (hdr.toString('ascii') !== 'glTF') {
    glbIssues.push({ file: f, issue: 'invalid_glb_header', kb });
  }
  if (kb > MAX_GLB_KB) {
    glbIssues.push({ file: f, issue: 'exceeds_size_budget', kb, limitKb: MAX_GLB_KB });
  }
}

// 3. Sweep all 1,324 compiled exercises
const WATCH_BONES = [
  'pelvis',
  'upperarm.L', 'forearm.L', 'hand.L',
  'upperarm.R', 'forearm.R', 'hand.R',
  'thigh.L', 'shin.L', 'foot.L',
  'thigh.R', 'shin.R', 'foot.R',
];

const failures = [];
const unregisteredKinds = new Map();
const rawEquipmentBreakdown = {};
const autoFallbackByEquipment = {};
const autoFallbackByBodyPart = {};
const nonBwFallbackNone = [];
let autoFallbackCount = 0;
let totalFrames = 0;

for (const ex of allExercises) {
  const spec = compileExerciseAnimation(ex);
  const kind = spec.equipmentKind || 'none';
  const rawEq = (ex.equipment || 'unknown').toLowerCase().trim();
  const bp = (ex.body_part || 'unknown').toLowerCase().trim();
  const isFallback = Boolean(spec.modifiers?.includes('auto-fallback'));

  if (!rawEquipmentBreakdown[rawEq]) rawEquipmentBreakdown[rawEq] = {};
  rawEquipmentBreakdown[rawEq][kind] = (rawEquipmentBreakdown[rawEq][kind] || 0) + 1;

  if (isFallback) {
    autoFallbackCount++;
    autoFallbackByEquipment[rawEq] = (autoFallbackByEquipment[rawEq] || 0) + 1;
    autoFallbackByBodyPart[bp] = (autoFallbackByBodyPart[bp] || 0) + 1;
  }
  if (rawEq !== 'body weight' && kind === 'none') {
    nonBwFallbackNone.push({ id: ex.id, name: ex.name, equipment: rawEq, archetype: spec.archetype });
  }
  if (!registeredKinds.has(kind)) {
    unregisteredKinds.set(kind, (unregisteredKinds.get(kind) || 0) + 1);
  }

  equipment.setActive(kind);
  const arch = MOTION_ARCHETYPES[spec.archetype];
  const isDip = spec.archetype === 'dip';
  const isPushup = spec.archetype === 'pushup';
  const fixedHandAnchor =
    Boolean(arch?.fixedHandAnchor) ||
    spec.archetype === 'dip' ||
    spec.archetype === 'pullup' ||
    spec.archetype === 'pushup' ||
    spec.archetype === 'plank' ||
    spec.archetype === 'hanging_leg_raise' ||
    spec.archetype === 'mountain_climber';

  const auditMeta = equipment.collectAuditMeta?.(kind) || null;
  const movingTrack = (Array.isArray(auditMeta?.movingParts) ? auditMeta.movingParts : []).map((mp) => ({
    ...mp,
    initPos: null,
    initQuat: null,
    maxPosDelta: 0,
    maxRotDelta: 0,
    hasNaN: false,
  }));

  const worst = new Map();
  let prevQuats = null;
  let prevSteps = null;
  let refGripL = null, refHandQL = null;
  let refGripR = null, refHandQR = null;

  for (let i = 0; i <= STEPS; i++) {
    totalFrames++;
    const phase = i / STEPS;
    rig.resetPose();
    spec.evaluate(rig, equipment, phase);
    dummyScene.updateMatrixWorld(true);
    const res = physics.resolveAndAudit(rig, equipment, kind, { enforce: true, audit: true });
    equipment.syncDynamicProps(rig, kind);
    dummyScene.updateMatrixWorld(true);

    for (const c of res.collisions) {
      const prev = worst.get(c.pair);
      if (!prev || c.penetrationMm > prev.penetrationMm) {
        worst.set(c.pair, { detail: `${c.penetrationMm}mm`, phase: phase.toFixed(2), penetrationMm: c.penetrationMm });
      }
    }

    const bio = measureBioLR(rig, isDip);
    for (const iss of bio.issues) {
      worst.set(iss.key, { detail: iss.detail, phase: phase.toFixed(2) });
    }

    if (isPushup) {
      for (const side of ['L', 'R']) {
        const th = rig.getBoneWorldPosition(`thigh.${side}`);
        const kn = rig.getBoneWorldPosition(`shin.${side}`);
        const ft = rig.getBoneWorldPosition(`foot.${side}`);
        const kb =
          Math.acos(THREE.MathUtils.clamp(kn.clone().sub(th).normalize().dot(ft.clone().sub(kn).normalize()), -1, 1)) *
          (180 / Math.PI);
        if (kb > 15) {
          worst.set(`pushupKneeSag.${side}`, { detail: `${kb.toFixed(1)}deg`, phase: phase.toFixed(2) });
        }
      }
    }

    if (
      kind === 'dumbbells' ||
      kind === 'benchDumbbells' ||
      kind === 'benchInclineDumbbells' ||
      kind === 'benchDeclineDumbbells'
    ) {
      for (const [side, db] of [['L', equipment.dumbbells.left], ['R', equipment.dumbbells.right]]) {
        if (!db || !db.visible) continue;
        const g = rig.getGripWorldPosition(side, new THREE.Vector3());
        const err = g.distanceTo(db.position) * 1000;
        if (err > 2.0) {
          worst.set(`dumbbellDetach.${side}`, { detail: `${err.toFixed(1)}mm`, phase: phase.toFixed(2) });
        }
      }
    }

    const curQuats = {};
    const curSteps = {};
    for (const bn of WATCH_BONES) curQuats[bn] = rig.bones.get(bn).quaternion.clone();
    if (prevQuats) {
      for (const bn of WATCH_BONES) {
        const jumpDeg = curQuats[bn].angleTo(prevQuats[bn]) * (180 / Math.PI);
        curSteps[bn] = jumpDeg;
        if (jumpDeg > JUMP_LIMIT_DEG) {
          worst.set(`jump:${bn}`, { detail: `${jumpDeg.toFixed(1)}deg/step`, phase: phase.toFixed(3) });
        }
        if (prevSteps && i > 1) {
          const jerk = Math.abs(jumpDeg - prevSteps[bn]);
          if (jerk > JERK_LIMIT_DEG) {
            worst.set(`stutter:${bn}`, { detail: `${jerk.toFixed(1)}deg/s2`, phase: phase.toFixed(3) });
          }
        }
      }
    }
    prevQuats = curQuats;
    if (Object.keys(curSteps).length) prevSteps = curSteps;

    if (fixedHandAnchor) {
      const gL = rig.getGripWorldPosition('L', new THREE.Vector3());
      const qL = rig.bones.get('hand.L').getWorldQuaternion(new THREE.Quaternion());
      const gR = rig.getGripWorldPosition('R', new THREE.Vector3());
      const qR = rig.bones.get('hand.R').getWorldQuaternion(new THREE.Quaternion());
      if (!refGripL) {
        refGripL = gL.clone(); refHandQL = qL.clone();
        refGripR = gR.clone(); refHandQR = qR.clone();
      } else {
        for (const [side, gp, hq, refP, refQ] of [
          ['L', gL, qL, refGripL, refHandQL],
          ['R', gR, qR, refGripR, refHandQR],
        ]) {
          const posMm = gp.distanceTo(refP) * 1000;
          const rotDeg = hq.angleTo(refQ) * (180 / Math.PI);
          if (posMm > 1.5) worst.set(`anchorPosDrift.${side}`, { detail: `${posMm.toFixed(1)}mm`, phase: phase.toFixed(3) });
          if (rotDeg > 0.5) worst.set(`anchorRotDrift.${side}`, { detail: `${rotDeg.toFixed(2)}deg`, phase: phase.toFixed(3) });
        }
      }
    }

    for (const mt of movingTrack) {
      if (!mt.ref) continue;
      const wp = mt.ref.getWorldPosition(new THREE.Vector3());
      const wq = mt.ref.getWorldQuaternion(new THREE.Quaternion());
      if (
        Number.isNaN(wp.x) || Number.isNaN(wp.y) || Number.isNaN(wp.z) ||
        Number.isNaN(wq.x) || Number.isNaN(wq.y) || Number.isNaN(wq.z) || Number.isNaN(wq.w)
      ) {
        mt.hasNaN = true;
      } else if (!mt.initPos) {
        mt.initPos = wp.clone();
        mt.initQuat = wq.clone();
      } else {
        mt.maxPosDelta = Math.max(mt.maxPosDelta, wp.distanceTo(mt.initPos));
        mt.maxRotDelta = Math.max(mt.maxRotDelta, wq.angleTo(mt.initQuat));
      }
    }
  }

  for (const mt of movingTrack) {
    if (mt.hasNaN) {
      worst.set(`articulationNaN:${mt.name}`, { detail: 'NaN transform', phase: 'all' });
    } else if (typeof mt.minDelta === 'number' && mt.minDelta > 0) {
      const measured = mt.expectedAxis === 'rot' ? mt.maxRotDelta : mt.maxPosDelta;
      if (measured < mt.minDelta) {
        worst.set(`articulationStatic:${mt.name}`, {
          detail: `delta=${measured.toFixed(4)} < min=${mt.minDelta}`,
          phase: 'all',
        });
      }
    }
  }

  if (worst.size > 0) {
    failures.push({
      id: ex.id,
      name: ex.name,
      equipment: rawEq,
      archetype: spec.archetype,
      equipmentKind: kind,
      modifiers: spec.modifiers,
      issues: Object.fromEntries(worst.entries()),
    });
  }
}

const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);
const passCount = allExercises.length - failures.length;

console.log('========================================================================');
console.log(`  FIT3D ALL-${allExercises.length} EXERCISE & ASSET AUDIT (${FRAMES} frames/ex, ${totalFrames.toLocaleString()} frames, ${elapsedSec}s)`);
console.log('========================================================================');
console.log(`Kinematics & Collisions (L+R): ${passCount}/${allExercises.length} PASS (${failures.length} FAIL)`);
console.log(`Registered equipmentKinds:     ${registeredKinds.size} (${unregisteredKinds.size} unregistered referenced)`);
console.log(`Equipment GLBs on disk:        ${diskGlbs.length} (${registeredGlbs.length} registered, ${glbIssues.length} issue(s), budget <= ${MAX_GLB_KB} KB)`);
console.log(`Dataset zbin parity:           ${datasetErrors.length === 0 ? `OK (${allExercises.length})` : datasetErrors.join('; ')}`);
console.log(`Curated library size:          ${COMMERCIAL_GYM_LIBRARY.length}`);
console.log(`Compiler auto-fallback:        ${autoFallbackCount}/${allExercises.length} (${((autoFallbackCount / allExercises.length) * 100).toFixed(1)}%)`);
console.log(`Non-BW mapped to 'none':       ${nonBwFallbackNone.length}`);

if (unregisteredKinds.size > 0) {
  console.log('\n[FAIL] Unregistered equipmentKind(s) returned by ExerciseCompiler:');
  for (const [k, cnt] of unregisteredKinds.entries()) {
    console.log(`  - ${k}: ${cnt} exercise(s)`);
  }
}

if (glbIssues.length > 0) {
  console.log('\n[FAIL] Equipment GLB asset issues:');
  for (const iss of glbIssues) {
    console.log(`  - ${iss.file}: ${iss.issue}${iss.kb !== undefined ? ` (${iss.kb} KB)` : ''}`);
  }
}

console.log('\n--- Raw Equipment -> Compiled equipmentKind Coverage ---');
const eqSorted = Object.entries(rawEquipmentBreakdown).sort(
  (a, b) => Object.values(b[1]).reduce((s, v) => s + v, 0) - Object.values(a[1]).reduce((s, v) => s + v, 0)
);
for (const [rawEq, kindsMap] of eqSorted) {
  const total = Object.values(kindsMap).reduce((s, v) => s + v, 0);
  const topKinds = Object.entries(kindsMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, c]) => `${k}:${c}`)
    .join(', ');
  console.log(`  ${rawEq.padEnd(22)} (${String(total).padStart(3)}) -> ${topKinds}`);
}

if (failures.length > 0) {
  console.log(`\n[FAIL] ${failures.length} exercise(s) failed biomechanical/collision gates:`);
  for (const f of failures.slice(0, 30)) {
    const desc = Object.entries(f.issues)
      .map(([k, v]) => `${k}=${v.detail}@${v.phase}`)
      .join(', ');
    console.log(`  - #${f.id} ${f.name} [${f.archetype} / ${f.equipmentKind}]: ${desc}`);
  }
  if (failures.length > 30) {
    console.log(`  ... and ${failures.length - 30} more (pass --out=<file.json> for full list)`);
  }
}

const report = {
  timestamp: new Date().toISOString(),
  framesPerExercise: FRAMES,
  totalExercises: allExercises.length,
  totalFrames,
  passCount,
  failCount: failures.length,
  datasetErrors,
  registeredKindCount: registeredKinds.size,
  unregisteredKinds: Object.fromEntries(unregisteredKinds.entries()),
  glbCountOnDisk: diskGlbs.length,
  registeredGlbCount: registeredGlbs.length,
  glbIssues,
  autoFallbackCount,
  autoFallbackByEquipment,
  autoFallbackByBodyPart,
  nonBwFallbackNoneCount: nonBwFallbackNone.length,
  nonBwFallbackNoneSample: nonBwFallbackNone.slice(0, 50),
  rawEquipmentBreakdown,
  failures,
};

if (OUT_PATH) {
  fs.mkdirSync(path.dirname(path.resolve(OUT_PATH)), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nSaved JSON report -> ${OUT_PATH}`);
}

const hardFail =
  failures.length > 0 ||
  unregisteredKinds.size > 0 ||
  glbIssues.length > 0 ||
  datasetErrors.length > 0 ||
  (STRICT_COVERAGE && nonBwFallbackNone.length > 0);

console.log(
  hardFail
    ? '\nRESULT: FAIL (fix issues above)'
    : `\nRESULT: PASS — ALL ${allExercises.length} EXERCISES (${totalFrames.toLocaleString()} FRAMES) & ${diskGlbs.length} GLBs VERIFIED!`
);
process.exit(hardFail ? 1 : 0);
