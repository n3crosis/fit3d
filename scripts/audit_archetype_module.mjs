#!/usr/bin/env node
/**
 * Standalone 8-Gate Biomechanical & Collision Auditor for a single archetype pack module.
 * Usage: node scripts/audit_archetype_module.mjs src/engine/archetypes/lowerBodyPack.js
 *
 * Audits every exported archetype AND optional `AUDIT_VARIANTS` array in that module against:
 *   1. 0 geometric collisions / penetrations (HalfPhysicsSolver + CollisionEngine)
 *   2. 0 hairpin limb folds (elbowBend <= 114 deg)
 *   3. 0 shoulder/elbow/thigh twist collapse (upperarm <= 54 deg, forearm <= 36 deg, thigh <= 48 deg)
 *   4. 0 dumbbell detachment (<= 2.0 mm)
 *   5. 0 sudden frame jumps (<= 14 deg/step) and 0 stutters/jerk (<= 6.5 deg/step^2)
 *   6. 0 world-space hand anchor drift (<= 1.5 mm pos / <= 0.5 deg rot) when arch.fixedHandAnchor === true
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import * as THREE from 'three';
import { HumanBodyRig } from '../src/body/HumanBodyRig.js';
import { GymEquipmentManager } from '../src/equipment/GymEquipment.js';
import { HalfPhysicsSolver } from '../src/physics/HalfPhysicsSolver.js';

const targetArg = process.argv[2];
if (!targetArg) {
  console.error('Usage: node scripts/audit_archetype_module.mjs <path-to-pack.js>');
  process.exit(1);
}

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const modPath = path.resolve(rootDir, targetArg);
const mod = await import(pathToFileURL(modPath).href);

// Collect archetypes from any exported *_ARCHETYPES object or default export
const archetypes = {};
for (const [k, v] of Object.entries(mod)) {
  if ((k.endsWith('_ARCHETYPES') || k === 'default') && v && typeof v === 'object') {
    Object.assign(archetypes, v);
  }
}
const variants = Array.isArray(mod.AUDIT_VARIANTS) ? mod.AUDIT_VARIANTS : [];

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

function measureBioQuality(rig) {
  const bioIssues = [];
  let maxBend = 0;
  let maxUaTwist = 0;

  const twistDegOf = (name) => {
    const b = rig.bones.get(name);
    const rq = rig.restQuat.get(name);
    const qDelta = rq.clone().invert().multiply(b.quaternion);
    const ty = new THREE.Quaternion(0, qDelta.y, 0, qDelta.w).normalize();
    return 2 * Math.acos(Math.min(1, Math.max(-1, Math.abs(ty.w)))) * (180 / Math.PI);
  };

  for (const side of ['L', 'R']) {
    const sh = rig.bones.get(`upperarm.${side}`).getWorldPosition(new THREE.Vector3());
    const el = rig.bones.get(`forearm.${side}`).getWorldPosition(new THREE.Vector3());
    const wr = rig.bones.get(`hand.${side}`).getWorldPosition(new THREE.Vector3());
    const v1 = el.clone().sub(sh).normalize();
    const v2 = wr.clone().sub(el).normalize();
    const bend = Math.acos(Math.min(1, Math.max(-1, v1.dot(v2)))) * (180 / Math.PI);
    const uaTw = twistDegOf(`upperarm.${side}`);
    const faTw = twistDegOf(`forearm.${side}`);
    const thTw = twistDegOf(`thigh.${side}`);

    if (bend > maxBend) maxBend = bend;
    if (uaTw > maxUaTwist) maxUaTwist = uaTw;
    if (bend > 114) bioIssues.push(`elbowBend.${side}=${Math.round(bend)}deg`);
    if (uaTw > 54) bioIssues.push(`upperarmTwist.${side}=${Math.round(uaTw)}deg`);
    if (faTw > 36) bioIssues.push(`forearmTwist.${side}=${Math.round(faTw)}deg`);
    if (thTw > 48) bioIssues.push(`thighTwist.${side}=${Math.round(thTw)}deg`);
  }

  return { maxBend, maxUaTwist, bioIssues };
}

const rig = loadRigInNode(
  path.join(rootDir, 'public/models/human_body_rigged.glb'),
  path.join(rootDir, 'public/data/muscles.json')
);
const dummyScene = new THREE.Scene();
const equipment = new GymEquipmentManager(dummyScene);
const physics = new HalfPhysicsSolver();
dummyScene.add(rig.root);

const SAMPLES = 40;
let totalViolations = 0;
let totalFrames = 0;

function auditRunner(label, kind, evalFn, { fixedHandAnchor = false } = {}) {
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
  const watchBones = ['pelvis', 'upperarm.L', 'forearm.L', 'hand.L', 'thigh.L', 'shin.L', 'foot.L', 'upperarm.R', 'thigh.R'];

  const auditMeta = equipment.collectAuditMeta?.(kind) || null;
  const movingParts = Array.isArray(auditMeta?.movingParts) ? auditMeta.movingParts : [];
  const movingTrack = movingParts.map((mp) => ({
    ...mp,
    initPos: null,
    initQuat: null,
    maxPosDelta: 0,
    maxRotDelta: 0,
    hasNaN: false,
  }));

  for (let i = 0; i <= SAMPLES; i++) {
    totalFrames++;
    const phase = i / SAMPLES;
    rig.resetPose();
    evalFn(phase);
    dummyScene.updateMatrixWorld(true);
    const res = physics.resolveAndAudit(rig, equipment, kind, { enforce: true, audit: true });
    equipment.syncDynamicProps(rig, kind);
    dummyScene.updateMatrixWorld(true);
    if (res.minClearanceMm < minClr) minClr = res.minClearanceMm;
    for (const c of res.collisions) {
      const prev = worst.get(c.pair);
      if (!prev || c.penetrationMm > prev.penetrationMm) {
        worst.set(c.pair, { detail: `${c.penetrationMm}mm`, phase: phase.toFixed(2), penetrationMm: c.penetrationMm });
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

    const bio = measureBioQuality(rig);
    maxBend = Math.max(maxBend, bio.maxBend);
    maxUaTwist = Math.max(maxUaTwist, bio.maxUaTwist);
    for (const iss of bio.bioIssues) {
      const k = iss.split('=')[0];
      worst.set(k, { detail: iss, phase: phase.toFixed(2) });
    }

    if (
      kind === 'dumbbells' ||
      kind === 'benchDumbbells' ||
      kind === 'benchInclineDumbbells' ||
      kind === 'benchDeclineDumbbells'
    ) {
      for (const [side, db] of [['L', equipment.dumbbells.left], ['R', equipment.dumbbells.right]]) {
        const g = rig.getGripWorldPosition(side, new THREE.Vector3());
        const err = g.distanceTo(db.position) * 1000;
        if (err > 2.0) {
          worst.set(`dumbbellDetach.${side}`, { detail: `${err.toFixed(1)}mm`, phase: phase.toFixed(2) });
        }
      }
    }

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
        if (posDriftMm > 1.5) worst.set('anchorPosDrift', { detail: `${posDriftMm.toFixed(1)}mm`, phase: phase.toFixed(3) });
        if (rotDriftDeg > 0.5) worst.set('anchorRotDrift', { detail: `${rotDriftDeg.toFixed(2)}deg`, phase: phase.toFixed(3) });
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

  if (worst.size === 0) {
    const anchStr = fixedHandAnchor ? ` | anchor=${maxAnchorPosMm.toFixed(2)}mm/${maxAnchorRotDeg.toFixed(2)}deg` : '';
    console.log(
      `PASS  ${label.padEnd(32)} | 0 clips | min=+${String(minClr).padStart(2)}mm | elbow<=${String(Math.round(maxBend)).padStart(3)}deg | twist<=${String(Math.round(maxUaTwist)).padStart(2)}deg | jump<=${maxStepJump.toFixed(1).padStart(4)} | jerk<=${maxStepJerk.toFixed(1).padStart(3)}${anchStr}`
    );
  } else {
    totalViolations += worst.size;
    console.log(`FAIL  ${label.padEnd(32)} | ${worst.size} issue(s):`);
    for (const [p, info] of worst.entries()) {
      console.log(`        - ${p}: ${info.detail} (phase=${info.phase})`);
    }
  }
}

console.log(`Auditing ${Object.keys(archetypes).length} archetypes + ${variants.length} variants in ${targetArg}\n`);
for (const [key, arch] of Object.entries(archetypes)) {
  const kind = arch.defaultEquipment || 'none';
  auditRunner(`arch:${key}`, kind, (p) => arch.evaluate(rig, equipment, p, { equipmentKind: kind }), {
    fixedHandAnchor: Boolean(arch.fixedHandAnchor),
  });
}
for (const v of variants) {
  const arch = archetypes[v.archetype];
  if (!arch) {
    console.log(`FAIL  var:${v.label} | unknown archetype ${v.archetype}`);
    totalViolations++;
    continue;
  }
  const kind = v.params?.equipmentKind || arch.defaultEquipment || 'none';
  auditRunner(`var:${v.label}`, kind, (p) => arch.evaluate(rig, equipment, p, { equipmentKind: kind, ...(v.params || {}) }), {
    fixedHandAnchor: Boolean(v.fixedHandAnchor ?? arch.fixedHandAnchor),
  });
}

console.log(`\nSummary: ${totalViolations === 0 ? `ALL ${totalFrames} FRAMES PASS!` : `${totalViolations} issue(s) failed.`}`);
process.exit(totalViolations === 0 ? 0 : 1);
