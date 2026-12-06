import * as THREE from 'three';
import { mountGlbLazy } from '../equipmentLoader.js';

/**
 * Lower-Body & Smith Commercial Gym Machinery Category Module (Wave 1: eq-strength-lower)
 *
 * Implements the Wave 0 plugin contract (`createLowerBodyMachinesModule(mats)`)
 * backed by 22 simplified official Technogym Drive GLBs (`public/models/equipment/lm_*.glb`)
 * plus lazy-mounted existing Technogym benches (`bench_flat/incline/decline.glb`) for
 * Smith bench press stations.
 *
 * Registered Equipment Kinds (13):
 *   1. 'smithMachine'            -> lm_smith_frame.glb + sliding lm_smith_bar.glb
 *   2. 'smithBenchFlat'          -> lm_smith_frame.glb + lm_smith_bar.glb + bench_flat.glb
 *   3. 'smithBenchIncline'       -> lm_smith_frame.glb + lm_smith_bar.glb + bench_incline.glb
 *   4. 'smithBenchDecline'       -> lm_smith_frame.glb + lm_smith_bar.glb + bench_decline.glb
 *   5. 'hackSquatMachine'        -> lm_hack_squat_frame.glb + 40.2° sliding lm_hack_squat_sled.glb
 *   6. 'seatedLegCurlMachine'    -> lm_seated_curl_frame.glb + pivoting lm_seated_curl_arm.glb
 *   7. 'hipAbductorMachine'      -> lm_hip_abductor_frame.glb + pivoting lm_hip_abductor_pad_{l,r}.glb
 *   8. 'hipAdductorMachine'      -> lm_hip_adductor_frame.glb + pivoting lm_hip_adductor_pad_{l,r}.glb
 *   9. 'seatedCalfMachine'       -> lm_seated_calf_frame.glb + pivoting lm_seated_calf_arm.glb
 *  10. 'standingCalfMachine'     -> lm_standing_calf_frame.glb + pivoting lm_standing_calf_arm.glb
 *  11. 'rearKickMachine'         -> lm_rear_kick_frame.glb + pivoting lm_rear_kick_arm.glb
 *  12. 'hipThrustMachine'        -> lm_hip_thrust_frame.glb + pivoting lm_hip_thrust_arm.glb
 *  13. 'leverageDeadliftMachine' -> lm_deadlift_frame.glb + pivoting lm_deadlift_arm.glb
 *
 * Safe in both browser WebGL (lazy on-demand GLB loading via `mountGlbLazy`) and
 * headless Node.js audits (`scripts/audit_collisions.mjs`, `scripts/audit_all_1324.mjs`).
 */

// Exact studio-calibrated geometry emitted by `scripts/build_eq_lower_machines.mjs`
// (Athlete faces +Z, centered X = 0, floor Y = 0.000 m, 1.75 m HumanBodyRig).
export const LOWER_BODY_MACHINES_META = Object.freeze({
  smith: {
    railZ: 0.0,
    railAngleDeg: 0.0,
    railDir: [0, 1, 0],
    clearInteriorWidthM: 1.175,
    guideRodX: 0.633,
    barMinY: 0.23,
    barMaxY: 2.04,
    barRestY: 1.42,
    barRadiusM: 0.015,
    plateRadiusM: 0.22,
    benchFrameZ: {
      smithMachine: 0.0,
      smithBenchFlat: -0.28,
      smithBenchIncline: -0.18,
      smithBenchDecline: -0.22,
    },
  },
  hackSquat: {
    restAnchorWorld: [0, 1.24, -0.91],
    railDir: [0, 0.6459, -0.7634],
    railAngleDeg: 40.2364,
    footplateCenterWorld: [0, 0.68, 0.453],
    backrestCenterWorld: [0, 0.977, -0.74],
    shoulderPadHalfSpacingX: 0.187,
    slideRangeM: [-0.48, 0.16],
  },
  seatedLegCurl: {
    pivotPos: [0, 0.752, 0.539],
    rollerRestLocal: [0, -0.346, 0.017],
    armLenM: 0.3464,
    seatTopY: 0.606,
    seatCenterZ: 0.061,
    backrestFrontZ: -0.095,
    thighPadBottomY: 0.778,
    handleWorldL: [0.269, 0.548, 0.080],
  },
  hipAbductor: {
    mode: 'abductor',
    pivotL: [0.104, 0.16, 0.121],
    pivotR: [-0.104, 0.16, 0.121],
    padCenterLocalL: [0.0441, 0.4955, 0.3772],
    padCenterLocalR: [-0.0437, 0.4955, 0.3775],
    footpegLocalL: [-0.0188, 0.0785, 0.409],
    footpegLocalR: [0.0192, 0.0785, 0.4093],
    handleWorldL: [0.2679, 0.5296, 0.0986],
    seatTopY: 0.600,
    seatCenterZ: 0.169,
    backrestFrontZ: 0.007,
  },
  hipAdductor: {
    mode: 'adductor',
    pivotL: [0.104, 0.16, 0.133],
    pivotR: [-0.104, 0.16, 0.133],
    padCenterLocalL: [0.1432, 0.4954, 0.353],
    padCenterLocalR: [-0.1426, 0.4954, 0.353],
    footpegLocalL: [0.2131, 0.0772, 0.3458],
    footpegLocalR: [-0.2125, 0.0772, 0.3458],
    handleWorldL: [0.2679, 0.5296, 0.1109],
    seatTopY: 0.600,
    seatCenterZ: 0.169,
    backrestFrontZ: 0.007,
  },
  seatedCalf: {
    pivotPos: [0, 0.39, -0.116],
    kneePadBottomLocal: [0, 0.314, 0.341],
    handleGripLocalL: [0.22, 0.537, 0.2859],
    seatTopY: 0.530,
    seatCenterZ: -0.141,
    footplateTopWorld: [0, 0.198, 0.463],
  },
  standingCalf: {
    pivotPos: [0, 1.323, 0.337],
    shoulderPadBottomLocal: [0, 0.198, -0.300],
    shoulderPadBottomWorldRestY: 1.521,
    shoulderPadHalfSpacingX: 0.169,
    footBlockTopWorld: [0, 0.135, 0.060],
    handleGripLocalL: [0.2716, 0.1388, 0.0181],
    handleWorldRest: [0.2716, 1.4618, 0.3551],
  },
  rearKick: {
    pivotPos: [-0.373, 1.595, -0.061],
    footplateRestLocal: [0.373, -1.150, -0.206],
    chestPadCenterWorld: [0, 0.930, 0.321],
    standingPlatformY: 0.0,
  },
  hipThrust: {
    pivotPos: [-0.412, 0.910, -0.660],
    rollerRestLocal: [0.412, -0.079, 0.662],
    topHandleLocalY: 0.0502,
    topHandleLocalZ: 0.6767,
    rollerRadiusM: 0.090,
    backPadFrontTopWorld: [0, 0.821, -0.329],
    footplateCenterWorld: [0, 0.454, 0.550],
  },
  leverageDeadlift: {
    pivotPos: [0, 0.673, -1.0955],
    lowHandleLocalL: [0.295, -0.453, 1.1735],
    highHandleLocalL: [0.350, -0.263, 1.0955],
    lowHandleWorldRestL: [0.295, 0.220, 0.078],
    highHandleWorldRestL: [0.350, 0.410, 0.0],
    innerClearWidthM: 0.499,
  },
});

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _midA = new THREE.Vector3();
const _midB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _norm = new THREE.Vector3();

