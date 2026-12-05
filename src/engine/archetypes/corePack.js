import * as THREE from 'three';
import {
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  groundStandingFeet,
  lerp,
  repWave,
  syncDumbbellToHand,
} from './shared.js';

const DEG = Math.PI / 180;

/**
 * C-infinity smooth 0 -> 1 -> 0 cosine wave across cycle01 in [0, 1).
 */
function smoothCycle(cycle01) {
  const c = ((cycle01 % 1) + 1) % 1;
  return 0.5 - 0.5 * Math.cos(c * Math.PI * 2);
}

/**
 * Core, Spine & Stability Motion Pack (6 parametric archetypes + 5 audited variants).
 */
export const CORE_ARCHETYPES = {
  // 1. High Athletic Plank (0.00 mm Fixed Flat-Palm World Anchors + Controlled Body-Saw & Hollow Brace)
  plank: {
    defaultEquipment: 'floorMat',
    fixedHandAnchor: true,
    defaultCamera: { pos: [1.84, 0.90, 1.72], target: [0.0, 0.34, -0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const s = smoothCycle(cycle01);
      const handX = Math.max(0.21, 0.23 * (params.gripWidth || 1.0));

      // Rigid straight torso-to-toe plank line with subtle controlled body-saw shift (~3.5 cm)
      // and hollow-body scapular protraction breathing while arms stay crisply straight & hands 0.00 mm locked!
      const bodyPitch = lerp(69.2, 69.5, s);
      const toeAnchorY = 0.028;
      const toeAnchorZ = lerp(-0.855, -0.820, s);
      const ankleDorsi = lerp(24, 31, s);

      rig.applyPose({
        pelvis: { x: 0, y: 0, z: 0, pitch: bodyPitch },
        spine: { flexion: lerp(1.0, 2.2, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-16, -18, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-12, -13, s), turn: 0, tilt: 0 },
        legL: { flexion: 2, abduction: 3.2, externalRot: 2, kneeFlex: 4, ankleDorsi },
        legR: { flexion: 2, abduction: 3.2, externalRot: 2, kneeFlex: 4, ankleDorsi },
      });

      // Pin balls of feet cleanly to world floor contact
      const toePos = rig.getBoneWorldPosition('toes.L', new THREE.Vector3());
      const pelvisBone = rig.bones.get('pelvis');
      if (pelvisBone) {
        pelvisBone.position.y += toeAnchorY - toePos.y;
        pelvisBone.position.z += toeAnchorZ - toePos.z;
        rig.root.updateMatrixWorld(true);
      }

      // Lock BOTH palms 100% immovably flat on the floor plane (0.00 mm drift, 0.00 deg rotation!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handX, 0.052, 0.40),
          ARCH_HAND_Q.pushup[side],
          new THREE.Vector3(sgn * (handX + 0.14), 0.36, 0.16),
          {
            clavicleElevate: lerp(1, 3, s),
            clavicleProtract: lerp(4, 10, s),
            grip: 0.0,
            localAnchorOffset: FLAT_PALM_LOCAL,
            maxBendDeg: 108,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: 0.45 + 0.45 * s, contraction: 0.55 + 0.35 * s };
    },
  },

  // 2. Lateral Side Plank with Oblique Hip Dip & Press
  side_plank: {
    defaultEquipment: 'floorMatWide',
    defaultCamera: { pos: [0.35, 1.12, 2.82], target: [-0.04, 0.50, 0.02] },
    evaluate(rig, equip, cycle01) {
      // s = 0: crisp elevated side plank peak; s = 1: controlled oblique hip dip (~10 cm drop)
      const s = smoothCycle(cycle01);

      // pelvis.roll (+Z) tilts anatomical right (-X) DOWN toward floor & left (+X) SKYWARD.
      // As hips dip (s -> 1), pelvis rolls 78 -> 85 deg while spine curves upward (+lat)
      // toward supporting shoulder, keeping BOTH supporting elbow and outer foot grounded at Y~0.07 m!
      const rollDeg = lerp(78.0, 85.0, s);
      const spineLat = lerp(4.0, 28.0, s);

      rig.applyPose({
        pelvis: { x: 0, y: 0, z: 0, pitch: 2, yaw: 0, roll: rollDeg },
        spine: { flexion: 2, lateral: spineLat, twist: 0 },
        neck: { nod: 2, turn: 0, tilt: lerp(-4, -18, s) },
        head: { nod: 1, turn: 0, tilt: lerp(-2, -10, s) },
        // Bottom supporting right arm: humerus vertical over planted elbow, forearm resting forward along mat
        armR: {
          flexion: 4,
          abduction: lerp(82, 62, s),
          internalRot: 0,
          elbowFlex: 90,
          pronation: 145,
          wristFlex: 0,
          clavicleElevate: lerp(-3, 5, s),
          clavicleProtract: 4,
          grip: 0.0,
        },
        // Top left arm: reaching straight skyward (+Y)
        armL: {
          flexion: 4,
          abduction: lerp(88, 66, s),
          internalRot: 0,
          elbowFlex: 10,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: 6,
          clavicleProtract: 0,
          grip: 0.15,
        },
        // Staggered athletic side-plank feet: bottom right foot on outer edge, top left staggered slightly forward
        legR: { flexion: -3, abduction: lerp(6.0, 7.5, s), externalRot: 6, kneeFlex: 5, ankleDorsi: 6 },
        legL: { flexion: 12, abduction: lerp(2.0, 4.0, s), externalRot: 6, kneeFlex: 8, ankleDorsi: 6 },
      });

      // Keep supporting elbow/forearm and outer foot cleanly elevated above floor (Y >= 0.024) & centered in X
      const elbowR = rig.getBoneWorldPosition('forearm.R', new THREE.Vector3());
      const footR = rig.getBoneWorldPosition('foot.R', new THREE.Vector3());
      const minSupportY = Math.min(elbowR.y - 0.048, footR.y - 0.032);
      const pelvisBone = rig.bones.get('pelvis');
      if (pelvisBone) {
        pelvisBone.position.y += 0.026 - minSupportY;
        pelvisBone.position.x -= (elbowR.x + footR.x) * 0.5;
        rig.root.updateMatrixWorld(true);
      }

      const concentric = 1 - s;
      return { pulse: 0.35 + 0.65 * concentric, contraction: 0.40 + 0.60 * concentric };
    },
  },

  // 3. Hanging Leg Raise / Hanging Knee Raise (0.00 mm Fixed Overhead Bar Anchors)
  hanging_leg_raise: {
    defaultEquipment: 'pullupRig',
    fixedHandAnchor: true,
    defaultCamera: { pos: [2.42, 1.46, 2.98], target: [0.0, 1.24, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isKnee = params.variant === 'knee';
      const gripX = 0.34 * (params.gripWidth || 1.0);

      // Active hollow hang tuned strictly inside reach envelope (d <= 0.522 m < softStart) for
      // straight athletic hanging arms AND 0.00 mm / 0.00 deg immovable hand anchor lock!
      const pelvisWorldY = lerp(1.072, 1.092, t);
      const pelvisZ = lerp(0.14, 0.10, t);
      const hipFlex = isKnee ? lerp(8, 98, t) : lerp(6, 92, t);
      const kneeFlex = isKnee ? lerp(18, 96, t) : lerp(7, 8, t);

      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvisWorldY - rig.metrics.pelvisHeight,
          z: pelvisZ,
          pitch: lerp(-2, isKnee ? -15 : -13, t),
        },
        spine: { flexion: lerp(2, isKnee ? 17 : 15, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-3, 5, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-2, 4, t), turn: 0, tilt: 0 },
        legL: { flexion: hipFlex, abduction: 3.8, externalRot: 3, kneeFlex, ankleDorsi: -14 },
        legR: { flexion: hipFlex, abduction: 3.8, externalRot: 3, kneeFlex, ankleDorsi: -14 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, 2.18, 0.16),
          ARCH_HAND_Q.pullupOver[side],
          new THREE.Vector3(sgn * (gripX + 0.18), 1.88, 0.08),
          {
            clavicleElevate: lerp(10, 6, t),
            clavicleProtract: lerp(3, 6, t),
            grip: 1.0,
            maxBendDeg: 108,
            maxTwistDeg: 48,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.60 + concentric * 0.40 };
    },
  },

  // 4. Seated Russian Twist (Continuous Cyclic Rotation, Bodyweight or Dumbbells)
  russian_twist: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [1.75, 1.22, 1.98], target: [0.0, 0.36, 0.10] },
    evaluate(rig, equip, cycle01, params = {}) {
      const isDB = params.equipmentKind === 'dumbbells';
      const wave = Math.sin(cycle01 * Math.PI * 2); // Smooth C-infinity -1 .. +1 cyclic twist

      // Seated V-balance: pelvis cleanly above floor, thighs raised, heels hovered >= 0.10 m
      rig.applyPose({
        pelvis: {
          x: 0,
          y: 0.172 - rig.metrics.pelvisHeight,
          z: -0.06,
          pitch: -42,
          yaw: -wave * 4,
          roll: 0,
        },
        spine: { flexion: 15, lateral: wave * 4, twist: wave * 42 },
        neck: { nod: 16, turn: wave * 16, tilt: 0 },
        head: { nod: 8, turn: wave * 8, tilt: 0 },
        legL: { flexion: 65, abduction: 5.5, externalRot: 4, kneeFlex: 45, ankleDorsi: 12 },
        legR: { flexion: 65, abduction: 5.5, externalRot: 4, kneeFlex: 45, ankleDorsi: 12 },
      });

      // Solve arms cleanly in front of rotated chest, safely elevated above thighs for 0 dumbbell/thigh contact
      const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
      const twistRad = wave * 44 * DEG;
      const fwdX = Math.sin(twistRad);
      const fwdZ = Math.cos(twistRad);
      const rightX = -Math.cos(twistRad);
      const rightZ = Math.sin(twistRad);

      const reachFwd = isDB ? 0.44 : 0.40;
      const halfSep = isDB ? 0.165 : 0.068;
      const center = new THREE.Vector3(
        chestPos.x + fwdX * reachFwd,
        chestPos.y + (isDB ? 0.05 : -0.01) - wave * wave * 0.025,
        chestPos.z + fwdZ * reachFwd
      );

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handTarget = new THREE.Vector3(
          center.x - sgn * rightX * halfSep,
          center.y,
          center.z - sgn * rightZ * halfSep
        );
        const elbowPole = new THREE.Vector3(
          chestPos.x - sgn * rightX * 0.36 + fwdX * 0.10,
          chestPos.y - 0.18,
          chestPos.z - sgn * rightZ * 0.36 + fwdZ * 0.10
        );

        rig.solveArmIK(side, handTarget, elbowPole, {
          clavicleElevate: 4,
          clavicleProtract: 8,
          pronation: isDB ? 85 : 75,
          wristFlex: 0,
          grip: isDB ? 1.0 : 0.65,
          palmOffset: 0.068,
          maxBendDeg: 104,
          maxTwistDeg: 46,
        });
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      const effort = Math.abs(wave);
      return { pulse: 0.35 + 0.65 * effort, contraction: 0.45 + 0.55 * effort };
    },
  },

  // 5. Posterior Chain Back Extension (Superman / Barbell Good Morning / Quadruped Bird-Dog)
  back_extension: {
    defaultEquipment: 'floorMat',
    defaultCamera: { pos: [2.35, 1.12, 2.25], target: [0.0, 0.28, 0.10] },
    evaluate(rig, equip, cycle01, params = {}) {
      const variant = params.variant || 'superman';

      if (variant === 'good_morning') {
        const { t, concentric } = repWave(cycle01);
        const isBar = params.equipmentKind === 'squatRack';
        const stanceX = 0.175;
        const toeOut = 10;

        const hipDrop = lerp(-0.015, -0.105, t);
        const hipBack = lerp(-0.01, -0.235, t);
        const hingePitch = lerp(3, 58, t);

        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: hingePitch },
          spine: { flexion: lerp(1, 4, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -26, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-1, -12, t), turn: 0, tilt: 0 },
          armL: !isBar
            ? { flexion: 22, abduction: 68, elbowFlex: 92, pronation: 85, grip: 0.25 }
            : undefined,
          armR: !isBar
            ? { flexion: 22, abduction: 68, elbowFlex: 92, pronation: 85, grip: 0.25 }
            : undefined,
        });

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.066, 0.0),
            new THREE.Vector3(sgn * (stanceX + 0.03), lerp(0.46, 0.48, t), lerp(0.32, 0.22, t)),
            { footFlat: true, footYaw: sgn * toeOut }
          );
        }

        if (isBar) {
          const s3 = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
          const nk = rig.getBoneWorldPosition('neck', new THREE.Vector3());
          const upDir = nk.clone().sub(s3).normalize();
          const backDir = new THREE.Vector3(0, upDir.z, -upDir.y).normalize();
          // Rest barbell cleanly atop upper trapezius shelf with posterior clearance from upper arms at deep hinge
          const barPos = nk
            .clone()
            .addScaledVector(upDir, -0.025)
            .addScaledVector(backDir, 0.148);

          equip.powerRig.barbell.position.set(0, barPos.y, barPos.z);

          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const elbowPole = new THREE.Vector3(
              sgn * 0.56,
              barPos.y - 0.36 * upDir.y + 0.14 * backDir.y,
              barPos.z - 0.36 * upDir.z + 0.14 * backDir.z
            );
            rig.solveAnchoredHandIK(
              side,
              new THREE.Vector3(sgn * 0.51, barPos.y, barPos.z),
              ARCH_HAND_Q.squat[side],
              elbowPole,
              {
                clavicleElevate: 6,
                clavicleProtract: -10,
                grip: 1.0,
                maxBendDeg: 108,
                maxTwistDeg: 48,
                fixedInWorld: false,
              }
            );
          }
        }

        return { pulse: concentric, contraction: t * 0.50 + concentric * 0.50 };
      }

      if (variant === 'bird_dog') {
        // Alternating smooth contralateral activation:
        // First half: Left arm + Right leg extend; Second half: Right arm + Left leg extend
        const c = ((cycle01 % 1) + 1) % 1;
        const extL = c < 0.5 ? 0.5 - 0.5 * Math.cos((c / 0.5) * Math.PI * 2) : 0;
        const extR = c >= 0.5 ? 0.5 - 0.5 * Math.cos(((c - 0.5) / 0.5) * Math.PI * 2) : 0;

        // Quadruped tabletop: knees resting cleanly on mat (Y~0.07), torso gently uphill (76 deg)
        // so planted straight arms (flexion=78 deg) rest flat on the mat and reach cleanly forward (flexion=156 deg)!
        const pelvisY = 0.468;
        const pelvisZ = -0.22;
        const shiftX = (extR - extL) * 0.020;

        rig.applyPose({
          pelvis: {
            x: shiftX,
            y: pelvisY - rig.metrics.pelvisHeight,
            z: pelvisZ,
            pitch: 76,
            yaw: 0,
            roll: (extL - extR) * 2.0,
          },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: -22, turn: 0, tilt: 0 },
          head: { nod: -12, turn: 0, tilt: 0 },
          armL: {
            flexion: lerp(78, 152, extL),
            abduction: 3,
            internalRot: lerp(0, -34, extL),
            elbowFlex: lerp(14, 10, extL),
            pronation: lerp(140, 90, extL),
            wristFlex: lerp(-62, 0, extL),
            clavicleElevate: lerp(2, 10, extL),
            clavicleProtract: lerp(4, 8, extL),
            grip: 0.0,
          },
          armR: {
            flexion: lerp(78, 152, extR),
            abduction: 3,
            internalRot: lerp(0, -34, extR),
            elbowFlex: lerp(14, 10, extR),
            pronation: lerp(140, 90, extR),
            wristFlex: lerp(-62, 0, extR),
            clavicleElevate: lerp(2, 10, extR),
            clavicleProtract: lerp(4, 8, extR),
            grip: 0.0,
          },
          legL: {
            flexion: lerp(76, 12, extR),
            abduction: 5.5,
            externalRot: 3,
            kneeFlex: lerp(88, 14, extR),
            ankleDorsi: lerp(-28, 4, extR),
          },
          legR: {
            flexion: lerp(76, 12, extL),
            abduction: 5.5,
            externalRot: 3,
            kneeFlex: lerp(88, 14, extL),
            ankleDorsi: lerp(-28, 4, extL),
          },
        });

        const peak = Math.max(extL, extR);
        return { pulse: 0.35 + 0.65 * peak, contraction: 0.40 + 0.60 * peak };
      }

      // Default: Prone Floor Superman / Back Extension
      const s = smoothCycle(cycle01);
      rig.applyPose({
        pelvis: {
          x: 0,
          y: 0.128 - rig.metrics.pelvisHeight,
          z: -0.05,
          pitch: lerp(88.5, 84.0, s),
        },
        spine: { flexion: lerp(-5, -24, s), lateral: 0, twist: 0 },
        neck: { nod: lerp(-14, -24, s), turn: 0, tilt: 0 },
        head: { nod: lerp(-8, -14, s), turn: 0, tilt: 0 },
        legL: { flexion: lerp(-4, -22, s), abduction: 6.5, externalRot: 4, kneeFlex: lerp(6, 10, s), ankleDorsi: -30 },
        legR: { flexion: lerp(-4, -22, s), abduction: 6.5, externalRot: 4, kneeFlex: lerp(6, 10, s), ankleDorsi: -30 },
      });

      // Extended athletic overhead Superman reach via IK (straight extended arms, zero ZXY upperarm twist!)
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      const shR = rig.getBoneWorldPosition('upperarm.R', new THREE.Vector3());
      for (const [side, sh] of [
        ['L', shL],
        ['R', shR],
      ]) {
        const sgn = side === 'L' ? 1 : -1;
        const targetPos = new THREE.Vector3(
          sgn * lerp(0.28, 0.25, s),
          sh.y + lerp(0.04, 0.25, s),
          sh.z + lerp(0.61, 0.56, s)
        );
        const elbowPole = new THREE.Vector3(
          sgn * 0.44,
          sh.y - 0.05 + s * 0.10,
          sh.z + 0.26
        );
        rig.solveArmIK(side, targetPos, elbowPole, {
          clavicleElevate: lerp(12, 18, s),
          clavicleProtract: 6,
          pronation: 120,
          wristFlex: 0,
          grip: 0.05,
          palmOffset: 0.068,
          maxBendDeg: 100,
          maxTwistDeg: 46,
        });
      }

      return { pulse: 0.30 + 0.70 * s, contraction: 0.35 + 0.65 * s };
    },
  },

  // 6. Standing Oblique Side Bend & Diagonal Rotational Woodchop
  side_bend: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.58, 1.38, 2.82], target: [0.0, 0.96, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const isDB = params.equipmentKind === 'dumbbells' || !params.equipmentKind;
      const variant = params.variant || 'side_bend';

      if (variant === 'woodchop') {
        const s = smoothCycle(cycle01); // 0 = high-left, 1 = low-right diagonal chop

        const yawDeg = lerp(16, -18, s);
        const twistDeg = lerp(26, -28, s);

        rig.applyPose({
          pelvis: {
            x: lerp(0.02, -0.02, s),
            y: lerp(-0.015, -0.14, s),
            z: lerp(-0.01, -0.08, s),
            pitch: lerp(4, 26, s),
            yaw: yawDeg,
            roll: lerp(-3, 4, s),
          },
          spine: { flexion: lerp(-2, 10, s), lateral: lerp(4, -5, s), twist: twistDeg },
          neck: { nod: lerp(-8, 10, s), turn: lerp(12, -14, s), tilt: 0 },
          head: { nod: lerp(-4, 6, s), turn: lerp(8, -8, s), tilt: 0 },
        });

        groundStandingFeet(rig, 0.21, 0.0, 0.38, 14);

        // Constant-radius spherical arc in front of rotated torso:
        // keeps BOTH arms smoothly inside [0.40, 0.49] m (zero lockout cliff, zero chest/thigh/DB clip!)
        const chestPos = rig.getBoneWorldPosition('spine_03', new THREE.Vector3());
        const rotRad = (yawDeg + twistDeg) * DEG;
        const fwdX = Math.sin(rotRad);
        const fwdZ = Math.cos(rotRad);
        const rightX = -Math.cos(rotRad);
        const rightZ = Math.sin(rotRad);

        const arcRadius = 0.44;
        const elevAng = lerp(34 * DEG, -42 * DEG, s);
        const horizR = arcRadius * Math.cos(elevAng);
        const vertY = arcRadius * Math.sin(elevAng);
        const center = new THREE.Vector3(
          chestPos.x + fwdX * horizR,
          chestPos.y + vertY,
          chestPos.z + fwdZ * horizR
        );

        const halfSep = isDB ? 0.165 : 0.075;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handTarget = new THREE.Vector3(
            center.x - sgn * rightX * halfSep,
            center.y + sgn * 0.02,
            center.z - sgn * rightZ * halfSep
          );
          const elbowPole = new THREE.Vector3(
            chestPos.x - sgn * rightX * 0.40 + fwdX * 0.12,
            center.y - 0.20,
            chestPos.z - sgn * rightZ * 0.40 + fwdZ * 0.12
          );

          rig.solveArmIK(side, handTarget, elbowPole, {
            clavicleElevate: lerp(12, -2, s),
            clavicleProtract: 8,
            pronation: 85,
            wristFlex: 0,
            grip: isDB ? 1.0 : 0.7,
            palmOffset: 0.068,
            maxBendDeg: 102,
            maxTwistDeg: 46,
          });
        }

        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }

        return { pulse: 0.35 + 0.65 * Math.sin(s * Math.PI), contraction: 0.40 + 0.60 * s };
      }

      // Default: Standing Dumbbell Oblique Side Bend (C-infinity smooth right-and-left cyclic bend)
      const wave = Math.sin(cycle01 * Math.PI * 2); // +1 = bend right (-X), -1 = bend left (+X)
      const smoothAbs = Math.sqrt(wave * wave + 0.06) - Math.sqrt(0.06);
      const bendR = 0.5 * (Math.sqrt(wave * wave + 0.06) + wave - Math.sqrt(0.06));
      const bendL = 0.5 * (Math.sqrt(wave * wave + 0.06) - wave - Math.sqrt(0.06));

      // pelvis.roll > 0 tilts right (-X); spine.lateral rotates by -lat around +Z -> negative bends right (-X)
      rig.applyPose({
        pelvis: {
          x: wave * 0.032,
          y: -0.020 - smoothAbs * 0.008,
          z: 0,
          pitch: 2,
          yaw: 0,
          roll: wave * 7.5,
        },
        spine: { flexion: 1, lateral: -wave * 24, twist: 0 },
        neck: { nod: 1, turn: 0, tilt: -wave * 6 },
        head: { nod: 1, turn: 0, tilt: -wave * 4 },
        armL: {
          flexion: 6,
          abduction: Math.max(5, 16 + bendL * 18 - bendR * 10),
          internalRot: 0,
          elbowFlex: 12 + bendR * 18,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: wave * 4.5,
          grip: isDB ? 1.0 : 0.25,
        },
        armR: {
          flexion: 6,
          abduction: Math.max(5, 16 + bendR * 18 - bendL * 10),
          internalRot: 0,
          elbowFlex: 12 + bendL * 18,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: -wave * 4.5,
          grip: isDB ? 1.0 : 0.25,
        },
      });

      groundStandingFeet(rig, 0.175, 0.0, 0.36, 9);

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      const effort = Math.abs(wave);
      return { pulse: 0.35 + 0.65 * effort, contraction: 0.40 + 0.60 * effort };
    },
  },
};

export const AUDIT_VARIANTS = [
  {
    label: 'hanging_leg_raise(knee)',
    archetype: 'hanging_leg_raise',
    params: { variant: 'knee' },
  },
  {
    label: 'russian_twist(DB)',
    archetype: 'russian_twist',
    params: { equipmentKind: 'dumbbells' },
  },
  {
    label: 'back_extension(good_morning)',
    archetype: 'back_extension',
    params: { variant: 'good_morning', equipmentKind: 'squatRack' },
  },
  {
    label: 'back_extension(bird_dog)',
    archetype: 'back_extension',
    params: { variant: 'bird_dog', equipmentKind: 'floorMat' },
  },
  {
    label: 'side_bend(woodchop)',
    archetype: 'side_bend',
    params: { variant: 'woodchop', equipmentKind: 'dumbbells' },
  },
];
