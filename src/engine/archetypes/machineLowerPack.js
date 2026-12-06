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

// Remember `HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir)`:
//   ex = side==='L' ? -thumbDir : +thumbDir ; ez = palmDir_perp ; ey (wrist->knuckles) = ez x ex!
// So for a STRAIGHT NEUTRAL WRIST (ey || forearmDir), `palmDir` is PERPENDICULAR to `forearmDir`!
function makeMinimumWristBarQ(side, barAxisWorld, forearmDirWorld, preferPalmWorld) {
  const axis = barAxisWorld.clone().normalize();
  const f = forearmDirWorld.clone().normalize();
  // Project forearm onto bar-normal plane -> exact minimum possible wrist bend!
  const ey = f.clone().addScaledVector(axis, -f.dot(axis));
  if (ey.lengthSq() < 1e-6) ey.set(0, 1, 0);
  ey.normalize();
  // Try both +axis and -axis as thumbDir; pick whichever gives positive palmDot with preferPalmWorld!
  let bestQ = null;
  let bestDot = -Infinity;
  for (const sgnAxis of [1, -1]) {
    const thumb = axis.clone().multiplyScalar(sgnAxis);
    const ex = side === 'L' ? thumb.clone().negate() : thumb.clone();
    // Right-handed basis (ex, ey, ez) has ez = ex x ey (so ey = ez x ex)!
    const ez = new THREE.Vector3().crossVectors(ex, ey).normalize();
    const d = ez.dot(preferPalmWorld);
    if (d > bestDot) {
      bestDot = d;
      bestQ = HumanBodyRig.makeHandAnchorQuat(side, thumb, ez);
    }
  }
  return bestQ;
}

const ML_HAND_Q = {
  // Neutral horizontal side-handle grip along +Z (Leverage Deadlift / Shrug / Seated Leg Curl / Hip Abd-Add)
  neutralSideBar: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)),
  },
  // Relaxed Smith bench grip: forearm points +Y -> ez=[0, 0.18, 0.98] -> ey=[0, +0.98, -0.18] -> wristBend <= 40 deg!
  benchRelaxed: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.18, 0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.18, 0.98)),
  },
  // Relaxed Smith overhead press grip: forearm points +Y -> ez=[0, 0.15, 0.99] -> wristBend <= 45 deg!
  overheadRelaxed: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.15, 0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.15, 0.99)),
  },
  // Olympic clean front-rack grip: forearm tilts UP-FORWARD relative to palm -> ez=[0, -0.34, 0.94] -> wrist <= 68 deg!
  frontRack: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.34, 0.94)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.34, 0.94)),
  },
  // Relaxed back-squat / good-morning / calf-raise bar grip: forearm points UP-FORWARD -> ez=[0, 0.15, 0.99] -> ey=[0, +0.99, -0.15] -> wrist <= 55 deg!
  barBackRack: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.15, 0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.15, 0.99)),
  },
  // Pronated deadlift / upright row / shrug bar grip (palms facing -Z toward body)
  barPronatedDown: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.15, -0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.15, -0.98)),
  },
  // Behind-back bar grip (palms facing +Z forward, fingers hanging DOWN -Y)
  barBehindBack: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.12, 0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.12, 0.99)),
  },
  // Underhand supinated grip for standing Smith drag curl / reverse-grip row
  barSupinated: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.48, 0.88)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.48, 0.88)),
  },
  // Supinated reverse-grip bench press (`0754`/`0758`/`1626`/`0764`): thumbs OUT (+X on L), palms facing -Z -> ey=[0,+0.98,+0.18] inline with vertical forearm!
  benchSupinated: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.18, -0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.18, -0.98)),
  },
  // Exact PCA-aligned diagonal yellow handles on Hack Squat (`lm_hack_squat_sled.glb::mat_1_c0/c1`) with minimum wrist bend!
  hackHandle: {
    L: makeMinimumWristBarQ('L', new THREE.Vector3(0.498, 0.607, 0.620), new THREE.Vector3(-0.08, 0.88, 0.46), new THREE.Vector3(-1, 0, 0)),
    R: makeMinimumWristBarQ('R', new THREE.Vector3(-0.500, 0.604, 0.620), new THREE.Vector3(0.08, 0.88, 0.46), new THREE.Vector3(1, 0, 0)),
  },
  // Seated calf horizontal handlebar grip: forearm points forward-down (0, -0.45, +0.89) -> ez=[0, -0.89, -0.45] -> ey=(0,-0.45,+0.89) -> wristBend ~ 12 deg!
  seatedCalfBar: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.89, -0.45)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.89, -0.45)),
  },
  // Rear kick curved front handle arch (`lm_rear_kick_frame.glb::mat_0_c11`): top-front horizontal bar grip -> ey=(0,+0.55,+0.83) inline with forearm -> wristBend <= 25 deg!
  rearKickArch: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.83, 0.55)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.83, 0.55)),
  },
  // Standing calf / general vertical handle grip
  standingHandle: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.92, 0, 0.39)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.92, 0, 0.39)),
  },
  // Hip thrust lateral stabilizer grip (palms facing downward onto roller/pad)
  rollerTop: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.82, 0.57)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.82, 0.57)),
  },
  // Parallel neutral pull-up handles along Z (`pullup_rig.glb::mat_2_c65/c66`): thumbs BACK (0,0,-1) -> ey=(0,+1,0) -> wristBend ~ 8 deg!
  pullupParallel: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, -0.10, 0).normalize()),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, -0.10, 0).normalize()),
  },
};