function wrapPi(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Exact YZ-plane rotation around +X axis so a local point `(0, ly, lz)` at radius `R`
 * reaches a target world elevation `targetY` (or target angle `atan2(dy, dz)`).
 * Under Three.js `+X` rotation `rotX`:
 *   y' = ly * cos(rotX) - lz * sin(rotX)
 *   z' = ly * sin(rotX) + lz * cos(rotX)
 */
function solveRotXForTargetY(pivotY, ly, lz, targetWorldY, minRotX, maxRotX) {
  const r = Math.hypot(ly, lz);
  if (r < 1e-4) return 0;
  const relY = THREE.MathUtils.clamp((targetWorldY - pivotY) / r, -0.98, 0.98);
  // Let phi = atan2(ly, lz) so ly = r*sin(phi), lz = r*cos(phi) -> y' = r*sin(phi - rotX).
  // Preserve the arm's Z half-plane: lz >= 0 uses [-PI/2, +PI/2], lz < 0 uses [PI/2, 3PI/2].
  const phi = Math.atan2(ly, lz);
  const asinVal = Math.asin(relY);
  const desiredPhiMinusRot = lz >= 0 ? asinVal : Math.PI - asinVal;
  const rotX = wrapPi(phi - desiredPhiMinusRot);
  return THREE.MathUtils.clamp(rotX, minRotX, maxRotX);
}

/**
 * Exact YZ-plane ray-circle contact solver for Seated Leg Curl posterior calf/ankle roller.
 * Keeps the cylindrical roller cleanly tangent behind the moving shins through full flexion.
 */
function solveSeatedCurlRollerAngleX(pivotPos, rollerRestLocal, knMid, ftMid, contactOffset = 0.108) {
  _dir.subVectors(ftMid, knMid);
  const shinLen = Math.max(0.14, _dir.length());
  _dir.divideScalar(shinLen);

  // Posterior shin normal in YZ plane (points -Y/-Z behind the calf/Achilles)
  _norm.set(0, -_dir.z, _dir.y);
  if (_norm.lengthSq() < 1e-6) _norm.set(0, -1, 0);
  else _norm.normalize();

  const armLen = Math.hypot(rollerRestLocal.y, rollerRestLocal.z);
  const oy = knMid.y + _norm.y * contactOffset;
  const oz = knMid.z + _norm.z * contactOffset;
  const dy = _dir.y;
  const dz = _dir.z;
  const fy = oy - pivotPos.y;
  const fz = oz - pivotPos.z;

  const a = dy * dy + dz * dz;
  const b = 2 * (fy * dy + fz * dz);
  const c = fy * fy + fz * fz - armLen * armLen;
  const disc = b * b - 4 * a * c;

  let s = shinLen * 0.78;
  if (disc >= 0 && a > 1e-6) {
    const sDistal = (-b + Math.sqrt(disc)) / (2 * a);
    s = THREE.MathUtils.clamp(sDistal, shinLen * 0.42, shinLen * 0.96);
  }

  const ty = oy + s * dy;
  const tz = oz + s * dz;

  // Under +X rotation: angle in YZ measured from -Y toward +Z -> atan2(z, -y) decreases with +rotX
  const restAngle = Math.atan2(rollerRestLocal.z, -rollerRestLocal.y);
  const targetAngle = Math.atan2(tz - pivotPos.z, -(ty - pivotPos.y));
  return THREE.MathUtils.clamp(wrapPi(-(targetAngle - restAngle)), -2.15, 1.35);
}

/**
 * Computes exact XZ horizontal yaw around `+Y` for independent L/R Hip Abductor & Adductor swing pads.
 * Under Three.js `+Y` rotation `rotY`:
 *   x' = lx * cos(rotY) + lz * sin(rotY)
 *   z' = -lx * sin(rotY) + lz * cos(rotY)
 * So `atan2(x', z') = atan2(lx, lz) + rotY`.
 * `tangentOffsetM` shifts the pad center perpendicular to the arm (+outward on L, -outward on R)
 * so the pad cushion face kisses the outer (abductor) or inner (adductor) distal thigh/knee cleanly!
 */
function solveHipPadYawY(pivotPos, padRestLocal, targetKneeWorld, tangentOffsetM, minRotY, maxRotY) {
  const restYaw = Math.atan2(padRestLocal.x, padRestLocal.z);
  const padRadius = Math.max(0.15, Math.hypot(padRestLocal.x, padRestLocal.z));
  const tx = targetKneeWorld.x - pivotPos.x;
  const tz = Math.max(0.08, targetKneeWorld.z - pivotPos.z);
  const kneeYaw = Math.atan2(tx, tz);
  const angleOffset = Math.asin(THREE.MathUtils.clamp(tangentOffsetM / padRadius, -0.65, 0.65));
  return THREE.MathUtils.clamp(wrapPi(kneeYaw + angleOffset - restYaw), minRotY, maxRotY);
}

// ============================================================================
// INDIVIDUAL MACHINE CONSTRUCTORS (LAZY GLB MOUNTING)
// ============================================================================

function buildSmithStation() {
  const group = new THREE.Group();
  group.name = 'SmithMachineStation';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'SmithMachineFrame';
  mountGlbLazy(frameGroup, 'lm_smith_frame.glb');

  const barGroup = new THREE.Group();
  barGroup.name = 'SmithMachineBar';
  barGroup.position.set(0, LOWER_BODY_MACHINES_META.smith.barRestY, 0);
  mountGlbLazy(barGroup, 'lm_smith_bar.glb');

  const benchFlatGroup = new THREE.Group();
  benchFlatGroup.name = 'SmithBenchFlat';
  benchFlatGroup.visible = false;
  mountGlbLazy(benchFlatGroup, 'bench_flat.glb');

  const benchInclineGroup = new THREE.Group();
  benchInclineGroup.name = 'SmithBenchIncline';
  benchInclineGroup.visible = false;
  mountGlbLazy(benchInclineGroup, 'bench_incline.glb');

  const benchDeclineGroup = new THREE.Group();
  benchDeclineGroup.name = 'SmithBenchDecline';
  benchDeclineGroup.visible = false;
  mountGlbLazy(benchDeclineGroup, 'bench_decline.glb');

  group.add(frameGroup, barGroup, benchFlatGroup, benchInclineGroup, benchDeclineGroup);

  let activeRailZ = 0.0;

  function setMode(kind) {
    activeRailZ = LOWER_BODY_MACHINES_META.smith.benchFrameZ[kind] ?? 0.0;
    frameGroup.position.set(0, 0, activeRailZ);
    barGroup.position.x = 0;
    barGroup.position.z = activeRailZ;
    benchFlatGroup.visible = kind === 'smithBenchFlat';
    benchInclineGroup.visible = kind === 'smithBenchIncline';
    benchDeclineGroup.visible = kind === 'smithBenchDecline';
  }

  function setBarY(y) {
    barGroup.position.set(
      0,
      THREE.MathUtils.clamp(y, LOWER_BODY_MACHINES_META.smith.barMinY, LOWER_BODY_MACHINES_META.smith.barMaxY),
      activeRailZ
    );
  }

  return {
    group,
    frameGroup,
    bar: barGroup,
    barbell: barGroup,
    benchFlatGroup,
    benchInclineGroup,
    benchDeclineGroup,
    get railZ() {
      return activeRailZ;
    },
    setMode,
    setBarY,
    sync(rig) {
      if (!rig) return;
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const midY = (gL.y + gR.y) * 0.5;
      setBarY(midY);
    },
  };
}

function buildHackSquatMachine() {
  const M = LOWER_BODY_MACHINES_META.hackSquat;
  const group = new THREE.Group();
  group.name = 'HackSquatMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'HackSquatFrame';
  mountGlbLazy(frameGroup, 'lm_hack_squat_frame.glb');

  const restAnchor = new THREE.Vector3(...M.restAnchorWorld);
  const railDir = new THREE.Vector3(...M.railDir).normalize();

  const sledGroup = new THREE.Group();
  sledGroup.name = 'HackSquatSled';
  sledGroup.position.copy(restAnchor);
  mountGlbLazy(sledGroup, 'lm_hack_squat_sled.glb');

  group.add(frameGroup, sledGroup);

  return {
    group,
    frameGroup,
    sledGroup,
    restAnchor,
    railDir,
    sync(rig) {
      if (!rig) return;
      const shL = rig.getBoneWorldPosition('upperarm.L', _vA);
      const shR = rig.getBoneWorldPosition('upperarm.R', _vB);
      _midA.addVectors(shL, shR).multiplyScalar(0.5);
      // Project trap top (+0.056 m along railDir from shoulder joint) onto exact 40.2° rail
      // so twin shoulder pads kiss traps flush (<= 15 mm, 0 mm penetration) across full slide!
      _midA.addScaledVector(railDir, 0.056);
      const slideU = THREE.MathUtils.clamp(
        _dir.subVectors(_midA, restAnchor).dot(railDir),
        M.slideRangeM[0],
        M.slideRangeM[1]
      );
      sledGroup.position.copy(restAnchor).addScaledVector(railDir, slideU);
    },
  };
}

function buildSeatedLegCurlMachine() {
  const M = LOWER_BODY_MACHINES_META.seatedLegCurl;
  const group = new THREE.Group();
  group.name = 'SeatedLegCurlMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'SeatedLegCurlFrame';
  mountGlbLazy(frameGroup, 'lm_seated_curl_frame.glb');

  const pivotPos = new THREE.Vector3(...M.pivotPos);
  const rollerRestLocal = new THREE.Vector3(...M.rollerRestLocal);

  const armGroup = new THREE.Group();
  armGroup.name = 'SeatedLegCurlArm';
  armGroup.position.copy(pivotPos);
  mountGlbLazy(armGroup, 'lm_seated_curl_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    frameGroup,
    armGroup,
    pivotPos,
    rollerRestLocal,
    sync(rig) {
      if (!rig) return;
      const knL = rig.getBoneWorldPosition('shin.L', _vA);
      const knR = rig.getBoneWorldPosition('shin.R', _vB);
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);
      // Track the active curling leg (further back / lower) so posterior calf roller stays flush!
      if (Math.abs(ftL.z - ftR.z) > 0.08) {
        if (ftL.z <= ftR.z) {
          _midA.copy(knL);
          _midB.copy(ftL);
        } else {
          _midA.copy(knR);
          _midB.copy(ftR);
        }
      } else {
        _midA.addVectors(knL, knR).multiplyScalar(0.5);
        _midB.addVectors(ftL, ftR).multiplyScalar(0.5);
      }
      // Sel700 lower roller radius 0.065m + distal calf/Achilles skin radius 0.037m = 0.102m -> skinPen <= 12mm & linkage <= 16mm!
      armGroup.rotation.x = solveSeatedCurlRollerAngleX(pivotPos, rollerRestLocal, _midA, _midB, 0.102);
    },
  };
}

