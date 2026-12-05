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
    seatTopY: 0.5024,
    seatFrontLipY: 0.4784,
    seatZRange: [-0.2921, 0.0046],
    seatCenterZ: -0.1437,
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
      xMin: -0.1919,
      xMax: 0.1919,
      yMin: 0.5385,
      yMax: 0.7433,
      zMin: 0.1665,
      zMax: 0.4326,
    },
    hipPadCrest: [0, 0.7433, 0.3876],
    hipPadSurfaceNormal: [0, 0.7431, -0.6691],
    ankleRollerCenter: [0, 0.3789, -0.2773],
    ankleRollerRadius: 0.0637,
    footplateCenter: [0, 0.1765, -0.36],
    benchAngleDeg: 45.0,
  },
  ghdBench: {
    bolsterCenter: [0, 0.9923, 0.2027],
    bolsterTopY: 1.1183,
    bolsterRadius: 0.126,
    bolsterHalfWidth: 0.3027,
    kneePadTopY: 0.9169,
    kneePadZRange: [-0.1047, 0.0696],
    ankleClampCenter: [0, 0.9994, -0.2979],
    ankleLowerRollerY: 0.8883,
    ankleUpperRollerY: 1.0936,
    footplateFrontZ: -0.4528,
  },
  abCrunch: {
    pivotPos: [0, 0.8068, -0.1308],
    seatTopY: 0.7001,
    seatCenterZ: -0.002,
    lumbarPadCenter: [0, 0.7654, -0.2577],
    shinRollerCenter: [0, 0.3248, 0.2566],
    shinRollerRadius: 0.0791,
    handleRestWorldL: [0.1849, 1.2912, -0.2244],
    handleRestWorldR: [-0.1849, 1.2912, -0.2244],
    handleRestLocalL: [0.1849, 0.4843, -0.0937],
    handleRestLocalR: [-0.1849, 0.4843, -0.0937],
    upperPadRestLocal: [0, 0.3264, -0.0634],
    crunchRotRangeDeg: [0, 38],
  },
  rotaryTorso: {
    pivotPos: [0, 0, 0],
    seatTopY: 0.4807,
    seatCenterZ: 0.1083,
    kneePadCenter: [0, 0.5092, 0.4322],
    kneePadHalfWidth: 0.0845,
    backPadFront: [0, 0.6232, -0.094],
    armPadCenterL: [0.2612, 0.8142, 0.0142],
    handleWorldL: [0.2907, 0.8427, 0.1245],
    handleWorldR: [-0.2907, 0.8427, 0.1245],
    footrestCenter: [0, 0.1188, 0.5538],
    twistRotYRangeDeg: [-42, 42],
  },
  lowerBack: {
    pivotPos: [0, 0.6759, -0.1357],
    rollerRestWorld: [0, 1.0089, 0.056],
    rollerRestLocal: [0, 0.333, 0.1917],
    rollerRadius: 0.0576,
    armLen: 0.3842,
    seatTopY: 0.4905,
    seatCenterZ: 0.0002,
    pelvicPadFront: [0, 0.6273, -0.196],
    footrestCenter: [0, 0.2799, 0.5492],
    extensionRotXRangeDeg: [-42, 4],
  },
  utilityBench: {
    seatTopY: 0.4732,
    seatZRange: [-0.023, 0.2246],
    seatCenterZ: 0.1008,
    seatHalfWidth: 0.1823,
    backrestTopY: 1.0205,
    backrestBotY: 0.5354,
    backrestFrontBotZ: -0.0431,
    backrestFrontTopZ: -0.1289,
    backrestAngleDeg: 80.0,
    backrestHalfWidth: 0.1335,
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
  cableCarriage.position.set(0, 0.24, 0.2147);
  mountGlbLazy(cableCarriage, 'cable_carriage.glb');
  cableTowerGroup.add(cableCarriage);

  const feedCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);
  feedCable.name = 'CS_PreacherFeedCable';
  orientSegmentMesh(feedCable, new THREE.Vector3(0, 0.295, 0.13), new THREE.Vector3(0, 2.216, 0.047));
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

  function syncAbCrunch(rig) {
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

    // Keep upper crunch pad (`r = 0.064 m`) cleanly tangent behind chest (`r = 0.118 m`) + 45 mm pad-clearance margin
    const backOffset = 0.228;
    const ty = sp3.y + ny * backOffset;
    const tz = sp3.z + nz * backOffset;
    const targetAngle = Math.atan2(tz - abPivot.z, Math.max(0.08, ty - abPivot.y));
    let rotX = targetAngle - abUpperPadRestAngle;
    while (rotX > Math.PI) rotX -= Math.PI * 2;
    while (rotX < -Math.PI) rotX += Math.PI * 2;
    // Clamp so pad never sweeps forward into torso or backward into stack shroud
    abCrunchArm.rotation.x = THREE.MathUtils.clamp(rotX, -12 * DEG, 34 * DEG);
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

  function syncRotaryTorso(rig) {
    if (!rig) return;
    const knL = rig.getBoneWorldPosition('shin.L', _vA);
    const knR = rig.getBoneWorldPosition('shin.R', _vB);
    const knMid = _vC.addVectors(knL, knR).multiplyScalar(0.5);
    const dx = knMid.x - rotaryPivot.x;
    const dz = knMid.z - rotaryPivot.z;
    let yaw = 0;
    if (Math.hypot(dx, dz) > 0.08) {
      yaw = Math.atan2(dx, dz);
    } else {
      const pelvBone = rig.bones?.get('pelvis');
      if (pelvBone) {
        pelvBone.getWorldQuaternion(_quat);
        _vD.set(0, 0, 1).applyQuaternion(_quat);
        yaw = Math.atan2(_vD.x, _vD.z);
      }
    }
    rotarySeat.rotation.y = THREE.MathUtils.clamp(yaw, -45 * DEG, 45 * DEG);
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

    // Exact tangent contact offset from upper thoracic center (`spine_03`) so roller sits cleanly behind chest/scapulae
    const contactOffset = 0.232;
    const ty = sp3.y + ny * contactOffset;
    const tz = sp3.z + nz * contactOffset;
    const targetAngle = Math.atan2(tz - lbPivot.z, Math.max(0.05, ty - lbPivot.y));
    let rotX = targetAngle - lbRestAngle;
    while (rotX > Math.PI) rotX -= Math.PI * 2;
    while (rotX < -Math.PI) rotX += Math.PI * 2;
    lowerBackArm.rotation.x = THREE.MathUtils.clamp(rotX, -52 * DEG, 12 * DEG);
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
      if (!sock || !db) continue;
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
      // Seat cushion box
      boxes.push({
        name: 'preacherSeat',
        min: new THREE.Vector3(-0.19, 0.40, sp.seatZRange[0]),
        max: new THREE.Vector3(0.19, sp.seatTopY, sp.seatZRange[1]),
        checkKeys: ['pelvis'],
        margin: 0.016,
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
      const sp = CORE_STATION_SPECS.abCrunch;
      boxes.push({
        name: 'abCrunchSeat',
        min: new THREE.Vector3(-0.20, sp.seatTopY - 0.10, -0.19),
        max: new THREE.Vector3(0.20, sp.seatTopY, 0.18),
        checkKeys: ['pelvis'],
        margin: 0.016,
      });
      return { boxes, capsules };
    }

    if (kind === 'rotaryTorsoMachine') {
      const sp = CORE_STATION_SPECS.rotaryTorso;
      boxes.push({
        name: 'rotaryTorsoSeat',
        min: new THREE.Vector3(-0.21, sp.seatTopY - 0.08, -0.08),
        max: new THREE.Vector3(0.21, sp.seatTopY, 0.29),
        checkKeys: ['pelvis'],
        margin: 0.016,
      });
      return { boxes, capsules };
    }

    if (kind === 'lowerBackMachine') {
      const sp = CORE_STATION_SPECS.lowerBack;
      boxes.push({
        name: 'lowerBackSeat',
        min: new THREE.Vector3(-0.20, sp.seatTopY - 0.10, -0.17),
        max: new THREE.Vector3(0.20, sp.seatTopY, 0.17),
        checkKeys: ['pelvis'],
        margin: 0.016,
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
        margin: 0.016,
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
          margin: 0.016,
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
      const sp = CORE_STATION_SPECS.abCrunch;
      return {
        supportPlane: {
          type: 'flat',
          topY: sp.seatTopY,
          zRange: [-0.24, 0.22],
          bodyKeys: ['pelvis'],
          margin: 0.018,
        },
      };
    }

    if (kind === 'rotaryTorsoMachine') {
      const sp = CORE_STATION_SPECS.rotaryTorso;
      return {
        supportPlane: {
          type: 'flat',
          topY: sp.seatTopY,
          zRange: [-0.14, 0.34],
          bodyKeys: ['pelvis'],
          margin: 0.018,
        },
      };
    }

    if (kind === 'lowerBackMachine') {
      const sp = CORE_STATION_SPECS.lowerBack;
      return {
        supportPlane: {
          type: 'flat',
          topY: sp.seatTopY,
          zRange: [-0.22, 0.22],
          bodyKeys: ['pelvis'],
          margin: 0.018,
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
      const backAngle = sp.backrestAngleDeg * DEG;
      const profile = {
        supportPlane: [
          {
            type: 'flat',
            topY: sp.seatTopY,
            zRange: [sp.seatZRange[0] - 0.06, sp.seatZRange[1] + 0.06],
            bodyKeys: ['pelvis'],
            margin: 0.016,
          },
          {
            type: 'inclined',
            origin: [0, sp.backrestBotY, sp.backrestFrontBotZ],
            normal: [0, Math.cos(backAngle), Math.sin(backAngle)],
            yRange: [sp.backrestBotY, sp.backrestTopY + 0.02],
            bodyKeys: ['midTorso', 'chest'],
            margin: 0.018,
          },
        ],
      };
      return profile;
    }

    return null;
  }

  function getAuditMeta(kind) {
    switch (kind) {
      case 'preacherBenchBarbell':
      case 'preacherBenchDumbbells':
        return {
          groundedParts: ['CS_PreacherBenchFrame'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          movingParts: [],
        };
      case 'preacherBenchEzBar':
        return {
          groundedParts: ['CS_PreacherBenchFrame'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          gripParts: ['CS_EzBar'],
          nonBlockingParts: ['CS_EzBar'],
          movingParts: [{ name: 'CS_EzBar', ref: ezBarGroup, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'preacherBenchCable':
        return {
          groundedParts: ['CS_PreacherBenchFrame', 'CS_PreacherCableTower'],
          cushionMeshes: ['CS_PreacherBenchFrame::mat_2'],
          gripParts: ['CS_PreacherCableBar'],
          nonBlockingParts: ['CS_PreacherLiveCable', 'CS_PreacherFeedCable', 'CS_PreacherCableBar'],
          movingParts: [{ name: 'CS_PreacherCableBar', ref: cableBarGroup, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'romanChair':
        return {
          groundedParts: ['CS_RomanChairFrame'],
          cushionMeshes: ['CS_RomanChairFrame::mat_1'],
          rollerParts: ['CS_RomanChairFrame::mat_1'],
          footplateParts: ['CS_RomanChairFrame::mat_3'],
          gripParts: ['CS_RomanChairFrame::mat_3'],
          movingParts: [],
        };
      case 'ghdBench':
        return {
          groundedParts: ['CS_GhdBenchFrame'],
          cushionMeshes: ['CS_GhdBenchFrame::mat_10'],
          rollerParts: ['CS_GhdBenchFrame::mat_10', 'CS_GhdBenchFrame::mat_8'],
          footplateParts: ['CS_GhdBenchFrame::mat_0'],
          gripParts: ['CS_GhdBenchFrame::mat_3'],
          movingParts: [],
        };
      case 'abCrunchMachine':
        return {
          groundedParts: ['CS_AbCrunchFrame'],
          cushionMeshes: ['CS_AbCrunchFrame::mat_4', 'CS_AbCrunchArm::mat_4'],
          rollerParts: ['CS_AbCrunchFrame::mat_4'],
          gripParts: [
            'CS_AbCrunchArm::mat_4',
            'CS_AbCrunchArm::mat_9',
            'CS_AbCrunchArm::mat_0',
            'CS_AbCrunchArm::mat_18',
          ],
          movingParts: [{ name: 'CS_AbCrunchArm', ref: abCrunchArm, expectedAxis: 'rot', minDelta: 0.06 }],
        };
      case 'rotaryTorsoMachine':
        return {
          groundedParts: ['CS_RotaryTorsoFrame'],
          cushionMeshes: ['CS_RotaryTorsoFrame::mat_1', 'CS_RotaryTorsoSeat::mat_1'],
          rollerParts: ['CS_RotaryTorsoSeat::mat_1'],
          footplateParts: ['CS_RotaryTorsoFrame::mat_11'],
          gripParts: [
            'CS_RotaryTorsoFrame::mat_9',
            'CS_RotaryTorsoFrame::mat_2',
            'CS_RotaryTorsoFrame::mat_1',
          ],
          movingParts: [{ name: 'CS_RotaryTorsoSeat', ref: rotarySeat, expectedAxis: 'rot', minDelta: 0.10 }],
        };
      case 'lowerBackMachine':
        return {
          groundedParts: ['CS_LowerBackFrame'],
          cushionMeshes: ['CS_LowerBackFrame::mat_6', 'CS_LowerBackArm::mat_6'],
          footplateParts: ['CS_LowerBackFrame::mat_3'],
          movingParts: [{ name: 'CS_LowerBackArm', ref: lowerBackArm, expectedAxis: 'rot', minDelta: 0.06 }],
        };
      case 'utilityBenchDumbbells':
      case 'utilityBenchBarbell':
      case 'utilityBenchOnly':
        return {
          groundedParts: ['CS_UtilityBenchFrame'],
          cushionMeshes: ['CS_UtilityBenchFrame::mat_6'],
          movingParts: [],
        };
      case 'utilityBenchEzBar':
        return {
          groundedParts: ['CS_UtilityBenchFrame'],
          cushionMeshes: ['CS_UtilityBenchFrame::mat_6'],
          gripParts: ['CS_EzBar'],
          nonBlockingParts: ['CS_EzBar'],
          movingParts: [{ name: 'CS_EzBar', ref: ezBarGroup, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'benchDip':
        return {
          groundedParts: ['CS_BenchDipFlat'],
          cushionMeshes: ['CS_BenchDipFlat::mat_5'],
          gripZones: [
            {
              part: 'CS_BenchDipFlat',
              min: [-0.56, 0.39, -0.34],
              max: [0.56, 0.48, -0.19],
            },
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
        sync: syncAbCrunch,
      },
      rotaryTorso: {
        group: rotaryTorsoGroup,
        frameGroup: rotaryFrame,
        seatGroup: rotarySeat,
        pivotPos: rotaryPivot,
        specs: CORE_STATION_SPECS.rotaryTorso,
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
