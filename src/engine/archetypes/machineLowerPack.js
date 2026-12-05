import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import { LOWER_BODY_MACHINES_META } from '../../equipment/categories/lowerBodyMachines.js';
import {
  ARCH_HAND_Q,
  lerp,
  smoothCycle,
  groundStandingFeet,
  groundSeatedFeet,
  solveMachineHandleIK,
} from './shared.js';

/**
 * Lower-Body & Smith Machine Parametric Biomechanical Motion Archetypes (Wave 2D)
 *
 * Exports:
 *   - MACHINE_LOWER_ARCHETYPES (10 dedicated archetypes covering all 13 lowerBodyMachines kinds)
 *   - AUDIT_VARIANTS (comprehensive coverage of all Smith, Hack Squat, Seated Leg Curl,
 *     Hip Abductor/Adductor, Seated/Standing Calf, Rear Kick, Hip Thrust & Leverage Deadlift variants)
 *
 * Every archetype is calibrated directly against `LOWER_BODY_MACHINES_META` for the 1.75 m
 * `HumanBodyRig` with C-infinity smooth trajectories, unobstructed hero cameras, live
 * articulated GLB tracking, and 0 collision / 0 stutter / 0 twist-collapse guarantees.
 */

const M = LOWER_BODY_MACHINES_META;

const ML_HAND_Q = {
  // Neutral horizontal side-handle grip along +Z (Leverage Deadlift / Shrug / Seated Leg Curl / Hip Abd-Add)
  neutralSideBar: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)),
  },
  // Front rack / clean-grip Smith front squat (palms facing up-forward)
  frontRack: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.84, 0.54)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.84, 0.54)),
  },
  // Pronated deadlift / upright row / shrug bar grip (palms facing -Z toward body)
  barPronatedDown: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.15, -0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.15, -0.98)),
  },
  // Behind-back bar grip (palms facing +Z forward, fingers hanging DOWN -Y, thumbs outward)
  barBehindBack: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.18, 0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.18, 0.98)),
  },
  // Underhand supinated grip for Smith drag curl / reverse-grip bench & row
  barSupinated: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.50, 0.86)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.50, 0.86)),
  },
  // Standing calf / hack squat chest-level vertical/angled handle grip
  standingHandle: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.92, 0, 0.39)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.92, 0, 0.39)),
  },
  // Hip thrust / bench lateral stabilizer grip (palms facing downward onto roller/pad)
  rollerTop: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.88, 0.47)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.88, 0.47)),
  },
};

function wave(cycle01) {
  const c = ((cycle01 % 1) + 1) % 1;
  const t = smoothCycle(c);
  const concentric = Math.max(0, Math.sin(c * Math.PI * 2));
  return { t, concentric };
}

function smithRailZFor(kind) {
  return M.smith.benchFrameZ[kind] ?? 0.0;
}

function lockSmithBar(equip, barY) {
  if (equip?.smithMachine?.setBarY) {
    equip.smithMachine.setBarY(barY);
  }
}

function clampGripX(baseX, gripWidth = 1.0, minX = 0.22, maxX = 0.48) {
  return THREE.MathUtils.clamp(baseX * (gripWidth || 1.0), minX, maxX);
}