function buildHipSwingMachine(M, glbPrefix, namePrefix) {
  const group = new THREE.Group();
  group.name = `${namePrefix}Machine`;

  const frameGroup = new THREE.Group();
  frameGroup.name = `${namePrefix}Frame`;
  mountGlbLazy(frameGroup, `${glbPrefix}_frame.glb`);

  const pivotL = new THREE.Vector3(...M.pivotL);
  const pivotR = new THREE.Vector3(...M.pivotR);
  const padLocalL = new THREE.Vector3(...M.padCenterLocalL);
  const padLocalR = new THREE.Vector3(...M.padCenterLocalR);

  const padLGroup = new THREE.Group();
  padLGroup.name = `${namePrefix}PadL`;
  padLGroup.position.copy(pivotL);
  mountGlbLazy(padLGroup, `${glbPrefix}_pad_l.glb`);

  const padRGroup = new THREE.Group();
  padRGroup.name = `${namePrefix}PadR`;
  padRGroup.position.copy(pivotR);
  mountGlbLazy(padRGroup, `${glbPrefix}_pad_r.glb`);

  group.add(frameGroup, padLGroup, padRGroup);

  const isAbductor = M.mode === 'abductor';

  return {
    group,
    frameGroup,
    padLGroup,
    padRGroup,
    pivotL,
    pivotR,
    sync(rig) {
      if (!rig) return;
      const knL = rig.getBoneWorldPosition('shin.L', _vA);
      const knR = rig.getBoneWorldPosition('shin.R', _vB);
      if (isAbductor) {
        // Sel900 outer pad center sits +0.112m (knee/thigh radius 0.056 + Sel900 pad half-width 0.056) lateral of knee!
        padLGroup.rotation.y = solveHipPadYawY(pivotL, padLocalL, knL, +0.112, -0.35, 1.05);
        padRGroup.rotation.y = solveHipPadYawY(pivotR, padLocalR, knR, -0.112, -1.05, 0.35);
      } else {
        // Sel900 inner pad center sits -0.112m medial of knee!
        padLGroup.rotation.y = solveHipPadYawY(pivotL, padLocalL, knL, -0.112, -1.05, 0.35);
        padRGroup.rotation.y = solveHipPadYawY(pivotR, padLocalR, knR, +0.112, -0.35, 1.05);
      }
    },
  };
}

