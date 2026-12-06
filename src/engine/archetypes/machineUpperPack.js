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
  // Seated lateral raise neutral inward grip peg (thumb pointing back/inward along forearm)
  lateralRaise: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.70, 0.71)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.70, 0.71)),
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
  // Pullover forearm/hand grip: fingers UP (+Y) along mat_8, palms against pad (-Z) so wrists sit +36mm in front of mat_8!
  pullover: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1)),
  },
  // Arm curl grips (supinated, neutral/hammer, pronated/reverse)
  curlSup: ARCH_HAND_Q.curlSup,
  curlNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.96, 0.28, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.96, 0.28, 0)),
  },
  curlRev: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.96, 0.28)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.96, 0.28)),
  },
  // Arm extension neutral palms-inward grip perpendicular to cylindrical rubber grip (clear of outer shaft mat_2!)
  armExt: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.96, 0.28), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0.96, 0.28), new THREE.Vector3(1, 0, 0)),
  },
  dipNeutral: ARCH_HAND_Q.dip,
  // Clean pronated-angled dip grip wrapping squarely onto the silver dip handle mat_0
  dipOverhand: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.25, 0, 0.97), new THREE.Vector3(-0.42, -0.91, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.25, 0, 0.97), new THREE.Vector3(0.42, -0.91, 0)),
  },
  // Assisted pull-up close neutral parallel grip (fingers pointing UP +Y so wrists stay cleanly below bar!)
  pullupNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, -1), new THREE.Vector3(-0.96, 0.28, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.96, 0.28, 0)),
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
 * Seats the 1.75 m HumanBodyRig FLUSH on any calibrated seated upper-body strength machine
 * (`seatTopY ≈ 0.402..0.417 m`), with pelvis capsule bottom resting ~10 mm above `seatTopY`
 * (zero air hover, zero cushion sink) and feet grounded flat on Y = 0.000 m.
 */
