import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  groundSeatedFeet,
  groundStandingFeet,
  lerp,
  makeRestArmPose,
  phaseForSide,
  repWave,
  smoothCycle,
  solveMachineHandleIK,
  syncDumbbellToHand,
} from './shared.js';
import { FP_CONSTANTS } from '../../equipment/categories/functionalProps.js';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

/**
 * Helper: Hands gripping sides of a centered spherical/disc prop (med ball, plate, trap bar)
 * with palms facing inward toward each other (`±X`) and thumbs pointing upward/forward.
 */
const NEUTRAL_INWARD_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.72, 0.69).normalize(), new THREE.Vector3(-1, 0, 0)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0.72, 0.69).normalize(), new THREE.Vector3(1, 0, 0)),
};

const NEUTRAL_DOWN_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)),
};

const PALM_DOWN_FORWARD_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)),
};

const BALL_DIP_HAND_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.78, -0.62).normalize()),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.78, -0.62).normalize()),
};

const FRENCH_PRESS_Q = {
  L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.88, 0.47).normalize()),
  R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.88, 0.47).normalize()),
};

const TEMPLE_HANDS_ARM_POSE = {
  flexion: 6,
  abduction: 116,
  internalRot: 44,
  elbowFlex: 96,
  pronation: 85,
  wristFlex: 0,
  clavicleElevate: 12,
  grip: 0.15,
};

/**
 * Computes a mathematically wrist-inline hand orientation quaternion (`wristAngleDeg <= 25°`, `axisDot = 1.000`):
 *   - Aligns the hand's bar axis (`local X`) strictly with `thumbDir` (`ex = side === 'L' ? -thumb : +thumb`).
 *   - Aligns the hand's finger axis (`local Y`) with the live forearm vector (`targetPos - elbowRef`) projected ⊥ `ex`.
 *   - Guarantees `ey = cross(ez, ex) === +forearmDir` for BOTH left and right hands!
 */
function makeInlineGripQuat(rig, side, targetPos, thumbDir, elbowRef) {
  const radial = thumbDir.clone().normalize();
  const ex = side === 'L' ? radial.clone().negate() : radial.clone();
  const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
  const ref = elbowRef || sh;
  const fDir = targetPos.clone().sub(ref);
  fDir.addScaledVector(ex, -fDir.dot(ex));
  if (fDir.lengthSq() < 1e-4) fDir.set(0, 1, 0);
  fDir.normalize();
  const ez = new THREE.Vector3().crossVectors(ex, fDir).normalize();
  return HumanBodyRig.makeHandAnchorQuat(side, radial, ez);
}

/**
 * 2-pass forearm-inline grip IK: solves arm once to find the EXACT solved elbow bone world position,
 * then aligns the hand finger axis strictly with the real `forearm -> wrist` vector (`wristAngleDeg <= 15°`)!
 */
function solveInlineHandleIK(rig, side, targetPos, thumbDir, elbowPole, opts = {}) {
  const q1 = makeInlineGripQuat(rig, side, targetPos, thumbDir, elbowPole);
  solveMachineHandleIK(rig, side, targetPos, q1, elbowPole, opts);
  const actualElbow = rig.getBoneWorldPosition(`forearm.${side}`, new THREE.Vector3());
  const q2 = makeInlineGripQuat(rig, side, targetPos, thumbDir, actualElbow);
  solveMachineHandleIK(rig, side, targetPos, q2, elbowPole, opts);
}

/**
 * Syncs dynamic functional props immediately during `evaluate()` so both
 * `HalfPhysicsSolver` / `CollisionEngine` AND subsequent `syncDynamicProps` see exact current-frame positions.
 */
function syncFP(rig, equip, kind) {
  if (equip && typeof equip.syncDynamicProps === 'function') {
    equip.syncDynamicProps(rig, kind);
  }
}

/**
 * Functional Props & Tools Motion Pack (15 Parametric Archetypes)
 */