function buildSeatedCalfMachine() {
  const M = LOWER_BODY_MACHINES_META.seatedCalf;
  const group = new THREE.Group();
  group.name = 'SeatedCalfMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'SeatedCalfFrame';
  mountGlbLazy(frameGroup, 'lm_seated_calf_frame.glb');

  const pivotPos = new THREE.Vector3(...M.pivotPos);
  const armGroup = new THREE.Group();
  armGroup.name = 'SeatedCalfArm';
  armGroup.position.copy(pivotPos);
  mountGlbLazy(armGroup, 'lm_seated_calf_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    frameGroup,
    armGroup,
    pivotPos,
    getHandleWorldPos(rotX, side = 'L', out = new THREE.Vector3()) {
      const loc = M.handleGripLocalL;
      const sgn = side === 'L' ? 1 : -1;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      return out.set(
        pivotPos.x + sgn * loc[0],
        pivotPos.y + loc[1] * c - loc[2] * s,
        pivotPos.z + loc[1] * s + loc[2] * c
      );
    },
    sync(rig) {
      if (!rig) return;
      const thL = rig.getBoneWorldPosition('thigh.L', _vA);
      const thR = rig.getBoneWorldPosition('thigh.R', _vB);
      const knL = rig.getBoneWorldPosition('shin.L', _vC);
      const knR = rig.getBoneWorldPosition('shin.R', _vD);
      _midA.addVectors(thL, thR).multiplyScalar(0.5);
      _midB.addVectors(knL, knR).multiplyScalar(0.5);
      // Sample distal thigh right underneath the adult-height black knee pad (80% along hip->knee) with
      // +0.069m flush offset so real skin pen stays <=13mm at p=0.5 while linkage stays <=15mm at p=0!
      const distalThighY = THREE.MathUtils.lerp(_midA.y, _midB.y, 0.80);
      armGroup.rotation.x = solveRotXForTargetY(
        pivotPos.y,
        M.kneePadBottomLocal[1],
        M.kneePadBottomLocal[2],
        distalThighY + 0.069,
        -0.50,
        0.30
      );
    },
  };
}

function buildStandingCalfMachine() {
  const M = LOWER_BODY_MACHINES_META.standingCalf;
  const group = new THREE.Group();
  group.name = 'StandingCalfMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'StandingCalfFrame';
  mountGlbLazy(frameGroup, 'lm_standing_calf_frame.glb');

  const pivotPos = new THREE.Vector3(...M.pivotPos);
  const armGroup = new THREE.Group();
  armGroup.name = 'StandingCalfArm';
  armGroup.position.copy(pivotPos);
  mountGlbLazy(armGroup, 'lm_standing_calf_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    frameGroup,
    armGroup,
    pivotPos,
    getHandleWorldPos(rotX, side = 'L', out = new THREE.Vector3()) {
      const loc = M.handleGripLocalL;
      const sgn = side === 'L' ? 1 : -1;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      return out.set(
        pivotPos.x + sgn * loc[0],
        pivotPos.y + loc[1] * c - loc[2] * s,
        pivotPos.z + loc[1] * s + loc[2] * c
      );
    },
    sync(rig) {
      if (!rig) return;
      const shL = rig.getBoneWorldPosition('upperarm.L', _vA);
      const shR = rig.getBoneWorldPosition('upperarm.R', _vB);
      const shoulderY = (shL.y + shR.y) * 0.5;
      // Underside of twin shoulder pads sits flush ON TOP of traps/clavicles (+0.022m above shoulder joint)!
      armGroup.rotation.x = solveRotXForTargetY(
        pivotPos.y,
        M.shoulderPadBottomLocal[1],
        M.shoulderPadBottomLocal[2],
        shoulderY + 0.022,
        -0.18,
        0.42
      );
    },
  };
}

function buildRearKickMachine() {
  const M = LOWER_BODY_MACHINES_META.rearKick;
  const group = new THREE.Group();
  group.name = 'RearKickMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'RearKickFrame';
  mountGlbLazy(frameGroup, 'lm_rear_kick_frame.glb');

  const pivotPos = new THREE.Vector3(...M.pivotPos);
  const fpRestLocal = new THREE.Vector3(...M.footplateRestLocal);

  const armGroup = new THREE.Group();
  armGroup.name = 'RearKickArm';
  armGroup.position.copy(pivotPos);
  mountGlbLazy(armGroup, 'lm_rear_kick_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    frameGroup,
    armGroup,
    pivotPos,
    sync(rig) {
      if (!rig) return;
      const ftL = rig.getBoneWorldPosition('foot.L', _vA);
      const ftR = rig.getBoneWorldPosition('foot.R', _vB);
      const toL = rig.getBoneWorldPosition('toes.L', _vC);
      const toR = rig.getBoneWorldPosition('toes.R', _vD);
      // Track whichever foot is kicking further backward (smaller Z), using foot-to-toes sole midpoint!
      if (ftL.z <= ftR.z) {
        _midA.addVectors(ftL, toL).multiplyScalar(0.5);
      } else {
        _midA.addVectors(ftR, toR).multiplyScalar(0.5);
      }
      const restAngle = Math.atan2(fpRestLocal.z, -fpRestLocal.y);
      // Front face of silver footplate kisses directly behind kicking sole (-0.062m clears mat_1 bracket!)
      const targetAngle = Math.atan2(_midA.z - 0.062 - pivotPos.z, -(_midA.y - pivotPos.y));
      const rotX = THREE.MathUtils.clamp(wrapPi(-(targetAngle - restAngle)), -0.45, 1.15);
      armGroup.rotation.x = rotX;
    },
  };
}

