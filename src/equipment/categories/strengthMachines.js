import * as THREE from 'three';
import { mountGlbLazy } from '../equipmentLoader.js';

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _rPerp = new THREE.Vector3();
const _tPerp = new THREE.Vector3();
const _cross = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _localT = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();

/**
 * Calibrated World-Space Geometry Constants for all 13 Articulated Technogym Upper-Body
 * Strength Machines (15 equipment kinds).
 *
 * All values are derived directly from `scripts/build_eq_strength_machines.mjs` output:
 *   - Floor grounded strictly at Y = 0.000 m
 *   - Athlete centerline at X = 0.000 m, facing +Z
 *   - `arm_l` is ALWAYS athlete Left (+X); `arm_r` is ALWAYS athlete Right (-X)
 *   - Single-sided weight stacks sit on far -X for an unobstructed (+X, +Y, +Z) hero camera
 *   - Every moving arm/pad GLB has its local origin (0,0,0) baked strictly at its pivot / slide anchor
 */
export const STRENGTH_MACHINE_SPECS = {
  chestPressMachine: {
    machineKey: 'chestPress',
    frameGlb: 'sm_chest_press_frame.glb',
    armLGlb: 'sm_chest_press_arm_l.glb',
    armRGlb: 'sm_chest_press_arm_r.glb',
    seatTopY: 0.415,
    seatBucketY: 0.392,
    seatCenterZ: 0.09,
    backrestFrontZ: -0.23,
    backrestLowerZ: -0.14,
    pivotL: [0.5869, 1.6813, 0.0614],
    pivotR: [-0.5869, 1.6813, 0.0614],
    axisL: [0.9211, 0, 0.3893],
    axisR: [0.9211, 0, -0.3893],
    handleRestLocalL: [-0.241, -0.761, -0.020],
    handleRestLocalR: [0.241, -0.761, -0.020],
    // Inner close-grip point along the same horizontal grip bar mat_1_c0
    handleInnerLocalL: [-0.295, -0.761, -0.042],
    handleInnerLocalR: [0.295, -0.761, -0.042],
    angleRangeL: [-0.72, 0.06],
    angleRangeR: [-0.72, 0.06],
    defaultRestAngle: 0,
  },
  inclineChestPressMachine: {
    machineKey: 'inclineChestPress',
    frameGlb: 'sm_incline_chest_frame.glb',
    armLGlb: 'sm_incline_chest_arm_l.glb',
    armRGlb: 'sm_incline_chest_arm_r.glb',
    seatTopY: 0.415,
    seatBucketY: 0.390,
    seatCenterZ: 0.066,
    backrestFrontZ: -0.285,
    backrestLowerZ: -0.17,
    pivotL: [0.5288, 1.6371, -0.5309],
    pivotR: [-0.5288, 1.6371, -0.5309],
    axisL: [0.9551, 0.1739, 0.24],
    axisR: [0.9551, -0.1739, -0.24],
    handleRestLocalL: [-0.198, -0.763, 0.551],
    handleRestLocalR: [0.198, -0.763, 0.551],
    angleRangeL: [-0.72, 0.06],
    angleRangeR: [-0.72, 0.06],
    defaultRestAngle: 0,
  },
  shoulderPressMachine: {
    machineKey: 'shoulderPress',
    frameGlb: 'sm_shoulder_press_frame.glb',
    armLGlb: 'sm_shoulder_press_arm_l.glb',
    armRGlb: 'sm_shoulder_press_arm_r.glb',
    seatTopY: 0.415,
    seatBucketY: 0.388,
    seatCenterZ: 0.055,
    backrestFrontZ: -0.205,
    backrestLowerZ: -0.155,
    pivotL: [0.2841, 1.39, -0.9316],
    pivotR: [-0.2841, 1.39, -0.9316],
    axisL: [0.985, 0.1724, -0.0012],
    axisR: [0.985, -0.1724, 0.0012],
    handleRestLocalL: [0.034, -0.294, 0.994],
    handleRestLocalR: [-0.034, -0.294, 0.994],
    angleRangeL: [-0.72, 0.08],
    angleRangeR: [-0.72, 0.08],
    defaultRestAngle: 0,
  },
  pecFlyMachine: {
    machineKey: 'pecFly',
    frameGlb: 'sm_pec_fly_frame.glb',
    armLGlb: 'sm_pec_fly_arm_l.glb',
    armRGlb: 'sm_pec_fly_arm_r.glb',
    seatTopY: 0.415,
    seatBucketY: 0.382,
    seatCenterZ: 0.076,
    backrestFrontZ: -0.215,
    backrestLowerZ: -0.126,
    groupRotY: 0,
    groupPosZ: 0,
    // Strict 1:1 uniform CAD scale = 1.0 (centered on vertical rubber grip mat_9_c7!)
    pivotL: [0.17, 1.88, -0.124],
    pivotR: [-0.17, 1.88, -0.124],
    axisL: [0, 1, 0],
    axisR: [0, 1, 0],
    handleRestLocalL: [0.614, -1.012, 0.033],
    handleRestLocalR: [-0.614, -1.012, 0.033],
    angleRangeL: [-1.68, 0.22],
    angleRangeR: [-0.22, 1.68],
    defaultRestAngle: 0,
  },
  reverseFlyMachine: {
    machineKey: 'pecFly',
    frameGlb: 'sm_pec_fly_frame.glb',
    armLGlb: 'sm_pec_fly_arm_l.glb',
    armRGlb: 'sm_pec_fly_arm_r.glb',
    seatTopY: 0.415,
    seatBucketY: 0.365,
    seatCenterZ: -0.056,
    // Upper pad front-to-athlete face at Y=0.96 sits at Z=+0.207 (lower pad at Y=0.72 sits at +0.146)
    chestPadRearZ: 0.207,
    chestPadLowerZ: 0.146,
    chestPadYRange: [0.88, 1.10],
    groupRotY: Math.PI,
    groupPosZ: 0.02,
    // Strict 1:1 uniform CAD scale = 1.0!
    // Horizontal pronated grip mat_9_c4 (Z_local=-0.105) AND vertical parallel grip mat_9_c7 (Y_local=-1.012, Z_local=+0.033)!
    pivotL: [0.17, 1.88, -0.124],
    pivotR: [-0.17, 1.88, -0.124],
    axisL: [0, 1, 0],
    axisR: [0, 1, 0],
    handleRestLocalL: [0.608, -0.861, -0.048],
    handleRestLocalR: [-0.608, -0.861, -0.048],
    handleNeutralRestLocalL: [0.614, -0.960, 0.033],
    handleNeutralRestLocalR: [-0.614, -0.960, 0.033],
    angleRangeL: [-0.45, 1.45],
    angleRangeR: [-1.45, 0.45],
    defaultRestAngle: 0,
  },
  lateralRaiseMachine: {
    machineKey: 'lateralRaise',
    frameGlb: 'sm_lateral_raise_frame.glb',
    armLGlb: 'sm_lateral_raise_arm_l.glb',
    armRGlb: 'sm_lateral_raise_arm_r.glb',
    seatTopY: 0.402,
    seatBucketY: 0.388,
    seatCenterZ: 0.054,
    backrestFrontZ: -0.202,
    backrestLowerZ: -0.13,
    pivotL: [0.151, 1.037, -0.485],
    pivotR: [-0.151, 1.037, -0.485],
    axisL: [0, 0, 1],
    axisR: [0, 0, 1],
    // Exact center of black rubber inward grip pegs mat_6_c0!
    handleRestLocalL: [0.189, -0.119, 0.796],
    handleRestLocalR: [-0.195, -0.119, 0.796],
    // Underside of padded elbow cushion mat_0_c0
    elbowPadLocalL: [0.295, -0.009, 0.471],
    elbowPadLocalR: [-0.301, -0.009, 0.471],
    angleRangeL: [-0.18, 1.15],
    angleRangeR: [-1.15, 0.18],
    defaultRestAngle: 0,
  },
  isoRowMachine: {
    machineKey: 'isoRow',
    frameGlb: 'sm_row_frame.glb',
    armLGlb: 'sm_row_arm_l.glb',
    armRGlb: 'sm_row_arm_r.glb',
    seatTopY: 0.417,
    seatBucketY: 0.394,
    seatCenterZ: -0.037,
    chestPadRearZ: 0.09,
    chestPadYRange: [0.829, 1.144],
    pivotL: [0.1703, 1.6004, 0.7045],
    pivotR: [-0.1703, 1.6004, 0.7045],
    axisL: [0.9665, 0, 0.2567],
    axisR: [0.9665, 0, -0.2567],
    // Upper horizontal wide handle (mat_1_c2) for pronated/high-row/reverse-grip variants
    handleRestLocalL: [0.036, -0.844, -0.009],
    handleRestLocalR: [-0.036, -0.844, -0.009],
    // REAL vertical neutral handle (mat_1_c3 = node_1_c20/c21) for neutral narrow-grip iso-row!
    handleNeutralRestLocalL: [-0.100, -0.929, -0.081],
    handleNeutralRestLocalR: [0.100, -0.929, -0.081],
    angleRangeL: [-0.05, 0.92],
    angleRangeR: [-0.05, 0.92],
    defaultRestAngle: 0.12,
  },
  tbarRowMachine: {
    machineKey: 'tbarRow',
    frameGlb: 'sm_tbar_row_frame.glb',
    armGlb: 'sm_tbar_row_arm.glb',
    chestPadRearZ: 0.24,
    chestPadTopY: 1.14,
    footplateTopY: 0.19,
    footplateZ: -0.478,
    pivot: [0, 0.244, -0.289],
    axis: [1, 0, 0],
    handleRestLocal: [0, 0.617, 0.954],
    handleNarrowRestLocal: [0, 0.552, 0.874],
    handleWideLocalL: [0.305, 0.616, 0.954],
    handleWideLocalR: [-0.305, 0.619, 0.955],
    handleNarrowLocalL: [0.268, 0.551, 0.874],
    handleNarrowLocalR: [-0.269, 0.554, 0.874],
    angleRange: [-0.45, 0.14],
    defaultRestAngle: 0,
  },
  leveragePulldownMachine: {
    machineKey: 'leveragePulldown',
    frameGlb: 'sm_pulldown_frame.glb',
    armLGlb: 'sm_pulldown_arm_l.glb',
    armRGlb: 'sm_pulldown_arm_r.glb',
    seatTopY: 0.409,
    seatBucketY: 0.384,
    seatCenterZ: -0.03,
    thighRollerBottomY: 0.549,
    thighRollerZ: 0.244,
    pivotL: [0.19, 1.2154, 0.9701],
    pivotR: [-0.19, 1.2154, 0.9701],
    axisL: [0.9953, 0.0973, -0.0011],
    axisR: [0.9953, -0.0973, 0.0011],
    handleRestLocalL: [0.094, 0.732, -0.648],
    handleRestLocalR: [-0.094, 0.732, -0.648],
    angleRangeL: [-1.18, 0.05],
    angleRangeR: [-1.18, 0.05],
    defaultRestAngle: -0.22,
  },
  pulloverMachine: {
    machineKey: 'pullover',
    frameGlb: 'sm_pullover_frame.glb',
    armGlb: 'sm_pullover_arm.glb',
    seatTopY: 0.413,
    seatBucketY: 0.376,
    seatCenterZ: 0.04,
    backrestFrontZ: -0.242,
    backrestLowerZ: -0.14,
    pivot: [0, 1.055, -0.164],
    axis: [1, 0, 0],
    // Real horizontal steel grip crossbar (mat_5_c24) uniting left/right pullover lever arms!
    // Hands at ±0.170 & elbows at ±0.215 keep entire upperArm/forearm strictly inside x<0.244 (0 mat_8 clip)
    // while outer elbow skin (0.215+0.038=0.253) rests flush against mat_8_c2 inner cushion wall (x=0.244)!
    handleRestLocal: [0, 0.510, -0.001],
    elbowPadContactLocalL: [0.265, 0.255, 0.128],
    elbowPadContactLocalR: [-0.265, 0.255, 0.128],
    handPadContactLocalL: [0.125, 0.510, -0.001],
    handPadContactLocalR: [-0.125, 0.510, -0.001],
    angleRange: [-0.45, 1.85],
    defaultRestAngle: 0,
  },
  armCurlMachine: {
    machineKey: 'armCurl',
    frameGlb: 'sm_arm_curl_frame.glb',
    armGlb: 'sm_arm_curl_arm.glb',
    seatTopY: 0.556,
    seatBucketY: 0.515,
    seatCenterZ: -0.073,
    pivot: [0, 0.85, 0.351],
    axis: [1, 0, 0],
    // Exact Biceps Pure silver EZ-curl handles (mat_2_c2/c3) at strict 1:1 uniform scale = 1.0!
    handleRestLocal: [0, -0.180, 0.267],
    handleLocalL: [0.182, -0.180, 0.267],
    handleLocalR: [-0.181, -0.181, 0.266],
    angleRange: [-2.15, 0.35],
    defaultRestAngle: -0.2,
  },
  armExtensionMachine: {
    machineKey: 'armExtension',
    frameGlb: 'sm_arm_ext_frame.glb',
    armGlb: 'sm_arm_ext_arm.glb',
    seatTopY: 0.417,
    seatBucketY: 0.378,
    seatCenterZ: 0.04,
    backrestFrontZ: -0.31,
    backrestLowerZ: -0.16,
    pivot: [0, 0.785, -0.185],
    axis: [1, 0, 0],
    // Exact Selection 900 black rubber tricep extension grips (mat_0_c0/c1) at strict 1:1 uniform scale = 1.0!
    handleRestLocal: [0, 0.397, 0.019],
    handleLocalL: [0.257, 0.397, 0.019],
    handleLocalR: [-0.259, 0.396, 0.018],
    angleRange: [-0.25, 2.05],
    defaultRestAngle: 0.94,
  },
  seatedDipMachine: {
    machineKey: 'seatedDip',
    frameGlb: 'sm_seated_dip_frame.glb',
    armLGlb: 'sm_seated_dip_arm_l.glb',
    armRGlb: 'sm_seated_dip_arm_r.glb',
    seatTopY: 0.409,
    seatBucketY: 0.384,
    seatCenterZ: 0,
    thighRollerBottomY: 0.552,
    thighRollerZ: 0.276,
    pivotL: [0.3412, 0.86, 0.8158],
    pivotR: [-0.3412, 0.86, 0.8158],
    axisL: [1, 0, 0],
    axisR: [1, 0, 0],
    // Centerline of silver rubber dip handle mat_0_c1 (clear of rear black U-frame mat_1_c0!)
    handleRestLocalL: [-0.045, 0.028, -0.790],
    handleRestLocalR: [0.045, 0.028, -0.790],
    angleRangeL: [-0.56, 0.12],
    angleRangeR: [-0.56, 0.12],
    defaultRestAngle: 0,
  },
  assistedPullupMachine: {
    machineKey: 'assistedDipChin',
    frameGlb: 'sm_assisted_dip_frame.glb',
    padGlb: 'sm_assisted_dip_pad.glb',
    padRestWorld: [0, 1.269, 0],
    slideRangeY: [0.24, 1.55],
    dipHandleL: [0.286, 1.3, 0.055],
    dipHandleR: [-0.286, 1.3, 0.055],
    dipHandleWideL: [0.35, 1.3, 0.25],
    dipHandleWideR: [-0.35, 1.3, 0.25],
    // Wide pull-up bar (X=±0.42) & rear-mid close parallel bar (X=±0.185, Z=-0.045 — 100% clear of mat_2_c21 upright cap!)
    pullupHandleWideL: [0.42, 2.144, 0.064],
    pullupHandleWideR: [-0.42, 2.144, 0.064],
    pullupHandleCloseL: [0.185, 2.318, -0.045],
    pullupHandleCloseR: [-0.185, 2.318, -0.045],
  },
  assistedDipMachine: {
    machineKey: 'assistedDipChin',
    frameGlb: 'sm_assisted_dip_frame.glb',
    padGlb: 'sm_assisted_dip_pad.glb',
    padRestWorld: [0, 1.269, 0],
    slideRangeY: [0.24, 1.55],
    dipHandleL: [0.286, 1.3, 0.055],
    dipHandleR: [-0.286, 1.3, 0.055],
    dipHandleWideL: [0.35, 1.3, 0.25],
    dipHandleWideR: [-0.35, 1.3, 0.25],
    pullupHandleWideL: [0.42, 2.144, 0.064],
    pullupHandleWideR: [-0.42, 2.144, 0.064],
    pullupHandleCloseL: [0.185, 2.318, -0.045],
    pullupHandleCloseR: [-0.185, 2.318, -0.045],
  },
};

