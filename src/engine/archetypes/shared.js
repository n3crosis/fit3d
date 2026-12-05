import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import { repWave } from '../../animations/ExerciseAnimations.js';

export const lerp = THREE.MathUtils.lerp;
export { repWave };

/**
 * Shared world-space hand anchor quaternions for bars, handles, floor palms, and grips.
 */
export const ARCH_HAND_Q = {
  dip: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, -0.18, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, -0.18, 0)),
  },
  bench: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.62, 0.78)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.62, 0.78)),
  },
  pushup: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)),
  },
  overhead: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.65, 0.76)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.65, 0.76)),
  },
  overheadDB: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-0.94, 0, -0.34), new THREE.Vector3(-0.22, 0.56, 0.80)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0.94, 0, -0.34), new THREE.Vector3(0.22, 0.56, 0.80)),
  },
  pullupOver: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.14, 0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.14, 0.99)),
  },
  pullupUnder: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.14, -0.99)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.14, -0.99)),
  },
  rowOver: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.03, -1.0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.03, -1.0)),
  },
  curlSup: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.52, 0.85)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.52, 0.85)),
  },
  squat: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.22, 0.98)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.22, 0.98)),
  },
  // Vertical neutral handles (seated chest press neutral, pec deck, bike/elliptical handles)
  neutralVertical: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)),
  },
  // Horizontal pronated forward press handles (seated chest press, shoulder press, sled push)
  pressForward: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)),
  },
};

export const FLAT_PALM_LOCAL = new THREE.Vector3(0, 0.055, 0.020);

const _tmpPosA = new THREE.Vector3();
const _tmpPosB = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _tmpX = new THREE.Vector3();
const _tmpY = new THREE.Vector3();
const _tmpZ = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpQuatOff = new THREE.Quaternion();
const _tmpMat4 = new THREE.Matrix4();

/**
 * C-infinity smooth 0 -> 1 -> 0 cosine wave across cycle01 in [0, 1).
 */
export function smoothCycle(cycle01) {
  const c = ((cycle01 % 1) + 1) % 1;
  return 0.5 - 0.5 * Math.cos(c * Math.PI * 2);
}

/**
 * Attaches any hand-held 3D prop mesh directly to `rig.sockets['hand.' + side]`.
 */
export function syncPropToHand(rig, side, propMesh, rotEuler = null, localOffset = null) {
  if (!propMesh) return;
  const sock = rig.sockets[`hand.${side}`];
  if (!sock) return;
  sock.updateWorldMatrix(true, false);
  sock.getWorldPosition(_tmpPosA);
  sock.getWorldQuaternion(_tmpQuat);
  propMesh.position.copy(_tmpPosA);
  propMesh.quaternion.copy(_tmpQuat);
  if (localOffset) {
    _tmpPosB.copy(localOffset).applyQuaternion(_tmpQuat);
    propMesh.position.add(_tmpPosB);
  }
  if (rotEuler) {
    _tmpQuatOff.setFromEuler(rotEuler);
    propMesh.quaternion.multiply(_tmpQuatOff);
  }
}

export function syncDumbbellToHand(rig, side, dumbbellMesh, rotEuler = new THREE.Euler(0, Math.PI / 2, 0)) {
  syncPropToHand(rig, side, dumbbellMesh, rotEuler);
}

/**
 * Positions and orients a two-hand prop (EZ-bar, trap bar, medicine ball, ab wheel, band bar)
 * at the midpoint of `hand.L` and `hand.R` grips, aligning local +X along `(gL - gR)`.
 */
export function syncTwoHandProp(
  rig,
  propMesh,
  { upHint = new THREE.Vector3(0, 1, 0), rotEuler = null, worldOffset = null } = {}
) {
  if (!propMesh) return;
  const gL = rig.getGripWorldPosition('L', _tmpPosA);
  const gR = rig.getGripWorldPosition('R', _tmpPosB);
  _tmpMid.addVectors(gL, gR).multiplyScalar(0.5);
  if (worldOffset) _tmpMid.add(worldOffset);

  _tmpX.subVectors(gL, gR);
  if (_tmpX.lengthSq() < 1e-6) _tmpX.set(1, 0, 0);
  else _tmpX.normalize();

  _tmpY.copy(upHint);
  _tmpY.addScaledVector(_tmpX, -_tmpY.dot(_tmpX));
  if (_tmpY.lengthSq() < 1e-6) _tmpY.set(0, 1, 0);
  else _tmpY.normalize();

  _tmpZ.crossVectors(_tmpX, _tmpY).normalize();
  _tmpY.crossVectors(_tmpZ, _tmpX).normalize();

  _tmpMat4.makeBasis(_tmpX, _tmpY, _tmpZ);
  propMesh.position.copy(_tmpMid);
  propMesh.quaternion.setFromRotationMatrix(_tmpMat4);
  if (rotEuler) {
    _tmpQuatOff.setFromEuler(rotEuler);
    propMesh.quaternion.multiply(_tmpQuatOff);
  }
}

export function phaseForSide(cycle01, side, alternating) {
  if (!alternating) return repWave(cycle01);
  return repWave(side === 'L' ? cycle01 : (cycle01 + 0.5) % 1);
}

export function gripPronationDeg(mode, fallback = 85) {
  if (mode === 'supinated') return 12;
  if (mode === 'neutral') return 85;
  if (mode === 'pronated') return 152;
  return fallback;
}

export function groundStandingFeet(rig, halfStance = 0.16, footZ = 0.0, kneePoleZ = 0.36, toeOut = 9) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * halfStance, 0.066, footZ),
      new THREE.Vector3(sgn * (halfStance + 0.02), 0.46, kneePoleZ),
      { footFlat: true, footYaw: sgn * toeOut }
    );
  }
}

/**
 * Bilateral seated foot grounding helper for seated strength machines, preacher benches,
 * cable stations, and seated calf raises.
 */
export function groundSeatedFeet(
  rig,
  {
    stanceX = 0.19,
    footY = 0.066,
    footZ = 0.36,
    kneeY = 0.56,
    kneeZ = 0.42,
    footPitch = 0,
    toeOut = 8,
    maxTwistDeg = 44,
  } = {}
) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * stanceX, footY, footZ),
      new THREE.Vector3(sgn * (stanceX + 0.02), kneeY, kneeZ),
      { footFlat: true, footPitch, footYaw: sgn * toeOut, maxTwistDeg }
    );
  }
}

/**
 * Standardized closed-form machine handle IK wrapper with safe biomechanical limits
 * (elbowBend <= 106 deg, upperarmTwist <= 46 deg) so Wave 2 machine packs stay clean.
 */
export function solveMachineHandleIK(rig, side, handleWorldPos, handQuat, elbowPoleWorld, opts = {}) {
  return rig.solveAnchoredHandIK(side, handleWorldPos, handQuat, elbowPoleWorld, {
    clavicleElevate: 0,
    clavicleProtract: 0,
    grip: 1.0,
    maxBendDeg: 106,
    maxTwistDeg: 46,
    fixedInWorld: false,
    ...opts,
  });
}