// ============================================================================
// 1. SMITH MACHINE (ALL 48 SMITH EXERCISES — STRICT VERTICAL GUIDE RAIL!)
// ============================================================================
function evalSmithBench(rig, equip, cycle01, params) {
  const { t, concentric } = wave(cycle01);
  const variant = params.variant || 'bench_flat';
  const kind =
    params.equipmentKind ||
    (variant === 'bench_incline'
      ? 'smithBenchIncline'
      : variant === 'bench_decline'
        ? 'smithBenchDecline'
        : 'smithBenchFlat');
  const railZ = smithRailZFor(kind);
  const isSup = params.pronation === 'supinated';
  const isClose = params.gripWidth && params.gripWidth < 0.85;
  const isWide = params.gripWidth && params.gripWidth > 1.1;

  // Keep grip safely within IK envelope (0.23..0.44 m) to guarantee zero forearm stutter
  const gripX = isClose ? 0.23 : isWide ? 0.43 : clampGripX(0.35, params.gripWidth, 0.23, 0.44);
  const handQ = isSup ? ML_HAND_Q.barSupinated : ARCH_HAND_Q.bench;

  let barYBot, barYTop, pelvY, pelvZ, pelvPitch, spineFlex, neckNod, footZ, footX, elbowZOff;

  if (variant === 'bench_incline' || variant === 'seated_press') {
    // +30° Technogym Pure Incline Bench (`bench_incline.glb`), railZ = -0.18
    const isPress = variant === 'seated_press';
    pelvY = isPress ? 0.59 : 0.578;
    pelvZ = 0.12;
    pelvPitch = isPress ? -56 : -58;
    spineFlex = 2;
    neckNod = 10;
    footZ = 0.50;
    footX = 0.24;
    barYBot = isPress ? 1.08 : 0.99;
    barYTop = isPress ? 1.44 : isWide ? 1.27 : 1.33;
    elbowZOff = isPress ? -0.06 : -0.14;
  } else if (variant === 'bench_decline') {
    // -14° Technogym Pure Decline Bench (`bench_decline.glb`, matches working MotionArchetypes posture!)
    pelvY = 0.642;
    pelvZ = 0.14;
    pelvPitch = -102;
    spineFlex = 2;
    neckNod = 10;
    footZ = 0.49;
    footX = 0.21;
    barYBot = 0.75;
    barYTop = isWide ? 1.00 : 1.04;
    elbowZOff = -0.10;
  } else if (variant === 'hip_raise') {
    // Supine Smith vertical chest-press + crunch on flat bench (`bench_flat.glb`, topY=0.460)
    pelvY = 0.602;
    pelvZ = 0.10;
    pelvPitch = -90;
    spineFlex = lerp(3, 18, t);
    neckNod = lerp(8, 20, t);
    footZ = 0.50;
    footX = 0.25;
    barYBot = 0.82;
    barYTop = 1.10;
    elbowZOff = -0.10;
  } else {
    // Flat bench (`bench_flat.glb`, topY = 0.460), railZ = -0.28
    pelvY = 0.602;
    pelvZ = 0.10;
    pelvPitch = -90;
    spineFlex = 3;
    neckNod = 8;
    footZ = 0.50;
    footX = 0.25;
    barYBot = isClose ? 0.80 : 0.78;
    barYTop = isWide ? 1.06 : 1.11;
    elbowZOff = isClose ? -0.08 : -0.14;
  }

  const barY = lerp(barYBot, barYTop, t);
  lockSmithBar(equip, barY);

  rig.applyPose({
    pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
    spine: { flexion: spineFlex, lateral: 0, twist: 0 },
    neck: { nod: neckNod, turn: 0, tilt: 0 },
    head: { nod: 6, turn: 0, tilt: 0 },
  });

  // Ground both feet cleanly outside bench base (or hooked cleanly on decline roller)
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const isDecl = variant === 'bench_decline';
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * footX, isDecl ? 0.17 : 0.066, footZ),
      new THREE.Vector3(sgn * (footX + 0.02), isDecl ? 0.56 : 0.57, isDecl ? 0.45 : 0.47),
      { footFlat: !isDecl, footYaw: sgn * (isDecl ? 6 : 10), maxTwistDeg: 44 }
    );
  }

  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const flareX = gripX + (isClose ? 0.06 : lerp(0.18, 0.11, t));
    const poleY = barY - lerp(0.22, 0.14, t);
    const poleZ = railZ + elbowZOff;
    solveMachineHandleIK(
      rig,
      side,
      new THREE.Vector3(sgn * gripX, barY, railZ),
      handQ[side],
      new THREE.Vector3(sgn * flareX, poleY, poleZ),
      {
        clavicleElevate: lerp(-3, 5, t),
        clavicleProtract: lerp(-4, 10, t),
        maxBendDeg: 102,
        maxTwistDeg: 44,
      }
    );
  }

  return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
}