export const STRENGTH_MACHINE_KINDS = Object.keys(STRENGTH_MACHINE_SPECS);

/**
 * Exact closed-form hinge rotation angle around unit `axis` that swings `restLocal`
 * closest to `(targetInParentSpace - pivotInParentSpace)`, clamped to `[minAngle, maxAngle]`.
 */
export function solveHingeAngle(pivot, axisArr, restLocal, targetPos, minAngle, maxAngle) {
  _axis.set(axisArr[0], axisArr[1], axisArr[2]).normalize();
  _vD.set(restLocal[0], restLocal[1], restLocal[2]);
  _vE.set(targetPos.x - pivot[0], targetPos.y - pivot[1], targetPos.z - pivot[2]);

  _rPerp.copy(_vD).addScaledVector(_axis, -_vD.dot(_axis));
  _tPerp.copy(_vE).addScaledVector(_axis, -_vE.dot(_axis));

  if (_rPerp.lengthSq() < 1e-6 || _tPerp.lengthSq() < 1e-6) return 0;

  _cross.crossVectors(_rPerp, _tPerp);
  const sinA = _axis.dot(_cross);
  const cosA = _rPerp.dot(_tPerp);
  const angle = Math.atan2(sinA, cosA);
  if (!Number.isFinite(angle)) return 0;
  return THREE.MathUtils.clamp(angle, minAngle, maxAngle);
}