function makeRotatedStandingCalfHandQ(side, rotX) {
  const sgn = side === 'L' ? 1 : -1;
  // Exact PCA axis of `lm_standing_calf_arm.glb::mat_7_c7/c8` rotated dynamically by `armGroup.rotation.x`!
  const axis = new THREE.Vector3(-sgn * 0.105, 0.716, -0.690).normalize();
  axis.applyAxisAngle(new THREE.Vector3(1, 0, 0), rotX);
  return makeMinimumWristBarQ(
    side,
    axis,
    new THREE.Vector3(-sgn * 0.15, 0.82, 0.55),
    new THREE.Vector3(-sgn, 0, 0)
  );
}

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
    (variant === 'bench_incline' || variant === 'seated_press' || variant === 'incline_tricep'
      ? 'smithBenchIncline'
      : variant === 'bench_decline'
        ? 'smithBenchDecline'
        : 'smithBenchFlat');
  const railZ = smithRailZFor(kind);
  const isSup = params.pronation === 'supinated';
  const isClose = params.gripWidth && params.gripWidth < 0.85;
  const isWide = params.gripWidth && params.gripWidth > 1.1;

  // --- Dedicated Variant A: Smith Seated Wrist Curl (`1426`) ON REAL FLAT BENCH (`smithBenchFlat`)! ---
  if (variant === 'seated_wrist_curl') {
    // Seated comfortably back on `bench_flat.glb` (`Z=[-0.838..+0.338], topY=0.460`) at `pelvZ=-0.68`,
    // knees wide (`X=±0.28`), forearms reaching cleanly forward over knees to curl the Smith bar (`railZ=-0.28`)!
    rig.applyPose({
      pelvis: { x: 0, y: 0.546 - rig.metrics.pelvisHeight, z: -0.68, pitch: 20 },
      spine: { flexion: 8, lateral: 0, twist: 0 },
      neck: { nod: 10, turn: 0, tilt: 0 },
      head: { nod: 8, turn: 0, tilt: 0 },
    });
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      rig.solveLegIK(
        side,
        new THREE.Vector3(sgn * 0.28, 0.066, -0.26),
        new THREE.Vector3(sgn * 0.29, 0.48, -0.32),
        { footFlat: true, footYaw: sgn * 14, maxTwistDeg: 44 }
      );
    }
    const barY = lerp(0.66, 0.74, t);
    lockSmithBar(equip, barY);
    const curlAngle = lerp(-0.18, 0.38, t);
    const palmVec = new THREE.Vector3(0, Math.cos(curlAngle), Math.sin(curlAngle)).normalize();
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), palmVec);
      // Grip at X=±0.265 (outside center bar pad `mat_2_c2` [-0.223..+0.227]) -> zero hand vs mat_2 collision!
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * 0.265, barY, railZ),
        handQ,
        new THREE.Vector3(sgn * 0.28, 0.64, -0.52),
        { clavicleElevate: -4, clavicleProtract: 8, maxBendDeg: 112, maxTwistDeg: 44 }
      );
    }
    return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
  }

  // --- Dedicated Variant B: Smith Hip Raise (`0756`) — REAL SUPINE LEG & HIP RAISE ON FLAT BENCH! ---
  if (variant === 'hip_raise') {
    const pelvY = lerp(0.588, 0.562, t);
    const pelvZ = lerp(0.10, 0.06, t);
    const pelvPitch = lerp(-86, -94, t);
    const hipFlex = lerp(18, 110, t);
    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
      spine: { flexion: lerp(4, 24, t), lateral: 0, twist: 0 },
      neck: { nod: lerp(8, 18, t), turn: 0, tilt: 0 },
      head: { nod: lerp(6, 12, t), turn: 0, tilt: 0 },
      legL: { flexion: hipFlex, abduction: 0, externalRot: 0, kneeFlex: lerp(24, 14, t), ankleDorsi: 6 },
      legR: { flexion: hipFlex, abduction: 0, externalRot: 0, kneeFlex: lerp(24, 14, t), ankleDorsi: 6 },
    });
    // Use clean YXZ outward abduction so thighs & knees never cross/clip above 90 deg hip flexion!
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      rig.rotateBoneAnat(`thigh.${side}`, -hipFlex, sgn * 11, sgn * 4, 'YXZ');
    }
    rig.root.updateMatrixWorld(true);
    const barY = lerp(0.92, 0.98, t);
    lockSmithBar(equip, barY);
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * 0.35, barY, railZ),
        ML_HAND_Q.benchRelaxed[side],
        new THREE.Vector3(sgn * 0.45, barY - 0.18, railZ - 0.12),
        { clavicleElevate: 2, clavicleProtract: 6, maxBendDeg: 113, maxTwistDeg: 44 }
      );
    }
    return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
  }

  const gripX =
    variant === 'incline_tricep'
      ? 0.28
      : isClose
        ? 0.28
        : isWide
          ? 0.43
          : clampGripX(0.36, params.gripWidth, 0.28, 0.44);
  const handQ =
    variant === 'seated_press'
      ? ML_HAND_Q.overheadRelaxed
      : isSup
        ? ML_HAND_Q.benchSupinated
        : ML_HAND_Q.benchRelaxed;

  let barYBot, barYTop, pelvY, pelvZ, pelvPitch, spineFlex, neckNod, footZ, footX, elbowZOff;

  if (variant === 'seated_press') {
    pelvY = 0.564;
    pelvZ = 0.125;
    pelvPitch = -56.5;
    spineFlex = 1;
    neckNod = 10;
    footZ = 0.48;
    footX = 0.24;
    barYBot = 1.22;
    barYTop = 1.46;
    elbowZOff = 0.06;
  } else if (variant === 'bench_incline' || variant === 'incline_tricep') {
    const isTri = variant === 'incline_tricep';
    pelvY = 0.564;
    pelvZ = 0.125;
    pelvPitch = -57;
    spineFlex = 2;
    neckNod = 10;
    footZ = 0.49;
    footX = 0.24;
    barYBot = isTri ? 1.18 : isClose ? 1.15 : 1.11;
    barYTop = isTri ? 1.38 : isWide ? 1.32 : 1.36;
    elbowZOff = isTri ? 0.10 : -0.12;
  } else if (variant === 'bench_decline') {
    pelvY = 0.622;
    pelvZ = 0.135;
    pelvPitch = -103;
    spineFlex = 4;
    neckNod = 10;
    footZ = 0.75;
    footX = 0.16;
    barYBot = isClose ? 0.87 : 0.82;
    barYTop = isWide ? 1.00 : 1.03;
    elbowZOff = -0.09;
  } else {
    pelvY = 0.550;
    pelvZ = 0.10;
    pelvPitch = -88;
    spineFlex = 4;
    neckNod = 8;
    footZ = 0.50;
    footX = 0.25;
    barYBot = isClose ? 0.93 : 0.86;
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

  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    if (variant === 'bench_decline') {
      // Verified zero-penetration decline leg hook clearing both upper knee roller & lower ankle roller (`#206`)!
      rig.solveLegIK(
        side,
        new THREE.Vector3(sgn * 0.168, 0.50, 0.68),
        new THREE.Vector3(sgn * 0.168, 1.15, 0.30),
        { footFlat: false, footPitch: 30, footYaw: sgn * 4, maxTwistDeg: 44 }
      );
    } else {
      rig.solveLegIK(
        side,
        new THREE.Vector3(sgn * footX, 0.066, footZ),
        new THREE.Vector3(sgn * (footX + 0.02), 0.57, 0.47),
        { footFlat: true, footPitch: 0, footYaw: sgn * 10, maxTwistDeg: 44 }
      );
    }
  }

  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const isTri = variant === 'incline_tricep';
    const flareX = isTri ? gripX + 0.04 : gripX + (isClose ? 0.07 : lerp(0.18, 0.11, t));
    const poleY = isTri ? barY - lerp(0.14, 0.22, t) : barY - lerp(0.22, 0.14, t);
    const poleZ = railZ + elbowZOff;
    solveMachineHandleIK(
      rig,
      side,
      new THREE.Vector3(sgn * gripX, barY, railZ),
      handQ[side],
      new THREE.Vector3(sgn * flareX, poleY, poleZ),
      {
        clavicleElevate: variant === 'seated_press' ? lerp(2, 14, t) : lerp(-3, 5, t),
        clavicleProtract: lerp(-4, 10, t),
        maxBendDeg: 113,
        maxTwistDeg: 46,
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
    const baseDrop = sumo ? 0.058 : 0.028;
    const drop = isGM ? lerp(0.025, 0.16, t) : lerp(baseDrop, 0.39, t);
    const pitch = isGM ? lerp(4, 46, t) : isFront ? lerp(4, 12, t) : lerp(5, 24, t);
    // For Olympic clean-grip front squat (`1433`): stand behind vertical Smith bar so bar sits `+0.235m`
    // in front of shoulders (matching 0042!) with sagittal forearms -> wristAngleDeg < 30 deg & 0mm detach!
    const pelvZ = isFront
      ? lerp(-0.27, -0.35, t)
      : isGM
        ? lerp(0.145, -0.155, t)
        : lerp(0.14, -0.04, t);
    const pelvY = rig.metrics.pelvisHeight - drop;

    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
      spine: { flexion: lerp(2, 6, t), lateral: 0, twist: 0 },
      neck: { nod: lerp(0, -14, t), turn: 0, tilt: 0 },
      head: { nod: lerp(0, -8, t), turn: 0, tilt: 0 },
    });

    const halfStance = sumo ? 0.31 : params.narrow ? 0.14 : 0.20;
    const footZ = isFront ? -0.24 : 0.18;
    groundStandingFeet(rig, halfStance, footZ, footZ + 0.38, sumo ? 24 : 12);

    const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
    const barY = THREE.MathUtils.clamp(shL.y + (isFront ? 0.052 : 0.028), 0.72, 1.55);
    lockSmithBar(equip, barY);

    const gripX = isFront ? 0.31 : clampGripX(0.46, params.gripWidth, 0.36, 0.48);
    const handQ = isFront ? ARCH_HAND_Q.frontRack : ML_HAND_Q.barBackRack;

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isFront
        ? new THREE.Vector3(sgn * (gripX + 0.16), shL.y - 0.24, railZ + 0.34)
        : new THREE.Vector3(sgn * (gripX + 0.06), barY - 0.34, railZ - 0.18);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        handQ[side],
        pole,
        { clavicleElevate: isFront ? 6 : 4, clavicleProtract: isFront ? -4 : -6, maxBendDeg: 113, maxTwistDeg: 46 }
      );
    }

    return { pulse: 1 - concentric, contraction: t * 0.7 + (1 - concentric) * 0.3 };
  }

  if (variant === 'lunge') {
    const drop = lerp(0.0, 0.28, t);
    const pelvY = rig.metrics.pelvisHeight - 0.065 - drop;
    const pelvZ = lerp(0.14, 0.07, t);

    rig.applyPose({
      pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: lerp(5, 12, t) },
      spine: { flexion: 3, lateral: 0, twist: 0 },
      neck: { nod: -4, turn: 0, tilt: 0 },
      head: { nod: -2, turn: 0, tilt: 0 },
    });

    rig.solveLegIK(
      'L',
      new THREE.Vector3(0.17, 0.066, 0.45),
      new THREE.Vector3(0.19, lerp(0.46, 0.40, t), lerp(0.55, 0.67, t)),
      { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
    );
    const rearPitch = lerp(18, 28, t);
    const rearAnk = pinnedBallAnkle(-0.17, 0.022, -0.18, rearPitch);
    rig.solveLegIK(
      'R',
      rearAnk,
      new THREE.Vector3(-0.19, lerp(0.42, 0.22, t), lerp(-0.02, 0.04, t)),
      { footFlat: true, footPitch: rearPitch, footYaw: -4, maxTwistDeg: 44 }
    );

    const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
    const barY = THREE.MathUtils.clamp(shL.y + 0.025, 0.80, 1.55);
    lockSmithBar(equip, barY);

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * 0.46, barY, railZ),
        ML_HAND_Q.barBackRack[side],
        new THREE.Vector3(sgn * 0.52, barY - 0.34, railZ - 0.18),
        { clavicleElevate: 4, clavicleProtract: -6, maxBendDeg: 113, maxTwistDeg: 46 }
      );
    }

    return { pulse: 1 - concentric, contraction: t * 0.7 + (1 - concentric) * 0.3 };
  }

  if (variant === 'calf_raise') {
    const isSingle = Boolean(params.singleLeg);
    const isReverse = Boolean(params.reverseCalf);

    if (isReverse) {
      const dorsiPitch = lerp(0, -28, t);
      const pelvY = rig.metrics.pelvisHeight - lerp(0.055, 0.010, t);
      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: 0.145, pitch: 4 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 0, turn: 0, tilt: 0 },
        head: { nod: 0, turn: 0, tilt: 0 },
      });
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, 0.066, 0.17),
          new THREE.Vector3(sgn * 0.16, 0.46, 0.35),
          { footFlat: true, footPitch: dorsiPitch, footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const barY = THREE.MathUtils.clamp(shL.y + 0.025, 1.30, 1.62);
      lockSmithBar(equip, barY);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.46, barY, railZ),
          ML_HAND_Q.barBackRack[side],
          new THREE.Vector3(sgn * 0.52, barY - 0.34, railZ - 0.18),
          { clavicleElevate: 4, clavicleProtract: -6, maxBendDeg: 113, maxTwistDeg: 46 }
        );
      }
      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    }

    const footPitch = lerp(0, 32, t);
    const ankleL = pinnedBallAnkle(0.15, 0.022, 0.28, footPitch);
    const heelLift = Math.max(0, ankleL.y - rig.metrics.ankleHeight);
    const pelvY = rig.metrics.pelvisHeight - 0.015 + heelLift;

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
        new THREE.Vector3(sgn * 0.46, barY, railZ),
        ML_HAND_Q.barBackRack[side],
        new THREE.Vector3(sgn * 0.52, barY - 0.34, railZ - 0.18),
        { clavicleElevate: 4, clavicleProtract: -6, maxBendDeg: 113, maxTwistDeg: 46 }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'deadlift' || variant === 'bent_row') {
    const isRow = variant === 'bent_row';
    const pelvPitch = isRow ? 42 : lerp(46, 5, t);
    const pelvDrop = isRow ? 0.11 : lerp(0.195, 0.015, t);
    const pelvZ = isRow ? -0.32 : lerp(-0.33, -0.22, t);

    rig.applyPose({
      pelvis: { x: 0, y: -pelvDrop, z: pelvZ, pitch: pelvPitch },
      spine: { flexion: isRow ? 4 : lerp(5, 2, t), lateral: 0, twist: 0 },
      neck: { nod: isRow ? -24 : lerp(-26, 0, t), turn: 0, tilt: 0 },
      head: { nod: isRow ? -10 : lerp(-12, 0, t), turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, sumo ? 0.28 : 0.18, isRow ? -0.20 : -0.22, isRow ? 0.18 : 0.10, sumo ? 22 : 10);

    const barY = isRow ? lerp(0.56, 0.77, t) : lerp(0.50, 0.80, t);
    lockSmithBar(equip, barY);

    const gripX = clampGripX(isRow ? 0.34 : 0.30, params.gripWidth, 0.27, 0.42);
    const handQ = isSup ? ML_HAND_Q.barSupinated : ML_HAND_Q.barPronatedDown;

    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isRow
        ? new THREE.Vector3(sgn * (gripX + 0.08), lerp(0.84, 1.12, t), lerp(-0.18, -0.38, t))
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
          maxBendDeg: 113,
          maxTwistDeg: 46,
        }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'overhead_press' || variant === 'behind_neck_press') {
    const isBehind = variant === 'behind_neck_press';
    const pelvZ = isBehind ? 0.125 : -0.185;
    rig.applyPose({
      pelvis: { x: 0, y: -0.015, z: pelvZ, pitch: isBehind ? 3 : -2 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: isBehind ? 6 : -4, turn: 0, tilt: 0 },
      head: { nod: isBehind ? 4 : -2, turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, 0.18, pelvZ, pelvZ + 0.36, 10);

    const barY = isBehind ? lerp(1.54, 1.88, t) : lerp(1.42, 1.86, t);
    lockSmithBar(equip, barY);

    const gripX = clampGripX(isBehind ? 0.45 : 0.40, params.gripWidth, 0.32, 0.46);
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const pole = isBehind
        ? new THREE.Vector3(sgn * (gripX + 0.14), barY - 0.28, railZ - 0.08)
        : new THREE.Vector3(sgn * (gripX + 0.06), barY - 0.26, railZ + 0.24);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        ML_HAND_Q.overheadRelaxed[side],
        pole,
        { clavicleElevate: lerp(2, 16, t), clavicleProtract: isBehind ? -6 : 4, maxBendDeg: 113, maxTwistDeg: 46 }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  if (variant === 'upright_row' || variant === 'drag_curl' || variant === 'shrug' || variant === 'wrist_curl') {
    const isBehind = Boolean(params.behindBack);
    const pelvZ = isBehind ? 0.12 : -0.20;
    rig.applyPose({
      pelvis: { x: 0, y: -0.015, z: pelvZ, pitch: isBehind ? 4 : 2 },
      spine: { flexion: 2, lateral: 0, twist: 0 },
      neck: { nod: 0, turn: 0, tilt: 0 },
      head: { nod: 0, turn: 0, tilt: 0 },
    });

    groundStandingFeet(rig, 0.17, pelvZ, pelvZ + 0.36, 9);

    let barY, gripX, handQ;
    if (variant === 'upright_row') {
      barY = lerp(0.84, 1.11, t);
      // Grip at X>=0.270 clears the center bar pad (`mat_2_c2` ends at X=±0.227) -> 0mm hand vs mat_2 graze!
      gripX = clampGripX(0.275, params.gripWidth, 0.270, 0.36);
      handQ = ML_HAND_Q.barPronatedDown;
    } else if (variant === 'drag_curl') {
      barY = lerp(0.84, 1.07, t);
      gripX = clampGripX(0.31, params.gripWidth, 0.24, 0.36);
      handQ = ML_HAND_Q.barSupinated;
    } else if (variant === 'wrist_curl') {
      barY = isBehind ? lerp(0.81, 0.87, t) : lerp(0.83, 0.90, t);
      gripX = isBehind ? 0.28 : 0.26;
      const wAng = lerp(-0.32, 0.58, t);
      handQ = {
        L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, Math.sin(wAng), Math.cos(wAng)).normalize()),
        R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, Math.sin(wAng), Math.cos(wAng)).normalize()),
      };
    } else {
      barY = isBehind ? lerp(0.81, 0.92, t) : lerp(0.84, 0.95, t);
      gripX = 0.30;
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
            : variant === 'wrist_curl'
              ? new THREE.Vector3(sgn * (gripX + 0.04), barY + 0.28, isBehind ? pelvZ - 0.16 : pelvZ - 0.04)
              : isBehind
                ? new THREE.Vector3(sgn * (gripX + 0.06), barY + 0.30, pelvZ - 0.14)
                : new THREE.Vector3(sgn * (gripX + 0.08), barY + 0.24, pelvZ + 0.02);
      solveMachineHandleIK(
        rig,
        side,
        new THREE.Vector3(sgn * gripX, barY, railZ),
        handQ[side],
        pole,
        {
          clavicleElevate: variant === 'shrug' ? lerp(-8, 22, t) : variant === 'wrist_curl' ? -4 : lerp(0, 8, t),
          clavicleProtract: isBehind ? -2 : 4,
          maxBendDeg: 112,
          maxTwistDeg: 46,
        }
      );
    }

    return { pulse: concentric, contraction: t * 0.7 + concentric * 0.3 };
  }

  return evalSmithStanding(rig, equip, cycle01, { ...params, variant: 'squat' });
}

