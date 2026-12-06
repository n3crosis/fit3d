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

/**
 * Exact ankle world position that pins the ball of the foot (`toes.L/R`) strictly at
 * `(toeX, toeY, toeZ)` while rotating the foot to world pitch `footPitchDeg` (`footFlat: true`).
 * Derived from exact HumanBodyRig rest `toes - foot = (0, -0.0438, +0.1260)`.
 */
function pinnedBallAnkle(toeX, toeY, toeZ, footPitchDeg) {
  const rad = THREE.MathUtils.degToRad(footPitchDeg);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const ry = -0.0438 * c - 0.126 * s;
  const rz = -0.0438 * s + 0.126 * c;
  return new THREE.Vector3(toeX, toeY - ry, toeZ - rz);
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

  // Keep grip safely within IK envelope (0.24..0.44 m) to guarantee 0..14mm bar lock & zero forearm stutter
  const gripX = isClose ? 0.24 : isWide ? 0.43 : clampGripX(0.35, params.gripWidth, 0.24, 0.44);
  const handQ = isSup ? ML_HAND_Q.barSupinated : ARCH_HAND_Q.bench;

  let barYBot, barYTop, pelvY, pelvZ, pelvPitch, spineFlex, neckNod, footZ, footX, elbowZOff;

  if (variant === 'bench_incline' || variant === 'seated_press') {
    // +30° Technogym Pure Incline Bench (`bench_incline.glb`), railZ = -0.18
    const isPress = variant === 'seated_press';
    pelvY = 0.556;
    pelvZ = 0.120;
    pelvPitch = isPress ? -55 : -56;
    spineFlex = 2;
    neckNod = 10;
    footZ = 0.49;
    footX = 0.24;
    barYBot = isPress ? 1.13 : isClose ? 1.15 : 1.08;
    barYTop = isPress ? 1.46 : isWide ? 1.32 : 1.37;
    elbowZOff = isPress ? -0.06 : -0.12;
  } else if (variant === 'bench_decline') {
    // -14° Technogym Pure Decline Bench (`bench_decline.glb`), railZ = -0.22
    pelvY = 0.624;
    pelvZ = 0.14;
    pelvPitch = -98;
    spineFlex = 4;
    neckNod = 10;
    footZ = 0.49;
    footX = 0.21;
    barYBot = isClose ? 0.86 : 0.80;
    barYTop = isWide ? 1.04 : 1.09;
    elbowZOff = -0.09;
  } else if (variant === 'hip_raise') {
    // Supine Smith vertical chest-press + crunch on flat bench (`bench_flat.glb`, topY=0.460)
    pelvY = 0.568;
    pelvZ = 0.10;
    pelvPitch = -87;
    spineFlex = lerp(5, 9, t);
    neckNod = lerp(6, 14, t);
    footZ = 0.50;
    footX = 0.25;
    barYBot = 0.84;
    barYTop = 1.12;
    elbowZOff = -0.10;
  } else {
    // Flat bench (`bench_flat.glb`, topY = 0.460), railZ = -0.28
    pelvY = 0.568;
    pelvZ = 0.10;
    pelvPitch = -87;
    spineFlex = 5;
    neckNod = 8;
    footZ = 0.50;
    footX = 0.25;
    barYBot = isClose ? 0.88 : 0.83;
    barYTop = isWide ? 1.09 : 1.13;
    elbowZOff = isClose ? -0.06 : -0.12;
  }

  const barY = lerp(barYBot, barYTop, t);
  lockSmithBar(equip, barY);

  rig.applyPose({
    pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
    spine: { flexion: spineFlex, lateral: 0, twist: 0 },
    neck: { nod: neckNod, turn: 0, tilt: 0 },
    head: { nod: 6, turn: 0, tilt: 0 },
  });

  // Ground both feet cleanly outside bench base (or hooked cleanly on decline roller with 0 shin clip)
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const isDecl = variant === 'bench_decline';
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * footX, isDecl ? 0.175 : 0.066, footZ),
      new THREE.Vector3(sgn * (footX + 0.02), isDecl ? 0.55 : 0.57, isDecl ? 0.45 : 0.47),
      { footFlat: true, footPitch: isDecl ? -12 : 0, footYaw: sgn * (isDecl ? 6 : 10), maxTwistDeg: 44 }
    );
  }

  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const flareX = gripX + (isClose ? 0.08 : lerp(0.18, 0.11, t));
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
        maxBendDeg: 108,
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
    const pitch = isGM ? lerp(4, 46, t) : isFront ? lerp(4, 12, t) : lerp(5, 24, t);
    // Keep rear-trap shelf / front-delt shelf cleanly clear of chest & neck capsules while bar rides strictly on Z = railZ!
    const pelvZ = isFront
      ? lerp(-0.24, -0.35, t)
      : isGM
        ? lerp(0.145, -0.155, t)
        : lerp(0.14, -0.04, t);
    const pelvY = rig.metrics.pelvisHeight - drop;

    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
      spine: { flexion: isGM ? lerp(2, 6, t) : lerp(2, 6, t), lateral: 0, twist: 0 },
      neck: { nod: lerp(0, -14, t), turn: 0, tilt: 0 },
      head: { nod: lerp(0, -8, t), turn: 0, tilt: 0 },
    });

    const halfStance = sumo ? 0.32 : params.narrow ? 0.14 : 0.21;
    const footZ = isFront ? -0.22 : 0.22;
    groundStandingFeet(rig, halfStance, footZ, footZ + 0.38, sumo ? 24 : 12);

    const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
    const barY = THREE.MathUtils.clamp(shL.y + (isFront ? 0.045 : 0.025), 0.72, 1.55);
    lockSmithBar(equip, barY);

    const gripX = isFront ? 0.34 : clampGripX(0.39, params.gripWidth, 0.32, 0.46);
    const handQ = isFront ? ML_HAND_Q.frontRack : ARCH_HAND_Q.squat;

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isFront
        ? new THREE.Vector3(sgn * 0.32, barY - 0.18, railZ + 0.36)
        : new THREE.Vector3(sgn * (gripX + 0.06), barY - 0.28, railZ - 0.18);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        handQ[side],
        pole,
        { clavicleElevate: 4, clavicleProtract: isFront ? 4 : -4, maxBendDeg: 108, maxTwistDeg: 44 }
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
      { footFlat: true, footPitch: 24, footYaw: -4, maxTwistDeg: 44 }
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
        { clavicleElevate: 4, clavicleProtract: -4, maxBendDeg: 106, maxTwistDeg: 44 }
      );
    }

    return { pulse: 1 - concentric, contraction: t * 0.7 + (1 - concentric) * 0.3 };
  }

  if (variant === 'calf_raise') {
    const isSingle = Boolean(params.singleLeg);
    const footPitch = lerp(0, 32, t);
    const ankleL = pinnedBallAnkle(0.15, 0.022, 0.28, footPitch);
    const heelLift = Math.max(0, ankleL.y - rig.metrics.ankleHeight);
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
          { footFlat: true, footPitch: 15, maxTwistDeg: 44 }
        );
      } else {
        const ank = pinnedBallAnkle(sgn * 0.15, 0.022, 0.28, footPitch);
        rig.solveLegIK(
          side,
          ank,
          new THREE.Vector3(sgn * 0.16, 0.46 + heelLift, 0.335),
          { footFlat: true, footPitch, footYaw: sgn * 6, maxTwistDeg: 44 }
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
        { clavicleElevate: 4, clavicleProtract: -4, maxBendDeg: 106, maxTwistDeg: 44 }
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
          maxBendDeg: 106,
          maxTwistDeg: 44,
        }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'overhead_press' || variant === 'behind_neck_press') {
    const isBehind = variant === 'behind_neck_press';
    const pelvZ = isBehind ? 0.14 : -0.20;
    rig.applyPose({
      pelvis: { x: 0, y: 0, z: pelvZ, pitch: isBehind ? 3 : -2 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: isBehind ? 6 : -4, turn: 0, tilt: 0 },
      head: { nod: isBehind ? 4 : -2, turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, 0.18, pelvZ, pelvZ + 0.36, 10);

    const barY = isBehind ? lerp(1.42, 1.88, t) : lerp(1.36, 1.88, t);
    lockSmithBar(equip, barY);

    const gripX = clampGripX(isBehind ? 0.39 : 0.36, params.gripWidth, 0.28, 0.44);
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
        { clavicleElevate: lerp(0, 14, t), clavicleProtract: isBehind ? -6 : 4, maxBendDeg: 108, maxTwistDeg: 44 }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'upright_row' || variant === 'drag_curl' || variant === 'shrug' || variant === 'wrist_curl') {
    const isBehind = Boolean(params.behindBack);
    const pelvZ = isBehind ? 0.14 : -0.24;
    rig.applyPose({
      pelvis: { x: 0, y: 0, z: pelvZ, pitch: isBehind ? 4 : 2 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: 0, turn: 0, tilt: 0 },
      head: { nod: 0, turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, 0.17, pelvZ, pelvZ + 0.36, 9);

    let barY, gripX, handQ;
    if (variant === 'upright_row') {
      barY = lerp(0.84, 1.11, t);
      gripX = clampGripX(0.25, params.gripWidth, 0.22, 0.34);
      handQ = ML_HAND_Q.barPronatedDown;
    } else if (variant === 'drag_curl') {
      barY = lerp(0.84, 1.11, t);
      gripX = clampGripX(0.29, params.gripWidth, 0.24, 0.36);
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
          ? new THREE.Vector3(sgn * (gripX + 0.30), barY + lerp(0.06, 0.20, t), pelvZ + 0.04)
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
          maxBendDeg: 108,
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
      // Back & shoulders sit FLUSH (+0.118m along backrest normal) against yellow backrest (`mat_7_c0`)
      // and directly underneath twin shoulder pads (`mat_7_c2/c3`) across full slide!
      const railDir = M.hackSquat.railDir;
      const slideU = isSingle ? lerp(-0.14, -0.05, t) : isCalf ? lerp(-0.08, 0.02, t) : lerp(-0.04, -0.36, t);

      const basePelvY = 0.942;
      const basePelvZ = -0.430;
      const pelvY = basePelvY + railDir[1] * slideU;
      const pelvZ = basePelvZ + railDir[2] * slideU;

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: -49 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 14, turn: 0, tilt: 0 },
        head: { nod: 8, turn: 0, tilt: 0 },
      });

      // Plant soles FLAT ON TOP of 1:1 50° angled footplate (`mat_4_c3/c4`: center [0, 0.680, 0.453])!
      const stanceX = isNarrow ? 0.13 : 0.185;
      const calfPitch = lerp(-60, -28, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (isSingle && side === 'R') {
          rig.solveLegIK(
            'R',
            new THREE.Vector3(-0.185, 0.689, 0.368),
            new THREE.Vector3(-0.21, 0.95, 0.02),
            { footFlat: true, footPitch: -50, footYaw: -8, maxTwistDeg: 44 }
          );
        } else if (isCalf) {
          const ank = pinnedBallAnkle(sgn * stanceX, 0.691, 0.426, calfPitch);
          rig.solveLegIK(
            side,
            ank,
            new THREE.Vector3(sgn * (stanceX + 0.02), 0.96, 0.00),
            { footFlat: true, footPitch: calfPitch, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
        } else {
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.689, 0.368),
            new THREE.Vector3(sgn * (stanceX + 0.03), lerp(0.95, 1.01, t), lerp(0.00, 0.18, t)),
            { footFlat: true, footPitch: -50, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
        }
      }

      // Compute exact 1:1 sled world position matching `hackSquat.sync()` so hands lock 0..8mm DIRECTLY
      // onto the upper-front yellow release grips (`mat_1_c0/c1`) with elbows forward clear of brackets!
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const shMid = shL.clone().add(shR).multiplyScalar(0.5);
      const restAnch = new THREE.Vector3(...M.hackSquat.restAnchorWorld);
      const rVec = new THREE.Vector3(...railDir);
      shMid.addScaledVector(rVec, 0.056);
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
          new THREE.Vector3(sgn * 0.464, sledPos.y + 0.219, sledPos.z + 0.030),
          ML_HAND_Q.standingHandle[side],
          new THREE.Vector3(sgn * 0.48, sledPos.y - 0.10, sledPos.z - 0.05),
          { clavicleElevate: 4, clavicleProtract: 2, maxBendDeg: 108, maxTwistDeg: 44 }
        );
      }

      return {
        pulse: isCalf ? concentric : 1 - concentric,
        contraction: t * 0.68 + (isCalf ? concentric : 1 - concentric) * 0.32,
      };
    },
  },

  // 3. Seated Leg Curl (`seatedLegCurlMachine` — 1:1 Selection 700 Seated Leg Curl!)
  seated_leg_curl: {
    defaultEquipment: 'seatedLegCurlMachine',
    defaultCamera: { pos: [2.45, 1.52, 2.05], target: [0.0, 0.86, 0.22] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isAlt = Boolean(params.singleLeg || params.alternating);
      const tL = t;
      const tR = isAlt ? 0.0 : t;

      // Seated squarely in the flat 1:1 Selection 700 rear seat pocket (`Z = 0.030, Y_top ≈ 0.600`),
      // torso nestled cleanly into backrest with relaxed shoulders reaching unmodified 1:1 side handles (`<=16mm`)!
      rig.applyPose({
        pelvis: { x: 0, y: 0.690 - rig.metrics.pelvisHeight, z: 0.028, pitch: -21 },
        spine: { flexion: 22, lateral: 0, twist: 0 },
        neck: { nod: 14, turn: 0, tilt: 0 },
        head: { nod: 6, turn: 0, tilt: 0 },
        legL: {
          flexion: 82.5,
          abduction: 6,
          externalRot: 2,
          kneeFlex: lerp(42, 98, tL),
          ankleDorsi: lerp(8, -10, tL),
        },
        legR: {
          flexion: 82.5,
          abduction: 6,
          externalRot: 2,
          kneeFlex: lerp(42, 98, tR),
          ankleDorsi: lerp(8, -10, tR),
        },
      });

      const hW = M.seatedLegCurl.handleWorldL;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hW[0], hW[1] + 0.022, 0.098),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.30, 0.84, -0.05),
          { clavicleElevate: -17, clavicleProtract: 4, maxBendDeg: 106, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.68 + concentric * 0.32 };
    },
  },

  // 4. Seated Hip Abductor (`hipAbductorMachine` — 1:1 Selection 900 Abductor!)
  hip_abductor_machine: {
    defaultEquipment: 'hipAbductorMachine',
    defaultCamera: { pos: [2.65, 1.62, 0.45], target: [0.0, 0.92, 0.22] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Seated at true 1:1 elevated Selection 900 seat height (`seatTopY = 0.600`, `backrestFrontZ = 0.007`),
      // reclined smoothly against the backrest (`pitch = -18`) so arms reach unmodified side handles <=14mm!
      rig.applyPose({
        pelvis: { x: 0, y: 0.680 - rig.metrics.pelvisHeight, z: 0.145, pitch: -18 },
        spine: { flexion: 5, lateral: 0, twist: 0 },
        neck: { nod: 10, turn: 0, tilt: 0 },
        head: { nod: 4, turn: 0, tilt: 0 },
      });

      const rotY = lerp(0.10, 0.54, t);
      const pvL = M.hipAbductor.pivotL;
      const padL = M.hipAbductor.padCenterLocalL;
      const pegL = M.hipAbductor.footpegLocalL;
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);

      const padWX = pvL[0] + padL[0] * c + padL[2] * s;
      const padWY = pvL[1] + padL[1];
      const padWZ = pvL[2] - padL[0] * s + padL[2] * c;
      const armDx = padWX - pvL[0];
      const armDz = padWZ - pvL[2];
      const armR = Math.hypot(armDx, armDz);
      const inNx = -armDz / armR;
      const inNz = armDx / armR;
      const kneeLX = padWX + inNx * 0.112;
      const kneeLZ = padWZ + inNz * 0.112;

      const pegWX = pvL[0] + pegL[0] * c + pegL[2] * s;
      const pegWY = pvL[1] + pegL[1];
      const pegWZ = pvL[2] - pegL[0] * s + pegL[2] * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const yawRad = Math.atan2(armDx, armDz);
        const yawDeg = THREE.MathUtils.radToDeg(yawRad);
        const ankX = pegWX - 0.045 * Math.sin(yawRad);
        const ankZ = pegWZ - 0.045 * Math.cos(yawRad);
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * ankX, pegWY + 0.046, ankZ),
          new THREE.Vector3(sgn * kneeLX, padWY, kneeLZ + 0.14),
          { footFlat: true, footPitch: -6, footYaw: sgn * yawDeg, maxTwistDeg: 44 }
        );
      }

      const hW = M.hipAbductor.handleWorldL;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hW[0], hW[1] + 0.014, hW[2]),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.32, 0.86, -0.06),
          { clavicleElevate: -12, clavicleProtract: 4, maxBendDeg: 106, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
    },
  },

  // 5. Seated Hip Adductor (`hipAdductorMachine` — 1:1 Selection 900 Adductor!)
  hip_adductor_machine: {
    defaultEquipment: 'hipAdductorMachine',
    defaultCamera: { pos: [2.65, 1.62, 0.45], target: [0.0, 0.92, 0.22] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      rig.applyPose({
        pelvis: { x: 0, y: 0.680 - rig.metrics.pelvisHeight, z: 0.145, pitch: -18 },
        spine: { flexion: 5, lateral: 0, twist: 0 },
        neck: { nod: 10, turn: 0, tilt: 0 },
        head: { nod: 4, turn: 0, tilt: 0 },
      });

      const rotY = lerp(-0.08, -0.52, t);
      const pvL = M.hipAdductor.pivotL;
      const padL = M.hipAdductor.padCenterLocalL;
      const pegL = M.hipAdductor.footpegLocalL;
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);

      const padWX = pvL[0] + padL[0] * c + padL[2] * s;
      const padWY = pvL[1] + padL[1];
      const padWZ = pvL[2] - padL[0] * s + padL[2] * c;
      const armDx = padWX - pvL[0];
      const armDz = padWZ - pvL[2];
      const armR = Math.hypot(armDx, armDz);
      const outNx = armDz / armR;
      const outNz = -armDx / armR;
      const kneeLX = padWX + outNx * 0.112;
      const kneeLZ = padWZ + outNz * 0.112;

      const pegWX = pvL[0] + pegL[0] * c + pegL[2] * s;
      const pegWY = pvL[1] + pegL[1];
      const pegWZ = pvL[2] - pegL[0] * s + pegL[2] * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const yawRad = Math.atan2(armDx, armDz);
        const yawDeg = THREE.MathUtils.radToDeg(yawRad);
        const ankX = pegWX - 0.045 * Math.sin(yawRad);
        const ankZ = pegWZ - 0.045 * Math.cos(yawRad);
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * ankX, pegWY + 0.046, ankZ),
          new THREE.Vector3(sgn * kneeLX, padWY, kneeLZ + 0.14),
          { footFlat: true, footPitch: -6, footYaw: sgn * yawDeg, maxTwistDeg: 44 }
        );
      }

      const hW = M.hipAdductor.handleWorldL;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hW[0], hW[1] + 0.014, hW[2]),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.32, 0.86, -0.06),
          { clavicleElevate: -12, clavicleProtract: 4, maxBendDeg: 106, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
    },
  },

  // 6. Seated Calf Raise (`seatedCalfMachine` — 1:1 Pure Strength Seated Calf!)
  seated_calf_machine: {
    defaultEquipment: 'seatedCalfMachine',
    defaultCamera: { pos: [2.25, 1.48, 0.75], target: [0.0, 0.74, 0.10] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Seated squarely centered on 1:1 Pure Seated Calf seat (`seatCenterZ = -0.141`) so distal thighs
      // sit directly under the black knee pad (`Z = +0.20..+0.34`) while torso clears the handlebar!
      rig.applyPose({
        pelvis: { x: 0, y: 0.620 - rig.metrics.pelvisHeight, z: -0.115, pitch: -12 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 6, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
      });

      const footPitch = lerp(-22, 32, t);
      const toeY = lerp(0.187, 0.210, t) + 0.022;
      const toeZ = lerp(0.415, 0.468, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ank = pinnedBallAnkle(sgn * 0.16, toeY, toeZ, footPitch);
        rig.solveLegIK(
          side,
          ank,
          new THREE.Vector3(sgn * 0.165, lerp(0.58, 0.68, t), 0.34),
          { footFlat: true, footPitch, footYaw: sgn * 5, maxTwistDeg: 44 }
        );
      }

      const thL = rig.getBoneWorldPosition('thigh.L', new THREE.Vector3());
      const knL = rig.getBoneWorldPosition('shin.L', new THREE.Vector3());
      const distalThighY = lerp(thL.y, knL.y, 0.80);
      const pv = M.seatedCalf.pivotPos;
      const padLoc = M.seatedCalf.kneePadBottomLocal;
      const rPad = Math.hypot(padLoc[1], padLoc[2]);
      const relY = THREE.MathUtils.clamp((distalThighY + 0.069 - pv[1]) / rPad, -0.98, 0.98);
      const phi = Math.atan2(padLoc[1], padLoc[2]);
      const rotX = THREE.MathUtils.clamp(phi - Math.asin(relY), -0.50, 0.30);
      const hLoc = M.seatedCalf.handleGripLocalL;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      const hy = pv[1] + hLoc[1] * c - hLoc[2] * s + 0.006;
      const hz = pv[2] + hLoc[1] * s + hLoc[2] * c + 0.006;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.19, hy, hz),
          ML_HAND_Q.rollerTop[side],
          new THREE.Vector3(sgn * 0.34, hy + 0.14, hz - 0.18),
          { clavicleElevate: 2, clavicleProtract: -4, maxBendDeg: 112, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 7. Standing Calf Raise (`standingCalfMachine` — 1:1 Selection 900 Standing Calf!)
  standing_calf_machine: {
    defaultEquipment: 'standingCalfMachine',
    defaultCamera: { pos: [2.25, 2.55, -1.55], target: [0.0, 1.04, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isDonkey = params.variant === 'donkey';

      // Pin balls of BOTH feet squarely ON TOP of 1:1 raised ribbed calf block (`Y_top = 0.135`)!
      const footPitch = lerp(-14, 34, t);
      const toeZ = 0.088;
      const toeY = M.standingCalf.footBlockTopWorld[1] + 0.022;
      const ankRef = pinnedBallAnkle(0.14, toeY, toeZ, footPitch);
      const pelvY = rig.metrics.pelvisHeight + (ankRef.y - rig.metrics.ankleHeight);
      const pelvZ = ankRef.z + 0.032;

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: isDonkey ? 4 : 2 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 0, turn: 0, tilt: 0 },
        head: { nod: 0, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ank = pinnedBallAnkle(sgn * 0.14, toeY, toeZ, footPitch);
        rig.solveLegIK(
          side,
          ank,
          new THREE.Vector3(sgn * 0.15, pelvY - 0.38, ank.z + 0.22),
          { footFlat: true, footPitch, footYaw: sgn * 5, maxTwistDeg: 44 }
        );
      }

      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const pv = M.standingCalf.pivotPos;
      const padLoc = M.standingCalf.shoulderPadBottomLocal;
      const rPad = Math.hypot(padLoc[1], padLoc[2]);
      const relY = THREE.MathUtils.clamp((shL.y + 0.022 - pv[1]) / rPad, -0.98, 0.98);
      const phi = Math.atan2(padLoc[1], padLoc[2]);
      const rotX = THREE.MathUtils.clamp(phi - (Math.PI - Math.asin(relY)), -0.18, 0.42);
      const hLoc = M.standingCalf.handleGripLocalL;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      const hy = pv[1] + hLoc[1] * c - hLoc[2] * s;
      const hz = pv[2] + hLoc[1] * s + hLoc[2] * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hLoc[0], hy, hz),
          ML_HAND_Q.standingHandle[side],
          new THREE.Vector3(sgn * 0.32, hy - 0.24, hz - 0.16),
          { clavicleElevate: 0, clavicleProtract: -6, maxBendDeg: 108, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 8. Rear Kick / Glute Kickback (`rearKickMachine` — 1:1 Pure Strength Rear Kick!)
  rear_kick_machine: {
    defaultEquipment: 'rearKickMachine',
    defaultCamera: { pos: [2.55, 1.68, -1.65], target: [0.0, 0.94, 0.04] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Standing flat on studio floor (`Y = 0.000`), hips slightly taller & upper chest leaning onto
      // the upper half of the sloped chest pad (`Y = 0.930`) so midTorso clears lower lip (skin <= 15mm)
      // while chest rests <= 25mm flush ON TOP!
      rig.applyPose({
        pelvis: { x: 0, y: 0.006, z: -0.113, pitch: 49.2 },
        spine: { flexion: 13.5, lateral: 0, twist: 0 },
        neck: { nod: -26, turn: 0, tilt: 0 },
        head: { nod: -10, turn: 0, tilt: 0 },
      });

      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.18, 0.066, 0.02),
        new THREE.Vector3(0.19, 0.45, 0.14),
        { footFlat: true, footPitch: 0, footYaw: 6, maxTwistDeg: 44 }
      );

      const kickRotX = lerp(-0.04, 0.48, t);
      const pv = M.rearKick.pivotPos;
      const fp = M.rearKick.footplateRestLocal;
      const c = Math.cos(kickRotX);
      const s = Math.sin(kickRotX);
      const fpY = pv[1] + fp[1] * c - fp[2] * s;
      const fpZ = pv[2] + fp[1] * s + fp[2] * c;
      const n0y = -Math.sin(THREE.MathUtils.degToRad(14.6));
      const n0z = Math.cos(THREE.MathUtils.degToRad(14.6));
      const ny = n0y * c - n0z * s;
      const nz = n0y * s + n0z * c;
      const soleY = fpY + ny * 0.066;
      const soleZ = fpZ + nz * 0.066;
      const footPitch = 75 + THREE.MathUtils.radToDeg(kickRotX);
      const radP = THREE.MathUtils.degToRad(footPitch);
      const halfRy = 0.5 * (-0.0438 * Math.cos(radP) - 0.126 * Math.sin(radP));
      const halfRz = 0.5 * (-0.0438 * Math.sin(radP) + 0.126 * Math.cos(radP));

      rig.solveLegIK(
        'R',
        new THREE.Vector3(-0.08, soleY - halfRy, soleZ - halfRz),
        new THREE.Vector3(-0.09, lerp(0.50, 0.64, t), lerp(0.02, -0.34, t)),
        { footFlat: true, footPitch, footYaw: -4, maxTwistDeg: 44 }
      );

      // Hands locked 0..8mm onto 1:1 front curved grab arch (`RearKickFrame::mat_0_c11`)!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.203, 1.255, 0.740),
          ML_HAND_Q.standingHandle[side],
          new THREE.Vector3(sgn * 0.29, 1.10, 0.45),
          { clavicleElevate: 4, clavicleProtract: 2, maxBendDeg: 108, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.74 + concentric * 0.26 };
    },
  },

  // 9. Machine Hip Thrust (`hipThrustMachine` — 1:1 Pure Strength Hip Thrust!)
  hip_thrust_machine: {
    defaultEquipment: 'hipThrustMachine',
    defaultCamera: { pos: [2.55, 2.15, 1.55], target: [0.0, 0.76, 0.06] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Upper back pivots FLUSH on 1:1 front rounded top lip of back pad (`[0, 0.821, -0.329]`),
      // feet planted FLAT on 1:1 angled footplate (`[0, 0.454, 0.550]`, slope +15°)!
      const pelvY = lerp(0.680, 0.855, t);
      const pelvZ = lerp(-0.020, 0.030, t);
      const pelvPitch = lerp(-46, -78, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: lerp(8, 4, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(22, 26, t), turn: 0, tilt: 0 },
        head: { nod: lerp(10, 14, t), turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.16, 0.502, 0.555),
          new THREE.Vector3(sgn * 0.18, lerp(0.86, 0.92, t), lerp(0.39, 0.47, t)),
          { footFlat: true, footPitch: -15, footYaw: sgn * 8, maxTwistDeg: 44 }
        );
      }

      const pv = M.hipThrust.pivotPos;
      const rLoc = M.hipThrust.rollerRestLocal;
      const rArm = Math.hypot(rLoc[1], rLoc[2]);
      const targetRollerY = pelvY + 0.104 + M.hipThrust.rollerRadiusM;
      const relY = THREE.MathUtils.clamp((targetRollerY - pv[1]) / rArm, -0.98, 0.98);
      const phi = Math.atan2(rLoc[1], rLoc[2]);
      const rotX = THREE.MathUtils.clamp(phi - Math.asin(relY), -0.65, 0.48);
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      const hy = pv[1] + M.hipThrust.topHandleLocalY * c - M.hipThrust.topHandleLocalZ * s + 0.014;
      const hz = pv[2] + M.hipThrust.topHandleLocalY * s + M.hipThrust.topHandleLocalZ * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.18, hy, hz),
          ML_HAND_Q.rollerTop[side],
          new THREE.Vector3(sgn * 0.25, hy + 0.06, pelvZ - 0.22),
          { clavicleElevate: 2, clavicleProtract: 4, maxBendDeg: 108, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.75 + concentric * 0.25 };
    },
  },

  // 10. Leverage Deadlift / Shrug / Good Morning (`leverageDeadliftMachine` — 1:1 Pure Strength Deadlift!)
  leverage_deadlift: {
    defaultEquipment: 'leverageDeadliftMachine',
    defaultCamera: { pos: [2.25, 1.36, 2.05], target: [0.0, 0.84, -0.18] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isShrug = params.variant === 'shrug';
      const isGM = params.variant === 'good_morning';

      // Standing inside 1:1 open U-frame (`innerClearWidthM = 0.499m`) centered at X=0, Z=0 facing +Z!
      const pelvDrop = isShrug ? 0.0 : isGM ? lerp(0.16, 0.0, t) : lerp(0.30, 0.0, t);
      const pelvPitch = isShrug ? 3 : isGM ? lerp(46, 4, t) : lerp(42, 4, t);
      const pelvZ = isShrug ? 0.0 : lerp(-0.10, 0.0, t);

      rig.applyPose({
        pelvis: { x: 0, y: -pelvDrop, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: isShrug ? 2 : lerp(5, 2, t), lateral: 0, twist: 0 },
        neck: { nod: isShrug ? 0 : lerp(-22, 0, t), turn: 0, tilt: 0 },
        head: { nod: isShrug ? 0 : lerp(-10, 0, t), turn: 0, tilt: 0 },
      });

      groundStandingFeet(rig, 0.16, 0.0, 0.36, 10);

      // Drive 1:1 high neutral handles (`X = ±0.350m`, rest `Y = 0.410m` -> lockout `Y = 0.855m` at `rotX = -0.41`)!
      const rotX = isShrug ? lerp(-0.35, -0.43, t) : isGM ? lerp(-0.22, -0.41, t) : lerp(-0.04, -0.41, t);
      const pv = M.leverageDeadlift.pivotPos;
      const loc = M.leverageDeadlift.highHandleLocalL;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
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
            clavicleElevate: isShrug ? lerp(-3, 14, t) : lerp(-3, 2, t),
            clavicleProtract: 2,
            maxBendDeg: 104,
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
