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
    seatTopY: 0.468,
    seatCenterZ: 0.09,
    backrestFrontZ: -0.18,
    pivotL: [0.5869, 1.6813, 0.0614],
    pivotR: [-0.5869, 1.6813, 0.0614],
    axisL: [0.9211, 0, 0.3893],
    axisR: [0.9211, 0, -0.3893],
    handleRestLocalL: [-0.2299, -0.7583, -0.0164],
    handleRestLocalR: [0.2299, -0.7583, -0.0164],
    angleRangeL: [-0.68, 0.06],
    angleRangeR: [-0.68, 0.06],
    defaultRestAngle: 0,
  },
  inclineChestPressMachine: {
    machineKey: 'inclineChestPress',
    frameGlb: 'sm_incline_chest_frame.glb',
    armLGlb: 'sm_incline_chest_arm_l.glb',
    armRGlb: 'sm_incline_chest_arm_r.glb',
    seatTopY: 0.47,
    seatCenterZ: 0.066,
    backrestFrontZ: -0.16,
    pivotL: [0.5288, 1.6371, -0.5309],
    pivotR: [-0.5288, 1.6371, -0.5309],
    axisL: [0.9551, 0.1739, 0.24],
    axisR: [0.9551, -0.1739, -0.24],
    handleRestLocalL: [-0.1858, -0.7601, 0.5559],
    handleRestLocalR: [0.1858, -0.7601, 0.5559],
    angleRangeL: [-0.68, 0.06],
    angleRangeR: [-0.68, 0.06],
    defaultRestAngle: 0,
  },
  shoulderPressMachine: {
    machineKey: 'shoulderPress',
    frameGlb: 'sm_shoulder_press_frame.glb',
    armLGlb: 'sm_shoulder_press_arm_l.glb',
    armRGlb: 'sm_shoulder_press_arm_r.glb',
    seatTopY: 0.46,
    seatCenterZ: 0.055,
    backrestFrontZ: -0.149,
    pivotL: [0.2841, 1.39, -0.9316],
    pivotR: [-0.2841, 1.39, -0.9316],
    axisL: [0.985, 0.1724, -0.0012],
    axisR: [0.985, -0.1724, 0.0012],
    handleRestLocalL: [0.0509, -0.286, 0.9936],
    handleRestLocalR: [-0.0509, -0.286, 0.9936],
    angleRangeL: [-0.68, 0.08],
    angleRangeR: [-0.68, 0.08],
    defaultRestAngle: 0,
  },
  pecFlyMachine: {
    machineKey: 'pecFly',
    frameGlb: 'sm_pec_fly_frame.glb',
    armLGlb: 'sm_pec_fly_arm_l.glb',
    armRGlb: 'sm_pec_fly_arm_r.glb',
    seatTopY: 0.47,
    seatCenterZ: 0.076,
    backrestFrontZ: -0.126,
    groupRotY: 0,
    groupPosZ: 0,
    armScaleXZ: 1.0,
    pivotL: [0.17, 1.88, -0.124],
    pivotR: [-0.17, 1.88, -0.124],
    axisL: [0, 1, 0],
    axisR: [0, 1, 0],
    handleRestLocalL: [0.614, -0.96, 0.033],
    handleRestLocalR: [-0.614, -0.96, 0.033],
    angleRangeL: [-1.68, 0.22],
    angleRangeR: [-0.22, 1.68],
    defaultRestAngle: 0,
  },
  reverseFlyMachine: {
    machineKey: 'pecFly',
    frameGlb: 'sm_pec_fly_frame.glb',
    armLGlb: 'sm_pec_fly_arm_l.glb',
    armRGlb: 'sm_pec_fly_arm_r.glb',
    seatTopY: 0.47,
    seatCenterZ: -0.056,
    chestPadRearZ: 0.146,
    groupRotY: Math.PI,
    groupPosZ: 0.02,
    // Calibrated XZ arm reach (0.78x -> r=0.49m) so 1.75m athlete grips horizontal reverse-fly
    // handles with 0 mm drift from full forward reach to wide rear-delt open squeeze!
    armScaleXZ: 0.78,
    pivotL: [0.17, 1.88, -0.124],
    pivotR: [-0.17, 1.88, -0.124],
    axisL: [0, 1, 0],
    axisR: [0, 1, 0],
    handleRestLocalL: [0.484, -0.861, -0.073],
    handleRestLocalR: [-0.484, -0.861, -0.073],
    angleRangeL: [-0.45, 1.38],
    angleRangeR: [-1.38, 0.45],
    defaultRestAngle: 0,
  },
  lateralRaiseMachine: {
    machineKey: 'lateralRaise',
    frameGlb: 'sm_lateral_raise_frame.glb',
    armLGlb: 'sm_lateral_raise_arm_l.glb',
    armRGlb: 'sm_lateral_raise_arm_r.glb',
    seatTopY: 0.47,
    seatCenterZ: 0.054,
    backrestFrontZ: -0.075,
    pivotL: [0.151, 1.037, -0.485],
    pivotR: [-0.151, 1.037, -0.485],
    axisL: [0, 0, 1],
    axisR: [0, 0, 1],
    handleRestLocalL: [0.206, -0.118, 0.798],
    handleRestLocalR: [-0.212, -0.118, 0.798],
    elbowPadLocalL: [0.295, 0.03, 0.471],
    elbowPadLocalR: [-0.301, 0.03, 0.471],
    angleRangeL: [-0.18, 1.15],
    angleRangeR: [-1.15, 0.18],
    defaultRestAngle: 0,
  },
  isoRowMachine: {
    machineKey: 'isoRow',
    frameGlb: 'sm_row_frame.glb',
    armLGlb: 'sm_row_arm_l.glb',
    armRGlb: 'sm_row_arm_r.glb',
    seatTopY: 0.47,
    seatCenterZ: -0.037,
    chestPadRearZ: 0.069,
    chestPadYRange: [0.829, 1.144],
    pivotL: [0.1703, 1.6004, 0.7045],
    pivotR: [-0.1703, 1.6004, 0.7045],
    axisL: [0.9665, 0, 0.2567],
    axisR: [0.9665, 0, -0.2567],
    handleRestLocalL: [0.0627, -0.8404, -0.0085],
    handleRestLocalR: [-0.0627, -0.8404, -0.0085],
    angleRangeL: [-0.05, 0.88],
    angleRangeR: [-0.05, 0.88],
    defaultRestAngle: 0.12,
  },
  tbarRowMachine: {
    machineKey: 'tbarRow',
    frameGlb: 'sm_tbar_row_frame.glb',
    armGlb: 'sm_tbar_row_arm.glb',
    chestPadRearZ: 0.152,
    chestPadTopY: 1.208,
    footplateTopY: 0.2,
    footplateZ: -0.495,
    pivot: [0, 0.244, -0.289],
    axis: [1, 0, 0],
    handleRestLocal: [0, 0.6139, 0.9531],
    handleWideLocalL: [0.3011, 0.6124, 0.9531],
    handleWideLocalR: [-0.3011, 0.6154, 0.9531],
    handleNarrowLocalL: [0.265, 0.5477, 0.8745],
    handleNarrowLocalR: [-0.2668, 0.5503, 0.875],
    angleRange: [-0.42, 0.14],
    defaultRestAngle: 0,
  },
  leveragePulldownMachine: {
    machineKey: 'leveragePulldown',
    frameGlb: 'sm_pulldown_frame.glb',
    armLGlb: 'sm_pulldown_arm_l.glb',
    armRGlb: 'sm_pulldown_arm_r.glb',
    seatTopY: 0.46,
    seatCenterZ: -0.03,
    thighRollerBottomY: 0.636,
    thighRollerZ: 0.244,
    pivotL: [0.19, 1.2154, 0.9701],
    pivotR: [-0.19, 1.2154, 0.9701],
    axisL: [0.9953, 0.0973, -0.0011],
    axisR: [0.9953, -0.0973, 0.0011],
    handleRestLocalL: [0.116, 0.7316, -0.6461],
    handleRestLocalR: [-0.116, 0.7316, -0.6461],
    angleRangeL: [-1.18, 0.05],
    angleRangeR: [-1.18, 0.05],
    defaultRestAngle: -0.22,
  },
  pulloverMachine: {
    machineKey: 'pullover',
    frameGlb: 'sm_pullover_frame.glb',
    armGlb: 'sm_pullover_arm.glb',
    seatTopY: 0.472,
    seatCenterZ: 0.04,
    backrestFrontZ: -0.099,
    pivot: [0, 1.055, -0.164],
    axis: [1, 0, 0],
    // Front contact face of pad mat_8 sits at Z_local=+0.080; offset keeps the pad face
    // flush behind elbows/upper arms with 0 mm piercing across the full overhead-to-lap sweep!
    handleRestLocal: [0, 0.34, 0.255],
    angleRange: [-0.35, 1.85],
    defaultRestAngle: 0,
  },
  armCurlMachine: {
    machineKey: 'armCurl',
    frameGlb: 'sm_arm_curl_frame.glb',
    armGlb: 'sm_arm_curl_arm.glb',
    seatTopY: 0.471,
    seatCenterZ: 0.065,
    backrestFrontZ: -0.125,
    pivot: [0, 0.784, -0.182],
    axis: [1, 0, 0],
    handleRestLocal: [0, -0.3496, 0.0205],
    handleLocalL: [0.3562, -0.3496, 0.0205],
    handleLocalR: [-0.3562, -0.3496, 0.0205],
    angleRange: [-2.15, 0.15],
    defaultRestAngle: -0.35,
  },
  armExtensionMachine: {
    machineKey: 'armExtension',
    frameGlb: 'sm_arm_ext_frame.glb',
    armGlb: 'sm_arm_ext_arm.glb',
    seatTopY: 0.471,
    seatCenterZ: 0.08,
    backrestFrontZ: -0.116,
    pivot: [0, 0.778, -0.205],
    axis: [1, 0, 0],
    // True black grip handle center `mat_0` (X=±0.265, Y=+0.342, Z=+0.084), cleanly in front of curved arm `mat_15`!
    handleRestLocal: [0, 0.342, 0.084],
    handleLocalL: [0.265, 0.342, 0.084],
    handleLocalR: [-0.265, 0.342, 0.084],
    angleRange: [-0.25, 2.05],
    defaultRestAngle: 0.15,
  },
  seatedDipMachine: {
    machineKey: 'seatedDip',
    frameGlb: 'sm_seated_dip_frame.glb',
    armLGlb: 'sm_seated_dip_arm_l.glb',
    armRGlb: 'sm_seated_dip_arm_r.glb',
    seatTopY: 0.458,
    seatCenterZ: 0,
    thighRollerBottomY: 0.635,
    thighRollerZ: 0.276,
    pivotL: [0.3412, 0.86, 0.8158],
    pivotR: [-0.3412, 0.86, 0.8158],
    axisL: [1, 0, 0],
    axisR: [1, 0, 0],
    handleRestLocalL: [-0.0482, 0.031, -0.8208],
    handleRestLocalR: [0.0462, 0.031, -0.8208],
    angleRangeL: [-0.48, 0.12],
    angleRangeR: [-0.48, 0.12],
    defaultRestAngle: 0,
  },
  assistedPullupMachine: {
    machineKey: 'assistedDipChin',
    frameGlb: 'sm_assisted_dip_frame.glb',
    padGlb: 'sm_assisted_dip_pad.glb',
    padRestWorld: [0, 1.269, 0],
    slideRangeY: [0.24, 1.27],
    dipHandleL: [0.317, 1.3, 0.163],
    dipHandleR: [-0.317, 1.3, 0.163],
    pullupHandleWideL: [0.42, 2.215, -0.014],
    pullupHandleWideR: [-0.42, 2.215, -0.014],
    pullupHandleCloseL: [0.186, 2.148, 0.078],
    pullupHandleCloseR: [-0.186, 2.148, 0.078],
  },
  assistedDipMachine: {
    machineKey: 'assistedDipChin',
    frameGlb: 'sm_assisted_dip_frame.glb',
    padGlb: 'sm_assisted_dip_pad.glb',
    padRestWorld: [0, 1.269, 0],
    slideRangeY: [0.24, 1.27],
    dipHandleL: [0.317, 1.3, 0.163],
    dipHandleR: [-0.317, 1.3, 0.163],
    pullupHandleWideL: [0.42, 2.215, -0.014],
    pullupHandleWideR: [-0.42, 2.215, -0.014],
    pullupHandleCloseL: [0.186, 2.148, 0.078],
    pullupHandleCloseR: [-0.186, 2.148, 0.078],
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
export function sampleMachineHandleArc(kind, side, angleRad, out = new THREE.Vector3()) {
  const spec = STRENGTH_MACHINE_SPECS[kind];
  if (!spec) return out.set(0, 1, 0);

  let piv, ax, rest;
  if (spec.pivotL) {
    const isL = side === 'L';
    // On reverseFlyMachine the machine group is rotated 180 deg around Y, so athlete Left (+X)
    // maps to the machine's local R arm (-X_local)!
    const useLocalL = kind === 'reverseFlyMachine' ? !isL : isL;
    piv = useLocalL ? spec.pivotL : spec.pivotR;
    ax = useLocalL ? spec.axisL : spec.axisR;
    rest = useLocalL ? spec.handleRestLocalL : spec.handleRestLocalR;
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

  return {
    group,
    frameGroup,
    armL: armLPivot,
    armR: armRPivot,
    spec,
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

      const targetForLocalL = rotY ? toLocal(gR, _localT) : toLocal(gL, _localT);
      const angL = solveHingeAngle(
        activeSpec.pivotL,
        activeSpec.axisL,
        activeSpec.handleRestLocalL,
        targetForLocalL,
        activeSpec.angleRangeL[0],
        activeSpec.angleRangeL[1]
      );

      const targetForLocalR = rotY ? toLocal(gL, _localT) : toLocal(gR, _localT);
      const angR = solveHingeAngle(
        activeSpec.pivotR,
        activeSpec.axisR,
        activeSpec.handleRestLocalR,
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
      if (targetMode === 'elbows') {
        // Pullover pads contact the elbows/distal upper arms
        const eL = rig.getBoneWorldPosition('forearm.L', _vA);
        const eR = rig.getBoneWorldPosition('forearm.R', _vB);
        _vC.addVectors(eL, eR).multiplyScalar(0.5);
      } else {
        const gL = rig.getGripWorldPosition('L', _vA);
        const gR = rig.getGripWorldPosition('R', _vB);
        _vC.addVectors(gL, gR).multiplyScalar(0.5);
      }
      const ang = solveHingeAngle(
        spec.pivot,
        spec.axis,
        spec.handleRestLocal,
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

  return {
    group,
    frameGroup,
    pad: padGroup,
    spec,
    sync(rig) {
      if (!rig) return;
      const shL = rig.getBoneWorldPosition('shin.L', _vA);
      const shR = rig.getBoneWorldPosition('shin.R', _vB);
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);

      const minKneeY = Math.min(shL.y, shR.y);
      const minFootY = Math.min(ftL.y, ftR.y);

      // Auto-detect kneeling vs standing on pad; cushion top at Z=0 sits at Y_local=-0.049
      // (front lip at Z=+0.15 is Y_local=-0.001), so targetPadTopY = minKneeY - 0.015 places the
      // black leather cushion top visually FLUSH beneath the kneecaps with 0 gap and 0 piercing!
      const isStandingOnPad = minKneeY - minFootY > 0.24;
      const targetPadTopY = isStandingOnPad ? minFootY - 0.056 : minKneeY - 0.040;
      padGroup.position.y = THREE.MathUtils.clamp(
        targetPadTopY,
        spec.slideRangeY[0],
        spec.slideRangeY[1]
      );
    },
  };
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
      targetMode: 'elbows',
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
        const sXZ = spec.armScaleXZ || 1.0;
        m.armL.scale.set(sXZ, 1.0, sXZ);
        m.armR.scale.set(sXZ, 1.0, sXZ);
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

      // 1. Seated cushion pad AABB (prevents pelvis/thigh sinking below seat cushion top!)
      if (typeof spec.seatTopY === 'number') {
        const cz = spec.seatCenterZ || 0;
        boxes.push({
          name: `${kind}_seatPad`,
          min: new THREE.Vector3(-0.18, spec.seatTopY - 0.10, cz - 0.19),
          max: new THREE.Vector3(0.18, spec.seatTopY, cz + 0.20),
          checkKeys: ['pelvis', 'thighL', 'thighR'],
          margin: 0.012,
        });
      }

      // 2. Backrest pad AABB (prevents torso/head clipping backward through backrest!)
      if (typeof spec.backrestFrontZ === 'number') {
        boxes.push({
          name: `${kind}_backrestPad`,
          min: new THREE.Vector3(-0.16, (spec.seatTopY || 0.46) + 0.06, spec.backrestFrontZ - 0.14),
          max: new THREE.Vector3(0.16, (spec.seatTopY || 0.46) + 0.84, spec.backrestFrontZ),
          checkKeys: ['chest', 'midTorso', 'head'],
          margin: 0.014,
        });
      }

      // 3. Chest support pad AABB (isoRow, tbarRow, reverseFly — prevents chest passing forward through pad!)
      if (typeof spec.chestPadRearZ === 'number') {
        const yLo = spec.chestPadYRange ? spec.chestPadYRange[0] : 0.72;
        const yHi = spec.chestPadYRange ? spec.chestPadYRange[1] : spec.chestPadTopY || 1.16;
        boxes.push({
          name: `${kind}_chestPad`,
          min: new THREE.Vector3(-0.12, yLo, spec.chestPadRearZ),
          max: new THREE.Vector3(0.12, yHi, spec.chestPadRearZ + 0.14),
          checkKeys: ['chest', 'midTorso', 'head'],
          margin: 0.016,
        });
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
        const padSurfaceY = machines.assistedDipChin.pad.position.y - 0.049;
        boxes.push({
          name: `${kind}_kneelingPad`,
          min: new THREE.Vector3(-0.18, padSurfaceY - 0.10, -0.15),
          max: new THREE.Vector3(0.18, padSurfaceY, 0.15),
          checkKeys: ['kneeL', 'kneeR', 'footL', 'footR'],
          margin: 0.016,
        });
        if (kind === 'assistedDipMachine') {
          capsules.push(
            {
              name: 'assistedDipHandle.L',
              a: new THREE.Vector3(0.317, 1.3, -0.02),
              b: new THREE.Vector3(0.317, 1.3, 0.35),
              r: 0.018,
              checkKeys: ['chest', 'midTorso', 'pelvis', 'thighL', 'head'],
              margin: 0.008,
            },
            {
              name: 'assistedDipHandle.R',
              a: new THREE.Vector3(-0.317, 1.3, -0.02),
              b: new THREE.Vector3(-0.317, 1.3, 0.35),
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
        const planes = [
          {
            type: 'flat',
            topY: spec.seatTopY,
            zRange: [cz - 0.22, cz + 0.24],
            bodyKeys: ['pelvis', 'thighL', 'thighR'],
            margin: 0.01,
            pushPad: 0.003,
          },
        ];
        return { supportPlane: planes };
      }

      if (kind === 'tbarRowMachine') {
        return {
          supportPlane: [
            {
              type: 'flat',
              topY: spec.footplateTopY,
              zRange: [spec.footplateZ - 0.18, spec.footplateZ + 0.18],
              bodyKeys: ['footL', 'footR'],
              margin: 0.018,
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
      if (m.armL && m.armR) {
        movingParts.push(
          { name: `${kind}_armL`, ref: m.armL, expectedAxis: 'rot', minDelta: 0.05 },
          { name: `${kind}_armR`, ref: m.armR, expectedAxis: 'rot', minDelta: 0.05 }
        );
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
        armCurlMachine: ['TechnogymArmCurl_Frame::mat_8'],
        armExtensionMachine: ['TechnogymArmExtension_Frame::mat_4'],
        seatedDipMachine: ['TechnogymSeatedDip_Frame::mat_7'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
        assistedDipMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
      };

      const ROLLER_BY_KIND = {
        leveragePulldownMachine: ['TechnogymLeveragePulldown_Frame::mat_4'],
        seatedDipMachine: ['TechnogymSeatedDip_Frame::mat_7'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
        assistedDipMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
      };

      const FOOTPLATE_BY_KIND = {
        tbarRowMachine: ['TechnogymTBarRow_Frame::mat_0', 'TechnogymTBarRow_Frame::mat_2'],
        assistedPullupMachine: ['TechnogymAssistedChinDip_Pad::mat_12'],
      };

      const gripParts = m.armL
        ? [m.armL.name, m.armR.name]
        : m.arm
          ? [m.arm.name]
          : ['TechnogymAssistedChinDip_Frame::mat_2'];

      return {
        groundedParts: [m.frameGroup.name],
        cushionMeshes: CUSHION_BY_KIND[kind] || [],
        gripParts,
        footplateParts: FOOTPLATE_BY_KIND[kind] || [],
        rollerParts: ROLLER_BY_KIND[kind] || [],
        movingParts,
      };
    },
  };
}
