import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  lerp,
  repWave,
  smoothCycle,
  ARCH_HAND_Q,
  REST_ARM_POSE,
  phaseForSide,
  groundStandingFeet,
  solveMachineHandleIK,
} from './shared.js';

/**
 * Leak-free per-frame DAP cable config passed to `pulleys.js::syncPulleys('cableFly')`.
 * Stores exact solved grip positions so `pulleys.js` auto-invalidates it if another archetype runs.
 */
function setCableFlyConfig(equip, rig, { pulleyY, crossCables = false, activeSide = 'both' }) {
  if (!equip?.cables?.dualGroup) return;
  rig.root.updateMatrixWorld(true);
  equip.cables.dualGroup.userData.flyConfig = {
    pulleyY,
    crossCables,
    activeSide,
    gL: rig.getGripWorldPosition('L', new THREE.Vector3()),
    gR: rig.getGripWorldPosition('R', new THREE.Vector3()),
  };
}

/**
 * Builds an anatomically inline hand anchor quaternion where fingers align directly along
 * `fingerDirWorld` (zero broken wrist bends!) while thumb aligns along `thumbDirWorld`.
 */
function makeInlineHandQ(side, thumbDirWorld, fingerDirWorld) {
  const ex = thumbDirWorld.clone().normalize();
  if (side === 'L') ex.negate();
  const ey = fingerDirWorld.clone().addScaledVector(ex, -fingerDirWorld.dot(ex));
  if (ey.lengthSq() < 1e-6) ey.set(0, 1, 0);
  else ey.normalize();
  const ez = new THREE.Vector3().crossVectors(ex, ey).normalize();
  return HumanBodyRig.makeHandAnchorQuat(side, thumbDirWorld, ez);
}

/**
 * Cable, Kettlebell, Bodyweight & Mobility Stretch Archetype Pack (Wave 2A)
 *
 * Covers every existing-equipment gap in the 1,324-exercise catalog using our
 * grounded Technogym GLBs (`dual_pulley`, `cable_tower`, `kettlebell`, `bench_flat`,
 * `pullup_rig`, `squat_rack`, `barbell`, `floor_mat`):
 *   1. `cable_curl`         — Dual Pulley low/overhead biceps curls & low cable wrist curls
 *   2. `cable_press`        — Dual Pulley flat / incline / decline chest press & shoulder press
 *   3. `cable_raise`        — Dual Pulley lateral, front, rear-fly, rotation, shrug, upright row,
 *                             triceps kickback, pull-through/deadlift & standing cable calf raise
 *   4. `cable_core_twist`   — Cable woodchopper, Pallof torso twist & low-pulley cable side bend
 *   5. `mobility_stretch`   — Graceful neck, standing upper/lower, seated floor, supine & kneeling stretches
 *   6. `kettlebell_work`    — Authentic kettlebell press, row, goblet/front squat, floor press,
 *                             windmill, figure-8/high-pull & lunge (`kettlebellSingle`/`kettlebellDouble`)
 *   7. `bodyweight_station` — Bench dip, cossack squat, Nordic/inverse curl, bodyweight row,
 *                             floor hip abduction/adduction, hanging calisthenics & bodyweight arm/core
 *   8. `barbell_extra`      — Standing barbell calf raise, barbell torso twist & kneeling barbell rollout
 */

const CABLE_HAND_Q = {
  curlSup: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.50, 0.86)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.50, 0.86)),
  },
  curlOver: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.86, -0.50)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.86, -0.50)),
  },
  curlNeutral: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.88, 0.47), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0.88, 0.47), new THREE.Vector3(1, 0, 0)),
  },
  benchDip: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)),
  },
};

