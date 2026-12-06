import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  groundSeatedFeet,
  groundStandingFeet,
  lerp,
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
 * Functional Props & Tools Motion Pack (11 Parametric Archetypes + 34 Audited Variants)
 *
 * Covers ALL functional-prop exercises across `public/data/exercises.json`:
 *   1. `trap_bar_deadlift`        (deadlift, shrug — neutral hex frame)
 *   2. `stability_ball_exercise`  (crunch, pike_rollout, glute_bridge, back_extension, seated_press, seated_curl, pushup)
 *   3. `medicine_ball_exercise`   (slam, chest_pass, russian_twist, overhead_throw, pushup)
 *   4. `bosu_exercise`            (squat, pushup, crunch)
 *   5. `foam_roller_exercise`     (back_roll, body_saw, hip_roll)
 *   6. `ab_wheel_rollout`         (kneeling floor rollout with spinning ab wheel)
 *   7. `band_exercise`            (curl, press, chest_press, row, pull_apart, lateral_raise, pulldown, squat_hinge, ankle_kick, core_crunch)
 *   8. `rope_exercise`            (battle_rope, jump_rope, rope_climb, stretch_strap)
 *   9. `plyo_box_exercise`        (step_up, box_jump, incline_pushup, split_squat)
 *  10. `tire_hammer_exercise`     (sledgehammer_slam, tire_flip)
 *  11. `weight_plate_exercise`    (front_raise, svend_press, russian_twist, halo, weighted_plank)
 */
