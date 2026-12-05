import * as THREE from 'three';
import { HumanBodyRig } from '../body/HumanBodyRig.js';
import { repWave } from '../animations/ExerciseAnimations.js';
import {
  LOWER_BODY_ARCHETYPES,
  AUDIT_VARIANTS as LOWER_BODY_VARIANTS,
} from './archetypes/lowerBodyPack.js';
import {
  CORE_ARCHETYPES,
  AUDIT_VARIANTS as CORE_VARIANTS,
} from './archetypes/corePack.js';
import {
  UPPER_BODY_ARCHETYPES,
  AUDIT_VARIANTS as UPPER_BODY_VARIANTS,
} from './archetypes/upperBodyPack.js';
import {
  ATHLETIC_ARCHETYPES,
  AUDIT_VARIANTS as ATHLETIC_VARIANTS,
} from './archetypes/athleticPack.js';
import {
  CABLE_STRETCH_ARCHETYPES,
  AUDIT_VARIANTS as CABLE_STRETCH_VARIANTS,
} from './archetypes/cableAndStretchPack.js';
import {
  FUNCTIONAL_PROPS_ARCHETYPES,
  AUDIT_VARIANTS as FUNCTIONAL_PROPS_VARIANTS,
} from './archetypes/functionalPropsPack.js';
import {
  CARDIO_MACHINE_ARCHETYPES,
  AUDIT_VARIANTS as CARDIO_MACHINE_VARIANTS,
} from './archetypes/cardioMachinePack.js';
import {
  MACHINE_LOWER_ARCHETYPES,
  AUDIT_VARIANTS as MACHINE_LOWER_VARIANTS,
} from './archetypes/machineLowerPack.js';
import {
  CORE_STATIONS_ARCHETYPES,
  AUDIT_VARIANTS as CORE_STATIONS_VARIANTS,
} from './archetypes/coreStationsPack.js';
import {
  MACHINE_UPPER_ARCHETYPES,
  AUDIT_VARIANTS as MACHINE_UPPER_VARIANTS,
} from './archetypes/machineUpperPack.js';

const lerp = THREE.MathUtils.lerp;

const ARCH_HAND_Q = {
  dip: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, -0.18, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, -0.18, 0)),
  },
  bench: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.62, 0.78)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.62, 0.78)),
  },
  pushup: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)),
  },
  overhead: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.65, 0.76)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.65, 0.76)),
  },
  overheadDB: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.94, 0, -0.34), new THREE.Vector3(-0.22, 0.56, 0.80)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.94, 0, -0.34), new THREE.Vector3(0.22, 0.56, 0.80)),
  },
  pullupOver: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.14, 0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.14, 0.99)),
  },
  pullupUnder: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.14, -0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.14, -0.99)),
  },
  rowOver: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.03, -1.0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.03, -1.0)),
  },
  curlSup: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.52, 0.85)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.52, 0.85)),
  },
  squat: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.22, 0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.22, 0.98)),
  },
};

const FLAT_PALM_LOCAL = new THREE.Vector3(0, 0.055, 0.020);

function syncDumbbellToHand(rig, side, dumbbellMesh, rotEuler = new THREE.Euler(0, Math.PI / 2, 0)) {
  const sock = rig.sockets[`hand.${side}`];
  if (!sock) return;
  sock.updateWorldMatrix(true, false);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  sock.getWorldPosition(pos);
  sock.getWorldQuaternion(quat);
  dumbbellMesh.position.copy(pos);
  dumbbellMesh.quaternion.copy(quat);
  if (rotEuler) {
    dumbbellMesh.quaternion.multiply(new THREE.Quaternion().setFromEuler(rotEuler));
  }
}

function phaseForSide(cycle01, side, alternating) {
  if (!alternating) return repWave(cycle01);
  return repWave(side === 'L' ? cycle01 : (cycle01 + 0.5) % 1);
}

function gripPronationDeg(mode, fallback = 85) {
  if (mode === 'supinated') return 12;
  if (mode === 'neutral') return 85;
  if (mode === 'pronated') return 152;
  return fallback;
}

function groundStandingFeet(rig, halfStance = 0.16, footZ = 0.0, kneePoleZ = 0.36, toeOut = 9) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * halfStance, 0.066, footZ),
      new THREE.Vector3(sgn * (halfStance + 0.02), 0.46, kneePoleZ),
      { footFlat: true, footYaw: sgn * toeOut }
    );
  }
}

/**
 * 15 Generalized Parametric Biomechanical Motion Archetypes.
 */
