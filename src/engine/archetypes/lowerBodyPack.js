import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  lerp,
  phaseForSide,
  repWave,
  syncDumbbellToHand,
} from './shared.js';

/**
 * Pack-local world-space hand anchor quaternions for Lower Body & Glutes grips.
 */
const LOWER_HAND_Q = {
  // Supine hip-crease barbell grip (glute bridge / hip thrust): palms facing down/toward hips
  hipThrustBar: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.82, 0.57)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.82, 0.57)),
  },
  // High-elbows front-rack barbell grip: thumbs inward, palms facing up-forward cradling bar
  frontRack: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.86, 0.51)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.86, 0.51)),
  },
};

/**
 * 6 Lower Body & Glutes Parametric Biomechanical Motion Archetypes.
 *
 * Archetypes:
 *   1. glute_bridge   (bodyweight supine glute bridge + freeBarbell hip thrust)
 *   2. leg_extension  (seated bench quad extension, bilateral or alternating)
 *   3. leg_curl       (prone bench hamstring curl, bilateral or alternating)
 *   4. leg_press      (reclined 45-deg bench leg press)
 *   5. hip_kickback   (donkey kick quadruped / standing lateral abduction / standing adduction)
 *   6. front_squat    (high-elbows barbell front squat / dumbbell goblet squat / single-leg pistol squat)
 */