export const CABLE_STRETCH_ARCHETYPES = {
  // 1. Cable Curl (Dual Pulley Low Curl, High/Overhead Double-Biceps Curl, Low Cable Wrist Curl)
  cable_curl: {
    defaultEquipment: 'cableFly',
    defaultCamera: { pos: [0.58, 1.44, 3.82], target: [0.0, 1.06, -0.06] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'low';
      const pronMode = params.pronation || 'supinated';
      const isOneArm = variant === 'low' && Boolean(params.alternating);

      const pose = {
        pelvis: { x: 0, y: -0.015, z: 0.06, pitch: variant === 'overhead' ? 2 : 4 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
      };
      if (isOneArm) {
        pose.armL = { ...REST_ARM_POSE, flexion: 4, abduction: 4, elbowFlex: 14 };
      }
      rig.applyPose(pose);
      groundStandingFeet(rig, 0.17, 0.06, 0.38, 9);

      if (variant === 'overhead') {
        // 1636 Cable Overhead (Crucifix) Curl: HIGH pulleys (1.72 m), full supinated crucifix curl (elbow <= 112 deg, 0mm detach!)
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const elbow = new THREE.Vector3(sh.x + sgn * 0.27, sh.y + 0.02, sh.z + 0.03);
          const curlAng = lerp(0.18, 1.78, w.t);
          const foreR = 0.285;
          const handPos = new THREE.Vector3(
            elbow.x + sgn * foreR * Math.cos(curlAng),
            elbow.y + foreR * Math.sin(curlAng),
            elbow.z + lerp(0.02, 0.07, w.t)
          );
          const foreDir = handPos.clone().sub(elbow).normalize();
          const handQ = makeInlineHandQ(side, new THREE.Vector3(0, 0, -1), foreDir);
          solveMachineHandleIK(
            rig,
            side,
            handPos,
            handQ,
            new THREE.Vector3(elbow.x, elbow.y - 0.12, elbow.z - 0.04),
            { clavicleElevate: lerp(6, 10, w.t), clavicleProtract: lerp(-4, 0, w.t), maxBendDeg: 113, maxTwistDeg: 50 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 1.72, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'wrist') {
        // 0210 & 0224 Low-Pulley Cable Wrist Curl / Reverse Wrist Curl: clear ~70 deg wrist ROM, zero IK detach!
        const isRev = pronMode === 'pronated';
        const curlRad = THREE.MathUtils.degToRad(isRev ? lerp(-28, 36, t) : lerp(-32, 38, t));
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hx = 0.27;
          const hy = lerp(0.96, 1.01, t);
          const hz = lerp(0.36, 0.34, t);
          const thumbDir = new THREE.Vector3(isRev ? -sgn : sgn, 0, 0);
          const palmDir = isRev
            ? new THREE.Vector3(0, -Math.cos(curlRad), -Math.sin(curlRad)).normalize()
            : new THREE.Vector3(0, Math.cos(curlRad), -Math.sin(curlRad)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * 0.25, 1.04, 0.04),
            { clavicleElevate: 0, clavicleProtract: 3, maxBendDeg: 113, maxTwistDeg: 48 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Default: Standing Low-Pulley Cable Biceps Curl (1630 Close, 0165 Hammer, 0190 1-Arm, 0206/1413 Reverse)
      // Full crisp curl ROM (~102 deg elbow bend <= 113 deg, 0mm detach, distinct grip pronation!)
      const isClose = (params.gripWidth || 1.0) < 0.85;
      const sides = isOneArm ? ['R'] : ['L', 'R'];

      for (const side of sides) {
        const sgn = side === 'L' ? 1 : -1;
        const w = isOneArm ? { t } : phaseForSide(cycle01, side, params.alternating);
        const hx = isClose ? lerp(0.19, 0.17, w.t) : lerp(0.26, 0.24, w.t);
        // True semicircular forearm curl arc around pinned elbow (0.0 mm residual & <= 112 deg elbow!)
        const arcAng = lerp(-1.12, 0.46, w.t);
        const foreR = 0.29;
        const hy = 1.07 + foreR * Math.sin(arcAng);
        const hz = 0.12 + foreR * Math.cos(arcAng);

        let handQ;
        if (pronMode === 'pronated') {
          const palmDir = new THREE.Vector3(0, -Math.cos(arcAng), Math.sin(arcAng)).normalize();
          handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
        } else if (pronMode === 'neutral') {
          const thumbDir = new THREE.Vector3(0, Math.cos(arcAng), -Math.sin(arcAng)).normalize();
          handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, new THREE.Vector3(-sgn, 0, 0));
        } else {
          const palmDir = new THREE.Vector3(0, Math.cos(arcAng), -Math.sin(arcAng)).normalize();
          handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), palmDir);
        }

        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hx, hy, hz),
          handQ,
          new THREE.Vector3(sgn * (isClose ? 0.22 : 0.26), 1.05, 0.04),
          { clavicleElevate: lerp(0, 3, w.t), clavicleProtract: lerp(-2, 5, w.t), maxBendDeg: 113, maxTwistDeg: 50 }
        );
      }
      setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: isOneArm ? 'R' : 'both' });
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 2. Cable Press (Standing Dual-Pulley Chest Press Flat/Incline/Decline & Standing Cable Shoulder Press)
  cable_press: {
    defaultEquipment: 'cableFly',
    defaultCamera: { pos: [2.05, 1.46, 3.40], target: [0.0, 1.12, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'chest_flat';

      if (variant === 'shoulder') {
        // 0148 & 0219 Standing Cable Shoulder Press (LOW pulleys 0.36 m, elbow <= 112 deg & 0mm detach!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0.06, pitch: lerp(2, -1, t) },
          spine: { flexion: lerp(2, -2, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(0, -3, t), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.17, 0.06, 0.38, 9);

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const hx = lerp(0.425, 0.25, w.t);
          const hy = lerp(1.50, 1.84, w.t);
          const hz = lerp(0.27, 0.12, w.t);
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(-sgn * 0.94, 0, -0.34).normalize(),
            new THREE.Vector3(-sgn * 0.18, lerp(0.38, 0.72, w.t), lerp(0.91, 0.67, w.t)).normalize()
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (hx + 0.14), hy - 0.26, hz + 0.22),
            { clavicleElevate: lerp(6, 20, w.t), clavicleProtract: 0, maxBendDeg: 113, maxTwistDeg: 50 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Staggered-stance Standing Cable Chest Press (0151 Flat, 0169/1265 Incline, 1260/1261 Decline, 1267 1-Arm)
      const isIncline = variant === 'chest_incline';
      const isDecline = variant === 'chest_decline';
      const isOneArm = Boolean(params.alternating);

      const pose = {
        pelvis: { x: 0, y: -0.04, z: isDecline ? 0.18 : 0.16, pitch: isDecline ? 14 : 10 },
        spine: { flexion: 3, lateral: 0, twist: isOneArm ? lerp(-14, 16, t) : 0 },
        neck: { nod: -4, turn: isOneArm ? lerp(8, -10, t) : 0, tilt: 0 },
      };
      if (isOneArm) {
        pose.armL = { ...REST_ARM_POSE, flexion: 8, abduction: 6, elbowFlex: 24 };
      }
      rig.applyPose(pose);
      rig.solveLegIK('L', new THREE.Vector3(0.16, 0.066, 0.36), new THREE.Vector3(0.18, 0.45, 0.60), {
        footFlat: true,
        footYaw: 6,
      });
      rig.solveLegIK('R', new THREE.Vector3(-0.16, 0.066, -0.06), new THREE.Vector3(-0.18, 0.45, 0.26), {
        footFlat: true,
        footYaw: -8,
      });

      const sides = isOneArm ? ['R'] : ['L', 'R'];
      const pulleyY = isIncline ? 0.36 : isDecline ? 1.72 : 1.04;

      for (const side of sides) {
        const sgn = side === 'L' ? 1 : -1;
        let hx, hy, hz, poleX, poleY, poleZ, fingerDir;
        if (isIncline) {
          // 0169 & 1265 Low-to-High Incline Press: pressed cleanly FORWARD-UPWARD clear of face & elbow <= 112 deg!
          hx = lerp(0.42, 0.21, t);
          hy = lerp(1.22, 1.54, t);
          hz = lerp(0.450, 0.65, t);
          poleX = hx + 0.14;
          poleY = lerp(1.10, 1.32, t);
          poleZ = lerp(0.16, 0.38, t);
          fingerDir = new THREE.Vector3(-sgn * 0.28, lerp(0.45, 0.55, t), lerp(0.84, 0.78, t)).normalize();
        } else if (isDecline) {
          // 1260 & 1261 High-to-Low Decline Press: wide outer clearance so high cables NEVER slice chest/delts!
          hx = lerp(0.41, 0.22, t);
          hy = lerp(1.16, 0.95, t);
          hz = lerp(0.36, 0.65, t);
          poleX = hx + 0.16;
          poleY = lerp(1.06, 1.00, t);
          poleZ = lerp(0.12, 0.38, t);
          fingerDir = new THREE.Vector3(-sgn * 0.28, lerp(-0.10, -0.30, t), lerp(0.95, 0.91, t)).normalize();
        } else {
          // 0151 & 1267 Flat Cable Chest Press: retracted elbow beside chest (p=0.00) -> full extended press (p=0.50),
          // mid-low pulleyY = 1.04 keeps the taut steel cable 100% visible below forearm in HERO & SIDE views!
          hx = isOneArm ? lerp(0.45, 0.06, t) : lerp(0.43, 0.20, t);
          hy = lerp(1.13, 1.23, t);
          hz = isOneArm ? lerp(0.37, 0.72, t) : lerp(0.37, 0.68, t);
          poleX = hx + 0.16;
          poleY = lerp(1.08, 1.17, t);
          poleZ = isOneArm ? lerp(0.02, 0.38, t) : lerp(0.08, 0.36, t);
          fingerDir = new THREE.Vector3(-sgn * lerp(0.24, 0.36, t), lerp(0.05, 0.12, t), 0.94).normalize();
        }
        const handQ = makeInlineHandQ(side, new THREE.Vector3(-sgn * 0.90, 0, -0.43), fingerDir);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hx, hy, hz),
          handQ,
          new THREE.Vector3(sgn * poleX, poleY, poleZ),
          {
            clavicleElevate: isIncline ? lerp(2, 10, t) : lerp(2, -2, t),
            clavicleProtract: lerp(-8, 12, t),
            maxBendDeg: 113,
            maxTwistDeg: 50,
          }
        );
      }
      setCableFlyConfig(equip, rig, { pulleyY, activeSide: isOneArm ? 'R' : 'both' });
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 3. Cable Raise / Pull / Shrug / Kickback / Pull-Through / Calf (Dual Adjustable Pulley)
  cable_raise: {
    defaultEquipment: 'cableFly',
    defaultCamera: { pos: [0.64, 1.44, 3.88], target: [0.0, 1.06, -0.06] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'lateral';

      if (variant === 'pull_through') {
        // 0157 Cable Deadlift / Pull-Through: clean straight hanging arms in front of thighs (ZERO chicken-wings!)
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, -0.18, t), z: lerp(0.08, -0.10, t), pitch: lerp(5, 48, t) },
          spine: { flexion: lerp(2, 5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -20, t), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.21, 0.08, 0.42, 12);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hx = 0.25;
          const hy = lerp(0.84, 0.52, t);
          const hz = lerp(0.20, 0.24, t);
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(0, 0.15, 0.99).normalize(),
            new THREE.Vector3(-sgn, 0, 0)
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (hx + 0.02), hy + 0.30, hz - 0.08),
            { clavicleElevate: -2, clavicleProtract: lerp(-3, 5, t), maxBendDeg: 95, maxTwistDeg: 44 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: (1 - t) * 0.55 + concentric * 0.45 };
      }

      if (variant === 'kickback') {
        // 0860 Bent-Over Cable Triceps Kickback: anchored cleanly to LIVE tilted shoulders (0 mm overstretch & inline wrists!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.14, z: 0.04, pitch: 52 },
          spine: { flexion: 4, lateral: 0, twist: 0 },
          neck: { nod: -22, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.18, 0.08, 0.44, 8);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const elbow = new THREE.Vector3(sh.x + sgn * 0.05, sh.y - 0.10, sh.z - 0.23);
          const extAng = lerp(0.12, 1.44, w.t);
          const foreR = 0.27;
          const handPos = new THREE.Vector3(
            elbow.x + sgn * 0.01,
            elbow.y - foreR * Math.cos(extAng),
            elbow.z - foreR * Math.sin(extAng)
          );
          const foreDir = handPos.clone().sub(elbow).normalize();
          const thumbDir = new THREE.Vector3(0, -foreDir.z, foreDir.y).normalize();
          const handQ = makeInlineHandQ(side, thumbDir, foreDir);
          solveMachineHandleIK(
            rig,
            side,
            handPos,
            handQ,
            new THREE.Vector3(elbow.x + sgn * 0.03, elbow.y + 0.18, elbow.z - 0.04),
            { clavicleElevate: 2, clavicleProtract: -6, maxBendDeg: 113, maxTwistDeg: 48 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.84, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'calf') {
        // 1375 Standing Cable Calf Raise: heels rise smoothly holding LOW pulley handles (zero overstretch!)
        const liftY = lerp(0.0, 0.068, t);
        rig.applyPose({
          pelvis: { x: 0, y: -0.015 + liftY, z: 0.06, pitch: 3 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.16, 0.066 + liftY, 0.06),
            new THREE.Vector3(sgn * 0.18, 0.46 + liftY, 0.40),
            { footFlat: false, footPitch: lerp(0, -24, t), footYaw: sgn * 8 }
          );
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(0, 0.15, 0.99).normalize(),
            new THREE.Vector3(-sgn, 0, 0)
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.30, 0.88 + liftY, 0.10),
            handQ,
            new THREE.Vector3(sgn * 0.31, 1.16 + liftY, -0.02),
            { clavicleElevate: 0, clavicleProtract: 0, maxBendDeg: 95, maxTwistDeg: 42 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Upright standing stance for lateral / front / rear_fly / rotation / shrug / upright_row
      const isRot = variant === 'rotation';
      const standPose = {
        pelvis: { x: 0, y: -0.015, z: 0.08, pitch: variant === 'rear_fly' ? 6 : 4 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
      };
      if (isRot) {
        standPose.armL = { ...REST_ARM_POSE, flexion: 4, abduction: 4, elbowFlex: 18 };
      }
      rig.applyPose(standPose);
      groundStandingFeet(rig, 0.17, 0.08, 0.40, 9);

      if (variant === 'rear_fly') {
        // 0154 Cable Cross-Over Reverse Fly: REAL CROSSED CABLES (L hand pulls right pulley, R hand pulls left pulley!)
        // Constant-radius horizontal arc with clean 14 cm vertical cross stagger (0 hand-hand clip, 0 stutter!)
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`, new THREE.Vector3());
          const ang = lerp(-0.46, 1.32, t);
          const arcR = 0.46;
          const handPos = new THREE.Vector3(
            sh.x + sgn * arcR * Math.sin(ang),
            lerp(side === 'L' ? 1.19 : 1.33, 1.33, t),
            sh.z + arcR * Math.cos(ang)
          );
          const foreDir = handPos.clone().sub(sh).normalize();
          const handQ = makeInlineHandQ(side, new THREE.Vector3(0, 1, 0), foreDir);
          solveMachineHandleIK(
            rig,
            side,
            handPos,
            handQ,
            new THREE.Vector3(sh.x + sgn * 0.32 * Math.sin(ang + 0.15), handPos.y - 0.24, sh.z + 0.32 * Math.cos(ang + 0.15) - 0.16),
            { clavicleElevate: lerp(2, 8, t), clavicleProtract: lerp(12, -12, t), maxBendDeg: 113, maxTwistDeg: 48 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 1.46, crossCables: true, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'rotation') {
        // 0216 Single-Arm Elbow-Height Cable Shoulder Internal Rotation (right arm sweeps INWARD across abdomen!)
        const rotAng = lerp(-0.62, 0.72, t);
        const foreR = 0.29;
        const elbowX = -0.25;
        const elbowZ = 0.06;
        const hx = elbowX + foreR * Math.sin(rotAng);
        const hz = elbowZ + foreR * Math.cos(rotAng);
        const handQ = HumanBodyRig.makeHandAnchorQuat(
          'R',
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(Math.cos(rotAng), 0, -Math.sin(rotAng)).normalize()
        );
        solveMachineHandleIK(
          rig,
          'R',
          new THREE.Vector3(hx, 1.08, hz),
          handQ,
          new THREE.Vector3(elbowX - 0.03, 1.05, elbowZ - 0.04),
          { clavicleElevate: 0, clavicleProtract: lerp(-4, 6, t), maxBendDeg: 112, maxTwistDeg: 46 }
        );
        setCableFlyConfig(equip, rig, { pulleyY: 1.08, activeSide: 'R' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'front') {
        // 0161 Cable Forward Raise: clean near-straight-arm anterior raise (ZERO 90 deg bent handlebar elbows!)
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const elevAng = lerp(-1.18, 0.02, w.t);
          const armR = 0.56;
          const hx = 0.23;
          const hy = 1.38 + armR * Math.sin(elevAng);
          const hz = 0.06 + armR * Math.cos(elevAng);
          const palmDir = new THREE.Vector3(0, -Math.cos(elevAng), Math.sin(elevAng)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (hx + 0.04), hy - 0.14 * Math.cos(elevAng), hz - 0.14 * Math.sin(elevAng) - 0.18),
            { clavicleElevate: lerp(0, 10, w.t), clavicleProtract: lerp(0, 8, w.t), maxBendDeg: 95, maxTwistDeg: 44 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'upright_row') {
        // 0246 Cable Upright Row: close hands pull vertically up in front of clavicles with high elbows (elbow <= 112 deg!)
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hx = lerp(0.18, 0.24, t);
          const hy = lerp(0.84, 1.21, t);
          const hz = lerp(0.26, 0.365, t);
          const palmPitch = lerp(0.15, 0.52, t);
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(-sgn, 0, 0),
            new THREE.Vector3(0, -Math.sin(palmPitch), -Math.cos(palmPitch)).normalize()
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * lerp(0.28, 0.50, t), lerp(1.12, 1.48, t), lerp(0.06, 0.14, t)),
            { clavicleElevate: lerp(0, 18, t), clavicleProtract: lerp(4, -2, t), maxBendDeg: 113, maxTwistDeg: 50 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'shrug') {
        // Low-pulley Cable Shrug
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hy = lerp(0.86, 0.94, t);
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(0, 0.15, 0.99).normalize(),
            new THREE.Vector3(-sgn, 0, 0)
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.32, hy, 0.10),
            handQ,
            new THREE.Vector3(sgn * 0.33, hy + 0.30, -0.02),
            { clavicleElevate: lerp(-4, 24, t), clavicleProtract: 0, maxBendDeg: 95, maxTwistDeg: 42 }
          );
        }
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Default: Low-Pulley Cable Lateral Raise
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = phaseForSide(cycle01, side, params.alternating);
        const elev = lerp(0.18, 1.48, w.t);
        const armR = 0.54;
        const hx = 0.22 + armR * Math.sin(elev);
        const hy = 1.38 - armR * Math.cos(elev);
        const hz = lerp(0.10, 0.16, w.t);
        const handQ = HumanBodyRig.makeHandAnchorQuat(
          side,
          new THREE.Vector3(0, 0.15, 0.99).normalize(),
          new THREE.Vector3(-sgn * Math.cos(elev), -Math.sin(elev), 0).normalize()
        );
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hx, hy, hz),
          handQ,
          new THREE.Vector3(sgn * (hx - 0.14), hy + 0.08, hz - 0.14),
          { clavicleElevate: lerp(0, 12, w.t), clavicleProtract: 0, maxBendDeg: 95, maxTwistDeg: 44 }
        );
      }
      setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'both' });
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 4. Cable Core Twist / Woodchopper / Side Bend
  cable_core_twist: {
    defaultEquipment: 'cableRopePushdown',
    defaultCamera: { pos: [2.75, 1.45, 2.35], target: [0.0, 1.04, 0.24] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const c = Math.cos(cycle01 * Math.PI * 2); // +1 at p=0.00, -1 at p=0.50 -> dramatic visible ROM!
      const variant = params.variant || 'woodchop';

      if (variant === 'side_bend') {
        // 0222 Single-Side Low-Pulley Cable Side Bend: RIGHT hand holds single low pulley,
        // left arm rests on hip, torso bends dramatically from -10 deg (toward pulley) to +22 deg (away from pulley)!
        const bend = lerp(-10, 22, t);
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0.06, pitch: 2 },
          spine: { flexion: 2, lateral: bend, twist: 0 },
          neck: { nod: 0, turn: 0, tilt: -bend * 0.35 },
          armL: { flexion: 12, abduction: 28, elbowFlex: 68, pronation: 95, grip: 0.15 },
        });
        groundStandingFeet(rig, 0.20, 0.06, 0.38, 10);
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const hx = shR.x - 0.10;
        const hy = Math.max(0.76, shR.y - 0.50);
        const handQ = HumanBodyRig.makeHandAnchorQuat(
          'R',
          new THREE.Vector3(0, 0.18, 0.98).normalize(),
          new THREE.Vector3(1, 0, 0)
        );
        solveMachineHandleIK(
          rig,
          'R',
          new THREE.Vector3(hx, hy, 0.10),
          handQ,
          new THREE.Vector3(hx - 0.04, hy + 0.28, -0.02),
          { clavicleElevate: 0, clavicleProtract: 0, maxBendDeg: 95, maxTwistDeg: 44 }
        );
        setCableFlyConfig(equip, rig, { pulleyY: 0.36, activeSide: 'R' });
        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      // 0174 Cable Judo Flip / Woodchopper & 0211 Cable Russian Twist on Single Pulley Tower + Braided Rope
      const isWoodchop = variant === 'woodchop';
      const twistDeg = isWoodchop ? lerp(-26, 26, t) : c * 26;
      const flexDeg = isWoodchop ? lerp(2, 12, t) : 6;

      rig.applyPose({
        pelvis: { x: 0, y: -0.04, z: -0.04, pitch: isWoodchop ? lerp(6, 14, t) : 10 },
        spine: { flexion: flexDeg, lateral: isWoodchop ? lerp(-5, 5, t) : 0, twist: twistDeg },
        neck: { nod: -4, turn: -twistDeg * 0.35, tilt: 0 },
      });
      groundStandingFeet(rig, 0.22, -0.04, 0.32, 12);

      // Keep rope center cleanly forward (Z=0.44) so elbows stay <= 110 deg at full ±26 deg rotation (0mm detach!)
      const centerX = isWoodchop ? lerp(-0.22, 0.22, t) : c * 0.24;
      const centerY = isWoodchop ? lerp(1.36, 0.94, t) : 1.15;
      const centerZ = 0.44;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hx = centerX + sgn * 0.07;
        const hy = centerY + sgn * (isWoodchop ? 0.025 : 0.0);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(hx, hy, centerZ),
          CABLE_HAND_Q.curlNeutral[side],
          new THREE.Vector3(hx + sgn * 0.16, hy - 0.14, centerZ - 0.22),
          { clavicleElevate: 2, clavicleProtract: 8, maxBendDeg: 113, maxTwistDeg: 50 }
        );
      }
      return { pulse: isWoodchop ? concentric : 0.35 + 0.65 * Math.abs(c), contraction: 0.35 + 0.65 * Math.abs(c) };
    },
  },

  // 5. Mobility & Static/Dynamic Stretch Archetype (56 stretches + 2 neck exercises)
  mobility_stretch: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [1.95, 1.32, 2.55], target: [0.0, 0.84, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const u = smoothCycle(cycle01);
      const s = Math.sin(cycle01 * Math.PI * 2);
      const variant = params.variant || 'standing_upper';

      if (variant === 'neck_mobility') {
        // Gentle lateral neck stretch & cervical rotation (fixes body_part === 'neck'!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 2 },
          spine: { flexion: 1, lateral: s * 3, twist: 0 },
          neck: { nod: 2, turn: s * 10, tilt: s * 22 },
          head: { nod: 2, turn: s * 8, tilt: s * 14 },
          armL: { flexion: 6, abduction: 14, elbowFlex: 18, pronation: 85, grip: 0.1 },
          armR: { flexion: 6, abduction: 14, elbowFlex: 18, pronation: 85, grip: 0.1 },
        });
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 8);
        return { pulse: 0.35 + 0.65 * Math.abs(s), contraction: 0.3 + 0.5 * Math.abs(s) };
      }

      if (variant === 'standing_upper') {
        // Standing Chest / Shoulder / Lat / Triceps Opener Stretch
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -4, u) },
          spine: { flexion: lerp(2, -8, u), lateral: 0, twist: 0 },
          neck: { nod: lerp(0, -6, u), turn: 0, tilt: 0 },
          armL: {
            flexion: lerp(18, -14, u),
            abduction: lerp(24, 68, u),
            internalRot: lerp(6, -12, u),
            elbowFlex: lerp(22, 34, u),
            pronation: lerp(85, 36, u),
            clavicleElevate: lerp(0, 10, u),
            clavicleProtract: lerp(4, -14, u),
            grip: 0.05,
          },
          armR: {
            flexion: lerp(18, -14, u),
            abduction: lerp(24, 68, u),
            internalRot: lerp(6, -12, u),
            elbowFlex: lerp(22, 34, u),
            pronation: lerp(85, 36, u),
            clavicleElevate: lerp(0, 10, u),
            clavicleProtract: lerp(4, -14, u),
            grip: 0.05,
          },
        });
        groundStandingFeet(rig, 0.18, 0.0, 0.36, 10);
        return { pulse: 0.3 + 0.7 * u, contraction: 0.25 + 0.65 * u };
      }

      if (variant === 'standing_lower') {
        // Standing Runner's Lunge / Calf / Hamstring Stretch
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.10, -0.18, u), z: lerp(0.02, 0.08, u), pitch: lerp(10, 18, u) },
          spine: { flexion: lerp(2, 6, u), lateral: 0, twist: 0 },
          neck: { nod: -6, turn: 0, tilt: 0 },
          armL: { flexion: lerp(22, 38, u), abduction: 18, elbowFlex: 24, pronation: 95, grip: 0.1 },
          armR: { flexion: lerp(22, 38, u), abduction: 18, elbowFlex: 24, pronation: 95, grip: 0.1 },
        });
        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.17, 0.066, 0.34),
          new THREE.Vector3(0.19, 0.44, 0.56),
          { footFlat: true, footYaw: 6 }
        );
        rig.solveLegIK(
          'R',
          new THREE.Vector3(-0.17, 0.066, -0.34),
          new THREE.Vector3(-0.18, 0.40, -0.02),
          { footFlat: true, footYaw: -6 }
        );
        return { pulse: 0.3 + 0.7 * u, contraction: 0.25 + 0.65 * u };
      }

      if (variant === 'seated_floor') {
        // Seated Floor Hamstring / Lower-Back / Calf Forward Reach Stretch on Floor Mat
        rig.applyPose({
          pelvis: { x: 0, y: 0.145 - rig.metrics.pelvisHeight, z: -0.20, pitch: lerp(-2, 26, u) },
          spine: { flexion: lerp(4, 24, u), lateral: 0, twist: 0 },
          neck: { nod: lerp(4, 14, u), turn: 0, tilt: 0 },
          armL: {
            flexion: lerp(52, 82, u),
            abduction: lerp(16, 12, u),
            elbowFlex: lerp(20, 14, u),
            pronation: 95,
            clavicleProtract: lerp(4, 14, u),
            grip: 0.05,
          },
          armR: {
            flexion: lerp(52, 82, u),
            abduction: lerp(16, 12, u),
            elbowFlex: lerp(20, 14, u),
            pronation: 95,
            clavicleProtract: lerp(4, 14, u),
            grip: 0.05,
          },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.24, 0.085, 0.62),
            new THREE.Vector3(sgn * 0.22, 0.20, 0.22),
            { footFlat: false, footPitch: 18, footYaw: sgn * 8, maxTwistDeg: 40 }
          );
        }
        return { pulse: 0.3 + 0.7 * u, contraction: 0.25 + 0.65 * u };
      }

      if (variant === 'kneeling_hip') {
        // Kneeling Hip-Flexor / Lat / Quad Stretch on Floor Mat (wide Y-reach above head, back foot clear of floor!)
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.56, 0.50, u) - rig.metrics.pelvisHeight, z: lerp(-0.08, 0.06, u), pitch: lerp(6, 14, u) },
          spine: { flexion: lerp(2, -4, u), lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
          armL: { flexion: lerp(22, 74, u), abduction: lerp(24, 54, u), internalRot: -12, elbowFlex: 18, pronation: 85, grip: 0.05 },
          armR: { flexion: lerp(22, 74, u), abduction: lerp(24, 54, u), internalRot: -12, elbowFlex: 18, pronation: 85, grip: 0.05 },
        });
        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.18, 0.066, 0.38),
          new THREE.Vector3(0.20, 0.48, 0.42),
          { footFlat: true, footYaw: 6 }
        );
        rig.solveLegIK(
          'R',
          new THREE.Vector3(-0.16, 0.145, -0.52),
          new THREE.Vector3(-0.16, 0.115, -0.14),
          { footFlat: false, footPitch: 18, footYaw: -4, maxTwistDeg: 40 }
        );
        return { pulse: 0.3 + 0.7 * u, contraction: 0.25 + 0.65 * u };
      }

      // Default floor variant: 'supine_floor' — Supine Single-Leg Hamstring / Glute / Piriformis Stretch on Floor Mat
      rig.applyPose({
        pelvis: { x: 0, y: 0.145 - rig.metrics.pelvisHeight, z: -0.06, pitch: -88 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 6, turn: 0, tilt: 0 },
        armL: { flexion: 8, abduction: 32, elbowFlex: 16, pronation: 45, grip: 0.05 },
        armR: { flexion: 8, abduction: 32, elbowFlex: 16, pronation: 45, grip: 0.05 },
      });
      rig.solveLegIK(
        'L',
        new THREE.Vector3(0.16, lerp(0.28, 0.62, u), lerp(0.56, 0.28, u)),
        new THREE.Vector3(0.18, lerp(0.36, 0.52, u), lerp(0.30, 0.18, u)),
        { footFlat: false, footPitch: 12, footYaw: 6, maxTwistDeg: 40 }
      );
      rig.solveLegIK(
        'R',
        new THREE.Vector3(-0.17, 0.066, 0.46),
        new THREE.Vector3(-0.19, 0.44, 0.28),
        { footFlat: true, footYaw: -8, maxTwistDeg: 40 }
      );
      return { pulse: 0.3 + 0.7 * u, contraction: 0.25 + 0.65 * u };
    },
  },

  // 6. Kettlebell Work (Press, Row, Goblet Squat, Floor Press, Windmill, Figure-8, Lunge — real KB props!)
  kettlebell_work: {
    defaultEquipment: 'kettlebellDouble',
    defaultCamera: { pos: [1.95, 1.44, 2.95], target: [0.0, 1.02, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'press';

      if (variant === 'goblet_squat') {
        // Two-hand chest-held Kettlebell Goblet / Front Squat (`kettlebellSingle`)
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
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.11, sh.y - 0.16, sh.z + 0.28),
            CABLE_HAND_Q.curlNeutral[side],
            new THREE.Vector3(sgn * 0.26, sh.y - 0.30, sh.z + 0.10),
            { clavicleElevate: 0, clavicleProtract: 6, maxBendDeg: 104, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'figure_8') {
        // Athletic Squat-Stance Kettlebell High Pull / Figure-8 (`kettlebellSingle`)
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.22, -0.02, t), z: lerp(-0.12, 0.0, t), pitch: lerp(34, 5, t) },
          spine: { flexion: lerp(6, 2, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-14, -2, t), turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.23, 0.0, 0.40, 14);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.11, lerp(0.58, 1.24, t), lerp(0.28, 0.28, t)),
            ARCH_HAND_Q.rowOver[side],
            new THREE.Vector3(sgn * lerp(0.28, 0.46, t), lerp(0.86, 1.38, t), lerp(0.12, 0.12, t)),
            { clavicleElevate: lerp(0, 16, t), clavicleProtract: lerp(6, -2, t), maxBendDeg: 104, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'floor_press') {
        // Supine Kettlebell Floor Press (`kettlebellDouble`, lying cleanly on floor plane Y >= 0)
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
          const hy = lerp(0.42, 0.68, w.t);
          const hz = lerp(-0.28, -0.32, w.t);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * (hx + 0.18), lerp(0.14, 0.34, w.t), lerp(-0.12, -0.20, w.t)),
            { clavicleElevate: lerp(-4, 5, w.t), clavicleProtract: lerp(-6, 6, w.t), maxBendDeg: 102, maxTwistDeg: 46 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'windmill') {
        // Kettlebell Windmill / Bent Press (`kettlebellDouble`): Left bell tracked cleanly above live shoulder!
        rig.applyPose({
          pelvis: { x: 0, y: lerp(-0.02, -0.06, t), z: lerp(0, -0.04, t), pitch: lerp(4, 20, t) },
          spine: { flexion: 2, lateral: lerp(2, 20, t), twist: lerp(0, -10, t) },
          neck: { nod: -4, turn: lerp(0, 10, t), tilt: lerp(0, -8, t) },
        });
        groundStandingFeet(rig, 0.22, 0.0, 0.38, 14);
        const shL = rig.getBoneWorldPosition('upperarm.L');
        solveMachineHandleIK(
          rig,
          'L',
          new THREE.Vector3(shL.x + 0.06, shL.y + 0.44, shL.z + 0.06),
          ARCH_HAND_Q.overheadDB.L,
          new THREE.Vector3(shL.x + 0.20, shL.y + 0.16, shL.z + 0.16),
          { clavicleElevate: 18, clavicleProtract: 0, maxBendDeg: 95, maxTwistDeg: 46 }
        );
        const shR = rig.getBoneWorldPosition('upperarm.R');
        solveMachineHandleIK(
          rig,
          'R',
          new THREE.Vector3(shR.x - 0.08, lerp(shR.y - 0.50, shR.y - 0.52, t), shR.z + 0.10),
          CABLE_HAND_Q.curlNeutral.R,
          new THREE.Vector3(shR.x - 0.16, shR.y - 0.22, shR.z - 0.06),
          { clavicleElevate: 0, clavicleProtract: 4, maxBendDeg: 95, maxTwistDeg: 44 }
        );
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'row') {
        // Bent-Over Kettlebell Row (`kettlebellDouble`, bilateral or alternating)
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
            CABLE_HAND_Q.curlNeutral[side],
            new THREE.Vector3(sgn * lerp(0.32, 0.38, w.t), lerp(0.88, 1.18, w.t), lerp(0.22, -0.06, w.t)),
            { clavicleElevate: lerp(0, 6, w.t), clavicleProtract: lerp(8, -10, w.t), maxBendDeg: 102, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'lunge') {
        // Kettlebell Split Lunge (`kettlebellDouble`, planted front & rear feet with smooth knee flexion!)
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
            CABLE_HAND_Q.curlNeutral[side],
            new THREE.Vector3(sgn * 0.32, hy + 0.30, -0.04),
            { clavicleElevate: 0, clavicleProtract: 0, maxBendDeg: 90, maxTwistDeg: 42 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'thruster') {
        // Authentic Double-Kettlebell Squat-to-Overhead Thruster (`kettlebellDouble`):
        // Squat depth at t=0 with tucked anterior rack elbows (bells rest cleanly behind/outside wrists),
        // driving smoothly into standing overhead lockout at t=1!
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
          const sh = rig.getBoneWorldPosition(`upperarm.${side}`);
          // Keep rack hand >= sh.y + 0.16 so GymEquipment swings bell sphere cleanly dorsal/outward,
          // while elbow tucks forward/inward (+Z) completely clear of the bell sphere!
          const hx = lerp(0.28, 0.25, t);
          const hy = lerp(sh.y + 0.17, 1.88, t);
          const hz = lerp(sh.z + 0.22, 0.06, t);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            ARCH_HAND_Q.overhead[side],
            new THREE.Vector3(sgn * lerp(0.20, hx + 0.08, t), hy - 0.30, hz + lerp(0.26, 0.14, t)),
            { clavicleElevate: lerp(6, 20, t), clavicleProtract: lerp(4, 0, t), maxBendDeg: 106, maxTwistDeg: 48 }
          );
        }
        return { pulse: concentric, contraction: squatAmt * 0.45 + concentric * 0.55 };
      }

      // Default: Standing Kettlebell Overhead / Push / Arnold / Seesaw Press (`kettlebellDouble`)
      // Start rack cleanly at shoulder+0.17 m with elbows tucked inward/anterior (+Z) so matte-black bell sphere
      // hangs cleanly outside/behind forearm & wrist (0 bell-vs-forearm or bell-vs-hand penetration!)
      rig.applyPose({
        pelvis: { x: 0, y: -0.015, z: 0, pitch: lerp(2, -1, t) },
        spine: { flexion: lerp(2, -2, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, -3, t), turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.18, 0.0, 0.36, 9);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = phaseForSide(cycle01, side, params.alternating);
        const hx = lerp(0.29, 0.25, w.t);
        const hy = lerp(1.58, 1.89, w.t);
        const hz = lerp(0.18, 0.06, w.t);
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * hx, hy, hz),
          ARCH_HAND_Q.overhead[side],
          new THREE.Vector3(sgn * lerp(0.20, hx + 0.08, w.t), hy - 0.30, hz + lerp(0.26, 0.14, w.t)),
          { clavicleElevate: lerp(6, 20, w.t), clavicleProtract: lerp(4, 0, w.t), maxBendDeg: 106, maxTwistDeg: 48 }
        );
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 7. Bodyweight Station (Bench Dip, Cossack Squat, Nordic Curl, Bodyweight Row, Floor Hip Abd/Add, Calisthenics Hang, BW Arm Iso)
  bodyweight_station: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [2.05, 1.32, 2.35], target: [0.0, 0.82, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const s = Math.sin(cycle01 * Math.PI * 2);
      const variant = params.variant || 'cossack_squat';

      if (variant === 'bench_dip') {
        // Authentic Triceps Bench Dip on `benchOnly` (matched to shifted `bench_flat.glb` front edge Z=+0.338)
        rig.applyPose({
          pelvis: { x: 0, y: lerp(0.60, 0.57, t) - rig.metrics.pelvisHeight, z: 0.46, pitch: lerp(6, 12, t) },
          spine: { flexion: lerp(2, 6, t), lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.18, 0.066, 1.06),
            new THREE.Vector3(sgn * 0.20, lerp(0.42, 0.39, t), 0.80),
            { footFlat: true, footYaw: sgn * 8 }
          );
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.25, 0.475, 0.26),
            CABLE_HAND_Q.benchDip[side],
            new THREE.Vector3(sgn * 0.28, lerp(0.76, 0.82, t), lerp(0.08, 0.00, t)),
            { clavicleElevate: lerp(-2, 10, t), clavicleProtract: -8, grip: 0.0, maxBendDeg: 102, maxTwistDeg: 46 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'cossack_squat') {
        // Wide-Stance Lateral Cossack Squat (C-infinity smooth depth = s*s -> 0 velocity kink at center!)
        const shiftX = s * 0.19;
        const depth = s * s;
        const hasPlate = params.equipmentKind === 'weightPlate';
        rig.applyPose({
          pelvis: { x: shiftX, y: lerp(-0.08, -0.24, depth), z: lerp(-0.02, -0.10, depth), pitch: lerp(8, 18, depth) },
          spine: { flexion: lerp(2, 6, depth), lateral: -s * 5, twist: 0 },
          neck: { nod: -6, turn: 0, tilt: 0 },
          ...(hasPlate
            ? {}
            : {
                armL: { flexion: lerp(24, 54, depth), abduction: 16, elbowFlex: 24, pronation: 95, grip: 0.1 },
                armR: { flexion: lerp(24, 54, depth), abduction: 16, elbowFlex: 24, pronation: 95, grip: 0.1 },
              }),
        });
        rig.solveLegIK('L', new THREE.Vector3(0.38, 0.066, 0.0), new THREE.Vector3(0.42, 0.44, 0.38), {
          footFlat: true,
          footYaw: 16,
        });
        rig.solveLegIK('R', new THREE.Vector3(-0.38, 0.066, 0.0), new THREE.Vector3(-0.42, 0.44, 0.38), {
          footFlat: true,
          footYaw: -16,
        });
        if (hasPlate) {
          // Hold 32 cm 10 kg urethane weight plate cleanly at rim grips (±0.145 m) in front of chest!
          const chest = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
          const plateY = chest.y - 0.04;
          const plateZ = chest.z + 0.36;
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(chest.x + sgn * 0.145, plateY, plateZ),
              CABLE_HAND_Q.curlNeutral[side],
              new THREE.Vector3(chest.x + sgn * 0.35, plateY - 0.14, plateZ - 0.22),
              { clavicleElevate: 0, clavicleProtract: 4, maxBendDeg: 98, maxTwistDeg: 44 }
            );
          }
          if (equip && typeof equip.syncDynamicProps === 'function') {
            equip.syncDynamicProps(rig, 'weightPlate');
          }
        }
        return { pulse: 0.3 + 0.7 * depth, contraction: 0.25 + 0.75 * depth };
      }

      if (variant === 'nordic_curl') {
        // Kneeling Nordic / Inverse Hamstring Curl on `floorMat` (toes tucked cleanly on floor Y >= 0!)
        const lean = lerp(6, 36, t);
        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(0.56, 0.46, t) - rig.metrics.pelvisHeight,
            z: lerp(-0.04, 0.22, t),
            pitch: lean,
          },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -lean * 0.4, turn: 0, tilt: 0 },
          armL: { flexion: lerp(18, 56, t), abduction: 20, elbowFlex: lerp(50, 32, t), pronation: 95, grip: 0.1 },
          armR: { flexion: lerp(18, 56, t), abduction: 20, elbowFlex: lerp(50, 32, t), pronation: 95, grip: 0.1 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.17, 0.145, -0.44),
            new THREE.Vector3(sgn * 0.17, 0.115, -0.04),
            { footFlat: false, footPitch: 18, footYaw: sgn * 4, maxTwistDeg: 40 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'floor_hip_abduction') {
        // Standing Bodyweight Side Hip Abduction / Adduction (`none`, NO fake cable!)
        const isAdd = params.adduction === true;
        rig.applyPose({
          pelvis: { x: 0, y: -0.015, z: 0, pitch: 2 },
          spine: { flexion: 2, lateral: isAdd ? 2 : lerp(2, 6, t), twist: 0 },
          neck: { nod: -2, turn: 0, tilt: 0 },
          armL: { flexion: 12, abduction: 24, elbowFlex: 36, pronation: 95, grip: 0.1 },
          armR: { flexion: 12, abduction: 24, elbowFlex: 36, pronation: 95, grip: 0.1 },
        });
        rig.solveLegIK('L', new THREE.Vector3(0.14, 0.066, 0.0), new THREE.Vector3(0.16, 0.46, 0.36), {
          footFlat: true,
          footYaw: 6,
        });
        const footX = isAdd ? lerp(-0.38, -0.02, t) : lerp(-0.14, -0.46, t);
        const footY = isAdd ? lerp(0.14, 0.12, t) : lerp(0.105, 0.24, t);
        rig.solveLegIK(
          'R',
          new THREE.Vector3(footX, footY, isAdd ? 0.18 : 0.02),
          new THREE.Vector3(footX * 0.8, 0.48, 0.34),
          { footFlat: false, footPitch: 0, footYaw: -8, maxTwistDeg: 40 }
        );
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'calisthenics_hang') {
        // Hanging Calisthenics locked cleanly to `pullupRig`!
        const gripX = 0.34;
        const pelvisWorldY = lerp(1.12, 1.38, t);
        rig.applyPose({
          pelvis: { x: 0, y: pelvisWorldY - rig.metrics.pelvisHeight, z: lerp(0.14, 0.04, t), pitch: lerp(-4, -22, t) },
          spine: { flexion: lerp(2, -4, t), lateral: 0, twist: 0 },
          neck: { nod: -6, turn: 0, tilt: 0 },
          legL: { flexion: lerp(12, 58, t), abduction: 4, externalRot: 4, kneeFlex: lerp(28, 22, t), ankleDorsi: -16 },
          legR: { flexion: lerp(12, 58, t), abduction: 4, externalRot: 4, kneeFlex: lerp(28, 22, t), ankleDorsi: -16 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, 2.18, 0.16),
            ARCH_HAND_Q.pullupOver[side],
            new THREE.Vector3(sgn * (gripX + 0.20), lerp(1.86, 1.62, t), lerp(0.08, 0.16, t)),
            { clavicleElevate: lerp(20, 0, t), clavicleProtract: lerp(4, -6, t), grip: 1.0, maxBendDeg: 106, maxTwistDeg: 46, fixedInWorld: true }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'bodyweight_row') {
        // Standing / Leaning Bodyweight Pull / Towel Row / Archer Pull (`none`, NO fake barbell!)
        rig.applyPose({
          pelvis: { x: 0, y: -0.06, z: -0.06, pitch: lerp(-12, -4, t) },
          spine: { flexion: lerp(4, -4, t), lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
        });
        groundStandingFeet(rig, 0.19, 0.12, 0.44, 10);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * lerp(0.26, 0.34, w.t), lerp(1.18, 1.08, w.t), lerp(0.42, 0.16, w.t)),
            CABLE_HAND_Q.curlNeutral[side],
            new THREE.Vector3(sgn * lerp(0.32, 0.40, w.t), lerp(1.14, 1.06, w.t), lerp(0.20, -0.14, w.t)),
            { clavicleElevate: 0, clavicleProtract: lerp(10, -10, w.t), maxBendDeg: 104, maxTwistDeg: 46 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // 'bodyweight_arm_iso': Bodyweight standing arm/boxing/wrist/core drill (`none`, NO fake dumbbells!)
      rig.applyPose({
        pelvis: { x: 0, y: -0.02, z: 0, pitch: 4 },
        spine: { flexion: 2, lateral: 0, twist: s * 14 },
        neck: { nod: -2, turn: -s * 8, tilt: 0 },
        armL: {
          flexion: lerp(26, 76, t),
          abduction: lerp(18, 30, t),
          elbowFlex: lerp(78, 32, t),
          pronation: lerp(85, 130, t),
          grip: 0.9,
        },
        armR: {
          flexion: lerp(68, 26, t),
          abduction: lerp(24, 18, t),
          elbowFlex: lerp(38, 82, t),
          pronation: lerp(120, 85, t),
          grip: 0.9,
        },
      });
      groundStandingFeet(rig, 0.19, 0.0, 0.38, 12);
      return { pulse: concentric, contraction: 0.35 + 0.65 * Math.abs(s) };
    },
  },

  // 8. Barbell Extra (Barbell Standing Calf Raise, Barbell Torso Twist / Landmine 180, Kneeling Barbell Rollout)
  barbell_extra: {
    defaultEquipment: 'squatRack',
    defaultCamera: { pos: [2.15, 1.48, 2.75], target: [0.0, 1.02, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const s = Math.sin(cycle01 * Math.PI * 2);
      const variant = params.variant || 'standing_calf';

      if (variant === 'floor_rollout') {
        // Kneeling Barbell Ab Rollout on Floor (`freeBarbell`, barY = 0.245 >= 0.225, feet tucked cleanly above floor!)
        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(0.47, 0.37, t) - rig.metrics.pelvisHeight,
            z: lerp(-0.14, 0.04, t),
            pitch: lerp(48, 66, t),
          },
          spine: { flexion: lerp(6, 2, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-16, -24, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.17, 0.145, -0.52),
            new THREE.Vector3(sgn * 0.17, 0.115, -0.14),
            { footFlat: false, footPitch: 18, footYaw: sgn * 4, maxTwistDeg: 40 }
          );
        }
        const barY = 0.245;
        const barZ = lerp(0.32, 0.56, t);
        equip.powerRig.barbell.position.set(0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.29, barY, barZ),
            ARCH_HAND_Q.rowOver[side],
            new THREE.Vector3(sgn * 0.35, barY + 0.28, barZ - 0.14),
            { clavicleElevate: lerp(4, 14, t), clavicleProtract: lerp(4, 8, t), maxBendDeg: 95, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'torso_twist') {
        // 0096 Standing Barbell Back-Rack Side Bend & Torso Twist (`squatRack`):
        // Cosine phase (`c = +1` at p=0.00, `-1` at p=0.50) ensures crisp visible lateral/twist ROM (never static!)
        const c = Math.cos(cycle01 * Math.PI * 2);
        const isSideBend = params.sideBend === true;
        const twistDeg = c * 24;
        const lateralDeg = isSideBend ? c * 15 : 0;
        rig.applyPose({
          pelvis: {
            x: isSideBend ? -c * 0.05 : 0,
            y: -0.015,
            z: 0,
            pitch: 3,
            roll: isSideBend ? c * 4 : 0,
          },
          spine: { flexion: 2, lateral: lateralDeg, twist: isSideBend ? 0 : twistDeg },
          neck: { nod: -2, turn: isSideBend ? 0 : -twistDeg * 0.4, tilt: isSideBend ? -lateralDeg * 0.35 : 0 },
        });
        groundStandingFeet(rig, 0.21, 0.0, 0.38, 12);
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
        const barX = (shL.x + shR.x) * 0.5;
        const barY = Math.max(shL.y, shR.y) + 0.045;
        const barZ = (shL.z + shR.z) * 0.5 - 0.135;
        equip.powerRig.barbell.rotation.set(0, 0, 0);
        equip.powerRig.barbell.position.set(barX, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(barX + sgn * 0.48, barY, barZ),
            ARCH_HAND_Q.squat[side],
            new THREE.Vector3(barX + sgn * 0.52, barY - 0.30, barZ - 0.12),
            { clavicleElevate: 4, clavicleProtract: -8, maxBendDeg: 113, maxTwistDeg: 48 }
          );
        }
        return { pulse: 0.35 + 0.65 * Math.abs(c), contraction: 0.35 + 0.65 * Math.abs(c) };
      }

      if (variant === 'seated_calf') {
        // 0088 Seated Barbell Calf Raise on Flat Bench (`benchFlatBarbell`, pelvis flush on 0.460 m pad, thighs clear of front lip!)
        const liftY = lerp(0.0, 0.058, t);
        rig.applyPose({
          pelvis: { x: 0, y: 0.566 - rig.metrics.pelvisHeight, z: 0.09, pitch: 2 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -4, turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.19, 0.072 + liftY, 0.44),
            new THREE.Vector3(sgn * 0.20, 0.59 + liftY, 0.46),
            { footFlat: false, footPitch: lerp(0, -22, t), footYaw: sgn * 8, maxTwistDeg: 40 }
          );
        }
        const barY = 0.635 + liftY;
        const barZ = 0.39;
        equip.benchRig.barbell.position.set(0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.28, barY, barZ),
            ARCH_HAND_Q.rowOver[side],
            new THREE.Vector3(sgn * 0.32, barY + 0.24, barZ - 0.18),
            { clavicleElevate: 0, clavicleProtract: 6, maxBendDeg: 112, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      if (variant === 'press_situp') {
        // Supine Barbell Press Sit-Up / Barbell Core Raise on Floor Mat (`floorMatBarbell`)
        rig.applyPose({
          pelvis: { x: 0, y: 0.155 - rig.metrics.pelvisHeight, z: 0.04, pitch: lerp(-88, -68, t) },
          spine: { flexion: lerp(2, 18, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(6, 12, t), turn: 0, tilt: 0 },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.19, 0.066, 0.54),
            new THREE.Vector3(sgn * 0.21, 0.44, 0.32),
            { footFlat: true, footYaw: sgn * 8 }
          );
        }
        const barY = lerp(0.72, 0.94, t);
        const barZ = lerp(-0.26, -0.06, t);
        equip.powerRig.barbell.position.set(0, barY, barZ);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * 0.36, barY, barZ),
            ARCH_HAND_Q.bench[side],
            new THREE.Vector3(sgn * 0.46, barY - 0.26, barZ - 0.06),
            { clavicleElevate: lerp(2, 8, t), clavicleProtract: 4, maxBendDeg: 98, maxTwistDeg: 46 }
          );
        }
        return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
      }

      // Default: 'standing_calf' — Standing Barbell Calf Raise with bar resting cleanly on upper-back shelf (`squatRack`)
      const liftY = lerp(0.0, 0.068, t);
      rig.applyPose({
        pelvis: { x: 0, y: -0.015 + liftY, z: 0, pitch: 4 },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -3, turn: 0, tilt: 0 },
      });
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.16, 0.066 + liftY, 0.0),
          new THREE.Vector3(sgn * 0.18, 0.46 + liftY, 0.36),
          { footFlat: false, footPitch: lerp(0, -24, t), footYaw: sgn * 8 }
        );
      }
      const sh = rig.getBoneWorldPosition('upperarm.L');
      const barY = sh.y + 0.058;
      const barZ = sh.z - 0.135;
      equip.powerRig.barbell.position.set(0, barY, barZ);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        solveMachineHandleIK(
          rig,
          side,
          new THREE.Vector3(sgn * 0.41, barY, barZ),
          ARCH_HAND_Q.squat[side],
          new THREE.Vector3(sgn * 0.45, barY - 0.26, barZ - 0.08),
          { clavicleElevate: 4, clavicleProtract: -8, maxBendDeg: 102, maxTwistDeg: 46 }
        );
      }
      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },
};

export const AUDIT_VARIANTS = [
  // cable_curl variants
  { label: 'cable_curl(overhead)', archetype: 'cable_curl', params: { variant: 'overhead', equipmentKind: 'cableFly' } },
  { label: 'cable_curl(hammer_alt)', archetype: 'cable_curl', params: { variant: 'low', pronation: 'neutral', alternating: true, equipmentKind: 'cableFly' } },
  { label: 'cable_curl(reverse)', archetype: 'cable_curl', params: { variant: 'low', pronation: 'pronated', equipmentKind: 'cableFly' } },
  { label: 'cable_curl(wrist)', archetype: 'cable_curl', params: { variant: 'wrist', equipmentKind: 'cableFly' } },
  // cable_press variants
  { label: 'cable_press(incline)', archetype: 'cable_press', params: { variant: 'chest_incline', equipmentKind: 'cableFly' } },
  { label: 'cable_press(decline)', archetype: 'cable_press', params: { variant: 'chest_decline', equipmentKind: 'cableFly' } },
  { label: 'cable_press(shoulder_alt)', archetype: 'cable_press', params: { variant: 'shoulder', alternating: true, equipmentKind: 'cableFly' } },
  // cable_raise variants
  { label: 'cable_raise(front)', archetype: 'cable_raise', params: { variant: 'front', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(rear_fly)', archetype: 'cable_raise', params: { variant: 'rear_fly', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(rotation)', archetype: 'cable_raise', params: { variant: 'rotation', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(shrug)', archetype: 'cable_raise', params: { variant: 'shrug', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(upright_row)', archetype: 'cable_raise', params: { variant: 'upright_row', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(kickback)', archetype: 'cable_raise', params: { variant: 'kickback', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(pull_through)', archetype: 'cable_raise', params: { variant: 'pull_through', equipmentKind: 'cableFly' } },
  { label: 'cable_raise(calf)', archetype: 'cable_raise', params: { variant: 'calf', equipmentKind: 'cableFly' } },
  // cable_core_twist variants
  { label: 'cable_core_twist(twist)', archetype: 'cable_core_twist', params: { variant: 'twist', equipmentKind: 'cableRopePushdown' } },
  { label: 'cable_core_twist(side_bend)', archetype: 'cable_core_twist', params: { variant: 'side_bend', equipmentKind: 'cableFly' } },
  // mobility_stretch variants
  { label: 'mobility_stretch(neck)', archetype: 'mobility_stretch', params: { variant: 'neck_mobility', equipmentKind: 'none' } },
  { label: 'mobility_stretch(stand_up)', archetype: 'mobility_stretch', params: { variant: 'standing_upper', equipmentKind: 'none' } },
  { label: 'mobility_stretch(stand_low)', archetype: 'mobility_stretch', params: { variant: 'standing_lower', equipmentKind: 'none' } },
  { label: 'mobility_stretch(seated)', archetype: 'mobility_stretch', params: { variant: 'seated_floor', equipmentKind: 'floorMat' } },
  { label: 'mobility_stretch(kneeling)', archetype: 'mobility_stretch', params: { variant: 'kneeling_hip', equipmentKind: 'floorMat' } },
  { label: 'mobility_stretch(supine)', archetype: 'mobility_stretch', params: { variant: 'supine_floor', equipmentKind: 'floorMat' } },
  // kettlebell_work variants
  { label: 'kettlebell_work(goblet)', archetype: 'kettlebell_work', params: { variant: 'goblet_squat', equipmentKind: 'kettlebellSingle' } },
  { label: 'kettlebell_work(figure_8)', archetype: 'kettlebell_work', params: { variant: 'figure_8', equipmentKind: 'kettlebellSingle' } },
  { label: 'kettlebell_work(floor_press)', archetype: 'kettlebell_work', params: { variant: 'floor_press', alternating: true, equipmentKind: 'kettlebellDouble' } },
  { label: 'kettlebell_work(windmill)', archetype: 'kettlebell_work', params: { variant: 'windmill', equipmentKind: 'kettlebellDouble' } },
  { label: 'kettlebell_work(row_alt)', archetype: 'kettlebell_work', params: { variant: 'row', alternating: true, equipmentKind: 'kettlebellDouble' } },
  { label: 'kettlebell_work(lunge)', archetype: 'kettlebell_work', params: { variant: 'lunge', equipmentKind: 'kettlebellDouble' } },
  { label: 'kettlebell_work(thruster)', archetype: 'kettlebell_work', params: { variant: 'thruster', equipmentKind: 'kettlebellDouble' } },
  // bodyweight_station variants
  { label: 'bodyweight_station(bench_dip)', archetype: 'bodyweight_station', params: { variant: 'bench_dip', equipmentKind: 'benchOnly' } },
  { label: 'bodyweight_station(weighted_cossack)', archetype: 'bodyweight_station', params: { variant: 'cossack_squat', equipmentKind: 'weightPlate' } },
  { label: 'bodyweight_station(nordic)', archetype: 'bodyweight_station', params: { variant: 'nordic_curl', equipmentKind: 'floorMat' } },
  { label: 'bodyweight_station(hip_abd)', archetype: 'bodyweight_station', params: { variant: 'floor_hip_abduction', equipmentKind: 'none' } },
  { label: 'bodyweight_station(hip_add)', archetype: 'bodyweight_station', params: { variant: 'floor_hip_abduction', adduction: true, equipmentKind: 'none' } },
  { label: 'bodyweight_station(hang)', archetype: 'bodyweight_station', params: { variant: 'calisthenics_hang', equipmentKind: 'pullupRig' }, fixedHandAnchor: true },
  { label: 'bodyweight_station(bw_row)', archetype: 'bodyweight_station', params: { variant: 'bodyweight_row', equipmentKind: 'none' } },
  { label: 'bodyweight_station(arm_iso)', archetype: 'bodyweight_station', params: { variant: 'bodyweight_arm_iso', equipmentKind: 'none' } },
  // barbell_extra variants
  { label: 'barbell_extra(rollout)', archetype: 'barbell_extra', params: { variant: 'floor_rollout', equipmentKind: 'freeBarbell' } },
  { label: 'barbell_extra(torso_twist)', archetype: 'barbell_extra', params: { variant: 'torso_twist', equipmentKind: 'squatRack' } },
  { label: 'barbell_extra(side_bend)', archetype: 'barbell_extra', params: { variant: 'torso_twist', sideBend: true, equipmentKind: 'squatRack' } },
  { label: 'barbell_extra(seated_calf)', archetype: 'barbell_extra', params: { variant: 'seated_calf', equipmentKind: 'benchFlatBarbell' } },
  { label: 'barbell_extra(press_situp)', archetype: 'barbell_extra', params: { variant: 'press_situp', equipmentKind: 'floorMatBarbell' } },
];