export const MOTION_ARCHETYPES = {
  // 1. Dip (Chest / Triceps, Fixed World-Space Hand Anchors)
  dip: {
    defaultEquipment: 'dipTower',
    defaultCamera: { pos: [1.66, 1.68, 2.28], target: [0.0, 1.16, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const wideBias = Math.max(0, (params.gripWidth || 1.0) - 1.0);
      const lean = params.tricepsBias
        ? lerp(4, 9, t)
        : lerp(10 + wideBias * 8, 17 + wideBias * 10, t);
      const pelvisY = lerp(0.295, 0.088, t);
      const pelvisZ = lerp(0.02, 0.00, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch: lean },
        spine: { flexion: lerp(4, 7, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-5, -10, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-3, -6, t), turn: 0, tilt: 0 },
        legL: { flexion: lerp(4, 7, t), abduction: 3, externalRot: 3, kneeFlex: lerp(88, 94, t), ankleDorsi: -22 },
        legR: { flexion: lerp(4, 7, t), abduction: 3, externalRot: 3, kneeFlex: lerp(88, 94, t), ankleDorsi: -22 },
      });

      // Physical dip station parallel handles are fixed at X = ±0.30 m; express wide-grip via wider elbow flare + chest lean
      const handleX = THREE.MathUtils.clamp(0.30 * (params.gripWidth || 1.0), 0.28, 0.305);
      const flareExtra = wideBias * 0.16;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handleX, 1.08, 0.08),
          ARCH_HAND_Q.dip[side],
          new THREE.Vector3(
            sgn * lerp(handleX + 0.02 + flareExtra, handleX + 0.06 + flareExtra, t),
            lerp(1.38, 1.37, t),
            lerp(-0.30, -0.46, t)
          ),
          {
            clavicleElevate: lerp(-3, 5, t),
            clavicleProtract: lerp(3, 5, t),
            grip: 1.0,
            maxBendDeg: 108,
            maxTwistDeg: 46,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 2. Bench Press (Barbell or Dumbbell, Flat / +30° Incline / -14° Decline)
  bench_press: {
    defaultEquipment: 'benchPress',
    defaultCamera: { pos: [2.05, 1.55, 2.15], target: [0.0, 0.56, -0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB =
        params.equipmentKind === 'benchDumbbells' ||
        params.equipmentKind === 'benchInclineDumbbells' ||
        params.equipmentKind === 'benchDeclineDumbbells';
      const inclineMode = params.incline || 'flat';
      const gripX = THREE.MathUtils.clamp((isDB ? 0.33 : 0.42) * (params.gripWidth || 1.0), 0.24, isDB ? 0.40 : 0.49);
      const pron = gripPronationDeg(params.pronation, 145);
      // Geometrically lower lockout height for wider grips so arms stay smoothly below full-extension IK clamp
      const wideDropY = !isDB ? Math.max(0, gripX - 0.42) * 0.55 : 0;

      let barYTop, barYBot, barZTop, barZBot, poleYTop, poleYBot, poleZTop, poleZBot;
      if (inclineMode === 'incline') {
        // +30 deg Technogym Pure Incline Bench posture
        rig.applyPose({
          pelvis: { x: 0, y: 0.575 - rig.metrics.pelvisHeight, z: 0.12, pitch: -60 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.066, 0.49),
            new THREE.Vector3(sgn * 0.27, 0.57, 0.47),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
        barYTop = 1.31 - wideDropY;
        barYBot = isDB ? 1.03 : 1.01;
        barZTop = -0.04;
        barZBot = 0.02;
        poleYTop = 0.84;
        poleYBot = 0.68;
        poleZTop = -0.04;
        poleZBot = 0.06;
      } else if (inclineMode === 'decline') {
        // -14 deg Technogym Pure Decline Bench posture (legs hooked cleanly over front roller)
        rig.applyPose({
          pelvis: { x: 0, y: 0.64 - rig.metrics.pelvisHeight, z: 0.14, pitch: -102 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.21, 0.17, 0.49),
            new THREE.Vector3(sgn * 0.23, 0.56, 0.45),
            { footFlat: false, footYaw: sgn * 6 }
          );
        }
        barYTop = 1.04 - wideDropY;
        barYBot = isDB ? 0.74 : 0.72;
        barZTop = -0.24;
        barZBot = -0.22;
        poleYTop = 0.50;
        poleYBot = 0.36;
        poleZTop = -0.14;
        poleZBot = -0.06;
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: 0.605 - rig.metrics.pelvisHeight, z: 0.10, pitch: -90 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.25, 0.066, 0.50),
            new THREE.Vector3(sgn * 0.27, 0.64, 0.46),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
        barYTop = 1.13 - wideDropY;
        barYBot = isDB ? 0.82 : 0.80;
        barZTop = -0.34;
        barZBot = -0.27;
        poleYTop = 0.58;
        poleYBot = 0.42;
        poleZTop = -0.18;
        poleZBot = -0.06;
      }

      const barY = lerp(barYTop, barYBot, t);
      const barZ = lerp(barZTop, barZBot, t);
      const elbowPoleY = lerp(poleYTop, poleYBot, t);
      const elbowPoleZ = lerp(poleZTop, poleZBot, t);

      if (!isDB) equip.benchRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (!isDB) {
          // Rigid barbell moves bilaterally with shared phase `t`
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * (gripX + 0.20), elbowPoleY, elbowPoleZ),
            {
              clavicleElevate: lerp(6, -5, t),
              clavicleProtract: lerp(4, -9, t),
              grip: 1.0,
              maxBendDeg: 108,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        } else {
          // Independent dumbbells: drive Y, Z, X, elbow pole, and clavicle from each side's own phase `w.t`
          const w = phaseForSide(cycle01, side, params.alternating);
          const yS = lerp(barYTop, barYBot, w.t);
          const zS = lerp(barZTop, barZBot, w.t);
          const xS = lerp(gripX * 0.88, gripX * 1.10, w.t);
          const poleYS = lerp(poleYTop, poleYBot, w.t);
          const poleZS = lerp(poleZTop, poleZBot, w.t);
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * xS, yS, zS),
            new THREE.Vector3(sgn * (xS + 0.22), poleYS, poleZS),
            {
              clavicleElevate: lerp(6, -5, w.t),
              clavicleProtract: lerp(4, -9, w.t),
              pronation: pron,
              wristFlex: -10,
              grip: 1.0,
              palmOffset: 0.068,
              maxBendDeg: 102,
              maxTwistDeg: 48,
            }
          );
        }
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: 0.35 + 0.65 * concentric };
    },
  },

  // 3. Push-Up (True Rigid Straight-Plank Pivot Around Planted Toes + Fixed Flat-Palm World Anchors!)
  pushup: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [1.85, 0.90, 1.76], target: [0.0, 0.30, -0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const handX = THREE.MathUtils.clamp(0.34 * (params.gripWidth || 1.0), 0.28, 0.40);
      // Wider hand placement naturally lowers chest lockout angle so palms stay 0.00 mm locked at full extension
      const widePitchOffset = Math.max(0, handX - 0.34) * 32;
      const bodyPitch = lerp(70.5 + widePitchOffset, 80.8, t); // Rigid straight plank tilting cleanly within exact arm reach
      const toeAnchorY = 0.026;
      const toeAnchorZ = -0.82;

      // 1. Pose rigid straight-plank spine & athletic straight legs (4 deg soft knee, 0 deg thigh twist!)
      //    Ankles dorsiflex naturally so balls of feet stay squarely planted underneath the ankles!
      const ankleDorsi = Math.max(12, 96 - bodyPitch);
      rig.applyPose({
        pelvis: { x: 0, y: 0, z: 0, pitch: bodyPitch },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -18, turn: 0, tilt: 0 },
        head: { nod: -14, turn: 0, tilt: 0 },
        legL: { flexion: 2, abduction: 2.5, externalRot: 2, kneeFlex: 4, ankleDorsi },
        legR: { flexion: 2, abduction: 2.5, externalRot: 2, kneeFlex: 4, ankleDorsi },
      });

      // 2. Pin the toes to exact world-space floor contact (0.00 mm toe slide!)
      const toePos = rig.getBoneWorldPosition('toes.L', new THREE.Vector3());
      const pelvisBone = rig.bones.get('pelvis');
      if (pelvisBone) {
        pelvisBone.position.y += toeAnchorY - toePos.y;
        pelvisBone.position.z += toeAnchorZ - toePos.z;
        rig.root.updateMatrixWorld(true);
      }

      // 3. Fixed flat-palm world anchors planted solidly on the floor plane (0.00 mm palm slide!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handX, 0.052, 0.45),
          ARCH_HAND_Q.pushup[side],
          new THREE.Vector3(sgn * (handX + 0.22), lerp(0.42, 0.35, t), 0.16),
          {
            clavicleElevate: lerp(4, -5, t),
            clavicleProtract: lerp(6, -7, t),
            grip: 0.0,
            localAnchorOffset: FLAT_PALM_LOCAL,
            maxBendDeg: 108,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: 0.35 + 0.65 * concentric };
    },
  },

  // 4. Chest Fly (Supine Dumbbell Fly on Minimal Bench Pad OR Standing Cable Crossover)
  chest_fly: {
    defaultEquipment: 'benchDumbbells',
    defaultCamera: { pos: [2.05, 1.66, 2.15], target: [0.0, 0.56, -0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      if (params.equipmentKind === 'cableFly') {
        const isLow = params.cableHeight === 'low';
        rig.applyPose({
          pelvis: { x: 0, y: -0.04, z: 0.02, pitch: 12 },
          spine: { flexion: 4, lateral: 0, twist: 0 },
          neck: { nod: -6, turn: 0, tilt: 0 },
          head: { nod: -3, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.16, 0.066, 0.20), new THREE.Vector3(0.18, 0.45, 0.44), { footFlat: true, footYaw: 6 });
        rig.solveLegIK('R', new THREE.Vector3(-0.16, 0.066, -0.18), new THREE.Vector3(-0.18, 0.45, 0.14), { footFlat: true, footYaw: -8 });

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const ang = lerp(1.18, 0.22, t);
          const radius = 0.48;
          const hx = sgn * (0.09 + Math.sin(ang) * radius);
          const hz = 0.08 + Math.cos(ang) * radius;
          const hy = isLow ? lerp(1.06, 1.38, t) : lerp(1.36, 1.08, t);
          rig.solveArmIK(
            side,
            new THREE.Vector3(hx, hy, hz),
            new THREE.Vector3(sgn * (Math.abs(hx) + 0.18), hy - 0.06, hz - 0.18),
            {
              clavicleElevate: isLow ? lerp(-4, 10, t) : lerp(8, -4, t),
              clavicleProtract: lerp(-9, 10, t),
              pronation: 85,
              wristFlex: 4,
              grip: 1.0,
              palmOffset: 0.068,
              maxBendDeg: 92,
              maxTwistDeg: 44,
            }
          );
        }
        return { pulse: concentric, contraction: 0.30 + 0.70 * concentric };
      }

      rig.applyPose({
        pelvis: { x: 0, y: 0.605 - rig.metrics.pelvisHeight, z: 0.10, pitch: -90 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 6, turn: 0, tilt: 0 },
        head: { nod: 4, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.25, 0.066, 0.50),
          new THREE.Vector3(sgn * 0.27, 0.64, 0.46),
          { footFlat: true, footYaw: sgn * 10 }
        );

        const ang = lerp(0.20, 1.26, t);
        const radius = 0.50;
        const hx = sgn * (0.14 + Math.sin(ang) * radius);
        const hy = 0.63 + Math.cos(ang) * radius;
        rig.solveArmIK(
          side,
          new THREE.Vector3(hx, hy, -0.28),
          new THREE.Vector3(sgn * (Math.abs(hx) + 0.14), hy - 0.16, -0.20),
          {
            clavicleElevate: 0,
            clavicleProtract: lerp(6, -9, t),
            pronation: 85,
            wristFlex: 4,
            grip: 1.0,
            palmOffset: 0.068,
            maxBendDeg: 95,
            maxTwistDeg: 46,
          }
        );
      }

      syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
      syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      return { pulse: concentric, contraction: (1 - t) * 0.6 + concentric * 0.4 };
    },
  },

  // 5. Overhead Shoulder Press (Barbell or Dumbbell, Standing)
  overhead_press: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.88, 1.48, 3.12], target: [0.0, 1.16, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = params.equipmentKind === 'freeBarbell';
      const gripX = (isBar ? 0.43 : 0.36) * (params.gripWidth || 1.0);

      rig.applyPose({
        pelvis: { x: 0, y: -0.014, z: 0, pitch: lerp(2, -2, t) },
        spine: { flexion: lerp(2, -3, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, -4, t), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.17, 0.0, 0.36, 9);

      const barY = lerp(1.52, 1.89, t);
      const barZ = lerp(0.24, 0.08, t);
      if (isBar) equip.powerRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = phaseForSide(cycle01, side, params.alternating);
        if (isBar) {
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.overhead[side],
            new THREE.Vector3(sgn * (gripX + 0.14), barY - 0.32, barZ + 0.16),
            {
              clavicleElevate: lerp(6, 22, w.t),
              clavicleProtract: 0,
              grip: 1.0,
              maxBendDeg: 108,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        } else if (params.variant === 'arnold') {
          // Authentic Arnold Press: starts supinated palms-toward-chest in front of shoulders (|hx| >= 0.24m -> 0 DB clip!)
          // and smoothly rotates ~150 deg outward around +Y into pronated overhead lockout with zero wrist flip!
          const hy = lerp(1.46, 1.90, w.t);
          const hz = lerp(0.26, 0.06, w.t);
          const hx = lerp(0.24, gripX - 0.06, w.t);
          const rotAng = lerp(0.22, 2.76, w.t);
          const thumbDir = new THREE.Vector3(
            sgn * Math.cos(rotAng),
            0.04,
            -Math.sin(rotAng)
          ).normalize();
          const palmDir = new THREE.Vector3(
            -sgn * Math.sin(rotAng),
            lerp(0.18, 0.42, w.t),
            -Math.cos(rotAng)
          ).normalize();
          const arnoldQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            arnoldQ,
            new THREE.Vector3(sgn * lerp(0.26, hx + 0.09, w.t), hy - 0.30, lerp(0.26, hz + 0.14, w.t)),
            {
              clavicleElevate: lerp(4, 22, w.t),
              clavicleProtract: lerp(4, 0, w.t),
              grip: 1.0,
              maxBendDeg: 108,
              maxTwistDeg: 50,
              fixedInWorld: false,
            }
          );
        } else {
          // Smooth closed-form scapular-plane dumbbell press: vertical forearms under bells, zero IK snap!
          const hy = lerp(1.51, 1.90, w.t);
          const hz = lerp(0.15, 0.06, w.t);
          const hx = lerp(gripX + 0.03, gripX - 0.07, w.t);
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            ARCH_HAND_Q.overheadDB[side],
            new THREE.Vector3(sgn * (hx + 0.09), hy - 0.32, hz + 0.14),
            {
              clavicleElevate: lerp(4, 22, w.t),
              clavicleProtract: 0,
              grip: 1.0,
              maxBendDeg: 108,
              maxTwistDeg: 50,
              fixedInWorld: false,
            }
          );
        }
      }

      if (!isBar && params.equipmentKind === 'dumbbells') {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 6. Deltoid Raises & Shrugs (Lateral / Front / Rear Delt Fly / Upright Row / Shrug)
  raise_delts: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.78, 1.38, 2.82], target: [0.0, 0.94, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const plane = params.plane || 'lateral';

      const isRear = plane === 'rear';
      const isFront = plane === 'front';
      const isShrug = plane === 'shrug';
      const isBar = params.equipmentKind === 'freeBarbell';

      const pose = {
        pelvis: { x: 0, y: isRear ? -0.10 : -0.015, z: isRear ? -0.10 : 0, pitch: isRear ? 46 : 5 },
        spine: { flexion: isRear ? 6 : 4, lateral: 0, twist: 0 },
        neck: { nod: isRear ? -24 : -3, turn: 0, tilt: 0 },
      };

      if (!isBar) {
        for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
          const w = phaseForSide(cycle01, side, params.alternating);
          if (isShrug) {
            // Counter-rotate upperarm abduction against clavicle elevation so dumbbells travel vertically beside thighs!
            pose[key] = {
              flexion: 6,
              abduction: lerp(13, -12, w.t),
              elbowFlex: 10,
              pronation: 85,
              clavicleElevate: lerp(-4, 24, w.t),
              grip: 1.0,
            };
          } else if (isFront) {
            // Handled via exact shoulder-width anchored hand IK below (zero inner hex-DB collision!)
          } else if (isRear) {
            // Bent-over horizontal T-abduction rear-delt fly (low flexion relative to 46° pitched torso!)
            pose[key] = {
              flexion: lerp(38, 4, w.t),
              abduction: lerp(12, 82, w.t),
              elbowFlex: lerp(18, 22, w.t),
              pronation: 95,
              clavicleElevate: lerp(0, 10, w.t),
              grip: 1.0,
            };
          } else {
            // Scapular-plane lateral raise stopping crisply at horizontal shoulder height
            pose[key] = {
              flexion: lerp(10, 20, w.t),
              abduction: lerp(12, 76, w.t),
              internalRot: 0,
              elbowFlex: lerp(16, 20, w.t),
              pronation: lerp(85, 106, w.t),
              wristFlex: -4,
              clavicleElevate: lerp(0, 12, w.t),
              grip: 1.0,
            };
          }
        }
      }

      rig.applyPose(pose);
      groundStandingFeet(rig, 0.16, 0.0, isRear ? 0.42 : 0.35, 8);

      if (!isBar && isFront) {
        // Exact shoulder-width overhand Dumbbell Front Raise: |hx| = 0.24 m -> +140 mm clearance between inner DB heads!
        const dbGripX = 0.24;
        const r = 0.54;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const ang = lerp(0.24, 1.48, w.t);
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`);
          const hy = sh.y - Math.cos(ang) * r;
          const hz = Math.max(0.23, sh.z + Math.sin(ang) * r);
          const palmDir = new THREE.Vector3(0, -Math.sin(ang), -Math.cos(ang)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * dbGripX, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (dbGripX + 0.08), hy - 0.18, hz - 0.24),
            {
              clavicleElevate: lerp(0, 14, w.t),
              clavicleProtract: lerp(0, 6, w.t),
              grip: 1.0,
              maxBendDeg: 102,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      }

      if (isBar) {
        const gripX = 0.27 * (params.gripWidth || 1.0);
        if (isShrug) {
          // Barbell Shrug: compute barY from live shoulder height so hands stay 0.0 mm locked across full elevation!
          const sh = rig.getBoneWorldPosition('upperarm.L');
          const elevLift = lerp(0.0, 0.075, t);
          const barY = sh.y - 0.568 + elevLift;
          const barZ = 0.195;
          equip.powerRig.barbell.position.set(0, barY, barZ);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            rig.solveAnchoredHandIK(
              side,
              new THREE.Vector3(sgn * gripX, barY, barZ),
              ARCH_HAND_Q.rowOver[side],
              new THREE.Vector3(sgn * (gripX + 0.06), barY + 0.34, barZ - 0.16),
              {
                clavicleElevate: lerp(-4, 24, t),
                clavicleProtract: lerp(-3, 2, t),
                grip: 1.0,
                maxBendDeg: 95,
                maxTwistDeg: 48,
                fixedInWorld: false,
              }
            );
          }
        } else if (isRear) {
          // Bent-Over Wide-Grip Barbell Rear Delt Raise / High Row (natively clear of 46° pitched chest!)
          const wideX = 0.44 * (params.gripWidth || 1.0);
          const barY = lerp(0.62, 0.94, t);
          const barZ = lerp(0.38, 0.36, t);
          equip.powerRig.barbell.position.set(0, barY, barZ);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            rig.solveAnchoredHandIK(
              side,
              new THREE.Vector3(sgn * wideX, barY, barZ),
              ARCH_HAND_Q.rowOver[side],
              new THREE.Vector3(sgn * (wideX + 0.16), lerp(0.92, 1.18, t), lerp(0.26, 0.14, t)),
              {
                clavicleElevate: lerp(2, 8, t),
                clavicleProtract: lerp(10, -10, t),
                grip: 1.0,
                maxBendDeg: 102,
                maxTwistDeg: 48,
                fixedInWorld: false,
              }
            );
          }
        } else {
          // Barbell Front Raise: clean forward arc from upper thighs to shoulder level
          const ang = lerp(0.18, 1.48, t);
          const sh = rig.getBoneWorldPosition('upperarm.L');
          const r = 0.55;
          const barY = sh.y - Math.cos(ang) * r;
          const barZ = Math.max(0.21, sh.z + Math.sin(ang) * r);
          equip.powerRig.barbell.position.set(0, barY, barZ);
          const palmDir = new THREE.Vector3(0, -Math.sin(ang), -Math.cos(ang)).normalize();
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
            rig.solveAnchoredHandIK(
              side,
              new THREE.Vector3(sgn * gripX, barY, barZ),
              handQ,
              new THREE.Vector3(sgn * (gripX + 0.08), barY - 0.18, barZ - 0.24),
              {
                clavicleElevate: lerp(0, 14, t),
                clavicleProtract: lerp(0, 6, t),
                grip: 1.0,
                maxBendDeg: 102,
                maxTwistDeg: 46,
                fixedInWorld: false,
              }
            );
          }
        }
      } else if (params.equipmentKind === 'dumbbells' || !params.equipmentKind) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 7. Pull-Up / Chin-Up (Fixed World-Space Hand Anchors)
  pullup: {
    defaultEquipment: 'pullupRig',
    defaultCamera: { pos: [-0.90, 1.56, -3.05], target: [0.0, 1.32, 0.10] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const gripX = THREE.MathUtils.clamp(0.36 * (params.gripWidth || 1.0), 0.26, 0.44);
      const narrowFactor = THREE.MathUtils.clamp((0.36 - gripX) / 0.10, 0, 1);
      const wideFactor = THREE.MathUtils.clamp((gripX - 0.36) / 0.08, 0, 1);
      const isUnder = params.pronation === 'supinated';
      const qMap = isUnder ? ARCH_HAND_Q.pullupUnder : ARCH_HAND_Q.pullupOver;
      // Narrow grips naturally peak slightly lower with elbows consistently anterior (no axis-crossing swivel); wide grips hang slightly higher within reach
      const pelvisWorldY = lerp(1.09 + wideFactor * 0.03, 1.45 - narrowFactor * 0.065, t);
      const pelvisZ = lerp(0.14, 0.04, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisWorldY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: lerp(-3, -10, t) },
        spine: { flexion: lerp(2, -7, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-5, -9, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-4, -7, t), turn: 0, tilt: 0 },
        legL: { flexion: lerp(8, 15, t), abduction: 3, externalRot: 4, kneeFlex: lerp(48, 62, t), ankleDorsi: -20 },
        legR: { flexion: lerp(8, 15, t), abduction: 3, externalRot: 4, kneeFlex: lerp(54, 68, t), ankleDorsi: -20 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, 2.18, 0.16),
          qMap[side],
          new THREE.Vector3(
            sgn * lerp(gripX + 0.20, gripX + 0.26 - narrowFactor * 0.04, t),
            lerp(1.86, 1.56, t),
            lerp(0.06 + narrowFactor * 0.18, 0.16 + narrowFactor * 0.14, t)
          ),
          {
            clavicleElevate: lerp(22, -2, t),
            clavicleProtract: lerp(4, -8, t),
            grip: 1.0,
            maxBendDeg: 108,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 8. Bent-Over Row (Barbell or Dumbbell)
  bent_row: {
    defaultEquipment: 'freeBarbell',
    defaultCamera: { pos: [2.05, 1.32, 2.08], target: [0.0, 0.85, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB = params.equipmentKind === 'dumbbells';
      const gripX = (isDB ? 0.27 : 0.41) * (params.gripWidth || 1.0);
      const pron = gripPronationDeg(params.pronation, isDB ? 85 : 155);

      rig.applyPose({
        pelvis: { x: 0, y: -0.14, z: -0.15, pitch: 44 },
        spine: { flexion: 5, lateral: 0, twist: 0 },
        neck: { nod: -22, turn: 0, tilt: 0 },
        head: { nod: -12, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.17, -0.02, 0.32, 9);

      const barY = lerp(0.57, 0.79, t);
      const barZ = lerp(0.28, 0.21, t);
      if (!isDB) equip.powerRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = phaseForSide(cycle01, side, params.alternating);
        if (!isDB) {
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.rowOver[side],
            new THREE.Vector3(sgn * (gripX + 0.14), lerp(0.84, 1.14, w.t), lerp(0.18, -0.18, w.t)),
            {
              clavicleElevate: lerp(4, -3, w.t),
              clavicleProtract: lerp(10, -12, w.t),
              grip: 1.0,
              maxBendDeg: 108,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        } else {
          const hy = lerp(0.58, 0.86, w.t);
          const hz = lerp(0.26, 0.17, w.t);
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * gripX, hy, hz),
            new THREE.Vector3(sgn * (gripX + 0.14), lerp(0.84, 1.14, w.t), lerp(0.18, -0.18, w.t)),
            {
              clavicleElevate: lerp(4, -3, w.t),
              clavicleProtract: lerp(10, -12, w.t),
              pronation: pron,
              wristFlex: 4,
              grip: 1.0,
              palmOffset: 0.068,
              maxBendDeg: 100,
              maxTwistDeg: 48,
            }
          );
        }
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 9. Biceps Curl (Supinated / Hammer / Reverse, Dumbbell or Barbell, Bilateral or Alternating)
  biceps_curl: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.58, 1.30, 2.55], target: [0.0, 0.94, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = params.equipmentKind === 'freeBarbell';
      const pronTop = gripPronationDeg(params.pronation, 8);
      const pronBot = params.pronation === 'pronated' ? 148 : params.pronation === 'neutral' ? 85 : 72;

      const pose = {
        pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -1, t) },
        spine: { flexion: lerp(1, -2, t), lateral: 0, twist: 0 },
        neck: { nod: 2, turn: 0, tilt: 0 },
      };

      if (!isBar) {
        for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
          const w = phaseForSide(cycle01, side, params.alternating);
          pose[key] = {
            flexion: lerp(5, 18, w.t),
            abduction: 11,
            internalRot: lerp(0, -8, w.t),
            elbowFlex: lerp(10, 96, w.t),
            pronation: lerp(pronBot, pronTop, w.t),
            wristFlex: lerp(0, 6, w.t),
            grip: 1.0,
          };
        }
        rig.applyPose(pose);
        groundStandingFeet(rig, 0.14, 0.0, 0.35, 7);
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      } else {
        rig.applyPose(pose);
        groundStandingFeet(rig, 0.15, 0.0, 0.35, 7);
        const gripX = 0.31 * (params.gripWidth || 1.0);
        const ang = lerp(-1.18, 0.22, t);
        const barY = 1.11 + Math.sin(ang) * 0.29;
        const barZ = 0.12 + Math.cos(ang) * 0.29;
        equip.powerRig.barbell.position.set(0, barY, barZ);
        const qMap = params.pronation === 'pronated' ? ARCH_HAND_Q.rowOver : ARCH_HAND_Q.curlSup;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            qMap[side],
            new THREE.Vector3(sgn * (gripX + 0.04), 1.06, -0.18),
            { grip: 1.0, maxBendDeg: 108, maxTwistDeg: 46, fixedInWorld: false }
          );
        }
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 10. Triceps Extension (Overhead Cable Rope / Barbell / Dumbbell / Kickback)
  triceps_ext: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.68, 1.48, 2.55], target: [0.0, 1.08, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isKickback = params.variant === 'kickback';
      const isCableRope = params.equipmentKind === 'cableOverheadRope';
      const isBar = params.equipmentKind === 'freeBarbell';

      if (isKickback) {
        rig.applyPose({
          pelvis: { x: 0, y: -0.14, z: -0.14, pitch: 48 },
          spine: { flexion: 5, lateral: 0, twist: 0 },
          neck: { nod: -24, turn: 0, tilt: 0 },
          armL: { flexion: -18, abduction: 12, elbowFlex: lerp(92, 10, t), pronation: 85, grip: 1.0 },
          armR: { flexion: -18, abduction: 12, elbowFlex: lerp(92, 10, t), pronation: 85, grip: 1.0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
      } else if (isCableRope) {
        // Athletic split-stance Overhead Cable Rope Triceps Extension (facing away from high rear pulley!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.045, z: 0.04, pitch: 26 },
          spine: { flexion: 5, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -6, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.15, 0.066, 0.26), new THREE.Vector3(0.17, 0.45, 0.50), { footFlat: true, footYaw: 5 });
        rig.solveLegIK('R', new THREE.Vector3(-0.15, 0.066, -0.24), new THREE.Vector3(-0.17, 0.44, 0.06), { footFlat: true, footYaw: -8 });

        // Elbows stay locked forward-up beside temples while forearms extend smoothly forward & up!
        // Pole stays far forward/below sh->hand (50-88 deg separation) so zero collinearity or twist flip.
        const ang = lerp(2.12, 0.62, t); // t=0 stretched behind/above head, t=1 extended forward/up
        const pivotY = 1.54;
        const pivotZ = 0.45;
        const r = 0.28;
        const handY = pivotY + Math.sin(ang) * r;
        const handZ = pivotZ + Math.cos(ang) * r;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * lerp(0.145, 0.175, t), handY, handZ),
            new THREE.Vector3(sgn * 0.24, 1.32, 0.78),
            {
              clavicleElevate: 16,
              clavicleProtract: 6,
              pronation: 85,
              wristFlex: -4,
              grip: 1.0,
              palmOffset: 0.068,
              maxBendDeg: 106,
              maxTwistDeg: 46,
            }
          );
        }
      } else if (isBar) {
        // Standing Barbell Overhead Triceps Extension (elbows angled ~25deg forward of ears for clean flexion plane!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 4 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);

        const gripX = 0.215 * (params.gripWidth || 1.0);
        const ang = lerp(1.42, 0.22, t); // t=0 behind upper head, t=1 overhead extension
        const r = 0.295;
        const pivotY = 1.67;
        const pivotZ = 0.15;
        const barY = pivotY + Math.cos(ang) * r;
        const barZ = pivotZ - Math.sin(ang) * r;
        equip.powerRig.barbell.position.set(0, barY, barZ);
        // Exact neutral-wrist overhand palm direction (perpendicular to forearm: +Y at bottom, +Z at lockout!)
        const palmDir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang)).normalize();
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.02), 1.56, 0.58),
            {
              clavicleElevate: 18,
              clavicleProtract: 6,
              grip: 1.0,
              maxBendDeg: 106,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 2 },
          spine: { flexion: 0, lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
          armL: { flexion: 14, abduction: 152, elbowFlex: lerp(96, 10, t), pronation: 85, grip: 1.0 },
          armR: { flexion: 14, abduction: 152, elbowFlex: lerp(96, 10, t), pronation: 85, grip: 1.0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
      }

      if (params.equipmentKind === 'dumbbells' || !params.equipmentKind) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 11. Squat (Barbell High-Bar / Sumo / Dumbbell / Bodyweight)
  squat: {
    defaultEquipment: 'squatRack',
    defaultCamera: { pos: [2.15, 1.44, 2.42], target: [0.0, 0.78, -0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = params.equipmentKind === 'squatRack';
      const isDB = params.equipmentKind === 'dumbbells';
      const stanceX = params.sumo ? 0.25 : 0.185;
      const toeOut = params.sumo ? 24 : 13;

      const hipDrop = lerp(params.sumo ? -0.045 : -0.015, -0.405, t);
      const hipBack = lerp(-0.01, -0.215, t);
      const torsoLean = lerp(5, 29, t);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoLean },
        spine: { flexion: lerp(2, 7, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-4, -20, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-2, -12, t), turn: 0, tilt: 0 },
        armL: !isBar
          ? { flexion: isDB ? lerp(6, 26, t) : lerp(18, 72, t), abduction: isDB ? 14 : 10, elbowFlex: isDB ? 16 : 22, pronation: 85, grip: isDB ? 1.0 : 0.25 }
          : undefined,
        armR: !isBar
          ? { flexion: isDB ? lerp(6, 26, t) : lerp(18, 72, t), abduction: isDB ? 14 : 10, elbowFlex: isDB ? 16 : 22, pronation: 85, grip: isDB ? 1.0 : 0.25 }
          : undefined,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, 0.066, 0.02),
          new THREE.Vector3(sgn * lerp(stanceX + 0.04, stanceX + 0.14, t), lerp(0.46, 0.49, t), lerp(0.32, 0.56, t)),
          { footFlat: true, footYaw: sgn * toeOut }
        );
      }

      if (isBar) {
        const neckPos = rig.getBoneWorldPosition('neck');
        const barY = neckPos.y - 0.014;
        const barZ = neckPos.z - 0.115;
        equip.powerRig.barbell.position.set(0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.49, barY, barZ),
            ARCH_HAND_Q.squat[side],
            new THREE.Vector3(sgn * 0.54, barY - 0.42, barZ - 0.16),
            { clavicleElevate: 6, clavicleProtract: -10, grip: 1.0, maxBendDeg: 108, maxTwistDeg: 48, fixedInWorld: false }
          );
        }
      } else if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
    },
  },

  // 12. Lunge / Split Squat (Bodyweight, Dumbbell, or High-Bar Barbell)
  lunge: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [2.25, 1.32, 2.15], target: [0.0, 0.78, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB = params.equipmentKind === 'dumbbells';
      const isBar = params.equipmentKind === 'squatRack';

      const hipDrop = lerp(-0.088, -0.325, t);
      const pose = {
        pelvis: { x: 0, y: hipDrop, z: lerp(0.01, 0.07, t), pitch: lerp(4, 11, t) },
        spine: { flexion: 3, lateral: 0, twist: 0 },
        neck: { nod: -4, turn: 0, tilt: 0 },
      };
      if (!isBar) {
        pose.armL = { flexion: 6, abduction: 13, elbowFlex: 14, pronation: 85, grip: isDB ? 1.0 : 0.2 };
        pose.armR = { flexion: 6, abduction: 13, elbowFlex: 14, pronation: 85, grip: isDB ? 1.0 : 0.2 };
      }
      rig.applyPose(pose);

      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.14, 0.066, 0.29),
        new THREE.Vector3(0.15, lerp(0.44, 0.43, t), lerp(0.42, 0.52, t)),
        { footFlat: true, footYaw: 4 }
      );
      const rearPitch = lerp(18, 28, t);
      const rearPitchRad = rearPitch * (Math.PI / 180);
      const footLever = 0.13;
      rig.solveLegIK(
        'R',
        new THREE.Vector3(
          -0.14,
          0.068 + footLever * Math.sin(rearPitchRad),
          -0.31 + footLever * (1 - Math.cos(rearPitchRad))
        ),
        new THREE.Vector3(-0.15, lerp(0.40, 0.16, t), lerp(-0.10, -0.02, t)),
        { footFlat: true, footPitch: rearPitch }
      );

      if (isBar) {
        const neckPos = rig.getBoneWorldPosition('neck');
        const barY = neckPos.y - 0.014;
        const barZ = neckPos.z - 0.115;
        equip.powerRig.barbell.position.set(0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.49, barY, barZ),
            ARCH_HAND_Q.squat[side],
            new THREE.Vector3(sgn * 0.54, barY - 0.42, barZ - 0.16),
            { clavicleElevate: 6, clavicleProtract: -10, grip: 1.0, maxBendDeg: 108, maxTwistDeg: 48, fixedInWorld: false }
          );
        }
      } else if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
    },
  },

  // 13. Deadlift / Romanian Deadlift / Hip Hinge (Conventional, Sumo, Dumbbell)
  deadlift: {
    defaultEquipment: 'deadliftPlatform',
    defaultCamera: { pos: [2.18, 1.26, 2.18], target: [0.0, 0.72, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isRDL = params.rdl;
      const isDB = params.equipmentKind === 'dumbbells';
      const stanceX = params.sumo ? 0.25 : 0.145;
      const toeOut = params.sumo ? 24 : 8;

      const hipDrop = lerp(params.sumo ? -0.045 : -0.01, isRDL ? -0.14 : -0.285, t);
      const hipBack = lerp(-0.02, -0.275, t);
      const hingePitch = lerp(2, isRDL ? 64 : 62, t);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: hingePitch },
        spine: { flexion: lerp(1, 5, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, -26, t), turn: 0, tilt: 0 },
        head: { nod: lerp(0, -14, t), turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, 0.066, -0.02),
          new THREE.Vector3(sgn * (stanceX + 0.03), lerp(0.46, 0.48, t), lerp(0.20, isRDL ? 0.14 : 0.28, t)),
          { footFlat: true, footYaw: sgn * toeOut }
        );
      }

      const gripX = params.sumo ? 0.17 : 0.25;
      const shPos = rig.getBoneWorldPosition('upperarm.L');
      const thPos = rig.getBoneWorldPosition('thigh.L');
      const knPos = rig.getBoneWorldPosition('shin.L');
      const ftPos = rig.getBoneWorldPosition('foot.L');

      const minBarY = isRDL ? 0.36 : 0.225;
      const approxBarY = Math.max(minBarY, shPos.y - 0.575);
      const smoothLegFrontZ = (a, b, rad, refY) => {
        let maxZ = 0.145;
        const margin = rad + 0.026;
        for (let i = 0; i <= 10; i++) {
          const u = i / 10;
          const py = lerp(a.y, b.y, u);
          const pz = lerp(a.z, b.z, u);
          const dy = Math.abs(py - refY);
          const band = 0.22;
          if (dy < band) {
            const s = 1 - dy / band;
            const w = s * s * (3 - 2 * s);
            const targetZ = pz + margin;
            const smoothZ = lerp(0.145, targetZ, w);
            if (smoothZ > maxZ) maxZ = smoothZ;
          }
        }
        return maxZ;
      };

      const barZ = Math.max(
        0.155,
        smoothLegFrontZ(thPos, knPos, 0.072, approxBarY),
        smoothLegFrontZ(knPos, ftPos, 0.058, approxBarY)
      );
      const dxArm = gripX - shPos.x;
      const dzArm = barZ + 0.036 - shPos.z;
      const reachVert = Math.sqrt(Math.max(0.04, 0.514 * 0.514 - dxArm * dxArm - dzArm * dzArm));
      const barY = Math.max(minBarY, shPos.y - reachVert - 0.083);
      if (!isDB) equip.powerRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (!isDB) {
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.rowOver[side],
            new THREE.Vector3(sgn * (gripX + 0.04), barY + 0.35, barZ - 0.18),
            {
              clavicleElevate: lerp(-4, 2, t),
              clavicleProtract: lerp(-4, 6, t),
              grip: 1.0,
              maxBendDeg: 105,
              maxTwistDeg: 52,
              fixedInWorld: false,
            }
          );
        } else {
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            new THREE.Vector3(sgn * (gripX + 0.04), barY + 0.35, barZ - 0.18),
            {
              clavicleElevate: lerp(-4, 2, t),
              clavicleProtract: lerp(-4, 6, t),
              pronation: 85,
              wristFlex: 0,
              grip: 1.0,
              palmOffset: 0.068,
            }
          );
        }
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
    },
  },

  // 14. Standing & Seated Calf Raise (True Forefoot Ball-of-Foot Anchor Pivot!)
  calf_raise: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [-1.85, 1.05, -2.35], target: [0.0, 0.72, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB = params.equipmentKind === 'dumbbells' || params.equipmentKind === 'benchDumbbells';
      const pitchDeg = lerp(0, 32, t);
      const pitchRad = (pitchDeg * Math.PI) / 180;
      const footLever = 0.13;
      const ankleY = 0.066 + footLever * Math.sin(pitchRad);
      const ankleZShift = footLever * (1 - Math.cos(pitchRad));
      const heelLift = ankleY - 0.066;

      if (params.seated) {
        // Seated Soleus Calf Raise on Technogym Bench Pad
        rig.applyPose({
          pelvis: { x: 0, y: 0.585 - rig.metrics.pelvisHeight, z: 0.22, pitch: 4 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -3, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.17, ankleY, 0.54 + ankleZShift),
            new THREE.Vector3(sgn * 0.18, 0.55 + heelLift, 0.57 + ankleZShift * 0.5),
            { footFlat: true, footPitch: pitchDeg, footYaw: sgn * 4 }
          );
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * 0.21, 0.68 + heelLift, 0.50),
            new THREE.Vector3(sgn * 0.28, 0.88, 0.24),
            {
              clavicleElevate: -3,
              clavicleProtract: 4,
              pronation: 85,
              wristFlex: 0,
              grip: 1.0,
              palmOffset: 0.068,
              maxBendDeg: 95,
              maxTwistDeg: 42,
            }
          );
        }
        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      // Standing Calf Raise: pivot naturally around the anchored balls of the feet
      rig.applyPose({
        pelvis: { x: 0, y: heelLift - 0.008, z: ankleZShift, pitch: 2 },
        spine: { flexion: 1, lateral: 0, twist: 0 },
        armL: { flexion: 5, abduction: 12, elbowFlex: 12, pronation: 85, grip: isDB ? 1.0 : 0.2 },
        armR: { flexion: 5, abduction: 12, elbowFlex: 12, pronation: 85, grip: isDB ? 1.0 : 0.2 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.125, ankleY, ankleZShift),
          new THREE.Vector3(sgn * 0.13, 0.46 + heelLift, 0.34 + ankleZShift),
          { footFlat: true, footPitch: pitchDeg, footYaw: sgn * 4 }
        );
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // 15. Core Sit-Up / Crunch / Leg Raise / Kneeling Cable Rope Crunch
  core_crunch: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [1.95, 1.18, 1.78], target: [0.0, 0.34, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isLegRaise = params.variant === 'leg_raise';
      const isCableCrunch = params.variant === 'cable_crunch';

      if (isCableCrunch) {
        // Kneeling Cable Rope Crunch on Technogym Floor Mat (facing high front pulley at (0, 1.56, 0.78))
        // POSITIVE hip flexion matches forward pelvis pitch so thighs stay VERTICAL & knees/shins rest flat on mat!
        const torsoPitch = lerp(12, 46, t);
        rig.applyPose({
          pelvis: { x: 0, y: 0.51 - rig.metrics.pelvisHeight, z: -0.10, pitch: torsoPitch },
          spine: { flexion: lerp(8, 48, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(6, 16, t), turn: 0, tilt: 0 },
          head: { nod: lerp(4, 10, t), turn: 0, tilt: 0 },
          // Vertical thighs + 92deg knee flexion -> horizontal shins resting cleanly on floor mat!
          legL: { flexion: torsoPitch + 4, abduction: 7, externalRot: 4, kneeFlex: 92, ankleDorsi: -30 },
          legR: { flexion: torsoPitch + 4, abduction: 7, externalRot: 4, kneeFlex: 92, ankleDorsi: -30 },
        });

        // Pin knees & shins cleanly flush on top of floor mat (Y = 0.000) without floating or penetration
        const kneeL = rig.getBoneWorldPosition('shin.L', new THREE.Vector3());
        const footL = rig.getBoneWorldPosition('foot.L', new THREE.Vector3());
        const minLegY = Math.min(kneeL.y - 0.056, footL.y - 0.050);
        const pelvisBone = rig.bones.get('pelvis');
        if (pelvisBone) {
          pelvisBone.position.y += 0.012 - minLegY;
          rig.root.updateMatrixWorld(true);
        }

        // Lock both hands high beside/in front of forehead/temples so rope junction & cable clear head 100%!
        const headPos = rig.getBoneWorldPosition('head', new THREE.Vector3());
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * 0.155, headPos.y + 0.04, headPos.z + 0.11),
            new THREE.Vector3(sgn * 0.25, headPos.y - 0.18, headPos.z + 0.22),
            {
              clavicleElevate: 12,
              clavicleProtract: 8,
              pronation: 85,
              wristFlex: -6,
              grip: 1.0,
              palmOffset: 0.068,
              maxBendDeg: 106,
              maxTwistDeg: 46,
            }
          );
        }
      } else if (isLegRaise) {
        rig.applyPose({
          pelvis: { x: 0, y: 0.145 - rig.metrics.pelvisHeight, z: 0.0, pitch: -90 },
          spine: { flexion: lerp(4, 14, t), lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          armL: { flexion: 6, abduction: 16, elbowFlex: 8, pronation: 145, grip: 0.1 },
          armR: { flexion: 6, abduction: 16, elbowFlex: 8, pronation: 145, grip: 0.1 },
          legL: { flexion: lerp(14, 82, t), abduction: 3, kneeFlex: 8, ankleDorsi: -10 },
          legR: { flexion: lerp(14, 82, t), abduction: 3, kneeFlex: 8, ankleDorsi: -10 },
        });
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: 0.145 - rig.metrics.pelvisHeight, z: 0.08, pitch: -86 },
          spine: { flexion: lerp(6, 52, t), lateral: 0, twist: params.twist ? lerp(-24, 24, t) : 0 },
          neck: { nod: lerp(8, 22, t), turn: 0, tilt: 0 },
          head: { nod: lerp(4, 10, t), turn: 0, tilt: 0 },
          armL: { flexion: lerp(38, 60, t), abduction: 38, elbowFlex: 96, pronation: 85, grip: 0.35 },
          armR: { flexion: lerp(38, 60, t), abduction: 38, elbowFlex: 96, pronation: 85, grip: 0.35 },
        });

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.15, 0.066, 0.62),
            new THREE.Vector3(sgn * 0.17, 0.44, 0.46),
            { footFlat: true, footYaw: sgn * 6 }
          );
        }
      }

      return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
    },
  },

  // 16..98. Modular Biomechanical Motion Packs (10 Domain Packs)
  ...LOWER_BODY_ARCHETYPES,
  ...CORE_ARCHETYPES,
  ...UPPER_BODY_ARCHETYPES,
  ...ATHLETIC_ARCHETYPES,
  ...CABLE_STRETCH_ARCHETYPES,
  ...FUNCTIONAL_PROPS_ARCHETYPES,
  ...CARDIO_MACHINE_ARCHETYPES,
  ...MACHINE_LOWER_ARCHETYPES,
  ...CORE_STATIONS_ARCHETYPES,
  ...MACHINE_UPPER_ARCHETYPES,
};

export const PACK_AUDIT_VARIANTS = [
  ...LOWER_BODY_VARIANTS,
  ...CORE_VARIANTS,
  ...UPPER_BODY_VARIANTS,
  ...ATHLETIC_VARIANTS,
  ...CABLE_STRETCH_VARIANTS,
  ...FUNCTIONAL_PROPS_VARIANTS,
  ...CARDIO_MACHINE_VARIANTS,
  ...MACHINE_LOWER_VARIANTS,
  ...CORE_STATIONS_VARIANTS,
  ...MACHINE_UPPER_VARIANTS,
];

