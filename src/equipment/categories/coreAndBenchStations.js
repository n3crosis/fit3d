import * as THREE from 'three';
import {
  mountGlbLazy,
  orientSegmentMesh,
  createConnectorMaterials,
} from '../equipmentLoader.js';

/**
 * Core & Bench Stations Equipment Category Module (Wave 1 — `eq-core-stations`)
 *
 * Self-contained Wave 0 plugin module owning 10 Drive-sourced Technogym glTF 2.0 `.glb` assets
 * (`public/models/equipment/cs_*.glb`, all floor-grounded at `Y = 0.000 m`, athlete facing `+Z`,
 * lazy-mounted via `mountGlbLazy`) plus transverse `bench_flat.glb` reuse for bench dips:
 *
 *   1. Preacher / Scott Curl Bench (`cs_preacher_bench.glb`)
 *        Kinds: `preacherBenchBarbell`, `preacherBenchEzBar`, `preacherBenchDumbbells`, `preacherBenchCable`
 *   2. 45° Roman Chair / Hyperextension Bench (`cs_roman_chair.glb`)
 *        Kind: `romanChair`
 *   3. Glute-Ham Developer (GHD) Bench (`cs_ghd_bench.glb`)
 *        Kind: `ghdBench`
 *   4. Abdominal Crunch Machine (`cs_ab_crunch_frame.glb` + pivoting `cs_ab_crunch_arm.glb`)
 *        Kind: `abCrunchMachine`
 *   5. Rotary Torso / Oblique Twist Machine (`cs_rotary_torso_frame.glb` + swiveling `cs_rotary_torso_seat.glb`)
 *        Kind: `rotaryTorsoMachine`
 *   6. Seated Lower Back Extension Machine (`cs_lower_back_frame.glb` + pivoting `cs_lower_back_arm.glb`)
 *        Kind: `lowerBackMachine`
 *   7. Seated Utility / Shoulder Bench (`cs_utility_bench.glb`, 80° upright backrest)
 *        Kinds: `utilityBenchDumbbells`, `utilityBenchBarbell`, `utilityBenchEzBar`, `utilityBenchOnly`
 *   8. Bench Dip Station (reuses `bench_flat.glb` transversely behind athlete)
 *        Kind: `benchDip`
 */

const DEG = Math.PI / 180;

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Exact calibrated ergonomic coordinates emitted by `scripts/build_eq_core_stations.mjs`
 * for the 1.75 m `HumanBodyRig` (all coordinates in world meters, athlete facing `+Z`).
 */
export const CORE_STATION_SPECS = {
  preacherBench: {
    seatTopY: 0.5404,
    seatFrontLipY: 0.5164,
    seatZRange: [-0.3121, -0.0154],
    seatCenterZ: -0.1637,
    padTopCrest: [0, 0.9601, 0.1218],
    padBottomEdge: [0, 0.6456, 0.4321],
    padHalfWidth: 0.3901,
    padSlopeDeg: 45.0,
    padSurfaceNormal: [0, 0.7071, 0.7071],
    catchBarPos: [0, 0.487, 0.442],
    cableTowerZ: 1.18,
    cablePulleyExit: [0, 0.24, 0.9653],
  },
  romanChair: {
    hipPadBounds: {
      xMin: -0.2086,
      xMax: 0.2086,
      yMin: 0.5063,
      yMax: 0.7339,
      zMin: 0.0986,
      zMax: 0.3942,
    },
    hipPadCrest: [0, 0.7339, 0.3492],
    hipPadSurfaceNormal: [0, 0.7431, -0.6691],
    ankleRollerCenter: [0, 0.421, -0.3026],
    ankleRollerRadius: 0.0707,
    footplateCenter: [0, 0.1961, -0.3945],
    benchAngleDeg: 45.0,
  },
  ghdBench: {
    bolsterCenter: [0, 1.1025, 0.2133],
    bolsterTopY: 1.2425,
    bolsterRadius: 0.14,
    bolsterHalfWidth: 0.322,
    kneePadTopY: 1.0187,
    kneePadZRange: [-0.1102, 0.0733],
    ankleClampCenter: [0, 1.1104, -0.3136],
    ankleLowerRollerY: 0.987,
    ankleUpperRollerY: 1.2151,
    footplateFrontZ: -0.4766,
  },
  abCrunch: {
    pivotPos: [0, 0.702, -0.157],
    seatTopY: 0.510,
    seatCenterZ: 0.0003,
    lumbarPadCenter: [0.0019, 0.6548, -0.3177],
    footrestCenter: [-0.0017, 0.2551, 0.6036],
    shinRollerCenter: [0, 0.255, 0.604],
    shinRollerRadius: 0.05,
    handleRestWorldL: [0.245, 1.297, 0.328],
    handleRestWorldR: [-0.245, 1.297, 0.328],
    handleRestLocalL: [0.245, 0.595, 0.485],
    handleRestLocalR: [-0.245, 0.595, 0.485],
    upperPadRestLocal: [0, 0.4191, -0.0288],
    crunchRotRangeDeg: [-4, 34],
  },
  rotaryTorso: {
    pivotPos: [0, 0, 0],
    seatTopY: 0.484,
    seatCenterZ: 0.1308,
    kneePadCenter: [0.0002, 0.5932, 0.5033],
    kneePadHalfWidth: 0.0996,
    backPadFront: [0, 0.9496, -0.0818],
    armPadCenterL: [0.235, 1.115, 0.390],
    handleWorldL: [0.235, 1.115, 0.390],
    handleWorldR: [-0.235, 1.115, 0.390],
    footrestCenter: [0.0002, 0.1732, 0.7402],
    twistRotYRangeDeg: [-36, 36],
  },
  lowerBack: {
    pivotPos: [0, 0.702, -0.156],
    rollerRestWorld: [-0.0006, 1.0648, -0.2651],
    rollerRestLocal: [-0.0006, 0.3628, -0.1091],
    rollerRadius: 0.0646,
    armLen: 0.3788,
    seatTopY: 0.510,
    seatCenterZ: 0.0005,
    pelvicPadFront: [0, 0.6549, -0.2252],
    footrestCenter: [-0.0001, 0.2551, 0.6038],
    extensionRotXRangeDeg: [-42, 56],
  },
  utilityBench: {
    seatTopY: 0.4713,
    seatZRange: [-0.0405, 0.2543],
    seatCenterZ: 0.1069,
    seatHalfWidth: 0.1899,
    backrestTopY: 1.0599,
    backrestBotY: 0.4823,
    backrestFrontBotZ: -0.0545,
    backrestFrontTopZ: -0.1664,
    backrestAngleDeg: 79.0273,
    backrestHalfWidth: 0.1391,
  },
  benchDip: {
    reusesGlb: 'bench_flat.glb',
    position: [0.14, 0, -0.34],
    rotationY: Math.PI / 2,
    padTopY: 0.46,
    frontEdgeZ: -0.209,
    backEdgeZ: -0.471,
    halfWidthX: 0.588,
  },
  ezBar: {
    gripSpanHalf: 0.435,
    shaftRadius: 0.0145,
    plateRadius: 0.16,
  },
};

export const CORE_STATION_KINDS = [
  'preacherBenchBarbell',
  'preacherBenchEzBar',
  'preacherBenchDumbbells',
  'preacherBenchCable',
  'romanChair',
  'ghdBench',
  'abCrunchMachine',
  'rotaryTorsoMachine',
  'lowerBackMachine',
  'utilityBenchDumbbells',
  'utilityBenchBarbell',
  'utilityBenchEzBar',
  'utilityBenchOnly',
  'benchDip',
];

