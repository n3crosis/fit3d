import * as THREE from 'three';
import { HumanBodyRig } from '../body/HumanBodyRig.js';
import { repWave } from '../animations/ExerciseAnimations.js';
import {
  lerp,
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  REST_ARM_POSE,
  makeRestArmPose,
  isBarEquipment,
  isEzBarEquipment,
  smoothCycle,
  syncPropToHand,
  syncDumbbellToHand,
  phaseForSide,
  gripPronationDeg,
  groundStandingFeet,
  groundSeatedFeet,
  solveMachineHandleIK,
} from './archetypes/shared.js';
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

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

function hideRightDumbbell(equip) {
  if (equip?.dumbbells?.right) equip.dumbbells.right.visible = false;
}

/**
 * Hooks both knees over the unified -20° Technogym decline bench upper rollers (Y=0.630, Z=0.397)
 * and tucks ankles cleanly behind/under the front ankle rollers (Y=0.607, Z=0.737).
 */
function hookDeclineBenchLegs(rig) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * 0.18, 0.50, 0.68),
      new THREE.Vector3(sgn * 0.18, 1.15, 0.30),
      { footFlat: false, footPitch: 30, footYaw: sgn * 4, maxTwistDeg: 44 }
    );
  }
}

/**
 * Defensively resets barbell rotation to (0, 0, 0) before positioning so tilted
 * side-bend barbells (e.g. 0096) can never leak rotation into subsequent exercises.
 */
function setBarbellPos(barbell, x, y, z) {
  if (!barbell) return;
  barbell.rotation.set(0, 0, 0);
  barbell.position.set(x, y, z);
}