/**
 * Computes the exact world-space position of an articulated strength machine's handle
 * at hinge angle `angleRad` — ideal for Wave 2 archetypes to lock hand IK with 0.0 mm drift!
 */
export function sampleMachineHandleArc(kind, side, angleRad, out = new THREE.Vector3(), opts = {}) {
  const spec = STRENGTH_MACHINE_SPECS[kind];
  if (!spec) return out.set(0, 1, 0);
  const gripMode = opts?.gripMode || 'default';

  let piv, ax, rest;
  if (spec.pivotL) {
    const isL = side === 'L';
    // On reverseFlyMachine the machine group is rotated 180 deg around Y, so athlete Left (+X)
    // maps to the machine's local R arm (-X_local)!
    const useLocalL = kind === 'reverseFlyMachine' ? !isL : isL;
    piv = useLocalL ? spec.pivotL : spec.pivotR;
    ax = useLocalL ? spec.axisL : spec.axisR;
    if (gripMode === 'neutral' && spec.handleNeutralRestLocalL) {
      rest = useLocalL ? spec.handleNeutralRestLocalL : spec.handleNeutralRestLocalR;
    } else if (gripMode === 'inner' && spec.handleInnerLocalL) {
      rest = useLocalL ? spec.handleInnerLocalL : spec.handleInnerLocalR;
    } else {
      rest = useLocalL ? spec.handleRestLocalL : spec.handleRestLocalR;
    }
  } else {
    piv = spec.pivot;
    ax = spec.axis;
    rest =
      side === 'L' && spec.handleLocalL
        ? spec.handleLocalL
        : side === 'R' && spec.handleLocalR
          ? spec.handleLocalR
          : side === 'L' && spec.handleWideLocalL
            ? spec.handleWideLocalL
            : side === 'R' && spec.handleWideLocalR
              ? spec.handleWideLocalR
              : spec.handleRestLocal;
  }

  _axis.set(ax[0], ax[1], ax[2]).normalize();
  out.set(rest[0], rest[1], rest[2]).applyAxisAngle(_axis, angleRad);
  out.x += piv[0];
  out.y += piv[1];
  out.z += piv[2];

  if (spec.groupRotY) {
    out.applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.groupRotY);
  }
  if (spec.groupPosZ) {
    out.z += spec.groupPosZ;
  }
  return out;
}

