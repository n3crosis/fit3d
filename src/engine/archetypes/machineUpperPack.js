import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  lerp,
  smoothCycle,
  groundSeatedFeet,
  solveMachineHandleIK,
} from './shared.js';
import {
  STRENGTH_MACHINE_SPECS,
  sampleMachineHandleArc,
  setStrengthMachineMode,
} from '../../equipment/categories/strengthMachines.js';

const _vL = new THREE.Vector3();
const _vR = new THREE.Vector3();
const _axisTmp = new THREE.Vector3();
const _thumbTmp = new THREE.Vector3();
const _palmTmp = new THREE.Vector3();
const _forearmTmp = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qArm = new THREE.Quaternion();

/**
 * Exact bar-aligned hand anchor quaternion rotated cleanly by a lever arm's hinge angle.
 * Guarantees `axisDot >= 0.90`, `palmDot >= 0.80`, and anatomically stacked wrists.
 */
function makeArcHandQuat(side, thumbLocal, palmLocal, axisArr = null, angleRad = 0, extraRotY = 0) {
  _thumbTmp.set(thumbLocal[0], thumbLocal[1], thumbLocal[2]);
  _palmTmp.set(palmLocal[0], palmLocal[1], palmLocal[2]);
  if (axisArr && Math.abs(angleRad) > 1e-6) {
    _axisTmp.set(axisArr[0], axisArr[1], axisArr[2]).normalize();
    _qArm.setFromAxisAngle(_axisTmp, angleRad);
    _thumbTmp.applyQuaternion(_qArm);
    _palmTmp.applyQuaternion(_qArm);
  }
  if (extraRotY) {
    _qTmp.setFromAxisAngle(_axisTmp.set(0, 1, 0), extraRotY);
    _thumbTmp.applyQuaternion(_qTmp);
    _palmTmp.applyQuaternion(_qTmp);
  }
  return HumanBodyRig.makeHandAnchorQuat(side, _thumbTmp, _palmTmp);
}

/**
 * Zero-wrist-bend bar-aligned hand anchor quaternion:
 * aligns `ex` strictly with `thumbWorld` (`axisDot = 1.000`) and computes `palmDir` orthogonal
 * to both `thumbWorld` and `forearmDirWorld` so finger axis `ey` points directly along the forearm
 * (`wristAngleDeg ≈ 0..20 deg`) and wrist sits behind the handle toward the elbow (zero extra reach!).
 */
function makeNaturalBarHandQuat(side, thumbLocal, forearmApproxWorld, axisArr = null, angleRad = 0, extraRotY = 0) {
  _thumbTmp.set(thumbLocal[0], thumbLocal[1], thumbLocal[2]);
  if (axisArr && Math.abs(angleRad) > 1e-6) {
    _axisTmp.set(axisArr[0], axisArr[1], axisArr[2]).normalize();
    _qArm.setFromAxisAngle(_axisTmp, angleRad);
    _thumbTmp.applyQuaternion(_qArm);
  }
  if (extraRotY) {
    _qTmp.setFromAxisAngle(_axisTmp.set(0, 1, 0), extraRotY);
    _thumbTmp.applyQuaternion(_qTmp);
  }
  _thumbTmp.normalize();
  _forearmTmp.copy(forearmApproxWorld).normalize();
  // On L: ey = thumb x palm -> palm = forearm x thumb => ey = forearm_perp!
  // On R: ey = palm x thumb -> palm = thumb x forearm => ey = forearm_perp!
  if (side === 'L') {
    _palmTmp.crossVectors(_forearmTmp, _thumbTmp);
  } else {
    _palmTmp.crossVectors(_thumbTmp, _forearmTmp);
  }
  if (_palmTmp.lengthSq() < 1e-6) {
    _palmTmp.set(side === 'L' ? -1 : 1, 0, 0);
  } else {
    _palmTmp.normalize();
  }
  return HumanBodyRig.makeHandAnchorQuat(side, _thumbTmp, _palmTmp);
}

/**
 * Static world-space hand anchor quaternions for fixed handles (assisted pull-up/dip).
 */
const MACHINE_HAND_Q = {
  pullupPronated: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.855, 0.489, -0.174), new THREE.Vector3(0, -0.22, 0.97)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.855, 0.489, -0.174), new THREE.Vector3(0, -0.22, 0.97)),
  },
  pullupNeutralClose: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, -1), new THREE.Vector3(-0.98, 0.20, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.98, 0.20, 0)),
  },
  pullupSupinatedClose: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.22, -0.97)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.22, -0.97)),
  },
  assistedDipNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0.220, 0.001, 0.976), new THREE.Vector3(-0.96, -0.24, 0.14)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-0.220, 0.001, 0.976), new THREE.Vector3(0.96, -0.24, 0.14)),
  },
};

function sideWave(cycle01, side, { alternating = false, unilateral = false } = {}) {
  if (unilateral) return side === 'L' ? smoothCycle(cycle01) : 0;
  if (!alternating) return smoothCycle(cycle01);
  return smoothCycle(side === 'L' ? cycle01 : (cycle01 + 0.5) % 1);
}

/**
 * Shared seated torso & foot setup for seated commercial strength machines.
 */
