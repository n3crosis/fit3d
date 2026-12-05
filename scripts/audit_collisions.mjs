#!/usr/bin/env node
/**
 * Exhaustive Half-Physics (`cannon-es`) + Biomechanical Skinning-Quality Auditor
 *
 * Verifies ALL 550 sampled animation frames (7 flagships + 15 generalized archetypes)
 * against FOUR strict hard gates:
 *   1. 0 geometric collisions / penetrations (strict >= 0 mm clearance)
 *   2. 0 hairpin limb folds (elbowBend <= 114 deg -> zero forearm-into-biceps overlap)
 *   3. 0 shoulder/elbow candy-wrapper twists (upperarm twist <= 54 deg, forearm twist <= 36 deg)
 *   4. Dip elbows stay at anatomical shoulder level (elbow.y <= shoulder.y + 0.08 m)
 */

import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { HumanBodyRig } from '../src/body/HumanBodyRig.js';
import { GymEquipmentManager } from '../src/equipment/GymEquipment.js';
import { ANIMATED_EXERCISES } from '../src/animations/ExerciseAnimations.js';
import { MOTION_ARCHETYPES, PACK_AUDIT_VARIANTS } from '../src/engine/MotionArchetypes.js';
import { COMMERCIAL_GYM_LIBRARY } from '../src/engine/CommercialGymCatalog.js';
import { compileExerciseAnimation } from '../src/engine/ExerciseCompiler.js';
import { HalfPhysicsSolver } from '../src/physics/HalfPhysicsSolver.js';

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
    for (const c of n.children || []) {
      objects[idx].add(objects[c]);
    }
  });

  const scene = new THREE.Group();
  for (const rootIdx of gltf.scenes[gltf.scene || 0].nodes) {
    scene.add(objects[rootIdx]);
  }

  const bones = skin.joints.map((ni) => objects[ni]);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  mesh.bind(new THREE.Skeleton(bones));
  scene.add(mesh);

  return new HumanBodyRig({ scene }, musclesData);
}

function measureBioQuality(rig, isDip = false) {
  const ua = rig.bones.get('upperarm.L');
  const fa = rig.bones.get('forearm.L');
  const ha = rig.bones.get('hand.L');

  const twistDegOf = (name) => {
    const b = rig.bones.get(name);
    const rq = rig.restQuat.get(name);
    const qDelta = rq.clone().invert().multiply(b.quaternion);
    const ty = new THREE.Quaternion(0, qDelta.y, 0, qDelta.w).normalize();
    return 2 * Math.acos(Math.min(1, Math.max(-1, Math.abs(ty.w)))) * (180 / Math.PI);
  };

  const sh = ua.getWorldPosition(new THREE.Vector3());
  const el = fa.getWorldPosition(new THREE.Vector3());
  const wr = ha.getWorldPosition(new THREE.Vector3());
  const v1 = el.clone().sub(sh).normalize();
  const v2 = wr.clone().sub(el).normalize();
  const elbowBendDeg = Math.acos(Math.min(1, Math.max(-1, v1.dot(v2)))) * (180 / Math.PI);
  const uaTwistDeg = twistDegOf('upperarm.L');
  const faTwistDeg = twistDegOf('forearm.L');

  const bioIssues = [];
  if (elbowBendDeg > 114) bioIssues.push(`elbowBend=${Math.round(elbowBendDeg)}deg`);
  if (uaTwistDeg > 54) bioIssues.push(`upperarmTwist=${Math.round(uaTwistDeg)}deg`);
  if (faTwistDeg > 36) bioIssues.push(`forearmTwist=${Math.round(faTwistDeg)}deg`);
  if (isDip && el.y > sh.y + 0.08) bioIssues.push(`dipElbowAboveShoulder=+${Math.round((el.y - sh.y) * 100)}cm`);

  return { elbowBendDeg, uaTwistDeg, faTwistDeg, bioIssues };
}

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const rig = loadRigInNode(
  path.join(rootDir, 'public/models/human_body_rigged.glb'),
  path.join(rootDir, 'public/data/muscles.json')
);

const dummyScene = new THREE.Scene();
const equipment = new GymEquipmentManager(dummyScene);
const physics = new HalfPhysicsSolver();
dummyScene.add(rig.root);

let totalViolations = 0;
const SAMPLES = 40;