export const LOWER_BODY_ARCHETYPES = {
  // 1. Glute Bridge / Barbell Hip Thrust (Supine Floor Bridge, Bodyweight or Free Barbell)
  glute_bridge: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [2.05, 1.38, -1.72], target: [0.0, 0.34, 0.05] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar =
        params.equipmentKind === 'freeBarbell' || params.equipmentKind === 'floorMatBarbell';

      // Supine on back (pitch = -90 is flat; more negative tilts pelvis UP while shoulders pivot on floor)
      const bridgeTiltDeg = lerp(2, 25, t); // 2 deg = resting supine, 25 deg = full glute bridge lockout
      const pelvisPitch = -90 - bridgeTiltDeg;
      const tiltRad = THREE.MathUtils.degToRad(bridgeTiltDeg);
      const torsoLen = 0.45;
      const pelvisWorldY = 0.148 + torsoLen * (Math.sin(tiltRad) - Math.sin(THREE.MathUtils.degToRad(2)));
      const pelvisZ = 0.09 - torsoLen * (Math.cos(THREE.MathUtils.degToRad(2)) - Math.cos(tiltRad));

      const pose = {
        pelvis: {
          x: 0,
          y: pelvisWorldY - rig.metrics.pelvisHeight,
          z: pelvisZ,
          pitch: pelvisPitch,
        },
        // Gentle upper-thoracic & cervical flexion keeps head/shoulders resting cleanly on floor as hips rise
        spine: { flexion: lerp(4, 16, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(6, 24, t), turn: 0, tilt: 0 },
        head: { nod: lerp(4, 12, t), turn: 0, tilt: 0 },
      };

      if (!isBar) {
        // Arms resting relaxed beside torso along the floor (counter-pitched so hands stay low near floor!)
        pose.armL = {
          flexion: lerp(-2, -16, t),
          abduction: 20,
          elbowFlex: 10,
          pronation: 148,
          grip: 0.08,
        };
        pose.armR = {
          flexion: lerp(-2, -16, t),
          abduction: 20,
          elbowFlex: 10,
          pronation: 148,
          grip: 0.08,
        };
      }

      rig.applyPose(pose);

      // Plant both feet flat on floor with knees tracking cleanly over toes
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.165, 0.066, 0.48),
          new THREE.Vector3(sgn * 0.185, lerp(0.46, 0.56, t), lerp(0.36, 0.44, t)),
          { footFlat: true, footYaw: sgn * 8, maxTwistDeg: 44 }
        );
      }

      if (isBar) {
        // Place barbell cleanly across upper hip crease ABOVE pelvis & thigh capsules (barY >= 0.225 always)
        const pelvisPos = rig.getBoneWorldPosition('pelvis', new THREE.Vector3());
        const barY = Math.max(0.24, pelvisPos.y + 0.168);
        const barZ = pelvisPos.z + 0.015;
        equip.powerRig.barbell.position.set(0, barY, barZ);

        const gripX = 0.35 * (params.gripWidth || 1.0);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            LOWER_HAND_Q.hipThrustBar[side],
            new THREE.Vector3(sgn * (gripX + 0.08), lerp(0.16, 0.24, t), barZ - 0.22),
            {
              clavicleElevate: lerp(-2, 4, t),
              clavicleProtract: lerp(4, 10, t),
              grip: 1.0,
              maxBendDeg: 106,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // 2. Seated Leg Extension (1:1 Pure Strength Elevated Seat Quad Extension, Bilateral or Alternating)
  leg_extension: {
    defaultEquipment: 'legExtensionMachine',
    defaultCamera: { pos: [2.18, 1.54, 2.08], target: [0.0, 0.84, 0.24] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const wL = phaseForSide(cycle01, 'L', params.alternating);
      const wR = phaseForSide(cycle01, 'R', params.alternating);

      // Seated on genuine 1:1 elevated Pure Strength seat (Y = 0.56..0.707 m, 15 deg upward slope, Z in [-0.047, 0.481])
      // with back resting flush against 4-bar adjusted backrest and knees aligned on cam pivot [0, 0.747, 0.501]!
      rig.applyPose({
        pelvis: {
          x: 0,
          y: 0.722 - rig.metrics.pelvisHeight,
          z: 0.142,
          pitch: -20,
        },
        spine: { flexion: -2, lateral: 0, twist: 0 },
        neck: { nod: 16, turn: 0, tilt: 0 },
        head: { nod: 8, turn: 0, tilt: 0 },
        // Thighs follow 15 deg sloped seat flush onto front knee bolster; knees align on pivot Y=0.747m
        legL: {
          flexion: 81.5,
          abduction: 6.5,
          externalRot: 2.5,
          kneeFlex: lerp(92, 10, wL.t),
          ankleDorsi: lerp(-24, 6, wL.t),
        },
        legR: {
          flexion: 81.5,
          abduction: 6.5,
          externalRot: 2.5,
          kneeFlex: lerp(92, 10, wR.t),
          ankleDorsi: lerp(-24, 6, wR.t),
        },
      });

      // Hands grip real 1:1 side handle (+X rubber grip `node_4_c23`) and side rail (-X `node_2_c16`) cleanly outside hips
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const gripTarget =
          side === 'L'
            ? new THREE.Vector3(0.324, 0.705, 0.236)
            : new THREE.Vector3(-0.278, 0.582, 0.165);
        rig.solveArmIK(
          side,
          gripTarget,
          new THREE.Vector3(sgn * 0.34, 0.85, 0.02),
          {
            clavicleElevate: side === 'R' ? -14 : -4,
            clavicleProtract: side === 'R' ? 9 : 2,
            pronation: side === 'L' ? 105 : 85,
            wristFlex: side === 'L' ? 8 : -6,
            grip: 0.92,
            palmOffset: 0.068,
            maxBendDeg: 100,
            maxTwistDeg: 44,
          }
        );
      }

      const activeT = params.alternating ? Math.max(wL.t, wR.t) : t;
      return { pulse: concentric, contraction: activeT * 0.65 + concentric * 0.35 };
    },
  },

  // 3. Prone Leg Curl (1:1 Selection 900 Elevated V-Bench Hamstring Curl, Bilateral or Alternating)
  leg_curl: {
    defaultEquipment: 'legCurlMachine',
    defaultCamera: { pos: [2.25, 1.56, -1.86], target: [0.0, 0.78, -0.10] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const wL = phaseForSide(cycle01, 'L', params.alternating);
      const wR = phaseForSide(cycle01, 'R', params.alternating);

      // Prone on genuine 1:1 waist-high V-bench (hip apex Y = 0.748 at Z = -0.19; chest pad slopes -9.8 deg to +Z;
      // thigh pad slopes -21 deg to -Z; knees sit right at cam pivot [0, 0.647, -0.629])!
      rig.applyPose({
        pelvis: {
          x: 0,
          y: 0.858 - rig.metrics.pelvisHeight,
          z: -0.19,
          pitch: 99,
        },
        spine: { flexion: -2, lateral: 0, twist: 0 },
        neck: { nod: -24, turn: 0, tilt: 0 },
        head: { nod: -12, turn: 0, tilt: 0 },
        // Thighs conform flush along -21 deg thigh pad; shins curl smoothly under 1:1 ankle roller
        legL: {
          flexion: 32.5,
          abduction: 6.5,
          externalRot: 2,
          kneeFlex: lerp(22, 108, wL.t),
          ankleDorsi: lerp(-12, 8, wL.t),
        },
        legR: {
          flexion: 32.5,
          abduction: 6.5,
          externalRot: 2,
          kneeFlex: lerp(22, 108, wR.t),
          ankleDorsi: lerp(-12, 8, wR.t),
        },
      });

      // Hands reach cleanly around chest pad to grip real 1:1 front handles (`node_3_c4/c5` at X=±0.19, Y=0.415, Z=0.556)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveArmIK(
          side,
          new THREE.Vector3(sgn * 0.215, 0.422, 0.560),
          new THREE.Vector3(sgn * 0.37, 0.60, 0.34),
          {
            clavicleElevate: 4,
            clavicleProtract: 4,
            pronation: 85,
            wristFlex: 10,
            grip: 0.92,
            palmOffset: 0.068,
            maxBendDeg: 108,
            maxTwistDeg: 44,
          }
        );
      }

      const activeT = params.alternating ? Math.max(wL.t, wR.t) : t;
      return { pulse: concentric, contraction: activeT * 0.65 + concentric * 0.35 };
    },
  },

  // 4. 45-Degree Reclined Leg Press (1:1 Pure Strength Linear Leg Press, Deep Flexion to Lockout)
  leg_press: {
    defaultEquipment: 'legPressMachine',
    defaultCamera: { pos: [3.15, 1.82, 2.05], target: [0.0, 0.78, 0.36] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);

      // Reclined supine on bench pad (pitch = -78 deg -> head elevated ~12 deg above hips, all above Y = 0.46)
      rig.applyPose({
        pelvis: {
          x: 0,
          y: 0.588 - rig.metrics.pelvisHeight,
          z: 0.16,
          pitch: -78,
        },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: 8, turn: 0, tilt: 0 },
        head: { nod: 5, turn: 0, tilt: 0 },
        // Base ankle & knee pose; thighs refined cleanly with YXZ outward knee tracking below
        legL: {
          flexion: lerp(54, 104, t),
          abduction: 0,
          externalRot: 0,
          kneeFlex: lerp(14, 108, t),
          ankleDorsi: lerp(2, 18, t),
        },
        legR: {
          flexion: lerp(54, 104, t),
          abduction: 0,
          externalRot: 0,
          kneeFlex: lerp(14, 108, t),
          ankleDorsi: lerp(2, 18, t),
        },
      });

      // Apply clean YXZ hip flexion + outward horizontal abduction so knees track wide at deep 104-deg flexion!
      const hipFlex = lerp(54, 104, t);
      const kneeTrackOut = lerp(7, 15, t);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.rotateBoneAnat(`thigh.${side}`, -hipFlex, sgn * kneeTrackOut, sgn * lerp(5, 2, t), 'YXZ');
      }
      rig.root.updateMatrixWorld(true);

      // Hands gripping bench side edges beside the hips cleanly outside legs
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveArmIK(
          side,
          new THREE.Vector3(sgn * 0.215, 0.455, 0.14),
          new THREE.Vector3(sgn * 0.30, 0.50, -0.14),
          {
            clavicleElevate: -4,
            clavicleProtract: 2,
            pronation: 85,
            wristFlex: -4,
            grip: 0.92,
            palmOffset: 0.068,
            maxBendDeg: 100,
            maxTwistDeg: 44,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
    },
  },

  // 5. Hip Kickback / Abduction / Adduction (Donkey Kick, Standing Lateral Abduction, Standing Adduction)
  hip_kickback: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [2.02, 1.15, 1.98], target: [0.0, 0.58, 0.0] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'donkey';

      if (variant === 'abduction') {
        // Standing lateral hip abduction: active right leg stepped slightly forward (+Z) & left stance foot back (-Z)
        // so the taut cable from right ankle cuff to +X tower passes >12 cm cleanly IN FRONT of standing left shin!
        rig.applyPose({
          pelvis: {
            x: lerp(0.055, 0.085, t),
            y: -0.014,
            z: 0.0,
            pitch: 3,
            roll: lerp(-3, -7, t),
          },
          spine: { flexion: 2, lateral: lerp(2, 5, t), twist: 0 },
          neck: { nod: 0, turn: 0, tilt: lerp(-1, -3, t) },
          // Athletic balance arms comfortably clear of torso & active leg
          armL: { flexion: 12, abduction: lerp(28, 36, t), elbowFlex: 32, pronation: 105, grip: 0.15 },
          armR: { flexion: 12, abduction: lerp(28, 38, t), elbowFlex: 32, pronation: 105, grip: 0.15 },
          // Active right leg angled slightly anterior (16..18 deg flexion) while abducting outward (7 -> 48 deg)
          legR: {
            flexion: lerp(16, 18, t),
            abduction: lerp(7, 48, t),
            externalRot: lerp(4, 9, t),
            kneeFlex: lerp(9, 5, t),
            ankleDorsi: lerp(4, 8, t),
          },
        });

        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.11, 0.066, -0.10),
          new THREE.Vector3(0.125, 0.46, 0.16),
          { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
        );

        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      if (variant === 'adduction') {
        // Standing hip adduction: active right leg sweeps smoothly inward across FRONT of stance left leg
        rig.applyPose({
          pelvis: {
            x: lerp(0.055, 0.072, t),
            y: -0.012,
            z: 0.0,
            pitch: 2,
            roll: lerp(-4, -2, t),
          },
          spine: { flexion: 2, lateral: lerp(3, 1, t), twist: 0 },
          neck: { nod: 0, turn: 0, tilt: 0 },
          armL: { flexion: 12, abduction: lerp(30, 34, t), elbowFlex: 30, pronation: 105, grip: 0.15 },
          armR: { flexion: 12, abduction: lerp(34, 28, t), elbowFlex: 30, pronation: 105, grip: 0.15 },
          legR: {
            flexion: 0,
            abduction: 0,
            externalRot: 0,
            kneeFlex: lerp(8, 12, t),
            ankleDorsi: 6,
          },
        });

        // Clean YXZ hip swing: starts abducted outward, sweeps smoothly across FRONT of stance thigh/knee with full clearance!
        rig.rotateBoneAnat('thigh.R', -lerp(18, 46, t), lerp(-10, 16, t), -lerp(28, 0, t), 'YXZ');
        rig.root.updateMatrixWorld(true);

        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.12, 0.066, -0.05),
          new THREE.Vector3(0.135, 0.46, 0.14),
          { footFlat: true, footYaw: 6, maxTwistDeg: 44 }
        );

        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      // Default: 'donkey' — Quadruped Donkey Kick (planted hands & left knee, active right glute kickback)
      const pelvisPitch = lerp(84, 82, t);
      rig.applyPose({
        pelvis: {
          x: 0.02,
          y: 0.505 - rig.metrics.pelvisHeight,
          z: -0.22,
          pitch: pelvisPitch,
        },
        spine: { flexion: lerp(4, -2, t), lateral: 0, twist: 0 },
        neck: { nod: -26, turn: 0, tilt: 0 },
        head: { nod: -12, turn: 0, tilt: 0 },
        // Support left knee & top of foot resting cleanly on floor (0 HalfPhysics lift!)
        legL: {
          flexion: pelvisPitch,
          abduction: 6,
          externalRot: 2,
          kneeFlex: 86,
          ankleDorsi: -64,
        },
        // Active right leg kicks smoothly from tucked 90-deg knee hover up to full glute extension!
        legR: {
          flexion: lerp(72, -14, t),
          abduction: lerp(10, 7, t),
          externalRot: 3,
          kneeFlex: lerp(92, 86, t),
          ankleDorsi: lerp(-4, 14, t),
        },
      });

      // Plant both palms cleanly on floor beneath shoulders (0.00 mm floor penetration, zero HalfPhysics stutter)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(0.02 + sgn * 0.21, 0.052, 0.32),
          ARCH_HAND_Q.pushup[side],
          new THREE.Vector3(0.02 + sgn * 0.28, 0.30, 0.14),
          {
            clavicleElevate: 2,
            clavicleProtract: 4,
            grip: 0.0,
            localAnchorOffset: FLAT_PALM_LOCAL,
            maxBendDeg: 104,
            maxTwistDeg: 44,
            fixedInWorld: false,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // 6. Front Squat / Goblet Squat / Single-Leg Pistol Squat
  front_squat: {
    defaultEquipment: 'freeBarbell',
    defaultCamera: { pos: [2.12, 1.40, 2.38], target: [0.0, 0.80, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const variant = params.variant || 'front';

      // --- Variant 1: Single-Leg Pistol Squat (Bodyweight) ---
      if (variant === 'pistol') {
        const hipDrop = lerp(-0.016, -0.365, t);
        const hipBack = lerp(-0.01, -0.175, t);
        const torsoLean = lerp(5, 27, t);

        rig.applyPose({
          pelvis: {
            x: lerp(0.055, 0.08, t),
            y: hipDrop,
            z: hipBack,
            pitch: torsoLean,
            roll: lerp(-2, -3, t),
          },
          spine: { flexion: lerp(3, 12, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-3, -18, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-2, -10, t), turn: 0, tilt: 0 },
          // Arms counterbalance straight forward
          armL: {
            flexion: lerp(24, 86, t),
            abduction: lerp(12, 10, t),
            elbowFlex: lerp(18, 12, t),
            pronation: 138,
            grip: 0.15,
          },
          armR: {
            flexion: lerp(24, 86, t),
            abduction: lerp(12, 10, t),
            elbowFlex: lerp(18, 12, t),
            pronation: 138,
            grip: 0.15,
          },
          legR: {
            flexion: 0,
            abduction: 0,
            externalRot: 0,
            kneeFlex: lerp(8, 7, t),
            ankleDorsi: lerp(4, 12, t),
          },
        });

        // Clean YXZ hip lift for extended right leg so it stays clearly lateral & hovering above floor!
        rig.rotateBoneAnat('thigh.R', -lerp(24, 118, t), -lerp(4, 15, t), -lerp(7, 2, t), 'YXZ');
        rig.root.updateMatrixWorld(true);

        // Left foot planted flat on floor as the single-leg stance anchor
        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.115, 0.066, 0.02),
          new THREE.Vector3(0.135, lerp(0.46, 0.48, t), lerp(0.34, 0.56, t)),
          { footFlat: true, footYaw: 8, maxTwistDeg: 44 }
        );

        return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
      }

      // --- Variant 2: Goblet Squat (Dumbbells held cleanly in front of upper chest) ---
      if (variant === 'goblet') {
        const isDB = params.equipmentKind === 'dumbbells' || !params.equipmentKind;
        const stanceX = params.sumo ? 0.24 : 0.195;
        const toeOut = params.sumo ? 24 : 15;
        const hipDrop = lerp(-0.015, -0.395, t);
        const hipBack = lerp(-0.01, -0.185, t);
        const torsoLean = lerp(4, 18, t);

        rig.applyPose({
          pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoLean },
          spine: { flexion: lerp(2, 5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-2, -12, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-1, -6, t), turn: 0, tilt: 0 },
          // Snug goblet hold: elbows tucked comfortably, dumbbells held cleanly right in front of upper chest
          armL: {
            flexion: lerp(38, 46, t),
            abduction: 13,
            internalRot: -14,
            elbowFlex: lerp(92, 88, t),
            pronation: 85,
            wristFlex: 6,
            grip: isDB ? 1.0 : 0.35,
          },
          armR: {
            flexion: lerp(38, 46, t),
            abduction: 13,
            internalRot: -14,
            elbowFlex: lerp(92, 88, t),
            pronation: 85,
            wristFlex: 6,
            grip: isDB ? 1.0 : 0.35,
          },
        });

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, 0.066, 0.02),
            new THREE.Vector3(sgn * lerp(stanceX + 0.04, stanceX + 0.14, t), lerp(0.46, 0.49, t), lerp(0.32, 0.56, t)),
            { footFlat: true, footYaw: sgn * toeOut, maxTwistDeg: 44 }
          );
        }

        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }

        return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
      }

      // --- Variant 3 (default): High-Elbows Barbell Front Squat ---
      const isBar = params.equipmentKind === 'freeBarbell' || !params.equipmentKind;
      const isDB = params.equipmentKind === 'dumbbells';
      const stanceX = params.sumo ? 0.24 : 0.185;
      const toeOut = params.sumo ? 24 : 14;
      const hipDrop = lerp(-0.015, -0.395, t);
      const hipBack = lerp(-0.01, -0.175, t);
      const torsoLean = lerp(3, 15, t);

      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoLean },
        spine: { flexion: lerp(1, 4, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -10, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -5, t), turn: 0, tilt: 0 },
        armL: !isBar
          ? { flexion: lerp(38, 46, t), abduction: 15, internalRot: 18, elbowFlex: 90, pronation: 85, grip: isDB ? 1.0 : 0.25 }
          : undefined,
        armR: !isBar
          ? { flexion: lerp(38, 46, t), abduction: 15, internalRot: 18, elbowFlex: 90, pronation: 85, grip: isDB ? 1.0 : 0.25 }
          : undefined,
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, 0.066, 0.02),
          new THREE.Vector3(sgn * lerp(stanceX + 0.04, stanceX + 0.14, t), lerp(0.46, 0.49, t), lerp(0.32, 0.58, t)),
          { footFlat: true, footYaw: sgn * toeOut, maxTwistDeg: 44 }
        );
      }

      if (isBar) {
        // Rest barbell cleanly ABOVE the upper arms on the anterior deltoid shelf (zero upper-arm piercing!)
        const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
        const neckPos = rig.getBoneWorldPosition('neck', new THREE.Vector3());
        const barY = shL.y + 0.072;
        const barZ = Math.max(shL.z + 0.165, neckPos.z + 0.165);
        equip.powerRig.barbell.position.set(0, barY, barZ);

        const gripX = 0.40 * (params.gripWidth || 1.0);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            LOWER_HAND_Q.frontRack[side],
            new THREE.Vector3(sgn * (gripX + 0.12), barY - 0.34, barZ + 0.38),
            {
              clavicleElevate: 6,
              clavicleProtract: 4,
              grip: 1.0,
              maxBendDeg: 106,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      } else if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: t * 0.45 + concentric * 0.55 };
    },
  },
};

export const AUDIT_VARIANTS = [
  { label: 'glute_bridge(bar)', archetype: 'glute_bridge', params: { equipmentKind: 'freeBarbell' } },
  { label: 'leg_extension(alt)', archetype: 'leg_extension', params: { alternating: true } },
  { label: 'leg_curl(alt)', archetype: 'leg_curl', params: { alternating: true } },
  { label: 'hip_kickback(abduction)', archetype: 'hip_kickback', params: { variant: 'abduction' } },
  { label: 'hip_kickback(adduction)', archetype: 'hip_kickback', params: { variant: 'adduction' } },
  { label: 'front_squat(goblet)', archetype: 'front_squat', params: { variant: 'goblet', equipmentKind: 'dumbbells' } },
  { label: 'front_squat(pistol)', archetype: 'front_squat', params: { variant: 'pistol', equipmentKind: 'none' } },
];