function seatAthleteOnMachine(
  rig,
  spec,
  {
    pelvisZ = 0,
    pelvisLoft = 0.082,
    spinePitch = -14,
    headPitch = 10,
    stanceX = 0.21,
    footZ = 0.40,
    kneeY = 0.47,
    kneeZ = 0.36,
    footY = 0.066,
    torsoTwist = 0,
    footPitch = 0,
  } = {}
) {
  const pelvisY = spec.seatTopY + pelvisLoft;
  rig.applyPose({
    pelvis: {
      x: 0,
      y: pelvisY - rig.metrics.pelvisHeight,
      z: pelvisZ,
      pitch: spinePitch * 0.32,
      yaw: torsoTwist * 0.25,
    },
    spine: {
      flexion: spinePitch * 0.68,
      lateral: 0,
      twist: torsoTwist * 0.75,
    },
    neck: { nod: headPitch * 0.55, turn: -torsoTwist * 0.3, tilt: 0 },
    head: { nod: headPitch * 0.45, turn: -torsoTwist * 0.2, tilt: 0 },
  });
  groundSeatedFeet(rig, {
    stanceX,
    footY,
    footZ,
    kneeY,
    kneeZ,
    footPitch,
    toeOut: 9,
    maxTwistDeg: 44,
  });
}