function resolveMats(mats) {
  const fallback = createConnectorMaterials();
  const src = mats || fallback;
  return {
    cable: src.cable || fallback.cable,
    rope: src.rope || fallback.rope,
    frameDark: src.frameDark || fallback.frameDark,
    chrome: src.chrome || fallback.chrome,
    pad: src.pad || fallback.pad,
    technoYellow: src.technoYellow || fallback.technoYellow,
  };
}

function addCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * Helper: computes the world-space position of the left/right Ab Crunch overhead grab handle
 * for a given arm pitch `rotXRad` (positive = crunched forward toward +Z).
 */
export function getAbCrunchHandleWorld(rotXRad, side = 'L', out = new THREE.Vector3()) {
  const spec = CORE_STATION_SPECS.abCrunch;
  const loc = side === 'L' ? spec.handleRestLocalL : spec.handleRestLocalR;
  const c = Math.cos(rotXRad);
  const s = Math.sin(rotXRad);
  const ry = loc[1] * c - loc[2] * s;
  const rz = loc[1] * s + loc[2] * c;
  return out.set(spec.pivotPos[0] + loc[0], spec.pivotPos[1] + ry, spec.pivotPos[2] + rz);
}

/**
 * Helper: computes the world-space center of the Lower Back upper-back padded roller
 * for a given arm pitch `rotXRad` (negative = extended backward toward -Z).
 */
export function getLowerBackRollerWorld(rotXRad, out = new THREE.Vector3()) {
  const spec = CORE_STATION_SPECS.lowerBack;
  const loc = spec.rollerRestLocal;
  const c = Math.cos(rotXRad);
  const s = Math.sin(rotXRad);
  const ry = loc[1] * c - loc[2] * s;
  const rz = loc[1] * s + loc[2] * c;
  return out.set(spec.pivotPos[0] + loc[0], spec.pivotPos[1] + ry, spec.pivotPos[2] + rz);
}

/**
 * Factory creating the self-contained Core & Bench Stations plugin module for `GymEquipmentManager`.
 */