function buildDualArmMachine(name, spec) {
  const group = new THREE.Group();
  group.name = name;
  group.visible = false;

  const frameGroup = new THREE.Group();
  frameGroup.name = `${name}_Frame`;
  mountGlbLazy(frameGroup, spec.frameGlb);

  const armLPivot = new THREE.Group();
  armLPivot.name = `${name}_ArmL`;
  armLPivot.position.set(spec.pivotL[0], spec.pivotL[1], spec.pivotL[2]);
  mountGlbLazy(armLPivot, spec.armLGlb);

  const armRPivot = new THREE.Group();
  armRPivot.name = `${name}_ArmR`;
  armRPivot.position.set(spec.pivotR[0], spec.pivotR[1], spec.pivotR[2]);
  mountGlbLazy(armRPivot, spec.armRGlb);

  group.add(frameGroup, armLPivot, armRPivot);

  const setAngles = (angleL, angleR) => {
    _axis.set(spec.axisL[0], spec.axisL[1], spec.axisL[2]).normalize();
    armLPivot.quaternion.setFromAxisAngle(_axis, angleL);
    _axis.set(spec.axisR[0], spec.axisR[1], spec.axisR[2]).normalize();
    armRPivot.quaternion.setFromAxisAngle(_axis, angleR);
  };
  setAngles(spec.defaultRestAngle || 0, spec.defaultRestAngle || 0);

  const machine = {
    group,
    frameGroup,
    armL: armLPivot,
    armR: armRPivot,
    spec,
    gripMode: 'default',
    unilateralSide: null,
    setAngles,
    sync(rig, activeSpec = spec) {
      if (!rig) return;
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);

      // Transform world hand targets into machine group local space (handles 180 deg reverseFly seamlessly!)
      const rotY = activeSpec.groupRotY || 0;
      const posZ = activeSpec.groupPosZ || 0;
      const toLocal = (w, dst) => {
        dst.copy(w);
        dst.z -= posZ;
        if (rotY) {
          _invQuat.setFromAxisAngle(_vC.set(0, 1, 0), -rotY);
          dst.applyQuaternion(_invQuat);
        }
        return dst;
      };

      const mode = machine.gripMode || 'default';
      const restL =
        mode === 'neutral' && activeSpec.handleNeutralRestLocalL
          ? activeSpec.handleNeutralRestLocalL
          : mode === 'inner' && activeSpec.handleInnerLocalL
            ? activeSpec.handleInnerLocalL
            : activeSpec.handleRestLocalL;
      const restR =
        mode === 'neutral' && activeSpec.handleNeutralRestLocalR
          ? activeSpec.handleNeutralRestLocalR
          : mode === 'inner' && activeSpec.handleInnerLocalR
            ? activeSpec.handleInnerLocalR
            : activeSpec.handleRestLocalR;

      const targetForLocalL = rotY ? toLocal(gR, _localT) : toLocal(gL, _localT);
      const angL = solveHingeAngle(
        activeSpec.pivotL,
        activeSpec.axisL,
        restL,
        targetForLocalL,
        activeSpec.angleRangeL[0],
        activeSpec.angleRangeL[1]
      );

      const targetForLocalR = rotY ? toLocal(gL, _localT) : toLocal(gR, _localT);
      const angR = solveHingeAngle(
        activeSpec.pivotR,
        activeSpec.axisR,
        restR,
        targetForLocalR,
        activeSpec.angleRangeR[0],
        activeSpec.angleRangeR[1]
      );

      _axis.set(activeSpec.axisL[0], activeSpec.axisL[1], activeSpec.axisL[2]).normalize();
      armLPivot.quaternion.setFromAxisAngle(_axis, angL);
      _axis.set(activeSpec.axisR[0], activeSpec.axisR[1], activeSpec.axisR[2]).normalize();
      armRPivot.quaternion.setFromAxisAngle(_axis, angR);
    },
  };
  return machine;
}

function buildSingleArmMachine(name, spec, { targetMode = 'hands' } = {}) {
  const group = new THREE.Group();
  group.name = name;
  group.visible = false;

  const frameGroup = new THREE.Group();
  frameGroup.name = `${name}_Frame`;
  mountGlbLazy(frameGroup, spec.frameGlb);

  const armPivot = new THREE.Group();
  armPivot.name = `${name}_Arm`;
  armPivot.position.set(spec.pivot[0], spec.pivot[1], spec.pivot[2]);
  mountGlbLazy(armPivot, spec.armGlb);

  group.add(frameGroup, armPivot);

  const setAngle = (angle) => {
    _axis.set(spec.axis[0], spec.axis[1], spec.axis[2]).normalize();
    armPivot.quaternion.setFromAxisAngle(_axis, angle);
  };
  setAngle(spec.defaultRestAngle || 0);

  return {
    group,
    frameGroup,
    arm: armPivot,
    spec,
    setAngle,
    sync(rig) {
      if (!rig) return;
      let restLocal = spec.handleRestLocal;
      if (targetMode === 'elbows') {
        const eL = rig.getBoneWorldPosition('forearm.L', _vA);
        const eR = rig.getBoneWorldPosition('forearm.R', _vB);
        _vC.addVectors(eL, eR).multiplyScalar(0.5);
      } else {
        const gL = rig.getGripWorldPosition('L', _vA);
        const gR = rig.getGripWorldPosition('R', _vB);
        _vC.addVectors(gL, gR).multiplyScalar(0.5);
        // Auto-select narrow neutral handle radius on T-bar row when gripping inner handles
        if (spec.handleNarrowRestLocal) {
          const distToPivot = Math.hypot(
            _vC.y - spec.pivot[1],
            _vC.z - spec.pivot[2]
          );
          const narrowR = Math.hypot(spec.handleNarrowRestLocal[1], spec.handleNarrowRestLocal[2]);
          const wideR = Math.hypot(spec.handleRestLocal[1], spec.handleRestLocal[2]);
          if (Math.abs(distToPivot - narrowR) < Math.abs(distToPivot - wideR)) {
            restLocal = spec.handleNarrowRestLocal;
          }
        }
      }
      const ang = solveHingeAngle(
        spec.pivot,
        spec.axis,
        restLocal,
        _vC,
        spec.angleRange[0],
        spec.angleRange[1]
      );
      setAngle(ang);
    },
  };
}

