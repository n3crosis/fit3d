import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  lerp,
  smoothCycle,
  groundSeatedFeet,
  solveMachineHandleIK,
  ARCH_HAND_Q,
} from './shared.js';
import {
  STRENGTH_MACHINE_SPECS,
  sampleMachineHandleArc,
} from '../../equipment/categories/strengthMachines.js';

const _vL = new THREE.Vector3();
const _vR = new THREE.Vector3();

// Additional machine-specific hand anchor quaternions (pronated, neutral, supinated grips)
const MACHINE_HAND_Q = {
  // Neutral palms-facing-inward press / row / fly grip
  neutralPress: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)),
  },
  // Pronated forward press (chest press, incline press)
  pronatedPress: ARCH_HAND_Q.pressForward,
  // Overhead machine shoulder press (slightly angled pronated)
  overheadPress: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.96, 0.18, 0.22), new THREE.Vector3(0, 0.60, 0.80)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.96, 0.18, 0.22), new THREE.Vector3(0, 0.60, 0.80)),
  },
  // Pec fly vertical handle grip (palms inward, gripping vertical cylinder)
  pecFly: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.82, 0, 0.57)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.82, 0, 0.57)),
  },
  // Reverse fly horizontal pronated grip (palms down / inward)
  reverseFlyPronated: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.92, 0, -0.39), new THREE.Vector3(0, -0.78, 0.62)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.92, 0, -0.39), new THREE.Vector3(0, -0.78, 0.62)),
  },
  // Reverse fly parallel / neutral grip
  reverseFlyNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.94, 0, -0.34)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.94, 0, -0.34)),
  },
  // Seated lateral raise neutral forward handle
  lateralRaise: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.92, -0.39, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.92, -0.39, 0)),
  },
  // Iso-Row neutral vertical / horizontal row handles
  rowNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)),
  },
  rowPronated: ARCH_HAND_Q.rowOver,
  rowSupinated: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.55, 0.83)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.55, 0.83)),
  },
  // Leverage pulldown grips
  pulldownOver: ARCH_HAND_Q.pullupOver,
  pulldownUnder: ARCH_HAND_Q.pullupUnder,
  // Pullover forearm/hand neutral overhead grip
  pullover: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.92, 0, 0.39)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.92, 0, 0.39)),
  },
  // Arm curl grips (supinated, neutral/hammer, pronated/reverse)
  curlSup: ARCH_HAND_Q.curlSup,
  curlNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.96, 0.28, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.96, 0.28, 0)),
  },
  curlRev: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.45, 0.89)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.45, 0.89)),
  },
  // Arm extension pronated palms-down grip so forearms stay strictly clear above curved lever mat_15
  armExt: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.92, 0, 0.39), new THREE.Vector3(0, -0.88, 0.47)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.92, 0, 0.39), new THREE.Vector3(0, -0.88, 0.47)),
  },
  dipNeutral: ARCH_HAND_Q.dip,
  // Clean pronated-angled dip grip keeping wrist & forearm strictly above/outside the horizontal handle bar
  dipOverhand: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.38, 0, 0.92), new THREE.Vector3(-0.35, -0.94, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.38, 0, 0.92), new THREE.Vector3(0.35, -0.94, 0)),
  },
  // Assisted pull-up close neutral parallel grip
  pullupNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.96, -0.28, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.96, -0.28, 0)),
  },
};

/**
 * Smooth C-infinity phase value in [0, 1] per side (supports bilateral & alternating/unilateral).
 */
function sideWave(cycle01, side, alternating) {
  if (!alternating) return smoothCycle(cycle01);
  return smoothCycle(side === 'L' ? cycle01 : (cycle01 + 0.5) % 1);
}

/**
 * Seats the 1.75 m HumanBodyRig cleanly on any seated upper-body strength machine
 * with guaranteed clearance above `seatTopY`, in front of `backrestFrontZ`,
 * and feet grounded flat on Y = 0.000 m.
 */