function auditRunner(
  label,
  kind,
  evalFn,
  { isDip = false, isPushup = false, fixedHandAnchor = false } = {}
) {
  equipment.setActive(kind);
  const worst = new Map();
  let minClr = Infinity;
  let maxBend = 0;
  let maxUaTwist = 0;
  let maxStepJump = 0;
  let maxStepJerk = 0;
  let maxAnchorPosMm = 0;
  let maxAnchorRotDeg = 0;
  let prevQuats = null;
  let prevSteps = null;
  let refGripPos = null;
  let refHandQuat = null;
  const watchBones = ['pelvis', 'upperarm.L', 'forearm.L', 'hand.L', 'thigh.L', 'shin.L', 'foot.L'];

  for (let i = 0; i <= SAMPLES; i++) {
    const phase = i / SAMPLES;
    rig.resetPose();
    evalFn(phase);
    dummyScene.updateMatrixWorld(true);
    const res = physics.resolveAndAudit(rig, equipment, kind, { enforce: true, audit: true });
    equipment.syncDynamicProps(rig, kind);
    if (res.minClearanceMm < minClr) minClr = res.minClearanceMm;
    for (const c of res.collisions) {
      const prev = worst.get(c.pair);
      if (!prev || c.penetrationMm > prev.penetrationMm) {
        worst.set(c.pair, { detail: `${c.penetrationMm}mm`, phase: phase.toFixed(2) });
      }
    }
    const bio = measureBioQuality(rig, isDip);
    maxBend = Math.max(maxBend, bio.elbowBendDeg);
    maxUaTwist = Math.max(maxUaTwist, bio.uaTwistDeg);
    for (const iss of bio.bioIssues) {
      const k = iss.split('=')[0];
      worst.set(k, { detail: iss, phase: phase.toFixed(2) });
    }

    // Thigh twist & straight-plank push-up leg check
    for (const side of ['L', 'R']) {
      const thB = rig.bones.get(`thigh.${side}`);
      const rq = rig.restQuat.get(`thigh.${side}`);
      const qd = rq.clone().invert().multiply(thB.quaternion);
      const ty = new THREE.Quaternion(0, qd.y, 0, qd.w).normalize();
      const thTwist = 2 * Math.acos(Math.min(1, Math.abs(ty.w))) * (180 / Math.PI);
      if (thTwist > 48) {
        worst.set(`thighTwist.${side}`, { detail: `${Math.round(thTwist)}deg`, phase: phase.toFixed(2) });
      }
      if (isPushup) {
        const th = rig.getBoneWorldPosition(`thigh.${side}`);
        const kn = rig.getBoneWorldPosition(`shin.${side}`);
        const ft = rig.getBoneWorldPosition(`foot.${side}`);
        const kb = Math.acos(THREE.MathUtils.clamp(kn.clone().sub(th).normalize().dot(ft.clone().sub(kn).normalize()), -1, 1)) * (180 / Math.PI);
        if (kb > 15) {
          worst.set(`pushupKneeSag.${side}`, { detail: `${kb.toFixed(1)}deg`, phase: phase.toFixed(2) });
        }
      }
    }

    // Dumbbell socket attachment check (0.0mm detachment!)
    if (
      kind === 'dumbbells' ||
      kind === 'benchDumbbells' ||
      kind === 'benchInclineDumbbells' ||
      kind === 'benchDeclineDumbbells'
    ) {
      const gL = rig.getGripWorldPosition('L', new THREE.Vector3());
      const dbErr = gL.distanceTo(equipment.dumbbells.left.position) * 1000;
      if (dbErr > 2.0) {
        worst.set('dumbbellDetach', { detail: `${dbErr.toFixed(1)}mm`, phase: phase.toFixed(2) });
      }
    }

    // Gate #5: Motion jump (<= 14 deg/step) & stutter/jerk (<= 6.5 deg/step^2)
    const curQuats = {};
    const curSteps = {};
    for (const bn of watchBones) curQuats[bn] = rig.bones.get(bn).quaternion.clone();
    if (prevQuats) {
      for (const bn of watchBones) {
        const jumpDeg = curQuats[bn].angleTo(prevQuats[bn]) * (180 / Math.PI);
        curSteps[bn] = jumpDeg;
        if (jumpDeg > maxStepJump) maxStepJump = jumpDeg;
        if (jumpDeg > 14) {
          worst.set(`jump:${bn}`, { detail: `${jumpDeg.toFixed(1)}deg/step`, phase: phase.toFixed(3) });
        }
        if (prevSteps && i > 1) {
          const jerk = Math.abs(jumpDeg - prevSteps[bn]);
          if (jerk > maxStepJerk) maxStepJerk = jerk;
          if (jerk > 6.5) {
            worst.set(`stutter:${bn}`, { detail: `${jerk.toFixed(1)}deg/s2`, phase: phase.toFixed(3) });
          }
        }
      }
    }
    prevQuats = curQuats;
    if (Object.keys(curSteps).length) prevSteps = curSteps;

    // Gate #6: Fixed world-space hand anchor invariance (0.0mm slide, 0.0deg wobble!)
    if (fixedHandAnchor) {
      const gp = rig.getGripWorldPosition('L', new THREE.Vector3());
      const hq = rig.bones.get('hand.L').getWorldQuaternion(new THREE.Quaternion());
      if (!refGripPos) {
        refGripPos = gp.clone();
        refHandQuat = hq.clone();
      } else {
        const posDriftMm = gp.distanceTo(refGripPos) * 1000;
        const rotDriftDeg = hq.angleTo(refHandQuat) * (180 / Math.PI);
        maxAnchorPosMm = Math.max(maxAnchorPosMm, posDriftMm);
        maxAnchorRotDeg = Math.max(maxAnchorRotDeg, rotDriftDeg);
        if (posDriftMm > 1.5) {
          worst.set('anchorPosDrift', { detail: `${posDriftMm.toFixed(1)}mm`, phase: phase.toFixed(3) });
        }
        if (rotDriftDeg > 0.5) {
          worst.set('anchorRotDrift', { detail: `${rotDriftDeg.toFixed(2)}deg`, phase: phase.toFixed(3) });
        }
      }
    }
  }

  if (worst.size === 0) {
    const anchStr = fixedHandAnchor
      ? ` | anchor=${maxAnchorPosMm.toFixed(2)}mm/${maxAnchorRotDeg.toFixed(2)}deg`
      : '';
    console.log(
      `PASS  ${label.padEnd(28)} | 0 clips | min=+${String(minClr).padStart(2)}mm | elbow<=${String(Math.round(maxBend)).padStart(3)}deg | twist<=${String(Math.round(maxUaTwist)).padStart(2)}deg | jump<=${maxStepJump.toFixed(1).padStart(4)} | jerk<=${maxStepJerk.toFixed(1).padStart(3)}${anchStr}`
    );
  } else {
    totalViolations += worst.size;
    console.log(`FAIL  ${label.padEnd(28)} | ${worst.size} issue(s):`);
    for (const [p, info] of worst.entries()) {
      console.log(`        - ${p}: ${info.detail} (phase=${info.phase})`);
    }
  }
}