function buildAssistedDipChinMachine(spec) {
  const group = new THREE.Group();
  group.name = 'TechnogymAssistedChinDip';
  group.visible = false;

  const frameGroup = new THREE.Group();
  frameGroup.name = 'TechnogymAssistedChinDip_Frame';
  mountGlbLazy(frameGroup, spec.frameGlb);

  const padGroup = new THREE.Group();
  padGroup.name = 'TechnogymAssistedChinDip_Pad';
  padGroup.position.set(spec.padRestWorld[0], 0.92, spec.padRestWorld[2]);
  mountGlbLazy(padGroup, spec.padGlb);

  group.add(frameGroup, padGroup);

  const machine = {
    group,
    frameGroup,
    pad: padGroup,
    spec,
    lastMode: 'kneeling',
    sync(rig) {
      if (!rig) return;
      const shL = rig.getBoneWorldPosition('shin.L', _vA);
      const shR = rig.getBoneWorldPosition('shin.R', _vB);
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);

      const minKneeY = Math.min(shL.y, shR.y);
      const minFootY = Math.min(ftL.y, ftR.y);

      // Exact dead-center flush height: places black leather cushion mat_12 <= 10 mm beneath knees/soles with <= 10 mm pen!
      const isStandingOnPad = minKneeY - minFootY > 0.24;
      machine.lastMode = isStandingOnPad ? 'standing' : 'kneeling';
      const targetPadTopY = isStandingOnPad ? minFootY - 0.064 : minKneeY - 0.030;
      padGroup.position.y = THREE.MathUtils.clamp(
        targetPadTopY,
        spec.slideRangeY[0],
        spec.slideRangeY[1]
      );
    },
  };
  return machine;
}

/**
 * Helper used by `machineUpperPack.js` to tell the active dual-arm strength machine
 * which handle set (`'default' | 'neutral' | 'inner'`) and whether unilateral mode (`'L' | 'R' | null`) is active.
 */
export function setStrengthMachineMode(equip, kind, { gripMode = 'default', unilateralSide = null } = {}) {
  const mod = equip?.modules?.find?.((m) => m.id === 'strengthMachines');
  const spec = STRENGTH_MACHINE_SPECS[kind];
  const machine = mod && spec ? mod.handles?.[spec.machineKey] : null;
  if (!machine) return;
  machine.gripMode = gripMode;
  machine.unilateralSide = unilateralSide;
}

/**
 * Factory for the self-contained Upper-Body Commercial Strength Machines equipment module.
 * Implements the Wave 0 `GymEquipmentManager.registerModule(mod)` plugin contract.
 */