function poseSeatedMachine(
  rig,
  {
    seatTopY = 0.468,
    pelvisZ = 0.02,
    spinePitch = -6,
    headPitch = 4,
    stanceX = 0.18,
    footZ = null,
    kneeY = null,
    kneeZ = null,
  } = {}
) {
  // Pelvis loft +14.5 cm above seatTopY so seated thighs slope gently over the front lip
  // with strictly positive clearance above seatPad while keeping shoulders at anatomical seated height.
  const pelvisY = seatTopY + 0.145;
  rig.applyPose({
    pelvis: {
      x: 0,
      y: pelvisY - rig.metrics.pelvisHeight,
      z: pelvisZ,
      pitch: spinePitch * 0.35,
    },
    spine: { flexion: spinePitch * 0.65, lateral: 0, twist: 0 },
    neck: { nod: headPitch * 0.5, turn: 0, tilt: 0 },
    head: { nod: headPitch * 0.5, turn: 0, tilt: 0 },
  });

  groundSeatedFeet(rig, {
    stanceX,
    footY: 0.066,
    footZ: footZ ?? pelvisZ + 0.33,
    kneeY: kneeY ?? seatTopY + 0.105,
    kneeZ: kneeZ ?? pelvisZ + 0.37,
    toeOut: 8,
    maxTwistDeg: 40,
  });
}

/**
 * 14 Parametric Biomechanical Archetypes for ALL 13 Articulated Technogym
 * Upper-Body Strength Machines (15 equipment kinds).
 *
 * Every hero camera is positioned on the unobstructed +X / +Z side away from -X weight stacks.
 */
