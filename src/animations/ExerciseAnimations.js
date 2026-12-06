import * as THREE from 'three';
import { HumanBodyRig } from '../body/HumanBodyRig.js';

const lerp = THREE.MathUtils.lerp;

/**
 * Smooth physiological rep-cycle curve:
 *   cycle01 in [0, 1) -> returns:
 *     t:       0 (start/top) -> 1 (peak eccentric/bottom or peak contraction) -> 0
 *     concentric: 0..1 intensity peaking during active lifting/contraction phase!
 */
export function repWave(cycle01) {
  const c = ((cycle01 % 1) + 1) % 1;
  let t = 0;
  let concentric = 0.25;
  if (c < 0.46) {
    const u = c / 0.46;
    t = 0.5 - 0.5 * Math.cos(u * Math.PI);
    concentric = 0.25 + 0.35 * t;
  } else if (c < 0.54) {
    t = 1.0;
    concentric = 0.78;
  } else if (c < 0.92) {
    const u = (c - 0.54) / 0.38;
    t = 0.5 + 0.5 * Math.cos(u * Math.PI);
    concentric = 0.65 + 0.35 * Math.sin(u * Math.PI);
  } else {
    t = 0.0;
    concentric = 0.35;
  }
  return { t, concentric };
}

/**
 * Helper to attach a dumbbell cleanly to a hand grip socket with custom orientation offset.
 */
function syncDumbbellToHand(rig, side, dumbbellMesh, rotEuler) {
  if (!dumbbellMesh) return;
  const sock = rig.sockets[`hand.${side}`];
  if (!sock) return;
  dumbbellMesh.visible = true;
  sock.updateWorldMatrix(true, false);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  sock.getWorldPosition(pos);
  sock.getWorldQuaternion(quat);
  dumbbellMesh.position.copy(pos);
  dumbbellMesh.quaternion.copy(quat);
  if (rotEuler) {
    const qOff = new THREE.Quaternion().setFromEuler(rotEuler);
    dumbbellMesh.quaternion.multiply(qOff);
  }
}

// Precomputed fixed world-space hand anchor quaternions for stationary bars
const DIP_HAND_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, -0.18, 0)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, -0.18, 0)),
};
const BENCH_HAND_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.62, 0.78)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.62, 0.78)),
};
const SQUAT_HAND_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.22, 0.98)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.22, 0.98)),
};
const PULLUP_HAND_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.14, 0.99)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.14, 0.99)),
};
const DEADLIFT_HAND_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.03, -1.0)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.03, -1.0)),
};

/**
 * 7 Curated Flagship 3D Exercise Animations mapped directly to real exercise IDs
 * in `hasaneyldrm/exercises-dataset`.
 */