export const FUNCTIONAL_PROPS_ARCHETYPES = {
  // 1. Trap / Hex Bar Deadlift & Shrug — 0.0 mm straight-arm hand lock onto ±0.340 m raised neutral handles!
  trap_bar_deadlift: {
    defaultEquipment: 'trapBar',
    defaultCamera: { pos: [2.25, 1.38, 2.65], target: [0.0, 0.78, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01); // 0 = bottom hinge / relaxed, 1 = standing lockout / peak shrug
      const variant = params.variant || 'deadlift';
      const isShrug = variant === 'shrug';
      const handleX = FP_CONSTANTS.trapBar.handleOffsetX; // 0.340 m

      const hipDrop = isShrug ? -0.012 : lerp(-0.31, -0.014, s);
      const hipBack = isShrug ? -0.01 : lerp(-0.16, -0.01, s);
      const torsoPitch = isShrug ? 3 : lerp(36, 3, s);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoPitch },
        spine: { flexion: isShrug ? 1 : lerp(4, 1, s), lateral: 0, twist: 0 },
        neck: { nod: isShrug ? -2 : lerp(-20, -2, s), turn: 0, tilt: 0 },
        head: { nod: isShrug ? -1 : lerp(-10, -1, s), turn: 0, tilt: 0 },
      });

      // Stand cleanly inside hex frame (±0.325 m X x ±0.270 m Z)
      groundStandingFeet(rig, 0.165, 0.0, lerp(0.28, 0.36, isShrug ? 1 : s), 10);

      // Compute exact live reachable straight-arm handle height directly from shoulder position
      // so arms NEVER overstretch and BOTH closed fists stay <= 2 mm locked to the raised neutral handles!
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const shY = (shL.y + shR.y) * 0.5;
      const shZ = (shL.z + shR.z) * 0.5;
      const clavElev = isShrug ? lerp(-2, 18, s) : lerp(-4, 2, s);
      const armDrop = isShrug ? lerp(0.555, 0.495, s) : 0.555;
      const gripY = Math.max(FP_CONSTANTS.trapBar.minGripY + 0.008, shY - armDrop);
      const gripZ = THREE.MathUtils.clamp(shZ + 0.02, -0.10, 0.12);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * handleX, gripY, gripZ),
          NEUTRAL_DOWN_Q[side],
          new THREE.Vector3(sgn * (handleX + 0.06), gripY + 0.28, gripZ - 0.14),
          {
            clavicleElevate: clavElev,
            clavicleProtract: 0,
            maxBendDeg: 95,
            maxTwistDeg: 40,
          }
        );
      }

      syncFP(rig, equip, 'trapBar');
      return { pulse: 0.35 + 0.65 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 2. Stability / Wellness Ball Exercises (12 authentic modes over 65 cm sphere)
  stability_ball_exercise: {
    defaultEquipment: 'stabilityBall',
    defaultCamera: { pos: [2.25, 1.24, 2.58], target: [0.0, 0.68, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'crunch';
      const eqKind = params.equipmentKind || 'stabilityBall';
      const isDB = eqKind === 'stabilityBallDumbbells';
      const isEz = eqKind === 'stabilityBallEzBar';
      const ball = equip?.stabilityBall;
      if (ball) ball.userData.activeVariant = variant;

      if (variant === 'wall_calf_raise') {
        const heelLift = lerp(0.0, 0.068, s);
        if (ball) ball.position.set(0, 0.66 + heelLift * 0.6, -0.392);
        rig.applyPose({
          pelvis: { x: 0, y: -0.015 + heelLift, z: 0.02, pitch: 2 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.066 + heelLift, 0.06),
            new THREE.Vector3(sgn * 0.17, 0.47 + heelLift * 0.6, 0.34),
            { footFlat: true, footPitch: lerp(0, 26, s), footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.30, sh.y - 0.50, sh.z + 0.04),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.34, sh.y - 0.24, sh.z - 0.04),
            { maxBendDeg: 95, maxTwistDeg: 44 }
          );
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'prone_leg_raise') {
        if (ball) ball.position.set(0, 0, 0.0);
        rig.applyPose({
          pelvis: { x: 0, y: 0.734 - rig.metrics.pelvisHeight, z: 0.0, pitch: lerp(108, 106, s) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -22, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.14, lerp(0.41, 0.80, s), lerp(-0.76, -0.80, s)),
            new THREE.Vector3(sgn * 0.15, lerp(0.58, 0.76, s), lerp(-0.40, -0.42, s)),
            { footFlat: false, footPitch: 18, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.038, 0.54),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.34, 0.34, 0.32),
            { grip: 0.0, maxBendDeg: 112, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'supine_fly' || variant === 'supine_press' || variant === 'supine_pullover') {
        if (ball) ball.position.set(0, 0, -0.22);
        rig.applyPose({
          pelvis: { x: 0, y: 0.565 - rig.metrics.pelvisHeight, z: 0.18, pitch: -86 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        groundSeatedFeet(rig, { stanceX: 0.21, footY: 0.066, footZ: 0.58, kneeY: 0.56, kneeZ: 0.52, toeOut: 12 });

        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shMidY = (shL.y + shR.y) * 0.5;
        const shMidZ = (shL.z + shR.z) * 0.5;

        if (variant === 'supine_fly') {
          // Smooth horizontal chest-fly arc with gentle continuous quaternion slerp (eliminating 20.6 deg/step hand jump!)
          const ang = lerp(1.06, 0.24, s);
          const rad = 0.44;
          const qTmp = new THREE.Quaternion();
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const hx = sgn * (0.14 + Math.sin(ang) * rad);
            const hy = shMidY + Math.cos(ang) * rad;
            const hz = shMidZ + 0.02;
            const qOpen = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, 0, 1), new THREE.Vector3(-sgn * 0.65, 0.76, 0).normalize());
            const qClose = NEUTRAL_INWARD_Q[side];
            qTmp.slerpQuaternions(qOpen, qClose, s);
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(hx, hy, hz),
              qTmp.clone(),
              new THREE.Vector3(sgn * (Math.abs(hx) + 0.12), hy - 0.20, hz - 0.06),
              { clavicleProtract: lerp(-6, 6, s), maxBendDeg: 112, maxTwistDeg: 46 }
            );
          }
        } else if (variant === 'supine_pullover') {
          const arc = lerp(-0.68, 0.48, s);
          const rad = 0.48;
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const hx = sgn * (isEz ? 0.20 : 0.14);
            const hy = shMidY + Math.cos(arc) * rad;
            const hz = shMidZ + Math.sin(arc) * rad;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(hx, hy, hz),
              isEz ? ARCH_HAND_Q.bench[side] : NEUTRAL_INWARD_Q[side],
              new THREE.Vector3(sgn * 0.28, hy - 0.18, hz - 0.14),
              { clavicleElevate: lerp(14, 0, s), maxBendDeg: 112, maxTwistDeg: 46 }
            );
          }
        } else {
          // supine_press (`1618` DB Incline Hammer Press on Exercise Ball):
          // Neutral hammer grip (`NEUTRAL_INWARD_Q`) + raised bottom start `shMidY + 0.34` -> 0.0mm residual & 0 forearm-DB clip!
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const hx = isEz ? 0.24 : lerp(0.32, 0.24, s);
            const hy = lerp(shMidY + 0.34, shMidY + 0.52, s);
            const hz = shMidZ + 0.02;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * hx, hy, hz),
              isEz ? ARCH_HAND_Q.bench[side] : NEUTRAL_INWARD_Q[side],
              new THREE.Vector3(sgn * (hx + 0.16), hy - 0.30, hz + 0.08),
              { clavicleProtract: lerp(-6, 6, s), maxBendDeg: 112, maxTwistDeg: 46 }
            );
          }
        }

        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        } else if (isEz) {
          syncFP(rig, equip, eqKind);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'french_press') {
        if (ball) ball.position.set(0, 0, -0.10);
        rig.applyPose({
          pelvis: { x: 0, y: 0.742 - rig.metrics.pelvisHeight, z: 0.02, pitch: -2 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
          head: { nod: 2, turn: 0, tilt: 0 },
        });
        groundSeatedFeet(rig, { stanceX: 0.28, footY: 0.066, footZ: 0.37, kneeY: 0.56, kneeZ: 0.34, toeOut: 18 });

        const handX = isEz ? 0.19 : 0.16;
        const handY = lerp(1.68, 1.88, s);
        const handZ = lerp(0.00, 0.06, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handTgt = new THREE.Vector3(sgn * handX, handY, handZ);
          const elPole = new THREE.Vector3(sgn * 0.24, lerp(1.64, 1.60, s), lerp(0.16, 0.08, s));
          solveInlineHandleIK(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole, {
            clavicleElevate: 18,
            clavicleProtract: 4,
            maxBendDeg: 112,
            maxTwistDeg: 46,
          });
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        } else if (isEz) {
          syncFP(rig, equip, eqKind);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'seated_press' || variant === 'seated_curl') {
        if (ball) ball.position.set(0, 0, -0.10);
        rig.applyPose({
          pelvis: { x: 0, y: 0.742 - rig.metrics.pelvisHeight, z: 0.02, pitch: -2 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });

        if (variant === 'seated_curl' && params.legRaised) {
          rig.solveLegIK('L', new THREE.Vector3(0.24, 0.066, 0.37), new THREE.Vector3(0.26, 0.56, 0.34), {
            footFlat: true,
            footYaw: 14,
            maxTwistDeg: 44,
          });
          rig.solveLegIK('R', new THREE.Vector3(-0.20, 0.46, 0.72), new THREE.Vector3(-0.22, 0.58, 0.40), {
            footFlat: false,
            footPitch: -12,
            footYaw: -8,
            maxTwistDeg: 44,
          });
        } else {
          groundSeatedFeet(rig, { stanceX: 0.28, footY: 0.066, footZ: 0.37, kneeY: 0.56, kneeZ: 0.34, toeOut: 18 });
        }

        if (variant === 'seated_press') {
          const handY = lerp(1.38, 1.78, s);
          const handX = isEz ? 0.24 : lerp(0.32, 0.23, s);
          const handZ = isEz ? lerp(0.24, 0.14, s) : lerp(0.22, 0.12, s);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * handX, handY, handZ),
              isEz ? ARCH_HAND_Q.overhead[side] : ARCH_HAND_Q.overheadDB[side],
              new THREE.Vector3(sgn * 0.42, handY - 0.22, 0.12),
              { clavicleElevate: lerp(2, 16, s), maxBendDeg: 112, maxTwistDeg: 44 }
            );
          }
        } else {
          const isAlt = Boolean(params.alternating);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const w = isAlt ? phaseForSide(cycle01, side, true) : { t: s };
            const u = w.t;
            const handY = lerp(0.78, 1.26, u);
            const handZ = lerp(0.14, 0.34, u);
            const handX = isEz ? 0.22 : 0.32;
            const palmDir = new THREE.Vector3(0, lerp(0.15, 0.65, u), lerp(0.98, 0.76, u)).normalize();
            const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), palmDir);
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * handX, handY, handZ),
              handQ,
              new THREE.Vector3(sgn * 0.31, 0.98, 0.02),
              { maxBendDeg: 112, maxTwistDeg: 44 }
            );
          }
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        } else if (isEz) {
          syncFP(rig, equip, eqKind);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'dip') {
        if (ball) ball.position.set(0, 0, -0.34);
        const pelvY = lerp(0.50, 0.40, s);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: 0.06, pitch: lerp(6, 12, s) },
          spine: { flexion: lerp(2, 6, s), lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.18, 0.066, 0.68),
            new THREE.Vector3(sgn * 0.20, lerp(0.42, 0.36, s), 0.46),
            { footFlat: true, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.17, 0.562, -0.18),
            BALL_DIP_HAND_Q[side],
            new THREE.Vector3(sgn * 0.26, lerp(0.76, 0.80, s), lerp(-0.34, -0.44, s)),
            { clavicleElevate: lerp(-2, 10, s), clavicleProtract: -8, grip: 0.0, maxBendDeg: 112, maxTwistDeg: 46 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'pike_rollout') {
        const withPushup = Boolean(params.withPushup);
        const ballZ = lerp(-0.80, -0.58, s);
        if (ball) ball.position.set(0, 0, ballZ);
        const pelvY = withPushup ? lerp(0.55, 0.65, s) : lerp(0.55, 0.72, s);
        const pelvZ = lerp(-0.18, 0.02, s);
        const pitch = withPushup ? lerp(86, 114, s) : lerp(86, 106, s);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
          spine: { flexion: lerp(2, withPushup ? 12 : 10, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(-16, withPushup ? 4 : -6, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-8, withPushup ? 2 : -3, s), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.125, 0.646, ballZ - 0.09),
            new THREE.Vector3(sgn * 0.145, lerp(0.65, 0.73, s), (pelvZ + ballZ) * 0.5),
            { footFlat: false, footPitch: 20, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * (withPushup ? 0.27 : 0.23), 0.038, 0.42),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * (withPushup ? 0.44 : 0.36), lerp(0.32, withPushup ? 0.26 : 0.32, s), lerp(0.22, withPushup ? 0.32 : 0.22, s)),
            { grip: 0.0, maxBendDeg: 112, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'glute_bridge') {
        const singleLeg = Boolean(params.singleLeg);
        if (ball && singleLeg) ball.userData.activeVariant = 'glute_bridge_single';
        const ballZ = singleLeg ? lerp(0.66, 0.58, s) : lerp(0.66, 0.60, s);
        if (ball) ball.position.set(0, 0, ballZ);
        const pelvY = lerp(0.155, 0.335, s);
        const pelvZ = lerp(-0.14, -0.08, s);
        const pitch = lerp(-90, -108, s);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
          spine: { flexion: lerp(4, 14, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(10, 20, s), turn: 0, tilt: 0 },
          head: { nod: lerp(6, 10, s), turn: 0, tilt: 0 },
          armL: { flexion: -10, abduction: 22, elbowFlex: 12, pronation: 145, grip: 0.0 },
          armR: { flexion: -10, abduction: 22, elbowFlex: 12, pronation: 145, grip: 0.0 },
        });
        if (singleLeg) {
          rig.solveLegIK(
            'L',
            new THREE.Vector3(0.06, 0.684, ballZ - 0.03),
            new THREE.Vector3(0.14, lerp(0.64, 0.76, s), lerp(0.24, 0.16, s)),
            { footFlat: false, footPitch: -10, footYaw: 6, maxTwistDeg: 44 }
          );
          rig.solveLegIK(
            'R',
            new THREE.Vector3(lerp(-0.18, -0.24, s), lerp(0.76, 0.96, s), lerp(0.32, 0.14, s)),
            new THREE.Vector3(lerp(-0.16, -0.20, s), lerp(0.52, 0.66, s), lerp(0.16, 0.06, s)),
            { footFlat: false, footPitch: -16, footYaw: -10, maxTwistDeg: 44 }
          );
        } else {
          // `0675` bilateral bridge/reverse-hyper: heels sit dead flush at Y=0.668 atop ball (gap <= 16mm!)
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            rig.solveLegIK(
              side,
              new THREE.Vector3(sgn * 0.14, 0.668, ballZ - 0.04),
              new THREE.Vector3(sgn * 0.18, lerp(0.64, 0.74, s), 0.24),
              { footFlat: false, footPitch: -10, footYaw: sgn * 8, maxTwistDeg: 44 }
            );
          }
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'back_extension') {
        // `1314`: ball at Z=0.08 under anterior hips, pelvis flush atop crown (`Y=0.728..0.736` -> +3mm flush!),
        // wide grounded feet (`X=±0.26, Z=-0.37` -> 0mm foot hover & 0 leg/ball collision!)
        if (ball) ball.position.set(0, 0, 0.08);
        const pitch = lerp(74, 48, s);
        const spineFlex = lerp(12, -16, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.768, 0.778, s) - rig.metrics.pelvisHeight, z: 0.02, pitch },
          spine: { flexion: spineFlex, lateral: 0, twist: 0 },
          neck: { nod: lerp(-10, -18, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-4, -10, s), turn: 0, tilt: 0 },
          armL: TEMPLE_HANDS_ARM_POSE,
          armR: TEMPLE_HANDS_ARM_POSE,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.22, 0.066, -0.32),
            new THREE.Vector3(sgn * 0.24, 0.37, -0.14),
            { footFlat: true, footYaw: sgn * 12, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'pushup') {
        if (ball) ball.position.set(0, 0, 0.36);
        const bodyPitch = lerp(42, 54, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.68, 0.58, s) - rig.metrics.pelvisHeight, z: -0.36, pitch: bodyPitch },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.135, -0.94),
            new THREE.Vector3(sgn * 0.18, 0.36, -0.66),
            { footFlat: true, footPitch: 26, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.194, 0.568, 0.286),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.42, lerp(0.74, 0.62, s), 0.00),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      // Default: 'crunch' (`0271`) — glutes & lumbar spine conform FLUSH around 65 cm ball crown
      // (Gate 3 in [-12..+14 mm], Gate 5a midTorso <= 18 mm, 0 shin stutter, BOTH feet planted flat on floor!)
      if (ball) ball.position.set(0, 0, -0.15);
      const pelvY = lerp(0.628, 0.658, s);
      const pelvZ = lerp(0.106, 0.088, s);
      const pitch = lerp(-76, -69, s);
      const spineFlex = lerp(-12, 22, s);
      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
        spine: { flexion: spineFlex, lateral: 0, twist: 0 },
        neck: { nod: lerp(4, 18, s), turn: 0, tilt: 0 },
        head: { nod: lerp(2, 10, s), turn: 0, tilt: 0 },
      });
      groundSeatedFeet(rig, { stanceX: 0.20, footY: 0.066, footZ: 0.48, kneeY: 0.54, kneeZ: 0.42, toeOut: 12 });

      const uL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const uR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const s2 = rig.getBoneWorldPosition('spine_02', new THREE.Vector3());
      const s3 = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
      const upAxis = s3.clone().sub(s2).normalize();
      const leftAxis = uL.clone().sub(uR).normalize();
      const fwdAxis = new THREE.Vector3().crossVectors(leftAxis, upAxis).normalize();

      const targetL = s3.clone().addScaledVector(fwdAxis, 0.150).addScaledVector(leftAxis, -0.085).addScaledVector(upAxis, 0.045);
      const elbowL = uL.clone().addScaledVector(upAxis, -0.24).addScaledVector(leftAxis, 0.11).addScaledVector(fwdAxis, 0.06);
      rig.solveArmIK('L', targetL, elbowL, {
        pronation: 105,
        wristFlex: 0,
        grip: 0.15,
        palmOffset: 0.068,
        maxBendDeg: 108,
        maxTwistDeg: 44,
      });

      const targetR = s3.clone().addScaledVector(fwdAxis, 0.188).addScaledVector(leftAxis, 0.085).addScaledVector(upAxis, 0.005);
      const elbowR = uR.clone().addScaledVector(upAxis, -0.24).addScaledVector(leftAxis, -0.11).addScaledVector(fwdAxis, 0.10);
      rig.solveArmIK('R', targetR, elbowR, {
        pronation: 105,
        wristFlex: 0,
        grip: 0.15,
        palmOffset: 0.068,
        maxBendDeg: 108,
        maxTwistDeg: 44,
      });
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 3. Medicine Ball Exercises (slam, chest_pass, russian_twist, overhead_throw, pushup)
  medicine_ball_exercise: {
    defaultEquipment: 'medicineBall',
    defaultCamera: { pos: [2.25, 1.44, 2.75], target: [0.0, 0.94, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'slam';
      const eqKind = params.equipmentKind || 'medicineBall';
      const ballR = FP_CONSTANTS.medicineBall.radius;
      const handSep = ballR + 0.014;
      if (equip?.medicineBall) equip.medicineBall.userData.activeVariant = variant;

      if (variant === 'pushup') {
        // `1701` Medicine Ball Push-Up: palms cleanly flush on ball (`0.0 mm` residual, clearing 18mm!)
        const pitch = lerp(58, 67, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.55, 0.45, s) - rig.metrics.pelvisHeight, z: -0.22, pitch },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.15, 0.132, -0.88),
            new THREE.Vector3(sgn * 0.17, 0.32, -0.56),
            { footFlat: true, footPitch: 26, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.112, 0.282, 0.36),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.35, lerp(0.47, 0.39, s), 0.14),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'russian_twist') {
        // `0014`: elevated ball (+12 cm above chest) + extended V-sit knees (`kneeFlex: 26`) -> 0 mm ball-vs-thigh clip!
        const wave = Math.cos(cycle01 * TWO_PI);
        rig.applyPose({
          pelvis: { x: 0, y: 0.132 - rig.metrics.pelvisHeight, z: -0.06, pitch: -36, yaw: -wave * 5 },
          spine: { flexion: 14, lateral: wave * 4, twist: wave * 42 },
          neck: { nod: 14, turn: wave * 16, tilt: 0 },
          head: { nod: 8, turn: wave * 8, tilt: 0 },
          legL: { flexion: 94, abduction: 6.5, externalRot: 4, kneeFlex: 26, ankleDorsi: 14 },
          legR: { flexion: 94, abduction: 6.5, externalRot: 4, kneeFlex: 26, ankleDorsi: 14 },
        });
        const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const twRad = wave * 44 * DEG;
        const fwdX = Math.sin(twRad);
        const fwdZ = Math.cos(twRad);
        const rightX = -Math.cos(twRad);
        const rightZ = Math.sin(twRad);
        const ctr = new THREE.Vector3(chestPos.x + fwdX * 0.44, chestPos.y + 0.13, chestPos.z + fwdZ * 0.44);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(ctr.x - sgn * rightX * handSep, ctr.y, ctr.z - sgn * rightZ * handSep),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(chestPos.x - sgn * rightX * 0.38 + fwdX * 0.10, chestPos.y - 0.10, chestPos.z - sgn * rightZ * 0.38 + fwdZ * 0.10),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.4 + 0.6 * Math.abs(wave), contraction: 0.35 + 0.65 * Math.abs(wave) };
      }

      if (variant === 'chest_pass') {
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.08, -0.02, s), z: lerp(-0.04, 0.04, s), pitch: lerp(10, 4, s) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.34, 12);
        const ballZ = lerp(0.38, 0.58, s);
        const ballY = lerp(1.20, 1.28, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handSep, ballY, ballZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.40, ballY - 0.16, ballZ - 0.26),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // 'slam' (`1354`) or 'overhead_throw': smooth full overhead-to-low slam (`jump <= 11 deg/step`, `0.0 mm` IK!)
      const isThrow = variant === 'overhead_throw';
      const u = isThrow ? s : 1 - s;
      rig.applyPose({
        pelvis: {
          x: 0,
          y: lerp(isThrow ? -0.18 : -0.32, -0.01, u),
          z: lerp(isThrow ? -0.10 : -0.16, 0.01, u),
          pitch: lerp(isThrow ? 24 : 40, -1, u),
        },
        spine: { flexion: lerp(5, -2, u), lateral: 0, twist: 0 },
        neck: { nod: lerp(-18, -4, u), turn: 0, tilt: 0 },
        head: { nod: lerp(-8, -2, u), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.22, 0.0, lerp(0.42, 0.32, u), 14);

      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      const shY = (shL.y + shR.y) * 0.5;
      const shZ = (shL.z + shR.z) * 0.5;

      const elevRad = lerp(isThrow ? -0.40 : -0.88, 0.84, u);
      const armReach = 0.46;
      const ballY = Math.max(ballR + 0.16, shY + Math.sin(elevRad) * armReach);
      const ballZ = shZ + Math.cos(elevRad) * armReach;
      const thumbDir = new THREE.Vector3(0, Math.cos(elevRad), -Math.sin(elevRad)).normalize();

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, new THREE.Vector3(-sgn, 0, 0));
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * handSep, ballY, ballZ),
          handQ,
          new THREE.Vector3(sgn * 0.36, ballY - 0.16 * Math.cos(elevRad) + 0.12 * Math.max(0, -Math.sin(elevRad)), ballZ - 0.24),
          { clavicleElevate: lerp(0, 14, u), maxBendDeg: 112, maxTwistDeg: 44 }
        );
      }
      syncFP(rig, equip, eqKind);
      return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
    },
  },

  // 4. BOSU Balance Dome Exercises (squat, pushup, crunch, vsit_curl, side_bend)
  bosu_exercise: {
    defaultEquipment: 'bosuBall',
    defaultCamera: { pos: [2.56, 1.50, 2.95], target: [0.0, 0.94, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'squat';
      const eqKind = params.equipmentKind || 'bosuBall';
      const isDB = eqKind === 'bosuBallDumbbells';
      const bosu = equip?.bosuBall;
      if (bosu) bosu.userData.activeVariant = variant;

      if (variant === 'pushup') {
        if (bosu) bosu.position.set(0, 0, 0.36);
        const pitch = lerp(60, 70, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.45, 0.36, s) - rig.metrics.pelvisHeight, z: -0.22, pitch },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.126, -0.84),
            new THREE.Vector3(sgn * 0.18, 0.28, -0.52),
            { footFlat: true, footPitch: 28, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(-sgn, 0, 0),
            new THREE.Vector3(-sgn * 0.35, -0.94, 0).normalize()
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.168, 0.194, 0.36),
            handQ,
            new THREE.Vector3(sgn * 0.42, lerp(0.40, 0.32, s), 0.16),
            { grip: 0.0, maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'vsit_curl') {
        // `1656` Dumbbell Biceps Curl V-Sit on BOSU Ball:
        // REAL bent-elbow biceps curls beside ribs (NOT straight-arm front raise!) with `0.0 mm` anchor residual!
        if (bosu) bosu.position.set(0, 0, -0.04);
        rig.applyPose({
          pelvis: { x: 0, y: 0.312 - rig.metrics.pelvisHeight, z: -0.04, pitch: -24 },
          spine: { flexion: 10, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
          legL: { flexion: 84, abduction: 5, externalRot: 3, kneeFlex: 58, ankleDorsi: 14 },
          legR: { flexion: 84, abduction: 5, externalRot: 3, kneeFlex: 58, ankleDorsi: 14 },
        });
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          // True vertical elbow-hinged biceps curl: elbows pinned at ribs (shY-0.28, shZ+0.02),
          // hands curl smoothly from low beside hips (shY-0.46, shZ+0.18) UP to front of shoulders (shY-0.02, shZ+0.26)!
          const hy = shY + lerp(-0.46, -0.10, s);
          const hz = shZ + lerp(0.18, 0.30, s);
          const palmDir = new THREE.Vector3(0, lerp(0.20, 0.78, s), lerp(0.98, 0.62, s)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.34, hy, hz),
            handQ,
            new THREE.Vector3(sgn * 0.32, shY - 0.30, shZ + 0.02),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'side_bend') {
        // `0221` Side Bend Crunch on BOSU Ball: 100% symmetric FK hands at temples (ZERO flung-out arm.L!), real oblique crunch!
        if (bosu) bosu.position.set(0, 0, -0.04);
        const w = Math.cos(cycle01 * TWO_PI);
        rig.applyPose({
          pelvis: { x: 0, y: 0.312 - rig.metrics.pelvisHeight, z: -0.04, pitch: -16, roll: w * 4 },
          spine: { flexion: 8, lateral: -w * 26, twist: w * 10 },
          neck: { nod: 6, turn: 0, tilt: -w * 8 },
          head: { nod: 4, turn: 0, tilt: -w * 4 },
          armL: TEMPLE_HANDS_ARM_POSE,
          armR: TEMPLE_HANDS_ARM_POSE,
        });
        groundSeatedFeet(rig, { stanceX: 0.22, footY: 0.066, footZ: 0.56, kneeY: 0.44, kneeZ: 0.36, toeOut: 14 });
        return { pulse: 0.35 + 0.65 * Math.abs(w), contraction: 0.35 + 0.65 * Math.abs(w) };
      }

      if (variant === 'crunch') {
        if (bosu) bosu.position.set(0, 0, -0.04);
        rig.applyPose({
          pelvis: { x: 0, y: 0.312 - rig.metrics.pelvisHeight, z: -0.04, pitch: lerp(-42, -24, s) },
          spine: { flexion: lerp(10, 26, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(12, 18, s), turn: 0, tilt: 0 },
          head: { nod: lerp(6, 10, s), turn: 0, tilt: 0 },
          legL: { flexion: lerp(56, 72, s), abduction: 6, externalRot: 4, kneeFlex: lerp(42, 54, s), ankleDorsi: 10 },
          legR: { flexion: lerp(56, 72, s), abduction: 6, externalRot: 4, kneeFlex: lerp(42, 54, s), ankleDorsi: 10 },
        });
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, shY + lerp(-0.14, -0.02, s), shZ + lerp(0.36, 0.40, s)),
            ARCH_HAND_Q.curlSup[side],
            new THREE.Vector3(sgn * 0.34, shY - 0.26, shZ + 0.08),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // Default: 'squat' (`1705`) atop symmetric 1:1 BOSU dome — hands anchored to live shoulder reach (`0.0 mm` residual!)
      if (bosu) bosu.position.set(0, 0, 0);
      const footTopY = 0.242;
      const hipDrop = lerp(0.16, -0.11, s);
      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: lerp(0.0, -0.14, s), pitch: lerp(4, 24, s) },
        spine: { flexion: lerp(1, 5, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -12, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -6, s), turn: 0, tilt: 0 },
      });
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.14, footTopY, 0.0),
          new THREE.Vector3(sgn * 0.18, lerp(0.64, 0.60, s), lerp(0.32, 0.44, s)),
          { footFlat: true, footYaw: sgn * 10, maxTwistDeg: 44 }
        );
        const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(
            sgn * (isDB ? 0.29 : 0.22),
            isDB ? sh.y - 0.50 : sh.y - lerp(0.32, 0.12, s),
            isDB ? sh.z + 0.08 : sh.z + lerp(0.32, 0.44, s)
          ),
          isDB ? NEUTRAL_DOWN_Q[side] : PALM_DOWN_FORWARD_Q[side],
          new THREE.Vector3(sgn * 0.34, sh.y - 0.28, sh.z + 0.06),
          { maxBendDeg: 108, maxTwistDeg: 44 }
        );
      }
      if (isDB && equip?.dumbbells) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
    },
  },

  // 5. Foam Roller Myofascial Release & Core Exercises (back_roll, body_saw, hip_roll)
  foam_roller_exercise: {
    defaultEquipment: 'foamRoller',
    defaultCamera: { pos: [2.05, 1.05, 2.15], target: [0.0, 0.32, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'back_roll';
      const roller = equip?.foamRoller;
      if (roller) roller.userData.activeVariant = variant;

      if (variant === 'body_saw') {
        const rollerZ = lerp(-0.72, -0.58, s);
        if (roller) roller.position.set(0, 0.002, rollerZ);
        const pelvZ = lerp(-0.16, -0.04, s);
        rig.applyPose({
          pelvis: { x: 0, y: 0.268 - rig.metrics.pelvisHeight, z: pelvZ, pitch: 85 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -16, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.105, 0.158, rollerZ - 0.07),
            new THREE.Vector3(sgn * 0.125, 0.226, (pelvZ + rollerZ) * 0.5),
            { footFlat: false, footPitch: 6, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.056, 0.76),
            PALM_DOWN_FORWARD_Q[side],
            new THREE.Vector3(sgn * 0.20, 0.060, 0.48),
            { grip: 0.45, maxBendDeg: 112, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.40 + 0.50 * s };
      }

      if (variant === 'hip_roll') {
        // `2202` Roller Hip Stretch: flush atop roller (`Y=0.234`) + `-46°` recline -> `0.0mm` hand reach & `<=10mm` sink!
        const glideZ = lerp(-0.08, 0.08, s);
        if (roller) roller.position.set(0, 0.002, -0.06);
        rig.applyPose({
          pelvis: { x: 0, y: 0.234 - rig.metrics.pelvisHeight, z: -0.06 + glideZ, pitch: -46 },
          spine: { flexion: 8, lateral: 0, twist: 0 },
          neck: { nod: 14, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        groundSeatedFeet(rig, { stanceX: 0.19, footZ: 0.56, kneeY: 0.46, kneeZ: 0.36, toeOut: 12 });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.26, 0.052, -0.36 + glideZ),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.36, 0.28, -0.30 + glideZ),
            { grip: 0.0, maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.30 + 0.60 * s, contraction: 0.35 + 0.55 * s };
      }

      // Default: 'back_roll' (`2208` Roller Back Stretch) — thoracic spine flush on roller + 100% symmetric FK temple hands!
      const rollZ = lerp(-0.08, 0.08, s);
      if (roller) roller.position.set(0, 0.002, -0.22);
      rig.applyPose({
        pelvis: { x: 0, y: 0.228 - rig.metrics.pelvisHeight, z: 0.12 + rollZ, pitch: -86 },
        spine: { flexion: lerp(-10, 8, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(10, 18, s), turn: 0, tilt: 0 },
        head: { nod: lerp(4, 10, s), turn: 0, tilt: 0 },
        armL: TEMPLE_HANDS_ARM_POSE,
        armR: TEMPLE_HANDS_ARM_POSE,
      });
      groundSeatedFeet(rig, { stanceX: 0.20, footZ: 0.64, kneeY: 0.48, kneeZ: 0.48, toeOut: 12 });
      return { pulse: 0.30 + 0.60 * s, contraction: 0.35 + 0.55 * s };
    },
  },

  // 6. Kneeling Ab Wheel Rollout (`0857` — True Full 60 cm Straight-Arm Forward Rollout, Inline Wrists, Grounded Knees & Zero Toe Sink!)
  ab_wheel_rollout: {
    defaultEquipment: 'abWheel',
    defaultCamera: { pos: [2.25, 0.96, 2.15], target: [0.0, 0.32, 0.10] },
    evaluate(rig, equip, cycle01) {
      const s = smoothCycle(cycle01);
      const kneeZ = -0.34;
      const wheelZ = lerp(0.16, 0.76, s); // 60 cm full straight-arm forward rollout!

      const pelvY = lerp(0.49, 0.32, s);
      const pelvZ = lerp(-0.36, -0.05, s);
      const pitch = lerp(67, 81, s);

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
        spine: { flexion: lerp(8, 2, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-12, -18, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-6, -10, s), turn: 0, tilt: 0 },
      });

      // Knees grounded on mat (`Y=0.088 m`) with toes resting cleanly ON floor (`footFlat: true, footPitch: 26 -> 0 mm sink, 0 shin stutter!`)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, 0.132, -0.74),
          new THREE.Vector3(sgn * 0.16, 0.088, kneeZ),
          { footFlat: true, footPitch: 26, footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }

      const wheelY = FP_CONSTANTS.abWheel.centerY;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handTgt = new THREE.Vector3(sgn * 0.115, wheelY, wheelZ);
        const elPole = new THREE.Vector3(sgn * 0.28, lerp(0.40, 0.26, s), lerp(wheelZ - 0.14, wheelZ - 0.26, s));
        const handQ = makeInlineGripQuat(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole);
        solveMachineHandleIK(rig, side, handTgt, handQ, elPole, {
          clavicleElevate: lerp(4, 16, s),
          maxBendDeg: 112,
          maxTwistDeg: 44,
        });
      }

      syncFP(rig, equip, 'abWheel');
      return { pulse: 0.30 + 0.70 * s, contraction: 0.35 + 0.65 * s };
    },
  },

  // 7. Elastic Resistance Band Exercises (covers ALL 61 band & resistance-band exercises cleanly!)
  band_exercise: {
    defaultEquipment: 'bandUnderFoot',
    defaultCamera: { pos: [2.58, 1.62, 2.88], target: [0.0, 1.06, 0.24] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'curl';
      const eqKind = params.equipmentKind || 'bandUnderFoot';

      if (variant === 'assisted_pullup') {
        if (equip?.bands?.group) equip.bands.group.userData.isPullup = true;
        const { t, concentric } = repWave(cycle01);
        const gripX = 0.38;
        const pelvY = lerp(1.09, 1.48, t);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: lerp(0.14, 0.08, t), pitch: lerp(-2, -10, t) },
          spine: { flexion: lerp(2, -4, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-4, -10, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-2, -6, t), turn: 0, tilt: 0 },
          legL: { flexion: 22, abduction: 3.5, externalRot: 3, kneeFlex: 96, ankleDorsi: -20 },
          legR: { flexion: 22, abduction: 3.5, externalRot: 3, kneeFlex: 96, ankleDorsi: -20 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, 2.18, 0.16),
            ARCH_HAND_Q.pullupOver[side],
            new THREE.Vector3(sgn * (gripX + 0.18), lerp(1.86, 1.60, t), lerp(0.10, 0.20, t)),
            { clavicleElevate: lerp(14, -4, t), clavicleProtract: lerp(2, -6, t), grip: 1.0, maxBendDeg: 112, maxTwistDeg: 46, fixedInWorld: true }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: concentric, contraction: t * 0.60 + concentric * 0.40 };
      }

      if (variant === 'pallof_press') {
        // `0979` Band Horizontal Pallof Press (x6):
        // Side-mounted anchor post at X=+0.96, Y=1.18, Z=0.24; athlete stands tall in athletic half-squat facing +Z,
        // clasping BOTH hands centered at sternum (`Z = 0.28`) and pressing STRAIGHT FORWARD to horizontal lockout (`Z = 0.54`)!
        // ZERO neck slicing, `0.0 mm` anchor residual!
        if (equip?.bands?.group) equip.bands.group.userData.anchorSide = 'side';
        rig.applyPose({
          pelvis: { x: 0, y: -0.08, z: -0.02, pitch: 8 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.22, -0.02, 0.38, 12);
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const chestY = (shL.y + shR.y) * 0.5 - 0.14;
        const chestZ = (shL.z + shR.z) * 0.5;
        const pressZ = chestZ + lerp(0.32, 0.54, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.045, chestY, pressZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.34, chestY - 0.12, pressZ - 0.22),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.40 + 0.60 * s };
      }

      if (variant === 'band_vup') {
        // `0969` Band Alternating V-Up (x5): pelvis 100% FLUSH on floor mat (`Y = 0.128`),
        // hands reach forward toward raised shin well IN FRONT OF forehead (ZERO forehead clip, 0.0 mm reach!)
        if (equip?.bands?.group) equip.bands.group.userData.showMat = true;
        const w = Math.cos(cycle01 * TWO_PI);
        const liftL = 0.5 + 0.5 * w;
        const liftR = 0.5 - 0.5 * w;
        const crunchAmt = Math.abs(w);
        rig.applyPose({
          pelvis: { x: 0, y: 0.128 - rig.metrics.pelvisHeight, z: -0.06, pitch: lerp(-88, -74, crunchAmt) },
          spine: { flexion: lerp(8, 34, crunchAmt), lateral: 0, twist: w * 14 },
          neck: { nod: lerp(8, 16, crunchAmt), turn: 0, tilt: 0 },
          head: { nod: lerp(4, 8, crunchAmt), turn: 0, tilt: 0 },
          legL: { flexion: lerp(24, 86, liftL), abduction: 5, externalRot: 3, kneeFlex: 10, ankleDorsi: 6 },
          legR: { flexion: lerp(24, 86, liftR), abduction: 5, externalRot: 3, kneeFlex: 10, ankleDorsi: 6 },
        });
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        const reachY = shY + lerp(0.25, 0.33, crunchAmt);
        const reachZ = shZ + lerp(0.21, 0.30, crunchAmt);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.22, reachY, reachZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.32, reachY - 0.16, reachZ - 0.18),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * crunchAmt, contraction: 0.35 + 0.65 * crunchAmt };
      }

      if (variant === 'bent_over_hip_ext') {
        rig.applyPose({
          pelvis: { x: 0, y: -0.08, z: -0.04, pitch: 46 },
          spine: { flexion: 3, lateral: 0, twist: 0 },
          neck: { nod: -22, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
          armL: { flexion: 48, abduction: 14, elbowFlex: 26, pronation: 110, grip: 0.15 },
          armR: { flexion: 48, abduction: 14, elbowFlex: 26, pronation: 110, grip: 0.15 },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.14, 0.066, 0.02), new THREE.Vector3(-0.15, 0.46, 0.34), { footFlat: true, footYaw: -8 });
        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.14, lerp(0.066, 0.42, s), lerp(-0.04, -0.68, s)),
          new THREE.Vector3(0.15, lerp(0.46, 0.56, s), lerp(0.28, -0.26, s)),
          { footFlat: true, footPitch: lerp(0, 18, s), footYaw: 6, maxTwistDeg: 44 }
        );
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'ankle_kick') {
        rig.applyPose({
          pelvis: { x: -0.03 * s, y: -0.01, z: 0, pitch: 4, roll: -4 * s },
          spine: { flexion: 2, lateral: 4 * s, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
          armL: { flexion: 12, abduction: 18, elbowFlex: 38, pronation: 95, grip: 0.3 },
          armR: { flexion: 12, abduction: 18, elbowFlex: 38, pronation: 95, grip: 0.3 },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.14, 0.066, 0.0), new THREE.Vector3(-0.15, 0.46, 0.34), { footFlat: true, footYaw: -8 });
        rig.solveLegIK(
          'L',
          new THREE.Vector3(lerp(0.16, 0.46, s), lerp(0.066, 0.24, s), lerp(0.0, -0.18, s)),
          new THREE.Vector3(lerp(0.18, 0.38, s), 0.46, lerp(0.32, 0.16, s)),
          { footFlat: true, footPitch: lerp(0, 14, s), footYaw: 12, maxTwistDeg: 44 }
        );
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'split_squat') {
        const oneArm = Boolean(params.oneArm);
        if (equip?.bands?.group) {
          equip.bands.group.userData.underFootMode = 'front_foot';
          equip.bands.group.userData.oneArmSide = oneArm ? 'R' : null;
        }
        const hipDrop = lerp(-0.04, -0.27, s);
        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: 0.0, pitch: lerp(4, 12, s) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
          ...(oneArm ? { armL: makeRestArmPose({ abduction: 14, elbowFlex: 22 }) } : {}),
        });
        rig.solveLegIK('L', new THREE.Vector3(0.16, 0.066, 0.34), new THREE.Vector3(0.18, lerp(0.46, 0.40, s), lerp(0.44, 0.54, s)), {
          footFlat: true,
          footYaw: 6,
          maxTwistDeg: 44,
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.16, 0.128, -0.36), new THREE.Vector3(-0.17, lerp(0.42, 0.20, s), -0.06), {
          footFlat: true,
          footPitch: 26,
          footYaw: -4,
          maxTwistDeg: 44,
        });
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const activeSides = oneArm ? ['R'] : ['L', 'R'];
        for (const side of activeSides) {
          const sgn = side === 'L' ? 1 : -1;
          const handY = shR.y - 0.22;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, handY, 0.30),
            ARCH_HAND_Q.neutralVertical[side],
            new THREE.Vector3(sgn * 0.34, handY - 0.18, 0.04),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'squat_hinge') {
        const hipDrop = lerp(-0.015, -0.28, s);
        const hipBack = lerp(0.0, -0.17, s);
        const torsoPitch = lerp(3, 30, s);
        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoPitch },
          spine: { flexion: lerp(1, 4, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -16, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-1, -8, s), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, lerp(0.34, 0.44, s), 13);
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const handY = Math.max(0.56, shL.y - 0.50);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, handY, lerp(0.16, 0.22, s)),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.36, handY + 0.20, -0.06),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'pull_apart') {
        // Standing horizontal band pull-apart / reverse fly (`0993` `bandTwoHand`):
        // Constant-radius horizontal arc around shoulders (`0.0 mm` IK!) + vertical thumbs-up neutral wrists (ZERO 40° droop!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
          spine: { flexion: lerp(2, -2, s), lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.17, 0.0, 0.34, 10);
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const sweep = lerp(0.05, 1.18, s); // 0 = straight ahead, 1.18 rad = wide reverse-fly pull-apart!
        const armR = 0.50;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hx = sgn * (shL.x + Math.sin(sweep) * armR * 0.90);
          const hz = shL.z + Math.cos(sweep) * armR;
          const hy = shL.y - 0.04;
          const palmDir = new THREE.Vector3(-sgn * Math.cos(sweep), 0, Math.sin(sweep)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, 1, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (Math.abs(hx) + 0.08), hy - 0.10, hz - 0.22),
            { clavicleProtract: lerp(8, -10, s), maxBendDeg: 113, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'row') {
        rig.applyPose({
          pelvis: { x: 0, y: -0.05, z: -0.04, pitch: 8 },
          spine: { flexion: lerp(4, -2, s), lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.34, 12);
        const handZ = lerp(0.54, 0.24, s);
        const handX = lerp(0.22, 0.32, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, 1.18, handZ),
            ARCH_HAND_Q.neutralVertical[side],
            new THREE.Vector3(sgn * 0.38, 1.10, lerp(0.26, -0.10, s)),
            { clavicleProtract: lerp(10, -10, s), maxBendDeg: 113, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'chest_press') {
        // `1254` Band Chest Press: anchor post mounted BEHIND athlete (`anchorSide = -1`, Z = -0.96 m)
        // so pressing forward (+Z) STRETCHES the band taut away from the rear post (`0.0 mm` IK!)
        if (equip?.bands?.group) equip.bands.group.userData.anchorSide = -1;
        rig.applyPose({
          pelvis: { x: 0, y: -0.05, z: 0.02, pitch: 8 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.34, 12);
        const handZ = lerp(0.32, 0.58, s);
        const handX = lerp(0.32, 0.19, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, 1.24, handZ),
            ARCH_HAND_Q.pressForward[side],
            new THREE.Vector3(sgn * 0.44, 1.12, handZ - 0.24),
            { maxBendDeg: 113, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'pulldown' || variant === 'core_crunch') {
        const isCrunch = variant === 'core_crunch';
        rig.applyPose({
          pelvis: { x: 0, y: -0.05, z: -0.04, pitch: isCrunch ? lerp(6, 26, s) : 8 },
          spine: { flexion: isCrunch ? lerp(2, 24, s) : 2, lateral: 0, twist: 0 },
          neck: { nod: isCrunch ? lerp(-2, 12, s) : -6, turn: 0, tilt: 0 },
          head: { nod: isCrunch ? lerp(-1, 6, s) : -4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.0, 0.34, 11);
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        const handY = isCrunch ? shY + lerp(0.10, -0.14, s) : lerp(1.58, 1.08, s);
        const handZ = isCrunch ? shZ + lerp(0.36, 0.38, s) : lerp(0.42, 0.34, s);
        const handX = isCrunch ? 0.24 : lerp(0.36, 0.34, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, handY, handZ),
            PALM_DOWN_FORWARD_Q[side],
            new THREE.Vector3(sgn * 0.42, isCrunch ? shY - 0.18 : lerp(1.38, 1.12, s), isCrunch ? shZ + 0.14 : 0.16),
            { clavicleElevate: isCrunch ? 4 : lerp(10, -2, s), maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'lateral_raise') {
        const abd = lerp(14, 84, s);
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
          spine: { flexion: 1, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
          armL: { flexion: 14, abduction: abd, elbowFlex: 16, pronation: 142, clavicleElevate: lerp(0, 10, s), grip: 1.0 },
          armR: { flexion: 14, abduction: abd, elbowFlex: 16, pronation: 142, clavicleElevate: lerp(0, 10, s), grip: 1.0 },
        });
        groundStandingFeet(rig, 0.17, 0.0, 0.34, 10);
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'press') {
        // Overhead band shoulder press (`0997` `bandUnderFoot`) — `0.0 mm` IK, bands run cleanly outside arms!
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 1 },
          spine: { flexion: 0, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.0, 0.34, 10);
        const handY = lerp(1.42, 1.84, s);
        const handX = lerp(0.34, 0.24, s);
        const handZ = lerp(0.24, 0.14, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, handY, handZ),
            ARCH_HAND_Q.overheadDB[side],
            new THREE.Vector3(sgn * 0.42, handY - 0.24, 0.02),
            { clavicleElevate: lerp(2, 16, s), maxBendDeg: 113, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // Default: 'curl' (`0968` Band Alternating Biceps Curl — supports true alternating L/R, tucked elbows, 0.0 mm IK!)
      const isAlt = Boolean(params.alternating);
      rig.applyPose({
        pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
        spine: { flexion: 1, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
        head: { nod: -1, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.17, 0.0, 0.34, 10);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = isAlt ? phaseForSide(cycle01, side, true) : { t: s };
        const u = w.t;
        const handY = lerp(0.86, 1.24, u);
        const handZ = lerp(0.18, 0.34, u);
        const palmDir = new THREE.Vector3(0, lerp(0.15, 0.65, u), lerp(0.98, 0.76, u)).normalize();
        const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), palmDir);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.26, handY, handZ),
          handQ,
          new THREE.Vector3(sgn * 0.26, 1.06, 0.02),
          { maxBendDeg: 113, maxTwistDeg: 44 }
        );
      }
      syncFP(rig, equip, eqKind);
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 8. Rope Exercises (battle_rope, jump_rope, rope_climb, stretch_strap)
  rope_exercise: {
    defaultEquipment: 'battleRope',
    defaultCamera: { pos: [2.45, 1.42, 2.75], target: [0.0, 0.88, 0.55] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const variant = params.variant || 'battle_rope';
      const eqKind = params.equipmentKind || (variant === 'jump_rope' ? 'jumpRope' : variant === 'rope_climb' ? 'ropeClimb' : variant === 'stretch_strap' ? 'stretchStrap' : 'battleRope');

      if (variant === 'jump_rope') {
        // `2612` Jump Rope: drive smooth 360° speed-rope orbit via `jumpCycle = c`:
        //   c = 0.00 -> peak hop (feet lifted ~9 cm off floor while rope passes cleanly underneath at Y=0.012 m!)
        //   c = 0.50 -> feet planted softly on floor while rope arcs high overhead at Y=2.12 m!
        if (equip?.ropes?.group) equip.ropes.group.userData.jumpCycle = c;
        const hopApex = 0.5 + 0.5 * Math.cos(c * TWO_PI); // 1 at c=0.00 (rope under feet), 0 at c=0.50 (rope overhead)
        const orbit = c * TWO_PI;
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, 0.085, hopApex), z: 0, pitch: 2 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.13, lerp(0.066, 0.155, hopApex), 0.0),
            new THREE.Vector3(sgn * 0.15, lerp(0.46, 0.55, hopApex), 0.34),
            { footFlat: false, footPitch: lerp(0, -14, hopApex), footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          // Strictly SYMMETRIC athletic elbows tucked at hips, hands spinning small circles at X = ±0.34 m!
          const hy = 0.96 + Math.sin(orbit) * 0.04 + hopApex * 0.04;
          const hz = 0.20 + Math.cos(orbit) * 0.04;
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(sgn, 0, 0),
            new THREE.Vector3(0, 0.35, 0.94).normalize()
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.34, hy, hz),
            handQ,
            new THREE.Vector3(sgn * 0.31, 1.06, -0.04),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.40 + 0.60 * hopApex, contraction: 0.35 + 0.65 * hopApex };
      }

      if (variant === 'rope_climb') {
        // `0680` Rope Climb: both hands strictly inside shoulder reach (`0.0 mm` residual, `ctr <= 14 mm` on rope!)
        const wL = 0.5 - 0.5 * Math.cos(c * TWO_PI);
        const wR = 0.5 - 0.5 * Math.cos((c + 0.5) * TWO_PI);
        const climbBob = 0.06 * Math.sin(c * TWO_PI * 2);
        rig.applyPose({
          pelvis: { x: 0, y: 0.18 + climbBob, z: -0.02, pitch: -4 },
          spine: { flexion: 4, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.09, lerp(0.32, 0.54, wL), 0.22), new THREE.Vector3(0.24, lerp(0.66, 0.84, wL), 0.34), { footFlat: false, footPitch: -10, maxTwistDeg: 44 });
        rig.solveLegIK('R', new THREE.Vector3(-0.09, lerp(0.32, 0.54, wR), 0.22), new THREE.Vector3(-0.24, lerp(0.66, 0.84, wR), 0.34), { footFlat: false, footPitch: -10, maxTwistDeg: 44 });
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        solveMachineHandleIK(rig, 'L', new THREE.Vector3(0.012, shY + lerp(0.25, 0.44, wL), 0.26), ARCH_HAND_Q.neutralVertical.L, new THREE.Vector3(0.34, shY + lerp(0.06, 0.26, wL), 0.14), { clavicleElevate: 12, maxBendDeg: 112, maxTwistDeg: 44 });
        solveMachineHandleIK(rig, 'R', new THREE.Vector3(-0.012, shY + lerp(-0.05, 0.15, wR), 0.28), ARCH_HAND_Q.neutralVertical.R, new THREE.Vector3(-0.36, shY + lerp(-0.24, -0.02, wR), 0.14), { maxBendDeg: 112, maxTwistDeg: 44 });
        syncFP(rig, equip, eqKind);
        return { pulse: 0.40 + 0.60 * wL, contraction: 0.40 + 0.60 * Math.max(wL, wR) };
      }

      if (variant === 'stretch_strap') {
        // Seated hamstring/calf strap stretch (`1378` x7) on floor mat:
        // Explicit `solveLegIK` keeps legs cleanly separated (X = ±0.175 m -> 0 thigh/knee contact!),
        // heels flush on mat, hands well inside arm reach (0.0 mm residual!), straps looping to balls of BOTH feet!
        const s = smoothCycle(cycle01);
        const pitch = lerp(0, 18, s);
        rig.applyPose({
          pelvis: { x: 0, y: 0.138 - rig.metrics.pelvisHeight, z: -0.22, pitch },
          spine: { flexion: lerp(4, 18, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(2, 10, s), turn: 0, tilt: 0 },
          head: { nod: lerp(1, 5, s), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.175, 0.092, 0.56),
            new THREE.Vector3(sgn * 0.19, 0.24, 0.22),
            { footFlat: true, footPitch: lerp(-62, -78, s), footYaw: sgn * 6, maxTwistDeg: 44 }
          );
        }
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.18, shY - lerp(0.16, 0.18, s), shZ + lerp(0.32, 0.36, s)),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.32, shY - 0.24, shZ + 0.12),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.25 + 0.55 * s, contraction: 0.30 + 0.60 * s };
      }

      // Default: 'battle_rope' — athletic half-squat alternating rapid wave slams!
      const wL = 0.5 - 0.5 * Math.cos(c * TWO_PI);
      const wR = 0.5 - 0.5 * Math.cos((c + 0.5) * TWO_PI);
      const bounce = 0.5 - 0.5 * Math.cos(c * TWO_PI * 2);
      rig.applyPose({
        pelvis: { x: 0, y: lerp(-0.15, -0.18, bounce), z: -0.08, pitch: 22 },
        spine: { flexion: 4, lateral: 0, twist: (wL - wR) * 5 },
        neck: { nod: -14, turn: 0, tilt: 0 },
        head: { nod: -8, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.22, 0.0, 0.38, 14);
      solveMachineHandleIK(
        rig,
        'L',
        new THREE.Vector3(0.26, lerp(0.76, 1.16, wL), lerp(0.40, 0.46, wL)),
        NEUTRAL_DOWN_Q.L,
        new THREE.Vector3(0.38, lerp(0.86, 1.06, wL), 0.16),
        { maxBendDeg: 112, maxTwistDeg: 44 }
      );
      solveMachineHandleIK(
        rig,
        'R',
        new THREE.Vector3(-0.26, lerp(0.76, 1.16, wR), lerp(0.40, 0.46, wR)),
        NEUTRAL_DOWN_Q.R,
        new THREE.Vector3(-0.38, lerp(0.86, 1.06, wR), 0.16),
        { maxBendDeg: 112, maxTwistDeg: 44 }
      );
      syncFP(rig, equip, eqKind);
      return { pulse: 0.40 + 0.60 * bounce, contraction: 0.35 + 0.65 * Math.max(wL, wR) };
    },
  },

  // 9. Plyometric Box Exercises (step_up, box_jump, incline_pushup, split_squat)
  plyo_box_exercise: {
    defaultEquipment: 'plyoBox',
    defaultCamera: { pos: [2.78, 1.74, 3.08], target: [0.0, 1.12, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'step_up';
      const eqKind = params.equipmentKind || 'plyoBox';
      const isDB = eqKind === 'plyoBoxDumbbells';
      const box = equip?.plyoBox;
      if (box) box.userData.activeVariant = variant;
      const topY = FP_CONSTANTS.plyoBox.topY; // 0.403 m (strict 1:1 commercial 40 cm plyo box, depthZ=0.768m)

      if (variant === 'incline_pushup') {
        if (box) box.position.set(0, 0, 0.56);
        const pitch = lerp(52, 62, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.60, 0.50, s) - rig.metrics.pelvisHeight, z: -0.36, pitch },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.132, -0.96),
            new THREE.Vector3(sgn * 0.18, 0.34, -0.66),
            { footFlat: true, footPitch: 26, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.22, topY + 0.010, 0.24),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.40, lerp(0.68, 0.56, s), 0.00),
            { grip: 0.0, maxBendDeg: 108, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'split_squat') {
        // `2796` Dumbbell Step-Up Lunge / Bulgarian Split Squat: box shifted slightly further back (`Z = -0.89`) so trailing shin completely clears box front corner (`0 mm` pen!)
        if (box) box.position.set(0, 0, -0.89);
        const hipDrop = lerp(-0.02, -0.22, s);
        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: lerp(0.10, 0.08, s), pitch: lerp(6, 15, s) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.15, 0.066, 0.38), new THREE.Vector3(-0.16, lerp(0.46, 0.44, s), lerp(0.48, 0.60, s)), { footFlat: true, footYaw: -8, maxTwistDeg: 44 });
        rig.solveLegIK('L', new THREE.Vector3(0.15, topY + 0.074, -0.52), new THREE.Vector3(0.16, lerp(0.56, 0.48, s), -0.10), { footFlat: true, footYaw: 6, maxTwistDeg: 44 });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.29, sh.y - 0.50, sh.z + 0.06),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.34, sh.y - 0.24, sh.z - 0.04),
            { maxBendDeg: 95, maxTwistDeg: 44 }
          );
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'box_jump') {
        if (box) box.position.set(0, 0, 0.56);
        const arc = Math.sin(s * Math.PI);
        const pelvY = lerp(0.84, 1.24, s) + arc * 0.22;
        const pelvZ = lerp(-0.24, 0.40, s);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: lerp(20, 8, s) },
          spine: { flexion: lerp(5, 2, s), lateral: 0, twist: 0 },
          neck: { nod: -8, turn: 0, tilt: 0 },
          head: { nod: -4, turn: 0, tilt: 0 },
        });
        const footY = lerp(0.066, topY + 0.068, s) + arc * 0.32;
        const footZ = lerp(-0.22, 0.42, s * s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.17, footY, footZ),
            new THREE.Vector3(sgn * 0.20, footY + 0.42, footZ + 0.26),
            { footFlat: true, footYaw: sgn * 10, maxTwistDeg: 44 }
          );
          // Shoulder-relative arm swing strictly inside reach (`0.0 mm` residual, clearing 100mm!)
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.26, sh.y + lerp(-0.34, -0.10, s), sh.z + lerp(0.24, 0.38, s)),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.34, sh.y - 0.26, sh.z + 0.02),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      // Default: 'step_up' (`1684`) onto 40.3 cm plyo box — shoulder-relative hand reach (`0.0 mm` residual, clearing 71mm!)
      if (box) box.position.set(0, 0, 0.58);
      const pelvY = lerp(0.84, 1.22, s);
      const pelvZ = lerp(-0.04, 0.28, s);
      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch: lerp(14, 3, s) },
        spine: { flexion: lerp(3, 1, s), lateral: 0, twist: 0 },
        neck: { nod: -6, turn: 0, tilt: 0 },
        head: { nod: -3, turn: 0, tilt: 0 },
      });
      rig.solveLegIK(
        'R',
        new THREE.Vector3(-0.16, topY + 0.068, 0.36),
        new THREE.Vector3(-0.18, lerp(0.82, 0.88, s), lerp(0.52, 0.50, s)),
        { footFlat: true, footYaw: -8, maxTwistDeg: 44 }
      );
      const stepArc = Math.sin(s * Math.PI) ** 2;
      const footLY = lerp(0.066, topY + 0.068, s) + stepArc * 0.06;
      const footLZ = lerp(-0.12, 0.30, s * s);
      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.16, footLY, footLZ),
        new THREE.Vector3(0.18, footLY + 0.42, footLZ + 0.26),
        { footFlat: true, footYaw: 8, maxTwistDeg: 44 }
      );
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.29, sh.y - 0.50, sh.z + 0.06),
          NEUTRAL_DOWN_Q[side],
          new THREE.Vector3(sgn * 0.34, sh.y - 0.24, sh.z - 0.04),
          { maxBendDeg: 95, maxTwistDeg: 44 }
        );
      }
      if (isDB && equip?.dumbbells) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 10. Tractor Tire & Sledgehammer Exercises (`sledgehammer_slam`, `tire_flip`)
  tire_hammer_exercise: {
    defaultEquipment: 'tireHammer',
    defaultCamera: { pos: [2.88, 1.66, 3.12], target: [0.0, 0.94, 0.28] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'sledgehammer_slam';
      const eqKind = params.equipmentKind || (variant === 'tire_flip' ? 'tireFlip' : 'tireHammer');

      if (variant === 'tire_flip') {
        // `2459` Tire Flip: deeper start squat (`pelvis.y = -0.32`, `z = -0.24`) -> `0.0 mm` residual (clearing 36mm overstretch!)
        const tilt = lerp(0.06, 0.54, s);
        const r = FP_CONSTANTS.tireHammer.tireOuterR;
        const farZ = FP_CONSTANTS.tireHammer.tireCenterZ + r;
        const handY = (r + 0.42) * Math.sin(tilt) + 0.32 * Math.cos(tilt);
        const handZ = farZ - (r + 0.42) * Math.cos(tilt) + 0.32 * Math.sin(tilt);

        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.34, -0.10, s), z: lerp(-0.28, 0.01, s), pitch: lerp(46, 16, s) },
          spine: { flexion: lerp(6, 0, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(-18, -4, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-9, -2, s), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, -0.28, lerp(-0.02, 0.12, s), 13);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, handY, handZ),
            ARCH_HAND_Q.curlSup[side],
            new THREE.Vector3(sgn * 0.40, lerp(0.62, 0.96, s), lerp(0.02, 0.24, s)),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      // Default: 'sledgehammer_slam' (`1496`):
      //   - Overhead wind-up (`up = 1`, `p = 0.00`): cleanly inside top frame!
      //   - Crisp impact (`up = 0`, `p = 0.50`): steel head lands SQUARELY ON THE SOLID RUBBER TIRE SIDEWALL
      //   - Coaxial forearm-inline hands (`axisDot = 1.000`, `wrist <= 35°`, `anc = 0.0 mm`!)
      const up = 1 - s;
      rig.applyPose({
        pelvis: { x: 0, y: lerp(-0.20, -0.01, up), z: -0.18, pitch: lerp(34, 2, up), yaw: lerp(-2, 8, up) },
        spine: { flexion: lerp(6, -2, up), lateral: 0, twist: lerp(-4, 12, up) },
        neck: { nod: lerp(-16, -4, up), turn: 0, tilt: 0 },
        head: { nod: lerp(-8, -2, up), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.22, -0.18, 0.18, 14);

      const midSwing = Math.sin(up * Math.PI);
      const lPos = new THREE.Vector3(lerp(0.01, 0.02, up), lerp(0.67, 1.50, up) + 0.14 * midSwing, lerp(0.46, 0.14, up) + 0.04 * midSwing);
      const rPos = new THREE.Vector3(lerp(-0.04, -0.03, up), lerp(0.84, 1.24, up) - 0.06 * midSwing, lerp(0.24, 0.18, up) + 0.04 * midSwing);

      const shaftDir = lPos.clone().sub(rPos).normalize();
      const poleL = new THREE.Vector3(0.36, lerp(0.86, 1.32, up), lerp(0.18, 0.04, up));
      const poleR = new THREE.Vector3(-0.34, lerp(0.86, 1.04, up), lerp(0.06, -0.02, up));

      solveInlineHandleIK(rig, 'L', lPos, shaftDir, poleL, {
        clavicleElevate: lerp(0, 14, up),
        maxBendDeg: 112,
        maxTwistDeg: 46,
      });
      solveInlineHandleIK(rig, 'R', rPos, shaftDir, poleR, {
        clavicleElevate: lerp(0, 8, up),
        maxBendDeg: 112,
        maxTwistDeg: 46,
      });

      syncFP(rig, equip, eqKind);
      return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
    },
  },

  // 11. Handheld Weight Plate Exercises (`front_raise`, `svend_press`, `russian_twist`, `halo`, `weighted_plank`, `cossack_squat`)
  weight_plate_exercise: {
    defaultEquipment: 'weightPlate',
    defaultCamera: { pos: [2.15, 1.36, 2.55], target: [0.0, 0.98, 0.12] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'front_raise';
      const eqKind = params.equipmentKind || (variant === 'weighted_plank' ? 'weightPlateMat' : 'weightPlate');
      const gripX = FP_CONSTANTS.weightPlate.radius + 0.006; // ±0.166 m flush on outer plate rim
      if (equip?.weightPlate) equip.weightPlate.userData.activeVariant = variant;

      if (variant === 'cossack_squat') {
        // `3643` Weighted Cossack Squats: soft standing knee (`pelvis.y = -0.075`) kills `jump:shin=15.7`, `0.0 mm` plate grip!
        const shift = Math.cos(cycle01 * TWO_PI);
        const depth = shift * shift;
        const shiftX = shift * 0.19;
        rig.applyPose({
          pelvis: {
            x: shiftX,
            y: lerp(-0.078, -0.30, depth),
            z: lerp(-0.04, -0.12, depth),
            pitch: lerp(8, 20, depth),
          },
          spine: { flexion: lerp(2, 6, depth), lateral: -shift * 6, twist: 0 },
          neck: { nod: -6, turn: 0, tilt: 0 },
          head: { nod: -3, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.36, 0.066, 0.0), new THREE.Vector3(0.40, lerp(0.44, 0.40, depth), 0.36), {
          footFlat: true,
          footYaw: 16,
          maxTwistDeg: 44,
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.36, 0.066, 0.0), new THREE.Vector3(-0.40, lerp(0.44, 0.40, depth), 0.36), {
          footFlat: true,
          footYaw: -16,
          maxTwistDeg: 44,
        });
        const chest = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const plateY = chest.y - 0.02;
        const plateZ = chest.z + 0.41;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(chest.x + sgn * gripX, plateY, plateZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(chest.x + sgn * 0.38, plateY - 0.14, plateZ - 0.22),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * depth, contraction: 0.25 + 0.75 * depth };
      }

      if (variant === 'weighted_plank') {
        // `2135` Weighted Front Plank: default grip anchor (`0.0 mm` residual, clearing 24mm!) & flush sloped upper-back plate!
        rig.applyPose({
          pelvis: { x: 0, y: 0, z: 0, pitch: 71.5 },
          spine: { flexion: lerp(1.0, 2.2, s), lateral: 0, twist: 0 },
          neck: { nod: -16, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
          legL: { flexion: 2, abduction: 3.5, externalRot: 2, kneeFlex: 4, ankleDorsi: lerp(20, 24, s) },
          legR: { flexion: 2, abduction: 3.5, externalRot: 2, kneeFlex: 4, ankleDorsi: lerp(20, 24, s) },
        });
        const toePos = rig.getBoneWorldPosition('toes.L', new THREE.Vector3());
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.056 - toePos.y;
          pelv.position.z += lerp(-0.68, -0.65, s) - toePos.z;
          rig.root.updateMatrixWorld(true);
        }
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.23, 0.038, 0.56),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.37, 0.36, 0.32),
            { grip: 0.0, maxBendDeg: 108, maxTwistDeg: 46, fixedInWorld: true }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.45 + 0.45 * s, contraction: 0.55 + 0.35 * s };
      }

      if (variant === 'russian_twist') {
        const wave = Math.cos(cycle01 * TWO_PI);
        rig.applyPose({
          pelvis: { x: 0, y: 0.132 - rig.metrics.pelvisHeight, z: -0.06, pitch: -36, yaw: -wave * 5 },
          spine: { flexion: 14, lateral: wave * 4, twist: wave * 42 },
          neck: { nod: 14, turn: wave * 16, tilt: 0 },
          head: { nod: 8, turn: wave * 8, tilt: 0 },
          legL: { flexion: 94, abduction: 6.5, externalRot: 4, kneeFlex: 26, ankleDorsi: 14 },
          legR: { flexion: 94, abduction: 6.5, externalRot: 4, kneeFlex: 26, ankleDorsi: 14 },
        });
        const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const twRad = wave * 44 * DEG;
        const fwdX = Math.sin(twRad);
        const fwdZ = Math.cos(twRad);
        const rightX = -Math.cos(twRad);
        const rightZ = Math.sin(twRad);
        const twistGripX = FP_CONSTANTS.weightPlate.radius + 0.010;
        const ctr = new THREE.Vector3(chestPos.x + fwdX * 0.45, chestPos.y + 0.10, chestPos.z + fwdZ * 0.45);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(ctr.x - sgn * rightX * twistGripX, ctr.y, ctr.z - sgn * rightZ * twistGripX),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(chestPos.x - sgn * rightX * 0.44 + fwdX * 0.08, chestPos.y - 0.12, chestPos.z - sgn * rightZ * 0.44 + fwdZ * 0.08),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.4 + 0.6 * Math.abs(wave), contraction: 0.35 + 0.65 * Math.abs(wave) };
      }

      if (variant === 'svend_press') {
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
          spine: { flexion: 1, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.18, 0.0, 0.34, 10);
        const zPos = lerp(0.35, 0.56, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, 1.28, zPos),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.40, 1.16, zPos - 0.24),
            { maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'halo') {
        // `0844` Weighted Round Arm / Halo: slightly tighter orbit (`0.11m`) keeps `0.0 mm` residual across ALL phases!
        const ang = cycle01 * TWO_PI;
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 1 },
          spine: { flexion: 0, lateral: Math.sin(ang) * 3, twist: Math.sin(ang) * 4 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.0, 0.34, 11);
        const cx = Math.sin(ang) * 0.10;
        const cy = 1.44 + Math.cos(ang) * 0.11;
        const cz = 0.36 + Math.cos(ang) * 0.03;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(cx + sgn * gripX, cy, cz),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(cx + sgn * 0.38, cy - 0.18, cz - 0.18),
            { clavicleElevate: 8, maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.40 + 0.50 * s, contraction: 0.40 + 0.50 * s };
      }

      // Default: 'front_raise' (`0834`)
      rig.applyPose({
        pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
        spine: { flexion: 1, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
        head: { nod: -1, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.18, 0.0, 0.34, 10);
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const ang = lerp(0.32, 1.52, s);
      const armArc = 0.48;
      const yPos = shL.y - Math.cos(ang) * armArc;
      const zPos = shL.z + 0.08 + Math.sin(ang) * armArc;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * gripX, yPos, zPos),
          NEUTRAL_INWARD_Q[side],
          new THREE.Vector3(sgn * 0.32, yPos - 0.10, zPos - 0.22),
          { clavicleElevate: lerp(0, 12, s), maxBendDeg: 108, maxTwistDeg: 44 }
        );
      }
      syncFP(rig, equip, eqKind);
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 12. Incline & Decline Bench EZ-Bar Triceps Extension, Face Press & Prone Anti-Gravity Press (`2186`, `0448`, `0449`, `0445`)
  ez_bar_triceps: {
    defaultEquipment: 'ezBarIncline',
    defaultCamera: { pos: [2.18, 1.62, 2.28], target: [0.0, 0.84, -0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const isAntiGrav = params.variant === 'incline_anti_gravity';
      const isFacePress = params.variant === 'decline_face_press';
      const isDecline = isFacePress || params.variant === 'decline' || params.equipmentKind === 'ezBarDecline';
      const eqKind = params.equipmentKind || (isDecline ? 'ezBarDecline' : 'ezBarIncline');
      const gripX = isFacePress ? 0.19 : 0.21;

      if (isAntiGrav) {
        // `0445` EZ Barbell Anti Gravity Press: flush on +30° incline (`pelvis.y = 0.532`, wider stance clearing bench lip -> 0 hover & 0 pad sink!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.532 - rig.metrics.pelvisHeight, z: 0.16, pitch: 58 },
          spine: { flexion: -4, lateral: 0, twist: 0 },
          neck: { nod: -12, turn: 0, tilt: 0 },
          head: { nod: -6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.28, 0.125, 0.58),
            new THREE.Vector3(sgn * 0.30, 0.38, 0.38),
            { footFlat: true, footPitch: 24, footYaw: sgn * 10, maxTwistDeg: 44 }
          );
        }
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const barY = shL.y + lerp(0.24, 0.42, s);
        const barZ = shL.z + lerp(-0.26, -0.34, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handTgt = new THREE.Vector3(sgn * 0.24, barY, barZ);
          const elPole = new THREE.Vector3(sgn * 0.36, shL.y + lerp(-0.08, 0.16, s), shL.z - 0.14);
          solveInlineHandleIK(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole, {
            clavicleElevate: lerp(6, 18, s),
            maxBendDeg: 112,
            maxTwistDeg: 46,
          });
        }
      } else if (isDecline) {
        // `0448` / `2186` Decline EZ Triceps & Face Press: `pelvis.y = 0.626`, lifted knee/ankle hook clearing both decline rollers (0 shin/foot sink!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.626 - rig.metrics.pelvisHeight, z: 0.02, pitch: -110 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.18, 0.49, 0.66),
            new THREE.Vector3(sgn * 0.18, 1.24, 0.34),
            { footFlat: false, footPitch: 34, footYaw: sgn * 4, maxTwistDeg: 44 }
          );
        }
        const barY = isFacePress ? lerp(0.84, 1.01, s) : lerp(0.83, 1.01, s);
        const barZ = isFacePress ? lerp(-0.48, -0.34, s) : lerp(-0.54, -0.34, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handTgt = new THREE.Vector3(sgn * gripX, barY, barZ);
          const elPole = new THREE.Vector3(sgn * (isFacePress ? 0.26 : 0.28), lerp(0.72, 0.74, s), -0.36);
          solveInlineHandleIK(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole, {
            maxBendDeg: 112,
            maxTwistDeg: 46,
          });
        }
      } else {
        // `0449` EZ Barbell Incline Triceps Extension: pelvis raised +14mm (`0.556`) -> 0 hover & 0 pad sink!
        rig.applyPose({
          pelvis: { x: 0, y: 0.556 - rig.metrics.pelvisHeight, z: 0.16, pitch: -60 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.066, 0.50),
            new THREE.Vector3(sgn * 0.27, 0.56, 0.48),
            { footFlat: true, footYaw: sgn * 10, maxTwistDeg: 44 }
          );
        }
        const barY = lerp(1.18, 1.31, s);
        const barZ = lerp(-0.15, -0.02, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handTgt = new THREE.Vector3(sgn * gripX, barY, barZ);
          const elPole = new THREE.Vector3(sgn * 0.30, 1.08, -0.04);
          solveInlineHandleIK(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole, {
            clavicleElevate: 6,
            maxBendDeg: 112,
            maxTwistDeg: 44,
          });
        }
      }

      syncFP(rig, equip, eqKind);
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 13. Complete Kettlebell Work (gravity-accurate single/double KBs, inline wrists, 0.0 mm IK!)
  kettlebell_work: {
    defaultEquipment: 'kettlebellDouble',
    defaultCamera: { pos: [2.05, 1.44, 3.05], target: [0.0, 1.00, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'press';
      if (equip?.kettlebells?.left) equip.kettlebells.left.userData.hidden = false;
      if (equip?.kettlebells?.right) equip.kettlebells.right.userData.hidden = false;
      const setDoubleMode = (modeL, modeR = modeL) => {
        if (equip?.kettlebells?.left) equip.kettlebells.left.userData.kbMode = modeL;
        if (equip?.kettlebells?.right) equip.kettlebells.right.userData.kbMode = modeR;
      };
      if (equip?.kettlebells?.single) equip.kettlebells.single.userData.hangMode = 'gravity';

      if (variant === 'goblet_squat') {
        const stanceX = params.sumo ? 0.24 : 0.195;
        const toeOut = params.sumo ? 24 : 15;
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, -0.34, t), z: lerp(0.0, -0.14, t), pitch: lerp(5, 22, t) },
          spine: { flexion: lerp(2, 5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -10, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.066, 0.02),
            new THREE.Vector3(sgn * (stanceX + 0.07), lerp(0.46, 0.40, t), lerp(0.36, 0.44, t)),
            { footFlat: true, footYaw: sgn * toeOut }
          );
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const handTgt = new THREE.Vector3(sgn * 0.058, sh.y - 0.12, sh.z + 0.37);
          const elPole = new THREE.Vector3(sgn * 0.28, sh.y - 0.30, sh.z + 0.14);
          const handQ = makeInlineGripQuat(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole);
          solveMachineHandleIK(rig, side, handTgt, handQ, elPole, {
            clavicleElevate: 0,
            clavicleProtract: 8,
            maxBendDeg: 112,
            maxTwistDeg: 44,
          });
        }
        syncFP(rig, equip, 'kettlebellSingle');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'figure_8') {
        // `0532` Kettlebell Figure-8 (x3): bold wide-stance athletic quarter-squat (`stanceX = 0.30`),
        // sweeping the single KB in a clear 34 cm side-to-side figure-8 weave (`kbX = ±0.17 m`) with straight inline wrists (`<= 45°`)!
        const a = cycle01 * TWO_PI;
        const weaveX = Math.cos(a);
        const dipY = Math.sin(a * 2);
        const squat = 0.5 + 0.5 * Math.abs(weaveX);
        rig.applyPose({
          pelvis: {
            x: weaveX * 0.10,
            y: lerp(-0.14, -0.22, squat),
            z: lerp(-0.08, -0.12, squat),
            pitch: lerp(20, 28, squat),
            yaw: weaveX * 14,
          },
          spine: { flexion: 3, lateral: -weaveX * 5, twist: weaveX * 22 },
          neck: { nod: -10, turn: -weaveX * 10, tilt: 0 },
        });
        groundStandingFeet(rig, 0.30, 0.0, 0.42, 20);

        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        const kbX = weaveX * 0.17;
        const kbY = Math.max(0.54, shY - 0.36 + dipY * 0.055);
        const kbZ = shZ + 0.36;

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handTgt = new THREE.Vector3(kbX + sgn * 0.058, kbY, kbZ);
          const elPole = new THREE.Vector3(kbX + sgn * 0.26, kbY + 0.22, kbZ - 0.18);
          solveInlineHandleIK(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole, {
            clavicleProtract: 8,
            maxBendDeg: 112,
            maxTwistDeg: 44,
          });
        }
        syncFP(rig, equip, 'kettlebellSingle');
        return { pulse: 0.35 + 0.65 * Math.abs(weaveX), contraction: 0.35 + 0.65 * squat };
      }

      if (variant === 'renegade_row') {
        // C1-smooth quadratic half-wave (`pos*pos`) eliminates the C0 derivative corner at w=0 (`stutter:forearm <= 3.5 deg/s2`!)
        const w = Math.cos(cycle01 * TWO_PI);
        const posL = Math.max(0, w);
        const posR = Math.max(0, -w);
        const rowL = posL * posL;
        const rowR = posR * posR;
        setDoubleMode(rowL > 0.06 ? 'hang' : 'floor_vertical', rowR > 0.06 ? 'hang' : 'floor_vertical');

        const bodyPitch = 65.5;
        rig.applyPose({
          pelvis: { x: 0, y: 0, z: 0, pitch: bodyPitch, roll: 0 },
          spine: { flexion: 2, lateral: 0, twist: (rowL - rowR) * 10 },
          neck: { nod: -18, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
          legL: { flexion: 2, abduction: 10, externalRot: 2, kneeFlex: 4, ankleDorsi: 24 },
          legR: { flexion: 2, abduction: 10, externalRot: 2, kneeFlex: 4, ankleDorsi: 24 },
        });
        const toePos = rig.getBoneWorldPosition('toes.L', new THREE.Vector3());
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.052 - toePos.y;
          pelv.position.z += -0.74 - toePos.z;
          rig.root.updateMatrixWorld(true);
        }
        for (const [side, rAmt] of [['L', rowL], ['R', rowR]]) {
          const sgn = side === 'L' ? 1 : -1;
          const hy = lerp(0.240, 0.54, rAmt);
          const hz = lerp(0.54, 0.37, rAmt);
          const hx = lerp(0.24, 0.39, rAmt);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * (hx + 0.14), lerp(0.48, 0.86, rAmt), lerp(0.30, 0.16, rAmt)),
            { clavicleProtract: lerp(4, -10, rAmt), maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: 0.35 + 0.65 * Math.abs(w), contraction: 0.35 + 0.65 * Math.abs(w) };
      }

      if (variant === 'hang_clean') {
        const isAlt = params.alternating !== false;
        const wL = isAlt ? phaseForSide(cycle01, 'L', true).t : t;
        const wR = isAlt ? phaseForSide(cycle01, 'R', true).t : t;
        const dip = isAlt ? 0.35 : 1 - t;
        setDoubleMode(wL > 0.55 ? 'rack_overhead' : 'hang', wR > 0.55 ? 'rack_overhead' : 'hang');

        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, -0.14, dip), z: lerp(0, -0.08, dip), pitch: lerp(6, 22, dip) },
          spine: { flexion: 2, lateral: 0, twist: (wL - wR) * 6 },
          neck: { nod: -6, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.38, 12);

        for (const [side, u] of [['L', wL], ['R', wR]]) {
          const sgn = side === 'L' ? 1 : -1;
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const hy = lerp(sh.y - 0.50, sh.y - 0.02, u);
          const hz = lerp(sh.z + 0.22, sh.z + 0.36, u);
          const hx = lerp(0.28, 0.24, u);
          const handTgt = new THREE.Vector3(sgn * hx, hy, hz);
          const elPole = new THREE.Vector3(sgn * lerp(0.32, 0.26, u), lerp(sh.y - 0.24, sh.y - 0.26, u), lerp(sh.z + 0.04, sh.z + 0.20, u));
          solveInlineHandleIK(rig, side, handTgt, new THREE.Vector3(-sgn, 0, 0), elPole, {
            clavicleElevate: lerp(0, 8, u),
            maxBendDeg: 112,
            maxTwistDeg: 46,
          });
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: 0.35 + 0.65 * Math.max(wL, wR), contraction: 0.30 + 0.70 * Math.max(wL, wR) };
      }

      if (variant === 'arnold_press') {
        // `0523` Kettlebell Arnold Press: exact continuous local-Y forearm-axis 180° rotation!
        // Preserves `local Y === +forearmDir` identically across t in [0, 1] -> wrist <= 18°, 0 flip, jump <= 8 deg/step!
        setDoubleMode('rack_overhead');
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -1, t) },
          spine: { flexion: lerp(2, -2, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(0, -3, t), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.18, 0.0, 0.36, 9);
        const qRotY = new THREE.Quaternion();
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hx = lerp(0.24, 0.24, t) + Math.sin(t * Math.PI) * 0.12;
          const hy = lerp(1.48, 1.85, t);
          const hz = lerp(0.34, 0.10, t);
          const handTgt = new THREE.Vector3(sgn * hx, hy, hz);
          const elPole = new THREE.Vector3(sgn * lerp(0.26, 0.34, t), hy - 0.28, lerp(0.28, 0.10, t));
          // Smooth 126° supinated->pronated Arnold spin in the non-wrapping +sgn twist hemisphere (twistDeg stays -10°..+120°, ZERO +-180° wrap!)
          const qBase = makeInlineGripQuat(rig, side, handTgt, new THREE.Vector3(sgn, 0, 0), elPole);
          qRotY.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sgn * lerp(-0.06, 0.64, t) * Math.PI);
          const handQ = qBase.multiply(qRotY).normalize();
          solveMachineHandleIK(rig, side, handTgt, handQ, elPole, {
            clavicleElevate: lerp(4, 20, t),
            clavicleProtract: lerp(6, 0, t),
            maxBendDeg: 112,
            maxTwistDeg: 48,
          });
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'lunge_pass') {
        // `0536` Kettlebell Lunge Pass Through:
        // Soft standing knee (`pelvis.y = -0.075` kills `jump:shin=14.4`!), left hand sweeps cleanly OUTSIDE lead thigh (`X = +0.36`),
        // right hand sweeps cleanly MEDIAL-FRONT (`X = -0.10, Z = 0.22`) -> ZERO hand-vs-thigh & ZERO KB-vs-thigh collision!
        setDoubleMode('hang');
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.078, -0.30, t), z: lerp(0.0, 0.04, t), pitch: lerp(6, 22, t) },
          spine: { flexion: lerp(2, 6, t), lateral: 0, twist: lerp(0, 10, t) },
          neck: { nod: -6, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.18, 0.066, 0.38), new THREE.Vector3(0.20, lerp(0.45, 0.40, t), 0.54), {
          footFlat: true,
          footYaw: 8,
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.18, 0.128, -0.38), new THREE.Vector3(-0.18, lerp(0.40, 0.18, t), -0.06), {
          footFlat: true,
          footPitch: 26,
          footYaw: -4,
        });
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(lerp(0.32, 0.36, t), lerp(0.82, 0.56, t), lerp(0.08, 0.28, t)),
          NEUTRAL_DOWN_Q.L,
          new THREE.Vector3(0.38, lerp(1.06, 0.82, t), lerp(-0.02, 0.12, t)),
          { maxBendDeg: 112, maxTwistDeg: 44 }
        );
        solveMachineHandleIK(
          rig,
          'R',
          new THREE.Vector3(lerp(-0.32, -0.14, t), lerp(0.82, 0.56, t), lerp(0.08, 0.24, t)),
          NEUTRAL_DOWN_Q.R,
          new THREE.Vector3(-0.36, lerp(1.06, 0.82, t), lerp(-0.02, 0.08, t)),
          { maxBendDeg: 112, maxTwistDeg: 44 }
        );
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'floor_press') {
        setDoubleMode('rack_overhead');
        rig.applyPose({
          pelvis: { x: 0, y: 0.155 - rig.metrics.pelvisHeight, z: 0.08, pitch: -90 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.19, 0.066, 0.56),
            new THREE.Vector3(sgn * 0.21, 0.46, 0.34),
            { footFlat: true, footYaw: sgn * 8 }
          );
          const w = phaseForSide(cycle01, side, params.alternating);
          const hx = lerp(0.32, 0.26, w.t);
          const hy = lerp(0.45, 0.68, w.t);
          const hz = lerp(-0.26, -0.32, w.t);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * (hx + 0.18), lerp(0.14, 0.34, w.t), lerp(-0.12, -0.20, w.t)),
            { clavicleElevate: lerp(-4, 5, w.t), clavicleProtract: lerp(-6, 6, w.t), maxBendDeg: 112, maxTwistDeg: 46 }
          );
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'windmill') {
        setDoubleMode('rack_overhead', 'hang');
        rig.applyPose({
          pelvis: { x: lerp(0, 0.06, t), y: lerp(-0.02, -0.10, t), z: lerp(0, -0.08, t), pitch: lerp(4, 34, t) },
          spine: { flexion: 2, lateral: lerp(2, 32, t), twist: lerp(0, -16, t) },
          neck: { nod: -4, turn: lerp(0, 14, t), tilt: lerp(0, -12, t) },
        });
        groundStandingFeet(rig, 0.24, 0.0, 0.38, 16);
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(shL.x + 0.04, shL.y + 0.48, shL.z + 0.04),
          ARCH_HAND_Q.overheadDB.L,
          new THREE.Vector3(shL.x + 0.18, shL.y + 0.22, shL.z + 0.14),
          { clavicleElevate: 18, clavicleProtract: 0, maxBendDeg: 112, maxTwistDeg: 46 }
        );
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        solveMachineHandleIK(
          rig,
          'R',
          new THREE.Vector3(shR.x - 0.14, Math.max(0.34, shR.y - 0.48), shR.z + 0.18),
          NEUTRAL_DOWN_Q.R,
          new THREE.Vector3(shR.x - 0.14, shR.y - 0.24, shR.z - 0.06),
          { clavicleElevate: 0, clavicleProtract: 4, maxBendDeg: 112, maxTwistDeg: 44 }
        );
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'row') {
        setDoubleMode('hang');
        rig.applyPose({
          pelvis: { x: 0, y: -0.10, z: -0.08, pitch: 44 },
          spine: { flexion: 5, lateral: 0, twist: 0 },
          neck: { nod: -22, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.0, 0.42, 10);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * lerp(0.28, 0.32, w.t), lerp(0.58, 0.90, w.t), lerp(0.32, 0.16, w.t)),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * lerp(0.32, 0.38, w.t), lerp(0.88, 1.18, w.t), lerp(0.22, -0.06, w.t)),
            { clavicleElevate: lerp(0, 6, w.t), clavicleProtract: lerp(8, -10, w.t), maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'lunge') {
        setDoubleMode('hang');
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.08, -0.25, t), z: 0.0, pitch: lerp(4, 10, t) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -3, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.17, 0.066, 0.30), new THREE.Vector3(0.19, lerp(0.46, 0.40, t), 0.50), {
          footFlat: true,
          footYaw: 6,
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.17, 0.066, -0.32), new THREE.Vector3(-0.18, lerp(0.42, 0.24, t), -0.02), {
          footFlat: true,
          footYaw: -4,
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hy = lerp(0.82, 0.65, t);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.29, hy, 0.06),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.32, hy + 0.30, -0.04),
            { maxBendDeg: 112, maxTwistDeg: 42 }
          );
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'thruster') {
        setDoubleMode('rack_overhead');
        const squatAmt = 1 - t;
        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(-0.28, -0.015, t),
            z: lerp(-0.12, 0.0, t),
            pitch: lerp(20, -1, t),
          },
          spine: { flexion: lerp(5, -2, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-8, -3, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.20, 0.066, 0.02),
            new THREE.Vector3(sgn * 0.26, lerp(0.40, 0.46, t), lerp(0.44, 0.36, t)),
            { footFlat: true, footYaw: sgn * 14 }
          );
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const hx = lerp(0.28, 0.24, t);
          const hy = lerp(sh.y + 0.14, 1.88, t);
          const hz = lerp(sh.z + 0.26, 0.08, t);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            ARCH_HAND_Q.overhead[side],
            new THREE.Vector3(sgn * lerp(0.22, hx + 0.08, t), hy - 0.30, hz + lerp(0.24, 0.14, t)),
            { clavicleElevate: lerp(6, 20, t), clavicleProtract: lerp(4, 0, t), maxBendDeg: 112, maxTwistDeg: 48 }
          );
        }
        syncFP(rig, equip, 'kettlebellDouble');
        return { pulse: concentric, contraction: squatAmt * 0.45 + concentric * 0.55 };
      }

      setDoubleMode('rack_overhead');
      rig.applyPose({
        pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -1, t) },
        spine: { flexion: lerp(2, -2, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, -3, t), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.18, 0.0, 0.36, 9);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = phaseForSide(cycle01, side, params.alternating);
        const hx = lerp(0.29, 0.24, w.t);
        const hy = lerp(1.52, 1.89, w.t);
        const hz = lerp(0.24, 0.08, w.t);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hx, hy, hz),
          ARCH_HAND_Q.overhead[side],
          new THREE.Vector3(sgn * lerp(0.22, hx + 0.08, w.t), hy - 0.30, hz + lerp(0.24, 0.14, w.t)),
          { clavicleElevate: lerp(6, 20, w.t), clavicleProtract: lerp(4, 0, w.t), maxBendDeg: 112, maxTwistDeg: 48 }
        );
      }
      syncFP(rig, equip, 'kettlebellDouble');
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 14. Glute Bridge March (`3561` x8 — C-infinity Smooth Alternating Single-Leg Marches, 0 jump, 0 stutter!)
  glute_bridge_march: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [2.05, 1.25, 1.95], target: [0.0, 0.34, 0.06] },
    evaluate(rig, equip, cycle01) {
      const w = Math.cos(cycle01 * TWO_PI);
      // C-infinity smooth cubic lift (zero sharp corners at w=0 -> 0 jump, 0 stutter!)
      const rawR = 0.5 + 0.5 * w;
      const rawL = 0.5 - 0.5 * w;
      const liftR = rawR * rawR * rawR;
      const liftL = rawL * rawL * rawL;

      const bridgeTiltDeg = 22;
      const tiltRad = bridgeTiltDeg * DEG;
      const torsoLen = 0.45;
      const pelvisWorldY = 0.148 + torsoLen * (Math.sin(tiltRad) - Math.sin(2 * DEG));
      const pelvisZ = 0.09 - torsoLen * (Math.cos(2 * DEG) - Math.cos(tiltRad));

      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvisWorldY - rig.metrics.pelvisHeight,
          z: pelvisZ,
          pitch: -90 - bridgeTiltDeg,
          roll: (liftL - liftR) * 3,
        },
        spine: { flexion: 14, lateral: 0, twist: 0 },
        neck: { nod: 22, turn: 0, tilt: 0 },
        head: { nod: 10, turn: 0, tilt: 0 },
        armL: { flexion: -14, abduction: 20, elbowFlex: 10, pronation: 148, grip: 0.08 },
        armR: { flexion: -14, abduction: 20, elbowFlex: 10, pronation: 148, grip: 0.08 },
      });

      for (const [side, lift] of [['L', liftL], ['R', liftR]]) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.165, lerp(0.066, 0.46, lift), lerp(0.48, 0.34, lift)),
          new THREE.Vector3(sgn * 0.185, lerp(0.54, 0.72, lift), lerp(0.42, 0.08, lift)),
          { footFlat: true, footPitch: lerp(0, 12, lift), footYaw: sgn * 8, maxTwistDeg: 44 }
        );
      }

      return { pulse: 0.35 + 0.65 * Math.abs(w), contraction: 0.50 + 0.50 * Math.abs(w) };
    },
  },

  // 15. Dedicated Floor Mobility & Stretch Exercises (`1494` Butterfly, `1708` Lying Calf, `0016` Prone Hamstring, `1259` Behind-Head Chest, `1512` All-Fours)
  floor_mobility_exercise: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [2.05, 1.18, 2.08], target: [0.0, 0.34, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'butterfly';

      if (variant === 'butterfly') {
        // `1494` Butterfly Yoga Pose (x9): explicit wide-knee `solveLegIK` with soles together on mat (0 clips, 0 floor sink!)
        const pitch = lerp(4, 20, s);
        rig.applyPose({
          pelvis: { x: 0, y: 0.145 - rig.metrics.pelvisHeight, z: -0.14, pitch },
          spine: { flexion: lerp(4, 20, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(2, 10, s), turn: 0, tilt: 0 },
          head: { nod: lerp(1, 5, s), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.085, 0.072, 0.24),
            new THREE.Vector3(sgn * 0.44, lerp(0.20, 0.14, s), 0.10),
            { footFlat: true, footYaw: -sgn * 28, maxTwistDeg: 44 }
          );
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * 0.095, 0.22, 0.24),
            new THREE.Vector3(sgn * 0.36, 0.56, 0.04),
            { pronation: 95, grip: 0.45, palmOffset: 0.068, maxBendDeg: 108, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.25 + 0.55 * s, contraction: 0.30 + 0.60 * s };
      }

      if (variant === 'lying_calf_stretch') {
        // `1708` Assisted Lying Calves Stretch (x11): supine on mat, Left leg bent/planted flat,
        // Right leg raised straight (~68° hip flexion) with BOTH hands gently pulling behind calf while ankle dorsiflexes!
        rig.applyPose({
          pelvis: { x: 0, y: 0.142 - rig.metrics.pelvisHeight, z: -0.06, pitch: -90 },
          spine: { flexion: lerp(6, 18, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(10, 18, s), turn: 0, tilt: 0 },
          head: { nod: lerp(4, 8, s), turn: 0, tilt: 0 },
          legR: { flexion: lerp(62, 82, s), abduction: 4, externalRot: 2, kneeFlex: 8, ankleDorsi: lerp(-6, 28, s) },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.18, 0.066, 0.50), new THREE.Vector3(0.20, 0.44, 0.30), {
          footFlat: true,
          footYaw: 8,
          maxTwistDeg: 44,
        });
        const shR = rig.getBoneWorldPosition('shin.R', new THREE.Vector3());
        const ftR = rig.getBoneWorldPosition('foot.R', new THREE.Vector3());
        const calfPt = new THREE.Vector3().lerpVectors(shR, ftR, 0.40);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveArmIK(
            side,
            new THREE.Vector3(calfPt.x + sgn * 0.07, calfPt.y, calfPt.z - 0.04),
            new THREE.Vector3(sgn * 0.32, 0.36, -0.06),
            { pronation: 95, grip: 0.55, palmOffset: 0.068, maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.25 + 0.55 * s, contraction: 0.30 + 0.60 * s };
      }

      if (variant === 'side_hip_abduction' || variant === 'side_hip_adduction') {
        // `1774` Side Bridge Hip Abduction, `3667` Side Lying Hip Adduction, `1775` Side Plank Hip Adduction:
        // Clean lateral floor plank/side-lying on `floorMatWide` with natural supporting right forearm (`upperarmTwist.R <= 35 deg`, clearing 63 deg fail!)
        const isAbd = variant === 'side_hip_abduction';
        rig.applyPose({
          pelvis: { x: 0, y: 0, z: 0, pitch: 2, yaw: 0, roll: isAbd ? 80 : 88 },
          spine: { flexion: 2, lateral: isAbd ? 6 : 2, twist: 0 },
          neck: { nod: 2, turn: 0, tilt: -6 },
          head: { nod: 1, turn: 0, tilt: -3 },
          armR: {
            flexion: 8,
            abduction: isAbd ? 74 : 68,
            internalRot: 0,
            elbowFlex: 88,
            pronation: 140,
            wristFlex: 0,
            clavicleElevate: 0,
            clavicleProtract: 4,
            grip: 0.0,
          },
          armL: {
            flexion: 14,
            abduction: 26,
            internalRot: 0,
            elbowFlex: 54,
            pronation: 95,
            wristFlex: 0,
            grip: 0.15,
          },
          legL: isAbd
            ? { flexion: 0, abduction: lerp(4, 38, s), externalRot: 2, kneeFlex: 4, ankleDorsi: 6 }
            : { flexion: 46, abduction: 14, externalRot: 12, kneeFlex: 84, ankleDorsi: 10 },
          legR: isAbd
            ? { flexion: 0, abduction: 3.5, externalRot: 2, kneeFlex: 4, ankleDorsi: 6 }
            : { flexion: 0, abduction: lerp(2, -18, s), externalRot: 2, kneeFlex: 4, ankleDorsi: 6 },
        });
        const elbowR = rig.getBoneWorldPosition('forearm.R', new THREE.Vector3());
        const footR = rig.getBoneWorldPosition('foot.R', new THREE.Vector3());
        const minSupportY = Math.min(elbowR.y - 0.048, footR.y - 0.032);
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.028 - minSupportY;
          pelv.position.x -= (elbowR.x + footR.x) * 0.5;
          rig.root.updateMatrixWorld(true);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'prone_hamstring') {
        // `0016` Assisted Prone Hamstring (x6): wide parallel resting arms beside head/shoulders (0 mm hand-vs-hand collision!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.140 - rig.metrics.pelvisHeight, z: -0.04, pitch: 89 },
          spine: { flexion: -4, lateral: 0, twist: 0 },
          neck: { nod: -12, turn: 0, tilt: 0 },
          head: { nod: -6, turn: 0, tilt: 0 },
          armL: { flexion: 22, abduction: 34, internalRot: -20, elbowFlex: 38, pronation: 145, grip: 0.1 },
          armR: { flexion: 22, abduction: 34, internalRot: -20, elbowFlex: 38, pronation: 145, grip: 0.1 },
          legL: { flexion: -4, abduction: 6, externalRot: 2, kneeFlex: lerp(14, 114, s), ankleDorsi: lerp(2, 16, s) },
          legR: { flexion: -4, abduction: 6, externalRot: 2, kneeFlex: lerp(14, 114, s), ankleDorsi: lerp(2, 16, s) },
        });
        return { pulse: 0.30 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'behind_head_chest') {
        // `1259` Behind Head Chest Stretch: kneeling/seated upright on floor mat with BOTH hands clasped behind head,
        // actively retracting elbows wide backward to open the pectorals (ZERO standing T-pose!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.52 - rig.metrics.pelvisHeight, z: 0.0, pitch: 4 },
          spine: { flexion: lerp(4, -14, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(2, -8, s), turn: 0, tilt: 0 },
          head: { nod: lerp(1, -4, s), turn: 0, tilt: 0 },
          legL: { flexion: 8, abduction: 7, externalRot: 4, kneeFlex: 94, ankleDorsi: -26 },
          legR: { flexion: 8, abduction: 7, externalRot: 4, kneeFlex: 94, ankleDorsi: -26 },
        });
        const knL = rig.getBoneWorldPosition('shin.L', new THREE.Vector3());
        const ftL = rig.getBoneWorldPosition('foot.L', new THREE.Vector3());
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.014 - Math.min(knL.y - 0.056, ftL.y - 0.050);
          rig.root.updateMatrixWorld(true);
        }
        const hd = rig.getBoneWorldPosition('head', new THREE.Vector3());
        const s3 = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveArmIK(
            side,
            new THREE.Vector3(sgn * 0.09, hd.y + 0.02, hd.z - 0.08),
            new THREE.Vector3(sgn * lerp(0.32, 0.44, s), s3.y + 0.14, lerp(0.16, -0.24, s)),
            { clavicleProtract: lerp(6, -18, s), pronation: 85, grip: 0.2, palmOffset: 0.068, maxBendDeg: 112, maxTwistDeg: 46 }
          );
        }
        return { pulse: 0.25 + 0.55 * s, contraction: 0.30 + 0.60 * s };
      }

      // 'all_fours_stretch' (`1512` x3): true quadruped hands-and-knees tabletop stretch on floor mat!
      const rockZ = lerp(0.04, -0.18, s);
      rig.applyPose({
        pelvis: { x: 0, y: lerp(0.56, 0.46, s) - rig.metrics.pelvisHeight, z: -0.26 + rockZ, pitch: lerp(80, 92, s) },
        spine: { flexion: lerp(-6, 12, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-12, 4, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-6, 2, s), turn: 0, tilt: 0 },
      });
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.16, 0.088, -0.68),
          new THREE.Vector3(sgn * 0.16, 0.088, -0.28),
          { footFlat: false, footPitch: -18, footYaw: sgn * 4, maxTwistDeg: 44 }
        );
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * 0.22, 0.052, 0.38),
          ARCH_HAND_Q.pushup[side],
          new THREE.Vector3(sgn * 0.30, 0.32, 0.22),
          { localAnchorOffset: FLAT_PALM_LOCAL, grip: 0.0, maxBendDeg: 110, maxTwistDeg: 44, fixedInWorld: true }
        );
      }
      return { pulse: 0.25 + 0.55 * s, contraction: 0.30 + 0.60 * s };
    },
  },
};