export function createCoreStationsModule(mats) {
  const m = resolveMats(mats);
  const root = new THREE.Group();
  root.name = 'CoreAndBenchStationsRoot';

  // ==========================================================================
  // 1. PREACHER / SCOTT CURL BENCH + OPTIONAL LOW-PULLEY CABLE + LIVE EZ-BAR
  // ==========================================================================
  const preacherGroup = new THREE.Group();
  preacherGroup.name = 'CS_PreacherBenchStation';
  preacherGroup.visible = false;

  const preacherFrame = new THREE.Group();
  preacherFrame.name = 'CS_PreacherBenchFrame';
  mountGlbLazy(preacherFrame, 'cs_preacher_bench.glb');
  preacherGroup.add(preacherFrame);

  // Dedicated low-pulley cable tower + bar for `preacherBenchCable` (reuses cached `cable_tower.glb` + `cable_carriage.glb`)
  const preacherCableGroup = new THREE.Group();
  preacherCableGroup.name = 'CS_PreacherCableSystem';
  preacherCableGroup.visible = false;

  const cableTowerGroup = new THREE.Group();
  cableTowerGroup.name = 'CS_PreacherCableTower';
  cableTowerGroup.position.set(0, 0, CORE_STATION_SPECS.preacherBench.cableTowerZ);
  cableTowerGroup.rotation.set(0, Math.PI, 0);
  mountGlbLazy(cableTowerGroup, 'cable_tower.glb');

  const cableCarriage = new THREE.Group();
  cableCarriage.name = 'CS_PreacherCableCarriage';
  cableCarriage.position.set(0, 0.24, 0.2260);
  mountGlbLazy(cableCarriage, 'cable_carriage.glb');
  cableTowerGroup.add(cableCarriage);

  const feedCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);
  feedCable.name = 'CS_PreacherFeedCable';
  orientSegmentMesh(feedCable, new THREE.Vector3(0, 0.295, 0.13), new THREE.Vector3(0, 2.333, 0.050));
  cableTowerGroup.add(feedCable);

  const cableBarGroup = new THREE.Group();
  cableBarGroup.name = 'CS_PreacherCableBar';
  const cableBarShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.56, 18), m.chrome);
  cableBarShaft.rotation.z = Math.PI / 2;
  cableBarGroup.add(cableBarShaft);
  addCyl(cableBarGroup, 0.0148, 0.0148, 0.13, m.rope, 0.17, 0, 0, 0, 0, Math.PI / 2, 16);
  addCyl(cableBarGroup, 0.0148, 0.0148, 0.13, m.rope, -0.17, 0, 0, 0, 0, Math.PI / 2, 16);
  addCyl(cableBarGroup, 0.018, 0.018, 0.032, m.frameDark, 0, 0, 0, 0, 0, Math.PI / 2, 14);
  const cableSwivelRing = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0038, 8, 16), m.technoYellow);
  cableSwivelRing.position.set(0, 0, 0.016);
  cableBarGroup.add(cableSwivelRing);
  cableBarGroup.position.set(0, 0.72, 0.50);

  const liveCable = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 10), m.cable);
  liveCable.name = 'CS_PreacherLiveCable';
  const pulleyExitWorld = new THREE.Vector3(...CORE_STATION_SPECS.preacherBench.cablePulleyExit);

  preacherCableGroup.add(cableTowerGroup, cableBarGroup, liveCable);
  preacherGroup.add(preacherCableGroup);

  // Shared live EZ-bar instance (reuses cached `fp_ez_bar.glb` for `preacherBenchEzBar` & `utilityBenchEzBar`)
  const ezBarGroup = new THREE.Group();
  ezBarGroup.name = 'CS_EzBar';
  ezBarGroup.visible = false;
  ezBarGroup.position.set(0, 0.75, 0.45);
  mountGlbLazy(ezBarGroup, 'fp_ez_bar.glb');

  // ==========================================================================
  // 2. 45° ROMAN CHAIR / HYPEREXTENSION BENCH (`cs_roman_chair.glb`)
  // ==========================================================================
  const romanChairGroup = new THREE.Group();
  romanChairGroup.name = 'CS_RomanChairStation';
  romanChairGroup.visible = false;

  const romanChairFrame = new THREE.Group();
  romanChairFrame.name = 'CS_RomanChairFrame';
  mountGlbLazy(romanChairFrame, 'cs_roman_chair.glb');
  romanChairGroup.add(romanChairFrame);

  // ==========================================================================
  // 3. GLUTE-HAM DEVELOPER (GHD) BENCH (`cs_ghd_bench.glb`)
  // ==========================================================================
  const ghdGroup = new THREE.Group();
  ghdGroup.name = 'CS_GhdBenchStation';
  ghdGroup.visible = false;

  const ghdFrame = new THREE.Group();
  ghdFrame.name = 'CS_GhdBenchFrame';
  mountGlbLazy(ghdFrame, 'cs_ghd_bench.glb');
  ghdGroup.add(ghdFrame);

  // ==========================================================================
  // 4. ABDOMINAL CRUNCH MACHINE (`cs_ab_crunch_frame.glb` + `cs_ab_crunch_arm.glb`)
  // ==========================================================================
  const abCrunchGroup = new THREE.Group();
  abCrunchGroup.name = 'CS_AbCrunchMachine';
  abCrunchGroup.visible = false;

  const abCrunchFrame = new THREE.Group();
  abCrunchFrame.name = 'CS_AbCrunchFrame';
  mountGlbLazy(abCrunchFrame, 'cs_ab_crunch_frame.glb');

  const abPivot = new THREE.Vector3(...CORE_STATION_SPECS.abCrunch.pivotPos);
  const abUpperPadRest = new THREE.Vector3(...CORE_STATION_SPECS.abCrunch.upperPadRestLocal);
  const abUpperPadRadius = Math.hypot(abUpperPadRest.y, abUpperPadRest.z);
  const abUpperPadRestAngle = Math.atan2(abUpperPadRest.z, abUpperPadRest.y);

  const abCrunchArm = new THREE.Group();
  abCrunchArm.name = 'CS_AbCrunchArm';
  abCrunchArm.position.copy(abPivot);
  mountGlbLazy(abCrunchArm, 'cs_ab_crunch_arm.glb');

  abCrunchGroup.add(abCrunchFrame, abCrunchArm);

  let abCrunchExplicitDriven = false;
  function setAbCrunchArmAngle(rotXRad) {
    abCrunchExplicitDriven = true;
    abCrunchArm.rotation.x = THREE.MathUtils.clamp(rotXRad, -12 * DEG, 42 * DEG);
  }

  function syncAbCrunch(rig) {
    if (abCrunchExplicitDriven) {
      return;
    }
    if (!rig) return;
    const sp1 = rig.getBoneWorldPosition('spine_01', _vA);
    const sp3 = rig.getBoneWorldPosition('spine_03', _vB);
    const sDir = _vC.subVectors(sp3, sp1);
    const spineLen = Math.max(0.15, sDir.length());
    sDir.divideScalar(spineLen);

    // Posterior surface normal in YZ plane pointing behind upper back (-Z when upright)
    const bnY = sDir.z;
    const bnZ = -sDir.y;
    const bnLen = Math.hypot(bnY, bnZ) || 1;
    const ny = bnY / bnLen;
    const nz = bnZ / bnLen;

    // Keep upper crunch pad (`half-depth = 0.059 m`) flush behind chest (`back skin = 0.078 m`)
    const backOffset = 0.142;
    const ty = sp3.y + ny * backOffset;
    const tz = sp3.z + nz * backOffset;
    const targetAngle = Math.atan2(tz - abPivot.z, Math.max(0.08, ty - abPivot.y));
    let rotX = targetAngle - abUpperPadRestAngle;
    while (rotX > Math.PI) rotX -= Math.PI * 2;
    while (rotX < -Math.PI) rotX += Math.PI * 2;
    abCrunchArm.rotation.x = THREE.MathUtils.clamp(rotX, -12 * DEG, 42 * DEG);
  }

  // ==========================================================================
  // 5. ROTARY TORSO MACHINE (`cs_rotary_torso_frame.glb` + `cs_rotary_torso_seat.glb`)
  // ==========================================================================
  const rotaryTorsoGroup = new THREE.Group();
  rotaryTorsoGroup.name = 'CS_RotaryTorsoMachine';
  rotaryTorsoGroup.visible = false;

  const rotaryFrame = new THREE.Group();
  rotaryFrame.name = 'CS_RotaryTorsoFrame';
  mountGlbLazy(rotaryFrame, 'cs_rotary_torso_frame.glb');

  const rotaryPivot = new THREE.Vector3(...CORE_STATION_SPECS.rotaryTorso.pivotPos);
  const rotarySeat = new THREE.Group();
  rotarySeat.name = 'CS_RotaryTorsoSeat';
  rotarySeat.position.copy(rotaryPivot);
  mountGlbLazy(rotarySeat, 'cs_rotary_torso_seat.glb');

  rotaryTorsoGroup.add(rotaryFrame, rotarySeat);

  let rotaryExplicitDriven = false;
  function setRotaryCarriageYaw(yawRad) {
    rotaryExplicitDriven = true;
    rotarySeat.rotation.y = THREE.MathUtils.clamp(yawRad, -42 * DEG, 42 * DEG);
  }

  function syncRotaryTorso(rig) {
    if (rotaryExplicitDriven) {
      return;
    }
    if (!rig) return;
    const sp3 = rig.bones?.get('spine_03');
    if (sp3) {
      sp3.getWorldQuaternion(_quat);
      _vD.set(0, 0, 1).applyQuaternion(_quat);
      const yaw = Math.atan2(_vD.x, _vD.z);
      rotarySeat.rotation.y = THREE.MathUtils.clamp(yaw, -42 * DEG, 42 * DEG);
    }
  }

  // ==========================================================================
  // 6. SEATED LOWER BACK EXTENSION (`cs_lower_back_frame.glb` + `cs_lower_back_arm.glb`)
  // ==========================================================================
  const lowerBackGroup = new THREE.Group();
  lowerBackGroup.name = 'CS_LowerBackMachine';
  lowerBackGroup.visible = false;

  const lowerBackFrame = new THREE.Group();
  lowerBackFrame.name = 'CS_LowerBackFrame';
  mountGlbLazy(lowerBackFrame, 'cs_lower_back_frame.glb');

  const lbPivot = new THREE.Vector3(...CORE_STATION_SPECS.lowerBack.pivotPos);
  const lbRollerRest = new THREE.Vector3(...CORE_STATION_SPECS.lowerBack.rollerRestLocal);
  const lbArmLen = Math.hypot(lbRollerRest.y, lbRollerRest.z);
  const lbRestAngle = Math.atan2(lbRollerRest.z, lbRollerRest.y);

  const lowerBackArm = new THREE.Group();
  lowerBackArm.name = 'CS_LowerBackArm';
  lowerBackArm.position.copy(lbPivot);
  mountGlbLazy(lowerBackArm, 'cs_lower_back_arm.glb');

  lowerBackGroup.add(lowerBackFrame, lowerBackArm);

  function syncLowerBack(rig) {
    if (!rig) return;
    const sp1 = rig.getBoneWorldPosition('spine_01', _vA);
    const sp3 = rig.getBoneWorldPosition('spine_03', _vB);
    const sDir = _vC.subVectors(sp3, sp1);
    const spineLen = Math.max(0.15, sDir.length());
    sDir.divideScalar(spineLen);

    // Posterior surface normal in YZ plane pointing behind upper back (-Z when upright)
    const backNormY = sDir.z;
    const backNormZ = -sDir.y;
    const bnLen = Math.hypot(backNormY, backNormZ) || 1;
    const ny = backNormY / bnLen;
    const nz = backNormZ / bnLen;

    // Exact tangent contact offset from upper thoracic center (`spine_03` back skin ~0.076m + roller r = 0.065m)
    // so padded roller presses FLUSH (0..14 mm gap & <=10 mm pen!) against the scapulae across the ENTIRE arc!
    const contactOffset = 0.141;
    const ty = sp3.y + ny * contactOffset;
    const tz = sp3.z + nz * contactOffset;
    const targetAngle = Math.atan2(tz - lbPivot.z, Math.max(0.04, ty - lbPivot.y));
    let rotX = targetAngle - lbRestAngle;
    while (rotX > Math.PI) rotX -= Math.PI * 2;
    while (rotX < -Math.PI) rotX += Math.PI * 2;
    lowerBackArm.rotation.x = THREE.MathUtils.clamp(rotX, -42 * DEG, 60 * DEG);
  }

  // ==========================================================================
  // 7. SEATED UTILITY / SHOULDER BENCH (`cs_utility_bench.glb`)
  // ==========================================================================
  const utilityBenchGroup = new THREE.Group();
  utilityBenchGroup.name = 'CS_UtilityBenchStation';
  utilityBenchGroup.visible = false;

  const utilityBenchFrame = new THREE.Group();
  utilityBenchFrame.name = 'CS_UtilityBenchFrame';
  mountGlbLazy(utilityBenchFrame, 'cs_utility_bench.glb');
  utilityBenchGroup.add(utilityBenchFrame);

  // ==========================================================================
  // 8. BENCH DIP STATION (reuses existing `bench_flat.glb` transversely)
  // ==========================================================================
  const benchDipGroup = new THREE.Group();
  benchDipGroup.name = 'CS_BenchDipStation';
  benchDipGroup.visible = false;

  const benchDipFlat = new THREE.Group();
  benchDipFlat.name = 'CS_BenchDipFlat';
  mountGlbLazy(benchDipFlat, 'bench_flat.glb', {
    position: CORE_STATION_SPECS.benchDip.position,
    rotation: [0, CORE_STATION_SPECS.benchDip.rotationY, 0],
  });
  benchDipGroup.add(benchDipFlat);

  root.add(
    preacherGroup,
    ezBarGroup,
    romanChairGroup,
    ghdGroup,
    abCrunchGroup,
    rotaryTorsoGroup,
    lowerBackGroup,
    utilityBenchGroup,
    benchDipGroup
  );

  // ==========================================================================
  // PROP SYNC HELPERS (EZ-Bar, Preacher Cable Bar, Optional Barbell/DB auto-sync)
  // ==========================================================================
  function syncEzBar(rig) {
    if (ezBarGroup.userData.manualPose) return;
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    ezBarGroup.position.addVectors(gL, gR).multiplyScalar(0.5);
    ezBarGroup.position.y = Math.max(ezBarGroup.position.y, CORE_STATION_SPECS.ezBar.plateRadius + 0.005);

    _xAxis.subVectors(gL, gR);
    if (_xAxis.lengthSq() < 1e-5) _xAxis.set(1, 0, 0);
    _xAxis.normalize();

    const shL = rig.getBoneWorldPosition('upperarm.L', _vC);
    const shR = rig.getBoneWorldPosition('upperarm.R', _vD);
    _vE.addVectors(shL, shR).multiplyScalar(0.5);
    _zAxis.subVectors(ezBarGroup.position, _vE);
    _zAxis.addScaledVector(_xAxis, -_zAxis.dot(_xAxis));
    if (_zAxis.lengthSq() < 1e-4) _zAxis.set(0, 0, 1);
    _zAxis.normalize();
    _yAxis.crossVectors(_zAxis, _xAxis).normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    ezBarGroup.quaternion.setFromRotationMatrix(_mat4);
    // Exact measured fp_ez_bar.glb mat_0 shaft camber Y(|X|):
    //   center peak (+0.038 @ |X| <= 0.115), inner grip valley (-0.043 @ |X| in [0.145..0.205]),
    //   outer grip crest (+0.033 @ |X| in [0.265..0.325]), straight sleeve (0 @ |X| >= 0.375)
    const halfSpan = gL.distanceTo(gR) * 0.5;
    let shaftLocalY = 0;
    if (halfSpan <= 0.115) {
      shaftLocalY = 0.038;
    } else if (halfSpan < 0.145) {
      shaftLocalY = THREE.MathUtils.lerp(0.038, -0.043, (halfSpan - 0.115) / 0.03);
    } else if (halfSpan <= 0.205) {
      shaftLocalY = -0.043;
    } else if (halfSpan < 0.265) {
      shaftLocalY = THREE.MathUtils.lerp(-0.043, 0.033, (halfSpan - 0.205) / 0.06);
    } else if (halfSpan <= 0.325) {
      shaftLocalY = 0.033;
    } else if (halfSpan < 0.375) {
      shaftLocalY = THREE.MathUtils.lerp(0.033, 0, (halfSpan - 0.325) / 0.05);
    }
    ezBarGroup.position.addScaledVector(_yAxis, -shaftLocalY);
  }

  function syncPreacherCable(rig) {
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);

    _xAxis.subVectors(gL, gR);
    const span = _xAxis.length();
    if (span < 0.04) _xAxis.set(1, 0, 0);
    else _xAxis.divideScalar(span);

    // Orient swivel toward the low-pulley exit at (0, 0.24, 0.965)
    _zAxis.subVectors(pulleyExitWorld, mid);
    _zAxis.addScaledVector(_xAxis, -_zAxis.dot(_xAxis));
    if (_zAxis.lengthSq() < 1e-4) _zAxis.set(0, 0, 1);
    _zAxis.normalize();
    _yAxis.crossVectors(_zAxis, _xAxis).normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();

    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    cableBarGroup.position.copy(mid);
    cableBarGroup.quaternion.setFromRotationMatrix(_mat4);

    // Live taut cable from swivel ring directly into low-pulley carriage wheel exit
    _vD.copy(mid).addScaledVector(_zAxis, 0.022);
    orientSegmentMesh(liveCable, pulleyExitWorld, _vD);
  }

  function syncSharedBarbellFallback(rig, ctx) {
    const bar = ctx?.powerRig?.barbell;
    if (!bar) return;
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);
    // Respect archetype's explicit placement if already aligned within 6 cm; otherwise track hands cleanly
    if (bar.position.distanceTo(mid) > 0.06) {
      bar.position.copy(mid);
      bar.rotation.set(0, 0, 0);
    }
  }

  function syncSharedDumbbellsFallback(rig, ctx) {
    if (!ctx?.dumbbells) return;
    for (const [side, db] of [
      ['L', ctx.dumbbells.left],
      ['R', ctx.dumbbells.right],
    ]) {
      const sock = rig.sockets?.[`hand.${side}`];
      if (!sock || !db || !db.visible) continue;
      sock.updateWorldMatrix(true, false);
      sock.getWorldPosition(_vA);
      if (db.position.distanceTo(_vA) > 0.05) {
        sock.getWorldQuaternion(_quat);
        db.position.copy(_vA);
        db.quaternion.copy(_quat);
        db.rotateY(Math.PI / 2);
      }
    }
  }

  // ==========================================================================
  // WAVE 0 MODULE CONTRACT METHODS
  // ==========================================================================
  function hideAll() {
    preacherGroup.visible = false;
    preacherCableGroup.visible = false;
    ezBarGroup.visible = false;
    romanChairGroup.visible = false;
    ghdGroup.visible = false;
    abCrunchGroup.visible = false;
    rotaryTorsoGroup.visible = false;
    lowerBackGroup.visible = false;
    utilityBenchGroup.visible = false;
    benchDipGroup.visible = false;
  }

  function setActive(kind, ctx) {
    hideAll();
    ezBarGroup.userData.manualPose = false;
    abCrunchExplicitDriven = false;
    rotaryExplicitDriven = false;

    if (!CORE_STATION_KINDS.includes(kind)) {
      root.visible = false;
      return null;
    }
    root.visible = true;

    if (
      kind === 'preacherBenchBarbell' ||
      kind === 'preacherBenchEzBar' ||
      kind === 'preacherBenchDumbbells' ||
      kind === 'preacherBenchCable'
    ) {
      preacherGroup.visible = true;
      if (kind === 'preacherBenchBarbell' && ctx?.powerRig) {
        ctx.powerRig.group.visible = true;
        ctx.powerRig.rackGroup.visible = false;
        if (ctx.powerRig.barbell?.userData?.platesGroup) {
          ctx.powerRig.barbell.userData.platesGroup.visible = true;
        }
        return preacherFrame;
      }
      if (kind === 'preacherBenchEzBar') {
        ezBarGroup.visible = true;
        ezBarGroup.position.set(0, 0.72, 0.50);
        ezBarGroup.rotation.set(0, 0, 0);
        return root; // triggers lazy load of both `cs_preacher_bench.glb` and `fp_ez_bar.glb`
      }
      if (kind === 'preacherBenchDumbbells' && ctx?.dumbbells) {
        ctx.dumbbells.group.visible = true;
        ctx.dumbbells.left.visible = true;
        ctx.dumbbells.right.visible = true;
        return preacherFrame;
      }
      if (kind === 'preacherBenchCable') {
        preacherCableGroup.visible = true;
        return preacherGroup;
      }
      return preacherFrame;
    }

    if (kind === 'romanChair') {
      romanChairGroup.visible = true;
      return romanChairGroup;
    }

    if (kind === 'ghdBench') {
      ghdGroup.visible = true;
      return ghdGroup;
    }

    if (kind === 'abCrunchMachine') {
      abCrunchGroup.visible = true;
      return abCrunchGroup;
    }

    if (kind === 'rotaryTorsoMachine') {
      rotaryTorsoGroup.visible = true;
      return rotaryTorsoGroup;
    }

    if (kind === 'lowerBackMachine') {
      lowerBackGroup.visible = true;
      return lowerBackGroup;
    }

    if (
      kind === 'utilityBenchDumbbells' ||
      kind === 'utilityBenchBarbell' ||
      kind === 'utilityBenchEzBar' ||
      kind === 'utilityBenchOnly'
    ) {
      utilityBenchGroup.visible = true;
      if (kind === 'utilityBenchDumbbells' && ctx?.dumbbells) {
        ctx.dumbbells.group.visible = true;
        ctx.dumbbells.left.visible = true;
        ctx.dumbbells.right.visible = true;
        return utilityBenchFrame;
      }
      if (kind === 'utilityBenchBarbell' && ctx?.powerRig) {
        ctx.powerRig.group.visible = true;
        ctx.powerRig.rackGroup.visible = false;
        if (ctx.powerRig.barbell?.userData?.platesGroup) {
          ctx.powerRig.barbell.userData.platesGroup.visible = true;
        }
        return utilityBenchFrame;
      }
      if (kind === 'utilityBenchEzBar') {
        ezBarGroup.visible = true;
        ezBarGroup.position.set(0, 0.76, 0.38);
        ezBarGroup.rotation.set(0, 0, 0);
        return root; // triggers lazy load of both `cs_utility_bench.glb` and `fp_ez_bar.glb`
      }
      return utilityBenchFrame;
    }

    if (kind === 'benchDip') {
      benchDipGroup.visible = true;
      return benchDipGroup;
    }

    return null;
  }

  function sync(rig, kind, ctx) {
    if (!rig) return;
    if (kind === 'abCrunchMachine') {
      syncAbCrunch(rig);
    } else if (kind === 'rotaryTorsoMachine') {
      syncRotaryTorso(rig);
    } else if (kind === 'lowerBackMachine') {
      syncLowerBack(rig);
    } else if (kind === 'preacherBenchEzBar' || kind === 'utilityBenchEzBar') {
      syncEzBar(rig);
    } else if (kind === 'preacherBenchCable') {
      syncPreacherCable(rig);
    } else if (kind === 'preacherBenchBarbell' || kind === 'utilityBenchBarbell') {
      syncSharedBarbellFallback(rig, ctx);
    } else if (kind === 'preacherBenchDumbbells' || kind === 'utilityBenchDumbbells') {
      syncSharedDumbbellsFallback(rig, ctx);
    }
  }

  function getColliders(kind, ctx) {
    const boxes = [];
    const capsules = [];

    if (
      kind === 'preacherBenchBarbell' ||
      kind === 'preacherBenchEzBar' ||
      kind === 'preacherBenchDumbbells' ||
      kind === 'preacherBenchCable'
    ) {
      const sp = CORE_STATION_SPECS.preacherBench;
      // Seat cushion box (margin accounts for pelvis capsule lowY = pelvis.y - 0.121 vs glute skin = pelvis.y - 0.088)
      boxes.push({
        name: 'preacherSeat',
        min: new THREE.Vector3(-0.19, 0.40, sp.seatZRange[0]),
        max: new THREE.Vector3(0.19, sp.seatTopY, sp.seatZRange[1]),
        checkKeys: ['pelvis'],
        margin: 0.036,
      });

      if (kind === 'preacherBenchBarbell' && ctx?.powerRig?.barbell) {
        const bp = ctx.powerRig.barbell.position;
        capsules.push({
          name: 'barbellShaft',
          a: new THREE.Vector3(-0.68, bp.y, bp.z),
          b: new THREE.Vector3(0.68, bp.y, bp.z),
          r: 0.0145,
          checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'],
        });
      } else if (kind === 'preacherBenchEzBar') {
        ezBarGroup.updateWorldMatrix(true, false);
        const a = new THREE.Vector3(-CORE_STATION_SPECS.ezBar.gripSpanHalf, 0, 0).applyMatrix4(ezBarGroup.matrixWorld);
        const b = new THREE.Vector3(CORE_STATION_SPECS.ezBar.gripSpanHalf, 0, 0).applyMatrix4(ezBarGroup.matrixWorld);
        capsules.push({
          name: 'ezBarShaft',
          a,
          b,
          r: CORE_STATION_SPECS.ezBar.shaftRadius,
          checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'],
        });
      } else if (kind === 'preacherBenchDumbbells' && ctx?.dumbbells) {
        for (const [side, db] of [
          ['L', ctx.dumbbells.left],
          ['R', ctx.dumbbells.right],
        ]) {
          if (!db.visible) continue;
          db.updateWorldMatrix(true, false);
          const headA = new THREE.Vector3(0, 0, 0.105).applyMatrix4(db.matrixWorld);
          const headB = new THREE.Vector3(0, 0, -0.105).applyMatrix4(db.matrixWorld);
          capsules.push(
            { name: `dumbbellHeadA.${side}`, a: headA, b: headA.clone(), r: 0.064, side, checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'] },
            { name: `dumbbellHeadB.${side}`, a: headB, b: headB.clone(), r: 0.064, side, checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'] }
          );
        }
      }
      return { boxes, capsules };
    }

    if (kind === 'romanChair') {
      const sp = CORE_STATION_SPECS.romanChair;
      const hb = sp.hipPadBounds;
      // Front hip pad clearance check for head/chest/shins (thighs/pelvis intentionally rest on cushion)
      boxes.push({
        name: 'romanChairHipPad',
        min: new THREE.Vector3(hb.xMin, hb.yMin, hb.zMin),
        max: new THREE.Vector3(hb.xMax, hb.yMax, hb.zMax),
        checkKeys: ['head', 'neck', 'shinL', 'shinR'],
        margin: 0.015,
      });
      return { boxes, capsules };
    }

    if (kind === 'ghdBench') {
      const sp = CORE_STATION_SPECS.ghdBench;
      capsules.push({
        name: 'ghdBolster',
        a: new THREE.Vector3(-sp.bolsterHalfWidth, sp.bolsterCenter[1], sp.bolsterCenter[2]),
        b: new THREE.Vector3(sp.bolsterHalfWidth, sp.bolsterCenter[1], sp.bolsterCenter[2]),
        r: sp.bolsterRadius,
        checkKeys: ['head', 'neck'],
        margin: 0.015,
      });
      return { boxes, capsules };
    }

    if (kind === 'abCrunchMachine') {
      const seatHollowY = 0.510;
      boxes.push({
        name: 'abCrunchSeat',
        min: new THREE.Vector3(-0.21, seatHollowY - 0.10, -0.19),
        max: new THREE.Vector3(0.21, seatHollowY, 0.19),
        checkKeys: ['pelvis'],
        margin: 0.036,
      });
      return { boxes, capsules };
    }

    if (kind === 'rotaryTorsoMachine') {
      const seatHollowY = 0.484;
      boxes.push({
        name: 'rotaryTorsoSeat',
        min: new THREE.Vector3(-0.21, seatHollowY - 0.08, -0.06),
        max: new THREE.Vector3(0.21, seatHollowY, 0.32),
        checkKeys: ['pelvis'],
        margin: 0.036,
      });
      return { boxes, capsules };
    }

    if (kind === 'lowerBackMachine') {
      const seatHollowY = 0.510;
      boxes.push({
        name: 'lowerBackSeat',
        min: new THREE.Vector3(-0.21, seatHollowY - 0.10, -0.19),
        max: new THREE.Vector3(0.21, seatHollowY, 0.19),
        checkKeys: ['pelvis'],
        margin: 0.036,
      });
      return { boxes, capsules };
    }

    if (
      kind === 'utilityBenchDumbbells' ||
      kind === 'utilityBenchBarbell' ||
      kind === 'utilityBenchEzBar' ||
      kind === 'utilityBenchOnly'
    ) {
      const sp = CORE_STATION_SPECS.utilityBench;
      boxes.push({
        name: 'utilitySeat',
        min: new THREE.Vector3(-sp.seatHalfWidth, sp.seatTopY - 0.09, sp.seatZRange[0]),
        max: new THREE.Vector3(sp.seatHalfWidth, sp.seatTopY, sp.seatZRange[1]),
        checkKeys: ['pelvis'],
        margin: 0.036,
      });
      if (kind === 'utilityBenchBarbell' && ctx?.powerRig?.barbell) {
        const bp = ctx.powerRig.barbell.position;
        capsules.push({
          name: 'barbellShaft',
          a: new THREE.Vector3(-0.68, bp.y, bp.z),
          b: new THREE.Vector3(0.68, bp.y, bp.z),
          r: 0.0145,
          checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'],
        });
      } else if (kind === 'utilityBenchEzBar') {
        ezBarGroup.updateWorldMatrix(true, false);
        const a = new THREE.Vector3(-CORE_STATION_SPECS.ezBar.gripSpanHalf, 0, 0).applyMatrix4(ezBarGroup.matrixWorld);
        const b = new THREE.Vector3(CORE_STATION_SPECS.ezBar.gripSpanHalf, 0, 0).applyMatrix4(ezBarGroup.matrixWorld);
        capsules.push({
          name: 'ezBarShaft',
          a,
          b,
          r: CORE_STATION_SPECS.ezBar.shaftRadius,
          checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'],
        });
      } else if (kind === 'utilityBenchDumbbells' && ctx?.dumbbells) {
        for (const [side, db] of [
          ['L', ctx.dumbbells.left],
          ['R', ctx.dumbbells.right],
        ]) {
          if (!db.visible) continue;
          db.updateWorldMatrix(true, false);
          const headA = new THREE.Vector3(0, 0, 0.105).applyMatrix4(db.matrixWorld);
          const headB = new THREE.Vector3(0, 0, -0.105).applyMatrix4(db.matrixWorld);
          capsules.push(
            { name: `dumbbellHeadA.${side}`, a: headA, b: headA.clone(), r: 0.064, side, checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'] },
            { name: `dumbbellHeadB.${side}`, a: headB, b: headB.clone(), r: 0.064, side, checkKeys: ['head', 'neck', 'chest', 'midTorso', 'thighL', 'thighR'] }
          );
        }
      }
      return { boxes, capsules };
    }

    if (kind === 'benchDip') {
      const sp = CORE_STATION_SPECS.benchDip;
      boxes.push({
        name: 'benchDipPad',
        min: new THREE.Vector3(-sp.halfWidthX, 0.398, sp.backEdgeZ),
        max: new THREE.Vector3(sp.halfWidthX, sp.padTopY, sp.frontEdgeZ),
        checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR'],
        margin: 0.008,
      });
      return { boxes, capsules };
    }

    return { boxes, capsules };
  }

  function getPhysicsProfile(kind, ctx) {
    if (
      kind === 'preacherBenchBarbell' ||
      kind === 'preacherBenchEzBar' ||
      kind === 'preacherBenchDumbbells' ||
      kind === 'preacherBenchCable'
    ) {
      const sp = CORE_STATION_SPECS.preacherBench;
      const profile = {
        supportPlane: {
          type: 'flat',
          topY: sp.seatTopY,
          zRange: [sp.seatZRange[0] - 0.06, sp.seatZRange[1] + 0.06],
          bodyKeys: ['pelvis'],
          margin: 0.036,
        },
      };
      if (kind === 'preacherBenchBarbell' && ctx?.powerRig?.barbell) {
        profile.barProjection = {
          barObj: ctx.powerRig.barbell,
          mode: 'frontClear',
          barRadius: 0.0145,
          halfWidth: 0.68,
          minY: 0.42,
          checkKeys: ['head', 'neck', 'chest'],
        };
      } else if (kind === 'preacherBenchEzBar') {
        profile.barProjection = {
          barObj: ezBarGroup,
          mode: 'frontClear',
          barRadius: CORE_STATION_SPECS.ezBar.shaftRadius,
          halfWidth: CORE_STATION_SPECS.ezBar.gripSpanHalf,
          minY: 0.42,
          checkKeys: ['head', 'neck', 'chest'],
        };
      }
      return profile;
    }

    if (kind === 'abCrunchMachine') {
      return {
        supportPlane: {
          type: 'flat',
          topY: 0.510,
          zRange: [-0.24, 0.22],
          bodyKeys: ['pelvis'],
          margin: 0.036,
        },
      };
    }

    if (kind === 'rotaryTorsoMachine') {
      return {
        supportPlane: {
          type: 'flat',
          topY: 0.484,
          zRange: [-0.10, 0.36],
          bodyKeys: ['pelvis'],
          margin: 0.036,
        },
      };
    }

    if (kind === 'lowerBackMachine') {
      return {
        supportPlane: {
          type: 'flat',
          topY: 0.510,
          zRange: [-0.22, 0.22],
          bodyKeys: ['pelvis'],
          margin: 0.036,
        },
      };
    }

    if (
      kind === 'utilityBenchDumbbells' ||
      kind === 'utilityBenchBarbell' ||
      kind === 'utilityBenchEzBar' ||
      kind === 'utilityBenchOnly'
    ) {
      const sp = CORE_STATION_SPECS.utilityBench;
      // Backrest plane normal pointing forward (+Z) and slightly upward (+Y) at 80° backrest pitch
      // Margins account for anatomical capsule overshoot (pelvis lowY = -0.121 vs skin -0.086; chest r=0.118 vs back skin 0.076)
      const backAngle = sp.backrestAngleDeg * DEG;
      const profile = {
        supportPlane: [
          {
            type: 'flat',
            topY: sp.seatTopY,
            zRange: [sp.seatZRange[0] - 0.06, sp.seatZRange[1] + 0.06],
            bodyKeys: ['pelvis'],
            margin: 0.036,
          },
          {
            type: 'inclined',
            origin: [0, sp.backrestBotY, sp.backrestFrontBotZ],
            normal: [0, Math.cos(backAngle), Math.sin(backAngle)],
            yRange: [sp.backrestBotY, sp.backrestTopY + 0.02],
            bodyKeys: ['midTorso', 'chest'],
            margin: 0.048,
          },
        ],
      };
      return profile;
    }

    return null;
  }

  function getAuditMeta(kind, ctx) {
    const hasRightDB = !ctx?.dumbbells?.right || ctx.dumbbells.right.visible !== false;
    switch (kind) {
      case 'preacherBenchBarbell':
        return {
          groundedParts: ['CS_PreacherBenchFrame'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          cushionBodies: {
            'CS_PreacherBenchFrame::mat_2': ['pelvis', 'upperArm.L', 'upperArm.R', 'elbow.L', 'elbow.R', 'chest'],
          },
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 25, label: 'preacher seat' },
            { body: 'upperArm.L', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'left upper arm on 45° pad' },
            { body: 'upperArm.R', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'right upper arm on 45° pad' },
            { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft'], maxDistMm: 20, label: 'left hand on barbell' },
            { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft'], maxDistMm: 20, label: 'right hand on barbell' },
          ],
          movingParts: [],
        };
      case 'preacherBenchDumbbells':
        return {
          groundedParts: ['CS_PreacherBenchFrame'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          cushionBodies: {
            'CS_PreacherBenchFrame::mat_2': ['pelvis', 'upperArm.L', 'upperArm.R', 'elbow.L', 'elbow.R', 'chest'],
          },
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 25, label: 'preacher seat' },
            { body: 'upperArm.L', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'left upper arm on 45° pad' },
            { body: 'upperArm.R', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'right upper arm on 45° pad' },
            { body: 'hand.L', targetParts: ['Dumbbell.L::mat_7'], maxDistMm: 20, label: 'left hand on dumbbell' },
            ...(hasRightDB
              ? [{ body: 'hand.R', targetParts: ['Dumbbell.R::mat_7'], maxDistMm: 20, label: 'right hand on dumbbell' }]
              : []),
          ],
          movingParts: [],
        };
      case 'preacherBenchEzBar':
        return {
          groundedParts: ['CS_PreacherBenchFrame'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          cushionBodies: {
            'CS_PreacherBenchFrame::mat_2': ['pelvis', 'upperArm.L', 'upperArm.R', 'elbow.L', 'elbow.R', 'chest'],
          },
          gripParts: ['CS_EzBar'],
          nonBlockingParts: ['CS_EzBar'],
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 25, label: 'preacher seat' },
            { body: 'upperArm.L', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'left upper arm on 45° pad' },
            { body: 'upperArm.R', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'right upper arm on 45° pad' },
            { body: 'hand.L', targetParts: ['CS_EzBar'], maxDistMm: 20, label: 'left hand on EZ bar' },
            { body: 'hand.R', targetParts: ['CS_EzBar'], maxDistMm: 20, label: 'right hand on EZ bar' },
          ],
          movingParts: [{ name: 'CS_EzBar', ref: ezBarGroup, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'preacherBenchCable':
        return {
          groundedParts: ['CS_PreacherBenchFrame', 'CS_PreacherCableTower'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          cushionBodies: {
            'CS_PreacherBenchFrame::mat_2': ['pelvis', 'upperArm.L', 'upperArm.R', 'elbow.L', 'elbow.R', 'chest'],
          },
          gripParts: ['CS_PreacherCableBar'],
          nonBlockingParts: ['CS_PreacherLiveCable', 'CS_PreacherFeedCable', 'CS_PreacherCableBar'],
          noCollisionParts: ['CS_PreacherLiveCable', 'CS_PreacherFeedCable'],
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 25, label: 'preacher seat' },
            { body: 'upperArm.L', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'left upper arm on 45° pad' },
            { body: 'upperArm.R', targetParts: ['CS_PreacherBenchFrame::mat_2'], maxDistMm: 22, label: 'right upper arm on 45° pad' },
            { body: 'hand.L', targetParts: ['CS_PreacherCableBar'], maxDistMm: 20, label: 'left hand on cable bar' },
            { body: 'hand.R', targetParts: ['CS_PreacherCableBar'], maxDistMm: 20, label: 'right hand on cable bar' },
          ],
          movingParts: [{ name: 'CS_PreacherCableBar', ref: cableBarGroup, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'romanChair':
        return {
          groundedParts: ['CS_RomanChairFrame'],
          cushionMeshes: ['CS_RomanChairFrame::mat_1'],
          rollerParts: ['CS_RomanChairFrame::mat_1'],
          footplateParts: ['CS_RomanChairFrame::mat_3'],
          contactTargets: [
            { body: 'thigh.L', targetParts: ['CS_RomanChairFrame::mat_1'], maxDistMm: 24, label: 'left hip bolster' },
            { body: 'thigh.R', targetParts: ['CS_RomanChairFrame::mat_1'], maxDistMm: 24, label: 'right hip bolster' },
            { body: 'shin.L', targetParts: ['CS_RomanChairFrame::mat_1'], maxDistMm: 24, label: 'left ankle roller' },
            { body: 'shin.R', targetParts: ['CS_RomanChairFrame::mat_1'], maxDistMm: 24, label: 'right ankle roller' },
            { body: 'foot.L', targetParts: ['CS_RomanChairFrame::mat_3'], maxDistMm: 24, label: 'left rear footplate' },
            { body: 'foot.R', targetParts: ['CS_RomanChairFrame::mat_3'], maxDistMm: 24, label: 'right rear footplate' },
          ],
          movingParts: [],
        };
      case 'ghdBench':
        return {
          groundedParts: ['CS_GhdBenchFrame'],
          cushionMeshes: ['CS_GhdBenchFrame::mat_10'],
          rollerParts: ['CS_GhdBenchFrame::mat_10'],
          footplateParts: ['CS_GhdBenchFrame::mat_0'],
          contactTargets: [
            { body: 'thigh.L', targetParts: ['CS_GhdBenchFrame::mat_10'], maxDistMm: 24, label: 'left thigh/hip bolster' },
            { body: 'thigh.R', targetParts: ['CS_GhdBenchFrame::mat_10'], maxDistMm: 24, label: 'right thigh/hip bolster' },
          ],
          movingParts: [],
        };
      case 'abCrunchMachine':
        return {
          groundedParts: ['CS_AbCrunchFrame'],
          cushionMeshes: ['CS_AbCrunchFrame::mat_4', 'CS_AbCrunchArm::mat_4'],
          footplateParts: ['CS_AbCrunchFrame::mat_12'],
          gripParts: ['CS_AbCrunchArm::mat_12', 'CS_AbCrunchArm::mat_7'],
          nonBlockingParts: ['CS_AbCrunchArm::mat_3'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['CS_AbCrunchArm::mat_12'], maxDistMm: 20, label: 'left overhead crunch handle' },
            { body: 'hand.R', targetParts: ['CS_AbCrunchArm::mat_12'], maxDistMm: 20, label: 'right overhead crunch handle' },
            { body: 'spine_03', targetParts: ['CS_AbCrunchArm::mat_4'], maxDistMm: 25, label: 'upper back crunch pad' },
            { body: 'pelvis', targetParts: ['CS_AbCrunchFrame::mat_4'], maxDistMm: 25, label: 'crunch seat cushion' },
            { body: 'foot.L', targetParts: ['CS_AbCrunchFrame::mat_12'], maxDistMm: 24, label: 'left angled footplate' },
            { body: 'foot.R', targetParts: ['CS_AbCrunchFrame::mat_12'], maxDistMm: 24, label: 'right angled footplate' },
          ],
          movingParts: [{ name: 'CS_AbCrunchArm', ref: abCrunchArm, expectedAxis: 'rot', minDelta: 0.06 }],
        };
      case 'rotaryTorsoMachine':
        return {
          groundedParts: ['CS_RotaryTorsoFrame'],
          cushionMeshes: ['CS_RotaryTorsoFrame::mat_6', 'CS_RotaryTorsoFrame::mat_12', 'CS_RotaryTorsoSeat::mat_6'],
          rollerParts: ['CS_RotaryTorsoFrame::mat_12'],
          footplateParts: ['CS_RotaryTorsoFrame::mat_13'],
          gripParts: ['CS_RotaryTorsoSeat::mat_12', 'CS_RotaryTorsoSeat::mat_4'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['CS_RotaryTorsoSeat::mat_12'], maxDistMm: 20, label: 'left rotary overhead handle' },
            { body: 'hand.R', targetParts: ['CS_RotaryTorsoSeat::mat_12'], maxDistMm: 20, label: 'right rotary overhead handle' },
            { body: 'spine_03', targetParts: ['CS_RotaryTorsoSeat::mat_6'], maxDistMm: 25, label: 'rotating upper back pad' },
            { body: 'knee.L', targetParts: ['CS_RotaryTorsoFrame::mat_12'], maxDistMm: 25, label: 'left knee on center pommel' },
            { body: 'knee.R', targetParts: ['CS_RotaryTorsoFrame::mat_12'], maxDistMm: 25, label: 'right knee on center pommel' },
            { body: 'pelvis', targetParts: ['CS_RotaryTorsoFrame::mat_6'], maxDistMm: 25, label: 'rotary seat cushion' },
            { body: 'foot.L', targetParts: ['CS_RotaryTorsoFrame::mat_13'], maxDistMm: 24, label: 'left footrest' },
            { body: 'foot.R', targetParts: ['CS_RotaryTorsoFrame::mat_13'], maxDistMm: 24, label: 'right footrest' },
          ],
          movingParts: [{ name: 'CS_RotaryTorsoSeat', ref: rotarySeat, expectedAxis: 'rot', minDelta: 0.10 }],
        };
      case 'lowerBackMachine':
        return {
          groundedParts: ['CS_LowerBackFrame'],
          cushionMeshes: ['CS_LowerBackFrame::mat_0', 'CS_LowerBackArm::mat_0'],
          footplateParts: ['CS_LowerBackFrame::mat_12'],
          contactTargets: [
            { body: 'spine_03', targetParts: ['CS_LowerBackArm::mat_0'], maxDistMm: 24, label: 'upper back resistance roller' },
            { body: 'pelvis', targetParts: ['CS_LowerBackFrame::mat_0'], maxDistMm: 25, label: 'lower back seat cushion' },
            { body: 'foot.L', targetParts: ['CS_LowerBackFrame::mat_12'], maxDistMm: 24, label: 'left angled footplate' },
            { body: 'foot.R', targetParts: ['CS_LowerBackFrame::mat_12'], maxDistMm: 24, label: 'right angled footplate' },
          ],
          movingParts: [{ name: 'CS_LowerBackArm', ref: lowerBackArm, expectedAxis: 'rot', minDelta: 0.06 }],
        };
      case 'utilityBenchDumbbells':
        return {
          groundedParts: ['CS_UtilityBenchFrame'],
          cushionMeshes: ['CS_UtilityBenchFrame::mat_6'],
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_UtilityBenchFrame::mat_6'], maxDistMm: 24, label: 'utility bench seat' },
            { body: 'hand.L', targetParts: ['Dumbbell.L::mat_7'], maxDistMm: 20, label: 'left hand on dumbbell' },
            ...(hasRightDB
              ? [{ body: 'hand.R', targetParts: ['Dumbbell.R::mat_7'], maxDistMm: 20, label: 'right hand on dumbbell' }]
              : []),
          ],
          movingParts: [],
        };
      case 'utilityBenchBarbell':
        return {
          groundedParts: ['CS_UtilityBenchFrame'],
          cushionMeshes: ['CS_UtilityBenchFrame::mat_6'],
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_UtilityBenchFrame::mat_6'], maxDistMm: 24, label: 'utility bench seat' },
            { body: 'hand.L', targetParts: ['TechnogymOlympicBarbellShaft'], maxDistMm: 20, label: 'left hand on barbell' },
            { body: 'hand.R', targetParts: ['TechnogymOlympicBarbellShaft'], maxDistMm: 20, label: 'right hand on barbell' },
          ],
          movingParts: [],
        };
      case 'utilityBenchOnly':
        return {
          groundedParts: ['CS_UtilityBenchFrame'],
          cushionMeshes: ['CS_UtilityBenchFrame::mat_6'],
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_UtilityBenchFrame::mat_6'], maxDistMm: 24, label: 'utility bench seat' },
          ],
          movingParts: [],
        };
      case 'utilityBenchEzBar':
        return {
          groundedParts: ['CS_UtilityBenchFrame'],
          cushionMeshes: ['CS_UtilityBenchFrame::mat_6'],
          gripParts: ['CS_EzBar'],
          nonBlockingParts: ['CS_EzBar'],
          contactTargets: [
            { body: 'pelvis', targetParts: ['CS_UtilityBenchFrame::mat_6'], maxDistMm: 24, label: 'utility bench seat' },
            { body: 'hand.L', targetParts: ['CS_EzBar'], maxDistMm: 20, label: 'left hand on EZ bar' },
            { body: 'hand.R', targetParts: ['CS_EzBar'], maxDistMm: 20, label: 'right hand on EZ bar' },
          ],
          movingParts: [{ name: 'CS_EzBar', ref: ezBarGroup, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'benchDip':
        return {
          groundedParts: ['CS_BenchDipFlat'],
          cushionMeshes: ['CS_BenchDipFlat::node_5'],
          gripZones: [
            {
              part: 'CS_BenchDipFlat',
              min: [-0.56, 0.39, -0.34],
              max: [0.56, 0.48, -0.19],
            },
          ],
          contactTargets: [
            { body: 'hand.L', targetParts: ['CS_BenchDipFlat::node_5'], maxDistMm: 22, label: 'left palm on bench edge' },
            { body: 'hand.R', targetParts: ['CS_BenchDipFlat::node_5'], maxDistMm: 22, label: 'right palm on bench edge' },
          ],
          movingParts: [],
        };
      default:
        return null;
    }
  }

  return {
    id: 'coreAndBenchStations',
    group: root,
    kinds: CORE_STATION_KINDS,
    handles: {
      coreStationSpecs: CORE_STATION_SPECS,
      preacherBench: {
        group: preacherGroup,
        frameGroup: preacherFrame,
        cableGroup: preacherCableGroup,
        cableTowerGroup,
        cableBarGroup,
        liveCable,
        pulleyExitWorld,
        specs: CORE_STATION_SPECS.preacherBench,
      },
      csEzBar: ezBarGroup,
      romanChair: {
        group: romanChairGroup,
        frameGroup: romanChairFrame,
        specs: CORE_STATION_SPECS.romanChair,
      },
      ghdBench: {
        group: ghdGroup,
        frameGroup: ghdFrame,
        specs: CORE_STATION_SPECS.ghdBench,
      },
      abCrunch: {
        group: abCrunchGroup,
        frameGroup: abCrunchFrame,
        armGroup: abCrunchArm,
        pivotPos: abPivot,
        specs: CORE_STATION_SPECS.abCrunch,
        getHandleWorld: getAbCrunchHandleWorld,
        setArmAngle: setAbCrunchArmAngle,
        sync: syncAbCrunch,
      },
      rotaryTorso: {
        group: rotaryTorsoGroup,
        frameGroup: rotaryFrame,
        seatGroup: rotarySeat,
        pivotPos: rotaryPivot,
        specs: CORE_STATION_SPECS.rotaryTorso,
        setCarriageYaw: setRotaryCarriageYaw,
        sync: syncRotaryTorso,
      },
      lowerBack: {
        group: lowerBackGroup,
        frameGroup: lowerBackFrame,
        armGroup: lowerBackArm,
        pivotPos: lbPivot,
        specs: CORE_STATION_SPECS.lowerBack,
        getRollerWorld: getLowerBackRollerWorld,
        sync: syncLowerBack,
      },
      utilityBench: {
        group: utilityBenchGroup,
        frameGroup: utilityBenchFrame,
        specs: CORE_STATION_SPECS.utilityBench,
      },
      benchDip: {
        group: benchDipGroup,
        benchGroup: benchDipFlat,
        specs: CORE_STATION_SPECS.benchDip,
      },
    },
    setActive,
    sync,
    getColliders,
    getPhysicsProfile,
    getAuditMeta,
  };
}