export const ANIMATED_EXERCISES = [
  {
    id: '0009',
    displayTitle: 'Chest Dip',
    displaySubtitle: '(Parallel Bars)',
    equipmentKind: 'dipTower',
    cycleSec: 2.8,
    camera: {
      pos: [1.66, 1.68, 2.28],
      target: [0.0, 1.16, 0.02],
    },
    muscleOverride: {
      primaryParts: [
        'pectoralis_major_clavicular',
        'pectoralis_major_sternocostal',
        'pectoralis_major_abdominal',
      ],
      secondaryParts: ['triceps_long', 'triceps_lateral', 'deltoid_anterior'],
      lowerBack: 0.0,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      // True fixed-anchor dip: BOTH hands are 100% immovable world anchors at (X = ±0.30, Y = 1.08, Z = +0.08)!
      // Torso smoothly lowers and rises between the locked parallel handles within exact reachable IK bounds.
      const pelvisY = lerp(0.295, 0.088, t);
      const pelvisZ = lerp(0.02, 0.00, t);
      const pitch = lerp(10, 17, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch },
        spine: { flexion: lerp(4, 7, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-5, -10, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-3, -6, t), turn: 0, tilt: 0 },
        legL: { flexion: lerp(4, 7, t), abduction: 3, externalRot: 3, kneeFlex: lerp(88, 94, t), ankleDorsi: -22 },
        legR: { flexion: lerp(4, 7, t), abduction: 3, externalRot: 3, kneeFlex: lerp(88, 94, t), ankleDorsi: -22 },
      });

      const handleY = 1.08;
      const handleZ = 0.08;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * 0.30, handleY, handleZ),
          DIP_HAND_Q[side],
          new THREE.Vector3(sgn * lerp(0.32, 0.36, t), lerp(1.38, 1.37, t), lerp(-0.30, -0.46, t)),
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

      return { pulse: concentric };
    },
  },

  {
    id: '0025',
    displayTitle: 'Barbell Bench Press',
    displaySubtitle: '(Flat)',
    equipmentKind: 'benchPress',
    cycleSec: 2.9,
    camera: {
      pos: [2.05, 1.55, 2.15],
      target: [0.0, 0.56, -0.02],
    },
    muscleOverride: {
      primaryParts: [
        'pectoralis_major_clavicular',
        'pectoralis_major_sternocostal',
        'pectoralis_major_abdominal',
      ],
      secondaryParts: ['triceps_long', 'triceps_lateral', 'deltoid_anterior'],
      lowerBack: 0.0,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      rig.applyPose({
        pelvis: { x: 0, y: 0.585 - rig.metrics.pelvisHeight, z: 0.04, pitch: -90 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 6, turn: 0, tilt: 0 },
        head: { nod: 4, turn: 0, tilt: 0 },
      });

      // Fixed floor foot anchors
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.25, 0.066, 0.44),
          new THREE.Vector3(sgn * 0.27, 0.63, 0.40),
          { footFlat: true, footYaw: sgn * 10 }
        );
      }

      const barY = lerp(1.11, 0.80, t);
      const barZ = lerp(-0.40, -0.33, t);
      equip.benchRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * 0.42, barY, barZ),
          BENCH_HAND_Q[side],
          new THREE.Vector3(sgn * 0.62, lerp(0.56, 0.40, t), lerp(-0.24, -0.12, t)),
          {
            clavicleElevate: lerp(6, -5, t),
            clavicleProtract: lerp(4, -9, t),
            grip: 1.0,
            maxBendDeg: 112,
            maxTwistDeg: 48,
            fixedInWorld: false,
          }
        );
      }

      return { pulse: concentric };
    },
  },

  {
    id: '0043',
    displayTitle: 'Barbell Full Squat',
    displaySubtitle: '(High-Bar)',
    equipmentKind: 'squatRack',
    cycleSec: 3.1,
    camera: {
      pos: [2.15, 1.44, 2.42],
      target: [0.0, 0.78, -0.04],
    },
    muscleOverride: {
      primaryParts: [
        'gluteus_maximus',
        'gluteus_medius',
        'rectus_femoris',
        'vastus_lateralis',
        'vastus_medialis',
      ],
      secondaryParts: [
        'biceps_femoris_long',
        'semitendinosus',
        'semimembranosus',
        'gastrocnemius_medial',
        'gastrocnemius_lateral',
        'rectus_abdominis',
      ],
      lowerBack: 0.38,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      const hipDrop = lerp(-0.015, -0.405, t);
      const hipBack = lerp(-0.01, -0.215, t);
      const torsoLean = lerp(5, 29, t);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoLean },
        spine: { flexion: lerp(2, 7, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-4, -20, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-2, -12, t), turn: 0, tilt: 0 },
      });

      // Fixed foot anchors (zero foot slide!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.185, 0.066, 0.02),
          new THREE.Vector3(sgn * lerp(0.22, 0.32, t), lerp(0.46, 0.49, t), lerp(0.32, 0.56, t)),
          { footFlat: true, footYaw: sgn * 13 }
        );
      }

      const neckPos = rig.getBoneWorldPosition('neck');
      const barY = neckPos.y - 0.014;
      const barZ = neckPos.z - 0.115;
      equip.powerRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * 0.49, barY, barZ),
          SQUAT_HAND_Q[side],
          new THREE.Vector3(sgn * 0.54, barY - 0.42, barZ - 0.16),
          {
            clavicleElevate: 6,
            clavicleProtract: -10,
            grip: 1.0,
            maxBendDeg: 108,
            maxTwistDeg: 48,
            fixedInWorld: false,
          }
        );
      }

      return { pulse: concentric };
    },
  },

  {
    id: '0652',
    displayTitle: 'Pull-Up',
    displaySubtitle: '(Overhand Grip)',
    equipmentKind: 'pullupRig',
    cycleSec: 2.9,
    camera: {
      pos: [-0.90, 1.56, -3.05],
      target: [0.0, 1.32, 0.10],
    },
    muscleOverride: {
      primaryParts: ['latissimus_dorsi', 'teres_major'],
      secondaryParts: [
        'biceps_brachii_long',
        'biceps_brachii_short',
        'brachialis',
        'trapezius_middle',
        'trapezius_lower',
        'brachioradialis',
      ],
      lowerBack: 0.0,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      // True fixed-anchor pull-up: BOTH hands stay 100% locked on the bar at (X = ±0.36, Y = 2.18, Z = +0.16)!
      const pelvisWorldY = lerp(1.09, 1.45, t);
      const pelvisZ = lerp(0.14, 0.04, t);

      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvisWorldY - rig.metrics.pelvisHeight,
          z: pelvisZ,
          pitch: lerp(-3, -10, t),
        },
        spine: { flexion: lerp(2, -7, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-5, -9, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-4, -7, t), turn: 0, tilt: 0 },
        legL: { flexion: lerp(8, 15, t), abduction: 3, externalRot: 4, kneeFlex: lerp(48, 62, t), ankleDorsi: -20 },
        legR: { flexion: lerp(8, 15, t), abduction: 3, externalRot: 4, kneeFlex: lerp(54, 68, t), ankleDorsi: -20 },
      });

      const barY = 2.18;
      const barZ = 0.16;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * 0.36, barY, barZ),
          PULLUP_HAND_Q[side],
          new THREE.Vector3(sgn * lerp(0.56, 0.62, t), lerp(1.86, 1.56, t), lerp(0.06, 0.16, t)),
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

      return { pulse: concentric };
    },
  },

  {
    id: '0032',
    displayTitle: 'Barbell Deadlift',
    displaySubtitle: '(Conventional)',
    equipmentKind: 'deadliftPlatform',
    cycleSec: 3.2,
    camera: {
      pos: [2.18, 1.26, 2.18],
      target: [0.0, 0.72, 0.0],
    },
    muscleOverride: {
      primaryParts: [
        'gluteus_maximus',
        'biceps_femoris_long',
        'semitendinosus',
        'semimembranosus',
      ],
      secondaryParts: [
        'latissimus_dorsi',
        'trapezius_upper',
        'trapezius_middle',
        'rectus_femoris',
        'vastus_lateralis',
        'brachioradialis',
      ],
      lowerBack: 0.92,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      const hipDrop = lerp(-0.01, -0.285, t);
      const hipBack = lerp(-0.02, -0.275, t);
      const hingePitch = lerp(2, 62, t);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: hingePitch },
        spine: { flexion: lerp(1, 5, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, -26, t), turn: 0, tilt: 0 },
        head: { nod: lerp(0, -14, t), turn: 0, tilt: 0 },
      });

      // Fixed foot anchors
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.145, 0.066, -0.02),
          new THREE.Vector3(sgn * 0.17, lerp(0.46, 0.48, t), lerp(0.20, 0.28, t)),
          { footFlat: true, footYaw: sgn * 8 }
        );
      }

      const gripX = 0.25;
      const shPos = rig.getBoneWorldPosition('upperarm.L');
      const thPos = rig.getBoneWorldPosition('thigh.L');
      const knPos = rig.getBoneWorldPosition('shin.L');
      const ftPos = rig.getBoneWorldPosition('foot.L');

      // Physically suspend the barbell from the lifter's straight arms (armReach = 0.515 m), clamped at floor height 0.225 m
      const approxBarY = Math.max(0.225, shPos.y - 0.575);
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
      const barY = Math.max(0.225, shPos.y - reachVert - 0.083);
      equip.powerRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, barY, barZ),
          DEADLIFT_HAND_Q[side],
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
      }

      return { pulse: concentric };
    },
  },

  {
    id: '0294',
    displayTitle: 'Dumbbell Biceps Curl',
    displaySubtitle: '(Supinated)',
    equipmentKind: 'dumbbells',
    cycleSec: 2.5,
    camera: {
      pos: [1.62, 1.32, 2.68],
      target: [0.0, 0.94, 0.04],
    },
    muscleOverride: {
      primaryParts: ['biceps_brachii_long', 'biceps_brachii_short', 'brachialis'],
      secondaryParts: ['brachioradialis', 'flexor_carpi_radialis', 'pronator_teres_humeral'],
      lowerBack: 0.0,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      // t = 0: arms extended at sides (neutral/hammer), t = 1: peak supinated biceps contraction!
      rig.applyPose({
        pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -1, t) },
        spine: { flexion: lerp(1, -2, t), lateral: 0, twist: 0 },
        neck: { nod: 2, turn: 0, tilt: 0 },
        armL: {
          flexion: lerp(2, 16, t),
          abduction: 3,
          internalRot: lerp(2, 6, t),
          elbowFlex: lerp(8, 100, t),
          pronation: lerp(72, 8, t),
          wristFlex: lerp(0, 5, t),
          grip: 1.0,
        },
        armR: {
          flexion: lerp(2, 16, t),
          abduction: 3,
          internalRot: lerp(2, 6, t),
          elbowFlex: lerp(8, 100, t),
          pronation: lerp(72, 8, t),
          wristFlex: lerp(0, 5, t),
          grip: 1.0,
        },
      });

      // Keep feet grounded cleanly
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.14, 0.066, 0.0),
          new THREE.Vector3(sgn * 0.15, 0.46, 0.35),
          { footFlat: true, footYaw: sgn * 7 }
        );
      }

      // Sync hex dumbbells along hand local X axis (thumb-to-pinky through zero-clip hollow finger wrap!)
      syncDumbbellToHand(rig, 'L', equip.dumbbells.left, new THREE.Euler(0, Math.PI / 2, 0));
      syncDumbbellToHand(rig, 'R', equip.dumbbells.right, new THREE.Euler(0, Math.PI / 2, 0));

      return { pulse: concentric };
    },
  },

  {
    id: '0334',
    displayTitle: 'Dumbbell Lateral Raise',
    displaySubtitle: '(Scapular Plane)',
    equipmentKind: 'dumbbells',
    cycleSec: 2.6,
    camera: {
      pos: [1.78, 1.38, 2.82],
      target: [0.0, 0.94, 0.0],
    },
    muscleOverride: {
      primaryParts: ['deltoid_lateral', 'deltoid_anterior'],
      secondaryParts: ['trapezius_upper', 'deltoid_posterior'],
      lowerBack: 0.0,
    },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      rig.applyPose({
        pelvis: { x: 0, y: -0.015, z: 0, pitch: 4 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
        armL: {
          flexion: lerp(3, 10, t),
          abduction: lerp(3, 66, t),
          internalRot: 0,
          elbowFlex: lerp(8, 14, t),
          pronation: lerp(85, 108, t),
          wristFlex: -2,
          clavicleElevate: lerp(0, 12, t),
          grip: 1.0,
        },
        armR: {
          flexion: lerp(3, 10, t),
          abduction: lerp(3, 66, t),
          internalRot: 0,
          elbowFlex: lerp(8, 14, t),
          pronation: lerp(85, 108, t),
          wristFlex: -2,
          clavicleElevate: lerp(0, 12, t),
          grip: 1.0,
        },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, 0.066, 0.0),
          new THREE.Vector3(sgn * 0.16, 0.46, 0.35),
          { footFlat: true, footYaw: sgn * 8 }
        );
      }

      syncDumbbellToHand(rig, 'L', equip.dumbbells.left, new THREE.Euler(0, Math.PI / 2, 0));
      syncDumbbellToHand(rig, 'R', equip.dumbbells.right, new THREE.Euler(0, Math.PI / 2, 0));

      return { pulse: concentric };
    },
  },
];