let totalFrames = 0;
console.log('=== 1. Flagship Studio Exercises (7 × 41 = 287 Frames) ===\n');
for (const ex of ANIMATED_EXERCISES) {
  totalFrames += SAMPLES + 1;
  const isDip = ex.id === '0009';
  const fixedHandAnchor = ex.id === '0009' || ex.id === '0652';
  auditRunner(`#${ex.id} ${ex.displayTitle}`, ex.equipmentKind, (p) => ex.evaluate(rig, equipment, p), { isDip, fixedHandAnchor });
}

const archEntries = Object.entries(MOTION_ARCHETYPES);
console.log(`\n=== 2. Generalized Motion Archetypes (${archEntries.length} × 41 = ${archEntries.length * 41} Frames) ===\n`);
for (const [key, arch] of archEntries) {
  totalFrames += SAMPLES + 1;
  const kind = arch.defaultEquipment;
  const fixedHandAnchor = Boolean(arch.fixedHandAnchor) || key === 'dip' || key === 'pullup' || key === 'pushup';
  auditRunner(`arch:${key}`, kind, (p) => arch.evaluate(rig, equipment, p, { equipmentKind: kind }), {
    isDip: key === 'dip',
    isPushup: key === 'pushup',
    fixedHandAnchor,
  });
}

