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
};

export const FLAT_PALM_LOCAL = new THREE.Vector3(0, 0.055, 0.020);

export function syncDumbbellToHand(rig, side, dumbbellMesh, rotEuler = new THREE.Euler(0, Math.PI / 2, 0)) {
  const sock = rig.sockets[`hand.${side}`];
  if (!sock) return;
  sock.updateWorldMatrix(true, false);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  sock.getWorldPosition(pos);
  sock.getWorldQuaternion(quat);
  dumbbellMesh.position.copy(pos);
  dumbbellMesh.quaternion.copy(quat);
  if (rotEuler) {
    dumbbellMesh.quaternion.multiply(new THREE.Quaternion().setFromEuler(rotEuler));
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