function buildHipThrustMachine() {
  const M = LOWER_BODY_MACHINES_META.hipThrust;
  const group = new THREE.Group();
  group.name = 'HipThrustMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'HipThrustFrame';
  mountGlbLazy(frameGroup, 'lm_hip_thrust_frame.glb');

  const pivotPos = new THREE.Vector3(...M.pivotPos);
  const armGroup = new THREE.Group();
  armGroup.name = 'HipThrustArm';
  armGroup.position.copy(pivotPos);
  mountGlbLazy(armGroup, 'lm_hip_thrust_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    frameGroup,
    armGroup,
    pivotPos,
    getTopHandleWorldPos(rotX, side = 'L', out = new THREE.Vector3()) {
      const sgn = side === 'L' ? 1 : -1;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      return out.set(
        sgn * 0.16,
        pivotPos.y + M.topHandleLocalY * c - M.topHandleLocalZ * s,
        pivotPos.z + M.topHandleLocalY * s + M.topHandleLocalZ * c
      );
    },
    sync(rig) {
      if (!rig) return;
      const pelvis = rig.getBoneWorldPosition('pelvis', _vA);
      // Cylindrical hip roller center sits flush on top of anterior pelvis (+0.104m + rollerRadius)
      const targetRollerY = pelvis.y + 0.104 + M.rollerRadiusM;
      armGroup.rotation.x = solveRotXForTargetY(
        pivotPos.y,
        M.rollerRestLocal[1],
        M.rollerRestLocal[2],
        targetRollerY,
        -0.65,
        0.48
      );
    },
  };
}

function buildLeverageDeadliftMachine() {
  const M = LOWER_BODY_MACHINES_META.leverageDeadlift;
  const group = new THREE.Group();
  group.name = 'LeverageDeadliftMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'LeverageDeadliftFrame';
  mountGlbLazy(frameGroup, 'lm_deadlift_frame.glb');

  const pivotPos = new THREE.Vector3(...M.pivotPos);
  const armGroup = new THREE.Group();
  armGroup.name = 'LeverageDeadliftArm';
  armGroup.position.copy(pivotPos);
  mountGlbLazy(armGroup, 'lm_deadlift_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    frameGroup,
    armGroup,
    pivotPos,
    getHandleWorldPos(rotX, tier = 'high', side = 'L', out = new THREE.Vector3()) {
      const local = tier === 'low' ? M.lowHandleLocalL : M.highHandleLocalL;
      const sgn = side === 'L' ? 1 : -1;
      const c = Math.cos(rotX);
      const s = Math.sin(rotX);
      return out.set(
        pivotPos.x + sgn * local[0],
        pivotPos.y + local[1] * c - local[2] * s,
        pivotPos.z + local[1] * s + local[2] * c
      );
    },
    sync(rig) {
      if (!rig) return;
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const midY = (gL.y + gR.y) * 0.5;
      // Track exact high neutral handle centerline so both palms stay 0..10 mm locked across full lift!
      armGroup.rotation.x = solveRotXForTargetY(
        pivotPos.y,
        M.highHandleLocalL[1],
        M.highHandleLocalL[2],
        midY,
        -0.60,
        0.15
      );
    },
  };
}

// ============================================================================
// WAVE 0 MODULE EXPORT: createLowerBodyMachinesModule(mats)
// ============================================================================

export const LOWER_BODY_MACHINE_KINDS = Object.freeze([
  'smithMachine',
  'smithBenchFlat',
  'smithBenchIncline',
  'smithBenchDecline',
  'hackSquatMachine',
  'seatedLegCurlMachine',
  'hipAbductorMachine',
  'hipAdductorMachine',
  'seatedCalfMachine',
  'standingCalfMachine',
  'rearKickMachine',
  'hipThrustMachine',
  'leverageDeadliftMachine',
]);