export function createStrengthMachinesModule() {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'StrengthMachinesCategory';

  const machines = {
    chestPress: buildDualArmMachine('TechnogymChestPress', STRENGTH_MACHINE_SPECS.chestPressMachine),
    inclineChestPress: buildDualArmMachine(
      'TechnogymInclineChestPress',
      STRENGTH_MACHINE_SPECS.inclineChestPressMachine
    ),
    shoulderPress: buildDualArmMachine(
      'TechnogymShoulderPress',
      STRENGTH_MACHINE_SPECS.shoulderPressMachine
    ),
    pecFly: buildDualArmMachine('TechnogymPecFly', STRENGTH_MACHINE_SPECS.pecFlyMachine),
    lateralRaise: buildDualArmMachine(
      'TechnogymLateralRaise',
      STRENGTH_MACHINE_SPECS.lateralRaiseMachine
    ),
    isoRow: buildDualArmMachine('TechnogymIsoRow', STRENGTH_MACHINE_SPECS.isoRowMachine),
    tbarRow: buildSingleArmMachine('TechnogymTBarRow', STRENGTH_MACHINE_SPECS.tbarRowMachine),
    leveragePulldown: buildDualArmMachine(
      'TechnogymLeveragePulldown',
      STRENGTH_MACHINE_SPECS.leveragePulldownMachine
    ),
    pullover: buildSingleArmMachine('TechnogymPullover', STRENGTH_MACHINE_SPECS.pulloverMachine, {
      targetMode: 'hands',
    }),
    armCurl: buildSingleArmMachine('TechnogymArmCurl', STRENGTH_MACHINE_SPECS.armCurlMachine),
    armExtension: buildSingleArmMachine(
      'TechnogymArmExtension',
      STRENGTH_MACHINE_SPECS.armExtensionMachine
    ),
    seatedDip: buildDualArmMachine('TechnogymSeatedDip', STRENGTH_MACHINE_SPECS.seatedDipMachine),
    assistedDipChin: buildAssistedDipChinMachine(STRENGTH_MACHINE_SPECS.assistedDipMachine),
  };

  for (const m of Object.values(machines)) {
    rootGroup.add(m.group);
  }

  function getMachineForKind(kind) {
    const spec = STRENGTH_MACHINE_SPECS[kind];
    if (!spec) return null;
    return machines[spec.machineKey] || null;
  }

  return {
    id: 'strengthMachines',
    group: rootGroup,
    kinds: STRENGTH_MACHINE_KINDS,
    handles: {
      ...machines,
      specs: STRENGTH_MACHINE_SPECS,
      sampleHandleArc: sampleMachineHandleArc,
    },

    setActive(kind) {
      for (const m of Object.values(machines)) {
        m.group.visible = false;
        if ('gripMode' in m) m.gripMode = 'default';
        if ('unilateralSide' in m) m.unilateralSide = null;
      }
      const spec = STRENGTH_MACHINE_SPECS[kind];
      if (!spec) {
        rootGroup.visible = false;
        return;
      }
      const m = machines[spec.machineKey];
      if (!m) {
        rootGroup.visible = false;
        return;
      }
      rootGroup.visible = true;
      m.group.visible = true;

      if (spec.machineKey === 'pecFly') {
        m.group.rotation.y = spec.groupRotY || 0;
        m.group.position.z = spec.groupPosZ || 0;
        m.armL.scale.set(1, 1, 1);
        m.armR.scale.set(1, 1, 1);
      }
      return m.group;
    },

    sync(rig, kind) {
      const spec = STRENGTH_MACHINE_SPECS[kind];
      if (!spec || !rig) return;
      const m = machines[spec.machineKey];
      if (!m) return;
      m.sync(rig, spec);
    },

    getColliders(kind) {
      const spec = STRENGTH_MACHINE_SPECS[kind];
      if (!spec) return { boxes: [], capsules: [] };
      const boxes = [];
      const capsules = [];

      // 1. Seated cushion pad AABB (rear bucket surface where pelvis rests flush!)
      if (typeof spec.seatTopY === 'number') {
        const cz = spec.seatCenterZ || 0;
        const bucketY = spec.seatBucketY ?? spec.seatTopY - 0.02;
        boxes.push({
          name: `${kind}_seatPad`,
          min: new THREE.Vector3(-0.18, bucketY - 0.10, cz - 0.18),
          max: new THREE.Vector3(0.18, bucketY, cz + 0.14),
          checkKeys: ['pelvis', 'thighL', 'thighR'],
          margin: 0.012,
        });
      }

      // 2. Backrest pad AABB (uses true sloped upper backrestFrontZ so reclined chest sits flush!)
      if (typeof spec.backrestFrontZ === 'number') {
        const upperZ = spec.backrestFrontZ;
        boxes.push({
          name: `${kind}_backrestPad`,
          min: new THREE.Vector3(-0.16, (spec.seatTopY || 0.415) + 0.36, upperZ - 0.14),
          max: new THREE.Vector3(0.16, (spec.seatTopY || 0.415) + 0.88, upperZ),
          checkKeys: ['chest'],
          margin: 0.014,
        });
      }

      // 3. Chest support pad AABB (isoRow, tbarRow, reverseFly — matches real pad front face!)
      if (typeof spec.chestPadRearZ === 'number') {
        if (kind === 'tbarRowMachine') {
          // Sloped 28-deg chest pad: body lies ON TOP of pad, collider sits beneath the sloped surface
          boxes.push({
            name: 'tbarRowMachine_chestPad',
            min: new THREE.Vector3(-0.10, 0.96, 0.22),
            max: new THREE.Vector3(0.10, 1.11, 0.44),
            checkKeys: ['chest', 'midTorso', 'head'],
            margin: 0.014,
          });
        } else {
          const yLo = spec.chestPadYRange ? spec.chestPadYRange[0] : 0.78;
          const yHi = spec.chestPadYRange ? spec.chestPadYRange[1] : spec.chestPadTopY || 1.14;
          boxes.push({
            name: `${kind}_chestPad`,
            min: new THREE.Vector3(-0.12, yLo, spec.chestPadRearZ),
            max: new THREE.Vector3(0.12, yHi, spec.chestPadRearZ + 0.14),
            checkKeys: ['chest', 'midTorso', 'head'],
            margin: 0.014,
          });
        }
      }

      // 4. Thigh hold-down rollers (leveragePulldown & seatedDip)
      if (typeof spec.thighRollerBottomY === 'number') {
        const ry = spec.thighRollerBottomY + 0.075;
        const rz = spec.thighRollerZ || 0.25;
        capsules.push({
          name: `${kind}_thighRoller`,
          a: new THREE.Vector3(-0.26, ry, rz),
          b: new THREE.Vector3(0.26, ry, rz),
          r: 0.072,
          checkKeys: ['thighL', 'thighR', 'pelvis'],
          margin: 0.016,
        });
      }

      // 5. Assisted Chin/Dip handles & dynamic kneeling pad AABB (trough surface at padY - 0.049!)
      if (kind === 'assistedDipMachine' || kind === 'assistedPullupMachine') {
        const padSurfaceY = machines.assistedDipChin.pad.position.y - 0.056;
        boxes.push({
          name: `${kind}_kneelingPad`,
          min: new THREE.Vector3(-0.18, padSurfaceY - 0.10, -0.14),
          max: new THREE.Vector3(0.18, padSurfaceY, 0.11),
          checkKeys: ['kneeL', 'kneeR', 'footL', 'footR'],
          margin: 0.014,
        });
        if (kind === 'assistedDipMachine') {
          capsules.push(
            {
              name: 'assistedDipHandle.L',
              a: new THREE.Vector3(0.286, 1.3, -0.02),
              b: new THREE.Vector3(0.286, 1.3, 0.12),
              r: 0.018,
              checkKeys: ['chest', 'midTorso', 'pelvis', 'thighL', 'head'],
              margin: 0.008,
            },
            {
              name: 'assistedDipHandle.R',
              a: new THREE.Vector3(-0.286, 1.3, -0.02),
              b: new THREE.Vector3(-0.286, 1.3, 0.12),
              r: 0.018,
              checkKeys: ['chest', 'midTorso', 'pelvis', 'thighR', 'head'],
              margin: 0.008,
            }
          );
        }
      }

      return { boxes, capsules };
    },

    getPhysicsProfile(kind) {
      const spec = STRENGTH_MACHINE_SPECS[kind];
      if (!spec) return null;

      if (typeof spec.seatTopY === 'number') {
        const cz = spec.seatCenterZ || 0;
        const bucketY = spec.seatBucketY ?? spec.seatTopY - 0.02;
        return {
          supportPlane: [
            {
              type: 'flat',
              topY: bucketY,
              zRange: [cz - 0.22, cz + 0.22],
              bodyKeys: ['pelvis'],
              margin: 0.008,
              pushPad: 0.002,
            },
          ],
        };
      }

      return null;
    },

    getAuditMeta(kind) {
      const spec = STRENGTH_MACHINE_SPECS[kind];
      const m = getMachineForKind(kind);
      if (!spec || !m) return null;

      const movingParts = [];
      const UNILATERAL_CAPABLE = new Set([
        'shoulderPressMachine',
        'isoRowMachine',
        'leveragePulldownMachine',
      ]);
      if (m.armL && m.armR) {
        if (m.unilateralSide === 'L' || UNILATERAL_CAPABLE.has(kind)) {
          movingParts.push({ name: `${kind}_armL`, ref: m.armL, expectedAxis: 'rot', minDelta: 0.05 });
        } else if (m.unilateralSide === 'R') {
          movingParts.push({ name: `${kind}_armR`, ref: m.armR, expectedAxis: 'rot', minDelta: 0.05 });
        } else {
          movingParts.push(
            { name: `${kind}_armL`, ref: m.armL, expectedAxis: 'rot', minDelta: 0.05 },
            { name: `${kind}_armR`, ref: m.armR, expectedAxis: 'rot', minDelta: 0.05 }
          );
        }
      } else if (m.arm) {
        movingParts.push({ name: `${kind}_arm`, ref: m.arm, expectedAxis: 'rot', minDelta: 0.05 });
      } else if (m.pad) {
        movingParts.push({ name: `${kind}_pad`, ref: m.pad, expectedAxis: 'pos', minDelta: 0.04 });
      }

      const CUSHION_BY_KIND = {
        chestPressMachine: ['TechnogymChestPress_Frame::mat_2'],
        inclineChestPressMachine: ['TechnogymInclineChestPress_Frame::mat_5'],
        shoulderPressMachine: ['TechnogymShoulderPress_Frame::mat_6'],
        pecFlyMachine: ['TechnogymPecFly_Frame::mat_7'],
        reverseFlyMachine: ['TechnogymPecFly_Frame::mat_7'],
        lateralRaiseMachine: [
          'TechnogymLateralRaise_Frame::mat_0',
          'TechnogymLateralRaise_ArmL::mat_0',
          'TechnogymLateralRaise_ArmR::mat_0',
        ],
        isoRowMachine: ['TechnogymIsoRow_Frame::mat_7'],
        tbarRowMachine: ['TechnogymTBarRow_Frame::mat_7'],
        leveragePulldownMachine: ['TechnogymLeveragePulldown_Frame::mat_4'],
        pulloverMachine: [
          'TechnogymPullover_Frame::mat_8',
          'TechnogymPullover_Arm::mat_8',
        ],
        armCurlMachine: ['TechnogymArmCurl_Frame::mat_5'],
        armExtensionMachine: ['TechnogymArmExtension_Frame::mat_1'],
        seatedDipMachine: ['TechnogymSeatedDip_Frame::mat_7'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
        assistedDipMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
      };

      // Exact handle grip sleeve + concentric handle core/mount mesh keys ONLY (exempts hand.L/R only, NEVER forearm/upperArm!)
      // contactTargets below strictly verifies palms lock to the exact outer rubber/chrome grip mesh!
      const GRIP_BY_KIND = {
        chestPressMachine: [
          'TechnogymChestPress_ArmL::mat_1',
          'TechnogymChestPress_ArmL::mat_4',
          'TechnogymChestPress_ArmR::mat_1',
          'TechnogymChestPress_ArmR::mat_4',
        ],
        inclineChestPressMachine: [
          'TechnogymInclineChestPress_ArmL::mat_4',
          'TechnogymInclineChestPress_ArmL::mat_3',
          'TechnogymInclineChestPress_ArmR::mat_4',
          'TechnogymInclineChestPress_ArmR::mat_3',
        ],
        shoulderPressMachine: [
          'TechnogymShoulderPress_ArmL::mat_1',
          'TechnogymShoulderPress_ArmL::mat_0',
          'TechnogymShoulderPress_ArmR::mat_1',
          'TechnogymShoulderPress_ArmR::mat_0',
        ],
        pecFlyMachine: ['TechnogymPecFly_ArmL::mat_9', 'TechnogymPecFly_ArmR::mat_9'],
        reverseFlyMachine: ['TechnogymPecFly_ArmL::mat_9', 'TechnogymPecFly_ArmR::mat_9'],
        lateralRaiseMachine: [
          'TechnogymLateralRaise_ArmL::mat_6',
          'TechnogymLateralRaise_ArmR::mat_6',
        ],
        isoRowMachine: [
          'TechnogymIsoRow_ArmL::mat_1',
          'TechnogymIsoRow_ArmL::mat_0',
          'TechnogymIsoRow_ArmR::mat_1',
          'TechnogymIsoRow_ArmR::mat_0',
        ],
        tbarRowMachine: ['TechnogymTBarRow_Arm::mat_5'],
        leveragePulldownMachine: [
          'TechnogymLeveragePulldown_ArmL::mat_3',
          'TechnogymLeveragePulldown_ArmL::mat_0',
          'TechnogymLeveragePulldown_ArmR::mat_3',
          'TechnogymLeveragePulldown_ArmR::mat_0',
        ],
        pulloverMachine: ['TechnogymPullover_Arm::mat_5', 'TechnogymPullover_Arm::mat_8'],
        armCurlMachine: ['TechnogymArmCurl_Arm::mat_2', 'TechnogymArmCurl_Arm::mat_1'],
        armExtensionMachine: [
          'TechnogymArmExtension_Arm::mat_0',
          'TechnogymArmExtension_Arm::mat_2',
        ],
        seatedDipMachine: ['TechnogymSeatedDip_ArmL::mat_0', 'TechnogymSeatedDip_ArmR::mat_0'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Frame::mat_2'],
        assistedDipMachine: ['TechnogymAssistedChinDip_Frame::mat_2'],
      };

      const ROLLER_BY_KIND = {
        leveragePulldownMachine: ['TechnogymLeveragePulldown_Frame::mat_4'],
        seatedDipMachine: ['TechnogymSeatedDip_Frame::mat_7'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
        assistedDipMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
      };

      const FOOTPLATE_BY_KIND = {
        tbarRowMachine: ['TechnogymTBarRow_Frame::mat_2', 'TechnogymTBarRow_Frame::mat_0'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
      };

      const CONTACT_TARGETS_BY_KIND = {
        chestPressMachine: [
          { body: 'hand.L', targetParts: ['TechnogymChestPress_ArmL::mat_1'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymChestPress_ArmR::mat_1'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymChestPress_Frame::mat_2'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymChestPress_Frame::mat_2'], maxDistMm: 28, label: 'backrest' },
        ],
        inclineChestPressMachine: [
          { body: 'hand.L', targetParts: ['TechnogymInclineChestPress_ArmL::mat_4'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymInclineChestPress_ArmR::mat_4'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymInclineChestPress_Frame::mat_5'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymInclineChestPress_Frame::mat_5'], maxDistMm: 28, label: 'backrest' },
        ],
        shoulderPressMachine: [
          { body: 'hand.L', targetParts: ['TechnogymShoulderPress_ArmL::mat_1'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymShoulderPress_ArmR::mat_1'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymShoulderPress_Frame::mat_6'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymShoulderPress_Frame::mat_6'], maxDistMm: 28, label: 'backrest' },
        ],
        pecFlyMachine: [
          { body: 'hand.L', targetParts: ['TechnogymPecFly_ArmL::mat_9'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymPecFly_ArmR::mat_9'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymPecFly_Frame::mat_7'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymPecFly_Frame::mat_7'], maxDistMm: 28, label: 'backrest' },
        ],
        reverseFlyMachine: [
          // Frame is rotated 180 deg around Y, so athlete hand.L grips ArmR::mat_9 and hand.R grips ArmL::mat_9
          { body: 'hand.L', targetParts: ['TechnogymPecFly_ArmR::mat_9'], maxDistMm: 22, label: 'revHandleL' },
          { body: 'hand.R', targetParts: ['TechnogymPecFly_ArmL::mat_9'], maxDistMm: 22, label: 'revHandleR' },
          { body: 'pelvis', targetParts: ['TechnogymPecFly_Frame::mat_7'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymPecFly_Frame::mat_7'], maxDistMm: 28, label: 'chestPad' },
        ],
        lateralRaiseMachine: [
          { body: 'hand.L', targetParts: ['TechnogymLateralRaise_ArmL::mat_6'], maxDistMm: 22, label: 'gripPegL' },
          { body: 'hand.R', targetParts: ['TechnogymLateralRaise_ArmR::mat_6'], maxDistMm: 22, label: 'gripPegR' },
          { body: 'elbow.L', targetParts: ['TechnogymLateralRaise_ArmL::mat_0'], maxDistMm: 28, label: 'elbowPadL' },
          { body: 'elbow.R', targetParts: ['TechnogymLateralRaise_ArmR::mat_0'], maxDistMm: 28, label: 'elbowPadR' },
          { body: 'pelvis', targetParts: ['TechnogymLateralRaise_Frame::mat_0'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymLateralRaise_Frame::mat_0'], maxDistMm: 28, label: 'backrest' },
        ],
        isoRowMachine: [
          { body: 'hand.L', targetParts: ['TechnogymIsoRow_ArmL::mat_1'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymIsoRow_ArmR::mat_1'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymIsoRow_Frame::mat_7'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymIsoRow_Frame::mat_7'], maxDistMm: 28, label: 'chestPad' },
        ],
        tbarRowMachine: [
          { body: 'hand.L', targetParts: ['TechnogymTBarRow_Arm::mat_5'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymTBarRow_Arm::mat_5'], maxDistMm: 22, label: 'handleR' },
          { body: 'chest', targetParts: ['TechnogymTBarRow_Frame::mat_7'], maxDistMm: 25, label: 'chestPad' },
          { body: 'foot.L', targetParts: ['TechnogymTBarRow_Frame::mat_2'], maxDistMm: 28, label: 'footplateL' },
          { body: 'foot.R', targetParts: ['TechnogymTBarRow_Frame::mat_2'], maxDistMm: 28, label: 'footplateR' },
        ],
        leveragePulldownMachine: [
          { body: 'hand.L', targetParts: ['TechnogymLeveragePulldown_ArmL::mat_3'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymLeveragePulldown_ArmR::mat_3'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymLeveragePulldown_Frame::mat_4'], maxDistMm: 25, label: 'seat' },
          { body: 'thigh.L', targetParts: ['TechnogymLeveragePulldown_Frame::mat_4'], maxDistMm: 25, label: 'thighRollerL' },
          { body: 'thigh.R', targetParts: ['TechnogymLeveragePulldown_Frame::mat_4'], maxDistMm: 25, label: 'thighRollerR' },
        ],
        pulloverMachine: [
          { body: 'elbow.L', targetParts: ['TechnogymPullover_Arm::mat_8'], maxDistMm: 25, label: 'elbowPadL' },
          { body: 'elbow.R', targetParts: ['TechnogymPullover_Arm::mat_8'], maxDistMm: 25, label: 'elbowPadR' },
          { body: 'hand.L', targetParts: ['TechnogymPullover_Arm::mat_5'], maxDistMm: 22, label: 'gripBarL' },
          { body: 'hand.R', targetParts: ['TechnogymPullover_Arm::mat_5'], maxDistMm: 22, label: 'gripBarR' },
          { body: 'pelvis', targetParts: ['TechnogymPullover_Frame::mat_8'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymPullover_Frame::mat_8'], maxDistMm: 28, label: 'backrest' },
        ],
        armCurlMachine: [
          { body: 'hand.L', targetParts: ['TechnogymArmCurl_Arm::mat_2'], maxDistMm: 22, label: 'ezHandleL' },
          { body: 'hand.R', targetParts: ['TechnogymArmCurl_Arm::mat_2'], maxDistMm: 22, label: 'ezHandleR' },
          { body: 'upperArm.L', targetParts: ['TechnogymArmCurl_Frame::mat_5'], maxDistMm: 28, label: 'preacherPadL' },
          { body: 'upperArm.R', targetParts: ['TechnogymArmCurl_Frame::mat_5'], maxDistMm: 28, label: 'preacherPadR' },
          { body: 'pelvis', targetParts: ['TechnogymArmCurl_Frame::mat_5'], maxDistMm: 25, label: 'seat' },
        ],
        armExtensionMachine: [
          { body: 'hand.L', targetParts: ['TechnogymArmExtension_Arm::mat_0'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymArmExtension_Arm::mat_0'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymArmExtension_Frame::mat_1'], maxDistMm: 25, label: 'seat' },
          { body: 'chest', targetParts: ['TechnogymArmExtension_Frame::mat_1'], maxDistMm: 28, label: 'backrest' },
        ],
        seatedDipMachine: [
          { body: 'hand.L', targetParts: ['TechnogymSeatedDip_ArmL::mat_0'], maxDistMm: 22, label: 'handleL' },
          { body: 'hand.R', targetParts: ['TechnogymSeatedDip_ArmR::mat_0'], maxDistMm: 22, label: 'handleR' },
          { body: 'pelvis', targetParts: ['TechnogymSeatedDip_Frame::mat_7'], maxDistMm: 25, label: 'seat' },
          { body: 'thigh.L', targetParts: ['TechnogymSeatedDip_Frame::mat_7'], maxDistMm: 25, label: 'thighRollerL' },
          { body: 'thigh.R', targetParts: ['TechnogymSeatedDip_Frame::mat_7'], maxDistMm: 25, label: 'thighRollerR' },
        ],
        assistedPullupMachine: [
          { body: 'hand.L', targetParts: ['TechnogymAssistedChinDip_Frame::mat_2'], maxDistMm: 22, label: 'pullupBarL' },
          { body: 'hand.R', targetParts: ['TechnogymAssistedChinDip_Frame::mat_2'], maxDistMm: 22, label: 'pullupBarR' },
          ...(m.lastMode === 'standing'
            ? [
                { body: 'foot.L', targetParts: ['TechnogymAssistedChinDip_Pad::mat_12'], maxDistMm: 25, label: 'standPadL' },
                { body: 'foot.R', targetParts: ['TechnogymAssistedChinDip_Pad::mat_12'], maxDistMm: 25, label: 'standPadR' },
              ]
            : [
                { body: 'knee.L', targetParts: ['TechnogymAssistedChinDip_Pad::mat_12'], maxDistMm: 25, label: 'kneePadL' },
                { body: 'knee.R', targetParts: ['TechnogymAssistedChinDip_Pad::mat_12'], maxDistMm: 25, label: 'kneePadR' },
              ]),
        ],
        assistedDipMachine: [
          { body: 'hand.L', targetParts: ['TechnogymAssistedChinDip_Frame::mat_2'], maxDistMm: 22, label: 'dipBarL' },
          { body: 'hand.R', targetParts: ['TechnogymAssistedChinDip_Frame::mat_2'], maxDistMm: 22, label: 'dipBarR' },
          { body: 'knee.L', targetParts: ['TechnogymAssistedChinDip_Pad::mat_12'], maxDistMm: 25, label: 'kneePadL' },
          { body: 'knee.R', targetParts: ['TechnogymAssistedChinDip_Pad::mat_12'], maxDistMm: 25, label: 'kneePadR' },
        ],
      };

      // Explicit cushionBodies so limbs legitimately resting against padded arm/elbow/preacher cushions
      // allow soft flush contact while metal frame/arm struts remain 100% unexempted!
      const CUSHION_BODIES_BY_KIND = {
        lateralRaiseMachine: {
          'TechnogymLateralRaise_ArmL::mat_0': ['upperArm.L', 'elbow.L', 'forearm.L'],
          'TechnogymLateralRaise_ArmR::mat_0': ['upperArm.R', 'elbow.R', 'forearm.R'],
        },
        pulloverMachine: {
          'TechnogymPullover_Arm::mat_8': ['upperArm.L', 'upperArm.R', 'elbow.L', 'elbow.R', 'forearm.L', 'forearm.R'],
        },
        armCurlMachine: {
          'TechnogymArmCurl_Frame::mat_5': ['upperArm.L', 'upperArm.R', 'elbow.L', 'elbow.R', 'chest', 'pelvis', 'thigh.L', 'thigh.R'],
        },
      };

      return {
        groundedParts: [m.frameGroup.name],
        cushionMeshes: CUSHION_BY_KIND[kind] || [],
        cushionBodies: CUSHION_BODIES_BY_KIND[kind] || undefined,
        gripParts: GRIP_BY_KIND[kind] || [],
        footplateParts: FOOTPLATE_BY_KIND[kind] || [],
        rollerParts: ROLLER_BY_KIND[kind] || [],
        contactTargets: CONTACT_TARGETS_BY_KIND[kind] || [],
        movingParts,
      };
    },
  };
}