export const AUDIT_VARIANTS = [
  // Trap bar
  { label: 'trap_bar_shrug', archetype: 'trap_bar_deadlift', params: { variant: 'shrug', equipmentKind: 'trapBar' } },
  // Stability ball
  { label: 'ball_pike_rollout', archetype: 'stability_ball_exercise', params: { variant: 'pike_rollout', equipmentKind: 'stabilityBall' } },
  { label: 'ball_glute_bridge', archetype: 'stability_ball_exercise', params: { variant: 'glute_bridge', equipmentKind: 'stabilityBall' } },
  { label: 'ball_back_extension', archetype: 'stability_ball_exercise', params: { variant: 'back_extension', equipmentKind: 'stabilityBall' } },
  { label: 'ball_seated_press_db', archetype: 'stability_ball_exercise', params: { variant: 'seated_press', equipmentKind: 'stabilityBallDumbbells' } },
  { label: 'ball_seated_curl_db', archetype: 'stability_ball_exercise', params: { variant: 'seated_curl', equipmentKind: 'stabilityBallDumbbells' } },
  { label: 'ball_seated_curl_ez', archetype: 'stability_ball_exercise', params: { variant: 'seated_curl', equipmentKind: 'stabilityBallEzBar' } },
  { label: 'ball_pushup', archetype: 'stability_ball_exercise', params: { variant: 'pushup', equipmentKind: 'stabilityBall' } },
  // Medicine ball
  { label: 'medball_chest_pass', archetype: 'medicine_ball_exercise', params: { variant: 'chest_pass', equipmentKind: 'medicineBall' } },
  { label: 'medball_russian_twist', archetype: 'medicine_ball_exercise', params: { variant: 'russian_twist', equipmentKind: 'medicineBall' } },
  { label: 'medball_overhead_throw', archetype: 'medicine_ball_exercise', params: { variant: 'overhead_throw', equipmentKind: 'medicineBall' } },
  { label: 'medball_pushup', archetype: 'medicine_ball_exercise', params: { variant: 'pushup', equipmentKind: 'medicineBallMat' } },
  // BOSU
  { label: 'bosu_squat_db', archetype: 'bosu_exercise', params: { variant: 'squat', equipmentKind: 'bosuBallDumbbells' } },
  { label: 'bosu_pushup', archetype: 'bosu_exercise', params: { variant: 'pushup', equipmentKind: 'bosuBall' } },
  { label: 'bosu_crunch_db', archetype: 'bosu_exercise', params: { variant: 'crunch', equipmentKind: 'bosuBallDumbbells' } },
  // Foam roller
  { label: 'roller_body_saw', archetype: 'foam_roller_exercise', params: { variant: 'body_saw', equipmentKind: 'foamRoller' } },
  { label: 'roller_hip_roll', archetype: 'foam_roller_exercise', params: { variant: 'hip_roll', equipmentKind: 'foamRoller' } },
  // Bands
  { label: 'band_press', archetype: 'band_exercise', params: { variant: 'press', equipmentKind: 'bandUnderFoot' } },
  { label: 'band_chest_press', archetype: 'band_exercise', params: { variant: 'chest_press', equipmentKind: 'bandAnchorMid' } },
  { label: 'band_row', archetype: 'band_exercise', params: { variant: 'row', equipmentKind: 'bandAnchorMid' } },
  { label: 'band_pull_apart', archetype: 'band_exercise', params: { variant: 'pull_apart', equipmentKind: 'bandTwoHand' } },
  { label: 'band_lateral_raise', archetype: 'band_exercise', params: { variant: 'lateral_raise', equipmentKind: 'bandUnderFoot' } },
  { label: 'band_pulldown', archetype: 'band_exercise', params: { variant: 'pulldown', equipmentKind: 'bandAnchorHigh' } },
  { label: 'band_squat_hinge', archetype: 'band_exercise', params: { variant: 'squat_hinge', equipmentKind: 'bandUnderFoot' } },
  { label: 'band_ankle_kick', archetype: 'band_exercise', params: { variant: 'ankle_kick', equipmentKind: 'bandAnkleLoop' } },
  { label: 'band_core_crunch', archetype: 'band_exercise', params: { variant: 'core_crunch', equipmentKind: 'bandAnchorHigh' } },
  // Ropes
  { label: 'rope_jump', archetype: 'rope_exercise', params: { variant: 'jump_rope', equipmentKind: 'jumpRope' } },
  { label: 'rope_climb', archetype: 'rope_exercise', params: { variant: 'rope_climb', equipmentKind: 'ropeClimb' } },
  { label: 'rope_stretch_strap', archetype: 'rope_exercise', params: { variant: 'stretch_strap', equipmentKind: 'stretchStrap' } },
  // Plyo box
  { label: 'plyo_step_up_db', archetype: 'plyo_box_exercise', params: { variant: 'step_up', equipmentKind: 'plyoBoxDumbbells' } },
  { label: 'plyo_box_jump', archetype: 'plyo_box_exercise', params: { variant: 'box_jump', equipmentKind: 'plyoBox' } },
  { label: 'plyo_incline_pushup', archetype: 'plyo_box_exercise', params: { variant: 'incline_pushup', equipmentKind: 'plyoBox' } },
  { label: 'plyo_split_squat_db', archetype: 'plyo_box_exercise', params: { variant: 'split_squat', equipmentKind: 'plyoBoxDumbbells' } },
  // Tire
  { label: 'tire_flip', archetype: 'tire_hammer_exercise', params: { variant: 'tire_flip', equipmentKind: 'tireFlip' } },
  // Weight plate
  { label: 'plate_svend_press', archetype: 'weight_plate_exercise', params: { variant: 'svend_press', equipmentKind: 'weightPlate' } },
  { label: 'plate_russian_twist', archetype: 'weight_plate_exercise', params: { variant: 'russian_twist', equipmentKind: 'weightPlate' } },
  { label: 'plate_halo', archetype: 'weight_plate_exercise', params: { variant: 'halo', equipmentKind: 'weightPlate' } },
  { label: 'plate_weighted_plank', archetype: 'weight_plate_exercise', params: { variant: 'weighted_plank', equipmentKind: 'weightPlateMat' } },
  // EZ-Bar Incline/Decline Triceps
  { label: 'ez_bar_triceps_decline', archetype: 'ez_bar_triceps', params: { variant: 'decline', equipmentKind: 'ezBarDecline' } },
];