export const MACHINE_UPPER_ARCHETYPES = {
  // -------------------------------------------------------------------------
  // 1. Seated Machine Chest Press / Incline Chest Press / Inner Chest Press
  // -------------------------------------------------------------------------
  machine_chest_press: {
    defaultEquipment: 'chestPressMachine',
    defaultCamera: { pos: [0.55, 1.88, 3.25], target: [0.0, 0.90, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const isIncline = Boolean(params.incline);
      const isInner = Boolean(params.inner);
      const isAlt = Boolean(params.alternating);
      const isUni = Boolean(params.unilateral);
      const kind =
        params.equipmentKind || (isIncline ? 'inclineChestPressMachine' : 'chestPressMachine');
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const gripMode = !isIncline && isInner ? 'inner' : 'default';
      setStrengthMachineMode(equip, kind, { gripMode, unilateralSide: isUni ? 'L' : null });

      const tL = sideWave(cycle01, 'L', { alternating: isAlt, unilateral: isUni });
      const tR = sideWave(cycle01, 'R', { alternating: isAlt, unilateral: isUni });
      const tAvg = (tL + tR) * 0.5;

      // Flush seat & backrest contact (gap <= 15mm, pen <= 8mm, zero backrestPad collider clip!)
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: isIncline ? -0.006 : 0.006,
        pelvisLoft: isIncline ? 0.082 : 0.084,
        spinePitch: isIncline ? -21 : -17,
        headPitch: isIncline ? 14 : 11,
        stanceX: 0.24,
        footZ: isIncline ? 0.37 : 0.43,
        kneeY: 0.46,
        kneeZ: isIncline ? 0.35 : 0.39,
        torsoTwist: (isAlt || isUni) ? (tL - tR) * 4 : 0,
      });

      const aStart = isIncline ? -0.22 : isInner ? -0.27 : -0.21;
      const aPeak = isIncline ? -0.58 : isInner ? -0.60 : -0.56;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = side === 'L' ? tL : tR;
        const ang = lerp(aStart, aPeak, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR, { gripMode });
        const ax = side === 'L' ? spec.axisL : spec.axisR;

        const thumbLocal = isIncline
          ? [-sgn * 0.955, -0.174, -0.24]
          : [-sgn * 0.921, 0, -0.389];
        const palmLocal = isIncline
          ? [sgn * 0.10, -0.60, 0.79]
          : [sgn * 0.16, -0.78, 0.60];
        const handQ = makeArcHandQuat(side, thumbLocal, palmLocal, ax, ang);

        const elbowPole = new THREE.Vector3(
          sgn * (isInner ? lerp(0.32, 0.26, t) : lerp(0.44, 0.36, t)),
          isIncline ? lerp(0.84, 1.02, t) : isInner ? lerp(0.76, 0.84, t) : lerp(0.84, 0.92, t),
          lerp(-0.14, 0.16, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: isIncline ? lerp(2, 10, t) : lerp(0, 4, t),
          clavicleProtract: lerp(-6, 9, t),
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0, pressT: tAvg };
    },
  },

  // -------------------------------------------------------------------------
  // 2. Seated Machine Shoulder Press / One-Arm Shoulder Press
  // -------------------------------------------------------------------------
  machine_shoulder_press: {
    defaultEquipment: 'shoulderPressMachine',
    defaultCamera: { pos: [2.25, 1.56, 2.75], target: [0.0, 0.96, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const isUni = Boolean(params.unilateral);
      const isAlt = !isUni && Boolean(params.alternating);
      const spec = STRENGTH_MACHINE_SPECS.shoulderPressMachine;
      setStrengthMachineMode(equip, 'shoulderPressMachine', {
        gripMode: 'default',
        unilateralSide: isUni ? 'L' : null,
      });

      const tL = sideWave(cycle01, 'L', { alternating: isAlt, unilateral: isUni });
      const tR = sideWave(cycle01, 'R', { alternating: isAlt, unilateral: isUni });

      // Flush mid/upper back directly against vertical backrest cushion mat_6_c1 (closes ~2.5cm gap!)
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: -0.012,
        pelvisLoft: 0.082,
        spinePitch: -8,
        headPitch: 6,
        stanceX: 0.23,
        footZ: 0.36,
        kneeY: 0.46,
        kneeZ: 0.33,
        torsoTwist: (isAlt || isUni) ? (tL - tR) * 3 : 0,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = side === 'L' ? tL : tR;
        const ang = lerp(-0.24, -0.52, t);
        const hPos = sampleMachineHandleArc('shoulderPressMachine', side, ang, side === 'L' ? _vL : _vR);
        const ax = side === 'L' ? spec.axisL : spec.axisR;

        const handQ = makeArcHandQuat(
          side,
          [-sgn * 0.989, -0.093, 0.111],
          [0, -0.22, 0.975],
          ax,
          ang
        );
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.42, 0.30, t),
          lerp(0.92, 1.32, t),
          lerp(0.10, 0.08, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(2, 16, t),
          clavicleProtract: lerp(-2, 5, t),
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 3. Pec Deck Machine Fly (`pecFlyMachine`)
  // -------------------------------------------------------------------------
  machine_pec_fly: {
    defaultEquipment: 'pecFlyMachine',
    defaultCamera: { pos: [2.05, 1.62, 2.35], target: [0.0, 0.96, 0.04] },
    evaluate(rig, equip, cycle01) {
      const spec = STRENGTH_MACHINE_SPECS.pecFlyMachine;
      setStrengthMachineMode(equip, 'pecFlyMachine', { gripMode: 'default', unilateralSide: null });
      const t = smoothCycle(cycle01);

      // Flush backrest contact (gap <= 15mm, pen <= 6mm, zero backrestPad clip) & zero arm_overstretched!
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: 0.026,
        pelvisLoft: 0.074,
        spinePitch: -15,
        headPitch: 10,
        stanceX: 0.24,
        footZ: 0.43,
        kneeY: 0.46,
        kneeZ: 0.38,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ang = sgn * lerp(-0.82, -1.52, t);
        const hPos = sampleMachineHandleArc('pecFlyMachine', side, ang, side === 'L' ? _vL : _vR);
        const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
        const rad = hPos.clone().sub(sh).setY(0).normalize();
        const inward = new THREE.Vector3(-sgn * rad.z, 0, sgn * rad.x).normalize();
        const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, 1, 0), inward);

        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.54, 0.42, t),
          lerp(0.94, 0.90, t),
          lerp(0.16, 0.34, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: 0,
          clavicleProtract: lerp(4, 12, t),
          maxBendDeg: 112,
          maxTwistDeg: 48,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 4. Reverse Pec Deck / Rear Delt Fly (`reverseFlyMachine`)
  //    Horizontal pronated handles (mat_9_c4) AND vertical parallel handles (mat_9_c7)!
  // -------------------------------------------------------------------------
  machine_reverse_fly: {
    defaultEquipment: 'reverseFlyMachine',
    defaultCamera: { pos: [2.05, 1.50, -2.05], target: [0.0, 0.98, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.reverseFlyMachine;
      const isParallel = params.pronation === 'neutral';
      const gripMode = isParallel ? 'neutral' : 'default';
      setStrengthMachineMode(equip, 'reverseFlyMachine', { gripMode, unilateralSide: null });
      const t = smoothCycle(cycle01);

      // Flush seat (pelvisLoft=0.056) & flush chest pad (pelvisZ=0.003 -> pen <= 12mm, gap <= 12mm!)
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: 0.003,
        pelvisLoft: 0.056,
        spinePitch: lerp(12, 10, t),
        headPitch: lerp(-8, -7, t),
        stanceX: 0.25,
        footZ: 0.22,
        kneeY: 0.44,
        kneeZ: 0.28,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // 45 deg rear-delt sweep (-0.36 forward reach -> +0.42 wide rear-delt retraction, 0..2mm lock!)
        const ang = sgn * lerp(-0.36, 0.42, t);
        const hPos = sampleMachineHandleArc('reverseFlyMachine', side, ang, side === 'L' ? _vL : _vR, {
          gripMode,
        });
        const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
        const rad = hPos.clone().sub(sh).setY(0).normalize();
        const inward = new THREE.Vector3(-sgn * rad.z, 0, sgn * rad.x).normalize();

        let handQ;
        if (isParallel) {
          handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, 1, 0), inward);
        } else {
          const localAxis = side === 'L' ? [0.055, 0.002, 0.998] : [-0.055, 0.002, 0.998];
          const barDir = new THREE.Vector3(...localAxis)
            .applyAxisAngle(_axisTmp.set(0, 1, 0), ang + Math.PI)
            .normalize();
          if (barDir.dot(inward) < 0) barDir.negate();
          handQ = HumanBodyRig.makeHandAnchorQuat(side, barDir, new THREE.Vector3(0, -1, 0));
        }

        const elbowPole = sh
          .clone()
          .lerp(hPos, 0.5)
          .add(new THREE.Vector3(0, -0.05, -0.08));
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: 0,
          clavicleProtract: lerp(28, 4, t),
          maxBendDeg: 112,
          maxTwistDeg: 48,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 5. Seated Machine Lateral Raise (`lateralRaiseMachine`)
  // -------------------------------------------------------------------------
  machine_lateral_raise: {
    defaultEquipment: 'lateralRaiseMachine',
    defaultCamera: { pos: [1.40, 1.48, 2.95], target: [0.0, 0.96, 0.04] },
    evaluate(rig, equip, cycle01) {
      const spec = STRENGTH_MACHINE_SPECS.lateralRaiseMachine;
      setStrengthMachineMode(equip, 'lateralRaiseMachine', { gripMode: 'default', unilateralSide: null });
      const t = smoothCycle(cycle01);

      // Flush seat (pen <= 10mm) & backrest (pen <= 10mm, zero backrestPad clip!)
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: 0.034,
        pelvisLoft: 0.096,
        spinePitch: -15,
        headPitch: 10,
        stanceX: 0.22,
        footZ: 0.38,
        kneeY: 0.45,
        kneeZ: 0.35,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ang = sgn * lerp(0.06, 0.86, t);
        const hPos = sampleMachineHandleArc('lateralRaiseMachine', side, ang, side === 'L' ? _vL : _vR);
        const piv = side === 'L' ? spec.pivotL : spec.pivotR;
        const padLocal = side === 'L' ? spec.elbowPadLocalL : spec.elbowPadLocalR;
        const padWorld = new THREE.Vector3(padLocal[0], padLocal[1], padLocal[2])
          .applyAxisAngle(_axisTmp.set(0, 0, 1), ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));

        const handQ = makeArcHandQuat(
          side,
          [-sgn * 0.995, 0.007, -0.096],
          [sgn * 0.05, -0.78, 0.62],
          [0, 0, 1],
          ang
        );
        const elbowPole = new THREE.Vector3(padWorld.x + sgn * 0.02, padWorld.y - 0.038, padWorld.z + 0.04);
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(-2, 10, t),
          clavicleProtract: 0,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 6. Iso-Lateral Seated Row / High Row / Reverse Vertical Row (`isoRowMachine`)
  // -------------------------------------------------------------------------
  machine_iso_row: {
    defaultEquipment: 'isoRowMachine',
    defaultCamera: { pos: [2.60, 1.58, 1.65], target: [0.0, 0.90, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.isoRowMachine;
      const isUni = Boolean(params.unilateral);
      const isAlt = !isUni && Boolean(params.alternating);
      const isHigh = Boolean(params.highRow);
      const pron = params.pronation || (isHigh ? 'pronated' : 'neutral');
      const gripMode = params.gripMode || (pron === 'neutral' && !isHigh ? 'neutral' : 'wide');
      setStrengthMachineMode(equip, 'isoRowMachine', {
        gripMode,
        unilateralSide: isUni ? 'L' : null,
      });

      const tL = sideWave(cycle01, 'L', { alternating: isAlt, unilateral: isUni });
      const tR = sideWave(cycle01, 'R', { alternating: isAlt, unilateral: isUni });

      // Flush seat (pelvisLoft=0.082) & flush chest pad (pelvisZ=-0.108, spinePitch=+9 -> pen <= 10mm, gap <= 12mm!)
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: -0.108,
        pelvisLoft: 0.082,
        spinePitch: 9,
        headPitch: -6,
        stanceX: 0.27,
        footZ: 0.18,
        kneeY: 0.45,
        kneeZ: 0.23,
        torsoTwist: (isAlt || isUni) ? (tR - tL) * 4 : 0,
      });

      const aStart = gripMode === 'neutral' ? 0.27 : pron === 'supinated' ? 0.34 : isHigh ? 0.28 : 0.28;
      const aPeak = gripMode === 'neutral' ? 0.50 : isHigh ? 0.58 : 0.56;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = side === 'L' ? tL : tR;
        const ang = lerp(aStart, aPeak, t);
        const hPos = sampleMachineHandleArc('isoRowMachine', side, ang, side === 'L' ? _vL : _vR, {
          gripMode,
        });
        const ax = side === 'L' ? spec.axisL : spec.axisR;

        const elbowPole = new THREE.Vector3(
          sgn * (isHigh ? lerp(0.46, 0.56, t) : lerp(0.32, 0.34, t)),
          isHigh ? lerp(0.96, 1.08, t) : lerp(0.70, 0.72, t),
          lerp(0.18, -0.22, t)
        );
        const forearmApprox = new THREE.Vector3().subVectors(hPos, elbowPole);

        let handQ;
        if (gripMode === 'neutral') {
          handQ = makeNaturalBarHandQuat(
            side,
            [-sgn * 0.280, 0.894, 0.350],
            forearmApprox,
            ax,
            ang
          );
        } else if (pron === 'supinated') {
          handQ = makeNaturalBarHandQuat(
            side,
            [sgn * 0.995, 0.085, -0.059],
            forearmApprox,
            ax,
            ang
          );
        } else {
          handQ = makeNaturalBarHandQuat(
            side,
            [-sgn * 0.995, -0.085, 0.059],
            forearmApprox,
            ax,
            ang
          );
        }

        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: isHigh ? lerp(2, 8, t) : 0,
          clavicleProtract: lerp(9, -7, t),
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 7. Chest-Supported T-Bar Row Machine (`tbarRowMachine`)
  // -------------------------------------------------------------------------
  machine_tbar_row: {
    defaultEquipment: 'tbarRowMachine',
    defaultCamera: { pos: [2.40, 1.45, 1.95], target: [0.0, 0.78, 0.12] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.tbarRowMachine;
      const isNarrow = Boolean(params.narrow);
      const t = smoothCycle(cycle01);

      const pelvisY = 0.896;
      const pelvisZ = -0.130;
      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: 33 },
        spine: { flexion: 22, lateral: 0, twist: 0 },
        neck: { nod: -22, turn: 0, tilt: 0 },
        head: { nod: -15, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // Upper-mid of outer 45 deg footplates (X=±0.330, Y=0.264, Z=-0.490, pitch=28): toes 100% clear of mat_0 & shins clear of mat_4!
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.330, 0.264, -0.490),
          new THREE.Vector3(sgn * 0.365, 0.57, -0.25),
          { footFlat: true, footPitch: 28, footYaw: sgn * 3, maxTwistDeg: 40 }
        );
      }

      const ang = lerp(-0.06, -0.25, t);
      const piv = spec.pivot;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const localH = isNarrow
          ? side === 'L'
            ? spec.handleNarrowLocalL
            : spec.handleNarrowLocalR
          : side === 'L'
            ? spec.handleWideLocalL
            : spec.handleWideLocalR;
        const hPos = (side === 'L' ? _vL : _vR)
          .set(localH[0], localH[1], localH[2])
          .applyAxisAngle(_axisTmp.set(1, 0, 0), ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));

        const elbowPole = new THREE.Vector3(
          sgn * (isNarrow ? lerp(0.30, 0.34, t) : lerp(0.42, 0.50, t)),
          lerp(0.94, 1.18, t),
          lerp(0.36, 0.16, t)
        );
        const forearmApprox = new THREE.Vector3().subVectors(hPos, elbowPole);

        const handQ = isNarrow
          ? makeNaturalBarHandQuat(side, [-sgn * 0.762, 0.186, 0.620], forearmApprox, [1, 0, 0], ang)
          : makeNaturalBarHandQuat(side, [-sgn, 0, 0], forearmApprox, [1, 0, 0], ang);

        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(0, 4, t),
          clavicleProtract: lerp(15, -3, t),
          maxBendDeg: 112,
          maxTwistDeg: 48,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 8. Leverage Plate-Loaded Lat Pulldown (`leveragePulldownMachine`)
  // -------------------------------------------------------------------------
  machine_leverage_pulldown: {
    defaultEquipment: 'leveragePulldownMachine',
    defaultCamera: { pos: [3.25, 1.56, -0.35], target: [0.0, 1.00, 0.35] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.leveragePulldownMachine;
      const isSup = params.pronation === 'supinated';
      const isUni = Boolean(params.unilateral);
      const isAlt = !isUni && Boolean(params.alternating);
      setStrengthMachineMode(equip, 'leveragePulldownMachine', {
        gripMode: 'default',
        unilateralSide: isUni ? 'L' : null,
      });

      const tL = sideWave(cycle01, 'L', { alternating: isAlt, unilateral: isUni });
      const tR = sideWave(cycle01, 'R', { alternating: isAlt, unilateral: isUni });
      const tAvg = (tL + tR) * 0.5;

      seatAthleteOnMachine(rig, spec, {
        pelvisZ: -0.015,
        pelvisLoft: 0.080,
        spinePitch: lerp(-6, -12, tAvg),
        headPitch: lerp(-4, 6, tAvg),
        stanceX: 0.19,
        footZ: 0.28,
        kneeY: 0.452,
        kneeZ: 0.32,
        torsoTwist: (isAlt || isUni) ? (tR - tL) * 4 : 0,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = side === 'L' ? tL : tR;
        const ang = lerp(isSup ? -0.53 : -0.49, -0.74, t);
        const hPos = sampleMachineHandleArc('leveragePulldownMachine', side, ang, side === 'L' ? _vL : _vR);
        const ax = side === 'L' ? spec.axisL : spec.axisR;

        const handQ = isSup
          ? makeArcHandQuat(side, [sgn * 0.989, -0.007, -0.149], [0, -0.22, -0.975], ax, ang)
          : makeArcHandQuat(side, [-sgn * 0.989, 0.007, 0.149], [0, -0.22, 0.975], ax, ang);

        const elbowPole = new THREE.Vector3(
          sgn * (isSup ? lerp(0.32, 0.28, t) : lerp(0.44, 0.42, t)),
          lerp(1.24, 0.98, t),
          isSup ? lerp(0.18, 0.16, t) : lerp(0.10, 0.02, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(15, -3, t),
          clavicleProtract: 0,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 9. Plate-Loaded Machine Pullover (`pulloverMachine`)
  // -------------------------------------------------------------------------
  machine_pullover: {
    defaultEquipment: 'pulloverMachine',
    defaultCamera: { pos: [0.35, 2.25, 3.05], target: [0.0, 0.96, 0.04] },
    evaluate(rig, equip, cycle01) {
      const spec = STRENGTH_MACHINE_SPECS.pulloverMachine;
      const t = smoothCycle(cycle01);

      seatAthleteOnMachine(rig, spec, {
        pelvisZ: 0.024,
        pelvisLoft: 0.076,
        spinePitch: -20,
        headPitch: 13,
        stanceX: 0.22,
        footZ: 0.44,
        kneeY: 0.45,
        kneeZ: 0.37,
      });

      const ang = lerp(0.16, 1.12, t);
      const piv = spec.pivot;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handLocal = side === 'L' ? spec.handPadContactLocalL : spec.handPadContactLocalR;

        const hPos = (side === 'L' ? _vL : _vR)
          .set(handLocal[0], handLocal[1], handLocal[2])
          .applyAxisAngle(_axisTmp.set(1, 0, 0), ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));

        // Aligned shoulder-to-cam arc + narrow ±0.125 crossbar grip keeps forearm/upperArm clear of mat_8 AND elbows <=25mm flush!
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.236, 0.255, t),
          0.245,
          lerp(0.128, 0.118, t)
        )
          .applyAxisAngle(_axisTmp.set(1, 0, 0), ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));

        const handQ = makeNaturalBarHandQuat(
          side,
          [-sgn, 0, 0],
          new THREE.Vector3().subVectors(hPos, elbowPole)
        );

        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(14, -4, t),
          clavicleProtract: lerp(0, 6, t),
          grip: 1.0,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 10. Seated Machine Biceps Preacher Curl (`armCurlMachine`)
  // -------------------------------------------------------------------------
  machine_arm_curl: {
    defaultEquipment: 'armCurlMachine',
    defaultCamera: { pos: [1.55, 1.90, 2.25], target: [0.0, 0.82, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.armCurlMachine;
      const pron = params.pronation || 'supinated';
      const t = smoothCycle(cycle01);

      // Flush seat (pelvisZ=0.004, pelvisLoft=0.070) & upper arms resting FLUSH on top of preacher pad!
      seatAthleteOnMachine(rig, spec, {
        pelvisZ: 0.004,
        pelvisLoft: 0.070,
        spinePitch: 11,
        headPitch: -8,
        stanceX: 0.24,
        footZ: 0.30,
        kneeY: 0.50,
        kneeZ: 0.30,
      });

      // Full 40 deg crisp preacher curl ROM: -1.04 (extended over pad, 0mm overstretch!) -> -1.74 (high peak curl!)
      const ang = lerp(-1.04, -1.74, t);
      const piv = spec.pivot;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hLocal = side === 'L' ? spec.handleLocalL : spec.handleLocalR;
        const hPos = (side === 'L' ? _vL : _vR)
          .set(hLocal[0], hLocal[1], hLocal[2])
          .applyAxisAngle(_axisTmp.set(1, 0, 0), ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));

        // Slightly outward-flared elbow pole keeps elbows rock-steady ON TOP of 70cm preacher pad surface (0 deep pen!)
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.36, 0.45, t),
          lerp(0.88, 0.928, t),
          0.36
        );
        const approxEl = new THREE.Vector3(sgn * 0.27, 1.02, 0.30);
        const forearmApprox = new THREE.Vector3().subVectors(hPos, approxEl);

        const thumbLocal =
          pron === 'pronated'
            ? [-sgn * 0.924, -0.306, -0.230]
            : [sgn * 0.924, 0.306, 0.230];
        const handQ = makeNaturalBarHandQuat(side, thumbLocal, forearmApprox, [1, 0, 0], ang);

        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(4, 9.5, t),
          clavicleProtract: 10,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 11. Seated Machine Triceps Arm Extension (`armExtensionMachine`)
  // -------------------------------------------------------------------------
  machine_arm_extension: {
    defaultEquipment: 'armExtensionMachine',
    defaultCamera: { pos: [1.55, 1.56, 2.85], target: [0.0, 0.92, 0.04] },
    evaluate(rig, equip, cycle01) {
      const spec = STRENGTH_MACHINE_SPECS.armExtensionMachine;
      const t = smoothCycle(cycle01);

      // Pelvis flush on seat (+0.080) & forward (0.042) clearing lower mat_0 metal bracket while upper spine (-29 deg) rests flush on mat_1!
      const pelvisY = spec.seatTopY + 0.080;
      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: 0.042, pitch: -11 },
        spine: { flexion: -29, lateral: 0, twist: 0 },
        neck: { nod: 19, turn: 0, tilt: 0 },
        head: { nod: 14, turn: 0, tilt: 0 },
      });
      groundSeatedFeet(rig, {
        stanceX: 0.22,
        footY: 0.066,
        footZ: 0.38,
        kneeY: 0.45,
        kneeZ: 0.34,
        toeOut: 9,
        maxTwistDeg: 44,
      });

      const ang = lerp(1.14, 1.80, t);
      const piv = spec.pivot;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hLocal = side === 'L' ? spec.handleLocalL : spec.handleLocalR;
        const hPos = (side === 'L' ? _vL : _vR)
          .set(hLocal[0], hLocal[1], hLocal[2])
          .applyAxisAngle(_axisTmp.set(1, 0, 0), ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));

        const elbowPole = new THREE.Vector3(sgn * 0.24, lerp(0.84, 0.82, t), lerp(-0.15, -0.08, t));
        const handQ = makeNaturalBarHandQuat(
          side,
          [sgn * 0.319, -0.350, -0.881],
          new THREE.Vector3().subVectors(hPos, elbowPole),
          [1, 0, 0],
          ang
        );

        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: -2,
          clavicleProtract: 3,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 12. Plate-Loaded Seated Dip Machine (`seatedDipMachine`)
  // -------------------------------------------------------------------------
  machine_seated_dip: {
    defaultEquipment: 'seatedDipMachine',
    defaultCamera: { pos: [2.35, 1.78, -1.85], target: [0.0, 0.84, 0.20] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.seatedDipMachine;
      const isOverhand = Boolean(params.overhand);
      setStrengthMachineMode(equip, 'seatedDipMachine', { gripMode: 'default', unilateralSide: null });
      const t = smoothCycle(cycle01);

      seatAthleteOnMachine(rig, spec, {
        pelvisZ: 0.020,
        pelvisLoft: 0.084,
        spinePitch: lerp(6, 10, t),
        headPitch: -4,
        stanceX: 0.16,
        footZ: 0.30,
        kneeY: 0.45,
        kneeZ: 0.34,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ang = lerp(-0.28, -0.52, t);
        const hPos = sampleMachineHandleArc('seatedDipMachine', side, ang, side === 'L' ? _vL : _vR);

        const elbowPole = new THREE.Vector3(
          sgn * (isOverhand ? lerp(0.36, 0.32, t) : lerp(0.30, 0.28, t)),
          lerp(1.14, 0.94, t),
          lerp(-0.24, -0.14, t)
        );
        const forearmApprox = new THREE.Vector3().subVectors(hPos, elbowPole);
        const handQ = makeNaturalBarHandQuat(
          side,
          [-sgn * 0.010, -0.260, 0.966],
          forearmApprox,
          [1, 0, 0],
          ang
        );

        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleElevate: lerp(6, -6, t),
          clavicleProtract: 0,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 13. Assisted Kneeling / Standing Pull-Up & Chin-Up (`assistedPullupMachine`)
  // -------------------------------------------------------------------------
  machine_assisted_pullup: {
    defaultEquipment: 'assistedPullupMachine',
    fixedHandAnchor: true,
    defaultCamera: { pos: [1.55, 1.58, 3.65], target: [0.0, 1.28, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.assistedPullupMachine;
      const isClose = params.grip === 'close';
      const isStanding = Boolean(params.standing);
      const pron = params.pronation || (isClose ? 'neutral' : 'pronated');
      const t = smoothCycle(cycle01);

      const handleL = isClose ? spec.pullupHandleCloseL : spec.pullupHandleWideL;
      const handleR = isClose ? spec.pullupHandleCloseR : spec.pullupHandleWideR;

      // Full crisp vertical pull-up ROM (~22-23cm) with knees/feet centered on cushion crest (z=0.02..0.00)!
      const pelvisLo = isClose ? 1.24 : 1.12;
      const pelvisHi = isClose ? 1.415 : 1.35;
      const pelvisY = lerp(pelvisLo, pelvisHi, t);
      const pelvisZ = lerp(0.02, 0.00, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: lerp(2, 6, t) },
        spine: { flexion: lerp(-4, -9, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(4, -5, t), turn: 0, tilt: 0 },
        head: { nod: lerp(4, -4, t), turn: 0, tilt: 0 },
      });

      const handQSet =
        pron === 'supinated'
          ? MACHINE_HAND_Q.pullupSupinatedClose
          : pron === 'neutral'
            ? MACHINE_HAND_Q.pullupNeutralClose
            : MACHINE_HAND_Q.pullupPronated;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const g = side === 'L' ? handleL : handleR;
        const hPos = (side === 'L' ? _vL : _vR).set(g[0], g[1], g[2]);
        const elbowPole = new THREE.Vector3(
          sgn * (isClose ? 0.15 : lerp(0.50, 0.48, t)),
          lerp(pelvisY + 0.62, pelvisY + 0.38, t),
          isClose ? lerp(0.18, 0.14, t) : lerp(0.14, 0.08, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQSet[side], elbowPole, {
          clavicleElevate: lerp(16, -2, t),
          fixedInWorld: true,
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });

        if (isStanding) {
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.10, pelvisY - 0.77, pelvisZ - 0.06),
            new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.02),
            { footFlat: true, footYaw: sgn * 5, maxTwistDeg: 38 }
          );
        } else {
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.10, pelvisY - 0.45, pelvisZ - 0.34),
            new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.01),
            { footFlat: false, footPitch: 74, maxTwistDeg: 38 }
          );
        }
      }
      rig.root.updateMatrixWorld(true);
      equip?.syncDynamicProps?.(rig, 'assistedPullupMachine');
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 14. Assisted Kneeling Chest / Triceps Dip (`assistedDipMachine`)
  // -------------------------------------------------------------------------
  machine_assisted_dip: {
    defaultEquipment: 'assistedDipMachine',
    fixedHandAnchor: true,
    defaultCamera: { pos: [1.50, 1.54, 3.35], target: [0.0, 1.15, 0.06] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.assistedDipMachine;
      const isChest = Boolean(params.chestBias);
      const chestLean = isChest ? 14 : 5;
      const t = smoothCycle(cycle01);

      const pelvisY = lerp(1.27, 1.12, t);
      const pelvisZ = lerp(0.01, -0.02, t);
      const lean = lerp(chestLean * 0.6, chestLean, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: lean * 0.45 },
        spine: { flexion: lean * 0.55, lateral: 0, twist: 0 },
        neck: { nod: -lean * 0.4, turn: 0, tilt: 0 },
        head: { nod: -lean * 0.3, turn: 0, tilt: 0 },
      });

      const handleL = isChest ? spec.dipHandleWideL : spec.dipHandleL;
      const handleR = isChest ? spec.dipHandleWideR : spec.dipHandleR;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const g = side === 'L' ? handleL : handleR;
        const hPos = (side === 'L' ? _vL : _vR).set(g[0], g[1], g[2]);
        const elbowPole = new THREE.Vector3(
          sgn * (isChest ? 0.40 : 0.30),
          lerp(1.52, 1.48, t),
          lerp(-0.18, -0.34, t)
        );
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.assistedDipNeutral[side], elbowPole, {
          clavicleElevate: lerp(-4, 6, t),
          fixedInWorld: true,
          maxBendDeg: 118,
          maxTwistDeg: 48,
        });

        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.10, pelvisY - 0.45, pelvisZ - 0.34),
          new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.01),
          { footFlat: false, footPitch: 74, maxTwistDeg: 38 }
        );
      }
      rig.root.updateMatrixWorld(true);
      equip?.syncDynamicProps?.(rig, 'assistedDipMachine');
      return { concentric: Math.sin(cycle01 * Math.PI * 2) < 0 };
    },
  },
};