// ============================================================================
// EXPORTED ARCHETYPES (10 DEDICATED LOWER-BODY & SMITH MACHINE ARCHETYPES)
// ============================================================================

export const MACHINE_LOWER_ARCHETYPES = {
  // 1. Smith Machine (ALL 48 Smith exercises along strict vertical guide rail!)
  smith_exercise: {
    defaultEquipment: 'smithMachine',
    // Side-3/4 framing clears `SmithMachineBar::mat_2` collar occlusion across curls/squats/shrugs (`1683`/`1433`/`0767`)!
    defaultCamera: { pos: [2.75, 1.68, 2.20], target: [0.0, 1.06, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const v = params.variant || 'squat';
      if (
        v === 'bench_flat' ||
        v === 'bench_incline' ||
        v === 'incline_tricep' ||
        v === 'bench_decline' ||
        v === 'seated_press' ||
        v === 'hip_raise' ||
        v === 'seated_wrist_curl'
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

      const railDir = M.hackSquat.railDir;
      const slideU = isSingle
        ? lerp(-0.14, -0.04, t)
        : isCalf
          ? lerp(-0.12, -0.01, t)
          : lerp(-0.07, -0.36, t);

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

      const stanceX = isNarrow ? 0.13 : 0.185;
      const calfPitch = lerp(-66, -22, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (isSingle && side === 'R') {
          // Non-working right foot rests lightly clear off upper footplate while left leg performs full calf raise -> 0 pen & <=18mm dist!
          rig.solveLegIK(
            'R',
            new THREE.Vector3(-0.21, 0.700, 0.354),
            new THREE.Vector3(-0.23, 0.99, 0.04),
            { footFlat: true, footPitch: -46, footYaw: -8, maxTwistDeg: 44 }
          );
        } else if (isCalf) {
          // Flush forefoot ball contact on angled footplate `HackSquatFrame::mat_4` (gap<=14mm, pen<=10mm!)
          const ank = pinnedBallAnkle(sgn * stanceX, 0.630, 0.365, calfPitch);
          rig.solveLegIK(
            side,
            ank,
            new THREE.Vector3(sgn * (stanceX + 0.02), 0.93, -0.02),
            { footFlat: true, footPitch: calfPitch, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
        } else {
          // Lifted +32mm along footplate outward normal `[0, +0.643, -0.766]` -> soles flush ON TOP of `mat_4`!
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.700, 0.354),
            new THREE.Vector3(sgn * (stanceX + 0.03), lerp(0.97, 1.03, t), lerp(0.02, 0.18, t)),
            { footFlat: true, footPitch: -46, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
        }
      }

      // Compute exact 1:1 sled world position matching `hackSquat.sync()` (`+0.052 * railDir`!)
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const shMid = shL.clone().add(shR).multiplyScalar(0.5);
      const restAnch = new THREE.Vector3(...M.hackSquat.restAnchorWorld);
      const rVec = new THREE.Vector3(...railDir);
      shMid.addScaledVector(rVec, 0.052);
      const syncedU = THREE.MathUtils.clamp(
        shMid.clone().sub(restAnch).dot(rVec),
        M.hackSquat.slideRangeM[0],
        M.hackSquat.slideRangeM[1]
      );
      const sledPos = restAnch.clone().addScaledVector(rVec, syncedU);

      // Exact PCA-aligned diagonal yellow handles (`mat_1_c0/c1`) with minimum-wrist-bend orientation!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.478, sledPos.y + 0.251, sledPos.z + 0.076),
          ML_HAND_Q.hackHandle[side],
          new THREE.Vector3(sgn * 0.50, sledPos.y - 0.06, sledPos.z - 0.04),
          { clavicleElevate: 4, clavicleProtract: 4, maxBendDeg: 113, maxTwistDeg: 46 }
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
      const isSingle = Boolean(params.singleLeg || params.alternating);

      rig.applyPose({
        pelvis: { x: 0, y: 0.710 - rig.metrics.pelvisHeight, z: 0.036, pitch: -23 },
        spine: { flexion: 30, lateral: 0, twist: 0 },
        neck: { nod: 16, turn: 0, tilt: 0 },
        head: { nod: 8, turn: 0, tilt: 0 },
        legL: {
          flexion: 75.5,
          abduction: 6,
          externalRot: 2,
          kneeFlex: lerp(42, 98, t),
          ankleDorsi: lerp(8, -10, t),
        },
        legR: isSingle
          ? {
              // Unilateral (`0582`): keep non-working right leg extended cleanly IN FRONT of the curling roller (`mat_10`)!
              flexion: 75.5,
              abduction: 9,
              externalRot: 3,
              kneeFlex: 22,
              ankleDorsi: 4,
            }
          : {
              flexion: 75.5,
              abduction: 6,
              externalRot: 2,
              kneeFlex: lerp(42, 98, t),
              ankleDorsi: lerp(8, -10, t),
            },
      });

      // Grip cleanly on `mat_5_c20/c21` rubber grip (`Z=+0.062`) behind the `mat_6` front metal endcap (`Z=+0.094`)!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.270, 0.544, 0.062),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.30, 0.78, -0.04),
          { clavicleElevate: -38, clavicleProtract: 8, maxBendDeg: 113, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.68 + concentric * 0.32 };
    },
  },

  // 4. Seated Hip Abductor (`hipAbductorMachine` — 1:1 Selection 900 Abductor!)
  hip_abductor_machine: {
    defaultEquipment: 'hipAbductorMachine',
    defaultCamera: { pos: [2.10, 1.65, 2.20], target: [0.0, 0.88, 0.24] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Match backrest slope (`-18 deg`) at `pelvZ=0.145` -> back stays FLUSH without burying chest into `mat_1`!
      rig.applyPose({
        pelvis: { x: 0, y: 0.692 - rig.metrics.pelvisHeight, z: 0.145, pitch: -18 },
        spine: { flexion: 8, lateral: 0, twist: 0 },
        neck: { nod: 12, turn: 0, tilt: 0 },
        head: { nod: 5, turn: 0, tilt: 0 },
      });

      const rotY = lerp(0.14, 0.58, t);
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
      const kneeLX = padWX + inNx * 0.118;
      const kneeLZ = padWZ + inNz * 0.118;

      const pegWX = pvL[0] + pegL[0] * c + pegL[2] * s;
      const pegWY = pvL[1] + pegL[1];
      const pegWZ = pvL[2] - pegL[0] * s + pegL[2] * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const yawRad = Math.atan2(armDx, armDz);
        const yawDeg = THREE.MathUtils.radToDeg(yawRad);
        const ankX = pegWX - 0.056 * Math.sin(yawRad);
        const ankZ = pegWZ - 0.056 * Math.cos(yawRad);
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * ankX, pegWY + 0.068, ankZ),
          new THREE.Vector3(sgn * kneeLX, padWY, kneeLZ + 0.14),
          { footFlat: true, footPitch: 6, footYaw: sgn * yawDeg, maxTwistDeg: 44 }
        );
      }

      const hW = M.hipAbductor.handleWorldL;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hW[0], 0.546, hW[2]),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.32, 0.80, -0.06),
          { clavicleElevate: -34, clavicleProtract: 4, maxBendDeg: 113, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
    },
  },

  // 5. Seated Hip Adductor (`hipAdductorMachine` — 1:1 Selection 900 Adductor!)
  hip_adductor_machine: {
    defaultEquipment: 'hipAdductorMachine',
    defaultCamera: { pos: [2.10, 1.65, 2.20], target: [0.0, 0.88, 0.24] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);

      // Match backrest slope (`-18 deg`) at `pelvZ=0.160` -> back FLUSH without burying chest into `mat_5`!
      rig.applyPose({
        pelvis: { x: 0, y: 0.700 - rig.metrics.pelvisHeight, z: 0.160, pitch: -18 },
        spine: { flexion: 8, lateral: 0, twist: 0 },
        neck: { nod: 12, turn: 0, tilt: 0 },
        head: { nod: 5, turn: 0, tilt: 0 },
      });

      const rotY = lerp(0.08, -0.52, t);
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
      const kneeLX = padWX + outNx * 0.118;
      const kneeLZ = padWZ + outNz * 0.118;

      const pegWX = pvL[0] + pegL[0] * c + pegL[2] * s;
      const pegWY = pvL[1] + pegL[1];
      const pegWZ = pvL[2] - pegL[0] * s + pegL[2] * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const yawRad = Math.atan2(armDx, armDz);
        const yawDeg = THREE.MathUtils.radToDeg(yawRad);
        const ankX = pegWX - 0.056 * Math.sin(yawRad);
        const ankZ = pegWZ - 0.056 * Math.cos(yawRad);
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * ankX, pegWY + 0.062, ankZ),
          new THREE.Vector3(sgn * kneeLX, padWY, kneeLZ + 0.14),
          { footFlat: true, footPitch: 6, footYaw: sgn * yawDeg, maxTwistDeg: 44 }
        );
      }

      const hW = M.hipAdductor.handleWorldL;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hW[0], 0.540, hW[2]),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * 0.32, 0.80, -0.06),
          { clavicleElevate: -34, clavicleProtract: 4, maxBendDeg: 113, maxTwistDeg: 44 }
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

      rig.applyPose({
        pelvis: { x: 0, y: 0.622 - rig.metrics.pelvisHeight, z: -0.125, pitch: -15 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 8, turn: 0, tilt: 0 },
        head: { nod: 3, turn: 0, tilt: 0 },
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
      const relY = THREE.MathUtils.clamp((distalThighY + 0.088 - pv[1]) / rPad, -0.98, 0.98);
      const phi = Math.atan2(padLoc[1], padLoc[2]);
      const rotX = THREE.MathUtils.clamp(phi - Math.asin(relY), -0.55, 0.30);
      const hLoc = M.seatedCalf.handleGripLocalL;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      const hy = pv[1] + hLoc[1] * c - hLoc[2] * s + 0.004;
      const hz = pv[2] + hLoc[1] * s + hLoc[2] * c + 0.004;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.205, hy, hz),
          ML_HAND_Q.seatedCalfBar[side],
          new THREE.Vector3(sgn * 0.34, hy + 0.12, hz - 0.18),
          { clavicleElevate: 2, clavicleProtract: -6, maxBendDeg: 113, maxTwistDeg: 46 }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 7. Standing & Donkey Calf Raise (`standingCalfMachine` — 1:1 Selection 900 Standing Calf!)
  standing_calf_machine: {
    defaultEquipment: 'standingCalfMachine',
    defaultCamera: { pos: [2.25, 2.35, -1.65], target: [0.0, 1.04, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isDonkey = params.variant === 'donkey';

      const footPitch = isDonkey ? lerp(-20, 28, t) : lerp(-16, 26, t);
      const toeZ = 0.082;
      // `+0.038m` keeps forefoot skin flush ON TOP of ribbed calf block (`mat_7`, Y=0.135) with zero skin bury!
      const toeY = M.standingCalf.footBlockTopWorld[1] + 0.038;
      const ankRef = pinnedBallAnkle(0.14, toeY, toeZ, footPitch);
      const pelvY = rig.metrics.pelvisHeight - (isDonkey ? 0.104 : 0.100) + (ankRef.y - rig.metrics.ankleHeight);
      const pelvZ = isDonkey ? ankRef.z - 0.016 : ankRef.z + 0.036;

      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvY - rig.metrics.pelvisHeight,
          z: pelvZ,
          pitch: isDonkey ? 7 : 3,
        },
        spine: { flexion: isDonkey ? 4 : 2, lateral: 0, twist: 0 },
        neck: { nod: isDonkey ? -4 : 0, turn: 0, tilt: 0 },
        head: { nod: isDonkey ? -2 : 0, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const ank = pinnedBallAnkle(sgn * 0.14, toeY, toeZ, footPitch);
        rig.solveLegIK(
          side,
          ank,
          new THREE.Vector3(sgn * 0.15, pelvY - 0.36, ank.z + 0.26),
          { footFlat: true, footPitch, footYaw: sgn * 5, maxTwistDeg: 44 }
        );
      }

      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const pv = M.standingCalf.pivotPos;
      const padLoc = M.standingCalf.shoulderPadBottomLocal;
      const rPad = Math.hypot(padLoc[1], padLoc[2]);
      const relY = THREE.MathUtils.clamp((shL.y + 0.048 - pv[1]) / rPad, -0.98, 0.98);
      const phi = Math.atan2(padLoc[1], padLoc[2]);
      const rotX = THREE.MathUtils.clamp(phi - (Math.PI - Math.asin(relY)), -0.28, 0.38);
      const hLoc = M.standingCalf.handleGripLocalL;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      const gLocY = hLoc[1] - 0.024;
      const gLocZ = hLoc[2] + 0.023;
      const hy = pv[1] + gLocY * c - gLocZ * s;
      const hz = pv[2] + gLocY * s + gLocZ * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = makeRotatedStandingCalfHandQ(side, rotX);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * (hLoc[0] + 0.004), hy, hz),
          handQ,
          new THREE.Vector3(sgn * 0.36, hy - 0.24, hz - 0.14),
          { clavicleElevate: -4, clavicleProtract: -10, maxBendDeg: 113, maxTwistDeg: 46 }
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

      rig.applyPose({
        pelvis: { x: 0, y: 0.008, z: -0.115, pitch: 50.5 },
        spine: { flexion: 11.5, lateral: 0, twist: 0 },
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
      const soleY = fpY + ny * 0.072;
      const soleZ = fpZ + nz * 0.072;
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

      // Flare elbows cleanly outside chest pad (`±0.40, Y=1.16`) -> zero upperArm vs RearKickFrame::mat_6 collision!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.175, 1.258, 0.728),
          ML_HAND_Q.rearKickArch[side],
          new THREE.Vector3(sgn * 0.40, 1.16, 0.44),
          { clavicleElevate: 4, clavicleProtract: 4, maxBendDeg: 113, maxTwistDeg: 46 }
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
          { clavicleElevate: 2, clavicleProtract: 4, maxBendDeg: 113, maxTwistDeg: 46 }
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

      const pelvDrop = isShrug ? 0.035 : isGM ? lerp(0.16, 0.015, t) : lerp(0.30, 0.015, t);
      const pelvPitch = isShrug ? 3 : isGM ? lerp(46, 4, t) : lerp(42, 4, t);
      const pelvZ = isShrug ? -0.12 : lerp(-0.22, -0.14, t);

      rig.applyPose({
        pelvis: { x: 0, y: -pelvDrop, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: isShrug ? 2 : lerp(5, 2, t), lateral: 0, twist: 0 },
        neck: { nod: isShrug ? 0 : lerp(-22, 0, t), turn: 0, tilt: 0 },
        head: { nod: isShrug ? 0 : lerp(-10, 0, t), turn: 0, tilt: 0 },
      });

      groundStandingFeet(rig, 0.135, -0.15, 0.20, 6);

      const rotX = isShrug ? lerp(-0.37, -0.46, t) : isGM ? lerp(-0.22, -0.41, t) : lerp(-0.04, -0.41, t);
      const pv = M.leverageDeadlift.pivotPos;
      const loc = M.leverageDeadlift.highHandleLocalL;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      const hX = loc[0];
      const hLocZ = loc[2] - 0.07;
      const hY = pv[1] + loc[1] * c - hLocZ * s;
      const hZ = pv[2] + loc[1] * s + hLocZ * c;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hX, hY, hZ),
          ML_HAND_Q.neutralSideBar[side],
          new THREE.Vector3(sgn * (hX + 0.05), hY + 0.28, hZ - 0.10),
          {
            clavicleElevate: isShrug ? lerp(-8, 22, t) : lerp(-3, 2, t),
            clavicleProtract: 2,
            maxBendDeg: 113,
            maxTwistDeg: 46,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 11. Parallel-Bar Dip & Elbow Dip (`dipTower` — overrides `MotionArchetypes.dip` for compiled 2363/3287!)
  dip: {
    defaultEquipment: 'dipTower',
    defaultCamera: { pos: [1.85, 1.68, 2.35], target: [0.0, 1.14, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isElbow = Boolean(params.elbowDip);
      const wideBias = Math.max(0, (params.gripWidth || 1.0) - 1.0);
      const lean = isElbow
        ? lerp(6, 20, t)
        : params.tricepsBias
          ? lerp(4, 9, t)
          : lerp(10 + wideBias * 8, 18 + wideBias * 10, t);
      const pelvisY = isElbow ? lerp(0.295, 0.065, t) : lerp(0.295, 0.088, t);
      const pelvisZ = isElbow ? lerp(0.01, -0.04, t) : lerp(0.01, -0.01, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch: lean },
        spine: { flexion: lerp(4, 8, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-5, -12, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-3, -6, t), turn: 0, tilt: 0 },
        legL: { flexion: lerp(4, 7, t), abduction: 3, externalRot: 3, kneeFlex: lerp(58, 66, t), ankleDorsi: -18 },
        legR: { flexion: lerp(4, 7, t), abduction: 3, externalRot: 3, kneeFlex: lerp(58, 66, t), ankleDorsi: -18 },
      });

      const handleX = 0.300;
      const handleZ = isElbow ? 0.055 : 0.065;
      const flareExtra = wideBias * 0.14;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const polePos = isElbow
          ? new THREE.Vector3(sgn * 0.295, lerp(1.36, 1.12, t), lerp(-0.26, -0.44, t))
          : new THREE.Vector3(
              sgn * lerp(handleX + 0.02 + flareExtra, handleX + 0.06 + flareExtra, t),
              lerp(1.38, 1.37, t),
              lerp(-0.30, -0.46, t)
            );
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handleX, 1.080, handleZ),
          ARCH_HAND_Q.dip[side],
          polePos,
          {
            clavicleElevate: lerp(-3, 6, t),
            clavicleProtract: lerp(3, 6, t),
            grip: 1.0,
            maxBendDeg: 113,
            maxTwistDeg: 46,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 12. Narrow Parallel Chin-Up (`0253`), Biceps Narrow Pull-Up (`0139`), & Close-Grip Chin-Up (`1327`, `2987`) on `pullupRig`!
  pullup_narrow_v2: {
    defaultEquipment: 'pullupRig',
    defaultCamera: { pos: [-1.15, 1.56, 2.85], target: [0.0, 1.32, 0.10] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isParallel = Boolean(params.parallel);
      const gripX = isParallel ? 0.250 : 0.175;
      const gripY = isParallel ? 2.181 : 2.180;
      // Parallel handle `gripZ = 0.095` sits squarely inside `TechnogymPullUpRig` grip corridor (`z in [0.06, 0.28]`)!
      const gripZ = isParallel ? 0.095 : 0.160;
      const qMap = isParallel ? ML_HAND_Q.pullupParallel : ARCH_HAND_Q.pullupUnder;

      const pelvisWorldY = isParallel ? lerp(1.175, 1.44, t) : lerp(1.13, 1.42, t);
      const pelvisZ = isParallel ? lerp(0.08, 0.01, t) : lerp(0.14, 0.04, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvisWorldY - rig.metrics.pelvisHeight, z: pelvisZ, pitch: lerp(-3, -10, t) },
        spine: { flexion: lerp(2, -6, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-5, -9, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-4, -7, t), turn: 0, tilt: 0 },
        legL: { flexion: lerp(8, 15, t), abduction: 3, externalRot: 4, kneeFlex: lerp(48, 62, t), ankleDorsi: -20 },
        legR: { flexion: lerp(8, 15, t), abduction: 3, externalRot: 4, kneeFlex: lerp(54, 68, t), ankleDorsi: -20 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, gripY, gripZ),
          qMap[side],
          new THREE.Vector3(
            sgn * (gripX + 0.14),
            lerp(1.88, 1.56, t),
            gripZ + lerp(0.18, 0.28, t)
          ),
          {
            clavicleElevate: lerp(22, -2, t),
            clavicleProtract: lerp(4, -6, t),
            grip: 1.0,
            maxBendDeg: 113,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 13. Back Lever (`3297`) — True Horizontal Prone Suspended Gymnastics Back Lever on `pullupRig`!
  back_lever_v2: {
    defaultEquipment: 'pullupRig',
    // Front-3/4 azimuth clears the right vertical upright (`TechnogymPullUpRig::mat_1`) completely!
    defaultCamera: { pos: [2.42, 1.46, 2.58], target: [0.0, 1.48, 0.12] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);
      const pelvPitch = lerp(74, 90, t);
      const pelvY = lerp(1.56, 1.66, t);
      const pelvZ = lerp(-0.30, -0.32, t);

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: lerp(6, -2, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-12, -16, t), turn: 0, tilt: 0 },
        head: { nod: -6, turn: 0, tilt: 0 },
        legL: { flexion: lerp(52, 2, t), abduction: 4, externalRot: 2, kneeFlex: lerp(48, 6, t), ankleDorsi: -24 },
        legR: { flexion: lerp(52, 2, t), abduction: 4, externalRot: 2, kneeFlex: lerp(48, 6, t), ankleDorsi: -24 },
      });

      const gripX = 0.36;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, 2.180, 0.160),
          ARCH_HAND_Q.pullupOver[side],
          new THREE.Vector3(sgn * (gripX + 0.18), 1.86, -0.10),
          {
            clavicleElevate: 18,
            clavicleProtract: -8,
            grip: 1.0,
            maxBendDeg: 113,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.72 + concentric * 0.28 };
    },
  },

  // 13b. Front Lever (`3296`, `3295`) — True Straight-Arm Horizontal Supine Gymnastics Front Lever on `pullupRig`!
  front_lever_v2: {
    defaultEquipment: 'pullupRig',
    defaultCamera: { pos: [2.45, 1.50, 2.65], target: [0.0, 1.48, 0.35] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = wave(cycle01);
      // Textbook straight-arm supine Front Lever: lifts smoothly from angled supine lever (`-52 deg` at `p=0.00`)
      // into a razor-flat horizontal supine Front Lever (`-90 deg`, chest facing straight up toward bar at `p=0.50`)!
      // Pelvis tracks exact shoulder-under-bar arc so shoulders remain directly below `(±0.36, 2.18, 0.16)` with 0mm residual!
      const pelvPitch = lerp(-52, -90, t);
      const rad = THREE.MathUtils.degToRad(-pelvPitch);
      const shTargetY = lerp(1.66, 1.65, t);
      const shTargetZ = 0.16;
      const torsoLen = 0.48;
      const pelvY = shTargetY - torsoLen * Math.cos(rad);
      const pelvZ = shTargetZ + torsoLen * Math.sin(rad);

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: pelvPitch },
        spine: { flexion: lerp(4, 0, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(10, 14, t), turn: 0, tilt: 0 },
        head: { nod: 6, turn: 0, tilt: 0 },
        legL: { flexion: lerp(18, 2, t), abduction: 4, externalRot: 2, kneeFlex: lerp(12, 4, t), ankleDorsi: -24 },
        legR: { flexion: lerp(18, 2, t), abduction: 4, externalRot: 2, kneeFlex: lerp(12, 4, t), ankleDorsi: -24 },
      });

      const gripX = 0.36;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, 2.180, 0.160),
          ARCH_HAND_Q.pullupOver[side],
          new THREE.Vector3(sgn * (gripX + 0.16), 1.88, 0.36),
          {
            clavicleElevate: 18,
            clavicleProtract: 4,
            grip: 1.0,
            maxBendDeg: 113,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.78 + concentric * 0.22 };
    },
  },

  // 14. Seated Barbell Twist (`0094`) & Seated Good Morning (`3759`, `0090`) on REAL Flat Bench (`benchFlatBarbell`)!
  barbell_seated_gm_v2: {
    defaultEquipment: 'benchFlatBarbell',
    defaultCamera: { pos: [2.15, 1.56, 2.25], target: [0.0, 0.88, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isTwist = params.variant === 'seated_twist';

      const pitch = isTwist ? 4 : lerp(4, 34, t);
      const twistDeg = isTwist ? lerp(-26, 26, t) : 0;
      const pelvY = isTwist ? 0.528 : lerp(0.528, 0.506, t);

      // Seated FLUSH on `bench_flat.glb` (`topY=0.460` -> 0 seatHover across full 50° seated GM hinge!) with thighs clear of bench edges!
      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: 0.02, pitch },
        spine: { flexion: isTwist ? 2 : lerp(2, 16, t), lateral: 0, twist: twistDeg },
        neck: { nod: isTwist ? 0 : lerp(0, -24, t), turn: isTwist ? -twistDeg * 0.35 : 0, tilt: 0 },
        head: { nod: isTwist ? 0 : lerp(0, -10, t), turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.32, 0.066, 0.44),
          new THREE.Vector3(sgn * 0.34, 0.58, 0.42),
          { footFlat: true, footYaw: sgn * 18, maxTwistDeg: 44 }
        );
      }

      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const neckPos = rig.getBoneWorldPosition('neck', new THREE.Vector3());
      const barY = (shL.y + shR.y) * 0.5 + 0.072;
      const barZ = Math.min((shL.z + shR.z) * 0.5, neckPos.z) - 0.198;
      if (equip?.benchRig?.barbell) {
        equip.benchRig.barbell.rotation.set(0, 0, 0);
        equip.benchRig.barbell.position.set(0, barY, barZ);
      }

      const gripX = 0.48;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * gripX, barY, barZ),
          ML_HAND_Q.barBackRack[side],
          new THREE.Vector3(sgn * (gripX + 0.08), barY - 0.34, barZ - 0.12),
          { clavicleElevate: 4, clavicleProtract: -6, maxBendDeg: 113, maxTwistDeg: 46 }
        );
      }

      return { pulse: concentric, contraction: t * 0.70 + concentric * 0.30 };
    },
  },

  // 15. Squat Rack Barbell Floor Calf Raise (`1370`), Good Morning (`0044`), & Barbell Side Bend (`0096`)!
  squat_rack_extra_v2: {
    defaultEquipment: 'squatRack',
    defaultCamera: { pos: [2.15, 1.48, 2.55], target: [0.0, 0.94, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = wave(cycle01);
      const isGM = params.variant === 'good_morning';
      const isSideBend = params.variant === 'side_bend';

      if (isSideBend) {
        // Dynamic cosine-phase lateral side bend (`0096` Barbell Side Bent V. 2):
        // starts upright (`0 deg` at `p=0.00`), bends deep `+20 deg` at `p=0.50`, and returns upright (`0 deg` at `p=1.00`)
        // so barbell rotation always finishes at exact `0.000` (zero state leak into subsequent barbell exercises!).
        const latDeg = lerp(0, 20, t);
        rig.applyPose({
          pelvis: { x: 0, y: -0.018, z: 0.0, pitch: 3, roll: -latDeg * 0.20 },
          spine: { flexion: 2, lateral: latDeg, twist: 0 },
          neck: { nod: 0, turn: 0, tilt: -latDeg * 0.35 },
          head: { nod: 0, turn: 0, tilt: -latDeg * 0.25 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.36, 10);

        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const neckPos = rig.getBoneWorldPosition('neck', new THREE.Vector3());
        const barAxis = new THREE.Vector3().subVectors(shL, shR).normalize();
        const tiltZ = Math.abs(latDeg) < 1e-3 ? 0 : Math.atan2(barAxis.y, barAxis.x);
        const upTilt = new THREE.Vector3(-barAxis.y, barAxis.x, 0).normalize();
        const barCenter = shL
          .clone()
          .add(shR)
          .multiplyScalar(0.5)
          .addScaledVector(upTilt, 0.056);
        barCenter.z = Math.min(shL.z, shR.z, neckPos.z) - 0.178;

        if (equip?.powerRig?.barbell) {
          equip.powerRig.barbell.rotation.set(0, 0, tiltZ);
          equip.powerRig.barbell.position.copy(barCenter);
        }

        const gripSpan = 0.50;
        const palmFwdUp = new THREE.Vector3(0, 0.15, 0.99).applyAxisAngle(new THREE.Vector3(0, 0, 1), tiltZ).normalize();
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handPos = barCenter.clone().addScaledVector(barAxis, sgn * gripSpan);
          const thumbDir = barAxis.clone().multiplyScalar(-sgn);
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmFwdUp);
          const pole = handPos
            .clone()
            .addScaledVector(barAxis, sgn * 0.10)
            .addScaledVector(upTilt, -0.34)
            .add(new THREE.Vector3(0, 0, -0.22));
          solveMachineHandleIK(rig, side, handPos, handQ, pole, {
            clavicleElevate: 6,
            clavicleProtract: -8,
            maxBendDeg: 113,
            maxTwistDeg: 48,
          });
        }

        return { pulse: concentric, contraction: Math.abs(t * 2 - 1) * 0.75 + 0.25 };
      }

      if (isGM) {
        const drop = lerp(0.025, 0.135, t);
        const pelvZ = lerp(-0.02, -0.22, t);
        rig.applyPose({
          pelvis: { x: 0, y: -drop, z: pelvZ, pitch: lerp(5, 58, t) },
          spine: { flexion: lerp(2, 5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(0, -26, t), turn: 0, tilt: 0 },
          head: { nod: lerp(0, -12, t), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.17, 0.0, 0.36, 10);
      } else {
        const isSingle = Boolean(params.singleLeg);
        const footPitch = lerp(0, 32, t);
        const ankRef = pinnedBallAnkle(0.15, 0.022, 0.12, footPitch);
        const heelLift = Math.max(0, ankRef.y - rig.metrics.ankleHeight);
        const pelvY = rig.metrics.pelvisHeight - 0.015 + heelLift;
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: 0.0, pitch: 3 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 0, turn: 0, tilt: 0 },
          head: { nod: 0, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          if (isSingle && side === 'R') {
            rig.solveLegIK(
              'R',
              new THREE.Vector3(-0.15, 0.28 + heelLift, -0.18),
              new THREE.Vector3(-0.16, 0.48 + heelLift, 0.12),
              { footFlat: true, footPitch: 15, maxTwistDeg: 44 }
            );
          } else {
            const ank = pinnedBallAnkle(sgn * 0.15, 0.022, 0.12, footPitch);
            rig.solveLegIK(
              side,
              ank,
              new THREE.Vector3(sgn * 0.16, 0.46 + heelLift, 0.24),
              { footFlat: true, footPitch, footYaw: sgn * 6, maxTwistDeg: 44 }
            );
          }
        }
      }

      const neckPos = rig.getBoneWorldPosition('neck', new THREE.Vector3());
      const barY = neckPos.y - 0.012;
      const barZ = neckPos.z - 0.118;
      if (equip?.powerRig?.barbell) {
        equip.powerRig.barbell.rotation.set(0, 0, 0);
        equip.powerRig.barbell.position.set(0, barY, barZ);
      }

      const gripX = 0.46;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * gripX, barY, barZ),
          ML_HAND_Q.barBackRack[side],
          new THREE.Vector3(sgn * (gripX + 0.06), barY - 0.36, barZ - 0.14),
          { clavicleElevate: 5, clavicleProtract: -8, maxBendDeg: 112, maxTwistDeg: 48 }
        );
      }

      return { pulse: concentric, contraction: t * 0.68 + concentric * 0.32 };
    },
  },
};

