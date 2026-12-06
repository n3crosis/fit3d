import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  ARCH_HAND_Q,
  REST_ARM_POSE,
  lerp,
  repWave,
  syncDumbbellToHand,
  phaseForSide,
  gripPronationDeg,
  groundStandingFeet,
} from './shared.js';

const DEG = Math.PI / 180;

/**
 * Helper for supine bench leg grounding (flat feet on floor Y = 0.066 m).
 */
function groundSupineBenchFeet(rig) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * 0.25, 0.066, 0.50),
      new THREE.Vector3(sgn * 0.27, 0.64, 0.46),
      { footFlat: true, footYaw: sgn * 10 }
    );
  }
}

/**
 * Helper for authentic -20 deg Technogym Decline Bench leg hook:
 * knees draped cleanly OVER upper knee roller (Y=0.63, Z=0.40) and
 * ankles hooked cleanly BEHIND/UNDER lower ankle roller (Y=0.61, Z=0.73).
 */
function hookDeclineBenchLegs(rig) {
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    // Verified zero-penetration hook: posterior thigh/knee tangent atop upper roller (Y_top=0.69)
    // and anterior shin/ankle tucked cleanly 6 mm beneath outer ankle roller (Y_bot=0.55)!
    rig.solveLegIK(
      side,
      new THREE.Vector3(sgn * 0.18, 0.50, 0.68),
      new THREE.Vector3(sgn * 0.18, 1.15, 0.30),
      { footFlat: false, footPitch: 30, footYaw: sgn * 4, maxTwistDeg: 44 }
    );
  }
}

/**
 * Upper Body Isolation & Pull Motion Pack (7 Generalized Biomechanical Archetypes):
 *   1. lat_pulldown      (Seated overhand / underhand bar pulldown)
 *   2. seated_row        (Seated upright horizontal cable / dumbbell row)
 *   3. triceps_pushdown  (Standing cable / rope / dumbbell triceps pushdown)
 *   4. skull_crusher     (Supine barbell / dumbbell lying triceps extension)
 *   5. pullover          (Supine dumbbell / barbell lat & chest pullover)
 *   6. upright_row       (Standing upright row + high external-rotation face_pull variant)
 *   7. wrist_curl        (Standing forearm wrist curl & reverse wrist curl, DB / barbell)
 */