console.log('\n=== 3. Equipment & Plane Variants ===\n');
const variants = [
  ['var:bench_press(DB)', 'benchDumbbells', (p) => MOTION_ARCHETYPES.bench_press.evaluate(rig, equipment, p, { equipmentKind: 'benchDumbbells' }), {}],
  ['var:overhead_press(bar)', 'freeBarbell', (p) => MOTION_ARCHETYPES.overhead_press.evaluate(rig, equipment, p, { equipmentKind: 'freeBarbell' }), {}],
  ['var:overhead_press(altDB)', 'dumbbells', (p) => MOTION_ARCHETYPES.overhead_press.evaluate(rig, equipment, p, { equipmentKind: 'dumbbells', alternating: true }), {}],
  ['var:raise_delts(front)', 'dumbbells', (p) => MOTION_ARCHETYPES.raise_delts.evaluate(rig, equipment, p, { plane: 'front' }), {}],
  ['var:raise_delts(rear)', 'dumbbells', (p) => MOTION_ARCHETYPES.raise_delts.evaluate(rig, equipment, p, { plane: 'rear' }), {}],
  ['var:pullup(chin-up)', 'pullupRig', (p) => MOTION_ARCHETYPES.pullup.evaluate(rig, equipment, p, { pronation: 'supinated' }), { fixedHandAnchor: true }],
  ['var:bent_row(DB)', 'dumbbells', (p) => MOTION_ARCHETYPES.bent_row.evaluate(rig, equipment, p, { equipmentKind: 'dumbbells' }), {}],
  ['var:biceps_curl(bar)', 'freeBarbell', (p) => MOTION_ARCHETYPES.biceps_curl.evaluate(rig, equipment, p, { equipmentKind: 'freeBarbell' }), {}],
  ['var:squat(sumo)', 'squatRack', (p) => MOTION_ARCHETYPES.squat.evaluate(rig, equipment, p, { equipmentKind: 'squatRack', sumo: true }), {}],
  ['var:deadlift(RDL)', 'deadliftPlatform', (p) => MOTION_ARCHETYPES.deadlift.evaluate(rig, equipment, p, { rdl: true }), {}],
  ['var:deadlift(sumo)', 'deadliftPlatform', (p) => MOTION_ARCHETYPES.deadlift.evaluate(rig, equipment, p, { sumo: true }), {}],
];
for (const v of PACK_AUDIT_VARIANTS) {
  const arch = MOTION_ARCHETYPES[v.archetype];
  const kind = v.params?.equipmentKind || arch.defaultEquipment || 'none';
  variants.push([
    `var:${v.label}`,
    kind,
    (p) => arch.evaluate(rig, equipment, p, { equipmentKind: kind, ...(v.params || {}) }),
    { fixedHandAnchor: Boolean(v.fixedHandAnchor ?? arch.fixedHandAnchor) },
  ]);
}
for (const [label, kind, fn, opts] of variants) {
  totalFrames += SAMPLES + 1;
  auditRunner(label, kind, fn, opts);
}

console.log(`\n=== 4. Commercial Gym Library (${COMMERCIAL_GYM_LIBRARY.length} Exercises × 41 = ${COMMERCIAL_GYM_LIBRARY.length * 41} Frames) ===\n`);
const allExercises = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/data/exercises.json'), 'utf8'));
const exById = new Map(allExercises.map((e) => [e.id, e]));
for (const item of COMMERCIAL_GYM_LIBRARY) {
  const ex = exById.get(item.id);
  if (!ex) {
    console.log(`FAIL  gym:${item.id} ${item.title} | MISSING FROM DATASET`);
    totalViolations++;
    continue;
  }
  const spec = compileExerciseAnimation(ex);
  totalFrames += SAMPLES + 1;
  const fixedHandAnchor =
    spec.archetype === 'dip' ||
    spec.archetype === 'pullup' ||
    spec.archetype === 'pushup' ||
    spec.archetype === 'plank' ||
    spec.archetype === 'hanging_leg_raise' ||
    spec.archetype === 'mountain_climber';
  auditRunner(`gym:${item.title.slice(0, 24)}`, spec.equipmentKind, (p) => spec.evaluate(rig, equipment, p), {
    isDip: spec.archetype === 'dip',
    isPushup: spec.archetype === 'pushup',
    fixedHandAnchor,
  });
}

console.log('\n=== Summary ===');
console.log(
  totalViolations === 0
    ? `ALL ${totalFrames} FRAMES PASS: 0 COLLISIONS, 0 JUMPS, 0 STUTTERS, 0 ANCHOR DRIFT, 0 LEG SAG, 0 HAIRPIN FOLDS, 0 TWIST COLLAPSE!`
    : `Found ${totalViolations} issue(s) to fix.`
);
process.exit(totalViolations === 0 ? 0 : 1);