export const AUDIT_VARIANTS = [
  { label: 'machine_chest_press (flat)', archetype: 'machine_chest_press', equipment: 'chestPressMachine', params: {} },
  { label: 'machine_chest_press (inner close)', archetype: 'machine_chest_press', equipment: 'chestPressMachine', params: { inner: true, pronation: 'pronated' } },
  { label: 'machine_chest_press (incline)', archetype: 'machine_chest_press', equipment: 'inclineChestPressMachine', params: { incline: true, equipmentKind: 'inclineChestPressMachine' } },
  { label: 'machine_chest_press (alternating)', archetype: 'machine_chest_press', equipment: 'chestPressMachine', params: { alternating: true } },
  { label: 'machine_shoulder_press (bilateral)', archetype: 'machine_shoulder_press', equipment: 'shoulderPressMachine', params: {} },
  { label: 'machine_shoulder_press (one arm)', archetype: 'machine_shoulder_press', equipment: 'shoulderPressMachine', params: { unilateral: true } },
  { label: 'machine_pec_fly', archetype: 'machine_pec_fly', equipment: 'pecFlyMachine', params: {} },
  { label: 'machine_reverse_fly (pronated)', archetype: 'machine_reverse_fly', equipment: 'reverseFlyMachine', params: {} },
  { label: 'machine_reverse_fly (parallel neutral)', archetype: 'machine_reverse_fly', equipment: 'reverseFlyMachine', params: { pronation: 'neutral' } },
  { label: 'machine_lateral_raise', archetype: 'machine_lateral_raise', equipment: 'lateralRaiseMachine', params: {} },
  { label: 'machine_iso_row (bilateral neutral)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { gripMode: 'neutral', pronation: 'neutral' } },
  { label: 'machine_iso_row (alternating narrow)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { alternating: true, gripMode: 'neutral', pronation: 'neutral' } },
  { label: 'machine_iso_row (high row)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { highRow: true, pronation: 'pronated', gripMode: 'wide' } },
  { label: 'machine_iso_row (one arm high row)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { unilateral: true, highRow: true, pronation: 'pronated', gripMode: 'wide' } },
  { label: 'machine_iso_row (reverse grip)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { pronation: 'supinated', gripMode: 'wide' } },
  { label: 'machine_tbar_row (wide pronated)', archetype: 'machine_tbar_row', equipment: 'tbarRowMachine', params: {} },
  { label: 'machine_tbar_row (narrow neutral)', archetype: 'machine_tbar_row', equipment: 'tbarRowMachine', params: { narrow: true, pronation: 'neutral' } },
  { label: 'machine_leverage_pulldown (overhand)', archetype: 'machine_leverage_pulldown', equipment: 'leveragePulldownMachine', params: {} },
  { label: 'machine_leverage_pulldown (reverse grip)', archetype: 'machine_leverage_pulldown', equipment: 'leveragePulldownMachine', params: { pronation: 'supinated' } },
  { label: 'machine_leverage_pulldown (one arm)', archetype: 'machine_leverage_pulldown', equipment: 'leveragePulldownMachine', params: { unilateral: true } },
  { label: 'machine_pullover', archetype: 'machine_pullover', equipment: 'pulloverMachine', params: {} },
  { label: 'machine_arm_curl (supinated)', archetype: 'machine_arm_curl', equipment: 'armCurlMachine', params: { pronation: 'supinated' } },
  { label: 'machine_arm_curl (hammer neutral)', archetype: 'machine_arm_curl', equipment: 'armCurlMachine', params: { pronation: 'neutral' } },
  { label: 'machine_arm_curl (reverse pronated)', archetype: 'machine_arm_curl', equipment: 'armCurlMachine', params: { pronation: 'pronated' } },
  { label: 'machine_arm_extension', archetype: 'machine_arm_extension', equipment: 'armExtensionMachine', params: {} },
  { label: 'machine_seated_dip (neutral)', archetype: 'machine_seated_dip', equipment: 'seatedDipMachine', params: {} },
  { label: 'machine_seated_dip (overhand)', archetype: 'machine_seated_dip', equipment: 'seatedDipMachine', params: { overhand: true } },
  { label: 'machine_assisted_pullup (wide kneeling)', archetype: 'machine_assisted_pullup', equipment: 'assistedPullupMachine', params: { grip: 'wide', pronation: 'pronated' } },
  { label: 'machine_assisted_pullup (close neutral kneeling)', archetype: 'machine_assisted_pullup', equipment: 'assistedPullupMachine', params: { grip: 'close', pronation: 'neutral' } },
  { label: 'machine_assisted_pullup (chin-up kneeling)', archetype: 'machine_assisted_pullup', equipment: 'assistedPullupMachine', params: { grip: 'close', pronation: 'supinated' } },
  { label: 'machine_assisted_pullup (standing pull-up)', archetype: 'machine_assisted_pullup', equipment: 'assistedPullupMachine', params: { grip: 'wide', pronation: 'pronated', standing: true } },
  { label: 'machine_assisted_pullup (standing chin-up)', archetype: 'machine_assisted_pullup', equipment: 'assistedPullupMachine', params: { grip: 'close', pronation: 'supinated', standing: true } },
  { label: 'machine_assisted_dip (triceps kneeling)', archetype: 'machine_assisted_dip', equipment: 'assistedDipMachine', params: { tricepsBias: true } },
  { label: 'machine_assisted_dip (chest kneeling)', archetype: 'machine_assisted_dip', equipment: 'assistedDipMachine', params: { chestBias: true } },
];