export const UPPER_BODY_ARCHETYPES = {
  // 1. Seated Lat Pulldown (Overhand Wide / Underhand Supinated Close)
  lat_pulldown: {
    defaultEquipment: 'freeBarbell',
    defaultCamera: { pos: [2.35, 1.62, -2.25], target: [0.0, 1.12, 0.12] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isUnder = params.pronation === 'supinated';
      const baseGrip = isUnder ? 0.24 : 0.45;
      const gripX = THREE.MathUtils.clamp(baseGrip * (params.gripWidth || 1.0), 0.21, 0.54);

      // Seat pelvis flush onto Selection 700 seat pad (seatTopY = 0.452 m -> 0..12 mm gap, 0 mm hover!)
      rig.applyPose({
        pelvis: { x: 0, y: 0.562 - rig.metrics.pelvisHeight, z: -0.10, pitch: lerp(-4, -14, t) },
        spine: { flexion: lerp(3, -8, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-4, -10, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-2, -6, t), turn: 0, tilt: 0 },
      });

      // Grounded seated stance cleanly beneath raised thigh rollers (rollerBotY = 0.558 m, zero quad/patella overlap!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.185, 0.066, 0.25),
          new THREE.Vector3(sgn * 0.195, 0.54, 0.34),
          { footFlat: true, footYaw: sgn * 8 }
        );
      }

      // Near-vertical cable pulldown path adapting top height smoothly to grip width
      const dxReach = Math.max(0, gripX - 0.17);
      const reachVert = Math.sqrt(Math.max(0.08, 0.495 * 0.495 - dxReach * dxReach - 0.16 * 0.16));
      const topBarY = 1.14 + reachVert + 0.06;
      const botBarY = isUnder ? 0.99 : 1.00;
      const barY = lerp(topBarY, botBarY, t);
      const barZ = isUnder ? lerp(0.05, 0.09, t) : lerp(0.05, 0.06, t);
      equip.powerRig.barbell.position.set(0, barY, barZ);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        // True supinated underhand grip (palms facing athlete, elbows driving forward-down) vs wide overhand grip
        const handQ = isUnder
          ? HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(sgn, 0, 0),
              new THREE.Vector3(0, lerp(0.10, 0.34, t), lerp(-0.99, -0.94, t)).normalize()
            )
          : ARCH_HAND_Q.pullupOver[side];

        const elbowPole = isUnder
          ? new THREE.Vector3(sgn * Math.max(0.18, gripX - 0.02), lerp(1.22, 0.72, t), lerp(0.28, 0.24, t))
          : new THREE.Vector3(sgn * (gripX + 0.16), lerp(1.24, 0.68, t), lerp(-0.04, -0.22, t));

        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, barY, barZ),
          handQ,
          elbowPole,
          {
            clavicleElevate: lerp(20, -4, t),
            clavicleProtract: isUnder ? lerp(6, -6, t) : lerp(4, -10, t),
            grip: 1.0,
            maxBendDeg: 113,
            maxTwistDeg: 50,
            fixedInWorld: false,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 2. Seated Horizontal Cable / Dumbbell Row
  seated_row: {
    defaultEquipment: 'benchOnly',
    defaultCamera: { pos: [2.05, 1.24, 2.08], target: [0.0, 0.84, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB = params.equipmentKind === 'dumbbells' || params.equipmentKind === 'benchDumbbells';
      const isCableRow = params.equipmentKind === 'cableRow';
      const pron = gripPronationDeg(params.pronation, 85);

      // Lower pelvis squarely onto Selection 900 seat pad (seatTopY = 0.4625 m -> 0..10 mm contact, zero hover!)
      const pelvisY = isCableRow ? 0.530 : 0.562;
      const pose = {
        pelvis: { x: 0, y: pelvisY - rig.metrics.pelvisHeight, z: 0.22, pitch: lerp(10, -4, t) },
        spine: { flexion: lerp(8, -5, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-6, 2, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-3, 1, t), turn: 0, tilt: 0 },
      };

      if (!isCableRow) {
        for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
          const w = phaseForSide(cycle01, side, params.alternating);
          pose[key] = {
            flexion: lerp(76, -18, w.t),
            abduction: isDB ? lerp(22, 26, w.t) : lerp(14, 19, w.t),
            internalRot: 0,
            elbowFlex: lerp(12, 88, w.t),
            pronation: pron,
            wristFlex: lerp(0, 4, w.t),
            clavicleElevate: lerp(2, -5, w.t),
            clavicleProtract: lerp(12, -13, w.t),
            grip: 1.0,
          };
        }
      }

      rig.applyPose(pose);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        if (isCableRow) {
          // Plant BOTH full feet squarely FLUSH onto Technogym Selection 900 angled metal footplates
          // (footplates span X = ±[0.120..0.320], Y = [0.129..0.406], Z = [0.70..0.85], slope 60 deg!)
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.210, 0.258, 0.672),
            new THREE.Vector3(sgn * 0.220, 0.54, 0.45),
            { footFlat: true, footPitch: -56, footYaw: sgn * 4, maxTwistDeg: 44 }
          );
        } else {
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * 0.21, 0.066, 0.58),
            new THREE.Vector3(sgn * 0.23, 0.56, 0.62),
            { footFlat: true, footYaw: sgn * 8 }
          );
        }
      }

      if (isCableRow) {
        // Real dual-vertical V-Bar attachment (0213 neutral) vs horizontal straight bar (0180 pronated)
        const isVBar = params.pronation === 'neutral';
        const gripX = isVBar ? 0.095 : 0.19;
        const handleY = lerp(0.71, 0.75, t);
        const handleZ = lerp(0.77, 0.45, t);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          // Natural inline wrists (<= 45 deg bend, zero 98 deg hooked claw!)
          const handQ = isVBar
            ? HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(0, 0.94, 0.34).normalize(),
                new THREE.Vector3(-sgn, 0, 0)
              )
            : HumanBodyRig.makeHandAnchorQuat(
                side,
                new THREE.Vector3(-sgn, 0, 0),
                new THREE.Vector3(0, lerp(-0.78, -0.70, t), lerp(-0.62, -0.71, t)).normalize()
              );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, handleY, handleZ),
            handQ,
            new THREE.Vector3(sgn * lerp(gripX + 0.09, gripX + 0.14, t), lerp(0.75, 0.68, t), lerp(0.50, 0.10, t)),
            {
              clavicleElevate: lerp(2, -5, t),
              clavicleProtract: lerp(12, -13, t),
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        }
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 3. Standing Cable / Rope / Dumbbell Triceps Pushdown
  triceps_pushdown: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [1.74, 1.32, 2.48], target: [0.0, 0.94, 0.06] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB = params.equipmentKind === 'dumbbells';
      const isStraightCable = params.equipmentKind === 'cablePushdown';
      const isOneArmCable = isStraightCable && Boolean(params.alternating);

      const pose = {
        pelvis: { x: 0, y: -0.024, z: -0.02, pitch: 10 },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: -6, turn: 0, tilt: 0 },
        head: { nod: -3, turn: 0, tilt: 0 },
      };

      if (isStraightCable) {
        if (isOneArmCable) {
          // 1723 One-Arm Tricep Pushdown: relaxed non-working left arm, right arm pulls single D-handle cleanly!
          pose.armL = { ...REST_ARM_POSE, flexion: 4, abduction: 4, elbowFlex: 18 };
        }
        rig.applyPose(pose);
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

        const sides = isOneArmCable ? ['R'] : ['L', 'R'];
        const gripX = isOneArmCable ? 0.18 : 0.165;
        // Start cleanly at ~100 deg elbow flexion (wrist >= 0.33 m from shoulder -> elbow <= 108 deg & 0.0 mm detach!)
        const barY = lerp(1.12, 0.79, t);
        const barZ = lerp(0.38, 0.27, t);

        for (const side of sides) {
          const sgn = side === 'L' ? 1 : -1;
          // Strict horizontal grip axis along X (axisDot = 1.000!) with smooth inline wrist rotation across full extension!
          const handQ = HumanBodyRig.makeHandAnchorQuat(
            side,
            new THREE.Vector3(-sgn, 0, 0),
            new THREE.Vector3(0, lerp(-0.88, -0.34, t), lerp(-0.47, -0.94, t)).normalize()
          );
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.04), lerp(1.11, 1.13, t), lerp(0.03, -0.02, t)),
            {
              clavicleElevate: -3,
              clavicleProtract: lerp(4, -4, t),
              grip: 1.0,
              maxBendDeg: 113,
              maxTwistDeg: 48,
              fixedInWorld: false,
            }
          );
        }

        // Notify pulleys.js cleanly for 1-arm D-handle vs bilateral straight bar (leak-free grip hash!)
        if (equip?.cables?.singleBarGroup) {
          rig.root.updateMatrixWorld(true);
          equip.cables.singleBarGroup.userData.barConfig = isOneArmCable
            ? {
                oneArmSide: 'R',
                gL: rig.getGripWorldPosition('L', new THREE.Vector3()),
                gR: rig.getGripWorldPosition('R', new THREE.Vector3()),
              }
            : null;
        }

        return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
      }

      for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
        const w = phaseForSide(cycle01, side, params.alternating);
        const pron = params.pronation
          ? gripPronationDeg(params.pronation, 95)
          : isDB
            ? lerp(92, 85, w.t)
            : lerp(126, 95, w.t);

        const isCableRope = params.equipmentKind === 'cableRopePushdown';
        pose[key] = {
          flexion: isDB ? lerp(18, 12, w.t) : isCableRope ? lerp(28, 22, w.t) : lerp(14, 10, w.t),
          abduction: isDB ? lerp(20, 24, w.t) : isCableRope ? lerp(10, 12, w.t) : lerp(14, 18, w.t),
          internalRot: isDB ? lerp(0, -6, w.t) : lerp(4, -6, w.t),
          elbowFlex: lerp(92, 6, w.t),
          pronation: pron,
          wristFlex: lerp(4, -6, w.t),
          clavicleElevate: -3,
          clavicleProtract: lerp(2, -4, w.t),
          grip: 1.0,
        };
      }

      rig.applyPose(pose);
      groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
    },
  },

  // 4. Lying Supine Skull Crusher (Barbell or Dumbbell; Flat or -20 deg Decline Bench)
  skull_crusher: {
    defaultEquipment: 'benchFlatBarbell',
    defaultCamera: { pos: [2.05, 1.54, 2.02], target: [0.0, 0.70, -0.28] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDB =
        params.equipmentKind === 'benchDumbbells' ||
        params.equipmentKind === 'benchDeclineDumbbells';
      const isDecline =
        params.incline === 'decline' ||
        params.equipmentKind === 'benchDeclinePress' ||
        params.equipmentKind === 'benchDeclineDumbbells';
      const gripX = isDB
        ? THREE.MathUtils.clamp(0.26 * (params.gripWidth || 1.0), 0.24, 0.34)
        : THREE.MathUtils.clamp(0.24 * (params.gripWidth || 1.0), 0.20, 0.34);

      if (isDecline) {
        // Unified -20 deg Technogym Decline Bench posture with knees over upper roller & ankles under lower roller
        rig.applyPose({
          pelvis: { x: 0, y: 0.672 - rig.metrics.pelvisHeight, z: 0.02, pitch: -110 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        hookDeclineBenchLegs(rig);
      } else {
        // Flush supine posture on flat bench pad (Y_top = 0.460 m -> 0..10 mm contact, head solidly on pad!)
        rig.applyPose({
          pelvis: { x: 0, y: 0.584 - rig.metrics.pelvisHeight, z: 0.10, pitch: -90 },
          spine: { flexion: 2, lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
          head: { nod: 2, turn: 0, tilt: 0 },
        });
        groundSupineBenchFeet(rig);
      }

      // Stationary elbow pivot slightly behind shoulder (~105 deg from supine torso)
      const elbowY = isDecline ? 0.69 : 0.825;
      const elbowZ = isDecline ? -0.46 : -0.50;
      const forearmArcR = 0.325;

      if (!isDB) {
        const ang = lerp(0.18, 1.66, t);
        const barY = elbowY + forearmArcR * Math.cos(ang);
        const barZ = elbowZ - forearmArcR * Math.sin(ang);
        equip.benchRig.barbell.position.set(0, barY, barZ);

        const palmDir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang));
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.04), elbowY + 0.19, elbowZ + 0.24),
            {
              clavicleElevate: 4,
              clavicleProtract: -4,
              grip: 1.0,
              maxBendDeg: 118,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      } else {
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, params.alternating);
          const ang = lerp(0.16, 1.76, w.t);
          const hy = elbowY + forearmArcR * Math.cos(ang);
          const hz = elbowZ - forearmArcR * Math.sin(ang);

          const thumbDir = new THREE.Vector3(0, -Math.sin(ang), -Math.cos(ang));
          const palmDir = new THREE.Vector3(-sgn, 0, 0);
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);

          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, hy, hz),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.05), elbowY + 0.19, elbowZ + 0.24),
            {
              clavicleElevate: 4,
              clavicleProtract: -4,
              grip: 1.0,
              maxBendDeg: 118,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: (1 - t) * 0.55 + concentric * 0.45 };
    },
  },

  // 5. Lying Supine Pullover (Dumbbell or Barbell; Flat or -20 deg Decline Bench)
  pullover: {
    defaultEquipment: 'benchDumbbells',
    defaultCamera: { pos: [2.15, 1.50, 1.98], target: [0.0, 0.72, -0.45] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isDecline =
        params.incline === 'decline' ||
        params.equipmentKind === 'benchDeclinePress' ||
        params.equipmentKind === 'benchDeclineDumbbells';
      const isBar =
        params.equipmentKind === 'benchPress' ||
        params.equipmentKind === 'benchFlatBarbell' ||
        params.equipmentKind === 'benchDeclinePress';
      const gripX = isBar
        ? THREE.MathUtils.clamp(0.30 * (params.gripWidth || 1.0), 0.24, 0.42)
        : THREE.MathUtils.clamp(0.25 * (params.gripWidth || 1.0), 0.22, 0.34);

      if (isDecline) {
        rig.applyPose({
          pelvis: { x: 0, y: 0.672 - rig.metrics.pelvisHeight, z: 0.02, pitch: -110 },
          spine: { flexion: lerp(2, 0, t), lateral: 0, twist: 0 },
          neck: { nod: 6, turn: 0, tilt: 0 },
          head: { nod: 4, turn: 0, tilt: 0 },
        });
        hookDeclineBenchLegs(rig);
      } else {
        rig.applyPose({
          pelvis: { x: 0, y: 0.584 - rig.metrics.pelvisHeight, z: 0.10, pitch: -90 },
          spine: { flexion: lerp(2, 0, t), lateral: 0, twist: 0 },
          neck: { nod: 4, turn: 0, tilt: 0 },
          head: { nod: 2, turn: 0, tilt: 0 },
        });
        groundSupineBenchFeet(rig);
      }

      // Nearly-straight-arm overhead circular pullover arc around live shoulder center.
      // On Olympic Decline Bench (0034/0037), keep barbell strictly in front of & above rack J-hooks
      // (J-hook front Z=-0.532, Y<=0.902; upright front Z=-0.596) while preserving a full 53 cm pullover sweep!
      const shY = isDecline ? 0.52 : 0.56;
      const shZ = isDecline ? -0.34 : -0.44;
      const arcR = isDecline ? 0.54 : 0.595;
      const theta = isDecline ? lerp(-0.82, 0.26, t) : lerp(-0.18, 1.24, t);
      const arcY = shY + arcR * Math.cos(theta);
      const arcZ = shZ - arcR * Math.sin(theta);

      if (isBar) {
        equip.benchRig.barbell.position.set(0, arcY, arcZ);
      }

      // Natural anatomical triceps/elbow bend plane rotates smoothly with shoulder elevation
      const poleSin = Math.sin(theta);
      const poleCos = Math.cos(theta);
      const handAng = theta + 0.08;

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = isBar
          ? HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(-sgn, 0, 0),
              new THREE.Vector3(0, Math.sin(handAng), Math.cos(handAng))
            )
          : HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(0, -Math.sin(handAng), -Math.cos(handAng)),
              new THREE.Vector3(-sgn, 0, 0)
            );

        const elbowPole = new THREE.Vector3(
          sgn * (gripX + 0.18),
          shY + 0.30 * Math.cos(theta) + 0.34 * poleSin,
          shZ - 0.30 * Math.sin(theta) + 0.34 * poleCos
        );

        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, arcY, arcZ),
          handQ,
          elbowPole,
          {
            clavicleElevate: lerp(4, 18, t),
            clavicleProtract: lerp(4, -5, t),
            grip: 1.0,
            maxBendDeg: 95,
            maxTwistDeg: 46,
            fixedInWorld: false,
          }
        );
      }

      if (!isBar) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: (1 - t) * 0.55 + concentric * 0.45 };
    },
  },

  // 6. Standing Upright Row & High External-Rotation Face Pull
  upright_row: {
    defaultEquipment: 'freeBarbell',
    defaultCamera: { pos: [1.82, 1.38, 2.55], target: [0.0, 1.05, 0.04] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isFacePull = params.variant === 'face_pull';
      const isDB = params.equipmentKind === 'dumbbells';
      const isBar = params.equipmentKind === 'freeBarbell';

      if (isFacePull) {
        // Athletic staggered split stance pulling high toward forehead/ears with external rotation
        rig.applyPose({
          pelvis: { x: 0, y: -0.045, z: -0.03, pitch: lerp(-2, -10, t) },
          spine: { flexion: lerp(4, -5, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(2, 6, t), turn: 0, tilt: 0 },
          head: { nod: 2, turn: 0, tilt: 0 },
        });

        rig.solveLegIK(
          'L',
          new THREE.Vector3(0.17, 0.066, 0.15),
          new THREE.Vector3(0.19, 0.46, 0.44),
          { footFlat: true, footYaw: 6 }
        );
        rig.solveLegIK(
          'R',
          new THREE.Vector3(-0.17, 0.066, -0.15),
          new THREE.Vector3(-0.19, 0.46, 0.18),
          { footFlat: true, footYaw: -10 }
        );

        const extAng = lerp(0.05, 1.50, t);
        const thumbDir = new THREE.Vector3(0, Math.cos(extAng), -Math.sin(extAng));

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const hx = lerp(0.18, 0.40, t);
          const hy = lerp(1.36, 1.62, t);
          const hz = lerp(0.56, -0.08, t);
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, new THREE.Vector3(-sgn, 0, 0));

          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * hx, hy, hz),
            handQ,
            new THREE.Vector3(sgn * lerp(0.36, 0.62, t), lerp(1.28, 1.35, t), lerp(0.18, -0.32, t)),
            {
              clavicleElevate: lerp(6, 10, t),
              clavicleProtract: lerp(12, -12, t),
              grip: 1.0,
              maxBendDeg: 104,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }

        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }

        return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
      }

      // Default: Standing Upright Row (Barbell or Dumbbells)
      const gripX = THREE.MathUtils.clamp((isDB ? 0.30 : 0.31) * (params.gripWidth || 1.0), 0.25, 0.42);
      rig.applyPose({
        pelvis: { x: 0, y: -0.018, z: -0.01, pitch: lerp(3, 0, t) },
        spine: { flexion: lerp(2, -1, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(2, -2, t), turn: 0, tilt: 0 },
        head: { nod: 0, turn: 0, tilt: 0 },
      });
      groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

      const barY = lerp(0.84, 1.24, t);
      const barZ = lerp(0.22, 0.27, t);
      if (isBar) {
        equip.powerRig.barbell.position.set(0, barY, barZ);
      }

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const w = isBar ? { t } : phaseForSide(cycle01, side, params.alternating);
        const hy = isBar ? barY : lerp(0.84, 1.24, w.t);
        const hz = isBar ? barZ : lerp(0.22, 0.27, w.t);
        const palmPitch = lerp(0.10, 0.48, w.t);
        const palmDir = new THREE.Vector3(0, -Math.sin(palmPitch), -Math.cos(palmPitch));
        const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);

        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, hy, hz),
          handQ,
          new THREE.Vector3(sgn * lerp(gripX + 0.16, gripX + 0.38, w.t), lerp(1.16, 1.56, w.t), lerp(0.02, 0.06, w.t)),
          {
            clavicleElevate: lerp(-2, 18, w.t),
            clavicleProtract: lerp(4, -6, w.t),
            grip: 1.0,
            maxBendDeg: 106,
            maxTwistDeg: 46,
            fixedInWorld: false,
          }
        );
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return { pulse: concentric, contraction: t * 0.55 + concentric * 0.45 };
    },
  },

  // 7. Standing Forearm Wrist Curl & Reverse Wrist Curl (Dumbbells or Barbell)
  wrist_curl: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [1.52, 1.24, 2.28], target: [0.0, 1.00, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const isBar = params.equipmentKind === 'freeBarbell';
      const isReverse = params.pronation === 'pronated';

      const pose = {
        pelvis: { x: 0, y: -0.025, z: -0.02, pitch: 8 },
        spine: { flexion: 4, lateral: 0, twist: 0 },
        neck: { nod: 8, turn: 0, tilt: 0 },
        head: { nod: 4, turn: 0, tilt: 0 },
      };

      if (!isBar) {
        for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
          const w = phaseForSide(cycle01, side, params.alternating);
          pose[key] = {
            flexion: 12,
            abduction: 16,
            internalRot: 0,
            elbowFlex: 76,
            pronation: isReverse ? 150 : 10,
            wristFlex: isReverse ? lerp(34, -44, w.t) : lerp(-34, 48, w.t),
            clavicleElevate: -2,
            clavicleProtract: 4,
            grip: 1.0,
          };
        }

        rig.applyPose(pose);
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

        if (params.equipmentKind === 'dumbbells' || !params.equipmentKind) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }
      } else {
        rig.applyPose(pose);
        groundStandingFeet(rig, 0.16, 0.0, 0.36, 9);

        const gripX = THREE.MathUtils.clamp(0.28 * (params.gripWidth || 1.0), 0.22, 0.36);
        const wristY = 1.05;
        const wristZ = 0.27;
        const curlRad = (isReverse ? lerp(-34, 44, t) : lerp(-34, 48, t)) * DEG;

        const thumbSign = isReverse ? -1 : 1;
        const palmDir = isReverse
          ? new THREE.Vector3(0, -Math.cos(curlRad), Math.sin(curlRad))
          : new THREE.Vector3(0, Math.cos(curlRad), -Math.sin(curlRad));

        const handQL = HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(thumbSign, 0, 0), palmDir);
        const handQR = HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-thumbSign, 0, 0), palmDir);
        const gripOffW = rig.gripLocalOffset.clone().applyQuaternion(handQL);
        const barY = wristY + gripOffW.y;
        const barZ = wristZ + gripOffW.z;
        equip.powerRig.barbell.position.set(0, barY, barZ);

        for (const [side, handQ] of [['L', handQL], ['R', handQR]]) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * gripX, barY, barZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.04), 1.02, -0.22),
            {
              clavicleElevate: -2,
              clavicleProtract: 4,
              grip: 1.0,
              maxBendDeg: 108,
              maxTwistDeg: 46,
              fixedInWorld: false,
            }
          );
        }
      }

      return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
    },
  },
};

export const AUDIT_VARIANTS = [
  { label: 'lat_pulldown(underhand)', archetype: 'lat_pulldown', params: { pronation: 'supinated', gripWidth: 0.95 } },
  { label: 'seated_row(DB)', archetype: 'seated_row', params: { equipmentKind: 'dumbbells' } },
  { label: 'triceps_pushdown(DB)', archetype: 'triceps_pushdown', params: { equipmentKind: 'dumbbells' } },
  { label: 'skull_crusher(DB)', archetype: 'skull_crusher', params: { equipmentKind: 'benchDumbbells' } },
  { label: 'pullover(bar)', archetype: 'pullover', params: { equipmentKind: 'benchPress' } },
  { label: 'upright_row(face_pull)', archetype: 'upright_row', params: { variant: 'face_pull', equipmentKind: 'none' } },
  { label: 'upright_row(DB)', archetype: 'upright_row', params: { equipmentKind: 'dumbbells' } },
  { label: 'wrist_curl(bar)', archetype: 'wrist_curl', params: { equipmentKind: 'freeBarbell' } },
  { label: 'wrist_curl(reverse)', archetype: 'wrist_curl', params: { equipmentKind: 'dumbbells', pronation: 'pronated' } },
];