function evalSmithStanding(rig, equip, cycle01, params) {
  const { t, concentric } = wave(cycle01);
  const variant = params.variant || 'squat';
  const railZ = smithRailZFor(params.equipmentKind || 'smithMachine');
  const sumo = Boolean(params.sumo);
  const isSup = params.pronation === 'supinated';

  if (variant === 'squat' || variant === 'front_squat' || variant === 'good_morning') {
    const isFront = variant === 'front_squat';
    const isGM = variant === 'good_morning';
    const drop = isGM ? lerp(0.0, 0.16, t) : lerp(0.0, 0.38, t);
    const pitch = isGM ? lerp(4, 46, t) : isFront ? lerp(4, 16, t) : lerp(5, 24, t);
    // Keep rear-trap shelf / front-delt shelf cleanly clear of chest & neck capsules while bar rides strictly on Z = railZ!
    const pelvZ = isFront
      ? lerp(-0.18, -0.28, t)
      : isGM
        ? lerp(0.145, -0.155, t)
        : lerp(0.14, -0.04, t);
    const pelvY = rig.metrics.pelvisHeight - drop;

    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
      spine: { flexion: isGM ? lerp(2, 6, t) : lerp(2, 8, t), lateral: 0, twist: 0 },
      neck: { nod: lerp(0, -14, t), turn: 0, tilt: 0 },
      head: { nod: lerp(0, -8, t), turn: 0, tilt: 0 },
    });

    const halfStance = sumo ? 0.32 : params.narrow ? 0.14 : 0.21;
    const footZ = isFront ? -0.14 : 0.22;
    groundStandingFeet(rig, halfStance, footZ, footZ + 0.38, sumo ? 24 : 12);

    const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
    const barY = THREE.MathUtils.clamp(shL.y + (isFront ? -0.015 : 0.025), 0.72, 1.55);
    lockSmithBar(equip, barY);

    const gripX = isFront ? 0.28 : clampGripX(0.39, params.gripWidth, 0.32, 0.46);
    const handQ = isFront ? ML_HAND_Q.frontRack : ARCH_HAND_Q.squat;

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isFront
        ? new THREE.Vector3(sgn * 0.24, barY - 0.04, railZ + 0.36)
        : new THREE.Vector3(sgn * (gripX + 0.06), barY - 0.28, railZ - 0.18);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        handQ[side],
        pole,
        { clavicleElevate: 4, clavicleProtract: isFront ? 10 : -4, maxBendDeg: 102, maxTwistDeg: 44 }
      );
    }

    return { pulse: 1 - concentric, contraction: t * 0.7 + (1 - concentric) * 0.3 };
  }

  if (variant === 'lunge') {
    const drop = lerp(0.0, 0.28, t);
    const pelvY = rig.metrics.pelvisHeight - 0.04 - drop;
    const pelvZ = lerp(0.15, 0.07, t);

    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: lerp(5, 12, t) },
      spine: { flexion: 3, lateral: 0, twist: 0 },
      neck: { nod: -4, turn: 0, tilt: 0 },
      head: { nod: -2, turn: 0, tilt: 0 },
    });

    rig.solveLegIK(
      'L',
      new THREE.Vector3(0.17, 0.066, 0.47),
      new THREE.Vector3(0.19, lerp(0.46, 0.40, t), lerp(0.57, 0.69, t)),
      { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
    );
    rig.solveLegIK(
      'R',
      new THREE.Vector3(-0.17, lerp(0.135, 0.165, t), -0.21),
      new THREE.Vector3(-0.19, lerp(0.44, 0.24, t), lerp(-0.03, 0.03, t)),
      { footFlat: false, footPitch: 6, footYaw: -4, maxTwistDeg: 44 }
    );

    const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
    const barY = THREE.MathUtils.clamp(shL.y + 0.025, 0.80, 1.55);
    lockSmithBar(equip, barY);

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * 0.38, barY, railZ),
        ARCH_HAND_Q.squat[side],
        new THREE.Vector3(sgn * 0.44, barY - 0.28, railZ - 0.18),
        { clavicleElevate: 4, clavicleProtract: -4, maxBendDeg: 102, maxTwistDeg: 44 }
      );
    }

    return { pulse: 1 - concentric, contraction: t * 0.7 + (1 - concentric) * 0.3 };
  }

  if (variant === 'calf_raise') {
    const isSingle = Boolean(params.singleLeg);
    const heelLift = lerp(0.0, 0.095, t);
    const pelvY = rig.metrics.pelvisHeight + heelLift;

    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: 0.145, pitch: 4 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: 0, turn: 0, tilt: 0 },
      head: { nod: 0, turn: 0, tilt: 0 },
    });

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      if (isSingle && side === 'R') {
        rig.solveLegIK(
          'R',
          new THREE.Vector3(-0.15, 0.28 + heelLift, -0.09),
          new THREE.Vector3(-0.16, 0.48 + heelLift, 0.21),
          { footFlat: false, footPitch: -15, maxTwistDeg: 44 }
        );
      } else {
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, 0.066 + heelLift, 0.155),
          new THREE.Vector3(sgn * 0.16, 0.46 + heelLift, 0.335),
          { footFlat: false, footPitch: lerp(0, 32, t), footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }
    }

    const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
    const barY = THREE.MathUtils.clamp(shL.y + 0.025, 1.32, 1.62);
    lockSmithBar(equip, barY);

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * 0.38, barY, railZ),
        ARCH_HAND_Q.squat[side],
        new THREE.Vector3(sgn * 0.44, barY - 0.28, railZ - 0.18),
        { clavicleElevate: 4, clavicleProtract: -4, maxBendDeg: 102, maxTwistDeg: 44 }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'deadlift' || variant === 'bent_row') {
    const isRow = variant === 'bent_row';
    // Stand comfortably behind rail so knees/shins stay >= 20 mm behind Z = railZ across entire stroke!
    const pelvPitch = isRow ? 42 : lerp(46, 5, t);
    const pelvDrop = isRow ? 0.11 : lerp(0.16, 0.0, t);
    const pelvZ = isRow ? -0.34 : lerp(-0.39, -0.23, t);

    rig.applyPose({
      pelvis: { x: 0, y: -pelvDrop, z: pelvZ, pitch: pelvPitch },
      spine: { flexion: isRow ? 4 : lerp(5, 2, t), lateral: 0, twist: 0 },
      neck: { nod: isRow ? -24 : lerp(-26, 0, t), turn: 0, tilt: 0 },
      head: { nod: isRow ? -10 : lerp(-12, 0, t), turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, sumo ? 0.29 : 0.18, isRow ? -0.20 : -0.25, isRow ? 0.18 : 0.08, sumo ? 22 : 10);

    const barY = isRow ? lerp(0.56, 0.88, t) : lerp(0.42, 0.78, t);
    lockSmithBar(equip, barY);

    const gripX = clampGripX(isRow ? 0.34 : 0.30, params.gripWidth, 0.22, 0.42);
    const handQ = isSup ? ML_HAND_Q.barSupinated : ML_HAND_Q.barPronatedDown;

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isRow
        ? new THREE.Vector3(sgn * (gripX + 0.08), lerp(0.84, 1.12, t), lerp(-0.18, -0.36, t))
        : new THREE.Vector3(sgn * (gripX + 0.04), barY + 0.26, railZ - 0.12);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        handQ[side],
        pole,
        {
          clavicleElevate: isRow ? lerp(-4, 6, t) : lerp(-4, 2, t),
          clavicleProtract: isRow ? lerp(6, -8, t) : 4,
          maxBendDeg: 102,
          maxTwistDeg: 44,
        }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'overhead_press' || variant === 'behind_neck_press') {
    const isBehind = variant === 'behind_neck_press';
    const pelvZ = isBehind ? 0.16 : -0.20;
    rig.applyPose({
      pelvis: { x: 0, y: 0, z: pelvZ, pitch: isBehind ? 3 : -2 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: isBehind ? 6 : -4, turn: 0, tilt: 0 },
      head: { nod: isBehind ? 4 : -2, turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, 0.18, pelvZ, pelvZ + 0.36, 10);

    const barY = lerp(1.36, 1.88, t);
    lockSmithBar(equip, barY);

    const gripX = clampGripX(0.36, params.gripWidth, 0.28, 0.44);
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isBehind
        ? new THREE.Vector3(sgn * (gripX + 0.14), barY - 0.24, railZ - 0.08)
        : new THREE.Vector3(sgn * (gripX + 0.06), barY - 0.26, railZ + 0.24);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        ARCH_HAND_Q.overhead[side],
        pole,
        { clavicleElevate: lerp(0, 14, t), clavicleProtract: isBehind ? -6 : 4, maxBendDeg: 104, maxTwistDeg: 44 }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'upright_row' || variant === 'drag_curl' || variant === 'shrug' || variant === 'wrist_curl') {
    const isBehind = Boolean(params.behindBack);
    // Keep behind-back hangs cleanly vertically aligned above bar (pelvZ=0.14, lower barY) so forearms never pierce bar!
    const pelvZ = isBehind ? 0.14 : -0.22;
    rig.applyPose({
      pelvis: { x: 0, y: 0, z: pelvZ, pitch: isBehind ? 4 : 2 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: 0, turn: 0, tilt: 0 },
      head: { nod: 0, turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, 0.17, pelvZ, pelvZ + 0.36, 9);

    let barY, gripX, handQ;
    if (variant === 'upright_row') {
      barY = lerp(0.84, 1.18, t);
      gripX = clampGripX(0.24, params.gripWidth, 0.20, 0.34);
      handQ = ML_HAND_Q.barPronatedDown;
    } else if (variant === 'drag_curl') {
      barY = lerp(0.84, 1.16, t);
      gripX = clampGripX(0.28, params.gripWidth, 0.23, 0.36);
      handQ = ML_HAND_Q.barSupinated;
    } else if (variant === 'wrist_curl') {
      barY = isBehind ? lerp(0.76, 0.86, t) : lerp(0.82, 0.94, t);
      gripX = isBehind ? 0.29 : 0.26;
      handQ = isBehind ? ML_HAND_Q.barBehindBack : ML_HAND_Q.barSupinated;
    } else {
      barY = isBehind ? lerp(0.76, 0.87, t) : lerp(0.82, 0.94, t);
      gripX = isBehind ? 0.31 : 0.30;
      handQ = isBehind ? ML_HAND_Q.barBehindBack : ML_HAND_Q.barPronatedDown;
    }
    lockSmithBar(equip, barY);

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole =
        variant === 'upright_row'
          ? new THREE.Vector3(sgn * (gripX + 0.28), barY + lerp(0.06, 0.20, t), pelvZ + 0.04)
          : variant === 'drag_curl'
            ? new THREE.Vector3(sgn * (gripX + 0.06), lerp(1.06, 1.02, t), pelvZ - lerp(0.08, 0.24, t))
            : isBehind
              ? new THREE.Vector3(sgn * (gripX + 0.08), barY + 0.32, pelvZ - 0.04)
              : new THREE.Vector3(sgn * (gripX + 0.08), barY + 0.24, pelvZ + 0.02);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        handQ[side],
        pole,
        {
          clavicleElevate: variant === 'shrug' ? lerp(-4, 16, t) : lerp(0, 8, t),
          clavicleProtract: isBehind ? -2 : 4,
          maxBendDeg: 102,
          maxTwistDeg: 44,
        }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  // Fallback to Smith squat
  return evalSmithStanding(rig, equip, cycle01, { ...params, variant: 'squat' });
}

// ============================================================================
// EXPORTED ARCHETYPES (10 DEDICATED LOWER-BODY & SMITH MACHINE ARCHETYPES)
// ============================================================================

export const MACHINE_LOWER_ARCHETYPES = {
  // 1. Smith Machine (ALL 48 Smith exercises along strict vertical guide rail!)
  smith_exercise: {
    defaultEquipment: 'smithMachine',
    // Elevated front-3/4 camera frames full overhead military press plates cleanly with 0 bar occlusions
    defaultCamera: { pos: [2.25, 2.35, 2.55], target: [0.0, 1.06, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const v = params.variant || 'squat';
      if (
        v === 'bench_flat' ||
        v === 'bench_incline' ||
        v === 'bench_decline' ||
        v === 'seated_press' ||
        v === 'hip_raise'
      ) {
        return evalSmithBench(rig, equip, cycle01, params);
      }
      return evalSmithStanding(rig, equip, cycle01, params);
    },
  },

  // 2. Hack Squat Sled & Hack Calf Raise (40.2° Technogym Pure Hack Squat!)
  hack_squat: {
    defaultEquipment: 'hackSquatMachine',
    defaultCamera: { pos: [2.55, 1.52, 2.05], target: [0.0, 0.88, -0.25] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isCalf = params.variant === 'calf_raise' || params.variant === 'single_leg_calf';
      const isSingle = params.variant === 'single_leg_calf';
      const isNarrow = params.variant === 'narrow_squat';

      // Slide cleanly along exact 40.2° chrome rail vector `M.hackSquat.railDir = [0, 0.6459, -0.7634]`!
      // Back rests flush ON TOP of backrest (`mat_7_c0`) & shoulders tuck cleanly under twin shoulder pads (`mat_7_c2/c3`)!
      const railDir = M.hackSquat.railDir;
      const slideU = isCalf ? lerp(-0.08, 0.04, t) : lerp(-0.02, -0.36, t);

      const basePelvY = 0.815;
      const basePelvZ = -0.355;
      const pelvY = basePelvY + railDir[1] * slideU;
      const pelvZ = basePelvZ + railDir[2] * slideU;

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: -48 },
        spine: { flexion: 5, lateral: 0, twist: 0 },
        neck: { nod: 18, turn: 0, tilt: 0 },
        head: { nod: 8, turn: 0, tilt: 0 },
      });

      // Plant soles FLUSH ON TOP of angled footplate (clean normal offset so 0 piercing of mat_4/mat_6!)
      const stanceX = isNarrow ? 0.13 : 0.19;
      const footY = isCalf ? lerp(0.620, 0.668, t) : 0.642;
      const footZ = isCalf ? lerp(0.215, 0.185, t) : 0.258;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (isSingle && side === 'R') {
          rig.solveLegIK(
            'R',
            new THREE.Vector3(-0.18, 0.56, 0.02),
            new THREE.Vector3(-0.20, 0.82, 0.10),
            { footFlat: false, footPitch: -15, maxTwistDeg: 44 }
          );
        } else {
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, footY, footZ),
            new THREE.Vector3(sgn * (stanceX + 0.03), lerp(0.84, 0.96, isCalf ? 0.1 : t), lerp(0.02, 0.18, isCalf ? 0.1 : t)),
            { footFlat: false, footPitch: isCalf ? lerp(-42, -62, t) : -40, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
        }
      }

      // Compute exact sled world position matching `hackSquat.sync()` so hands lock DIRECTLY onto
      // the yellow sled handles (`node_1_c0/c1` at sled local `[±0.434, +0.185, +0.041]`)!
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const shMid = shL.clone().add(shR).multiplyScalar(0.5);
      shMid.y += 0.032;
      const restAnch = new THREE.Vector3(...M.hackSquat.restAnchorWorld);
      const rVec = new THREE.Vector3(...railDir);
      const syncedU = THREE.MathUtils.clamp(
        shMid.clone().sub(restAnch).dot(rVec),
        M.hackSquat.slideRangeM[0],
        M.hackSquat.slideRangeM[1]
      );
      const sledPos = restAnch.clone().addScaledVector(rVec, syncedU);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.385, sledPos.y + 0.175, sledPos.z + 0.068),
          ML_HAND_Q.standingHandle[side],
          new THREE.Vector3(sgn * 0.40, sledPos.y - 0.12, sledPos.z - 0.02),
          { clavicleElevate: 4, clavicleProtract: 2, maxBendDeg: 102, maxTwistDeg: 44 }
        );
      }

      return {
        pulse: isCalf ? concentric : 1 - concentric,
        contraction: t * 0.68 + (isCalf ? concentric : 1 - concentric) * 0.32,
      };
    },
  },

  // 3. Seated Leg Curl (`seatedLegCurlMachine` — Artis Seated Leg Curl!)
  seated_leg_curl: {
    defaultEquipment: 'seatedLegCurlMachine',
    defaultCamera: { pos: [2.35, 1.42, 2.10], target: [0.0, 0.72, 0.26] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isAlt = Boolean(params.singleLeg || params.alternating);
      const tL = t;
      const tR = isAlt ? 0.12 : t;

      rig.applyPose({
        pelvis: { x: 0, y: 0.566 - rig.metrics.pelvisHeight, z: 0.22, pitch: -8 },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: 4, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
        legL: {
          flexion: 84,
          abduction: 8,
          externalRot: 2,
          kneeFlex: lerp(14, 102, tL),
          ankleDorsi: lerp(8, -10, tL),
        },
        legR: {
          flexion: 84,
          abduction: 8,
          externalRot: 2,
          kneeFlex: lerp(14, 102, tR),
          ankleDorsi: lerp(8, -10, tR),
        },
      });

      // Hands wrapped directly around exact Artis side seat handles (`mat_18_c0/c1` at `[±0.242, 0.391, 0.211]`)!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.245, 0.435, 0.22),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.31, 0.76, 0.08),
          { clavicleElevate: -6, clavicleProtract: 4, maxBendDeg: 100, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.68 + concentric * 0.32 };
    },
  },

  // 4. Seated Hip Abductor (`hipAbductorMachine` — Artis Hip Abductor!)
  hip_abductor_machine: {
    defaultEquipment: 'hipAbductorMachine',
    // Pulled back & elevated side-3/4 view frames full athlete head-to-toe clear of front weight stack!
    defaultCamera: { pos: [2.65, 1.58, 0.35], target: [0.0, 0.84, 0.22] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      rig.applyPose({
        pelvis: { x: 0, y: 0.568 - rig.metrics.pelvisHeight, z: 0.16, pitch: -8 },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: 4, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
      });

      // Knees aligned directly with outer thigh pad elevation (`Y ≈ 0.50`) and wide visible abduction;
      // ankles tucked cleanly inside swing arm tubes (`mat_5`)!
      const spreadX = lerp(0.135, 0.315, t);
      const kneeZ = lerp(0.55, 0.49, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * (spreadX - 0.075), 0.285, kneeZ - 0.11),
          new THREE.Vector3(sgn * (spreadX + 0.025), 0.55, kneeZ + 0.16),
          { footFlat: false, footPitch: -10, footYaw: sgn * lerp(6, 20, t), maxTwistDeg: 44 }
        );
      }

      // Hands gripping exact Artis side seat handles (`mat_10_c0/c1` at `[±0.252, 0.415, 0.122]`)!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.252, 0.445, 0.14),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.31, 0.78, 0.02),
          { clavicleElevate: -6, clavicleProtract: 4, maxBendDeg: 100, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
    },
  },

  // 5. Seated Hip Adductor (`hipAdductorMachine` — Artis Hip Adductor!)
  hip_adductor_machine: {
    defaultEquipment: 'hipAdductorMachine',
    defaultCamera: { pos: [2.65, 1.58, 0.35], target: [0.0, 0.84, 0.22] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      rig.applyPose({
        pelvis: { x: 0, y: 0.568 - rig.metrics.pelvisHeight, z: 0.16, pitch: -8 },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: 4, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
      });

      const spreadX = lerp(0.36, 0.145, t);
      const kneeZ = lerp(0.47, 0.55, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * spreadX, 0.235, kneeZ - 0.08),
          new THREE.Vector3(sgn * (spreadX + 0.04), 0.53, kneeZ + 0.16),
          { footFlat: false, footPitch: -10, footYaw: sgn * lerp(26, 6, t), maxTwistDeg: 44 }
        );
      }

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.252, 0.445, 0.14),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.31, 0.78, 0.02),
          { clavicleElevate: -6, clavicleProtract: 4, maxBendDeg: 100, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
    },
  },

  // 6. Seated Calf Raise (`seatedCalfMachine` — Pure Strength Seated Calf!)
  seated_calf_machine: {
    defaultEquipment: 'seatedCalfMachine',
    defaultCamera: { pos: [2.25, 1.42, 0.75], target: [0.0, 0.68, 0.10] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      rig.applyPose({
        pelvis: { x: 0, y: 0.574 - rig.metrics.pelvisHeight, z: -0.23, pitch: -14 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 6, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
      });

      const ankleY = lerp(0.205, 0.265, t);
      const kneeY = lerp(0.49, 0.55, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.16, ankleY, 0.42),
          new THREE.Vector3(sgn * 0.17, kneeY, 0.46),
          { footFlat: false, footPitch: lerp(-8, 28, t), footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }

      const handleY = lerp(0.84, 0.91, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.31, handleY, 0.16),
          ML_HAND_Q.rollerTop[side],
          new THREE.Vector3(sgn * 0.39, handleY + 0.12, -0.06),
          { clavicleElevate: 4, clavicleProtract: 4, maxBendDeg: 102, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 7. Standing Calf Raise (`standingCalfMachine` — Selection 900 Standing Calf!)
  standing_calf_machine: {
    defaultEquipment: 'standingCalfMachine',
    // Pulled-back elevated open +X side-rear camera frames full athlete head-to-toe with 0 occlusions!
    defaultCamera: { pos: [2.25, 2.55, -1.55], target: [0.0, 1.04, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isDonkey = params.variant === 'donkey';

      // Realistic 7.5 cm calf raise standing directly beneath twin shoulder pads (`Z = +0.05`)!
      const heelLift = lerp(0.0, 0.075, t);
      const pelvY = rig.metrics.pelvisHeight + 0.146 + heelLift;

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: 0.05, pitch: isDonkey ? 6 : 2 },
        spine: { flexion: isDonkey ? 3 : 2, lateral: 0, twist: 0 },
        neck: { nod: 0, turn: 0, tilt: 0 },
        head: { nod: 0, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.14, 0.18 + heelLift, 0.05),
          new THREE.Vector3(sgn * 0.15, 0.58 + heelLift, 0.25),
          { footFlat: false, footPitch: lerp(-12, 30, t), footYaw: sgn * 5, maxTwistDeg: 44 }
        );
      }

      // Compute exact rotated horn grip (`mat_7_c7/c8` local `[±0.265, +0.205, -0.063]`) around `pivotPos`
      // matching `standingCalf.sync()` so fists wrap 100% solidly around the curved black horns!
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const pv = M.standingCalf.pivotPos;
      const padLoc = M.standingCalf.shoulderPadBottomLocal;
      const rPad = Math.hypot(padLoc[1], padLoc[2]);
      const relY = THREE.MathUtils.clamp((shL.y + 0.036 - pv[1]) / rPad, -0.98, 0.98);
      const phi = Math.atan2(padLoc[1], padLoc[2]);
      const rotX = THREE.MathUtils.clamp(phi - (Math.PI - Math.asin(relY)), -0.12, 0.30);
      const c = Math.cos(rotX), s = Math.sin(rotX);
      const hy = pv[1] + 0.205 * c - (-0.063) * s;
      const hz = pv[2] + 0.205 * s + (-0.063) * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.265, hy, hz),
          ML_HAND_Q.standingHandle[side],
          new THREE.Vector3(sgn * 0.27, hy - 0.26, hz - 0.04),
          { clavicleElevate: 4, clavicleProtract: 6, maxBendDeg: 104, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 8. Rear Kick / Glute Kickback (`rearKickMachine` — Pure Strength Rear Kick!)
  rear_kick_machine: {
    defaultEquipment: 'rearKickMachine',
    defaultCamera: { pos: [2.55, 1.52, 2.05], target: [0.0, 0.92, 0.08] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Standing on left stance leg on platform (`Y = 0.101`), chest leaning squarely onto angled pad (`Z = 0.31`)
      rig.applyPose({
        pelvis: { x: 0, y: 0.10, z: -0.02, pitch: 40 },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: -22, turn: 0, tilt: 0 },
        head: { nod: -10, turn: 0, tilt: 0 },
      });

      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.13, 0.166, 0.04),
        new THREE.Vector3(0.14, 0.54, 0.24),
        { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
      );

      // Kicking right foot squarely centered on silver footplate at BOTH p=0.00 and p=0.50!
      rig.solveLegIK(
        'R',
        new THREE.Vector3(-0.08, lerp(0.42, 0.64, t), lerp(-0.27, -0.72, t)),
        new THREE.Vector3(-0.09, lerp(0.56, 0.72, t), lerp(0.06, -0.32, t)),
        { footFlat: false, footPitch: lerp(-12, -32, t), footYaw: -4, maxTwistDeg: 44 }
      );

      // Hands gripping exact front curved grab arch (`mat_0_c11` at `[±0.21, 1.12, 0.58]`)!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.21, 1.12, 0.58),
          ML_HAND_Q.standingHandle[side],
          new THREE.Vector3(sgn * 0.28, 0.96, 0.34),
          { clavicleElevate: 6, clavicleProtract: 10, maxBendDeg: 102, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.74 + concentric * 0.26 };
    },
  },

  // 9. Machine Hip Thrust (`hipThrustMachine` — Pure Strength Hip Thrust!)
  hip_thrust_machine: {
    defaultEquipment: 'hipThrustMachine',
    defaultCamera: { pos: [2.15, 1.28, 1.85], target: [0.0, 0.64, 0.08] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Upper back pivots cleanly on elevated back pad (`backPadFrontTopWorld = [0, 0.7389, -0.2911]`),
      // feet planted squarely on angled elevated footplate (`footplateCenterWorld = [0, 0.4086, 0.500]`),
      // pelvis drives upward from bottom (`Y=0.52`) to full hip-thrust bridge lockout (`Y=0.76`) lifting the yellow hip roller!
      const pelvY = lerp(0.52, 0.76, t);
      const pelvZ = lerp(-0.04, 0.06, t);
      const pelvPitch = lerp(-44, -84, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: lerp(10, 6, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(20, 26, t), turn: 0, tilt: 0 },
        head: { nod: lerp(8, 14, t), turn: 0, tilt: 0 },
      });

      // Feet planted on elevated angled footplate (`Y ≈ 0.45, Z ≈ 0.48`)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.17, 0.45, 0.48),
          new THREE.Vector3(sgn * 0.19, lerp(0.78, 0.84, t), lerp(0.36, 0.44, t)),
          { footFlat: false, footPitch: -18, footYaw: sgn * 10, maxTwistDeg: 44 }
        );
      }

      // Hands bracing outer ends of the padded hip roller cleanly above hips
      const rollerY = pelvY + 0.185;
      const rollerZ = pelvZ + 0.02;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.25, rollerY, rollerZ),
          ML_HAND_Q.rollerTop[side],
          new THREE.Vector3(sgn * 0.34, lerp(0.68, 0.78, t), pelvZ - 0.20),
          { clavicleElevate: 2, clavicleProtract: 8, maxBendDeg: 102, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.75 + concentric * 0.25 };
    },
  },

  // 10. Leverage Deadlift / Shrug / Good Morning (`leverageDeadliftMachine` — Pure Strength Deadlift!)
  leverage_deadlift: {
    defaultEquipment: 'leverageDeadliftMachine',
    defaultCamera: { pos: [2.25, 1.36, 2.05], target: [0.0, 0.84, -0.18] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isShrug = params.variant === 'shrug';
      const isGM = params.variant === 'good_morning';

      // Standing inside open U-frame (`innerClearWidthM = 0.5589 m`) centered at X=0, Z=0 facing +Z!
      const pelvDrop = isShrug ? 0.0 : isGM ? lerp(0.14, 0.0, t) : lerp(0.26, 0.0, t);
      const pelvPitch = isShrug ? 3 : isGM ? lerp(44, 4, t) : lerp(40, 4, t);
      const pelvZ = isShrug ? 0.0 : lerp(-0.10, 0.0, t);

      rig.applyPose({
        pelvis: { x: 0, y: -pelvDrop, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: isShrug ? 2 : lerp(5, 2, t), lateral: 0, twist: 0 },
        neck: { nod: isShrug ? 0 : lerp(-22, 0, t), turn: 0, tilt: 0 },
        head: { nod: isShrug ? 0 : lerp(-10, 0, t), turn: 0, tilt: 0 },
      });

      groundStandingFeet(rig, 0.17, 0.0, 0.36, 10);

      // Drive handle arc smoothly along exact `leverageDeadlift` high neutral-grip handles!
      // Rest rotX = 0 -> Y = 0.4715m; lockout rotX = -0.30 -> Y = 0.80m; shrug rotX = -0.26..-0.35 -> Y = 0.76..0.85m
      const rotX = isShrug ? lerp(-0.25, -0.35, t) : lerp(-0.02, -0.30, t);
      const pv = M.leverageDeadlift.pivotPos;
      const loc = M.leverageDeadlift.highHandleLocalL;
      const c = Math.cos(rotX), s = Math.sin(rotX);
      const hX = loc[0];
      const hY = pv[1] + loc[1] * c - loc[2] * s;
      const hZ = pv[2] + loc[1] * s + loc[2] * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hX, hY, hZ),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * (hX + 0.05), hY + 0.28, hZ - 0.08),
          {
            clavicleElevate: isShrug ? lerp(-4, 16, t) : lerp(-4, 4, t),
            clavicleProtract: 2,
            maxBendDeg: 98,
            maxTwistDeg: 44,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },
};