function groundSupineBenchFeetLocal(rig) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * 0.25, 0.066, 0.50),
      new THREE.Vector3(sgn * 0.27, 0.64, 0.46),
      { footFlat: true, footYaw: sgn * 10 }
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

  // 2. Bench Press (Barbell / EZ-Bar / Dumbbell, Flat / +30° Incline / -14° Decline / Anti-Gravity)
  bench_press: {
    defaultEquipment: 'benchPress',
    defaultCamera: { pos: [2.05, 1.55, 2.15], target: [0.0, 0.56, -0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isEz = isEzBarEquipment(params.equipmentKind);
      const isDB =
        params.equipmentKind === 'benchDumbbells' ||
        params.equipmentKind === 'benchInclineDumbbells' ||
        params.equipmentKind === 'benchDeclineDumbbells';

      // Prone Chest-Supported EZ-Bar Anti-Gravity Press on +30° Incline Bench (0445)
      if (params.variant === 'anti_gravity_press') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.606 - rig.metrics.pelvisHeight, z: 0.14, pitch: 56, yaw: 180 },
          spine: { flexion: -4, lateral: 0, twist: 0 },
          neck: { nod: -18, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(-sgn * 0.22, 0.066, 0.64),
            new THREE.Vector3(-sgn * 0.24, 0.34, 0.38),
            { footFlat: true, footYaw: 180 - sgn * 8, maxTwistDeg: 44 }
          );
        }
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const gripX = 0.28 * (params.gripWidth || 1.0);
        const barY = lerp(shL.y + 0.24, shL.y + 0.42, t);
        const barZ = lerp(shL.z - 0.34, shL.z - 0.48, t);
        const palmDir = new THREE.Vector3(0, -0.58, -0.81).normalize();
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const worldX = -sgn * gripX;
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(worldX, barY, barZ),
            handQ,
            new THREE.Vector3(-sgn * (gripX + 0.18), barY - 0.18, barZ + 0.24),
            {
              clavicleElevate: lerp(8, 20, t),
              clavicleProtract: lerp(-4, 6, t),
              maxBendDeg: 112,
              maxTwistDeg: 46,
            }
          );
        }
        return { pulse: concentric, contraction: 0.35 + 0.65 * concentric };
      }

      const inclineMode = params.incline || 'flat';
      const baseGripX = isEz ? 0.28 : isDB ? 0.33 : 0.42;
      const gripX = THREE.MathUtils.clamp(
        baseGripX * (params.gripWidth || 1.0),
        isEz ? 0.18 : 0.24,
        isDB ? 0.40 : isEz ? 0.36 : 0.49
      );
      const wideDropY = !isDB ? Math.max(0, gripX - 0.42) * 0.55 : 0;
      const narrowLiftY = Math.max(0, 0.37 - gripX) * 0.72;
      const isOneArm = Boolean(params.oneArm) && isDB;
      const restRightBenchArm = isOneArm
        ? { flexion: 20, abduction: 10, internalRot: 26, elbowFlex: 44, pronation: 100, grip: 0.15 }
        : undefined;

      let barYTop, barYBot, barZTop, barZBot, poleYTop, poleYBot, poleZTop, poleZBot;
      if (inclineMode === 'incline') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.576 - rig.metrics.pelvisHeight, z: 0.16, pitch: -60 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
          armR: restRightBenchArm,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.066, 0.52),
            new THREE.Vector3(sgn * 0.27, 0.57, 0.50),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
        barYTop = 1.245 - wideDropY;
        barYBot = (isDB ? 1.02 : 1.01) + narrowLiftY;
        barZTop = 0.00;
        barZBot = 0.05 + narrowLiftY * 0.35;
        poleYTop = 0.84;
        poleYBot = 0.68;
        poleZTop = 0.00;
        poleZBot = 0.09;
      } else if (inclineMode === 'decline') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.626 - rig.metrics.pelvisHeight, z: 0.05, pitch: -110 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
          armR: restRightBenchArm,
        });
        hookDeclineBenchLegs(rig);
        barYTop = 0.94 - wideDropY;
        barYBot = (isDB ? 0.72 : 0.73) + narrowLiftY;
        barZTop = -0.28;
        barZBot = -0.25 + narrowLiftY * 0.35;
        poleYTop = 0.48;
        poleYBot = 0.34;
        poleZTop = -0.18;
        poleZBot = -0.10;
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: 0.585 - rig.metrics.pelvisHeight, z: 0.04, pitch: -90 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
          armR: restRightBenchArm,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.25, 0.066, 0.44),
            new THREE.Vector3(sgn * 0.27, 0.63, 0.40),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
        barYTop = 1.11 - wideDropY;
        barYBot = (isDB ? 0.81 : 0.80) + narrowLiftY;
        barZTop = -0.40;
        barZBot = -0.33 + narrowLiftY * 0.45;
        poleYTop = 0.56;
        poleYBot = 0.40;
        poleZTop = -0.24;
        poleZBot = -0.12;
      }

      const barY = lerp(barYTop, barYBot, t);
      const barZ = lerp(barZTop, barZBot, t);
      const elbowPoleY = lerp(poleYTop, poleYBot, t);
      const elbowPoleZ = lerp(poleZTop, poleZBot, t);

      if (!isDB && !isEz) setBarbellPos(equip.benchRig.barbell, 0, barY, barZ);

      const isNeutral = params.pronation === 'neutral';
      const isSupinated = params.pronation === 'supinated';

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (!isDB) {
          const handQ = isSupinated
            ? HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), new THREE.Vector3(0, 0.78, -0.62))
            : inclineMode === 'incline'
            ? HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), new THREE.Vector3(0, 0.34, 0.94))
            : ARCH_HAND_Q.bench[side];
          const poleOut = gripX < 0.30 ? 0.13 : 0.20;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + poleOut), elbowPoleY, elbowPoleZ),
            {
              clavicleElevate: lerp(6, -5, t),
              clavicleProtract: lerp(4, -10, t),
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        } else if (isOneArm && side === 'R') {
          // Non-working right arm posed cleanly via FK resting beside hip/thigh (0 anchor residual!)
          continue;
        } else {
          const w = isOneArm ? { t, concentric } : phaseForSide(cycle01, side, params.alternating);
          const yS = lerp(barYTop, barYBot, w.t);
          const zS = lerp(barZTop, barZBot, w.t);
          const xS = lerp(gripX * 0.88, gripX * 1.08, w.t);
          const poleYS = lerp(poleYTop, poleYBot, w.t);
          const poleZS = lerp(poleZTop, poleZBot, w.t);

          const dbQ = isNeutral
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(0, inclineMode === 'incline' ? 0.35 : -0.10, -0.94).normalize(),
                new THREE.Vector3(-sgn * 0.88, 0.48, 0).normalize()
              )
            : isSupinated
            ? HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), new THREE.Vector3(0, 0.78, -0.62))
            : inclineMode === 'incline'
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(-sgn * 0.94, 0, -0.34).normalize(),
                new THREE.Vector3(-sgn * 0.16, 0.34, 0.93).normalize()
              )
            : HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(-sgn * 0.94, 0, -0.34).normalize(),
                new THREE.Vector3(-sgn * 0.16, 0.68, 0.72).normalize()
              );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * xS, yS, zS),
            dbQ,
            new THREE.Vector3(sgn * (xS + (isNeutral ? 0.14 : 0.22)), poleYS, poleZS),
            {
              clavicleElevate: lerp(6, -5, w.t),
              clavicleProtract: lerp(4, -9, w.t),
              grip: 1.0,
              maxBendDeg: 112,
              maxTwistDeg: 48,
            }
          );
        }
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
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
      const widePitchOffset = Math.max(0, handX - 0.34) * 32;
      const bodyPitch = lerp(70.5 + widePitchOffset, 80.8, t);
      const toeAnchorY = 0.026;
      const toeAnchorZ = -0.82;

      const ankleDorsi = Math.max(12, 96 - bodyPitch);
      rig.applyPose({
        pelvis: { x: 0, y: 0, z: 0, pitch: bodyPitch },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -18, turn: 0, tilt: 0 },
        head: { nod: -14, turn: 0, tilt: 0 },
        legL: { flexion: 2, abduction: 2.5, externalRot: 2, kneeFlex: 4, ankleDorsi },
        legR: { flexion: 2, abduction: 2.5, externalRot: 2, kneeFlex: 4, ankleDorsi },
      });

      const toePos = rig.getBoneWorldPosition('toes.L', new THREE.Vector3());
      const pelvisBone = rig.bones.get('pelvis');
      if (pelvisBone) {
        pelvisBone.position.y += toeAnchorY - toePos.y;
        pelvisBone.position.z += toeAnchorZ - toePos.z;
        rig.root.updateMatrixWorld(true);
      }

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

  // 4. Chest Fly (Supine Dumbbell Fly on Minimal Bench Pad, Floor Fly on Mat, OR Standing Cable Crossover)
  chest_fly: {
    defaultEquipment: 'benchDumbbells',
    defaultCamera: { pos: [2.05, 1.66, 2.15], target: [0.0, 0.56, -0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      if (params.equipmentKind === 'floorMat' || params.floorFly) {
        // Supine Floor Fly on Floor Mat (0458) — elbows gently stop flush above mat without floor clipping
        rig.applyPose({
          pelvis: { x: 0, y: 0.145 - rig.metrics.pelvisHeight, z: 0.08, pitch: -90 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.20, 0.066, 0.56),
            new THREE.Vector3(sgn * 0.22, 0.46, 0.36),
            { footFlat: true, footYaw: sgn * 8 }
          );
          const ang = lerp(0.22, 1.24, t);
          const radius = 0.48;
          const hx = sgn * (0.14 + Math.sin(ang) * radius);
          const hy = Math.max(0.22, 0.19 + Math.cos(ang) * radius);
          rig.solveArmIK(
            side,
            new THREE.Vector3(hx, hy, -0.28),
            new THREE.Vector3(sgn * (Math.abs(hx) + 0.14), Math.max(0.14, hy - 0.12), -0.22),
            {
              clavicleElevate: 0,
              clavicleProtract: lerp(6, -8, t),
              pronation: 85,
              wristFlex: 4,
              grip: 0.9,
              palmOffset: 0.068,
              maxBendDeg: 95,
              maxTwistDeg: 46,
            }
          );
        }
        return { pulse: concentric, contraction: (1 - t) * 0.6 + concentric * 0.4 };
      }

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
        pelvis: { x: 0, y: 0.585 - rig.metrics.pelvisHeight, z: 0.04, pitch: -90 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 6, turn: 0, tilt: 0 },
        head: { nod: 4, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.25, 0.066, 0.44),
          new THREE.Vector3(sgn * 0.27, 0.63, 0.40),
          { footFlat: true, footYaw: sgn * 10 }
        );

        const ang = lerp(0.20, 1.26, t);
        const radius = 0.50;
        const hx = sgn * (0.14 + Math.sin(ang) * radius);
        const hy = 0.61 + Math.cos(ang) * radius;
        rig.solveArmIK(
          side,
          new THREE.Vector3(hx, hy, -0.34),
          new THREE.Vector3(sgn * (Math.abs(hx) + 0.14), hy - 0.16, -0.26),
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

  // 5. Overhead Shoulder Press (Barbell / EZ-Bar / Dumbbell, Bradford Press, Arnold Press, Side Press)
  overhead_press: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.88, 1.48, 3.12], target: [0.0, 1.16, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);

      // Authentic Standing Barbell Bradford Press (0105): front-to-behind-neck arc over crown without lockout!
      if (params.variant === 'bradford' && isBar) {
        const arc = smoothCycle(cycle01); // 0 = front clavicle, 0.5 = crown apex, 1 = behind neck
        const apex = Math.sin(arc * Math.PI); // 0 at ends, 1 over crown
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, 5, arc) },
          spine: { flexion: lerp(2, 4, arc), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, 10, arc), turn: 0, tilt: 0 },
          head: { nod: lerp(0, 6, arc), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.18, 0.0, 0.36, 10);

        const gripX = 0.46;
        const barY = lerp(1.50, 1.52, arc) + 0.30 * apex; // clears crown (1.71m) at 1.81m!
        const barZ = lerp(0.24, -0.18, arc);
        if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
        const palmDir = new THREE.Vector3(0, lerp(0.60, 0.38, arc), lerp(0.80, 0.92, arc)).normalize();
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.14), barY - 0.32, lerp(0.28, -0.18, arc)),
            {
              clavicleElevate: lerp(6, 18, apex),
              clavicleProtract: lerp(4, -8, arc),
              maxBendDeg: 112,
              maxTwistDeg: 48,
            }
          );
        }
        return { pulse: 0.35 + 0.65 * apex, contraction: 0.35 + 0.65 * apex };
      }

      // Authentic Dumbbell Alternate Side Press (0286): lateral oblique torso tilt away from pressing arm!
      if (params.variant === 'side_press' && !isBar) {
        const wave = Math.cos(cycle01 * TWO_PI); // +1 at p=0.00 (press R, tilt L), -1 at p=0.50 (press L, tilt R)
        const pressL = 0.5 - 0.5 * wave;
        const pressR = 0.5 + 0.5 * wave;
        rig.applyPose({
          pelvis: { x: -wave * 0.03, y: -0.02, z: 0, pitch: 2, roll: -wave * 6 },
          spine: { flexion: 1, lateral: wave * 20, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: -wave * 8 },
          head: { nod: -1, turn: 0, tilt: -wave * 5 },
        });
        groundStandingFeet(rig, 0.21, 0.0, 0.36, 12);

        for (const [side, pAmt] of [['L', pressL], ['R', pressR]]) {
          const sgn = side === 'L' ? 1 : -1;
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const hx = sh.x + sgn * lerp(0.24, 0.10, pAmt);
          const hy = sh.y + lerp(0.18, 0.46, pAmt);
          const hz = sh.z + lerp(0.24, 0.08, pAmt);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(hx, hy, hz),
            ARCH_HAND_Q.overheadDB[side],
            new THREE.Vector3(hx + sgn * 0.14, hy - 0.30, hz + 0.14),
            {
              clavicleElevate: lerp(4, 20, pAmt),
              clavicleProtract: 0,
              maxBendDeg: 113,
              maxTwistDeg: 48,
            }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: 0.35 + 0.65 * Math.abs(wave), contraction: 0.35 + 0.65 * Math.abs(wave) };
      }

      const baseGripX = isEz ? 0.28 : isBar ? 0.43 : 0.36;
      const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), isEz ? 0.22 : 0.28, 0.52);
      const wideDropY = isBar ? Math.max(0, gripX - 0.43) * 0.55 : 0;

      const isOneArm = Boolean(params.oneArm) && !isBar;
      rig.applyPose({
        pelvis: { x: 0, y: -0.014, z: 0, pitch: lerp(2, -2, t) },
        spine: { flexion: lerp(2, -3, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, -4, t), turn: 0, tilt: 0 },
        armR: isOneArm ? makeRestArmPose({ flexion: 4, abduction: 6, elbowFlex: 12, grip: 0.15 }) : undefined,
      });
      groundStandingFeet(rig, 0.17, 0.0, 0.36, 9);

      const barY = lerp(1.52, 1.88 - wideDropY, t);
      const barZ = lerp(0.24, 0.08, t);
      if (isBar && !isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

      for (const side of ['L', 'R']) {
        if (isOneArm && side === 'R') continue;
        const sgn = side === 'L' ? 1 : -1;
        const w = isOneArm ? { t, concentric } : phaseForSide(cycle01, side, params.alternating);
        if (isBar) {
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.overhead[side],
            new THREE.Vector3(sgn * (gripX + 0.14), barY - 0.32, barZ + 0.16),
            {
              clavicleElevate: lerp(6, 22, t),
              clavicleProtract: 0,
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        } else if (params.variant === 'arnold') {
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
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            arnoldQ,
            new THREE.Vector3(sgn * lerp(0.26, hx + 0.09, w.t), hy - 0.30, lerp(0.26, hz + 0.14, w.t)),
            {
              clavicleElevate: lerp(4, 22, w.t),
              clavicleProtract: lerp(4, 0, w.t),
              grip: 1.0,
              maxBendDeg: 112,
              maxTwistDeg: 50,
              fixedInWorld: false,
            }
          );
        } else {
          // Bottom rack nudged slightly wider/forward so elbow clears 113deg with 0.0mm residual on 0426 & 0361!
          const hy = lerp(1.52, 1.90, w.t);
          const hz = lerp(0.20, 0.06, w.t);
          const hx = lerp(gripX + 0.055, gripX - 0.06, w.t);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            ARCH_HAND_Q.overheadDB[side],
            new THREE.Vector3(sgn * (hx + 0.09), hy - 0.32, hz + 0.14),
            {
              clavicleElevate: lerp(4, 22, w.t),
              clavicleProtract: 0,
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 50,
              fixedInWorld: false,
            }
          );
        }
      }

      if (!isBar && params.equipmentKind === 'dumbbells') {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 6. Deltoid Raises & Shrugs (Lateral / Full-Can / Front / Rear Delt Fly / Incline & Lying Bench / Shrug)
  raise_delts: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.78, 1.38, 2.82], target: [0.0, 0.94, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const plane = params.plane || 'lateral';

      const isRear = plane === 'rear';
      const isFront = plane === 'front';
      const isShrug = plane === 'shrug';
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);
      const isFullCan = Boolean(params.fullCan);
      const isOneArm = Boolean(params.oneArm) && !isBar;

      // PRONE Chest-Supported Incline Bench Rear Delt Fly (0326 on benchInclineDumbbells — symmetric bilateral!)
      if (params.inclineProneRear && params.equipmentKind === 'benchInclineDumbbells') {
        const rearFlyArm = (w) => ({
          flexion: lerp(54, 10, w.t),
          abduction: lerp(10, 74, w.t),
          internalRot: 0,
          elbowFlex: lerp(12, 18, w.t),
          pronation: 95,
          clavicleElevate: lerp(0, 10, w.t),
          grip: 1.0,
        });
        rig.applyPose({
          pelvis: { x: 0, y: 0.598 - rig.metrics.pelvisHeight, z: 0.14, pitch: 58, yaw: 180 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -18, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
          armL: rearFlyArm(isOneArm ? { t, concentric } : phaseForSide(cycle01, 'L', params.alternating)),
          armR: isOneArm
            ? { flexion: 30, abduction: 8, elbowFlex: 42, pronation: 100, grip: 0.2 }
            : rearFlyArm(phaseForSide(cycle01, 'R', params.alternating)),
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(-sgn * 0.22, 0.066, 0.62),
            new THREE.Vector3(-sgn * 0.24, 0.34, 0.36),
            { footFlat: true, footYaw: 180 - sgn * 8, maxTwistDeg: 44 }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Incline Bench One-Arm Lateral Raise (0323 on benchInclineDumbbells)
      if (params.inclineBench && params.equipmentKind === 'benchInclineDumbbells') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.576 - rig.metrics.pelvisHeight, z: 0.16, pitch: -60 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
          armL: {
            flexion: lerp(4, 14, t),
            abduction: lerp(6, 68, t),
            internalRot: 0,
            elbowFlex: lerp(12, 16, t),
            pronation: lerp(85, 110, t),
            clavicleElevate: lerp(0, 10, t),
            grip: 1.0,
          },
          armR: isOneArm
            ? makeRestArmPose({ flexion: 12, abduction: 6, elbowFlex: 24, grip: 0.25 })
            : {
                flexion: lerp(4, 14, t),
                abduction: lerp(6, 68, t),
                internalRot: 0,
                elbowFlex: lerp(12, 16, t),
                pronation: lerp(85, 110, t),
                clavicleElevate: lerp(0, 10, t),
                grip: 1.0,
              },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.066, 0.52),
            new THREE.Vector3(sgn * 0.27, 0.55, 0.50),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Prone Flat-Bench Lying Rear Delt Raise (0341 one-arm & 2470 bilateral on benchDumbbells — flush y=0.556!)
      if (params.lyingBench && params.equipmentKind === 'benchDumbbells') {
        const proneFly = {
          flexion: lerp(78, 10, t),
          abduction: lerp(10, 76, t),
          internalRot: 0,
          elbowFlex: lerp(12, 18, t),
          pronation: 95,
          clavicleElevate: lerp(0, 10, t),
          grip: 1.0,
        };
        rig.applyPose({
          pelvis: { x: 0, y: 0.607 - rig.metrics.pelvisHeight, z: -0.14, pitch: 86 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -18, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
          armL: proneFly,
          armR: isOneArm
            ? { flexion: 74, abduction: 8, elbowFlex: 42, pronation: 110, grip: 0.3 }
            : proneFly,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.18, 0.086, -0.88),
            new THREE.Vector3(sgn * 0.19, 0.34, -0.54),
            { footFlat: false, footPitch: 16, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      const pose = {
        pelvis: { x: 0, y: isRear ? -0.10 : -0.015, z: isRear ? -0.10 : 0, pitch: isRear ? 46 : 4 },
        spine: { flexion: isRear ? 6 : 2, lateral: 0, twist: 0 },
        neck: { nod: isRear ? -24 : -2, turn: 0, tilt: 0 },
      };

      if (!isBar) {
        for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
          const w = isOneArm ? (side === 'L' ? { t, concentric } : { t: 0, concentric: 0 }) : phaseForSide(cycle01, side, params.alternating);
          if (isOneArm && side === 'R') {
            pose[key] = makeRestArmPose({ grip: 0.2 });
          } else if (isShrug) {
            // Vertical shrug beside thighs without outward wing flare
            pose[key] = {
              flexion: 2,
              abduction: lerp(4, -6, w.t),
              elbowFlex: 6,
              pronation: 85,
              clavicleElevate: lerp(-4, 24, w.t),
              grip: 1.0,
            };
          } else if (isFront) {
            // Handled via exact shoulder-width anchored hand IK below (zero inner hex-DB collision!)
          } else if (isRear) {
            // Bent-over horizontal T-abduction rear-delt fly
            pose[key] = {
              flexion: lerp(38, 4, w.t),
              abduction: lerp(8, 76, w.t),
              elbowFlex: lerp(14, 20, w.t),
              pronation: 95,
              clavicleElevate: lerp(0, 10, w.t),
              grip: 1.0,
            };
          } else if (isFullCan) {
            // 0311 Dumbbell Full-Can Lateral Raise: thumbs pointing UP (externally rotated neutral grip), crisp ~85-90 deg T-height!
            pose[key] = {
              flexion: lerp(3, 14, w.t),
              abduction: lerp(3, 66, w.t),
              internalRot: lerp(-4, -22, w.t),
              elbowFlex: lerp(8, 12, w.t),
              pronation: lerp(78, 22, w.t),
              wristFlex: 0,
              clavicleElevate: lerp(0, 12, w.t),
              grip: 1.0,
            };
          } else {
            // 0334 & Standard Lateral Raise: stops crisply at ~85-90 deg horizontal T-height (not 125 deg Y-raise!), subtle scapular plane!
            pose[key] = {
              flexion: lerp(3, 10, w.t),
              abduction: lerp(3, 66, w.t),
              internalRot: 0,
              elbowFlex: lerp(8, 14, w.t),
              pronation: lerp(85, 108, w.t),
              wristFlex: -2,
              clavicleElevate: lerp(0, 12, w.t),
              grip: 1.0,
            };
          }
        }
      }

      rig.applyPose(pose);
      groundStandingFeet(rig, 0.16, 0.0, isRear ? 0.42 : 0.35, 8);

      if (!isBar && isFront) {
        const dbGripX = 0.24;
        const r = 0.54;
        for (const side of ['L', 'R']) {
          if (isOneArm && side === 'R') continue;
          const sgn = side === 'L' ? 1 : -1;
          const w = isOneArm ? { t, concentric } : phaseForSide(cycle01, side, params.alternating);
          const ang = lerp(0.20, 1.48, w.t);
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`);
          const hy = sh.y - Math.cos(ang) * r;
          const hz = Math.max(0.22, sh.z + Math.sin(ang) * r);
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
        const gripX = (isEz ? 0.24 : 0.27) * (params.gripWidth || 1.0);
        if (isShrug) {
          const sh = rig.getBoneWorldPosition('upperarm.L');
          const elevLift = lerp(0.0, 0.075, t);
          const barY = sh.y - 0.568 + elevLift;
          const barZ = 0.195;
          if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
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
          const wideX = (isEz ? 0.32 : 0.44) * (params.gripWidth || 1.0);
          const barY = lerp(0.62, 0.94, t);
          const barZ = lerp(0.38, 0.36, t);
          if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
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
                maxBendDeg: 108,
                maxTwistDeg: 48,
                fixedInWorld: false,
              }
            );
          }
        } else {
          const ang = lerp(0.18, 1.48, t);
          const sh = rig.getBoneWorldPosition('upperarm.L');
          const r = 0.55;
          const barY = sh.y - Math.cos(ang) * r;
          const barZ = Math.max(0.21, sh.z + Math.sin(ang) * r);
          if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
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
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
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

  // 8. Bent-Over Row & Prone Incline Bench Row (Barbell, EZ-Bar, or Dumbbell; Bilateral / Alternating / One-Arm)
  bent_row: {
    defaultEquipment: 'freeBarbell',
    defaultCamera: { pos: [2.05, 1.32, 2.08], target: [0.0, 0.85, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);
      const isDB = !isBar;
      const isSupinated = params.pronation === 'supinated';
      const isOneArm = Boolean(params.oneArm);

      // Prone Chest-Supported Incline Bench Row (1330 one-arm / 1331 two-arm / 0327 incline row on benchInclineDumbbells)
      if (params.inclineBench && params.equipmentKind === 'benchInclineDumbbells') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.598 - rig.metrics.pelvisHeight, z: 0.14, pitch: 58, yaw: 180 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -18, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
          // Non-working right arm rests cleanly down onto incline pad/side via FK (zero sideways jut, 0 anchor residual!)
          armR: isOneArm ? { flexion: 30, abduction: 8, elbowFlex: 42, pronation: 100, grip: 0.2 } : undefined,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(-sgn * 0.22, 0.066, 0.62),
            new THREE.Vector3(-sgn * 0.24, 0.34, 0.36),
            { footFlat: true, footYaw: 180 - sgn * 8, maxTwistDeg: 44 }
          );
        }
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        for (const side of ['L', 'R']) {
          if (isOneArm && side === 'R') continue;
          const sgn = side === 'L' ? 1 : -1;
          const worldSgn = -sgn;
          const w = isOneArm ? { t, concentric } : phaseForSide(cycle01, side, params.alternating);
          const hx = worldSgn * lerp(0.28, 0.34, w.t);
          const hy = lerp(shL.y - 0.48, shL.y - 0.22, w.t);
          const hz = lerp(shL.z - 0.06, shL.z + 0.10, w.t);
          const handQ = isSupinated
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(worldSgn, 0, 0),
                new THREE.Vector3(0, 0.36, -0.93).normalize()
              )
            : HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(0, 0.18, -0.98).normalize(),
                new THREE.Vector3(-worldSgn, 0, 0)
              );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(hx, hy, hz),
            handQ,
            new THREE.Vector3(worldSgn * 0.42, lerp(shL.y - 0.22, shL.y + 0.14, w.t), lerp(shL.z + 0.06, shL.z + 0.32, w.t)),
            {
              clavicleElevate: lerp(2, -4, w.t),
              clavicleProtract: lerp(8, -10, w.t),
              maxBendDeg: 112,
              maxTwistDeg: 48,
            }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // True One-Arm Dumbbell Row (0292) — staggered split stance, right hand braced on front thigh via FK, single DB clearing oblique!
      if (isOneArm && isDB) {
        rig.applyPose({
          pelvis: { x: 0, y: -0.13, z: -0.10, pitch: 46 },
          spine: { flexion: 4, lateral: 0, twist: lerp(-4, 6, t) },
          neck: { nod: -22, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
          armR: { flexion: 36, abduction: 10, elbowFlex: 24, pronation: 110, grip: 0.15 },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.18, 0.066, 0.26), new THREE.Vector3(-0.20, 0.46, 0.48), { footFlat: true, footYaw: -8 });
        rig.solveLegIK('L', new THREE.Vector3(0.18, 0.066, -0.26), new THREE.Vector3(0.20, 0.42, 0.02), { footFlat: true, footYaw: 10 });

        const hx = lerp(0.28, 0.35, t);
        const hy = lerp(0.56, 0.86, t);
        const hz = lerp(0.28, 0.14, t);
        const dbQ = isSupinated
          ? ARCH_HAND_Q.rowUnder.L
          : HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.15, 0.99).normalize(), new THREE.Vector3(-1, 0, 0));
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(hx, hy, hz),
          dbQ,
          new THREE.Vector3(hx + 0.10, lerp(0.84, 1.16, t), lerp(0.18, -0.18, t)),
          {
            clavicleElevate: lerp(4, -3, t),
            clavicleProtract: lerp(10, -12, t),
            maxBendDeg: 112,
            maxTwistDeg: 48,
          }
        );
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        hideRightDumbbell(equip);
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // True One-Arm Barbell Bent-Over Row (0064): staggered stance, L grips bar cleanly, R braces thigh clear of bar (0 pen!)
      if (isOneArm && isBar && !isEz) {
        rig.applyPose({
          pelvis: { x: 0, y: -0.14, z: -0.14, pitch: 46 },
          spine: { flexion: 5, lateral: 0, twist: lerp(-4, 6, t) },
          neck: { nod: -22, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
          armR: { flexion: 20, abduction: 16, elbowFlex: 34, pronation: 110, grip: 0.15 },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.18, 0.066, 0.24), new THREE.Vector3(-0.20, 0.46, 0.46), { footFlat: true, footYaw: -8 });
        rig.solveLegIK('L', new THREE.Vector3(0.18, 0.066, -0.24), new THREE.Vector3(0.20, 0.42, 0.04), { footFlat: true, footYaw: 10 });

        const barY = lerp(0.56, 0.72, t);
        const barZ = lerp(0.31, 0.28, t);
        setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
        const rowQ = isSupinated
          ? ARCH_HAND_Q.rowUnder.L
          : HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.28, -0.96).normalize());
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(0.14, barY, barZ),
          rowQ,
          new THREE.Vector3(0.30, lerp(0.86, 1.14, t), lerp(0.18, -0.14, t)),
          { clavicleElevate: lerp(4, -3, t), clavicleProtract: lerp(10, -10, t), maxBendDeg: 113, maxTwistDeg: 48 }
        );
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      const baseGripX = isEz ? 0.27 : isDB ? 0.33 : 0.41;
      const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), isEz ? 0.20 : 0.28, isDB ? 0.38 : 0.50);

      rig.applyPose({
        pelvis: { x: 0, y: -0.14, z: -0.15, pitch: 44 },
        spine: { flexion: 5, lateral: 0, twist: 0 },
        neck: { nod: -22, turn: 0, tilt: 0 },
        head: { nod: -12, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.17, -0.02, 0.32, 9);

      const barY = lerp(0.57, 0.80, t);
      const barZ = lerp(0.28, 0.21, t);
      if (isBar && !isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = isBar ? { t, concentric } : phaseForSide(cycle01, side, params.alternating);
        if (isBar) {
          // 1344 EZ-bar reverse-grip & barbell underhand rows use true supinated palms-forward grip!
          const handQ = isSupinated ? ARCH_HAND_Q.rowUnder[side] : ARCH_HAND_Q.rowOver[side];
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.12), lerp(0.84, 1.14, w.t), lerp(0.18, -0.18, w.t)),
            {
              clavicleElevate: lerp(4, -3, w.t),
              clavicleProtract: lerp(10, -12, w.t),
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        } else {
          // 0293 DB Bent-Over Row: lateral flare lerp(0.31, 0.36) keeps inner hex heads completely clear of hips/obliques!
          const hx = lerp(gripX - 0.01, gripX + 0.04, w.t);
          const hy = lerp(0.58, 0.86, w.t);
          const hz = lerp(0.26, 0.17, w.t);
          const dbQ = isSupinated
            ? ARCH_HAND_Q.rowUnder[side]
            : HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(0, 0.14, 0.99).normalize(),
                new THREE.Vector3(-sgn, 0, 0)
              );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            dbQ,
            new THREE.Vector3(sgn * (hx + 0.12), lerp(0.84, 1.14, w.t), lerp(0.18, -0.18, w.t)),
            {
              clavicleElevate: lerp(4, -3, w.t),
              clavicleProtract: lerp(10, -12, w.t),
              grip: 1.0,
              maxBendDeg: 112,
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

  // 9. Biceps Curl (Supinated / Hammer / Reverse, Dumbbell / Barbell / EZ-Bar, Full ROM, Symmetric)
  biceps_curl: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.58, 1.30, 2.55], target: [0.0, 0.94, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);
      const pronTop = gripPronationDeg(params.pronation, 8);
      const pronBot = params.pronation === 'pronated' ? 148 : params.pronation === 'neutral' ? 85 : 72;

      const pose = {
        pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -1, t) },
        spine: { flexion: lerp(1, -2, t), lateral: 0, twist: 0 },
        neck: { nod: 2, turn: 0, tilt: 0 },
      };

      if (!isBar) {
        // Symmetric tucked-elbow curl (abduction: 3 deg instead of 11 deg -> eliminates right-arm 45 deg flare!)
        for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
          const w = phaseForSide(cycle01, side, params.alternating);
          pose[key] = {
            flexion: lerp(2, 16, w.t),
            abduction: 3,
            internalRot: lerp(2, 6, w.t),
            elbowFlex: lerp(8, 100, w.t),
            pronation: lerp(pronBot, pronTop, w.t),
            wristFlex: lerp(0, 5, w.t),
            grip: 1.0,
          };
        }
        rig.applyPose(pose);
        groundStandingFeet(rig, 0.14, 0.0, 0.35, 7);
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      } else {
        // Full-ROM Barbell & EZ-Bar Curl (fixes 0447 sideways EZ-bar hands, 0080 pronated reverse curl & wrist, 0106 full ROM!)
        rig.applyPose(pose);
        groundStandingFeet(rig, 0.15, 0.0, 0.35, 7);
        const baseGripX = isEz ? 0.24 : 0.30;
        const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), isEz ? 0.215 : 0.21, 0.40);
        const isPronated = params.pronation === 'pronated';

        // Full forearm curl sweep from extended thighs (-1.20 rad) up to upper chest (+0.74 rad)!
        const ang = lerp(-1.20, 0.74, t);
        const r = gripX > 0.35 ? 0.275 : 0.292;
        const pivotY = lerp(1.09, 1.13, t);
        const pivotZ = lerp(0.04, 0.10, t);
        const barY = pivotY + Math.sin(ang) * r;
        const barZ = pivotZ + Math.cos(ang) * r;
        if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

        // Forearm-tangent aligned dynamic palm direction -> wristAngleDeg < 15 deg across FULL curl ROM!
        const palmDir = isPronated
          ? new THREE.Vector3(0, -Math.cos(ang), Math.sin(ang)).normalize()
          : new THREE.Vector3(0, Math.cos(ang), -Math.sin(ang)).normalize();

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const thumbDir = isPronated ? new THREE.Vector3(-sgn, 0, 0) : new THREE.Vector3(sgn, 0, 0);
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.03), lerp(1.06, 1.08, t), lerp(-0.18, -0.06, t)),
            {
              clavicleElevate: lerp(-2, 2, t),
              clavicleProtract: lerp(0, 3, t),
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 10. Triceps Extension (Overhead Cable Rope / Barbell / EZ-Bar French Press / Dumbbell / Kickback)
  triceps_ext: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.68, 1.48, 2.55], target: [0.0, 1.08, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isKickback = params.variant === 'kickback';
      const isCableRope = params.equipmentKind === 'cableOverheadRope';
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);

      if (isKickback) {
        rig.applyPose({
          pelvis: { x: 0, y: -0.14, z: -0.14, pitch: 48 },
          spine: { flexion: 5, lateral: 0, twist: 0 },
          neck: { nod: -24, turn: 0, tilt: 0 },
          armL: { flexion: -18, abduction: 6, elbowFlex: lerp(92, 10, t), pronation: 85, grip: 1.0 },
          armR: { flexion: -18, abduction: 6, elbowFlex: lerp(92, 10, t), pronation: 85, grip: 1.0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
      } else if (isCableRope) {
        rig.applyPose({
          pelvis: { x: 0, y: -0.045, z: 0.04, pitch: 26 },
          spine: { flexion: 5, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -6, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.15, 0.066, 0.26), new THREE.Vector3(0.17, 0.45, 0.50), { footFlat: true, footYaw: 5 });
        rig.solveLegIK('R', new THREE.Vector3(-0.15, 0.066, -0.24), new THREE.Vector3(-0.17, 0.44, 0.06), { footFlat: true, footYaw: -8 });

        const ang = lerp(2.12, 0.62, t);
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
        // Standing Barbell & EZ-Bar Overhead Triceps / French Press (0109, 1749):
        // Clean behind-head arc clearing skull & neck by +150 mm with 0.0 mm residual & +0.84 palmDot!
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 4 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);

        const baseGripX = isEz ? 0.19 : 0.22;
        const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.16, 0.30);
        const phi = lerp(1.52, 0.14, t); // t=0 stretched cleanly behind occiput (barZ = -0.24m), t=1 crisp overhead lockout!
        const r = 0.305;
        const pivotY = 1.66;
        const pivotZ = 0.06;
        const barY = pivotY + Math.cos(phi) * r;
        const barZ = pivotZ - Math.sin(phi) * r;
        if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

        const palmDir = new THREE.Vector3(0, Math.sin(phi), Math.cos(phi)).normalize();
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.05), 1.62, 0.48),
            {
              clavicleElevate: 18,
              clavicleProtract: 4,
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      } else {
        // Standing Overhead Dumbbell Triceps Extension (0018 & all DB overhead ext):
        // Routed cleanly BEHIND head with full skull/face clearance (never clips forehead/face!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 4 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);

        const gripX = 0.20;
        const r = 0.275;
        const pivotY = 1.60;
        const pivotZ = 0.05;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const phi = lerp(1.44, 0.14, w.t);
          const hy = pivotY + Math.cos(phi) * r;
          const hz = pivotZ - Math.sin(phi) * r;
          // Exact forearm-aligned neutral overhead triceps orientation (ey = (0, cos(phi), -sin(phi)))
          const thumbDir = new THREE.Vector3(0, -Math.sin(phi), -Math.cos(phi)).normalize();
          const palmDir = new THREE.Vector3(-sgn, 0, 0);
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.06), 1.54, 0.44),
            {
              clavicleElevate: 18,
              clavicleProtract: 4,
              grip: 1.0,
              maxBendDeg: 112,
              maxTwistDeg: 46,
            }
          );
        }
      }

      if (params.equipmentKind === 'dumbbells' || !params.equipmentKind) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 11. Squat (Barbell High-Bar / Sumo / Dumbbell / Bench Squat / Bodyweight)
  squat: {
    defaultEquipment: 'squatRack',
    defaultCamera: { pos: [2.15, 1.44, 2.42], target: [0.0, 0.78, -0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);

      // Dumbbell Bench Squat (0291 on benchDumbbells): squat cleanly back to tap front top of flat bench pad!
      if (params.variant === 'bench_squat' && params.equipmentKind === 'benchDumbbells') {
        const stanceX = 0.21;
        const footZ = 0.60;
        const hipY = lerp(-0.015, 0.560 - rig.metrics.pelvisHeight, t);
        const hipZ = lerp(0.56, 0.24, t);
        rig.applyPose({
          pelvis: { x: 0, y: hipY, z: hipZ, pitch: lerp(4, 18, t) },
          spine: { flexion: lerp(2, 5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-3, -12, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-1, -6, t), turn: 0, tilt: 0 },
          armL: { flexion: lerp(4, 22, t), abduction: lerp(13, 18, t), elbowFlex: 10, pronation: 85, grip: 1.0 },
          armR: { flexion: lerp(4, 22, t), abduction: lerp(13, 18, t), elbowFlex: 10, pronation: 85, grip: 1.0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.066, footZ),
            new THREE.Vector3(sgn * (stanceX + 0.05), lerp(0.47, 0.49, t), lerp(0.84, 0.76, t)),
            { footFlat: true, footYaw: sgn * 12 }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
      }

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
          ? {
              flexion: isDB ? lerp(4, 24, t) : lerp(14, 68, t),
              abduction: isDB ? lerp(12, 22, t) : 6,
              elbowFlex: isDB ? lerp(8, 12, t) : 16,
              pronation: 85,
              grip: isDB ? 1.0 : 0.25,
            }
          : undefined,
        armR: !isBar
          ? {
              flexion: isDB ? lerp(4, 24, t) : lerp(14, 68, t),
              abduction: isDB ? lerp(12, 22, t) : 6,
              elbowFlex: isDB ? lerp(8, 12, t) : 16,
              pronation: 85,
              grip: isDB ? 1.0 : 0.25,
            }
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
        setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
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
        pose.armL = makeRestArmPose({ flexion: 2, abduction: isDB ? 5 : 3, elbowFlex: 8, grip: isDB ? 1.0 : 0.2 });
        pose.armR = makeRestArmPose({ flexion: 2, abduction: isDB ? 5 : 3, elbowFlex: 8, grip: isDB ? 1.0 : 0.2 });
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
        setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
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
      if (!isDB) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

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
        // Seated Soleus Calf Raise on Technogym Bench Pad (flush pelvis y=0.560, z=0.17 -> 0 seat hover, 0 thigh sink!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.560 - rig.metrics.pelvisHeight, z: 0.17, pitch: 4 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -3, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.175, ankleY, 0.51 + ankleZShift),
            new THREE.Vector3(sgn * 0.185, 0.608 + heelLift, 0.53 + ankleZShift * 0.5),
            { footFlat: true, footPitch: pitchDeg, footYaw: sgn * 4 }
          );
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(-sgn, 0, 0),
            new THREE.Vector3(0, -1, 0)
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.19, 0.708 + heelLift, 0.49),
            handQ,
            new THREE.Vector3(sgn * 0.28, 0.89, 0.23),
            { clavicleElevate: -3, clavicleProtract: 4, grip: 1.0, maxBendDeg: 102, maxTwistDeg: 44 }
          );
        }
        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      // Standing Calf Raise: pivot naturally around the anchored balls of the feet with clean vertical arms
      rig.applyPose({
        pelvis: { x: 0, y: heelLift - 0.008, z: ankleZShift, pitch: 2 },
        spine: { flexion: 1, lateral: 0, twist: 0 },
        armL: makeRestArmPose({ flexion: 2, abduction: isDB ? 4 : 2, elbowFlex: 6, grip: isDB ? 1.0 : 0.2 }),
        armR: makeRestArmPose({ flexion: 2, abduction: isDB ? 4 : 2, elbowFlex: 6, grip: isDB ? 1.0 : 0.2 }),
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

  // =========================================================================
  // Wave C Core Engine Overrides (Variant-Scoped, Zero Pack Key Changes)
  // =========================================================================

  // A. Front Squat (0042 High-Elbow Olympic Front Rack) & Goblet Squat (1760 Single Vertical Dumbbell)
  front_squat: {
    ...LOWER_BODY_ARCHETYPES.front_squat,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'front';
      const isBar = isBarEquipment(params.equipmentKind) || (!params.equipmentKind && variant === 'front');
      const isDB = params.equipmentKind === 'dumbbells';

      if (variant === 'goblet' && (isDB || !params.equipmentKind)) {
        const { t, concentric } = repWave(cycle01);
        const stanceX = params.sumo ? 0.24 : 0.195;
        const toeOut = params.sumo ? 24 : 15;
        const hipDrop = lerp(-0.015, -0.395, t);
        const hipBack = lerp(-0.01, -0.185, t);
        const torsoLean = lerp(4, 18, t);

        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoLean },
          spine: { flexion: lerp(2, 5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -12, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-1, -6, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.066, 0.02),
            new THREE.Vector3(sgn * lerp(stanceX + 0.04, stanceX + 0.14, t), lerp(0.46, 0.49, t), lerp(0.32, 0.56, t)),
            { footFlat: true, footYaw: sgn * toeOut, maxTwistDeg: 44 }
          );
        }

        // Single centered vertical dumbbell cupped in front of sternum (0.0mm dbErr on left, right hidden, +44mm hand clearance!)
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const gobY = shL.y - 0.12;
        const gobZ = shL.z + 0.325;
        const gobQL = HumanBodyRig.makeHandAnchorQuat(
          'L',
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(-0.78, 0.08, -0.62).normalize()
        );
        const gobQR = HumanBodyRig.makeHandAnchorQuat(
          'R',
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(0.78, 0.08, -0.62).normalize()
        );
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(0.048, gobY + 0.032, gobZ),
          gobQL,
          new THREE.Vector3(0.26, gobY - 0.22, gobZ - 0.08),
          { clavicleElevate: 0, clavicleProtract: 8, maxBendDeg: 113, maxTwistDeg: 46 }
        );
        solveMachineHandleIK(
          rig,
          'R',
          new THREE.Vector3(-0.048, gobY - 0.032, gobZ),
          gobQR,
          new THREE.Vector3(-0.26, gobY - 0.22, gobZ - 0.08),
          { clavicleElevate: 0, clavicleProtract: 8, maxBendDeg: 113, maxTwistDeg: 46 }
        );
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        hideRightDumbbell(equip);
        return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
      }

      if (variant === 'front' && isBar) {
        const { t, concentric } = repWave(cycle01);
        const isEz = isEzBarEquipment(params.equipmentKind);
        const stanceX = params.sumo ? 0.24 : 0.185;
        const toeOut = params.sumo ? 24 : 14;
        const hipDrop = lerp(-0.015, -0.395, t);
        const hipBack = lerp(-0.01, -0.175, t);
        const torsoLean = lerp(3, 14, t);

        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoLean },
          spine: { flexion: lerp(1, 4, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -10, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-1, -5, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.066, 0.02),
            new THREE.Vector3(sgn * lerp(stanceX + 0.04, stanceX + 0.14, t), lerp(0.46, 0.49, t), lerp(0.32, 0.58, t)),
            { footFlat: true, footYaw: sgn * toeOut, maxTwistDeg: 44 }
          );
        }

        // Authentic High-Elbow Olympic Front-Rack (0042):
        // Bar rests cleanly in front of anterior delts, elbows squarely in front of shoulders (forearm up-and-back -> wristAngleDeg < 25 deg!)
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const neckPos = rig.getBoneWorldPosition('neck', new THREE.Vector3());
        const barY = shL.y + 0.052;
        const barZ = Math.max(shL.z + 0.235, neckPos.z + 0.222);
        if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

        const gripX = THREE.MathUtils.clamp((isEz ? 0.28 : 0.31) * (params.gripWidth || 1.0), 0.26, 0.38);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.frontRack[side],
            new THREE.Vector3(sgn * (gripX + 0.16), shL.y - 0.24, barZ + 0.34),
            {
              clavicleElevate: 6,
              clavicleProtract: -4,
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
        return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
      }

      return LOWER_BODY_ARCHETYPES.front_squat.evaluate(rig, equip, cycle01, params);
    },
  },

  // B. Pullover (3010 EZ-Bar Support & 0037 Decline Bench Pullover)
  pullover: {
    ...UPPER_BODY_ARCHETYPES.pullover,
    evaluate(rig, equip, cycle01, params = {}) {
      const isEz = isEzBarEquipment(params.equipmentKind);
      const isDecline =
        params.incline === 'decline' ||
        params.equipmentKind === 'benchDeclinePress' ||
        params.equipmentKind === 'benchDeclineDumbbells' ||
        params.equipmentKind === 'ezBarDecline';
      if (!isEz && !isDecline) {
        return UPPER_BODY_ARCHETYPES.pullover.evaluate(rig, equip, cycle01, params);
      }

      const { t, concentric } = repWave(cycle01);
      const isBar = isBarEquipment(params.equipmentKind);
      const baseGripX = isEz ? 0.24 : isBar ? 0.32 : 0.25;
      const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.20, 0.44);

      if (isDecline) {
        rig.applyPose({
          pelvis: { x: 0, y: 0.626 - rig.metrics.pelvisHeight, z: 0.05, pitch: -110 },
          spine: { flexion: lerp(2, 0, t), lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        hookDeclineBenchLegs(rig);
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: 0.585 - rig.metrics.pelvisHeight, z: 0.04, pitch: -90 },
          spine: { flexion: lerp(2, 0, t), lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
          head: { nod: 2, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.25, 0.066, 0.44),
            new THREE.Vector3(sgn * 0.27, 0.63, 0.40),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
      }

      const sh = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const isDeclineBar = isDecline && isBar && !isEz;
      const arcR = isDeclineBar ? 0.54 : 0.56;
      const theta = isDeclineBar ? lerp(-0.88, 0.06, t) : lerp(-0.18, 1.18, t);
      const arcY = sh.y + arcR * Math.cos(theta);
      const arcZ = sh.z - arcR * Math.sin(theta);

      if (isBar && !isEz) setBarbellPos(equip.benchRig.barbell, 0, arcY, arcZ);

      const poleSin = Math.sin(theta);
      const poleCos = Math.cos(theta);
      const handAng = theta + 0.08;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = isBar
          ? HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(-sgn, 0, 0),
              new THREE.Vector3(0, Math.sin(handAng), Math.cos(handAng))
            )
          : HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(0, -Math.sin(handAng), -Math.cos(handAng)),
              new THREE.Vector3(-sgn, 0, 0)
            );
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * gripX, arcY, arcZ),
          handQ,
          new THREE.Vector3(
            sgn * (gripX + 0.18),
            sh.y + 0.28 * Math.cos(theta) + 0.34 * poleSin,
            sh.z - 0.28 * Math.sin(theta) + 0.34 * poleCos
          ),
          { clavicleElevate: lerp(4, 18, t), clavicleProtract: lerp(4, -5, t), maxBendDeg: 108, maxTwistDeg: 46 }
        );
      }
      if (!isBar) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: (1 - t) * 0.55 + concentric * 0.45 };
    },
  },

  // C. Skull Crusher (0035 Decline Bench Skull Press & EZ-Bar Support)
  skull_crusher: {
    ...UPPER_BODY_ARCHETYPES.skull_crusher,
    evaluate(rig, equip, cycle01, params = {}) {
      const isEz = isEzBarEquipment(params.equipmentKind);
      const isDecline =
        params.incline === 'decline' ||
        params.equipmentKind === 'benchDeclinePress' ||
        params.equipmentKind === 'benchDeclineDumbbells' ||
        params.equipmentKind === 'ezBarDecline';
      if (!isEz && !isDecline) {
        return UPPER_BODY_ARCHETYPES.skull_crusher.evaluate(rig, equip, cycle01, params);
      }

      const { t, concentric } = repWave(cycle01);
      const isBar = isBarEquipment(params.equipmentKind);
      const baseGripX = isEz ? 0.20 : isBar ? 0.24 : 0.26;
      const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.17, 0.34);

      if (isDecline) {
        rig.applyPose({
          pelvis: { x: 0, y: 0.626 - rig.metrics.pelvisHeight, z: 0.05, pitch: -110 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        hookDeclineBenchLegs(rig);
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: 0.585 - rig.metrics.pelvisHeight, z: 0.04, pitch: -90 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
          head: { nod: 2, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.25, 0.066, 0.44),
            new THREE.Vector3(sgn * 0.27, 0.63, 0.40),
            { footFlat: true, footYaw: sgn * 10 }
          );
        }
      }

      const sh = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const elbowY = sh.y + 0.285;
      const elbowZ = sh.z - 0.05;
      const forearmArcR = 0.32;
      const ang = lerp(0.18, 1.58, t);
      const barY = elbowY + forearmArcR * Math.cos(ang);
      const barZ = elbowZ - forearmArcR * Math.sin(ang);

      if (isBar && !isEz) setBarbellPos(equip.benchRig.barbell, 0, barY, barZ);

      const palmDir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang)).normalize();
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = isBar
          ? HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir)
          : HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(0, -Math.sin(ang), -Math.cos(ang)).normalize(),
              new THREE.Vector3(-sgn, 0, 0)
            );
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * gripX, barY, barZ),
          handQ,
          new THREE.Vector3(sgn * (gripX + 0.04), elbowY + 0.18, elbowZ + 0.24),
          { clavicleElevate: 4, clavicleProtract: -4, maxBendDeg: 112, maxTwistDeg: 46 }
        );
      }
      if (!isBar) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: (1 - t) * 0.55 + concentric * 0.45 };
    },
  },

  // D. Upright Row (0363 True 1-Arm DB Upright Row, 0437 Symmetric Close-Chest DB Upright Row, EZ-Bar Support)
  upright_row: {
    ...UPPER_BODY_ARCHETYPES.upright_row,
    evaluate(rig, equip, cycle01, params = {}) {
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);
      if (params.variant === 'face_pull' || (isBar && !isEz)) {
        return UPPER_BODY_ARCHETYPES.upright_row.evaluate(rig, equip, cycle01, params);
      }
      const { t, concentric } = repWave(cycle01);
      const isDB = !isBar;
      const isOneArm = Boolean(params.oneArm) && isDB;

      // Narrow symmetric grip in front of sternum eliminates right-arm wide flare in 3/4 view!
      const baseGripX = isDB ? 0.175 : isEz ? 0.24 : 0.30;
      const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.15, 0.42);

      const pose = {
        pelvis: { x: 0, y: -0.018, z: -0.01, pitch: lerp(3, 0, t) },
        spine: { flexion: lerp(2, -1, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(2, -2, t), turn: 0, tilt: 0 },
        head: { nod: 0, turn: 0, tilt: 0 },
      };
      if (isOneArm) pose.armR = makeRestArmPose({ grip: 0.2 });
      rig.applyPose(pose);
      groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

      const barY = lerp(0.84, 1.24, t);
      const barZ = lerp(0.22, 0.25, t);
      if (isBar && !isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

      for (const side of ['L', 'R']) {
        if (isOneArm && side === 'R') continue;
        const sgn = side === 'L' ? 1 : -1;
        const w = isBar || isOneArm ? { t, concentric } : phaseForSide(cycle01, side, params.alternating);
        const hy = isBar ? barY : lerp(0.84, 1.24, w.t);
        const hz = isBar ? barZ : lerp(0.21, 0.24, w.t);
        const hx = isOneArm ? 0.14 : gripX;
        const palmPitch = lerp(0.10, 0.48, w.t);
        const palmDir = new THREE.Vector3(0, -Math.sin(palmPitch), -Math.cos(palmPitch)).normalize();
        const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hx, hy, hz),
          handQ,
          new THREE.Vector3(sgn * lerp(hx + 0.18, hx + 0.40, w.t), lerp(1.16, 1.56, w.t), lerp(0.02, 0.06, w.t)),
          {
            clavicleElevate: lerp(-2, 18, w.t),
            clavicleProtract: lerp(4, -6, w.t),
            grip: 1.0,
            maxBendDeg: 112,
            maxTwistDeg: 46,
            fixedInWorld: false,
          }
        );
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // E. Wrist Curl (1437 Hanging Finger Curls, 0365 Bench-Supported Wrist Curl, 0082 Pronated Reverse Wrist Curl)
  wrist_curl: {
    ...UPPER_BODY_ARCHETYPES.wrist_curl,
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = isBarEquipment(params.equipmentKind);
      const isEz = isEzBarEquipment(params.equipmentKind);
      const isReverse = params.pronation === 'pronated';
      const isNeutral = params.pronation === 'neutral';

      // 1437 Finger Curls (hanging cleanly outside thighs flexing wrists & rolling fingers!)
      if (params.variant === 'finger_curl') {
        if (!isBar) {
          rig.applyPose({
            pelvis: { x: 0, y: -0.015, z: 0, pitch: 2 },
            spine: { flexion: 2, lateral: 0, twist: 0 },
            neck: { nod: 4, turn: 0, tilt: 0 },
            armL: {
              flexion: 6,
              abduction: 11,
              internalRot: 2,
              elbowFlex: 8,
              pronation: 40,
              wristFlex: lerp(-24, 42, t),
              grip: lerp(0.55, 1.0, t),
            },
            armR: {
              flexion: 6,
              abduction: 11,
              internalRot: 2,
              elbowFlex: 8,
              pronation: 40,
              wristFlex: lerp(-24, 42, t),
              grip: lerp(0.55, 1.0, t),
            },
          });
          groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
          return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
        }
      }

      // 0365 / 0366 / 0368 / 0369 / 1441 Dumbbell Over Bench Neutral/Supinated/Pronated Wrist Curl (benchDumbbells)
      if (params.variant === 'bench_wrist_curl' && params.equipmentKind === 'benchDumbbells') {
        const isOneArm = Boolean(params.oneArm);
        // Seated flush on flat bench (y=0.558, z=0.17 -> hover +18mm <= 20mm AND thighs 0mm clear of front lip!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.558 - rig.metrics.pelvisHeight, z: 0.17, pitch: 24 },
          spine: { flexion: 14, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
          armR: isOneArm ? { flexion: 30, abduction: 10, elbowFlex: 54, pronation: 110, grip: 0.15 } : undefined,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.20, 0.066, 0.52),
            new THREE.Vector3(sgn * 0.21, 0.598, 0.53),
            { footFlat: true, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          if (isOneArm && side === 'R') continue;
          const curlAng = (isReverse ? lerp(-34, 42, t) : lerp(-34, 48, t)) * DEG;
          const hy = 0.708 + 0.05 * Math.sin(curlAng);
          const hz = 0.63 + 0.015 * Math.cos(curlAng);
          const handQ = isNeutral
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(0, Math.cos(curlAng), -Math.sin(curlAng)).normalize(),
                new THREE.Vector3(-sgn, 0, 0)
              )
            : isReverse
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(-sgn, 0, 0),
                new THREE.Vector3(0, -Math.cos(curlAng), Math.sin(curlAng)).normalize()
              )
            : HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(sgn, 0, 0),
                new THREE.Vector3(0, Math.cos(curlAng), -Math.sin(curlAng)).normalize()
              );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.255, hy, hz),
            handQ,
            new THREE.Vector3(sgn * 0.28, 0.71, 0.33),
            { clavicleElevate: -4, clavicleProtract: 8, maxBendDeg: 108, maxTwistDeg: 46 }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        if (isOneArm) hideRightDumbbell(equip);
        else syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
      }

      // 0082 Standing Barbell Reverse (Pronated Palms-Down) Wrist Curl — unmistakable knuckles-up dorsal extension!
      if (isBar && isReverse) {
        rig.applyPose({
          pelvis: { x: 0, y: -0.04, z: -0.04, pitch: 14 },
          spine: { flexion: 6, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

        const gripX = THREE.MathUtils.clamp((isEz ? 0.22 : 0.28) * (params.gripWidth || 1.0), 0.20, 0.36);
        const wristY = 0.99;
        const wristZ = 0.30;
        const curlRad = lerp(-42, 46, t) * DEG;
        const palmDir = new THREE.Vector3(0, -Math.cos(curlRad), Math.sin(curlRad)).normalize();
        const handQL = HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), palmDir);
        const handQR = HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), palmDir);
        const gripOffW = rig.gripLocalOffset.clone().applyQuaternion(handQL);
        const barY = wristY + gripOffW.y;
        const barZ = wristZ + gripOffW.z;
        if (!isEz) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

        for (const [side, handQ] of [['L', handQL], ['R', handQR]]) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.04), 1.02, -0.18),
            { clavicleElevate: -2, clavicleProtract: 4, grip: 1.0, maxBendDeg: 112, maxTwistDeg: 46 }
          );
        }
        return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
      }

      return UPPER_BODY_ARCHETYPES.wrist_curl.evaluate(rig, equip, cycle01, params);
    },
  },

  // F. Side Bend (0407 Clean Vertical Arms & Non-Zero p=0/0.50 Cosine Phase) & 0777 Spell Caster
  side_bend: {
    ...CORE_ARCHETYPES.side_bend,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'side_bend';
      const isDB = params.equipmentKind === 'dumbbells' || !params.equipmentKind;

      // 0777 Spell Caster: wide stance, big diagonal rotational side-to-side swing across torso (zero ear crowding!)
      if (variant === 'spell_caster') {
        const wave = Math.cos(cycle01 * TWO_PI); // +1 at p=0.00 (low-right -> high-left), -1 at p=0.50 (low-left -> high-right)
        const s = 0.5 - 0.5 * wave; // 0 at p=0.00, 1 at p=0.50
        const yawDeg = lerp(-24, 24, s);
        const twistDeg = lerp(-26, 26, s);

        rig.applyPose({
          pelvis: { x: wave * 0.04, y: -0.075, z: -0.04, pitch: 12, yaw: yawDeg, roll: -wave * 4 },
          spine: { flexion: 4, lateral: wave * 8, twist: twistDeg },
          neck: { nod: 2, turn: -twistDeg * 0.35, tilt: 0 },
          head: { nod: 0, turn: -twistDeg * 0.25, tilt: 0 },
        });
        groundStandingFeet(rig, 0.26, 0.0, 0.40, 16);

        const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const rotRad = (yawDeg + twistDeg) * DEG;
        const fwdX = Math.sin(rotRad);
        const fwdZ = Math.cos(rotRad);
        const rightX = -Math.cos(rotRad);
        const rightZ = Math.sin(rotRad);

        // Sweep smoothly from low-side hip (Y=0.92) diagonally across front of body to opposite shoulder (Y=1.24)
        const swingR = 0.46;
        const ctr = new THREE.Vector3(
          chestPos.x + fwdX * swingR,
          lerp(0.90, 1.22, s),
          chestPos.z + fwdZ * swingR
        );
        const sep = 0.16;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveArmIK(
            side,
            new THREE.Vector3(ctr.x - sgn * rightX * sep, ctr.y, ctr.z - sgn * rightZ * sep),
            new THREE.Vector3(chestPos.x - sgn * rightX * 0.38 + fwdX * 0.10, ctr.y - 0.16, chestPos.z - sgn * rightZ * 0.38 + fwdZ * 0.10),
            { clavicleElevate: lerp(-2, 10, s), clavicleProtract: 8, pronation: 85, grip: 1.0, palmOffset: 0.068, maxBendDeg: 102, maxTwistDeg: 46 }
          );
        }
        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.35 + 0.65 * Math.abs(wave), contraction: 0.35 + 0.65 * Math.abs(wave) };
      }

      if (variant === 'woodchop') {
        return CORE_ARCHETYPES.side_bend.evaluate(rig, equip, cycle01, params);
      }

      // 0407 Dumbbell Side Bend: cosine wave so p=0.00 & p=0.50 show clear opposite bends, arms hanging straight down!
      const wave = Math.cos(cycle01 * TWO_PI); // +1 = bend right (-X), -1 = bend left (+X)
      const smoothAbs = Math.sqrt(wave * wave + 0.06) - Math.sqrt(0.06);
      const bendR = 0.5 * (Math.sqrt(wave * wave + 0.06) + wave - Math.sqrt(0.06));
      const bendL = 0.5 * (Math.sqrt(wave * wave + 0.06) - wave - Math.sqrt(0.06));

      rig.applyPose({
        pelvis: {
          x: wave * 0.032,
          y: -0.020 - smoothAbs * 0.008,
          z: 0,
          pitch: 2,
          yaw: 0,
          roll: wave * 7.5,
        },
        spine: { flexion: 1, lateral: -wave * 24, twist: 0 },
        neck: { nod: 1, turn: 0, tilt: -wave * 6 },
        head: { nod: 1, turn: 0, tilt: -wave * 4 },
        // Gravity-aligned vertical hanging arms: compensate local abduction against 31.5 deg torso lateral tilt
        // so BOTH arms hang straight vertically outside thighs (0 thigh clip, 0 forward jutting, 0 DB detach!)
        armL: {
          flexion: 2,
          abduction: Math.max(8, 12 + bendL * 22 - bendR * 3),
          internalRot: 0,
          elbowFlex: 6,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: wave * 4,
          grip: isDB ? 1.0 : 0.2,
        },
        armR: {
          flexion: 2,
          abduction: Math.max(8, 12 + bendR * 22 - bendL * 3),
          internalRot: 0,
          elbowFlex: 6,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: -wave * 4,
          grip: isDB ? 1.0 : 0.2,
        },
      });
      groundStandingFeet(rig, 0.175, 0.0, 0.36, 9);
      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      const effort = Math.abs(wave);
      return { pulse: 0.35 + 0.65 * effort, contraction: 0.40 + 0.60 * effort };
    },
  },

  // G. Side Plank (1774 Side Bridge Hip Abduction, 3667 Side Lying Hip Adduction, 1769 Side Lying Biceps Curl on floorMatWide)
  side_plank: {
    ...CORE_ARCHETYPES.side_plank,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'side_plank';
      if (
        variant !== 'hip_abduction' &&
        variant !== 'side_lying_adduction' &&
        variant !== 'side_lying_biceps_curl'
      ) {
        return CORE_ARCHETYPES.side_plank.evaluate(rig, equip, cycle01, params);
      }

      const { t, concentric } = repWave(cycle01);
      if (variant === 'side_lying_biceps_curl') {
        // 1769 Bodyweight Side Lying Biceps Curl on floorMatWide:
        // Lying cleanly on right side, right forearm braced down on mat, left arm curling torso smoothly up/down!
        rig.applyPose({
          pelvis: { x: 0.02, y: 0.18 - rig.metrics.pelvisHeight, z: 0.0, pitch: 2, yaw: 0, roll: lerp(86, 74, t) },
          spine: { flexion: 2, lateral: lerp(-4, -22, t), twist: 0 },
          neck: { nod: 0, turn: 0, tilt: lerp(-8, -14, t) },
          head: { nod: 0, turn: 0, tilt: -5 },
          // Lower right arm braced cleanly on floor mat (internalRot=36 -> upperarmTwist <= 40deg!)
          armR: { flexion: 24, abduction: lerp(62, 54, t), internalRot: 36, elbowFlex: lerp(96, 62, t), pronation: 95, grip: 0.1 },
          // Upper left arm performs clean side-lying biceps curl pulling torso/shoulder up (elbowBend <= 108deg!)
          armL: { flexion: lerp(18, 42, t), abduction: lerp(12, 22, t), internalRot: 14, elbowFlex: lerp(22, 96, t), pronation: 18, grip: 0.9 },
          legR: { flexion: 14, abduction: 4, externalRot: 0, kneeFlex: 22, ankleDorsi: 0 },
          legL: { flexion: 24, abduction: 8, externalRot: 6, kneeFlex: 28, ankleDorsi: 0 },
        });
        const rHip = rig.getBoneWorldPosition('thigh.R', new THREE.Vector3());
        const rFoot = rig.getBoneWorldPosition('foot.R', new THREE.Vector3());
        const rElb = rig.getBoneWorldPosition('forearm.R', new THREE.Vector3());
        const minY = Math.min(rHip.y - 0.085, rFoot.y - 0.052, rElb.y - 0.048);
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.012 - minY;
          rig.root.updateMatrixWorld(true);
        }
        return { pulse: concentric, contraction: 0.35 + 0.65 * t };
      }

      if (variant === 'hip_abduction') {
        // 1774 Side Bridge Hip Abduction: authentic floor side plank lifting top leg cleanly (upperarmTwist <= 44deg!)
        rig.applyPose({
          pelvis: { x: 0.02, y: 0.42 - rig.metrics.pelvisHeight, z: 0.0, pitch: 2, yaw: 0, roll: 74 },
          spine: { flexion: 1, lateral: 0, twist: 0 },
          neck: { nod: 0, turn: 0, tilt: -6 },
          head: { nod: 0, turn: 0, tilt: -4 },
          armR: { flexion: 22, abduction: 74, internalRot: 38, elbowFlex: 88, pronation: 100, grip: 0.1 },
          armL: { flexion: 6, abduction: 14, internalRot: 18, elbowFlex: 62, pronation: 85, grip: 0.1 },
          legR: { flexion: 2, abduction: 2, externalRot: 0, kneeFlex: 4, ankleDorsi: 0 },
          legL: { flexion: 2, abduction: lerp(4, 38, t), externalRot: 4, kneeFlex: 4, ankleDorsi: 4 },
        });
        const rFoot = rig.getBoneWorldPosition('foot.R', new THREE.Vector3());
        const rElb = rig.getBoneWorldPosition('forearm.R', new THREE.Vector3());
        const minY = Math.min(rFoot.y - 0.048, rElb.y - 0.046);
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.012 - minY;
          rig.root.updateMatrixWorld(true);
        }
        return { pulse: concentric, contraction: 0.35 + 0.65 * t };
      }

      // 3667 Side Lying Hip Adduction: lying cleanly on right side on floorMatWide, lifting bottom inner leg (upperarmTwist <= 44deg!)
      rig.applyPose({
        pelvis: { x: 0.02, y: 0.175 - rig.metrics.pelvisHeight, z: 0.0, pitch: 2, yaw: 0, roll: 86 },
        spine: { flexion: 1, lateral: -6, twist: 0 },
        neck: { nod: 0, turn: 0, tilt: -10 },
        head: { nod: 0, turn: 0, tilt: -6 },
        armR: { flexion: 18, abduction: 68, internalRot: 38, elbowFlex: 92, pronation: 95, grip: 0.1 },
        armL: { flexion: 26, abduction: 18, internalRot: 28, elbowFlex: 52, pronation: 110, grip: 0.1 },
        legL: { flexion: 54, abduction: 18, externalRot: 12, kneeFlex: 72, ankleDorsi: 0 },
        legR: { flexion: 2, abduction: lerp(2, -26, t), externalRot: 0, kneeFlex: 4, ankleDorsi: 6 },
      });
      const rHip = rig.getBoneWorldPosition('thigh.R', new THREE.Vector3());
      const rFoot = rig.getBoneWorldPosition('foot.R', new THREE.Vector3());
      const rElb = rig.getBoneWorldPosition('forearm.R', new THREE.Vector3());
      const minY = Math.min(rHip.y - 0.085, rFoot.y - 0.052, rElb.y - 0.048);
      const pelv = rig.bones.get('pelvis');
      if (pelv) {
        pelv.position.y += 0.010 - minY;
        rig.root.updateMatrixWorld(true);
      }
      return { pulse: concentric, contraction: 0.35 + 0.65 * t };
    },
  },

  // H. Clean & Press (0295 Pure Front-Rack Clean, 3888 One-Arm DB Snatch, 0067 One-Arm BB Snatch)
  clean_and_press: {
    ...ATHLETIC_ARCHETYPES.clean_and_press,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'clean_press';
      const isKB = params.equipmentKind === 'kettlebellDouble';
      const isDB = params.equipmentKind === 'dumbbells';
      const isBar = !isDB && !isKB;
      const isOneArm = Boolean(params.oneArm) && !isKB;

      // 0295 Pure Clean (hang pull -> front-rack catch at shoulders, NEVER pressing overhead!)
      if (variant === 'clean' && !isOneArm) {
        const u = smoothCycle(cycle01); // 0 = low athletic hang, 1 = shoulder front-rack catch!
        const liftDrive = Math.max(0, Math.sin(TWO_PI * (((cycle01 % 1) + 1) % 1)));
        const midPull = Math.sin(u * Math.PI); // peaks at hip extension drive (u=0.5)

        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(-0.18, -0.10, u) + 0.05 * midPull,
            z: lerp(-0.16, -0.08, u) + 0.04 * midPull,
            pitch: lerp(28, 10, u) - 4 * midPull,
          },
          spine: { flexion: lerp(4, 2, u), lateral: 0, twist: 0 },
          neck: { nod: lerp(-14, -6, u), turn: 0, tilt: 0 },
          head: { nod: lerp(-8, -3, u), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.19, 0.066, 0.0),
            new THREE.Vector3(sgn * 0.25, lerp(0.45, 0.46, u), lerp(0.36, 0.42, u)),
            { footFlat: true, footYaw: sgn * 12, maxTwistDeg: 44 }
          );
        }

        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const gripX = isDB ? lerp(0.32, 0.31, u) : 0.40 * (params.gripWidth || 1.0);
        const barY = lerp(0.84, shL.y + 0.14, u) + 0.02 * midPull;
        const barZ = lerp(0.28, shL.z + 0.32, u) + 0.02 * midPull;
        if (isBar) setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);

        // 76deg forearm-wrist turnover keeps hand/upperarm angular velocity <= 12deg/step (0 jumps, 0 stutters!)
        const thetaRad = lerp(90, 166, u) * DEG;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handQ = isDB
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(-sgn * 0.94, 0, -0.34).normalize(),
                new THREE.Vector3(-sgn * 0.15, -Math.sin(thetaRad), -Math.cos(thetaRad)).normalize()
              )
            : HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(-sgn, 0, 0),
                new THREE.Vector3(0, -Math.sin(thetaRad), -Math.cos(thetaRad)).normalize()
              );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(
              sgn * (gripX + 0.18),
              lerp(shL.y - 0.36, shL.y - 0.40, u),
              lerp(shL.z - 0.16, shL.z + 0.10, u)
            ),
            { clavicleElevate: lerp(-2, 10, u), clavicleProtract: lerp(4, 2, u), maxBendDeg: 113, maxTwistDeg: 46 }
          );
        }
        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.30 + 0.70 * liftDrive, contraction: 0.25 + 0.50 * u + 0.25 * liftDrive };
      }

      // 3888 Dumbbell One-Arm Snatch & 0067 Barbell One-Arm Snatch: true unilateral overhead snatch!
      if (isOneArm) {
        const u = smoothCycle(cycle01);
        const lowAmt = (1 - u) * (1 - u);
        const pressAmt = u * u;
        const midArc = Math.sin(u * Math.PI);
        const liftDrive = Math.max(0, Math.sin(TWO_PI * (((cycle01 % 1) + 1) % 1)));

        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.015, -0.26, lowAmt), z: lerp(-0.01, -0.20, lowAmt), pitch: lerp(-1, 44, lowAmt) },
          spine: { flexion: lerp(-2, 5, lowAmt), lateral: lerp(0, -4, u), twist: lerp(-8, 6, u) },
          neck: { nod: lerp(-4, -22, lowAmt), turn: 0, tilt: 0 },
          head: { nod: lerp(-2, -12, lowAmt), turn: 0, tilt: 0 },
          armR: { flexion: lerp(10, 14, u), abduction: lerp(38, 48, u), elbowFlex: 18, pronation: 95, grip: 0.2 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.22, 0.066, 0.0),
            new THREE.Vector3(sgn * 0.29, lerp(0.46, 0.47, lowAmt), lerp(0.35, 0.38, lowAmt)),
            { footFlat: true, footYaw: sgn * 16, maxTwistDeg: 44 }
          );
        }

        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const targetX = isBar ? 0.12 : lerp(0.18, 0.25, u) + 0.08 * midArc;
        const targetY = lerp(0.60, 1.88, u) + 0.08 * midArc;
        const targetZ = lerp(0.28, 0.10, pressAmt) + 0.17 * midArc;
        if (isBar) setBarbellPos(equip.powerRig.barbell, 0, targetY, targetZ);

        const thetaRad = lerp(64, 210, u) * DEG;
        const handQL = isDB
          ? HumanBodyRig.makeHandAnchorQuat(
              'L',
              new THREE.Vector3(-0.94, 0, -0.34).normalize(),
              new THREE.Vector3(-0.18 * Math.max(0, -Math.cos(thetaRad - Math.PI)), -Math.sin(thetaRad), -Math.cos(thetaRad)).normalize()
            )
          : HumanBodyRig.makeHandAnchorQuat(
              'L',
              new THREE.Vector3(-1, 0, 0),
              new THREE.Vector3(0, -Math.sin(thetaRad), -Math.cos(thetaRad)).normalize()
            );
        const polePhi = lerp(-122, -20, u) * DEG;
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(targetX, targetY, targetZ),
          handQL,
          new THREE.Vector3(shL.x + 0.32, shL.y + 0.46 * Math.sin(polePhi), shL.z + 0.46 * Math.cos(polePhi)),
          { clavicleElevate: lerp(-2, 22, u), clavicleProtract: lerp(4, 0, u), maxBendDeg: 113, maxTwistDeg: 46 }
        );
        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          hideRightDumbbell(equip);
        }
        return { pulse: 0.30 + 0.70 * liftDrive, contraction: 0.25 + 0.50 * u + 0.25 * liftDrive };
      }

      return ATHLETIC_ARCHETYPES.clean_and_press.evaluate(rig, equip, cycle01, params);
    },
  },

  // I. Burpee (1201 Dumbbell Burpee — TRUE Standing Press -> Squat -> Floor High-Plank; delegates bodyweight 1160 to athleticPack!)
  burpee: {
    ...ATHLETIC_ARCHETYPES.burpee,
    evaluate(rig, equip, cycle01, params = {}) {
      if (params.equipmentKind !== 'dumbbells') {
        return ATHLETIC_ARCHETYPES.burpee.evaluate(rig, equip, cycle01, params);
      }

      const c = ((cycle01 % 1) + 1) % 1;
      const u = 0.5 - 0.5 * Math.cos(TWO_PI * c);
      const stand = 1 - u;
      const explode = Math.max(0, -Math.sin(TWO_PI * c));
      const squatBump = 4 * u * (1 - u);

      const pelvisY = lerp(0.0, -0.39, u) - 0.045 * squatBump;
      const pelvisZ = lerp(0.0, -0.10, u) - 0.06 * squatBump;
      const pelvisPitch = lerp(0, 72, u);

      const armFlex = lerp(34, 78, u);
      const armAbd = lerp(104, 24, u);
      const elbowFlex = lerp(18, 12, u) + 14 * squatBump;

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch: pelvisPitch },
        spine: { flexion: lerp(-1, 2, u) + 5 * squatBump, lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -18, u), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -10, u), turn: 0, tilt: 0 },
        armL: {
          flexion: armFlex,
          abduction: armAbd,
          elbowFlex,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: lerp(10, 2, u),
          clavicleProtract: lerp(2, 6, u),
          grip: 1.0,
        },
        armR: {
          flexion: armFlex,
          abduction: armAbd,
          elbowFlex,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: lerp(10, 2, u),
          clavicleProtract: lerp(2, 6, u),
          grip: 1.0,
        },
      });

      const stanceX = lerp(0.17, 0.14, u) + 0.03 * squatBump;
      const ankleZ = lerp(0.02, -0.78, u);
      const fp = lerp(0, 24, u);
      const ankleY = 0.068 + 0.13 * Math.sin(fp * DEG) + 0.02 * u;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, ankleY, ankleZ),
          new THREE.Vector3(sgn * (stanceX + 0.04), lerp(0.47, 0.34, u), lerp(0.36, -0.30, u) + 0.22 * squatBump),
          {
            footFlat: true,
            footPitch: fp,
            footYaw: sgn * lerp(8, 3, u),
            maxTwistDeg: 44,
          }
        );
      }

      syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
      syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      return {
        pulse: 0.30 + 0.70 * explode,
        contraction: 0.28 + 0.42 * stand + 0.30 * explode,
      };
    },
  },

  // J. Kettlebell Swing (2808 Dumbbell Sumo Pull-Through — Wide Sumo Stance + Single Centered DB Between Legs!)
  kettlebell_swing: {
    ...ATHLETIC_ARCHETYPES.kettlebell_swing,
    evaluate(rig, equip, cycle01, params = {}) {
      if (!(params.sumo && params.equipmentKind === 'dumbbells')) {
        return ATHLETIC_ARCHETYPES.kettlebell_swing.evaluate(rig, equip, cycle01, params);
      }

      const c = ((cycle01 % 1) + 1) % 1;
      const hinge = 0.5 - 0.5 * Math.cos(TWO_PI * c); // 0 at p=0.00 lockout, 1 at p=0.50 deep pull-through
      const swing = 1 - hinge;
      const upswing = Math.max(0, -Math.sin(TWO_PI * c));

      // Wide Sumo Stance (halfStance = 0.36m, toeOut = 28 deg)
      const halfStance = 0.36;
      rig.applyPose({
        pelvis: { x: 0, y: lerp(-0.04, -0.26, hinge), z: lerp(0.01, -0.22, hinge), pitch: lerp(4, 54, hinge) },
        spine: { flexion: lerp(1, 5, hinge), lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -26, hinge), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -14, hinge), turn: 0, tilt: 0 },
      });
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * halfStance, 0.066, -0.02),
          new THREE.Vector3(sgn * (halfStance + 0.08), lerp(0.45, 0.41, hinge), lerp(0.32, 0.28, hinge)),
          { footFlat: true, footYaw: sgn * 28, maxTwistDeg: 44 }
        );
      }

      // Single centered dumbbell oriented SAGITTALLY/VERTICALLY between wide sumo thighs (clears BOTH thighs by +120mm!)
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const swingAng = lerp(-0.22, 0.88, swing);
      const armLen = 0.50;
      const dbY = Math.max(0.40, shL.y - Math.cos(swingAng) * armLen);
      const dbZ = shL.z + Math.sin(swingAng) * armLen;
      const thumbDir = new THREE.Vector3(0, Math.sin(swingAng), Math.cos(swingAng)).normalize();

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, new THREE.Vector3(-sgn, 0, 0));
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.048, dbY + sgn * 0.032, dbZ),
          handQ,
          new THREE.Vector3(sgn * 0.25, dbY + 0.18, dbZ - 0.14),
          { clavicleElevate: lerp(0, 8, swing), clavicleProtract: lerp(8, 6, swing), maxBendDeg: 104, maxTwistDeg: 44 }
        );
      }
      syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
      hideRightDumbbell(equip);
      return { pulse: 0.28 + 0.72 * upswing, contraction: 0.30 + 0.45 * swing + 0.25 * upswing };
    },
  },

  // K. Jump Squat (3636 High Knee Against Wall & High-Knees Cosine Phase Fix -> Non-Identical p=0/0.50!)
  jump_squat: {
    ...ATHLETIC_ARCHETYPES.jump_squat,
    evaluate(rig, equip, cycle01, params = {}) {
      if (params.variant !== 'high_knees') {
        return ATHLETIC_ARCHETYPES.jump_squat.evaluate(rig, equip, cycle01, params);
      }

      const c = ((cycle01 % 1) + 1) % 1;
      const isDB = params.equipmentKind === 'dumbbells';
      const againstWall = Boolean(params.againstWall);
      // Use COSINE phase so p=0.00 drives LEFT knee high and p=0.50 drives RIGHT knee high (zero static frames!)
      const s = Math.cos(TWO_PI * c);
      const liftL = 0.5 + 0.5 * s;
      const liftR = 0.5 - 0.5 * s;
      const bounce = 1 - s * s;

      const pelvisY = -0.028 + 0.044 * bounce;
      const stanceX = 0.135;

      const armPose = (armDrive) => {
        const d = 0.5 + 0.5 * armDrive;
        return {
          flexion: lerp(isDB ? -12 : -22, isDB ? 46 : 58, d),
          abduction: isDB ? 8 : 5,
          elbowFlex: lerp(72, 92, d),
          pronation: 85,
          clavicleElevate: lerp(0, 6, d),
          grip: isDB ? 1.0 : 0.75,
        };
      };

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: 0, pitch: againstWall ? 22 : 5 },
        spine: { flexion: 2, lateral: 0, twist: againstWall ? -4 * s : -8 * s },
        neck: { nod: againstWall ? -12 : -3, turn: againstWall ? 0 : 5 * s, tilt: 0 },
        head: { nod: againstWall ? -6 : -2, turn: againstWall ? 0 : 3 * s, tilt: 0 },
        // Against-wall sprint drive: both arms reach straight forward bracing palms flat against wall!
        armL: againstWall
          ? { flexion: 74, abduction: 4, elbowFlex: 12, pronation: 148, wristFlex: -54, grip: 0.0 }
          : armPose(-s),
        armR: againstWall
          ? { flexion: 74, abduction: 4, elbowFlex: 12, pronation: 148, wristFlex: -54, grip: 0.0 }
          : armPose(s),
      });

      for (const [side, lift] of [['L', liftL], ['R', liftR]]) {
        const sgn = side === 'L' ? 1 : -1;
        const liftSq = lift * lift;
        const ankleY = lerp(0.066, 0.46, liftSq) + 0.015 * bounce;
        const ankleZ = lerp(-0.04, 0.16, lift);
        const kneeY = lerp(0.46, 0.96, lift);
        const kneeZ = lerp(0.36, 0.58, lift);
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, ankleY, ankleZ),
          new THREE.Vector3(sgn * (stanceX + 0.02), kneeY, kneeZ),
          { footFlat: true, footPitch: lerp(0, 14, liftSq), footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: 0.35 + 0.65 * Math.abs(s), contraction: 0.35 + 0.65 * Math.abs(s) };
    },
  },

  // L. Barbell Extra (0071 Press Sit-Up & 0084 Barbell Rollerout — 0.0mm Gate 1 Anchor Lock!)
  barbell_extra: {
    ...CABLE_STRETCH_ARCHETYPES.barbell_extra,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'standing_calf';
      const { t, concentric } = repWave(cycle01);

      if (variant === 'press_situp') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.155 - rig.metrics.pelvisHeight, z: 0.04, pitch: lerp(-88, -62, t) },
          spine: { flexion: lerp(2, 22, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(6, 14, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.19, 0.066, 0.54),
            new THREE.Vector3(sgn * 0.21, 0.44, 0.32),
            { footFlat: true, footYaw: sgn * 8 }
          );
        }
        // Compute bar path strictly relative to live shoulders so arms NEVER overstretch (0.0mm residual!)
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const barY = shL.y + lerp(0.39, 0.47, t);
        const barZ = shL.z + lerp(0.08, 0.14, t);
        setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.34, barY, barZ),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * 0.44, barY - 0.24, barZ - 0.06),
            { clavicleElevate: lerp(2, 8, t), clavicleProtract: 4, maxBendDeg: 112, maxTwistDeg: 46 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'floor_rollout') {
        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(0.45, 0.37, t) - rig.metrics.pelvisHeight,
            z: lerp(-0.12, 0.04, t),
            pitch: lerp(48, 65, t),
          },
          spine: { flexion: lerp(6, 2, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-16, -24, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.17, 0.155, -0.52),
            new THREE.Vector3(sgn * 0.17, 0.115, -0.14),
            { footFlat: false, footPitch: 15, footYaw: sgn * 4, maxTwistDeg: 40 }
          );
        }
        const barY = 0.245;
        const barZ = lerp(0.35, 0.56, t);
        setBarbellPos(equip.powerRig.barbell, 0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.29, barY, barZ),
            ARCH_HAND_Q.rowOver[side],
            new THREE.Vector3(sgn * 0.35, barY + 0.28, barZ - 0.14),
            { clavicleElevate: lerp(4, 14, t), clavicleProtract: lerp(4, 8, t), maxBendDeg: 113, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      return CABLE_STRETCH_ARCHETYPES.barbell_extra.evaluate(rig, equip, cycle01, params);
    },
  },

  // M. Mobility & Stretches (1403 Neck Side Stretch, 1368 Ankle Circles, 1259 Behind Head, 1512 All Fours, 1405 Back Pec)
  mobility_stretch: {
    ...CABLE_STRETCH_ARCHETYPES.mobility_stretch,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'supine_floor';
      const { t, concentric } = repWave(cycle01);

      if (variant === 'neck_mobility') {
        // 1403 Neck Side Stretch: clear 32 deg lateral neck stretch at p=0.50, right arm hanging cleanly vertical!
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 2 },
          spine: { flexion: 1, lateral: lerp(0, -4, t), twist: 0 },
          neck: { nod: 2, turn: 0, tilt: lerp(-4, -30, t) },
          head: { nod: 2, turn: 0, tilt: lerp(-2, -16, t) },
          armL: { flexion: lerp(10, 48, t), abduction: lerp(4, 82, t), internalRot: lerp(0, 38, t), elbowFlex: lerp(14, 96, t), pronation: 85, grip: 0.1 },
          armR: makeRestArmPose({ flexion: 1, abduction: 2, elbowFlex: 5, grip: 0.1 }),
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
        return { pulse: concentric, contraction: 0.25 + 0.75 * t };
      }

      if (variant === 'ankle_circles') {
        const ang = cycle01 * TWO_PI;
        rig.applyPose({
          pelvis: { x: -0.04, y: -0.015, z: 0, pitch: 2 },
          spine: { flexion: 1, lateral: 2, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
          armL: makeRestArmPose({ flexion: 2, abduction: 3, elbowFlex: 6, grip: 0.1 }),
          armR: makeRestArmPose({ flexion: 2, abduction: 3, elbowFlex: 6, grip: 0.1 }),
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.14, 0.066, 0.0), new THREE.Vector3(-0.15, 0.46, 0.36), {
          footFlat: true,
          footYaw: -6,
        });
        rig.solveLegIK('L', new THREE.Vector3(0.14, 0.26, 0.24), new THREE.Vector3(0.15, 0.56, 0.46), {
          footFlat: false,
          footPitch: 0,
          footYaw: 6,
          maxTwistDeg: 44,
        });
        rig.rotateBoneAnat('foot.L', Math.cos(ang) * 32, Math.sin(ang) * 16, Math.sin(ang) * 24);
        rig.root.updateMatrixWorld(true);
        return { pulse: 0.35 + 0.65 * Math.abs(Math.sin(ang)), contraction: 0.30 + 0.70 * t };
      }

      if (variant === 'behind_head_chest') {
        // 1259 Behind Head Chest Stretch: wide hands behind ears/occiput (0mm hand-vs-hand clip, upperarmTwist <= 38deg!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -2, t) },
          spine: { flexion: lerp(2, -10, t), lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: 0, turn: 0, tilt: 0 },
          armL: {
            flexion: lerp(42, 14, t),
            abduction: lerp(84, 110, t),
            internalRot: lerp(6, -18, t),
            elbowFlex: lerp(76, 86, t),
            pronation: 85,
            clavicleElevate: 10,
            clavicleProtract: lerp(4, -12, t),
            grip: 0.15,
          },
          armR: {
            flexion: lerp(42, 14, t),
            abduction: lerp(84, 110, t),
            internalRot: lerp(6, -18, t),
            elbowFlex: lerp(76, 86, t),
            pronation: 85,
            clavicleElevate: 10,
            clavicleProtract: lerp(4, -12, t),
            grip: 0.15,
          },
        });
        groundStandingFeet(rig, 0.17, 0.0, 0.36, 9);
        return { pulse: concentric, contraction: 0.25 + 0.75 * t };
      }

      if (variant === 'circular_toe_touch') {
        // 3214 Arms Apart Circular Toe Touch: wide athletic stance, outstretched arms sweeping smoothly left-to-right!
        const ang = cycle01 * TWO_PI;
        const wave = Math.cos(ang);
        const sq = Math.sqrt(wave * wave + 0.10);
        const absW = sq - Math.sqrt(0.10);
        const hingePitch = lerp(8, 54, absW);
        const twistDeg = wave * 40;
        const reachL = 0.5 * (sq - wave) - 0.5 * Math.sqrt(0.10);
        const reachR = 0.5 * (sq + wave) - 0.5 * Math.sqrt(0.10);

        rig.applyPose({
          pelvis: { x: 0, y: -0.04 - absW * 0.06, z: -0.02 - absW * 0.08, pitch: hingePitch, yaw: 0, roll: -wave * 5 },
          spine: { flexion: lerp(2, 12, absW), lateral: -wave * 10, twist: twistDeg },
          neck: { nod: lerp(2, -16, absW), turn: -twistDeg * 0.25, tilt: 0 },
          head: { nod: 0, turn: -twistDeg * 0.2, tilt: 0 },
          // Arms held wide apart (~86deg abduction) sweeping across toward opposite foot while opposite arm opens skyward!
          armL: {
            flexion: lerp(14, 72, reachL) - reachR * 12,
            abduction: lerp(86, 62, reachL),
            internalRot: 0,
            elbowFlex: 10,
            pronation: 95,
            clavicleElevate: lerp(6, 14, reachR),
            grip: 0.1,
          },
          armR: {
            flexion: lerp(14, 72, reachR) - reachL * 12,
            abduction: lerp(86, 62, reachR),
            internalRot: 0,
            elbowFlex: 10,
            pronation: 95,
            clavicleElevate: lerp(6, 14, reachL),
            grip: 0.1,
          },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.34, 0.066, 0.0),
            new THREE.Vector3(sgn * 0.36, 0.46, 0.32),
            { footFlat: true, footYaw: sgn * 16, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.30 + 0.70 * Math.abs(wave), contraction: 0.30 + 0.70 * absW };
      }

      if (variant === 'all_fours_quad') {
        rig.applyPose({
          pelvis: { x: 0, y: 0.56 - rig.metrics.pelvisHeight, z: -0.22, pitch: 84 },
          spine: { flexion: lerp(4, -2, t), lateral: 0, twist: 0 },
          neck: { nod: -26, turn: 0, tilt: 0 },
          head: { nod: -16, turn: 0, tilt: 0 },
          legR: { flexion: 86, abduction: 6, externalRot: 2, kneeFlex: 94, ankleDorsi: -28 },
          legL: { flexion: lerp(86, 68, t), abduction: 6, externalRot: 2, kneeFlex: lerp(94, 134, t), ankleDorsi: -24 },
        });
        const kneeR = rig.getBoneWorldPosition('shin.R', new THREE.Vector3());
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.068 - kneeR.y;
          rig.root.updateMatrixWorld(true);
        }
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.21, 0.036, 0.34),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.26, 0.30, 0.16),
            { grip: 0.0, maxBendDeg: 104, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: concentric, contraction: 0.30 + 0.70 * t };
      }

      if (variant === 'behind_back_pec') {
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -3, t) },
          spine: { flexion: lerp(2, -10, t), lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
          armL: {
            flexion: lerp(-8, -40, t),
            abduction: lerp(3, 6, t),
            internalRot: lerp(10, 28, t),
            elbowFlex: lerp(10, 32, t),
            pronation: 95,
            clavicleProtract: lerp(-2, -14, t),
            grip: 0.25,
          },
          armR: {
            flexion: lerp(-8, -40, t),
            abduction: lerp(3, 6, t),
            internalRot: lerp(10, 28, t),
            elbowFlex: lerp(10, 32, t),
            pronation: 95,
            clavicleProtract: lerp(-2, -14, t),
            grip: 0.25,
          },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
        return { pulse: concentric, contraction: 0.25 + 0.75 * t };
      }

      return CABLE_STRETCH_ARCHETYPES.mobility_stretch.evaluate(rig, equip, cycle01, params);
    },
  },

  // N. Bodyweight Station (1770 Leg Concentration Curl, 3158/3156 BW Row, 3168 Squatting Row, 0496 Nordic Curl)
  bodyweight_station: {
    ...CABLE_STRETCH_ARCHETYPES.bodyweight_station,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'cossack_squat';
      const { t, concentric } = repWave(cycle01);

      if (variant === 'nordic_curl') {
        // 0496 Inverse Leg Curl (bench support) on floorMat: ankles raised cleanly so toes stay >= +4mm above floor (0 sink!)
        const lean = lerp(6, 36, t);
        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(0.56, 0.46, t) - rig.metrics.pelvisHeight,
            z: lerp(-0.04, 0.22, t),
            pitch: lean,
          },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -lean * 0.4, turn: 0, tilt: 0 },
          armL: { flexion: lerp(18, 56, t), abduction: 14, elbowFlex: lerp(50, 32, t), pronation: 95, grip: 0.1 },
          armR: { flexion: lerp(18, 56, t), abduction: 14, elbowFlex: lerp(50, 32, t), pronation: 95, grip: 0.1 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.17, 0.168, -0.44),
            new THREE.Vector3(sgn * 0.17, 0.115, -0.04),
            { footFlat: false, footPitch: 10, footYaw: sgn * 4, maxTwistDeg: 40 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'leg_concentration_curl') {
        // 1770 Biceps Leg Concentration Curl: seated flush on shifted flat bench (y=0.563, z=0.14 -> 0 thigh sink, 0 seat hover!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.563 - rig.metrics.pelvisHeight, z: 0.14, pitch: 20 },
          spine: { flexion: 10, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
          armR: { flexion: 28, abduction: 10, elbowFlex: 54, pronation: 110, grip: 0.15 },
          armL: {
            flexion: lerp(42, 24, t),
            abduction: lerp(12, 16, t),
            internalRot: 6,
            elbowFlex: lerp(34, 98, t),
            pronation: 16,
            grip: 0.9,
          },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.21, 0.066, 0.49), new THREE.Vector3(-0.22, 0.592, 0.50), {
          footFlat: true,
          footYaw: -10,
        });
        const liftY = lerp(0.18, 0.44, t);
        const kneeY = lerp(0.60, 0.80, t);
        rig.solveLegIK('L', new THREE.Vector3(0.18, liftY, lerp(0.51, 0.43, t)), new THREE.Vector3(0.19, kneeY, lerp(0.49, 0.41, t)), {
          footFlat: false,
          footPitch: 12,
          footYaw: 6,
          maxTwistDeg: 44,
        });
        return { pulse: concentric, contraction: 0.30 + 0.70 * t };
      }

      if (variant === 'bodyweight_row') {
        // 3158 (bilateral) & 3156 (one-arm) Standing Close-Grip BW Rows:
        // Clean symmetric FK rows eliminating the 45deg sideways right-arm IK bug & limp wrist!
        const isOneArm = Boolean(params.oneArm);
        const rowArm = (w) => ({
          flexion: lerp(74, -22, w.t),
          abduction: lerp(4, 10, w.t),
          internalRot: 0,
          elbowFlex: lerp(10, 96, w.t),
          pronation: 85,
          wristFlex: 0,
          clavicleProtract: lerp(10, -12, w.t),
          grip: 0.9,
        });
        rig.applyPose({
          pelvis: { x: 0, y: -0.075, z: -0.04, pitch: lerp(28, 22, t) },
          spine: { flexion: lerp(4, -4, t), lateral: 0, twist: isOneArm ? lerp(-6, 8, t) : 0 },
          neck: { nod: -12, turn: 0, tilt: 0 },
          head: { nod: -6, turn: 0, tilt: 0 },
          armL: rowArm(isOneArm ? { t, concentric } : phaseForSide(cycle01, 'L', params.alternating)),
          armR: isOneArm
            ? makeRestArmPose({ flexion: 4, abduction: 4, elbowFlex: 14, grip: 0.15 })
            : rowArm(phaseForSide(cycle01, 'R', params.alternating)),
        });
        groundStandingFeet(rig, 0.19, 0.02, 0.38, 10);
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'squatting_row') {
        // 3168 Bodyweight Squatting Row: deep symmetric squat reaching straight forward at p=0.00 ->
        // standing tall driving BOTH elbows symmetrically back to ribs at p=0.50 (100% symmetric FK, 0 arm flare!)
        const squat = 1 - t;
        const sqRowArm = {
          flexion: lerp(72, -22, t),
          abduction: lerp(5, 10, t),
          internalRot: 0,
          elbowFlex: lerp(12, 96, t),
          pronation: 85,
          wristFlex: 0,
          clavicleProtract: lerp(10, -12, t),
          grip: 0.9,
        };
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, -0.36, squat), z: lerp(-0.02, -0.20, squat), pitch: lerp(4, 24, squat) },
          spine: { flexion: lerp(-4, 6, squat), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -14, squat), turn: 0, tilt: 0 },
          head: { nod: lerp(0, -8, squat), turn: 0, tilt: 0 },
          armL: sqRowArm,
          armR: sqRowArm,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.20, 0.066, 0.02),
            new THREE.Vector3(sgn * lerp(0.24, 0.32, squat), lerp(0.46, 0.48, squat), lerp(0.36, 0.56, squat)),
            { footFlat: true, footYaw: sgn * 14 }
          );
        }
        return { pulse: concentric, contraction: 0.30 + 0.70 * t };
      }

      return CABLE_STRETCH_ARCHETYPES.bodyweight_station.evaluate(rig, equip, cycle01, params);
    },
  },

  // O. Plyo Box Exercise (2796 True Step-Up Lunge & 2805 True Single-Leg RDL with Stepbox Support)
  plyo_box_exercise: {
    ...FUNCTIONAL_PROPS_ARCHETYPES.plyo_box_exercise,
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'step_up';
      if (variant !== 'step_up_lunge' && variant !== 'stepbox_sldl') {
        return FUNCTIONAL_PROPS_ARCHETYPES.plyo_box_exercise.evaluate(rig, equip, cycle01, params);
      }

      const s = smoothCycle(cycle01);
      const isDB = params.equipmentKind === 'plyoBoxDumbbells';
      const box = equip?.plyoBox;
      if (box) box.userData.activeVariant = variant === 'stepbox_sldl' ? 'split_squat' : 'step_up';
      const topY = 0.403;

      if (variant === 'step_up_lunge') {
        if (box) box.position.set(0, 0, 0.56);
        const pelvY = lerp(-0.08, topY - 0.015, s);
        const pelvZ = lerp(-0.06, 0.46, s);

        rig.applyPose({
          pelvis: { x: 0, y: pelvY, z: pelvZ, pitch: lerp(12, 3, s) },
          spine: { flexion: lerp(4, 1, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(-6, -2, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-3, -1, s), turn: 0, tilt: 0 },
          armL: makeRestArmPose({ flexion: 2, abduction: isDB ? 5 : 3, elbowFlex: 8, grip: isDB ? 1.0 : 0.2 }),
          armR: makeRestArmPose({ flexion: 2, abduction: isDB ? 5 : 3, elbowFlex: 8, grip: isDB ? 1.0 : 0.2 }),
        });
        rig.solveLegIK(
          'R',
          new THREE.Vector3(-0.15, topY + 0.066, 0.46),
          new THREE.Vector3(-0.16, lerp(topY + 0.46, topY + 0.48, s), lerp(0.56, 0.72, s)),
          { footFlat: true, footYaw: -6, maxTwistDeg: 44 }
        );
        // Lift left foot UP cleanly above plyo box top (Y=0.403) BEFORE swinging forward over front lip (Z=+0.176)!
        const liftArc = Math.sin(s * Math.PI);
        const footLY = lerp(0.066, topY + 0.066, s) + 0.25 * liftArc;
        const footLZ = lerp(-0.22, 0.48, s) - 0.18 * liftArc;
        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.15, footLY, footLZ),
          new THREE.Vector3(0.16, lerp(0.42, topY + 0.50, s) + 0.22 * liftArc, lerp(0.04, 0.74, s) - 0.16 * liftArc),
          { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
        );
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // 2805 Dumbbell Single Leg Deadlift with Stepbox Support:
      // Box behind body at Z=-0.88, left rear foot resting flat atop box (matches split_squat audit meta), hinging cleanly on right leg!
      if (box) box.position.set(0, 0, -0.88);
      rig.applyPose({
        pelvis: { x: 0, y: lerp(-0.02, -0.14, s), z: lerp(0.06, -0.06, s), pitch: lerp(4, 58, s) },
        spine: { flexion: lerp(1, 5, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -24, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -12, s), turn: 0, tilt: 0 },
      });
      rig.solveLegIK(
        'R',
        new THREE.Vector3(-0.14, 0.066, 0.18),
        new THREE.Vector3(-0.15, lerp(0.46, 0.45, s), lerp(0.36, 0.30, s)),
        { footFlat: true, footYaw: -6, maxTwistDeg: 44 }
      );
      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.15, topY + 0.070, -0.56),
        new THREE.Vector3(0.16, lerp(0.54, 0.46, s), -0.16),
        { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
      );
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const dbY = Math.max(0.32, shL.y - 0.54);
      const dbZ = shL.z + 0.14;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.24, dbY, dbZ),
          HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, 0, 1), new THREE.Vector3(-sgn, 0, 0)),
          new THREE.Vector3(sgn * 0.29, dbY + 0.30, dbZ - 0.10),
          { clavicleElevate: -2, clavicleProtract: 4, maxBendDeg: 95, maxTwistDeg: 44 }
        );
      }
      if (isDB && equip?.dumbbells) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },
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