function poseSeatedMachine(
  rig,
  {
    seatTopY = 0.415,
    pelvisZ = 0.02,
    pelvisLoft = 0.095,
    spinePitch = -6,
    headPitch = 4,
    stanceX = 0.18,
    footZ = null,
    kneeY = null,
    kneeZ = null,
  } = {}
) {
  const pelvisY = seatTopY + pelvisLoft;
  rig.applyPose({
    pelvis: {
      x: 0,
      y: pelvisY - rig.metrics.pelvisHeight,
      z: pelvisZ,
      pitch: spinePitch * 0.38,
    },
    spine: { flexion: spinePitch * 0.62, lateral: 0, twist: 0 },
    neck: { nod: headPitch * 0.5, turn: 0, tilt: 0 },
    head: { nod: headPitch * 0.5, turn: 0, tilt: 0 },
  });

  groundSeatedFeet(rig, {
    stanceX,
    footY: 0.066,
    footZ: footZ ?? pelvisZ + 0.35,
    kneeY: kneeY ?? seatTopY + 0.055,
    kneeZ: kneeZ ?? pelvisZ + 0.39,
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

      // Seated FLUSH in sloped seat bucket + reclined FLUSH against sloped backrest!
      const pelvisZ = isIncline ? 0.015 : 0.015;
      const spinePitch = isIncline ? -16 : -17;
      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: isIncline ? 0.098 : 0.092,
        spinePitch,
        headPitch: isIncline ? 11 : 12,
        stanceX: 0.20,
        footZ: pelvisZ + 0.38,
        kneeZ: pelvisZ + 0.42,
      });

      const aStart = isIncline ? -0.02 : -0.06;
      const aPeak = isIncline ? -0.56 : -0.56;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        const ang = lerp(aStart, aPeak, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.56, 0.44, t),
          lerp(isIncline ? 0.78 : 0.80, isIncline ? 0.96 : 0.90, t),
          lerp(-0.18, 0.14, t)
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
      // Seated flush in seat bucket with upper back resting flush against mat_6 (Z=-0.171)
      const pelvisZ = 0.01;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.092,
        spinePitch: -6,
        headPitch: 4,
        stanceX: 0.19,
        footZ: pelvisZ + 0.36,
        kneeZ: pelvisZ + 0.40,
      });

      const handQ =
        params.pronation === 'neutral' ? MACHINE_HAND_Q.neutralPress : MACHINE_HAND_Q.overheadPress;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        // Full 32 cm overhead press arc (-0.22 rad start -> -0.56 rad overhead lockout, 0 mm grip lock!)
        const ang = lerp(-0.22, -0.56, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.54, 0.42, t),
          lerp(0.88, 1.24, t),
          lerp(0.10, 0.12, t)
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
  // 3. Seated Machine Pec Fly / Butterfly (`pecFlyMachine` — strict 1:1 scale = 1.0!)
  // -------------------------------------------------------------------------
  machine_pec_fly: {
    defaultEquipment: 'pecFlyMachine',
    defaultCamera: { pos: [1.35, 1.56, 2.75], target: [0.0, 1.00, 0.02] },
    evaluate(rig, equip, cycle01) {
      const kind = 'pecFlyMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      // Seated flush in rear bucket (Y=0.388) with back reclined FLUSH against mat_7 backrest!
      const pelvisZ = 0.036;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.088,
        spinePitch: -13,
        headPitch: 9,
        stanceX: 0.19,
        footZ: pelvisZ + 0.36,
        kneeZ: pelvisZ + 0.40,
      });

      const t = smoothCycle(cycle01);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // Strict 1:1 scale pec-deck ROM cam notch (-0.76 rad wide stretch with ~21 deg soft elbow bend -> -1.52 rad close squeeze!)
        const ang = sgn * lerp(-0.76, -1.52, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.56, 0.44, t),
          0.90,
          lerp(0.02, 0.28, t)
        );
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.pecFly[side], elbowPole, {
          clavicleProtract: lerp(-3, 10, t),
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 4. Seated Machine Reverse Fly / Rear Delt (`reverseFlyMachine` — strict 1:1 scale = 1.0!)
  // -------------------------------------------------------------------------
  machine_reverse_fly: {
    defaultEquipment: 'reverseFlyMachine',
    defaultCamera: { pos: [1.95, 1.54, -2.05], target: [0.0, 1.02, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'reverseFlyMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      // Seated FLUSH in seat bucket (Y=0.388) leaning forward so sternum rests FLUSH against mat_7 chest pad (Z=+0.207)!
      const pelvisZ = 0.024;
      const isNeutral = params.pronation === 'neutral';

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.082,
        spinePitch: 17,
        headPitch: -12,
        stanceX: 0.24,
        footZ: pelvisZ + 0.34,
        kneeZ: pelvisZ + 0.38,
      });

      const t = smoothCycle(cycle01);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // Strict 1:1 scale horizontal reverse-fly sweep (-1.15 rad forward reach -> -0.35 rad wide rear-delt squeeze!)
        // Rotating hand anchor aligns wrists radially with the swinging horizontal grip pegs (<= 15 mm lock, 0 bar clip!).
        const ang = sgn * lerp(-1.15, -0.35, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
        const rad = hPos.clone().sub(sh).setY(0).normalize();
        const inward = new THREE.Vector3(-sgn * rad.z, 0, sgn * rad.x).normalize();
        const handQ = isNeutral
          ? HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, 1, 0), inward)
          : HumanBodyRig.makeHandAnchorQuat(side, inward, new THREE.Vector3(0, -1, 0));

        const elbowPole = sh
          .clone()
          .lerp(hPos, 0.5)
          .add(new THREE.Vector3(0, -0.05, -0.08));
        solveMachineHandleIK(rig, side, hPos, handQ, elbowPole, {
          clavicleProtract: lerp(15, 1, t),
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
      // Seated flush on lowered seatTopY=0.402m with back reclined flush against mat_0 (Z=-0.197 at Y=0.96)
      // so shoulders stay cleanly BELOW steel beams mat_2 (Y >= 1.091) while elbows press FLUSH under cushions mat_0!
      const pelvisZ = 0.045;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.105,
        spinePitch: -14,
        headPitch: 10,
        stanceX: 0.18,
        footZ: pelvisZ + 0.35,
        kneeZ: pelvisZ + 0.39,
      });

      const t = smoothCycle(cycle01);
      const zAxis = new THREE.Vector3(0, 0, 1);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ang = sgn * lerp(0.0, 0.62, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        // Aim elbow snugly up against the underside of rotating cushion mat_0 (Y_local = -0.009) without deep sink!
        const piv = side === 'L' ? spec.pivotL : spec.pivotR;
        const elbowPole = new THREE.Vector3(sgn * 0.28, -0.055, 0.47)
          .applyAxisAngle(zAxis, ang)
          .add(new THREE.Vector3(piv[0], piv[1], piv[2]));
        solveMachineHandleIK(rig, side, hPos, MACHINE_HAND_Q.lateralRaise[side], elbowPole, {
          clavicleElevate: lerp(-3, 0, t),
          maxBendDeg: 110,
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
      // Seated flush on seatTopY=0.417 with sternum resting FLUSH against chest pad mat_7 (Z=+0.080)
      const pelvisZ = -0.055;
      const handQ =
        params.pronation === 'supinated'
          ? MACHINE_HAND_Q.rowSupinated
          : params.pronation === 'pronated'
            ? MACHINE_HAND_Q.rowPronated
            : MACHINE_HAND_Q.rowNeutral;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.104,
        spinePitch: 5,
        headPitch: -4,
        stanceX: 0.25,
        footZ: pelvisZ + 0.34,
        kneeZ: pelvisZ + 0.38,
      });

      const aStart = params.highRow ? 0.36 : 0.36;
      const aPeak = params.highRow ? 0.68 : 0.70;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        const ang = lerp(aStart, aPeak, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.38, params.highRow ? 0.56 : 0.44, t),
          lerp(0.84, params.highRow ? 0.98 : 0.80, t),
          lerp(0.18, -0.22, t)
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

      // Stand squarely on wide outer angled rear footplates mat_2_c0/c2 (X=±0.31, completely outside
      // upper footplate X<=0.263!) with chest resting FLUSH ON TOP of sloped chest pad mat_7_c0!
      rig.applyPose({
        pelvis: { x: 0, y: 0.885 - rig.metrics.pelvisHeight, z: -0.105, pitch: 29 },
        spine: { flexion: 22, lateral: 0, twist: 0 },
        neck: { nod: -22, turn: 0, tilt: 0 },
        head: { nod: -12, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.31, 0.285, -0.495),
          new THREE.Vector3(sgn * 0.33, 0.59, -0.24),
          { footFlat: false, footPitch: 36, footYaw: sgn * 4, maxTwistDeg: 40 }
        );
      }

      const t = smoothCycle(cycle01);
      // Full smooth muscular T-bar row (-0.02 rad bottom stretch -> -0.27 rad high rib pull: >= 27 cm travel, >= 85 deg elbow flex!)
      const ang = lerp(-0.02, -0.27, t);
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
          sgn * lerp(0.36, 0.56, t),
          lerp(0.96, 1.38, t),
          lerp(0.38, 0.06, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleProtract: lerp(8, -12, t),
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

      // Seated FLUSH on calibrated seatTopY=0.409 with thighs tucked SNUGLY underneath thighRollerBottomY=0.549!
      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ: -0.025,
        pelvisLoft: 0.104,
        spinePitch: -7,
        headPitch: 4,
        stanceX: 0.18,
        footZ: 0.30,
        kneeY: 0.464,
        kneeZ: 0.34,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const t = sideWave(cycle01, side, alt);
        // Full 29+ cm vertical pulldown ROM (-0.42 rad overhead reach -> -0.74 rad collarbone pull, smooth jerk < 5.0!)
        const ang = lerp(-0.42, -0.74, t);
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * lerp(0.46, 0.52, t),
          lerp(1.20, 0.88, t),
          lerp(0.14, -0.04, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(14, -4, t),
          maxBendDeg: 112,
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
      // Seated FLUSH in seat bucket (Y=0.386) with back reclined -19 deg FLUSH against mat_8 backrest
      // so shoulders align directly with cam pivot [0, 1.055, -0.164]!
      const pelvisZ = 0.032;

      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.085,
        spinePitch: -19,
        headPitch: 13,
        stanceX: 0.19,
        footZ: pelvisZ + 0.36,
        kneeZ: pelvisZ + 0.40,
      });

      const t = smoothCycle(cycle01);
      // Full 68-deg pullover sweep (+0.04 rad overhead stretch -> +1.20 rad sweep down to lower chest/lap)
      // hand-locked <= 18 mm & elbow-locked <= 22 mm FLUSH against mat_8 with ZERO forearm piercing!
      const ang = lerp(0.04, 1.20, t);
      const xAxis = new THREE.Vector3(1, 0, 0);
      const piv = new THREE.Vector3(...spec.pivot);

      for (const side of ['L', 'R']) {
        const elbowLocal = side === 'L' ? spec.elbowPadContactLocalL : spec.elbowPadContactLocalR;
        const handLocal = side === 'L' ? spec.handPadContactLocalL : spec.handPadContactLocalR;
        const elbowTarget = new THREE.Vector3(...elbowLocal).applyAxisAngle(xAxis, ang).add(piv);
        const hPos = (side === 'L' ? _vL : _vR)
          .set(handLocal[0], handLocal[1], handLocal[2])
          .applyAxisAngle(xAxis, ang)
          .add(piv);

        const qArm = new THREE.Quaternion().setFromAxisAngle(xAxis, ang);
        const handQ = qArm.clone().multiply(MACHINE_HAND_Q.pullover[side]);

        solveMachineHandleIK(rig, side, hPos, handQ, elbowTarget, {
          clavicleElevate: lerp(8, -2, t),
          maxBendDeg: 112,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 10. Pure Strength Biceps Preacher Curl (`armCurlMachine` — Biceps Pure 1:1 scale!)
  // -------------------------------------------------------------------------
  machine_arm_curl: {
    defaultEquipment: 'armCurlMachine',
    // Unobstructed +X rear-side-3/4 camera looking cleanly past the frame upright at torso, preacher pad & curl arm!
    defaultCamera: { pos: [2.10, 1.68, -1.25], target: [0.0, 0.92, 0.15] },
    evaluate(rig, equip, cycle01, params = {}) {
      const kind = 'armCurlMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const isRev = params.pronation === 'pronated';
      const handQ =
        params.pronation === 'neutral'
          ? MACHINE_HAND_Q.curlNeutral
          : isRev
            ? MACHINE_HAND_Q.curlRev
            : MACHINE_HAND_Q.curlSup;

      // Seated FLUSH on calibrated Biceps Pure preacher stool (seatTopY=0.556, Z=+0.045, pelvisLoft=0.078 -> <= 20 mm seat!)
      // Subtle upright torso lift (+9 -> +4 deg) keeps midTorso skin <= 12 mm flush at p=0 and arms softly ON TOP of pad!
      const t = smoothCycle(cycle01);
      const pelvisZ = 0.048;
      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ,
        pelvisLoft: 0.078,
        spinePitch: lerp(10, 4.5, t),
        headPitch: lerp(-6.5, -3, t),
        stanceX: 0.21,
        footZ: pelvisZ + 0.34,
        kneeZ: pelvisZ + 0.38,
      });

      // Full concentric preacher biceps curl around real pivot [0, 0.850, +0.351] (<= 14 mm grip lock on all 3 grips!)
      const ang = lerp(-0.62, isRev ? -1.14 : -1.26, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(
          sgn * 0.20,
          lerp(0.92, 0.98, t),
          lerp(0.45, 0.64, t)
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(8, 15, t),
          clavicleProtract: lerp(14, 10, t),
          maxBendDeg: 112,
          maxTwistDeg: 50,
        });
      }
      return { concentric: Math.sin(cycle01 * Math.PI * 2) >= 0 };
    },
  },

  // -------------------------------------------------------------------------
  // 11. Selection 900 Arm Extension (`armExtensionMachine` — strict 1:1 scale!)
  // -------------------------------------------------------------------------
  machine_arm_extension: {
    defaultEquipment: 'armExtensionMachine',
    // Elevated front-3/4 +X/+Z camera clear of moving ArmL & away from -X weight stack!
    defaultCamera: { pos: [1.55, 1.62, 2.45], target: [0.0, 0.92, 0.04] },
    evaluate(rig, equip, cycle01) {
      const kind = 'armExtensionMachine';
      const spec = STRENGTH_MACHINE_SPECS[kind];
      // Pelvis sits cleanly forward of lower backrest shell mat_0 (Z=+0.045 -> 0 mm pen!) while pelvis pitch (-13.5 deg) +
      // spine flexion (-20 deg) reclines upper back FLUSH against Sel900 mid backrest mat_1 (<= 24 mm gap)!
      const pelvisZ = 0.045;
      const pelvisY = spec.seatTopY + 0.092;
      rig.applyPose({
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: -13.5 },
        spine: { flexion: -20, lateral: 0, twist: 0 },
        neck: { nod: 12, turn: 0, tilt: 0 },
        head: { nod: 10, turn: 0, tilt: 0 },
      });
      groundSeatedFeet(rig, {
        stanceX: 0.19,
        footY: 0.066,
        footZ: pelvisZ + 0.36,
        kneeY: spec.seatTopY + 0.055,
        kneeZ: pelvisZ + 0.40,
        toeOut: 8,
        maxTwistDeg: 40,
      });

      const t = smoothCycle(cycle01);
      // Full triceps extension arc (1.12 rad flexed start -> 1.82 rad full downward lockout)
      // with elbows tucked neatly inside X=±0.17 clear of handle collar & outer chrome shaft!
      const ang = lerp(1.12, 1.82, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = new THREE.Vector3(sgn * 0.17, 0.80, -0.18);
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

      // Seated FLUSH on calibrated seatTopY=0.409 with thighs tucked SNUGLY under thighRollerBottomY=0.552!
      poseSeatedMachine(rig, {
        seatTopY: spec.seatTopY,
        pelvisZ: 0.02,
        pelvisLoft: 0.104,
        spinePitch: 6,
        headPitch: -4,
        stanceX: 0.16,
        footZ: 0.34,
        kneeY: 0.464,
        kneeZ: 0.38,
      });

      const t = smoothCycle(cycle01);
      // Press dip levers downward along true silver handles mat_0_c1 (-0.18 rad top -> -0.45 rad full triceps lockout!)
      const ang = lerp(-0.18, -0.45, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hPos = sampleMachineHandleArc(kind, side, ang, side === 'L' ? _vL : _vR);
        const elbowPole = isOverhand
          ? new THREE.Vector3(sgn * lerp(0.36, 0.30, t), lerp(1.02, 0.84, t), lerp(-0.20, -0.14, t))
          : new THREE.Vector3(sgn * lerp(0.34, 0.28, t), lerp(0.96, 0.80, t), lerp(-0.26, -0.18, t));
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(4, -6, t),
          maxBendDeg: 110,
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
    // Camera strictly on unobstructed front-3/4 between the dip handles away from -X weight stack!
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
      // Exact shoulder-to-handle vertical stroke locked 0.00 mm onto REAL overhead bar mat_2_c1/c2!
      const gripY = gripL[1];
      const pelvisLo = isClose ? gripY - 0.99 : gripY - 0.94;
      const pelvisHi = isClose ? gripY - 0.88 : gripY - 0.78;
      const pelvisY = lerp(pelvisLo, pelvisHi, t);
      const pelvisZ = lerp(0.0, -0.02, t);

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
        // Keep close-grip elbows directly beneath/slightly in front of the front tip (Z=+0.068) so forearms drop cleanly clear!
        const elbowPole = new THREE.Vector3(
          sgn * (isClose ? 0.18 : 0.48),
          lerp(gripY - 0.36, gripY - 0.48, t),
          isClose ? 0.12 : 0.14
        );
        solveMachineHandleIK(rig, side, hPos, handQ[side], elbowPole, {
          clavicleElevate: lerp(10, -2, t),
          fixedInWorld: true,
          maxBendDeg: 112,
          maxTwistDeg: 46,
        });

        if (isStanding) {
          // Stand squarely inside the flat cushion trough (ankle Z=-0.09 -> toes Z=+0.03, clear of upturned front lip!)
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.10, pelvisY - 0.77, pelvisZ - 0.09),
            new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.01),
            { footFlat: true, footYaw: sgn * 6, maxTwistDeg: 38 }
          );
        } else {
          // Center knees squarely in flat cushion trough (Z=-0.01..+0.01) so pad tracks kneecaps FLUSH!
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.10, pelvisY - 0.34, pelvisZ - 0.38),
            new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.01),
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
      const isChest = Boolean(params.chestBias);
      const chestLean = isChest ? 14 : 5;
      const t = smoothCycle(cycle01);

      // Start at top lockout (t=0) -> descend cleanly to dip bottom (t=1) -> return (0.00 mm anchor drift)!
      // Knees stay centered in flat cushion trough (Z=0.00) while hands lock dead-center onto dip bars!
      const pelvisY = lerp(1.27, 1.13, t);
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
          new THREE.Vector3(sgn * 0.11, pelvisY - 0.39, pelvisZ + 0.01),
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