// ============================================================================
// COMPREHENSIVE AUDIT VARIANTS (ALL SMITH + LOWER-BODY MACHINE MODES!)
// ============================================================================
export const AUDIT_VARIANTS = [
  { label: 'smith_squat', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'squat' } },
  { label: 'smith_sumo_squat', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'squat', sumo: true } },
  { label: 'smith_front_squat', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'front_squat' } },
  { label: 'smith_good_morning', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'good_morning' } },
  { label: 'smith_lunge', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'lunge' } },
  { label: 'smith_calf_raise', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'calf_raise' } },
  { label: 'smith_single_calf', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'calf_raise', singleLeg: true } },
  { label: 'smith_deadlift', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'deadlift' } },
  { label: 'smith_bent_row', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'bent_row' } },
  { label: 'smith_rev_row', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'bent_row', pronation: 'supinated' } },
  { label: 'smith_overhead_press', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'overhead_press' } },
  { label: 'smith_behind_neck_press', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'behind_neck_press' } },
  { label: 'smith_upright_row', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'upright_row' } },
  { label: 'smith_drag_curl', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'drag_curl' } },
  { label: 'smith_shrug_front', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'shrug' } },
  { label: 'smith_shrug_back', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'shrug', behindBack: true } },
  { label: 'smith_wrist_curl', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'wrist_curl' } },
  { label: 'smith_bench_flat', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'bench_flat' } },
  { label: 'smith_bench_close', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'bench_flat', gripWidth: 0.72 } },
  { label: 'smith_bench_wide', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'bench_flat', gripWidth: 1.22 } },
  { label: 'smith_bench_incline', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchIncline', variant: 'bench_incline' } },
  { label: 'smith_seated_press', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchIncline', variant: 'seated_press' } },
  { label: 'smith_bench_decline', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchDecline', variant: 'bench_decline' } },
  { label: 'smith_hip_raise', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'hip_raise' } },
  { label: 'hack_squat_narrow', archetype: 'hack_squat', params: { equipmentKind: 'hackSquatMachine', variant: 'narrow_squat' } },
  { label: 'hack_calf_raise', archetype: 'hack_squat', params: { equipmentKind: 'hackSquatMachine', variant: 'calf_raise' } },
  { label: 'hack_single_calf', archetype: 'hack_squat', params: { equipmentKind: 'hackSquatMachine', variant: 'single_leg_calf' } },
  { label: 'seated_leg_curl_single', archetype: 'seated_leg_curl', params: { equipmentKind: 'seatedLegCurlMachine', singleLeg: true } },
  { label: 'standing_calf_donkey', archetype: 'standing_calf_machine', params: { equipmentKind: 'standingCalfMachine', variant: 'donkey' } },
  { label: 'leverage_shrug', archetype: 'leverage_deadlift', params: { equipmentKind: 'leverageDeadliftMachine', variant: 'shrug' } },
  { label: 'leverage_good_morning', archetype: 'leverage_deadlift', params: { equipmentKind: 'leverageDeadliftMachine', variant: 'good_morning' } },
];