export function createLowerBodyMachinesModule(/* mats */) {
  const group = new THREE.Group();
  group.name = 'LowerBodyMachinesModule';
  group.visible = false;

  const smithMachine = buildSmithStation();
  const hackSquatMachine = buildHackSquatMachine();
  const seatedLegCurlMachine = buildSeatedLegCurlMachine();
  const hipAbductorMachine = buildHipSwingMachine(
    LOWER_BODY_MACHINES_META.hipAbductor,
    'lm_hip_abductor',
    'HipAbductor'
  );
  const hipAdductorMachine = buildHipSwingMachine(
    LOWER_BODY_MACHINES_META.hipAdductor,
    'lm_hip_adductor',
    'HipAdductor'
  );
  const seatedCalfMachine = buildSeatedCalfMachine();
  const standingCalfMachine = buildStandingCalfMachine();
  const rearKickMachine = buildRearKickMachine();
  const hipThrustMachine = buildHipThrustMachine();
  const leverageDeadliftMachine = buildLeverageDeadliftMachine();

  const allMachines = [
    smithMachine,
    hackSquatMachine,
    seatedLegCurlMachine,
    hipAbductorMachine,
    hipAdductorMachine,
    seatedCalfMachine,
    standingCalfMachine,
    rearKickMachine,
    hipThrustMachine,
    leverageDeadliftMachine,
  ];
  for (const m of allMachines) {
    m.group.visible = false;
    group.add(m.group);
  }

  const isSmithKind = (k) =>
    k === 'smithMachine' ||
    k === 'smithBenchFlat' ||
    k === 'smithBenchIncline' ||
    k === 'smithBenchDecline';

  function getOwnerForKind(kind) {
    if (isSmithKind(kind)) return smithMachine;
    switch (kind) {
      case 'hackSquatMachine':
        return hackSquatMachine;
      case 'seatedLegCurlMachine':
        return seatedLegCurlMachine;
      case 'hipAbductorMachine':
        return hipAbductorMachine;
      case 'hipAdductorMachine':
        return hipAdductorMachine;
      case 'seatedCalfMachine':
        return seatedCalfMachine;
      case 'standingCalfMachine':
        return standingCalfMachine;
      case 'rearKickMachine':
        return rearKickMachine;
      case 'hipThrustMachine':
        return hipThrustMachine;
      case 'leverageDeadliftMachine':
        return leverageDeadliftMachine;
      default:
        return null;
    }
  }

  return {
    id: 'lowerBodyMachines',
    group,
    kinds: [...LOWER_BODY_MACHINE_KINDS],
    meta: LOWER_BODY_MACHINES_META,
    handles: {
      smithMachine,
      hackSquatMachine,
      seatedLegCurlMachine,
      hipAbductorMachine,
      hipAdductorMachine,
      seatedCalfMachine,
      standingCalfMachine,
      rearKickMachine,
      hipThrustMachine,
      leverageDeadliftMachine,
    },

    setActive(kind) {
      const owner = getOwnerForKind(kind);
      for (const m of allMachines) {
        m.group.visible = m === owner;
      }
      if (!owner) {
        group.visible = false;
        return null;
      }
      group.visible = true;
      if (owner === smithMachine) {
        smithMachine.setMode(kind);
        return owner.group;
      }
      return owner.group;
    },

    sync(rig, kind) {
      const owner = getOwnerForKind(kind);
      if (owner && typeof owner.sync === 'function') {
        owner.sync(rig, kind);
      }
    },

    getColliders(kind) {
      if (isSmithKind(kind)) {
        const bp = smithMachine.bar.position;
        const barCap = {
          name: 'smithBar',
          a: new THREE.Vector3(-0.66, bp.y, bp.z),
          b: new THREE.Vector3(0.66, bp.y, bp.z),
          r: LOWER_BODY_MACHINES_META.smith.barRadiusM,
        };
        const boxes = [];
        if (kind === 'smithBenchFlat') {
          boxes.push({
            name: 'smithFlatBenchPad',
            min: new THREE.Vector3(-0.155, 0.392, -0.73),
            max: new THREE.Vector3(0.155, 0.46, 0.45),
          });
        }
        return {
          boxes,
          capsules: [barCap],
          audit(body, check, { capsuleCapsuleClearance }) {
            check('smithBarPlates vs floor', barCap.a.y - 0.22);
            if (kind === 'smithBenchFlat') {
              for (const k of ['head', 'chest', 'midTorso', 'pelvis']) {
                const cap = body[k];
                const lowY = Math.min(cap.a.y, cap.b.y) - cap.r;
                check(`${cap.name} vs smithFlatBenchPad`, lowY - (0.46 - 0.014));
              }
            }
            if (kind === 'smithMachine') {
              check('head vs smithBar', capsuleCapsuleClearance(body.head, barCap));
              check('neck vs smithBar', capsuleCapsuleClearance(body.neck, barCap));
            } else {
              for (const k of ['head', 'neck', 'chest', 'midTorso']) {
                check(`${body[k].name} vs smithBar`, capsuleCapsuleClearance(body[k], barCap));
              }
            }
          },
        };
      }

      if (
        kind === 'seatedLegCurlMachine' ||
        kind === 'hipAbductorMachine' ||
        kind === 'hipAdductorMachine' ||
        kind === 'seatedCalfMachine'
      ) {
        const seatTopY = 0.461;
        return {
          boxes: [
            {
              name: `${kind}SeatPad`,
              min: new THREE.Vector3(-0.22, 0.36, -0.30),
              max: new THREE.Vector3(0.22, seatTopY, 0.45),
            },
          ],
          capsules: [],
          audit(body, check) {
            const pelv = body.pelvis;
            const lowY = Math.min(pelv.a.y, pelv.b.y) - pelv.r;
            check(`pelvis vs ${kind}SeatPad`, lowY - (seatTopY - 0.016));
          },
        };
      }

      // Hack Squat, Standing Calf, Rear Kick, Hip Thrust, Leverage Deadlift
      return {
        boxes: [],
        capsules: [],
        audit() {},
      };
    },

    getPhysicsProfile(kind) {
      if (kind === 'smithMachine') {
        return {
          barProjection: {
            barObj: smithMachine.bar,
            mode: 'verticalRail',
            minY: LOWER_BODY_MACHINES_META.smith.barMinY,
            barRadius: LOWER_BODY_MACHINES_META.smith.barRadiusM,
            halfWidth: 0.66,
            checkKeys: ['head', 'neck'],
          },
        };
      }
      if (kind === 'smithBenchFlat') {
        return {
          supportPlane: {
            type: 'flat',
            topY: 0.46,
            bodyKeys: ['head', 'chest', 'midTorso', 'pelvis'],
          },
          barProjection: {
            barObj: smithMachine.bar,
            mode: 'benchChest',
            minY: 0.48,
            barRadius: LOWER_BODY_MACHINES_META.smith.barRadiusM,
            halfWidth: 0.66,
          },
        };
      }
      if (kind === 'smithBenchIncline' || kind === 'smithBenchDecline') {
        return {
          barProjection: {
            barObj: smithMachine.bar,
            mode: 'benchChest',
            minY: kind === 'smithBenchIncline' ? 0.52 : 0.44,
            barRadius: LOWER_BODY_MACHINES_META.smith.barRadiusM,
            halfWidth: 0.66,
          },
        };
      }
      if (
        kind === 'seatedLegCurlMachine' ||
        kind === 'hipAbductorMachine' ||
        kind === 'hipAdductorMachine' ||
        kind === 'seatedCalfMachine'
      ) {
        return {
          supportPlane: {
            type: 'flat',
            topY: 0.461,
            bodyKeys: ['pelvis'],
          },
        };
      }
      return null;
    },

    getAuditMeta(kind) {
      if (isSmithKind(kind)) {
        const grounded = ['SmithMachineFrame'];
        const cushions = [];
        const rollers = [];
        const contactTargets = [
          { body: 'hand.L', targetParts: ['SmithMachineBar::mat_3'], maxDistMm: 22, label: 'smithBarGripL' },
          { body: 'hand.R', targetParts: ['SmithMachineBar::mat_3'], maxDistMm: 22, label: 'smithBarGripR' },
        ];
        if (kind === 'smithBenchFlat') {
          grounded.push('SmithBenchFlat');
          cushions.push('SmithBenchFlat::node_5');
          contactTargets.push(
            { body: 'chest', targetParts: ['SmithBenchFlat::node_5'], maxDistMm: 25, label: 'flatBenchBack' },
            { body: 'pelvis', targetParts: ['SmithBenchFlat::node_5'], maxDistMm: 25, label: 'flatBenchSeat' }
          );
        } else if (kind === 'smithBenchIncline') {
          grounded.push('SmithBenchIncline');
          cushions.push('SmithBenchIncline::node_0');
          contactTargets.push(
            { body: 'chest', targetParts: ['SmithBenchIncline::node_0'], maxDistMm: 25, label: 'inclineBenchBack' },
            { body: 'pelvis', targetParts: ['SmithBenchIncline::node_0'], maxDistMm: 25, label: 'inclineBenchSeat' }
          );
        } else if (kind === 'smithBenchDecline') {
          grounded.push('SmithBenchDecline');
          cushions.push('SmithBenchDecline::mat_6');
          rollers.push('SmithBenchDecline::mat_6');
          contactTargets.push(
            { body: 'chest', targetParts: ['SmithBenchDecline::mat_6'], maxDistMm: 25, label: 'declineBenchBack' },
            { body: 'pelvis', targetParts: ['SmithBenchDecline::mat_6'], maxDistMm: 25, label: 'declineBenchSeat' }
          );
        }
        return {
          groundedParts: grounded,
          cushionMeshes: cushions,
          rollerParts: rollers,
          gripParts: ['SmithMachineBar::mat_3'],
          nonBlockingParts: ['SmithMachineBar::mat_3'],
          contactTargets,
          movingParts: [{ name: 'SmithMachineBar', ref: smithMachine.bar, expectedAxis: 'pos', minDelta: 0.04 }],
        };
      }
      switch (kind) {
        case 'hackSquatMachine':
          return {
            groundedParts: ['HackSquatFrame'],
            cushionMeshes: ['HackSquatSled::mat_7'],
            gripParts: ['HackSquatSled::mat_1'],
            footplateParts: ['HackSquatFrame::mat_4'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['HackSquatSled::mat_1'], maxDistMm: 20, label: 'hackHandleL' },
              { body: 'hand.R', targetParts: ['HackSquatSled::mat_1'], maxDistMm: 20, label: 'hackHandleR' },
              { body: 'foot.L', targetParts: ['HackSquatFrame::mat_4'], maxDistMm: 25, label: 'hackFootplateL' },
              { body: 'foot.R', targetParts: ['HackSquatFrame::mat_4'], maxDistMm: 25, label: 'hackFootplateR' },
              { body: 'chest', targetParts: ['HackSquatSled::mat_7'], maxDistMm: 25, label: 'hackBackrest' },
              { body: 'pelvis', targetParts: ['HackSquatSled::mat_7'], maxDistMm: 25, label: 'hackLowerBack' },
              { body: 'shoulder.L', targetParts: ['HackSquatSled::mat_7'], maxDistMm: 25, label: 'hackShoulderPadL' },
              { body: 'shoulder.R', targetParts: ['HackSquatSled::mat_7'], maxDistMm: 25, label: 'hackShoulderPadR' },
            ],
            movingParts: [{ name: 'HackSquatSled', ref: hackSquatMachine.sledGroup, expectedAxis: 'pos', minDelta: 0.05 }],
          };
        case 'seatedLegCurlMachine':
          return {
            groundedParts: ['SeatedLegCurlFrame'],
            cushionMeshes: ['SeatedLegCurlFrame::mat_10', 'SeatedLegCurlArm::mat_10'],
            rollerParts: ['SeatedLegCurlFrame::mat_10', 'SeatedLegCurlArm::mat_10'],
            gripParts: ['SeatedLegCurlFrame::mat_5'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['SeatedLegCurlFrame::mat_5'], maxDistMm: 20, label: 'curlHandleL' },
              { body: 'hand.R', targetParts: ['SeatedLegCurlFrame::mat_5'], maxDistMm: 20, label: 'curlHandleR' },
              { body: 'pelvis', targetParts: ['SeatedLegCurlFrame::mat_10'], maxDistMm: 25, label: 'curlSeat' },
              { body: 'thigh.L', targetParts: ['SeatedLegCurlFrame::mat_10'], maxDistMm: 25, label: 'curlThighRollerL' },
              { body: 'thigh.R', targetParts: ['SeatedLegCurlFrame::mat_10'], maxDistMm: 25, label: 'curlThighRollerR' },
              { body: 'shin.L', targetParts: ['SeatedLegCurlArm::mat_10'], maxDistMm: 25, label: 'curlAnkleRollerL' },
            ],
            movingParts: [{ name: 'SeatedLegCurlArm', ref: seatedLegCurlMachine.armGroup, expectedAxis: 'rot', minDelta: 0.08 }],
          };
        case 'hipAbductorMachine':
          return {
            groundedParts: ['HipAbductorFrame'],
            cushionMeshes: [
              'HipAbductorFrame::mat_1',
              'HipAbductorPadL::mat_1',
              'HipAbductorPadR::mat_1',
            ],
            gripParts: ['HipAbductorFrame::mat_0'],
            footplateParts: ['HipAbductorPadL::mat_0', 'HipAbductorPadR::mat_0'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['HipAbductorFrame::mat_0'], maxDistMm: 20, label: 'abdHandleL' },
              { body: 'hand.R', targetParts: ['HipAbductorFrame::mat_0'], maxDistMm: 20, label: 'abdHandleR' },
              { body: 'pelvis', targetParts: ['HipAbductorFrame::mat_1'], maxDistMm: 25, label: 'abdSeat' },
              { body: 'foot.L', targetParts: ['HipAbductorPadL::mat_0'], maxDistMm: 25, label: 'abdFootpegL' },
              { body: 'foot.R', targetParts: ['HipAbductorPadR::mat_0'], maxDistMm: 25, label: 'abdFootpegR' },
              { body: 'knee.L', targetParts: ['HipAbductorPadL::mat_1'], maxDistMm: 25, label: 'abdOuterPadL' },
              { body: 'knee.R', targetParts: ['HipAbductorPadR::mat_1'], maxDistMm: 25, label: 'abdOuterPadR' },
            ],
            movingParts: [
              { name: 'HipAbductorPadL', ref: hipAbductorMachine.padLGroup, expectedAxis: 'rot', minDelta: 0.06 },
              { name: 'HipAbductorPadR', ref: hipAbductorMachine.padRGroup, expectedAxis: 'rot', minDelta: 0.06 },
            ],
          };
        case 'hipAdductorMachine':
          return {
            groundedParts: ['HipAdductorFrame'],
            cushionMeshes: [
              'HipAdductorFrame::mat_5',
              'HipAdductorPadL::mat_5',
              'HipAdductorPadR::mat_5',
            ],
            gripParts: ['HipAdductorFrame::mat_0'],
            footplateParts: ['HipAdductorPadL::mat_0', 'HipAdductorPadR::mat_0'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['HipAdductorFrame::mat_0'], maxDistMm: 20, label: 'addHandleL' },
              { body: 'hand.R', targetParts: ['HipAdductorFrame::mat_0'], maxDistMm: 20, label: 'addHandleR' },
              { body: 'pelvis', targetParts: ['HipAdductorFrame::mat_5'], maxDistMm: 25, label: 'addSeat' },
              { body: 'foot.L', targetParts: ['HipAdductorPadL::mat_0'], maxDistMm: 25, label: 'addFootpegL' },
              { body: 'foot.R', targetParts: ['HipAdductorPadR::mat_0'], maxDistMm: 25, label: 'addFootpegR' },
              { body: 'knee.L', targetParts: ['HipAdductorPadL::mat_5'], maxDistMm: 25, label: 'addInnerPadL' },
              { body: 'knee.R', targetParts: ['HipAdductorPadR::mat_5'], maxDistMm: 25, label: 'addInnerPadR' },
            ],
            movingParts: [
              { name: 'HipAdductorPadL', ref: hipAdductorMachine.padLGroup, expectedAxis: 'rot', minDelta: 0.06 },
              { name: 'HipAdductorPadR', ref: hipAdductorMachine.padRGroup, expectedAxis: 'rot', minDelta: 0.06 },
            ],
          };
        case 'seatedCalfMachine':
          return {
            groundedParts: ['SeatedCalfFrame'],
            cushionMeshes: ['SeatedCalfFrame::mat_8', 'SeatedCalfArm::mat_7'],
            gripParts: ['SeatedCalfArm::mat_7'],
            footplateParts: ['SeatedCalfFrame::mat_3'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['SeatedCalfArm::mat_7'], maxDistMm: 20, label: 'seatedCalfHandleL' },
              { body: 'hand.R', targetParts: ['SeatedCalfArm::mat_7'], maxDistMm: 20, label: 'seatedCalfHandleR' },
              { body: 'foot.L', targetParts: ['SeatedCalfFrame::mat_3'], maxDistMm: 25, label: 'seatedCalfBlockL' },
              { body: 'foot.R', targetParts: ['SeatedCalfFrame::mat_3'], maxDistMm: 25, label: 'seatedCalfBlockR' },
              { body: 'pelvis', targetParts: ['SeatedCalfFrame::mat_8'], maxDistMm: 25, label: 'seatedCalfSeat' },
              { body: 'thigh.L', targetParts: ['SeatedCalfArm::mat_7'], maxDistMm: 25, label: 'seatedCalfKneePadL' },
              { body: 'thigh.R', targetParts: ['SeatedCalfArm::mat_7'], maxDistMm: 25, label: 'seatedCalfKneePadR' },
            ],
            movingParts: [{ name: 'SeatedCalfArm', ref: seatedCalfMachine.armGroup, expectedAxis: 'rot', minDelta: 0.03 }],
          };
        case 'standingCalfMachine':
          return {
            groundedParts: ['StandingCalfFrame'],
            cushionMeshes: ['StandingCalfArm::mat_5'],
            gripParts: ['StandingCalfArm::mat_7'],
            footplateParts: ['StandingCalfFrame::mat_7'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['StandingCalfArm::mat_7'], maxDistMm: 20, label: 'standingCalfHornL' },
              { body: 'hand.R', targetParts: ['StandingCalfArm::mat_7'], maxDistMm: 20, label: 'standingCalfHornR' },
              { body: 'foot.L', targetParts: ['StandingCalfFrame::mat_7'], maxDistMm: 25, label: 'standingCalfBlockL' },
              { body: 'foot.R', targetParts: ['StandingCalfFrame::mat_7'], maxDistMm: 25, label: 'standingCalfBlockR' },
              { body: 'shoulder.L', targetParts: ['StandingCalfArm::mat_5'], maxDistMm: 25, label: 'standingCalfYokeL' },
              { body: 'shoulder.R', targetParts: ['StandingCalfArm::mat_5'], maxDistMm: 25, label: 'standingCalfYokeR' },
            ],
            movingParts: [{ name: 'StandingCalfArm', ref: standingCalfMachine.armGroup, expectedAxis: 'rot', minDelta: 0.03 }],
          };
        case 'rearKickMachine':
          return {
            groundedParts: ['RearKickFrame'],
            cushionMeshes: ['RearKickFrame::mat_6'],
            gripParts: ['RearKickFrame::mat_0'],
            footplateParts: ['RearKickArm::mat_3'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['RearKickFrame::mat_0'], maxDistMm: 20, label: 'rearKickArchL' },
              { body: 'hand.R', targetParts: ['RearKickFrame::mat_0'], maxDistMm: 20, label: 'rearKickArchR' },
              { body: 'foot.R', targetParts: ['RearKickArm::mat_3'], maxDistMm: 25, label: 'rearKickPlateR' },
              { body: 'chest', targetParts: ['RearKickFrame::mat_6'], maxDistMm: 25, label: 'rearKickChestPad' },
            ],
            movingParts: [{ name: 'RearKickArm', ref: rearKickMachine.armGroup, expectedAxis: 'rot', minDelta: 0.06 }],
          };
        case 'hipThrustMachine':
          return {
            groundedParts: ['HipThrustFrame'],
            cushionMeshes: ['HipThrustFrame::mat_3', 'HipThrustArm::mat_3'],
            gripParts: ['HipThrustArm::mat_7'],
            footplateParts: ['HipThrustFrame::mat_6'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['HipThrustArm::mat_7'], maxDistMm: 20, label: 'hipThrustHandleL' },
              { body: 'hand.R', targetParts: ['HipThrustArm::mat_7'], maxDistMm: 20, label: 'hipThrustHandleR' },
              { body: 'foot.L', targetParts: ['HipThrustFrame::mat_6'], maxDistMm: 25, label: 'hipThrustPlateL' },
              { body: 'foot.R', targetParts: ['HipThrustFrame::mat_6'], maxDistMm: 25, label: 'hipThrustPlateR' },
              { body: 'chest', targetParts: ['HipThrustFrame::mat_3'], maxDistMm: 25, label: 'hipThrustBackPad' },
              { body: 'pelvis', targetParts: ['HipThrustArm::mat_3'], maxDistMm: 25, label: 'hipThrustRoller' },
            ],
            movingParts: [{ name: 'HipThrustArm', ref: hipThrustMachine.armGroup, expectedAxis: 'rot', minDelta: 0.05 }],
          };
        case 'leverageDeadliftMachine':
          return {
            groundedParts: ['LeverageDeadliftFrame'],
            cushionMeshes: ['LeverageDeadliftFrame::mat_7'],
            gripParts: ['LeverageDeadliftArm::mat_1'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['LeverageDeadliftArm::mat_1'], maxDistMm: 18, label: 'deadliftPegL' },
              { body: 'hand.R', targetParts: ['LeverageDeadliftArm::mat_1'], maxDistMm: 18, label: 'deadliftPegR' },
            ],
            movingParts: [{ name: 'LeverageDeadliftArm', ref: leverageDeadliftMachine.armGroup, expectedAxis: 'rot', minDelta: 0.04 }],
          };
        default:
          return null;
      }
    },
  };
}