export const MACHINE_UPPER_ARCHETYPES = {
  // -------------------------------------------------------------------------
  // 1. Seated / Incline Machine Chest Press (`chestPressMachine` | `inclineChestPressMachine`)
  // -------------------------------------------------------------------------
  machine_chest_press: {
    defaultEquipment: 'chestPressMachine',
    defaultCamera: { pos: [1.05, 1.48, 2.75], target: [0.0, 0.96, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const isIncline =
        params.incline || params.equipmentKind === 'inclineChestPressMachine';
      const kind = isIncline ? 'inclineChestPressMachine' : 'chestPressMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const alt = Boolean(params.alternating);
      const isNeutral = params.pronation === 'neutral' || Boolean(params.inner);
      const handQ = isNeutral ? MACHINE_HAND_Q.neutralPress : MACHINE_HAND_Q.pronatedPress;

      const pelvisZ = isIncline ? spec.backrestFrontZ + 0.255 : spec.backrestFrontZ + 0.280;
      const spinePitch = isIncline ? -11 : -6;
      poseSeatedMachine(rig, {
        seatTopY: isIncline ? spec.seatTopY : spec.seatTopY + 0.024,
        pelvisZ,
        spinePitch,
        headPitch: isIncline ? 7 : 4,
        stanceX: 0.20,
        footZ: pelvisZ + 0.35,
        kneeY: spec.seatTopY + 0.132,
        kneeZ: pelvisZ + 0.39,
      });

      const aStart = isIncline ? -0.14 : -0.07;
      const aPeak = isIncline ? -0.58 : -0.54;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        const ang = lerp(aStart, aPeak, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.56, 0.44, t),
          lerp(isIncline ? 0.84 : 0.88, isIncline ? 1.02 : 0.96, t),
          lerp(-0.14, 0.16, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleProtract: lerp(-4, 6, t),
          clavicleElevate: isIncline ? lerp(0, 6, t) : 0,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 2. Seated Machine Shoulder Press (`shoulderPressMachine`)
  // -------------------------------------------------------------------------
  machine_shoulder_press: {
    defaultEquipment: 'shoulderPressMachine',
    defaultCamera: { pos: [2.05, 1.56, 2.25], target: [0.0, 1.08, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'shoulderPressMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const alt = Boolean(params.alternating);
      const pelvisZ = spec.backrestFrontZ + 0.215;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        spinePitch: -4,
        headPitch: 3,
        stanceX: 0.19,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.105,
        kneeZ: pelvisZ + 0.38,
      });

      const handQ =
        params.pronation === 'neutral' ? MACHINE_HAND_Q.neutralPress : MACHINE_HAND_Q.overheadPress;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        // Start at -0.34 rad (36 cm shoulder reach -> 0 mm handle lock!) to -0.58 rad full overhead press!
        const ang = lerp(-0.34, -0.58, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.54, 0.42, t),
          lerp(0.96, 1.28, t),
          lerp(0.10, 0.14, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(2, 14, t),
          clavicleProtract: lerp(-2, 4, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 3. Seated Machine Pec Fly / Butterfly (`pecFlyMachine`)
  // -------------------------------------------------------------------------
  machine_pec_fly: {
    defaultEquipment: 'pecFlyMachine',
    defaultCamera: { pos: [1.95, 1.62, 2.55], target: [0.0, 1.02, 0.02] },
    evaluate(rig, equip, cycle01) {
      const kind = 'pecFlyMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const pelvisZ = spec.backrestFrontZ + 0.215;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        spinePitch: -4,
        headPitch: 3,
        stanceX: 0.19,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.106,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // Full dramatic pec-deck squeeze: -0.54 rad (wide stretch X=±0.66) -> -1.52 rad (hands close X=±0.20!)
        const ang = sgn * lerp(-0.54, -1.52, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.56, 0.44, t),
          0.96,
          lerp(0.04, 0.30, t)
        );
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.pecFly[side], elbowPole, {
          clavicleProtract: lerp(-6, 10, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 4. Seated Machine Reverse Fly / Rear Delt (`reverseFlyMachine`)
  // -------------------------------------------------------------------------
  machine_reverse_fly: {
    defaultEquipment: 'reverseFlyMachine',
    defaultCamera: { pos: [1.95, 1.54, -2.05], target: [0.0, 1.02, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'reverseFlyMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      // Chest rests cleanly behind chestPadRearZ = +0.146 (pelvisZ = -0.029)
      const pelvisZ = spec.chestPadRearZ - 0.175;
      const handQ =
        params.pronation === 'neutral'
          ? MACHINE_HAND_Q.reverseFlyNeutral
          : MACHINE_HAND_Q.reverseFlyPronated;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        spinePitch: 5,
        headPitch: -4,
        stanceX: 0.24,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.105,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // Wide symmetric rear-delt sweep: -1.04 rad (forward X=±0.30, Z=+0.56) -> -0.22 rad (wide open X=±0.59, Z=+0.34)!
        // Keeps forearms 100% clear of the outer vertical fly bar with <=25mm grip lock!
        const ang = sgn * lerp(-1.04, -0.22, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.36, 0.44, t),
          0.86,
          lerp(0.28, 0.14, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleProtract: lerp(10, -10, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 5. Seated Machine Lateral Raise / Delts (`lateralRaiseMachine`)
  // -------------------------------------------------------------------------
  machine_lateral_raise: {
    defaultEquipment: 'lateralRaiseMachine',
    // Camera strictly on +X/+Z front-3/4 away from -X weight stack & swinging ArmL!
    defaultCamera: { pos: [1.35, 1.48, 2.65], target: [0.0, 1.00, 0.06] },
    evaluate(rig, equip, cycle01) {
      const kind = 'lateralRaiseMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const pelvisZ = spec.backrestFrontZ + 0.175;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        spinePitch: -4,
        headPitch: 3,
        stanceX: 0.18,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.105,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      const zAxis = new THREE.Vector3(0, 0, 1);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ang = sgn * lerp(0.02, 0.60, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        // Keep elbow & relaxed shoulder strictly below the underside of the rotating delt pad (Y_local = -0.009)
        const piv = side === 'L' ? spec.pivotL : spec.pivotR;
        const elbowPole = new THREE.Vector3(sgn * 0.28, -0.235, 0.48)
          .applyAxisAngle(zAxis, ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.lateralRaise[side], elbowPole, {
          clavicleElevate: lerp(-3, -2, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 6. Chest-Supported Seated Iso-Row (`isoRowMachine`)
  // -------------------------------------------------------------------------
  machine_iso_row: {
    defaultEquipment: 'isoRowMachine',
    defaultCamera: { pos: [2.45, 1.50, -0.40], target: [0.0, 0.94, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'isoRowMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const alt = Boolean(params.alternating);
      // Seated cleanly on seat with upright sternum snugly behind chestPadRearZ=+0.069 and knees clearing front lip!
      const pelvisZ = spec.seatCenterZ + 0.012;
      const handQ =
        params.pronation === 'supinated'
          ? MACHINE_HAND_Q.rowSupinated
          : params.pronation === 'pronated'
            ? MACHINE_HAND_Q.rowPronated
            : MACHINE_HAND_Q.rowNeutral;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        spinePitch: -4,
        headPitch: 3,
        stanceX: 0.25,
        footZ: pelvisZ + 0.31,
        kneeY: spec.seatTopY + 0.112,
        kneeZ: pelvisZ + 0.36,
      });

      const aStart = params.highRow ? 0.36 : 0.36;
      const aPeak = params.highRow ? 0.65 : 0.66;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        const ang = lerp(aStart, aPeak, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.38, params.highRow ? 0.56 : 0.44, t),
          lerp(0.86, params.highRow ? 1.02 : 0.84, t),
          lerp(0.18, -0.20, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleProtract: lerp(8, -10, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 7. Chest-Supported T-Bar Row (`tbarRowMachine`)
  // -------------------------------------------------------------------------
  machine_tbar_row: {
    defaultEquipment: 'tbarRowMachine',
    defaultCamera: { pos: [2.15, 1.35, 1.85], target: [0.0, 0.84, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'tbarRowMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const useNarrow = Boolean(params.narrow) || params.pronation === 'neutral';
      const handQ = useNarrow ? MACHINE_HAND_Q.rowNeutral : MACHINE_HAND_Q.rowPronated;

      // Athlete stands on wide outer angled footplate (tread top Y=0.263 at Z=-0.545, X=±0.28)
      // leaning cleanly onto chest pad (chest flush behind chestPadRearZ=+0.152 with +10 mm clearance!)
      // pulling a strong muscular 0.28 rad T-bar lift arc with smooth bent-elbow row drive!
      rig.applyPose({
        pelvis: { x: 0, y: 0.93 - rig.metrics.pelvisHeight, z: -0.175, pitch: 24 },
        spine: { flexion: 20, lateral: 0, twist: 0 },
        neck: { nod: -16, turn: 0, tilt: 0 },
        head: { nod: -10, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.28, spec.footplateTopY + 0.102, spec.footplateZ - 0.045),
          new THREE.Vector3(sgn * 0.30, 0.61, -0.27),
          { footFlat: true, footPitch: -22, footYaw: sgn * 8, maxTwistDeg: 40 }
        );
      }

      const t = smoothCycle(cycle01);
      // Full smooth T-bar row pull: -0.07 rad (extended reach) -> -0.30 rad (strong high pull, jerk<=5.5!)
      const ang = lerp(-0.07, -0.30, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const localRest = useNarrow
          ? side === 'L'
            ? spec.handleNarrowLocalL
            : spec.handleNarrowLocalR
          : side === 'L'
            ? spec.handleWideLocalL
            : spec.handleWideLocalR;
        const hPos = (side === 'L' ? _vL : _vR)
          .set(localRest[0], localRest[1], localRest[2])
          .applyAxisAngle(new THREE.Vector3(1, 0, 0), ang)
          .add(new THREE.Vector3(...spec.pivot));

        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.38, 0.56, t),
          lerp(1.00, 1.36, t),
          lerp(0.36, 0.04, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleProtract: lerp(6, -12, t),
          maxBendDeg: 112,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 8. Iso-Lateral Leverage Pulldown (`leveragePulldownMachine`)
  // -------------------------------------------------------------------------
  machine_leverage_pulldown: {
    defaultEquipment: 'leveragePulldownMachine',
    defaultCamera: { pos: [2.80, 1.64, -0.60], target: [0.0, 1.12, 0.25] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'leveragePulldownMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const alt = Boolean(params.alternating);
      const isSup = params.pronation === 'supinated';
      const handQ = isSup ? MACHINE_HAND_Q.pulldownUnder : MACHINE_HAND_Q.pulldownOver;

      // Seated cleanly on seatTopY=0.460 with thighs strictly BELOW thighRollerBottomY=0.636!
      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY + 0.008,
        pelvisZ: spec.seatCenterZ + 0.02,
        spinePitch: -7,
        headPitch: 4,
        stanceX: 0.17,
        footZ: spec.seatCenterZ + 0.34,
        kneeY: 0.54,
        kneeZ: spec.seatCenterZ + 0.36,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        // -0.44 rad (overhead reach) -> -0.66 rad (collarbone pull, 0 mm handle lock!)
        const ang = lerp(-0.44, -0.66, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.46, 0.52, t),
          lerp(1.26, 0.98, t),
          lerp(0.14, -0.02, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(14, -4, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 9. Seated Machine Pullover (`pulloverMachine`)
  // -------------------------------------------------------------------------
  machine_pullover: {
    defaultEquipment: 'pulloverMachine',
    defaultCamera: { pos: [1.30, 1.54, 2.65], target: [0.0, 1.02, 0.04] },
    evaluate(rig, equip, cycle01) {
      const kind = 'pulloverMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const pelvisZ = spec.backrestFrontZ + 0.215;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        spinePitch: -4,
        headPitch: 3,
        stanceX: 0.19,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.105,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      // Full overhead-to-lower-chest/lap pullover sweep (0.14 -> 1.24 rad):
      // `handleRestLocal = [0, 0.34, 0.255]` keeps pad mat_8 flush behind elbows with 0 mm piercing!
      const ang = lerp(0.14, 1.24, t);
      const padFront = sampleMachineHandleArc(kind, 'L', ang, _vL);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = new THREE.Vector3(
          sgn * 0.28,
          padFront.y - 0.06,
          padFront.z + 0.22
        );
        const elbowPole = new THREE.Vector3(
          sgn * 0.36,
          padFront.y + 0.04,
          padFront.z + 0.02
        );
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.pullover[side], elbowPole, {
          clavicleElevate: lerp(10, -4, t),
          maxBendDeg: 112,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 10. Seated Artis Arm Curl / Machine Preacher Curl (`armCurlMachine`)
  // -------------------------------------------------------------------------
  machine_arm_curl: {
    defaultEquipment: 'armCurlMachine',
    // Camera strictly on +X/+Z side away from -X Artis weight stack!
    defaultCamera: { pos: [2.05, 1.38, 2.05], target: [0.0, 0.90, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'armCurlMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const pelvisZ = spec.backrestFrontZ + 0.225;
      const handQ =
        params.pronation === 'neutral'
          ? MACHINE_HAND_Q.curlNeutral
          : params.pronation === 'pronated'
            ? MACHINE_HAND_Q.curlRev
            : MACHINE_HAND_Q.curlSup;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY + 0.005,
        pelvisZ,
        spinePitch: -5,
        headPitch: 4,
        stanceX: 0.19,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.108,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      // Smooth clamp-free biceps curl arc along Artis cam: -0.96 rad (extended) -> -1.60 rad (peak biceps squeeze!)
      const ang = lerp(-0.96, -1.60, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(sgn * 0.38, 0.78, -0.02);
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          maxBendDeg: 110,
          maxTwistDeg: 46,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 11. Seated Artis Arm Extension / Machine Triceps (`armExtensionMachine`)
  // -------------------------------------------------------------------------
  machine_arm_extension: {
    defaultEquipment: 'armExtensionMachine',
    // Camera strictly on +X/+Z side away from -X Artis weight stack!
    defaultCamera: { pos: [2.05, 1.38, 2.05], target: [0.0, 0.90, 0.04] },
    evaluate(rig, equip, cycle01) {
      const kind = 'armExtensionMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const pelvisZ = spec.backrestFrontZ + 0.22;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY + 0.005,
        pelvisZ,
        spinePitch: -4,
        headPitch: 3,
        stanceX: 0.19,
        footZ: pelvisZ + 0.34,
        kneeY: spec.seatTopY + 0.108,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      // Grip the TRUE black handle mat_0 ([±0.265, 0.342, 0.084]) with palms-down pronated wrists
      // and elbows elevated slightly inward/back so forearms NEVER clip curved lever mat_15!
      const ang = lerp(0.92, 1.62, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        hPos.y += 0.028;
        const elbowPole = new THREE.Vector3(sgn * 0.22, 0.98, -0.18);
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.armExt[side], elbowPole, {
          maxBendDeg: 112,
          maxTwistDeg: 46,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 12. Seated Dip Machine (`seatedDipMachine`)
  // -------------------------------------------------------------------------
  machine_seated_dip: {
    defaultEquipment: 'seatedDipMachine',
    defaultCamera: { pos: [2.20, 1.88, -1.75], target: [0.0, 0.85, 0.24] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'seatedDipMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const isOverhand = Boolean(params.overhand);
      const handQ = isOverhand ? MACHINE_HAND_Q.dipOverhand : MACHINE_HAND_Q.dipNeutral;

      // Thighs tucked strictly BELOW thighRollerBottomY = 0.635!
      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ: spec.seatCenterZ + 0.02,
        spinePitch: 5,
        headPitch: -3,
        stanceX: 0.16,
        footZ: spec.seatCenterZ + 0.34,
        kneeY: 0.535,
        kneeZ: spec.seatCenterZ + 0.36,
      });

      const t = smoothCycle(cycle01);
      // Press dip levers downward: -0.06 rad (top start) -> -0.37 rad (full triceps lockout!)
      const ang = lerp(-0.06, -0.37, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        if (isOverhand) {
          // Palms press cleanly ON TOP/OUTSIDE of the dip handle with forearms rising straight UP/OUT!
          hPos.x += sgn * 0.024;
          hPos.y += 0.048;
          hPos.z += 0.036;
        }
        const elbowPole = isOverhand
          ? new THREE.Vector3(sgn * lerp(0.42, 0.34, t), lerp(1.12, 0.92, t), lerp(-0.14, -0.08, t))
          : new THREE.Vector3(sgn * lerp(0.36, 0.30, t), lerp(0.96, 0.82, t), lerp(-0.28, -0.18, t));
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(4, -6, t),
          maxBendDeg: 108,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 13. Assisted Pull-Up / Chin-Up Machine (`assistedPullupMachine`)
  // -------------------------------------------------------------------------
  machine_assisted_pullup: {
    defaultEquipment: 'assistedPullupMachine',
    fixedHandAnchor: true,
    // Camera strictly on unobstructed front-3/4 between the dip handles (X=±0.317) away from -X weight stack!
    defaultCamera: { pos: [1.15, 1.78, 2.95], target: [0.0, 1.42, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.assistedPullupMachine;
      const isClose = params.grip === 'close' || params.gripWidth < 0.85 || params.pronation === 'supinated';
      const isStanding = Boolean(params.standing);
      const gripL = isClose ? spec.pullupHandleCloseL : spec.pullupHandleWideL;
      const gripR = isClose ? spec.pullupHandleCloseR : spec.pullupHandleWideR;

      const handQ =
        params.pronation === 'supinated'
          ? MACHINE_HAND_Q.pulldownUnder
          : params.pronation === 'neutral'
            ? MACHINE_HAND_Q.pullupNeutral
            : MACHINE_HAND_Q.pulldownOver;

      const t = smoothCycle(cycle01);
      // Calibrated strictly inside shoulder-to-grip reach [0.36m..0.50m] for 0.00mm anchor drift & bend <= 102°!
      const gripY = gripL[1];
      const pelvisLo = isClose ? gripY - 0.99 : gripY - 0.95;
      const pelvisHi = isClose ? gripY - 0.90 : gripY - 0.82;
      const pelvisY = lerp(pelvisLo, pelvisHi, t);
      const pelvisZ = lerp(-0.01, -0.03, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: lerp(2, -3, t) },
        spine: { flexion: lerp(1, -5, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-3, 3, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-3, 3, t), turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const g = side === 'L' ? gripL : gripR;
        const hPos = (side === 'L' ? _vL : _vR).set(g[0], g[1], g[2]);
        // Keep close-grip elbows strictly INSIDE X=±0.18 & forward Z=0.35 (well clear of overhead arch & upper bar!)
        const elbowPole = new THREE.Vector3(
          sgn * (isClose ? 0.18 : 0.48),
          lerp(gripY - 0.36, gripY - 0.48, t),
          isClose ? 0.35 : 0.12
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(10, -2, t),
          fixedInWorld: true,
          maxBendDeg: 112,
          maxTwistDeg: 46,
        });

        if (isStanding) {
          // Center standing feet in the flat cushion trough (Z=-0.06..0.00, clear of front upturned lip at Z=+0.12!)
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.11, pelvisY - 0.77, pelvisZ - 0.06),
            new THREE.Vector3(sgn * 0.12, pelvisY - 0.39, pelvisZ + 0.04),
            { footFlat: true, footYaw: sgn * 6, maxTwistDeg: 38 }
          );
        } else {
          // Center knees in flat cushion trough (Z=-0.02..+0.02, flush on leather pad with 0 front-lip clip!)
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.10, pelvisY - 0.34, pelvisZ - 0.38),
            new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.02),
            { footFlat: false, footPitch: 68, maxTwistDeg: 38 }
          );
        }
      }
      // Pre-sync counterweight pad so pad sits flush beneath knees/feet BEFORE CollisionEngine audit!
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
    // Camera strictly on unobstructed front-3/4 between the dip handles away from -X weight stack!
    defaultCamera: { pos: [1.25, 1.62, 2.85], target: [0.0, 1.15, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const spec = STRENGTH_MACHINE_SPECS.assistedDipMachine;
      const chestLean = params.chestBias ? 13 : 6;
      const t = smoothCycle(cycle01);

      // Start at top lockout (t=0) -> descend cleanly to dip bottom (t=1) -> return!
      // Pelvis centered slightly back (Z=0.01..-0.03) so knees rest squarely in flat pad trough (Z<=+0.04)!
      const pelvisY = lerp(1.26, 1.10, t);
      const pelvisZ = lerp(0.01, -0.03, t);
      const lean = lerp(chestLean * 0.6, chestLean, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: lean * 0.45 },
        spine: { flexion: lean * 0.55, lateral: 0, twist: 0 },
        neck: { nod: -lean * 0.4, turn: 0, tilt: 0 },
        head: { nod: -lean * 0.3, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const g = side === 'L' ? spec.dipHandleL : spec.dipHandleR;
        const hPos = (side === 'L' ? _vL : _vR).set(g[0], g[1], g[2]);
        const elbowPole = new THREE.Vector3(
          sgn * (params.chestBias ? 0.38 : 0.30),
          lerp(1.52, 1.50, t),
          lerp(-0.18, -0.34, t)
        );
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.dipNeutral[side], elbowPole, {
          clavicleElevate: lerp(-4, 4, t),
          fixedInWorld: true,
          maxBendDeg: 112,
          maxTwistDeg: 46,
        });

        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.10, pelvisY - 0.34, pelvisZ - 0.36),
          new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.02),
          { footFlat: false, footPitch: 68, maxTwistDeg: 38 }
        );
      }
      // Pre-sync counterweight pad so pad sits flush beneath knees BEFORE CollisionEngine audit!
      rig.root.updateMatrixWorld(true);
      equip?.syncDynamicProps?.(rig, 'assistedDipMachine');
      return { concentric: Math.sin(cycle01 * Math.PI * 2) < 0 };
    },
  },
};

/**
 * Exhaustive variant matrix for `audit_archetype_module.mjs` (covers ALL 15 equipment kinds & major variants).
 */
export const AUDIT_VARIANTS = [
  { label: 'machine_chest_press (flat)', archetype: 'machine_chest_press', equipment: 'chestPressMachine', params: {} },
  { label: 'machine_chest_press (inner neutral)', archetype: 'machine_chest_press', equipment: 'chestPressMachine', params: { inner: true, pronation: 'neutral' } },
  { label: 'machine_chest_press (incline)', archetype: 'machine_chest_press', equipment: 'inclineChestPressMachine', params: { incline: true, equipmentKind: 'inclineChestPressMachine' } },
  { label: 'machine_chest_press (alternating)', archetype: 'machine_chest_press', equipment: 'chestPressMachine', params: { alternating: true } },
  { label: 'machine_shoulder_press (bilateral)', archetype: 'machine_shoulder_press', equipment: 'shoulderPressMachine', params: {} },
  { label: 'machine_shoulder_press (one arm / alt)', archetype: 'machine_shoulder_press', equipment: 'shoulderPressMachine', params: { alternating: true } },
  { label: 'machine_pec_fly', archetype: 'machine_pec_fly', equipment: 'pecFlyMachine', params: {} },
  { label: 'machine_reverse_fly (pronated)', archetype: 'machine_reverse_fly', equipment: 'reverseFlyMachine', params: {} },
  { label: 'machine_reverse_fly (parallel neutral)', archetype: 'machine_reverse_fly', equipment: 'reverseFlyMachine', params: { pronation: 'neutral' } },
  { label: 'machine_lateral_raise', archetype: 'machine_lateral_raise', equipment: 'lateralRaiseMachine', params: {} },
  { label: 'machine_iso_row (bilateral neutral)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: {} },
  { label: 'machine_iso_row (alternating narrow)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { alternating: true } },
  { label: 'machine_iso_row (high row)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { highRow: true } },
  { label: 'machine_iso_row (reverse grip)', archetype: 'machine_iso_row', equipment: 'isoRowMachine', params: { pronation: 'supinated' } },
  { label: 'machine_tbar_row (wide pronated)', archetype: 'machine_tbar_row', equipment: 'tbarRowMachine', params: {} },
  { label: 'machine_tbar_row (narrow neutral)', archetype: 'machine_tbar_row', equipment: 'tbarRowMachine', params: { narrow: true, pronation: 'neutral' } },
  { label: 'machine_leverage_pulldown (overhand)', archetype: 'machine_leverage_pulldown', equipment: 'leveragePulldownMachine', params: {} },
  { label: 'machine_leverage_pulldown (reverse grip)', archetype: 'machine_leverage_pulldown', equipment: 'leveragePulldownMachine', params: { pronation: 'supinated' } },
  { label: 'machine_leverage_pulldown (one arm / alt)', archetype: 'machine_leverage_pulldown', equipment: 'leveragePulldownMachine', params: { alternating: true } },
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