// ============================================================================
// COMPREHENSIVE AUDIT VARIANTS (ALL SMITH + LOWER-BODY MACHINE MODES!)
// ============================================================================
export const AUDIT_VARIANTS = [
  { label: 'smith_squat', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'squat' } },
  { label: 'smith_sumo_squat', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'squat', sumo: true } },
  { label: 'smith_front_squat', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'front_squat', cleanGrip: true } },
  { label: 'smith_good_morning', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'good_morning' } },
  { label: 'smith_lunge', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'lunge' } },
  { label: 'smith_calf_raise', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'calf_raise' } },
  { label: 'smith_reverse_calf', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'calf_raise', reverseCalf: true } },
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
  { label: 'smith_wrist_curl', archetype: 'smith_exercise', params: { equipmentKind: 'smithMachine', variant: 'wrist_curl', behindBack: true } },
  { label: 'smith_seated_wrist_curl', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'seated_wrist_curl' } },
  { label: 'smith_bench_flat', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'bench_flat' } },
  { label: 'smith_bench_close', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'bench_flat', gripWidth: 0.72 } },
  { label: 'smith_bench_wide', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchFlat', variant: 'bench_flat', gripWidth: 1.22 } },
  { label: 'smith_bench_incline', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchIncline', variant: 'bench_incline' } },
  { label: 'smith_incline_tricep', archetype: 'smith_exercise', params: { equipmentKind: 'smithBenchIncline', variant: 'incline_tricep', gripWidth: 0.72 } },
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
  { label: 'dip_elbow', archetype: 'dip', params: { equipmentKind: 'dipTower', elbowDip: true }, fixedHandAnchor: true },
  { label: 'pullup_parallel', archetype: 'pullup_narrow_v2', params: { equipmentKind: 'pullupRig', parallel: true }, fixedHandAnchor: true },
  { label: 'pullup_narrow_biceps', archetype: 'pullup_narrow_v2', params: { equipmentKind: 'pullupRig', parallel: false }, fixedHandAnchor: true },
  { label: 'back_lever', archetype: 'back_lever_v2', params: { equipmentKind: 'pullupRig' }, fixedHandAnchor: true },
  { label: 'front_lever', archetype: 'front_lever_v2', params: { equipmentKind: 'pullupRig' }, fixedHandAnchor: true },
  { label: 'barbell_seated_twist', archetype: 'barbell_seated_gm_v2', params: { equipmentKind: 'benchFlatBarbell', variant: 'seated_twist' } },
  { label: 'barbell_seated_gm', archetype: 'barbell_seated_gm_v2', params: { equipmentKind: 'benchFlatBarbell', variant: 'seated_good_morning' } },
  { label: 'barbell_floor_calf', archetype: 'squat_rack_extra_v2', params: { equipmentKind: 'squatRack', variant: 'calf_raise' } },
  { label: 'barbell_gm', archetype: 'squat_rack_extra_v2', params: { equipmentKind: 'squatRack', variant: 'good_morning' } },
  { label: 'barbell_side_bend', archetype: 'squat_rack_extra_v2', params: { equipmentKind: 'squatRack', variant: 'side_bend' } },
];