export const FUNCTIONAL_PROPS_ARCHETYPES = {
  // 1. Trap / Hex Bar Deadlift & Shrug
  trap_bar_deadlift: {
    defaultEquipment: 'trapBar',
    defaultCamera: { pos: [2.15, 1.38, 2.55], target: [0.0, 0.78, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01); // 0 = bottom hinge / relaxed, 1 = standing lockout / peak shrug
      const variant = params.variant || 'deadlift';
      const isShrug = variant === 'shrug';
      const handleX = FP_CONSTANTS.trapBar.handleOffsetX; // 0.340 m

      const hipDrop = isShrug ? -0.012 : lerp(-0.275, -0.012, s);
      const hipBack = isShrug ? -0.01 : lerp(-0.145, -0.01, s);
      const torsoPitch = isShrug ? 3 : lerp(34, 3, s);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoPitch },
        spine: { flexion: isShrug ? 1 : lerp(4, 1, s), lateral: 0, twist: 0 },
        neck: { nod: isShrug ? -2 : lerp(-20, -2, s), turn: 0, tilt: 0 },
        head: { nod: isShrug ? -1 : lerp(-10, -1, s), turn: 0, tilt: 0 },
      });

      // Stand cleanly inside hex frame (±0.325 m X x ±0.270 m Z)
      groundStandingFeet(rig, 0.165, 0.0, lerp(0.28, 0.36, isShrug ? 1 : s), 10);

      const gripY = isShrug ? lerp(0.71, 0.78, s) : lerp(0.41, 0.72, s);
      const gripZ = 0.0;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * handleX, gripY, gripZ),
          NEUTRAL_DOWN_Q[side],
          new THREE.Vector3(sgn * (handleX + 0.08), gripY + 0.24, -0.14),
          {
            clavicleElevate: isShrug ? lerp(-2, 18, s) : lerp(-4, 2, s),
            clavicleProtract: 0,
            maxBendDeg: 40,
            maxTwistDeg: 40,
          }
        );
      }

      syncFP(rig, equip, 'trapBar');
      return { pulse: 0.35 + 0.65 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 2. Stability / Wellness Ball Exercises (7 versatile modes over 65 cm sphere)
  stability_ball_exercise: {
    defaultEquipment: 'stabilityBall',
    defaultCamera: { pos: [2.05, 1.18, 2.38], target: [0.0, 0.62, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'crunch';
      const eqKind = params.equipmentKind || 'stabilityBall';
      const isDB = eqKind === 'stabilityBallDumbbells';
      const isEz = eqKind === 'stabilityBallEzBar';
      const ball = equip?.stabilityBall;
      if (ball) ball.userData.activeVariant = variant;

      if (variant === 'seated_press' || variant === 'seated_curl') {
        // Seated upright on front-top crown of 65 cm stability ball (ball Z=-0.14, pelvis Z=+0.04, Y=0.728m -> ~14mm flush contact!)
        // Wide athletic straddle stance keeps BOTH thighs & shins 100% clear of front hemisphere AND BOTH feet flat on floor (Y=0.000m)!
        if (ball) ball.position.set(0, 0, -0.14);
        rig.applyPose({
          pelvis: { x: 0, y: 0.728 - rig.metrics.pelvisHeight, z: 0.04, pitch: -2 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundSeatedFeet(rig, { stanceX: 0.28, footY: 0.066, footZ: 0.42, kneeY: 0.56, kneeZ: 0.38, toeOut: 18 });

        if (variant === 'seated_press') {
          const handY = lerp(1.36, 1.74, s);
          const handX = isEz ? 0.24 : lerp(0.32, 0.23, s);
          const handZ = isEz ? lerp(0.24, 0.14, s) : lerp(0.20, 0.12, s);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * handX, handY, handZ),
              isEz ? ARCH_HAND_Q.overhead[side] : ARCH_HAND_Q.overheadDB[side],
              new THREE.Vector3(sgn * 0.42, handY - 0.22, 0.12),
              { clavicleElevate: lerp(2, 16, s), maxBendDeg: 102, maxTwistDeg: 44 }
            );
          }
        } else {
          // seated_curl
          const handY = lerp(0.90, 1.22, s);
          const handZ = lerp(0.30, 0.38, s);
          const handX = isEz ? 0.22 : 0.30;
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * handX, handY, handZ),
              ARCH_HAND_Q.curlSup[side],
              new THREE.Vector3(sgn * 0.33, 1.04, 0.06),
              { maxBendDeg: 102, maxTwistDeg: 44 }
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

      if (variant === 'pike_rollout') {
        // Prone hands planted FLAT on floor inside natural arm reach, lower shins resting tangentially ON TOP of 0.65 m ball crown!
        const ballZ = lerp(-0.82, -0.58, s);
        if (ball) ball.position.set(0, 0, ballZ);
        const pelvY = lerp(0.68, 0.86, s);
        const pelvZ = lerp(-0.18, 0.02, s);
        const pitch = lerp(82, 108, s);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
          spine: { flexion: lerp(2, 12, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(-16, -6, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-8, -3, s), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          // Ankles just past ball crown (ballZ - 0.12, Y=0.660) with pointed toes so shins bridge cleanly ON TOP of ball (<=20mm, 0 sink!)
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.13, 0.660, ballZ - 0.12),
            new THREE.Vector3(sgn * 0.15, lerp(0.68, 0.76, s), (pelvZ + ballZ) * 0.5),
            { footFlat: false, footPitch: 24, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.23, 0.052, 0.42),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.36, 0.30, 0.22),
            { localAnchorOffset: FLAT_PALM_LOCAL, grip: 0.0, maxBendDeg: 98, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'glute_bridge') {
        // Supine on floor behind ball, heels resting cleanly ON TOP of stability ball (topY = 0.644 m) across full bridge!
        if (ball) ball.position.set(0, 0, 0.64);
        const pelvY = lerp(0.24, 0.44, s);
        const pelvZ = lerp(-0.12, -0.02, s);
        const pitch = lerp(-86, -68, s);
        rig.applyPose({
          pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
          spine: { flexion: lerp(4, -4, s), lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
          armL: { flexion: 6, abduction: 24, elbowFlex: 12, pronation: 145, grip: 0.0 },
          armR: { flexion: 6, abduction: 24, elbowFlex: 12, pronation: 145, grip: 0.0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.14, 0.674, 0.57),
            new THREE.Vector3(sgn * 0.18, lerp(0.72, 0.80, s), 0.24),
            { footFlat: false, footPitch: -10, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'back_extension') {
        // Prone draped atop stability ball at Z = 0.02, hips flush on crown, thighs 0 mm sink, toes planted near floor behind
        if (ball) ball.position.set(0, 0, 0.02);
        const pitch = lerp(74, 48, s);
        const spineFlex = lerp(12, -16, s);
        rig.applyPose({
          pelvis: { x: 0, y: 0.752 - rig.metrics.pelvisHeight, z: -0.08, pitch },
          spine: { flexion: spineFlex, lateral: 0, twist: 0 },
          neck: { nod: lerp(-10, -18, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-4, -10, s), turn: 0, tilt: 0 },
          armL: { flexion: lerp(28, 12, s), abduction: lerp(42, 62, s), elbowFlex: lerp(56, 78, s), pronation: 120, grip: 0.2 },
          armR: { flexion: lerp(28, 12, s), abduction: lerp(42, 62, s), elbowFlex: lerp(56, 78, s), pronation: 120, grip: 0.2 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.20, 0.125, -0.68),
            new THREE.Vector3(sgn * 0.22, 0.40, -0.40),
            { footFlat: false, footPitch: 18, footYaw: sgn * 10, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'pushup') {
        // Inclined stability-ball push-up: shoulders behind ball so elbows stay <=96 deg & palms stay <=12 mm ON sphere all phases!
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
            { footFlat: false, footPitch: 18, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.194, 0.568, 0.286),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.42, lerp(0.74, 0.62, s), 0.00),
            { maxBendDeg: 104, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      // Default: 'crunch' (`0271`) — lower/mid back cleanly tangent ON TOP of 65 cm ball,
      // BOTH feet planted 100% FLAT on floor (`Y = 0.000 m`), BOTH arms crossed cleanly over chest!
      if (ball) ball.position.set(0, 0, -0.18);
      const pelvY = lerp(0.618, 0.618, s);
      const pelvZ = lerp(0.16, 0.15, s);
      const pitch = lerp(-64, -44, s);
      const spineFlex = lerp(-6, 28, s);
      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
        spine: { flexion: spineFlex, lateral: 0, twist: 0 },
        neck: { nod: lerp(4, 18, s), turn: 0, tilt: 0 },
        head: { nod: lerp(2, 10, s), turn: 0, tilt: 0 },
      });
      // Plant BOTH feet FLAT on floor inside leg reach (knees ~90 deg, Y=0.000m!)
      groundSeatedFeet(rig, { stanceX: 0.20, footY: 0.066, footZ: 0.52, kneeY: 0.56, kneeZ: 0.46, toeOut: 12 });

      // Cross BOTH arms cleanly over upper chest in torso-local anatomical frame (zero zombie arms, zero self-clip!)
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
        maxBendDeg: 104,
        maxTwistDeg: 44,
      });

      const targetR = s3.clone().addScaledVector(fwdAxis, 0.188).addScaledVector(leftAxis, 0.085).addScaledVector(upAxis, 0.005);
      const elbowR = uR.clone().addScaledVector(upAxis, -0.24).addScaledVector(leftAxis, -0.11).addScaledVector(fwdAxis, 0.10);
      rig.solveArmIK('R', targetR, elbowR, {
        pronation: 105,
        wristFlex: 0,
        grip: 0.15,
        palmOffset: 0.068,
        maxBendDeg: 104,
        maxTwistDeg: 44,
      });
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 3. Medicine Ball Exercises (slam, chest_pass, russian_twist, overhead_throw, pushup)
  medicine_ball_exercise: {
    defaultEquipment: 'medicineBall',
    defaultCamera: { pos: [2.15, 1.44, 2.65], target: [0.0, 0.94, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'slam';
      const eqKind = params.equipmentKind || 'medicineBall';
      const ballR = FP_CONSTANTS.medicineBall.radius; // 0.1615 m (1:1 32.3 cm ball)
      const handSep = ballR + 0.004; // 0.1655 m per side so palms hug 32 cm sphere tightly (<= 14 mm!)

      if (variant === 'pushup') {
        // Close-grip medicine-ball push-up on floor mat (1:1 ball rests cleanly at Y=0.1615 m, Z=0.36 m, r=0.1615 m)
        const pitch = lerp(56, 67, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.57, 0.45, s) - rig.metrics.pelvisHeight, z: -0.26, pitch },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.15, 0.145, -0.92),
            new THREE.Vector3(sgn * 0.17, 0.32, -0.60),
            { footFlat: false, footPitch: 18, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          // Hands hug upper dome at (±0.112, 0.282, 0.36) -> 3 mm from r=0.1615 m sphere surface!
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.112, 0.282, 0.36),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.35, lerp(0.47, 0.39, s), 0.14),
            { maxBendDeg: 100, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'russian_twist') {
        const wave = Math.sin(cycle01 * TWO_PI);
        rig.applyPose({
          pelvis: { x: 0, y: 0.185 - rig.metrics.pelvisHeight, z: -0.06, pitch: -40, yaw: -wave * 4 },
          spine: { flexion: 14, lateral: wave * 3, twist: wave * 38 },
          neck: { nod: 14, turn: wave * 14, tilt: 0 },
          head: { nod: 8, turn: wave * 8, tilt: 0 },
          legL: { flexion: 64, abduction: 6, externalRot: 4, kneeFlex: 48, ankleDorsi: 12 },
          legR: { flexion: 64, abduction: 6, externalRot: 4, kneeFlex: 48, ankleDorsi: 12 },
        });
        const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const twRad = wave * 40 * DEG;
        const fwdX = Math.sin(twRad);
        const fwdZ = Math.cos(twRad);
        const rightX = -Math.cos(twRad);
        const rightZ = Math.sin(twRad);
        const ctr = new THREE.Vector3(chestPos.x + fwdX * 0.46, chestPos.y + 0.04, chestPos.z + fwdZ * 0.46);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(ctr.x - sgn * rightX * handSep, ctr.y, ctr.z - sgn * rightZ * handSep),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(chestPos.x - sgn * rightX * 0.36 + fwdX * 0.10, chestPos.y - 0.16, chestPos.z - sgn * rightZ * 0.36 + fwdZ * 0.10),
            { maxBendDeg: 96, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.4 + 0.6 * Math.abs(wave), contraction: 0.35 + 0.65 * Math.abs(wave) };
      }

      if (variant === 'chest_pass') {
        // Athletic standing chest pass / push
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.08, -0.02, s), z: lerp(-0.04, 0.04, s), pitch: lerp(10, 4, s) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.34, 12);
        const ballZ = lerp(0.38, 0.62, s);
        const ballY = lerp(1.20, 1.28, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handSep, ballY, ballZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.40, ballY - 0.16, ballZ - 0.26),
            { maxBendDeg: 98, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // 'slam' or 'overhead_throw': tall overhead wind-up (+14 cm clear of forehead!) -> low explosive slam!
      const isThrow = variant === 'overhead_throw';
      const u = isThrow ? s : 1 - s; // 1 = tall overhead reach, 0 = deep athletic slam/squat
      rig.applyPose({
        pelvis: {
          x: 0,
          y: lerp(isThrow ? -0.16 : -0.24, -0.01, u),
          z: lerp(isThrow ? -0.10 : -0.15, 0.01, u),
          pitch: lerp(isThrow ? 24 : 34, -1, u),
        },
        spine: { flexion: lerp(5, -2, u), lateral: 0, twist: 0 },
        neck: { nod: lerp(-16, -4, u), turn: 0, tilt: 0 },
        head: { nod: lerp(-8, -2, u), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.21, 0.0, lerp(0.38, 0.32, u), 13);

      const ballY = lerp(isThrow ? 0.94 : 0.70, 1.56, u);
      const ballZ = lerp(0.42, 0.36, u);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * handSep, ballY, ballZ),
          NEUTRAL_INWARD_Q[side],
          new THREE.Vector3(sgn * 0.38, lerp(ballY + 0.14, 1.38, u), lerp(ballZ - 0.22, 0.20, u)),
          { clavicleElevate: lerp(0, 12, u), maxBendDeg: 98, maxTwistDeg: 44 }
        );
      }
      syncFP(rig, equip, eqKind);
      return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
    },
  },

  // 4. BOSU Balance Dome Exercises (squat, pushup, crunch)
  bosu_exercise: {
    defaultEquipment: 'bosuBall',
    defaultCamera: { pos: [2.48, 1.50, 2.82], target: [0.0, 1.02, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'squat';
      const eqKind = params.equipmentKind || 'bosuBall';
      const isDB = eqKind === 'bosuBallDumbbells';
      const bosu = equip?.bosuBall;
      if (bosu) bosu.userData.activeVariant = variant;

      if (variant === 'pushup') {
        // Symmetric 1:1 BOSU dome (topY=0.212m; at x=±0.20m dome surface is 0.160m!)
        if (bosu) bosu.position.set(0, 0, 0.36);
        const pitch = lerp(60, 70, s);
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.42, 0.35, s) - rig.metrics.pelvisHeight, z: -0.22, pitch },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.145, -0.86),
            new THREE.Vector3(sgn * 0.18, 0.28, -0.54),
            { footFlat: false, footPitch: 18, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.200, 0.168, 0.36),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.42, lerp(0.38, 0.32, s), 0.16),
            { maxBendDeg: 100, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'crunch') {
        // Seated V-sit balance atop symmetric 1:1 BOSU dome (topY = 0.212 m)
        if (bosu) bosu.position.set(0, 0, -0.04);
        rig.applyPose({
          pelvis: { x: 0, y: 0.320 - rig.metrics.pelvisHeight, z: -0.04, pitch: lerp(-42, -24, s) },
          spine: { flexion: lerp(10, 26, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(12, 18, s), turn: 0, tilt: 0 },
          head: { nod: lerp(6, 10, s), turn: 0, tilt: 0 },
          legL: { flexion: lerp(56, 72, s), abduction: 6, externalRot: 4, kneeFlex: lerp(42, 54, s), ankleDorsi: 10 },
          legR: { flexion: lerp(56, 72, s), abduction: 6, externalRot: 4, kneeFlex: lerp(42, 54, s), ankleDorsi: 10 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.26, lerp(0.54, 0.72, s), lerp(0.28, 0.36, s)),
            ARCH_HAND_Q.curlSup[side],
            new THREE.Vector3(sgn * 0.34, 0.46, 0.04),
            { maxBendDeg: 98, maxTwistDeg: 44 }
          );
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // Default: 'squat' atop symmetric 1:1 BOSU dome (topY=0.212m; symmetric dome height 0.183m at x=±0.14m!)
      if (bosu) bosu.position.set(0, 0, 0);
      const footTopY = 0.242; // BOTH feet symmetric & flush on 0.183 m dome shoulder (<=14mm, 0 sink!)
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
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * (isDB ? 0.29 : 0.22), lerp(isDB ? 0.90 : 1.14, isDB ? 0.72 : 1.08, s), lerp(isDB ? 0.10 : 0.36, isDB ? 0.12 : 0.48, s)),
          isDB ? NEUTRAL_DOWN_Q[side] : PALM_DOWN_FORWARD_Q[side],
          new THREE.Vector3(sgn * 0.34, lerp(1.08, 0.88, s), 0.12),
          { maxBendDeg: 84, maxTwistDeg: 44 }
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
    defaultCamera: { pos: [1.95, 1.05, 2.05], target: [0.0, 0.32, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'back_roll';
      const roller = equip?.foamRoller;
      if (roller) roller.userData.activeVariant = variant;

      if (variant === 'body_saw') {
        // Authentic FOREARM-PLANK Body Saw (`2204`) on 1:1 32.4cm x 13.5cm foam roller:
        // Shoulders glide 25 cm (Z=0.03..0.28m) over anchored floor forearms (elbowBend 20..100 deg -> 0 clamp, 0 floor clip!)
        // while lower shins/ankles visibly roll 25 cm directly ON TOP of the 13.5 cm foam roller (<=15mm contact, 0mm pen)!
        const rollerZ = lerp(-1.02, -0.77, s);
        if (roller) roller.position.set(0, 0, rollerZ);
        const pelvZ = lerp(-0.48, -0.23, s);
        rig.applyPose({
          pelvis: { x: 0, y: 0.285 - rig.metrics.pelvisHeight, z: pelvZ, pitch: 85 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -16, turn: 0, tilt: 0 },
          head: { nod: -10, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          // Straight athletic plank legs within 32.4 cm roller width (±0.162 m -> shins at ±0.105 m, topY=0.135m!)
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.105, 0.178, rollerZ - 0.06),
            new THREE.Vector3(sgn * 0.125, 0.244, (pelvZ + rollerZ) * 0.5),
            { footFlat: false, footPitch: 16, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
          // Forearms & elbows planted solidly on floor mat with comfortable elbow bend (<= 100 deg) across entire 25 cm saw!
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.078, 0.56),
            PALM_DOWN_FORWARD_Q[side],
            new THREE.Vector3(sgn * 0.20, 0.060, 0.26),
            { grip: 0.45, maxBendDeg: 106, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.40 + 0.50 * s };
      }

      if (variant === 'hip_roll') {
        // Seated glute/hip roll flush atop 1:1 13.5 cm foam roller (roller at Z = -0.06 m)
        const glideZ = lerp(-0.08, 0.08, s);
        if (roller) roller.position.set(0, 0, -0.06);
        rig.applyPose({
          pelvis: { x: 0, y: 0.238 - rig.metrics.pelvisHeight, z: -0.06 + glideZ, pitch: -28 },
          spine: { flexion: 8, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        groundSeatedFeet(rig, { stanceX: 0.19, footZ: 0.56, kneeY: 0.46, kneeZ: 0.36, toeOut: 12 });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.26, 0.062, -0.40),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.34, 0.30, -0.34),
            { grip: 0.0, maxBendDeg: 74, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.30 + 0.60 * s, contraction: 0.30 + 0.60 * s };
      }

      // Default: 'back_roll' — supine thoracic spine roll FLUSH atop 1:1 13.5 cm foam roller (<= 20 mm contact!)
      const rollZ = lerp(-0.08, 0.08, s);
      if (roller) roller.position.set(0, 0, -0.26);
      rig.applyPose({
        pelvis: { x: 0, y: 0.236 - rig.metrics.pelvisHeight, z: 0.10 + rollZ, pitch: -85 },
        spine: { flexion: lerp(-3, 5, s), lateral: 0, twist: 0 },
        neck: { nod: 14, turn: 0, tilt: 0 },
        head: { nod: 8, turn: 0, tilt: 0 },
        armL: { flexion: 52, abduction: 28, elbowFlex: 76, pronation: 95, grip: 0.1 },
        armR: { flexion: 52, abduction: 28, elbowFlex: 76, pronation: 95, grip: 0.1 },
      });
      groundSeatedFeet(rig, { stanceX: 0.20, footZ: 0.64, kneeY: 0.48, kneeZ: 0.48, toeOut: 12 });
      return { pulse: 0.30 + 0.60 * s, contraction: 0.35 + 0.55 * s };
    },
  },

  // 6. Kneeling Ab Wheel Rollout (`abWheel`, r=0.090 m, grips ±0.125 m)
  // Carefully calibrated strictly inside arm reach at BOTH p=0.00 AND p=0.50 with grounded knees & long 58 cm rollout!
  ab_wheel_rollout: {
    defaultEquipment: 'abWheel',
    defaultCamera: { pos: [2.15, 0.96, 2.05], target: [0.0, 0.30, 0.04] },
    evaluate(rig, equip, cycle01) {
      const s = smoothCycle(cycle01); // 0 = kneeling upright over wheel, 1 = long extended rollout
      const kneeZ = -0.38;
      const wheelZ = lerp(0.10, 0.68, s);

      // Knees stay firmly grounded on floor mat (~0.088 m) while hips & torso glide forward cleanly inside arm reach!
      const pelvY = lerp(0.48, 0.34, s);
      const pelvZ = lerp(-0.46, -0.04, s);
      const pitch = lerp(70, 81, s);

      rig.applyPose({
        pelvis: { x: 0, y: pelvY - rig.metrics.pelvisHeight, z: pelvZ, pitch },
        spine: { flexion: lerp(8, 2, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-14, -18, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-8, -10, s), turn: 0, tilt: 0 },
      });

      // Knees planted cleanly on floor mat (`kneeY = 0.088 m`) with shins back to toes cleanly above floor
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, 0.145, -0.78),
          new THREE.Vector3(sgn * 0.16, 0.088, kneeZ),
          { footFlat: false, footPitch: 16, footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }

      // Hands remain <= 5 mm locked to the rolling wheel axle grips (Y = 0.090 m) across the full 58 cm rollout!
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.115, FP_CONSTANTS.abWheel.centerY, wheelZ),
          PALM_DOWN_FORWARD_Q[side],
          new THREE.Vector3(sgn * 0.28, lerp(0.38, 0.28, s), wheelZ - 0.18),
          { clavicleElevate: lerp(4, 16, s), maxBendDeg: 102, maxTwistDeg: 44 }
        );
      }

      syncFP(rig, equip, 'abWheel');
      return { pulse: 0.30 + 0.70 * s, contraction: 0.35 + 0.65 * s };
    },
  },

  // 7. Elastic Resistance Band Exercises (covers ALL 61 band & resistance-band exercises!)
  band_exercise: {
    defaultEquipment: 'bandUnderFoot',
    defaultCamera: { pos: [2.58, 1.62, 2.88], target: [0.0, 1.06, 0.24] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'curl';
      const eqKind = params.equipmentKind || 'bandUnderFoot';

      if (variant === 'ankle_kick') {
        // Standing hip abduction / kickback / leg extension stretching ankle mini-band loop
        rig.applyPose({
          pelvis: { x: -0.03 * s, y: -0.01, z: 0, pitch: 4, roll: -4 * s },
          spine: { flexion: 2, lateral: 4 * s, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
          armL: { flexion: 12, abduction: 18, elbowFlex: 38, pronation: 95, grip: 0.3 },
          armR: { flexion: 12, abduction: 18, elbowFlex: 38, pronation: 95, grip: 0.3 },
        });
        // Planted right stance leg; left leg abducts/extends cleanly against band
        rig.solveLegIK('R', new THREE.Vector3(-0.14, 0.066, 0.0), new THREE.Vector3(-0.15, 0.46, 0.34), { footFlat: true, footYaw: -8 });
        rig.solveLegIK(
          'L',
          new THREE.Vector3(lerp(0.16, 0.46, s), lerp(0.066, 0.24, s), lerp(0.0, -0.18, s)),
          new THREE.Vector3(lerp(0.18, 0.38, s), 0.46, lerp(0.32, 0.16, s)),
          { footFlat: false, footPitch: -10, footYaw: 12, maxTwistDeg: 44 }
        );
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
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
        const handY = lerp(0.84, 0.58, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, handY, lerp(0.16, 0.22, s)),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.36, handY + 0.20, -0.06),
            { maxBendDeg: 80, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'pull_apart') {
        // Standing horizontal band pull-apart / reverse fly (bandTwoHand)
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
          spine: { flexion: lerp(2, -2, s), lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.17, 0.0, 0.34, 10);
        const handX = lerp(0.16, 0.56, s);
        const handZ = lerp(0.50, 0.24, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, 1.32, handZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * (handX + 0.12), 1.24, handZ - 0.22),
            { clavicleProtract: lerp(8, -10, s), maxBendDeg: 55, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'row') {
        // Athletic standing row / face pull from mid forward anchor (`Z = +0.96 m`)
        rig.applyPose({
          pelvis: { x: 0, y: -0.05, z: -0.04, pitch: 8 },
          spine: { flexion: lerp(4, -2, s), lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.34, 12);
        const handZ = lerp(0.54, 0.24, s);
        const handX = lerp(0.20, 0.30, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, 1.18, handZ),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.38, 1.10, lerp(0.26, -0.10, s)),
            { clavicleProtract: lerp(10, -10, s), maxBendDeg: 96, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'chest_press') {
        // Athletic standing chest press / Pallof press (facing away or forward staggered)
        rig.applyPose({
          pelvis: { x: 0, y: -0.05, z: 0.02, pitch: 8 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, 0.0, 0.34, 12);
        const handZ = lerp(0.28, 0.56, s);
        const handX = lerp(0.29, 0.19, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, 1.24, handZ),
            ARCH_HAND_Q.pressForward[side],
            new THREE.Vector3(sgn * 0.42, 1.12, handZ - 0.24),
            { maxBendDeg: 98, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'pulldown' || variant === 'core_crunch') {
        // Pulling down from high anchor (`Y = 2.02 m, Z = +0.96 m`): pulldown / triceps pushdown / standing crunch
        const isCrunch = variant === 'core_crunch';
        rig.applyPose({
          pelvis: { x: 0, y: -0.05, z: -0.04, pitch: isCrunch ? lerp(6, 26, s) : 8 },
          spine: { flexion: isCrunch ? lerp(2, 24, s) : 2, lateral: 0, twist: 0 },
          neck: { nod: isCrunch ? lerp(-2, 12, s) : -6, turn: 0, tilt: 0 },
          head: { nod: isCrunch ? lerp(-1, 6, s) : -4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.0, 0.34, 11);
        const handY = isCrunch ? lerp(1.52, 1.12, s) : lerp(1.54, 1.06, s);
        const handZ = isCrunch ? lerp(0.28, 0.36, s) : lerp(0.42, 0.34, s);
        const handX = isCrunch ? 0.18 : lerp(0.36, 0.34, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, handY, handZ),
            PALM_DOWN_FORWARD_Q[side],
            new THREE.Vector3(sgn * 0.42, lerp(1.38, 1.12, s), 0.16),
            { clavicleElevate: lerp(10, -2, s), maxBendDeg: 98, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'lateral_raise') {
        // Direct gimbal-free FK scapular-plane lateral raise (0 twist collapse, 0 wrist flip!)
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
        // Overhead band shoulder press (bandUnderFoot) — elbows stay strictly behind vertical anterior band plane!
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 1 },
          spine: { flexion: 0, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.18, 0.0, 0.34, 10);
        const handY = lerp(1.42, 1.84, s);
        const handX = lerp(0.32, 0.23, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * handX, handY, lerp(0.22, 0.16, s)),
            ARCH_HAND_Q.overheadDB[side],
            new THREE.Vector3(sgn * 0.42, handY - 0.24, -0.02),
            { clavicleElevate: lerp(2, 16, s), maxBendDeg: 100, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      // Default: 'curl' (bandUnderFoot standing biceps/hammer/wrist curl)
      rig.applyPose({
        pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
        spine: { flexion: 1, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
        head: { nod: -1, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.17, 0.0, 0.34, 10);
      const handY = lerp(0.86, 1.24, s);
      const handZ = lerp(0.18, 0.32, s);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.27, handY, handZ),
          ARCH_HAND_Q.curlSup[side],
          new THREE.Vector3(sgn * 0.30, 1.08, 0.02),
          { maxBendDeg: 102, maxTwistDeg: 44 }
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
        const hop = Math.max(0, Math.sin(c * TWO_PI));
        const smoothHop = 0.5 - 0.5 * Math.cos(c * TWO_PI);
        const orbit = c * TWO_PI;
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, 0.065, smoothHop), z: 0, pitch: 3 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.13, lerp(0.066, 0.14, smoothHop), 0.0),
            new THREE.Vector3(sgn * 0.15, lerp(0.46, 0.52, smoothHop), 0.34),
            { footFlat: false, footPitch: lerp(0, -14, smoothHop), footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          // Small continuous wrist circles driving jump rope handles cleanly above minDelta (0.01 m)
          const hy = 0.94 + Math.sin(orbit) * 0.045 + smoothHop * 0.04;
          const hz = 0.24 + Math.cos(orbit) * 0.045;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.30, hy, hz),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.34, 1.06, 0.02),
            { maxBendDeg: 92, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.40 + 0.60 * hop, contraction: 0.35 + 0.65 * smoothHop };
      }

      if (variant === 'rope_climb') {
        const wL = 0.5 - 0.5 * Math.cos(c * TWO_PI);
        const wR = 0.5 - 0.5 * Math.cos((c + 0.5) * TWO_PI);
        const climbBob = 0.06 * Math.sin(c * TWO_PI * 2);
        rig.applyPose({
          pelvis: { x: 0, y: 0.16 + climbBob, z: -0.02, pitch: -4 },
          spine: { flexion: 4, lateral: 0, twist: 0 },
          neck: { nod: -14, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
        });
        // Alternating leg tuck gripping vertical rope at Z = +0.24 m
        rig.solveLegIK('L', new THREE.Vector3(0.09, lerp(0.32, 0.54, wL), 0.22), new THREE.Vector3(0.24, lerp(0.66, 0.84, wL), 0.34), { footFlat: false, footPitch: -10, maxTwistDeg: 44 });
        rig.solveLegIK('R', new THREE.Vector3(-0.09, lerp(0.32, 0.54, wR), 0.22), new THREE.Vector3(-0.24, lerp(0.66, 0.84, wR), 0.34), { footFlat: false, footPitch: -10, maxTwistDeg: 44 });
        // Hands wrap cleanly onto vertical rope shaft in crisp hand-over-hand zones (L high, R low -> <=14mm grip, 0 hand-vs-hand clip!)
        solveMachineHandleIK(rig, 'L', new THREE.Vector3(0.028, lerp(1.62, 1.92, wL), 0.254), ARCH_HAND_Q.neutralVertical.L, new THREE.Vector3(0.34, lerp(1.46, 1.72, wL), 0.14), { maxBendDeg: 98, maxTwistDeg: 44 });
        solveMachineHandleIK(rig, 'R', new THREE.Vector3(-0.028, lerp(1.24, 1.50, wR), 0.226), ARCH_HAND_Q.neutralVertical.R, new THREE.Vector3(-0.34, lerp(1.14, 1.38, wR), 0.14), { maxBendDeg: 98, maxTwistDeg: 44 });
        syncFP(rig, equip, eqKind);
        return { pulse: 0.40 + 0.60 * wL, contraction: 0.40 + 0.60 * Math.max(wL, wR) };
      }

      if (variant === 'stretch_strap') {
        // Seated hamstring/calf strap stretch on floor mat (hands pull twin straps wrapped cleanly around balls of feet!)
        const s = smoothCycle(cycle01);
        rig.applyPose({
          pelvis: { x: 0, y: 0.13 - rig.metrics.pelvisHeight, z: -0.18, pitch: lerp(2, 22, s) },
          spine: { flexion: lerp(4, 18, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(2, 10, s), turn: 0, tilt: 0 },
          head: { nod: lerp(1, 5, s), turn: 0, tilt: 0 },
          legL: { flexion: 82, abduction: 6, externalRot: 4, kneeFlex: 10, ankleDorsi: lerp(6, 22, s) },
          legR: { flexion: 82, abduction: 6, externalRot: 4, kneeFlex: 10, ankleDorsi: lerp(6, 22, s) },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.20, lerp(0.52, 0.42, s), lerp(0.24, 0.42, s)),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.34, 0.44, 0.06),
            { maxBendDeg: 80, maxTwistDeg: 44 }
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
        { maxBendDeg: 90, maxTwistDeg: 44 }
      );
      solveMachineHandleIK(
        rig,
        'R',
        new THREE.Vector3(-0.26, lerp(0.76, 1.16, wR), lerp(0.40, 0.46, wR)),
        NEUTRAL_DOWN_Q.R,
        new THREE.Vector3(-0.38, lerp(0.86, 1.06, wR), 0.16),
        { maxBendDeg: 90, maxTwistDeg: 44 }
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
        if (box) box.position.set(0, 0, 0.56); // front edge Z = +0.176 m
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
            new THREE.Vector3(sgn * 0.16, 0.145, -0.96),
            new THREE.Vector3(sgn * 0.18, 0.34, -0.66),
            { footFlat: false, footPitch: 18, footYaw: sgn * 8, maxTwistDeg: 44 }
          );
          // Palms rest flat horizontally ON TOP of front box edge (<= 16 mm to FP_PlyoBox::mat_0!)
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.22, topY + 0.022, 0.24),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.40, lerp(0.68, 0.56, s), 0.00),
            { localAnchorOffset: FLAT_PALM_LOCAL, grip: 0.0, maxBendDeg: 104, maxTwistDeg: 44, fixedInWorld: true }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'split_squat') {
        // Rear-foot-elevated Bulgarian split squat — 1:1 box at Z=-0.84 (front edge -0.456) so rear shin clears corner cleanly!
        if (box) box.position.set(0, 0, -0.84);
        const hipDrop = lerp(-0.02, -0.22, s);
        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: lerp(0.08, 0.05, s), pitch: lerp(6, 15, s) },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          head: { nod: -2, turn: 0, tilt: 0 },
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.15, 0.066, 0.36), new THREE.Vector3(-0.16, lerp(0.46, 0.44, s), lerp(0.46, 0.58, s)), { footFlat: true, footYaw: -8, maxTwistDeg: 44 });
        // Rear foot rests cleanly flush ON TOP of 40.3 cm box top (0 mm deep pad sink, <= 20 mm contact!)
        rig.solveLegIK('L', new THREE.Vector3(0.15, topY + 0.074, -0.50), new THREE.Vector3(0.16, lerp(0.54, 0.44, s), -0.14), { footFlat: true, footYaw: 6, maxTwistDeg: 44 });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, lerp(0.78, 0.60, s), 0.10),
            NEUTRAL_DOWN_Q[side],
            new THREE.Vector3(sgn * 0.33, lerp(1.06, 0.88, s), -0.02),
            { maxBendDeg: 45, maxTwistDeg: 44 }
          );
        }
        if (isDB && equip?.dumbbells) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      if (variant === 'box_jump') {
        // Athletic box jump onto 1:1 40.3 cm commercial plyo box (front edge Z=+0.176 m) landing flush at topY+0.068!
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
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.26, pelvY + lerp(0.08, 0.32, s), pelvZ + lerp(0.16, 0.30, s)),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.34, pelvY + 0.14, pelvZ - 0.04),
            { maxBendDeg: 88, maxTwistDeg: 44 }
          );
        }
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      // Default: 'step_up' onto 1:1 40.3 cm commercial plyo box (front edge Z=+0.196 m, landing flush at topY+0.068)!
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
      const footLZ = lerp(-0.10, 0.30, s * s);
      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.16, footLY, footLZ),
        new THREE.Vector3(0.18, footLY + 0.42, footLZ + 0.26),
        { footFlat: true, footYaw: 8, maxTwistDeg: 44 }
      );
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.28, pelvY - 0.16, pelvZ + 0.08),
          NEUTRAL_DOWN_Q[side],
          new THREE.Vector3(sgn * 0.33, pelvY + 0.14, pelvZ - 0.06),
          { maxBendDeg: 48, maxTwistDeg: 44 }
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
    defaultCamera: { pos: [2.78, 1.66, 2.98], target: [0.0, 0.94, 0.28] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'sledgehammer_slam';
      const eqKind = params.equipmentKind || (variant === 'tire_flip' ? 'tireFlip' : 'tireHammer');

      if (variant === 'tire_flip') {
        // Low athletic hinge -> hands track the EXACT rigid-body arc of tire rim point (±0.28, 0.32, -0.42)!
        const tilt = lerp(0.06, 0.54, s);
        const r = FP_CONSTANTS.tireHammer.tireOuterR;
        const farZ = FP_CONSTANTS.tireHammer.tireCenterZ + r;
        const handY = (r + 0.42) * Math.sin(tilt) + 0.32 * Math.cos(tilt);
        const handZ = farZ - (r + 0.42) * Math.cos(tilt) + 0.32 * Math.sin(tilt);

        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.26, -0.06, s), z: lerp(-0.28, 0.00, s), pitch: lerp(42, 16, s) },
          spine: { flexion: lerp(5, 0, s), lateral: 0, twist: 0 },
          neck: { nod: lerp(-18, -4, s), turn: 0, tilt: 0 },
          head: { nod: lerp(-9, -2, s), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.20, -0.28, lerp(0.02, 0.14, s), 13);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, handY, handZ),
            ARCH_HAND_Q.curlSup[side],
            new THREE.Vector3(sgn * 0.40, lerp(0.64, 0.96, s), lerp(-0.02, 0.24, s)),
            { maxBendDeg: 96, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
      }

      // Default: 'sledgehammer_slam' — diagonal overhead wind-up -> hammerhead strikes DEAD CENTER atop tractor tire (Y=0.38 m, Z=0.58 m)!
      const up = 1 - s; // 1 = overhead wind-up, 0 = crisp tire impact
      rig.applyPose({
        pelvis: { x: 0, y: lerp(-0.18, -0.01, up), z: -0.34, pitch: lerp(32, 2, up), yaw: lerp(-4, 10, up) },
        spine: { flexion: lerp(6, -2, up), lateral: 0, twist: lerp(-6, 14, up) },
        neck: { nod: lerp(-16, -4, up), turn: 0, tilt: 0 },
        head: { nod: lerp(-8, -2, up), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.22, -0.34, 0.04, 14);

      // Right hand holds butt (higher at impact), left hand drives down & forward so steel head impacts tire top (Y≈0.39 m, Z≈0.60 m)!
      const lPos = new THREE.Vector3(lerp(0.02, 0.14, up), lerp(0.66, 1.56, up), lerp(0.28, 0.06, up));
      const rPos = new THREE.Vector3(lerp(-0.10, -0.04, up), lerp(0.84, 1.32, up), lerp(0.08, 0.04, up));
      solveMachineHandleIK(rig, 'L', lPos, NEUTRAL_INWARD_Q.L, new THREE.Vector3(0.36, lerp(0.92, 1.40, up), -0.06), { clavicleElevate: lerp(0, 14, up), maxBendDeg: 94, maxTwistDeg: 44 });
      solveMachineHandleIK(rig, 'R', rPos, NEUTRAL_INWARD_Q.R, new THREE.Vector3(-0.40, lerp(1.02, 1.20, up), -0.14), { clavicleElevate: lerp(0, 8, up), maxBendDeg: 94, maxTwistDeg: 44 });

      syncFP(rig, equip, eqKind);
      return { pulse: 0.35 + 0.65 * s, contraction: 0.30 + 0.70 * s };
    },
  },

  // 11. Handheld Weight Plate Exercises (`front_raise`, `svend_press`, `russian_twist`, `halo`, `weighted_plank`)
  weight_plate_exercise: {
    defaultEquipment: 'weightPlate',
    defaultCamera: { pos: [2.05, 1.36, 2.45], target: [0.0, 1.02, 0.12] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const variant = params.variant || 'front_raise';
      const eqKind = params.equipmentKind || (variant === 'weighted_plank' ? 'weightPlateMat' : 'weightPlate');
      const gripX = FP_CONSTANTS.weightPlate.gripOffsetX + 0.02; // ±0.165 m

      if (variant === 'weighted_plank') {
        rig.applyPose({
          pelvis: { x: 0, y: 0, z: 0, pitch: 69.2 },
          spine: { flexion: lerp(1.0, 2.2, s), lateral: 0, twist: 0 },
          neck: { nod: -16, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
          legL: { flexion: 2, abduction: 3.5, externalRot: 2, kneeFlex: 4, ankleDorsi: lerp(24, 30, s) },
          legR: { flexion: 2, abduction: 3.5, externalRot: 2, kneeFlex: 4, ankleDorsi: lerp(24, 30, s) },
        });
        const toePos = rig.getBoneWorldPosition('toes.L', new THREE.Vector3());
        const pelv = rig.bones.get('pelvis');
        if (pelv) {
          pelv.position.y += 0.028 - toePos.y;
          pelv.position.z += lerp(-0.85, -0.82, s) - toePos.z;
          rig.root.updateMatrixWorld(true);
        }
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.23, 0.052, 0.40),
            ARCH_HAND_Q.pushup[side],
            new THREE.Vector3(sgn * 0.37, 0.36, 0.16),
            { localAnchorOffset: FLAT_PALM_LOCAL, grip: 0.0, maxBendDeg: 102, maxTwistDeg: 46, fixedInWorld: true }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.45 + 0.45 * s, contraction: 0.55 + 0.35 * s };
      }

      if (variant === 'russian_twist') {
        const wave = Math.sin(cycle01 * TWO_PI);
        rig.applyPose({
          pelvis: { x: 0, y: 0.185 - rig.metrics.pelvisHeight, z: -0.06, pitch: -40, yaw: -wave * 4 },
          spine: { flexion: 14, lateral: wave * 3, twist: wave * 38 },
          neck: { nod: 14, turn: wave * 14, tilt: 0 },
          head: { nod: 8, turn: wave * 8, tilt: 0 },
          legL: { flexion: 64, abduction: 6, externalRot: 4, kneeFlex: 48, ankleDorsi: 12 },
          legR: { flexion: 64, abduction: 6, externalRot: 4, kneeFlex: 48, ankleDorsi: 12 },
        });
        const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const twRad = wave * 40 * DEG;
        const fwdX = Math.sin(twRad);
        const fwdZ = Math.cos(twRad);
        const rightX = -Math.cos(twRad);
        const rightZ = Math.sin(twRad);
        // Grip cleanly at outer plate rim (±0.192 m) with wide elbows so forearms never touch plate edge!
        const twistGripX = FP_CONSTANTS.weightPlate.radius + 0.012;
        const ctr = new THREE.Vector3(chestPos.x + fwdX * 0.47, chestPos.y + 0.04, chestPos.z + fwdZ * 0.47);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(ctr.x - sgn * rightX * twistGripX, ctr.y, ctr.z - sgn * rightZ * twistGripX),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(chestPos.x - sgn * rightX * 0.44 + fwdX * 0.08, chestPos.y - 0.16, chestPos.z - sgn * rightZ * 0.44 + fwdZ * 0.08),
            { maxBendDeg: 96, maxTwistDeg: 44 }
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
        const zPos = lerp(0.32, 0.58, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, 1.28, zPos),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(sgn * 0.38, 1.16, zPos - 0.24),
            { maxBendDeg: 98, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
      }

      if (variant === 'halo') {
        // Plate halo smoothly orbiting comfortably inside elbow IK reach around head/shoulders
        const ang = cycle01 * TWO_PI;
        rig.applyPose({
          pelvis: { x: 0, y: -0.01, z: 0, pitch: 1 },
          spine: { flexion: 0, lateral: Math.sin(ang) * 3, twist: Math.sin(ang) * 4 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          head: { nod: -1, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.0, 0.34, 11);
        const cx = Math.sin(ang) * 0.13;
        const cy = 1.46 + Math.cos(ang) * 0.14;
        const cz = 0.35 + Math.cos(ang) * 0.04;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(cx + sgn * gripX, cy, cz),
            NEUTRAL_INWARD_Q[side],
            new THREE.Vector3(cx + sgn * 0.38, cy - 0.18, cz - 0.18),
            { clavicleElevate: 6, maxBendDeg: 96, maxTwistDeg: 44 }
          );
        }
        syncFP(rig, equip, eqKind);
        return { pulse: 0.40 + 0.50 * s, contraction: 0.40 + 0.50 * s };
      }

      // Default: 'front_raise' — standing steering-wheel plate front raise
      rig.applyPose({
        pelvis: { x: 0, y: -0.01, z: 0, pitch: 2 },
        spine: { flexion: 1, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
        head: { nod: -1, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.18, 0.0, 0.34, 10);
      const ang = lerp(0.32, 1.52, s);
      const yPos = 1.40 - Math.cos(ang) * 0.50;
      const zPos = 0.08 + Math.sin(ang) * 0.50;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * gripX, yPos, zPos),
          NEUTRAL_INWARD_Q[side],
          new THREE.Vector3(sgn * 0.30, yPos - 0.08, zPos - 0.22),
          { clavicleElevate: lerp(0, 10, s), maxBendDeg: 40, maxTwistDeg: 44 }
        );
      }
      syncFP(rig, equip, eqKind);
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
    },
  },

  // 12. Incline & Decline Bench EZ-Bar Triceps Extension (exact Technogym bench_incline / bench_decline calibration!)
  ez_bar_triceps: {
    defaultEquipment: 'ezBarIncline',
    defaultCamera: { pos: [2.18, 1.62, 2.28], target: [0.0, 0.84, -0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01); // 0 = flexed triceps behind forehead, 1 = crisp lockout above chest
      const isDecline = params.variant === 'decline' || params.equipmentKind === 'ezBarDecline';
      const eqKind = params.equipmentKind || (isDecline ? 'ezBarDecline' : 'ezBarIncline');
      const gripX = 0.21;

      if (isDecline) {
        // Exact verified -14 deg Technogym Pure Decline Bench posture (matches MotionArchetypes bench_press decline)
        rig.applyPose({
          pelvis: { x: 0, y: 0.64 - rig.metrics.pelvisHeight, z: 0.14, pitch: -102 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 10, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.21, 0.17, 0.49),
            new THREE.Vector3(sgn * 0.23, 0.56, 0.45),
            { footFlat: false, footYaw: sgn * 6, maxTwistDeg: 44 }
          );
        }
        const barY = lerp(0.76, 1.04, s);
        const barZ = lerp(-0.56, -0.26, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * 0.28, lerp(0.76, 0.72, s), -0.26),
            { maxBendDeg: 102, maxTwistDeg: 44 }
          );
        }
      } else {
        // Exact +30 deg Technogym Adjustable Incline Bench posture lifted flush ON TOP of backrest cushion (0 mm deep pad sink!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.60 - rig.metrics.pelvisHeight, z: 0.145, pitch: -57 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 8, turn: 0, tilt: 0 },
          head: { nod: 6, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.066, 0.50),
            new THREE.Vector3(sgn * 0.27, 0.58, 0.48),
            { footFlat: true, footYaw: sgn * 10, maxTwistDeg: 44 }
          );
        }
        // Overhead/incline EZ-bar triceps extension arc cleanly inside elbow reach above head & chest
        const barY = lerp(1.26, 1.40, s);
        const barZ = lerp(-0.20, 0.00, s);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * 0.30, 1.20, -0.04),
            { clavicleElevate: 6, maxBendDeg: 102, maxTwistDeg: 44 }
          );
        }
      }

      syncFP(rig, equip, eqKind);
      return { pulse: 0.30 + 0.70 * s, contraction: 0.25 + 0.75 * s };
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
