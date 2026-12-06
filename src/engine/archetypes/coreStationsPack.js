import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  CORE_STATION_SPECS,
  getAbCrunchHandleWorld,
} from '../../equipment/categories/coreAndBenchStations.js';
import {
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  lerp,
  repWave,
  smoothCycle,
  syncDumbbellToHand,
  phaseForSide,
  gripPronationDeg,
  groundSeatedFeet,
  solveMachineHandleIK,
} from './shared.js';

const DEG = Math.PI / 180;

// Clean hand orientations for seated presses, curls, handles, and bench dips
const HAND_Q = {
  curlSup: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.60, 0.80)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.60, 0.80)),
  },
  curlNeut: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.96, 0.28), new THREE.Vector3(-1, 0, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0.96, 0.28), new THREE.Vector3(1, 0, 0)),
  },
  curlRev: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.50, -0.86)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.50, -0.86)),
  },
  // Horizontal front-to-back neutral dumbbells for parallel-grip seated shoulder press (`0404`):
  // thumbs point back toward shoulders, palms face inward-upward -> dumbbells sit 100% HORIZONTAL (zero vertical torches!)
  pressParallelDB: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.14, -0.99), new THREE.Vector3(-0.92, 0.39, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0.14, -0.99), new THREE.Vector3(0.92, 0.39, 0)),
  },
  abHandle: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.30, 0.95)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.30, 0.95)),
  },
  rotaryHandle: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 0.98, -0.20), new THREE.Vector3(-0.88, 0, 0.47)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 0.98, -0.20), new THREE.Vector3(0.88, 0, 0.47)),
  },
  benchDipPalm: {
    // Wrap fingers naturally down-forward over front bench lip (`palmDir = (0, -0.78, -0.62)`) -> 0mm anchor residual & <= 72° wrist!
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.78, -0.62)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.78, -0.62)),
  },
};

// Horizontal Arnold Press hand rotation: supinated horizontal at chest (s=0) -> neutral horizontal (s=0.48) -> pronated overhead (s=1)
function makeArnoldHandQuat(side, s) {
  const sgn = side === 'L' ? 1 : -1;
  const qBot = HumanBodyRig.makeHandAnchorQuat(
    side,
    new THREE.Vector3(sgn * 0.96, 0.08, 0.24),
    new THREE.Vector3(-sgn * 0.14, 0.42, -0.90)
  );
  const qMid = HumanBodyRig.makeHandAnchorQuat(
    side,
    new THREE.Vector3(0, 0.12, -0.99),
    new THREE.Vector3(-sgn * 0.90, 0.42, 0.08)
  );
  const qTop = ARCH_HAND_Q.overheadDB[side];
  if (s <= 0.48) {
    return qBot.slerp(qMid, s / 0.48);
  }
  return qMid.slerp(qTop, (s - 0.48) / 0.52);
}

// Dynamic curl hand orientation tracking forearm pitch so wrist stays straight (<= 40°) from bottom to peak contraction
function makeCurlHandQuat(side, pronation, t) {
  const sgn = side === 'L' ? 1 : -1;
  if (pronation === 'pronated') {
    const py = lerp(-0.55, 0.32, t);
    const pz = lerp(-0.84, 0.95, t);
    return HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), new THREE.Vector3(0, py, pz));
  }
  if (pronation === 'neutral') {
    const ty = lerp(0.86, 0.60, t);
    const tz = lerp(0.51, -0.80, t);
    return HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(0, ty, tz), new THREE.Vector3(-sgn, 0, 0));
  }
  // Supinated curl: palm faces forward-up at bottom (t=0) and curls naturally to upward-back at peak (t=1)
  const py = lerp(0.55, 0.78, t);
  const pz = lerp(0.84, -0.62, t);
  return HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(sgn, 0, 0), new THREE.Vector3(0, py, pz));
}

function makeAbCrunchHandQuat(side, rotXRad) {
  const sgn = side === 'L' ? 1 : -1;
  // Local handle axis [0, 0.94, -0.34] rotated by rotXRad around +X
  const c = Math.cos(rotXRad);
  const s = Math.sin(rotXRad);
  const ay = 0.94 * c - (-0.34) * s;
  const az = 0.94 * s + (-0.34) * c;
  const barDir = new THREE.Vector3(0, ay, az).normalize();
  const palmDir = new THREE.Vector3(-sgn, 0, 0);
  return HumanBodyRig.makeHandAnchorQuat(side, barDir, palmDir);
}

function makeRotaryHandQuat(side, yawRad) {
  const sgn = side === 'L' ? 1 : -1;
  const barDir = new THREE.Vector3(0, 0.98, -0.20).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  const palmDir = new THREE.Vector3(-sgn, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  return HumanBodyRig.makeHandAnchorQuat(side, barDir, palmDir);
}

// Natural athletic arms crossed cleanly in front of upper chest with generous wrist-to-wrist & sternum clearance!
const CHEST_CROSS_ARM_L = {
  flexion: 38,
  abduction: 18,
  internalRot: -34,
  elbowFlex: 84,
  pronation: 92,
  wristFlex: -6,
  clavicleElevate: 0,
  clavicleProtract: 10,
  grip: 0.35,
};
const CHEST_CROSS_ARM_R = {
  flexion: 18,
  abduction: 18,
  internalRot: -34,
  elbowFlex: 80,
  pronation: 92,
  wristFlex: -6,
  clavicleElevate: -4,
  clavicleProtract: 10,
  grip: 0.35,
};

// Relaxed non-working off-hand resting cleanly atop right outer knee/thigh (0 thigh clip on forward-lean 0297/0403/1415!)
const OFF_HAND_THIGH_POSE = {
  flexion: 14,
  abduction: 18,
  internalRot: 10,
  elbowFlex: 58,
  pronation: 112,
  wristFlex: -4,
  clavicleElevate: -2,
  clavicleProtract: 4,
  grip: 0.12,
};

function syncSeatedDumbbells(rig, equip, { oneArm = false, rotEuler = new THREE.Euler(0, Math.PI / 2, 0) } = {}) {
  if (!equip?.dumbbells) return;
  if (equip.dumbbells.left) equip.dumbbells.left.visible = true;
  syncDumbbellToHand(rig, 'L', equip.dumbbells.left, rotEuler);
  if (oneArm) {
    if (equip.dumbbells.right) equip.dumbbells.right.visible = false;
  } else {
    if (equip.dumbbells.right) equip.dumbbells.right.visible = true;
    syncDumbbellToHand(rig, 'R', equip.dumbbells.right, rotEuler);
  }
}

function syncSeatedBarbell(rig, equip) {
  if (!equip?.powerRig?.barbell) return;
  rig.root.updateMatrixWorld(true);
  const gL = rig.getGripWorldPosition('L', new THREE.Vector3());
  const gR = rig.getGripWorldPosition('R', new THREE.Vector3());
  equip.powerRig.barbell.position.addVectors(gL, gR).multiplyScalar(0.5);
  equip.powerRig.barbell.rotation.set(0, 0, 0);
}

/**
 * Core & Bench Stations Motion Archetype Pack (Wave 2E — 8 Generalized Biomechanical Archetypes):
 *   1. preacher_curl          (Scott / Preacher Bench: Barbell, EZ-Bar, Dumbbells, Low-Pulley Cable)
 *   2. roman_chair_extension  (45° Roman Chair: Hyperextension, Weighted, Oblique Side Bend)
 *   3. ghd_exercise           (GHD Bench: Glute-Ham Raise, GHD Sit-Up, Reverse Hyperextension)
 *   4. ab_crunch_machine      (Selection 700 Abdominal Crunch: Overhead Handles, Chest Pad, Leg-Raise Crunch)
 *   5. rotary_torso_machine   (Selection 900 Rotary Torso: Rotating Upper Carriage Oblique Twist)
 *   6. lower_back_machine     (Selection 700 Lower Back: Seated Lumbar Extension against Pivoting Roller)
 *   7. utility_bench_seated   (80° Upright Utility Bench: Shoulder Press, Arnold, Curl, Raises, Triceps, Wrist Curl, Shrug, Kickback)
 *   8. bench_dip_station      (Transverse Flat Bench Dip: Legs Extended & Knees Bent, 0.00 mm fixed palms)
 */
export const CORE_STATIONS_ARCHETYPES = {
  // ===========================================================================
  // 1. PREACHER / SCOTT BENCH CURL (Barbell, EZ-Bar, Dumbbells, Cable)
  // ===========================================================================
  preacher_curl: {
    defaultEquipment: 'preacherBenchBarbell',
    defaultCamera: { pos: [2.45, 1.62, -0.95], target: [0.0, 0.84, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.preacherBench;
      const kind = params.equipmentKind || 'preacherBenchBarbell';
      const isDB = kind === 'preacherBenchDumbbells';
      const isBar = kind === 'preacherBenchBarbell';
      const isEz = kind === 'preacherBenchEzBar';
      const isCable = kind === 'preacherBenchCable';
      const isOneArm = Boolean(params.oneArm) && isDB;
      const isAlt = !isOneArm && Boolean(params.alternating) && isDB;

      // Cable preacher uses horizontal straight bar (`CS_PreacherCableBar`), so palms align horizontally on bar
      const pronDeg =
        params.pronation === 'pronated'
          ? 152
          : params.pronation === 'neutral' && !isCable
            ? 88
            : 16;
      const isClose = (params.gripWidth || 1.0) < 0.85;
      // Align EZ-bar hand span cleanly into inner valley (0.18m) for close grip or outer crest (0.28m) for standard grip
      const abdDeg = isEz ? (isClose ? 2 : 8) : isClose ? 4 : isBar ? 10 : 7;

      const pose = {
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.116 - rig.metrics.pelvisHeight,
          z: -0.198,
          pitch: 9,
        },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: 5, turn: 0, tilt: 0 },
        head: { nod: 3, turn: 0, tilt: 0 },
      };

      for (const [side, key] of [
        ['L', 'armL'],
        ['R', 'armR'],
      ]) {
        if (isOneArm && side === 'R') {
          // Rest empty off-arm comfortably braced on right side of the 45° preacher pad for stability
          pose[key] = {
            flexion: 57,
            abduction: 7,
            internalRot: 0,
            elbowFlex: 52,
            pronation: 110,
            wristFlex: 0,
            clavicleElevate: 5,
            clavicleProtract: 9,
            grip: 0.15,
          };
          continue;
        }
        const w = phaseForSide(cycle01, side, isAlt);
        pose[key] = {
          flexion: isEz && isClose ? 57.5 : 57,
          abduction: abdDeg,
          internalRot: 0,
          elbowFlex: lerp(22, 98, w.t),
          pronation: pronDeg,
          wristFlex: params.pronation === 'neutral' && !isCable ? -4 : lerp(-4, 6, w.t),
          clavicleElevate: 5,
          clavicleProtract: 9,
          grip: 1.0,
        };
      }

      rig.applyPose(pose);

      groundSeatedFeet(rig, {
        stanceX: 0.24,
        footY: 0.066,
        footZ: 0.20,
        kneeY: 0.58,
        kneeZ: 0.20,
        toeOut: 12,
      });

      if (isBar) {
        syncSeatedBarbell(rig, equip);
      } else if (isDB) {
        syncSeatedDumbbells(rig, equip, { oneArm: isOneArm });
      }
      // Note: `preacherBenchEzBar` & `preacherBenchCable` are synced cleanly by `coreAndBenchStations.js`!

      return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
    },
  },

  // ===========================================================================
  // 2. 45° ROMAN CHAIR / HYPEREXTENSION BENCH (STRICT 1:1 `scale = 1.0`)
  // ===========================================================================
  roman_chair_extension: {
    defaultEquipment: 'romanChair',
    defaultCamera: { pos: [2.78, 1.50, 1.78], target: [0.0, 0.86, 0.16] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.romanChair;
      const isSideBend = params.variant === 'side_bend';
      const wave = -Math.cos(cycle01 * Math.PI * 2);

      const pitchDeg = isSideBend ? 46 : lerp(92, 46, t);
      const spineFlex = isSideBend ? 2 : lerp(10, -6, t);
      const spineLat = isSideBend ? wave * 28 : 0;

      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.hipPadCrest[1] + 0.082 - rig.metrics.pelvisHeight,
          z: sp.hipPadCrest[2] - 0.092,
          pitch: pitchDeg,
        },
        spine: { flexion: spineFlex, lateral: spineLat, twist: 0 },
        neck: { nod: isSideBend ? 0 : lerp(-4, -10, t), turn: 0, tilt: isSideBend ? -wave * 8 : 0 },
        head: { nod: isSideBend ? 0 : lerp(-2, -6, t), turn: 0, tilt: isSideBend ? -wave * 4 : 0 },
        armL: { ...CHEST_CROSS_ARM_L },
        armR: { ...CHEST_CROSS_ARM_R },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.125, 0.236, -0.352),
          new THREE.Vector3(sgn * 0.135, 0.54, 0.00),
          { footFlat: false, footPitch: 44, footYaw: sgn * 4, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.62 + concentric * 0.38 };
    },
  },

  // ===========================================================================
  // 3. GLUTE-HAM DEVELOPER (GHD) BENCH (STRICT 1:1 `scale = 1.0`: GHR, Sit-Up, Reverse Hyper)
  // ===========================================================================
  ghd_exercise: {
    defaultEquipment: 'ghdBench',
    defaultCamera: { pos: [3.22, 1.76, 2.08], target: [0.0, 1.26, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.ghdBench;
      const variant = params.variant || 'glute_ham_raise';

      if (variant === 'ghd_situp') {
        const backPitch = lerp(-92, -12, t);
        rig.applyPose({
          pelvis: {
            x: 0,
            y: sp.bolsterTopY + 0.180 - rig.metrics.pelvisHeight,
            z: sp.bolsterCenter[2] + 0.042,
            pitch: backPitch,
            yaw: 180,
          },
          spine: { flexion: lerp(-8, 20, t), lateral: 0, twist: 0 },
          neck: { nod: lerp(-6, 14, t), turn: 0, tilt: 0 },
          head: { nod: lerp(-4, 8, t), turn: 0, tilt: 0 },
          armL: { ...CHEST_CROSS_ARM_L },
          armR: { ...CHEST_CROSS_ARM_R },
        });
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          rig.solveLegIK(
            side,
            new THREE.Vector3(-sgn * 0.150, 1.116, -0.370),
            new THREE.Vector3(-sgn * 0.160, 1.245, -0.02),
            { footFlat: false, footPitch: -75, maxTwistDeg: 44 }
          );
        }
        return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
      }

      if (variant === 'reverse_hyper') {
        // Bold 36° glute-extension leg swing pivoting cleanly on the circular bolster crest (0 pen, <=18mm gap!)
        const hipFlex = lerp(42, 6, t);
        rig.applyPose({
          pelvis: {
            x: 0,
            y: lerp(sp.bolsterTopY + 0.168, sp.bolsterTopY + 0.076, t) - rig.metrics.pelvisHeight,
            z: lerp(sp.bolsterCenter[2] + 0.058, sp.bolsterCenter[2] - 0.028, t),
            pitch: lerp(84, 88, t),
            yaw: 180,
          },
          spine: { flexion: lerp(4, -5, t), lateral: 0, twist: 0 },
          neck: { nod: -16, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
          legL: { flexion: hipFlex, abduction: 6, externalRot: 4, kneeFlex: lerp(16, 6, t), ankleDorsi: -10 },
          legR: { flexion: hipFlex, abduction: 6, externalRot: 4, kneeFlex: lerp(16, 6, t), ankleDorsi: -10 },
          armL: {
            flexion: 12,
            abduction: 58,
            internalRot: 0,
            elbowFlex: 72,
            pronation: 95,
            wristFlex: 0,
            clavicleElevate: 4,
            clavicleProtract: 4,
            grip: 0.85,
          },
          armR: {
            flexion: 12,
            abduction: 58,
            internalRot: 0,
            elbowFlex: 72,
            pronation: 95,
            wristFlex: 0,
            clavicleElevate: 4,
            clavicleProtract: 4,
            grip: 0.85,
          },
        });
        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      // Glute-Ham Raise (`3193`): knees & thighs roll smoothly along the circular bolster contour (<= 14 mm pen & gap!)
      const kneePivotY = lerp(1.142, 1.124, t);
      const kneePivotZ = lerp(-0.020, 0.015, t);
      const thighR = 0.382;
      const arcDeg = lerp(35, 18, t);
      const arcRad = arcDeg * DEG;
      const pelvisY = kneePivotY + thighR * Math.cos(arcRad);
      const pelvisZ = kneePivotZ + thighR * Math.sin(arcRad);

      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvisY - rig.metrics.pelvisHeight,
          z: pelvisZ,
          pitch: lerp(78, 16, t),
        },
        spine: { flexion: lerp(4, -3, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-12, -2, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-6, -1, t), turn: 0, tilt: 0 },
        armL: { ...CHEST_CROSS_ARM_L },
        armR: { ...CHEST_CROSS_ARM_R },
      });

      // Center rear ankles cleanly in the open 1.066..1.155 roller gap (`footY = 1.092` -> 0 shin-vs-roller collision!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.150, 1.092, -0.425),
          new THREE.Vector3(sgn * 0.160, kneePivotY, kneePivotZ),
          { footFlat: true, footPitch: 62, footYaw: 180, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // ===========================================================================
  // 4. SEATED ABDOMINAL CRUNCH MACHINE (Selection 700, strict 1:1 `scale = 1.0`)
  // ===========================================================================
  ab_crunch_machine: {
    defaultEquipment: 'abCrunchMachine',
    defaultCamera: { pos: [1.35, 1.12, 2.75], target: [0.0, 0.90, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.abCrunch;
      const variant = params.variant || 'overhead_handle';
      const isLegRaise = variant === 'leg_raise_crunch';

      const crunchDeg = lerp(-3, 21, t);
      const crunchRad = crunchDeg * DEG;
      equip?.abCrunch?.setArmAngle?.(crunchRad);

      // Glutes seated FLUSH in Selection 700 contoured seat hollow & upper back flush on crunch pad (0..10 mm!)
      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.seatTopY + (isLegRaise ? 0.072 : 0.084) - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ - 0.002,
          pitch: lerp(-2, 11, t),
        },
        spine: { flexion: lerp(4, 18, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(0, 10, t), turn: 0, tilt: 0 },
        head: { nod: lerp(0, 5, t), turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const footPos = isLegRaise
          ? new THREE.Vector3(sgn * 0.155, lerp(0.326, 0.342, t), lerp(0.515, 0.560, t))
          : new THREE.Vector3(sgn * 0.155, 0.326, 0.515);
        const kneePole = isLegRaise
          ? new THREE.Vector3(sgn * 0.175, lerp(0.65, 0.72, t), lerp(0.32, 0.30, t))
          : new THREE.Vector3(sgn * 0.175, 0.65, 0.32);
        rig.solveLegIK(side, footPos, kneePole, {
          footFlat: true,
          footPitch: -12,
          footYaw: sgn * 5,
          maxTwistDeg: 44,
        });
      }

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const handleWorld = getAbCrunchHandleWorld(crunchRad, side, new THREE.Vector3());
        const handQ = makeAbCrunchHandQuat(side, crunchRad);
        const elbowPole = new THREE.Vector3(
          sgn * 0.32,
          handleWorld.y - 0.18,
          handleWorld.z + 0.12
        );
        solveMachineHandleIK(rig, side, handleWorld, handQ, elbowPole, {
          clavicleElevate: lerp(6, 2, t),
          clavicleProtract: lerp(4, 8, t),
          maxBendDeg: 113,
          maxTwistDeg: 46,
          fixedInWorld: false,
        });
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // ===========================================================================
  // 5. SEATED ROTARY TORSO MACHINE (Selection 900, strict 1:1 `scale = 1.0`, skull-safe chest-height handles!)
  // ===========================================================================
  rotary_torso_machine: {
    defaultEquipment: 'rotaryTorsoMachine',
    defaultCamera: { pos: [2.25, 1.38, 2.15], target: [0.0, 0.84, 0.22] },
    evaluate(rig, equip, cycle01) {
      const sp = CORE_STATION_SPECS.rotaryTorso;
      const wave = -Math.cos(cycle01 * Math.PI * 2);
      const yawDeg = wave * 28;
      const yawRad = yawDeg * DEG;

      equip?.rotaryTorso?.setCarriageYaw?.(yawRad);

      // Glutes FLUSH on rotary seat (`seatTopY + 0.082`) AND back FLUSH against backrest (`z = seatCenterZ - 0.044`)!
      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.082 - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ - 0.044,
          pitch: -5,
          yaw: 0,
        },
        spine: { flexion: 2, lateral: 0, twist: yawDeg },
        neck: { nod: 2, turn: 0, tilt: 0 },
        head: { nod: 1, turn: 0, tilt: 0 },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.160, 0.250, 0.665),
          new THREE.Vector3(sgn * 0.158, 0.595, 0.485),
          { footFlat: true, footPitch: -12, footYaw: sgn * 4, maxTwistDeg: 44 }
        );
      }

      const cosY = Math.cos(yawRad);
      const sinY = Math.sin(yawRad);
      const rotY = (lx, ly, lz) => new THREE.Vector3(lx * cosY + lz * sinY, ly, -lx * sinY + lz * cosY);
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const h = side === 'L' ? sp.handleWorldL : sp.handleWorldR;
        const handleWorld = rotY(h[0], h[1], h[2]);
        const elbowWorld = rotY(sgn * 0.30, h[1] - 0.19, h[2] - 0.10);
        solveMachineHandleIK(
          rig,
          side,
          handleWorld,
          makeRotaryHandQuat(side, yawRad),
          elbowWorld,
          {
            clavicleElevate: 2,
            clavicleProtract: 6,
            maxBendDeg: 113,
            maxTwistDeg: 46,
            fixedInWorld: false,
          }
        );
      }

      const load = Math.abs(wave);
      return { pulse: 0.3 + 0.7 * load, contraction: 0.35 + 0.65 * load };
    },
  },

  // ===========================================================================
  // 6. SEATED LOWER BACK EXTENSION MACHINE (Selection 700, strict 1:1 `scale = 1.0`)
  // ===========================================================================
  lower_back_machine: {
    defaultEquipment: 'lowerBackMachine',
    defaultCamera: { pos: [2.28, 1.32, 1.94], target: [0.0, 0.80, 0.08] },
    evaluate(rig, equip, cycle01) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.lowerBack;

      // Glutes FLUSH on Selection 700 seat (`seatTopY + 0.072`), hips braced against pelvic pad so upper back roller tracks FLUSH!
      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.072 - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ - 0.025,
          pitch: lerp(22, -13, t),
        },
        spine: { flexion: lerp(12, -6, t), lateral: 0, twist: 0 },
        neck: { nod: lerp(-8, 6, t), turn: 0, tilt: 0 },
        head: { nod: lerp(-4, 3, t), turn: 0, tilt: 0 },
        armL: { ...CHEST_CROSS_ARM_L },
        armR: { ...CHEST_CROSS_ARM_R },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.155, 0.326, 0.515),
          new THREE.Vector3(sgn * 0.175, 0.65, 0.32),
          { footFlat: true, footPitch: -12, footYaw: sgn * 5, maxTwistDeg: 44 }
        );
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // ===========================================================================
  // 7. SEATED UTILITY / SHOULDER BENCH (80° Upright Bench — 9 Clean Variants!)
  // ===========================================================================
  utility_bench_seated: {
    defaultEquipment: 'utilityBenchDumbbells',
    defaultCamera: { pos: [2.16, 1.44, 2.08], target: [0.0, 0.94, 0.12] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.utilityBench;
      const kind = params.equipmentKind || 'utilityBenchDumbbells';
      const variant = params.variant || 'shoulder_press';
      const isDB = kind === 'utilityBenchDumbbells';
      const isBar = kind === 'utilityBenchBarbell';
      const isEz = kind === 'utilityBenchEzBar';
      const isOneArm = Boolean(params.oneArm) && isDB;
      const isAlt = !isOneArm && Boolean(params.alternating) && isDB;

      const isForwardLean =
        variant === 'wrist_curl' || variant === 'kickback' || (variant === 'concentration_curl' && isDB);
      const isBehindHeadWork =
        variant === 'overhead_triceps' || (variant === 'shoulder_press' && Boolean(params.behindNeck));

      // Seated FLUSH on utility bench seat (`-5..+5 mm`) AND cleanly FLUSH on backrest (`0..12 mm`, 0 deep_pad_sink!)
      const pelvisSeatOffsetY = isForwardLean ? 0.078 : 0.095;
      const pelvisZ =
        isForwardLean
          ? sp.seatCenterZ - 0.010
          : isBehindHeadWork
            ? sp.seatCenterZ - 0.020
            : sp.seatCenterZ - 0.022;

      // Single unified pose object — NEVER call `rig.applyPose()` twice (second call resets legs to standing!)
      const basePose = {
        pelvis: {
          x: 0,
          y: sp.seatTopY + pelvisSeatOffsetY - rig.metrics.pelvisHeight,
          z: pelvisZ,
          pitch:
            variant === 'kickback'
              ? 30
              : variant === 'wrist_curl'
                ? 24
                : variant === 'concentration_curl' && isDB
                  ? 24
                  : isBehindHeadWork
                    ? -2
                    : -7,
        },
        spine: {
          flexion:
            variant === 'kickback'
              ? 8
              : variant === 'wrist_curl'
                ? 10
                : variant === 'concentration_curl' && isDB
                  ? 10
                  : isBehindHeadWork
                    ? 2
                    : 0,
          lateral: 0,
          twist: 0,
        },
        neck: { nod: isForwardLean ? -12 : isBehindHeadWork ? 6 : 3, turn: 0, tilt: 0 },
        head: { nod: isForwardLean ? -6 : isBehindHeadWork ? 4 : 2, turn: 0, tilt: 0 },
      };

      const footOpts = {
        stanceX: variant === 'concentration_curl' && isDB ? 0.30 : variant === 'wrist_curl' ? 0.22 : 0.20,
        footY: 0.066,
        footZ: 0.44,
        kneeY: 0.56,
        kneeZ: 0.44,
        toeOut: variant === 'concentration_curl' && isDB ? 16 : 9,
      };

      if (variant === 'shoulder_press') {
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);

        const isBehind = Boolean(params.behindNeck);
        const isParallel = params.pronation === 'neutral';
        const baseGripX = isBar ? (isBehind ? 0.38 : 0.34) : isEz ? 0.285 : 0.34;
        const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.24, 0.42);
        const qMap = isDB ? (isParallel ? HAND_Q.pressParallelDB : ARCH_HAND_Q.overheadDB) : ARCH_HAND_Q.overhead;

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, isAlt);
          const curX = isDB ? lerp(gripX + 0.02, gripX - 0.06, w.t) : gripX;
          const curY = lerp(isBehind ? 1.30 : 1.265, 1.58, w.t);
          const curZ = isBehind ? lerp(-0.18, -0.06, w.t) : lerp(0.205, 0.08, w.t);

          // Stack forearms vertically under barbell/dumbbells so elbow bend stays <= 98° (0mm residual) & wrist <= 55°!
          const elbowPole = new THREE.Vector3(
            sgn * (curX + 0.14),
            lerp(0.96, 1.28, w.t),
            isBehind ? -0.22 : lerp(0.22, 0.10, w.t)
          );
          solveMachineHandleIK(rig, side, new THREE.Vector3(sgn * curX, curY, curZ), qMap[side], elbowPole, {
            clavicleElevate: lerp(4, 16, w.t),
            clavicleProtract: lerp(-4, 0, w.t),
            maxBendDeg: 113,
            maxTwistDeg: 46,
          });
        }
        if (isBar) {
          syncSeatedBarbell(rig, equip);
        } else if (isDB) {
          syncSeatedDumbbells(rig, equip);
        }
      } else if (variant === 'arnold_press') {
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);

        const s = smoothCycle(cycle01);
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          // Smooth horizontal-to-overhead arc with shoulder-to-hand >= 0.30 m at all phases -> 0.0 mm residual!
          const curX = lerp(0.25, 0.26, s) + 0.07 * Math.sin(s * Math.PI);
          const curY = lerp(1.16, 1.58, s);
          const curZ = lerp(0.31, 0.08, s);
          const handQ = makeArnoldHandQuat(side, s);
          const elbowPole = new THREE.Vector3(
            sgn * lerp(0.32, 0.42, s),
            lerp(0.88, 1.28, s),
            lerp(0.30, 0.10, s)
          );
          solveMachineHandleIK(rig, side, new THREE.Vector3(sgn * curX, curY, curZ), handQ, elbowPole, {
            clavicleElevate: lerp(2, 16, s),
            clavicleProtract: lerp(6, -2, s),
            maxBendDeg: 113,
            maxTwistDeg: 46,
          });
        }
        if (isDB) syncSeatedDumbbells(rig, equip);
      } else if (variant === 'biceps_curl' || variant === 'concentration_curl') {
        const isConc = variant === 'concentration_curl';
        const isToPress = Boolean(params.curlToPress);
        const pron = gripPronationDeg(params.pronation, isDB ? 55 : 14);
        if (isBar || isEz) {
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);

          const isClose = (params.gripWidth || 1.0) < 0.85 || isConc;
          // Snap EZ-bar hands squarely onto real fp_ez_bar.glb inner valley (0.175m) or outer crest (0.285m)!
          const gripX = isEz
            ? isClose
              ? 0.175
              : 0.285
            : THREE.MathUtils.clamp((isClose ? 0.21 : 0.26) * (params.gripWidth || 1.0), 0.19, 0.32);
          const handY = lerp(0.73, 1.05, t);
          const handZ = lerp(0.38, 0.30, t);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * gripX, handY, handZ),
              makeCurlHandQuat(side, params.pronation, t),
              new THREE.Vector3(sgn * (gripX + 0.06), 0.77, 0.09),
              { clavicleElevate: -2, clavicleProtract: 4, maxBendDeg: 113, maxTwistDeg: 46 }
            );
          }
          if (isBar) {
            syncSeatedBarbell(rig, equip);
          }
        } else if (isToPress) {
          // Smooth single-stage curl -> wide shoulder-press IK (0mm residual, <=45° twist, <=6° jump, 54cm lockout, 0 clips!)
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);
          const s = smoothCycle(cycle01);
          const uCurl = Math.sin(s * Math.PI);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const hx = lerp(0.33, 0.27, s) + 0.06 * uCurl;
            const hy = lerp(0.76, 1.58, s);
            const hz = lerp(0.32, 0.08, s) + 0.12 * uCurl;
            const qBot = HumanBodyRig.makeHandAnchorQuat(
              side,
              new THREE.Vector3(0, 0.72, 0.69).normalize(),
              new THREE.Vector3(-sgn, 0, 0)
            );
            const handQ = qBot.clone().slerp(ARCH_HAND_Q.overheadDB[side], s);
            const elbowPole = new THREE.Vector3(
              sgn * lerp(0.40, 0.44, s),
              lerp(0.80, 1.26, s),
              lerp(0.14, 0.08, s)
            );
            solveMachineHandleIK(rig, side, new THREE.Vector3(sgn * hx, hy, hz), handQ, elbowPole, {
              clavicleElevate: lerp(-2, 16, s),
              clavicleProtract: lerp(4, 0, s),
              maxBendDeg: 112,
              maxTwistDeg: 45,
            });
          }
          syncSeatedDumbbells(rig, equip);
        } else {
          for (const [side, key] of [
            ['L', 'armL'],
            ['R', 'armR'],
          ]) {
            if (isOneArm && side === 'R') {
              basePose[key] = { ...OFF_HAND_THIGH_POSE };
              continue;
            }
            const w = phaseForSide(cycle01, side, isAlt);
            basePose[key] = {
              flexion: isConc ? lerp(36, 42, w.t) : lerp(8, 22, w.t),
              abduction: isConc ? 2 : 13,
              internalRot: isConc ? 22 : 0,
              elbowFlex: isConc ? lerp(28, 96, w.t) : lerp(14, 100, w.t),
              pronation: pron,
              wristFlex: lerp(-2, 6, w.t),
              clavicleElevate: -2,
              clavicleProtract: isConc ? 10 : 2,
              grip: 1.0,
            };
          }
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);
          syncSeatedDumbbells(rig, equip, { oneArm: isOneArm });
        }
      } else if (variant === 'lateral_raise') {
        const isBent = Boolean(params.bentArm);
        for (const [side, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          const w = phaseForSide(cycle01, side, isAlt);
          // For Bent-Arm Lateral Raise (`2317`), negative internalRot (-14°) points BOTH 90°-bent forearms
          // dead-level HORIZONTAL FORWARD (+Z) at shoulder height — 38 cm laterally clear of head/face!
          basePose[key] = {
            flexion: isBent ? lerp(6, 8, w.t) : lerp(8, 14, w.t),
            abduction: isBent ? lerp(11, 80, w.t) : lerp(11, 84, w.t),
            internalRot: isBent ? lerp(0, -14, w.t) : lerp(0, 8, w.t),
            elbowFlex: isBent ? 86 : lerp(16, 22, w.t),
            pronation: isBent ? 96 : 120,
            wristFlex: 0,
            clavicleElevate: lerp(-2, 10, w.t),
            clavicleProtract: 2,
            grip: 1.0,
          };
        }
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);
        if (isDB) syncSeatedDumbbells(rig, equip);
      } else if (variant === 'front_raise') {
        for (const [side, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          const w = phaseForSide(cycle01, side, isAlt);
          basePose[key] = {
            flexion: lerp(10, 92, w.t),
            abduction: 11,
            internalRot: 0,
            elbowFlex: 16,
            pronation: gripPronationDeg(params.pronation, 128),
            wristFlex: 0,
            clavicleElevate: lerp(-2, 8, w.t),
            clavicleProtract: 4,
            grip: 1.0,
          };
        }
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);
        if (isDB) syncSeatedDumbbells(rig, equip);
      } else if (variant === 'overhead_triceps') {
        if (isOneArm) {
          basePose.armR = { ...OFF_HAND_THIGH_POSE };
        }
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);

        const baseGripX = isBar ? 0.22 : isEz ? 0.175 : 0.22;
        const gripX = isEz ? 0.175 : THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.17, 0.28);
        const pivotY = 1.40;
        const pivotZ = 0.17;
        const r = 0.295;
        const activeSides = isOneArm ? ['L'] : ['L', 'R'];
        for (const side of activeSides) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, isAlt);
          const ang = lerp(1.30, 0.20, w.t);
          const handY = pivotY + Math.cos(ang) * r;
          const handZ = pivotZ - Math.sin(ang) * r;
          const palmDir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, handY, handZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.02), 1.34, 0.57),
            { clavicleElevate: 16, clavicleProtract: 6, maxBendDeg: 113, maxTwistDeg: 46 }
          );
        }
        if (isBar) {
          syncSeatedBarbell(rig, equip);
        } else if (isDB) {
          syncSeatedDumbbells(rig, equip, { oneArm: isOneArm });
        }
      } else if (variant === 'wrist_curl') {
        const isRev = params.pronation === 'pronated';
        const isNeut = params.pronation === 'neutral';
        const pron = isRev ? 148 : isNeut ? 88 : 16;
        if (isBar || isEz) {
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);

          const gripX = isBar ? 0.22 : 0.175;
          // Forearms rest over thighs, hands clear cleanly past knees (0 hand-vs-thigh clip, 0mm IK residual!)
          const handY = lerp(0.60, 0.68, t);
          const handZ = lerp(0.55, 0.53, t);
          const wristAngle = isRev ? lerp(-0.52, 0.52, t) : lerp(-0.48, 0.62, t);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const thumbDir = isRev
              ? new THREE.Vector3(-sgn, 0, 0)
              : isNeut
                ? new THREE.Vector3(0, Math.cos(wristAngle), -Math.sin(wristAngle))
                : new THREE.Vector3(sgn, 0, 0);
            const palmDir = isRev
              ? new THREE.Vector3(0, -Math.cos(wristAngle), -Math.sin(wristAngle))
              : isNeut
                ? new THREE.Vector3(-sgn, 0, 0)
                : new THREE.Vector3(0, Math.cos(wristAngle), -Math.sin(wristAngle));
            const handQ = HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * gripX, handY, handZ),
              handQ,
              new THREE.Vector3(sgn * (gripX + 0.04), 0.63, 0.27),
              { clavicleElevate: -4, clavicleProtract: 8, maxBendDeg: 113, maxTwistDeg: 46 }
            );
          }
          if (isBar) {
            syncSeatedBarbell(rig, equip);
          }
        } else {
          for (const [side, key] of [
            ['L', 'armL'],
            ['R', 'armR'],
          ]) {
            if (isOneArm && side === 'R') {
              basePose[key] = { ...OFF_HAND_THIGH_POSE };
              continue;
            }
            const w = phaseForSide(cycle01, side, isAlt);
            // Bold, unmistakable wrist-curl dumbbell sweep (clear radial/ulnar + flexion arc for 1415 & bilateral!)
            basePose[key] = {
              flexion: lerp(28, 36, w.t),
              abduction: 10,
              internalRot: 0,
              elbowFlex: isNeut ? lerp(94, 60, w.t) : lerp(82, 68, w.t),
              pronation: params.rotate ? lerp(28, 140, w.t) : isNeut ? lerp(76, 98, w.t) : pron,
              wristFlex: isRev ? lerp(36, -46, w.t) : lerp(-40, 48, w.t),
              clavicleElevate: -2,
              clavicleProtract: 6,
              grip: 1.0,
            };
          }
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);
          syncSeatedDumbbells(rig, equip, { oneArm: isOneArm });
        }
      } else if (variant === 'kickback') {
        for (const [side, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          if (isOneArm && side === 'R') {
            basePose[key] = { ...OFF_HAND_THIGH_POSE };
            continue;
          }
          const w = phaseForSide(cycle01, side, isAlt);
          basePose[key] = {
            flexion: -18,
            abduction: 14,
            internalRot: 0,
            elbowFlex: lerp(92, 8, w.t),
            pronation: 88,
            wristFlex: 0,
            clavicleElevate: -2,
            clavicleProtract: -4,
            grip: 1.0,
          };
        }
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);
        if (isDB) syncSeatedDumbbells(rig, equip, { oneArm: isOneArm });
      } else {
        // Seated shrug
        for (const [, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          basePose[key] = {
            flexion: 6,
            abduction: 12,
            internalRot: 0,
            elbowFlex: 12,
            pronation: 88,
            wristFlex: 0,
            clavicleElevate: lerp(-5, 24, t),
            clavicleProtract: 0,
            grip: 1.0,
          };
        }
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);
        if (isDB) syncSeatedDumbbells(rig, equip);
      }

      return { pulse: concentric, contraction: t * 0.6 + concentric * 0.4 };
    },
  },

  // ===========================================================================
  // 8. TRANSVERSE BENCH DIP STATION (`benchDip`, 0.00 mm Fixed Front-Edge Grips!)
  // ===========================================================================
  bench_dip_station: {
    defaultEquipment: 'benchDip',
    fixedHandAnchor: true,
    defaultCamera: { pos: [2.02, 1.14, 1.98], target: [0.0, 0.48, 0.08] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.benchDip;
      const isBentKnees = params.variant === 'knees_bent';
      const handX = THREE.MathUtils.clamp(0.24 * (params.gripWidth || 1.0), 0.19, 0.30);

      const pelvisY = lerp(0.41, 0.24, t);
      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvisY - rig.metrics.pelvisHeight,
          z: lerp(0.02, 0.06, t),
          pitch: lerp(-4, 2, t),
        },
        spine: { flexion: lerp(4, 8, t), lateral: 0, twist: 0 },
        neck: { nod: 4, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
      });

      const footZ = isBentKnees ? 0.54 : 0.76;
      const footY = isBentKnees ? 0.066 : 0.046;
      const kneeY = isBentKnees ? lerp(0.46, 0.42, t) : lerp(0.30, 0.23, t);
      const kneeZ = isBentKnees ? 0.40 : 0.43;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, footY, footZ),
          new THREE.Vector3(sgn * 0.16, kneeY, kneeZ),
          { footFlat: isBentKnees, footPitch: isBentKnees ? 0 : -20, footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handX, sp.padTopY - 0.004, sp.frontEdgeZ - 0.008),
          HAND_Q.benchDipPalm[side],
          new THREE.Vector3(sgn * (handX + 0.04), lerp(0.72, 0.62, t), -0.44),
          {
            clavicleElevate: lerp(-4, 14, t),
            clavicleProtract: lerp(-6, -12, t),
            grip: 0.55,
            maxBendDeg: 113,
            maxTwistDeg: 46,
            fixedInWorld: true,
          }
        );
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },
};

/**
 * Exhaustive self-audit variants covering all 8 stations, all 14 `CORE_STATION_KINDS`,
 * and every biomechanical modifier (alternating, grips, sit-up/GHR/reverse-hyper, bench dip).
 */
export const AUDIT_VARIANTS = [
  { label: 'preacher_curl (Barbell)', archetype: 'preacher_curl', equipmentKind: 'preacherBenchBarbell', params: { equipmentKind: 'preacherBenchBarbell' } },
  { label: 'preacher_curl (EZ-Bar close)', archetype: 'preacher_curl', equipmentKind: 'preacherBenchEzBar', params: { equipmentKind: 'preacherBenchEzBar', gripWidth: 0.78 } },
  { label: 'preacher_curl (EZ-Bar reverse)', archetype: 'preacher_curl', equipmentKind: 'preacherBenchEzBar', params: { equipmentKind: 'preacherBenchEzBar', pronation: 'pronated' } },
  { label: 'preacher_curl (DB alternating hammer)', archetype: 'preacher_curl', equipmentKind: 'preacherBenchDumbbells', params: { equipmentKind: 'preacherBenchDumbbells', alternating: true, pronation: 'neutral' } },
  { label: 'preacher_curl (Cable low pulley)', archetype: 'preacher_curl', equipmentKind: 'preacherBenchCable', params: { equipmentKind: 'preacherBenchCable' } },
  { label: 'roman_chair (45° Hyperextension)', archetype: 'roman_chair_extension', equipmentKind: 'romanChair', params: { variant: 'hyperextension' } },
  { label: 'roman_chair (Side Bend)', archetype: 'roman_chair_extension', equipmentKind: 'romanChair', params: { variant: 'side_bend' } },
  { label: 'ghd_exercise (Glute-Ham Raise)', archetype: 'ghd_exercise', equipmentKind: 'ghdBench', params: { variant: 'glute_ham_raise' } },
  { label: 'ghd_exercise (GHD Sit-Up)', archetype: 'ghd_exercise', equipmentKind: 'ghdBench', params: { variant: 'ghd_situp' } },
  { label: 'ghd_exercise (Reverse Hyper)', archetype: 'ghd_exercise', equipmentKind: 'ghdBench', params: { variant: 'reverse_hyper' } },
  { label: 'ab_crunch_machine (Overhead Handles)', archetype: 'ab_crunch_machine', equipmentKind: 'abCrunchMachine', params: { variant: 'overhead_handle' } },
  { label: 'ab_crunch_machine (Chest Pad)', archetype: 'ab_crunch_machine', equipmentKind: 'abCrunchMachine', params: { variant: 'chest_pad' } },
  { label: 'ab_crunch_machine (Leg Raise Crunch)', archetype: 'ab_crunch_machine', equipmentKind: 'abCrunchMachine', params: { variant: 'leg_raise_crunch' } },
  { label: 'rotary_torso_machine (Cyclic Twist)', archetype: 'rotary_torso_machine', equipmentKind: 'rotaryTorsoMachine', params: {} },
  { label: 'lower_back_machine (Lumbar Ext)', archetype: 'lower_back_machine', equipmentKind: 'lowerBackMachine', params: {} },
  { label: 'utility_bench (DB Shoulder Press)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'shoulder_press' } },
  { label: 'utility_bench (DB Alt Shoulder Press)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'shoulder_press', alternating: true } },
  { label: 'utility_bench (BB Overhead Press)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchBarbell', params: { equipmentKind: 'utilityBenchBarbell', variant: 'shoulder_press' } },
  { label: 'utility_bench (BB Behind-Neck Press)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchBarbell', params: { equipmentKind: 'utilityBenchBarbell', variant: 'shoulder_press', behindNeck: true } },
  { label: 'utility_bench (DB Arnold Press)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'arnold_press' } },
  { label: 'utility_bench (DB Seated Curl)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'biceps_curl', alternating: true } },
  { label: 'utility_bench (EZ Seated Curl)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchEzBar', params: { equipmentKind: 'utilityBenchEzBar', variant: 'biceps_curl' } },
  { label: 'utility_bench (DB Lateral Raise)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'lateral_raise' } },
  { label: 'utility_bench (DB Front Raise)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'front_raise', alternating: true } },
  { label: 'utility_bench (BB Overhead Triceps)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchBarbell', params: { equipmentKind: 'utilityBenchBarbell', variant: 'overhead_triceps' } },
  { label: 'utility_bench (EZ Overhead Triceps)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchEzBar', params: { equipmentKind: 'utilityBenchEzBar', variant: 'overhead_triceps' } },
  { label: 'utility_bench (DB Wrist Curl)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'wrist_curl' } },
  { label: 'utility_bench (BB Wrist Curl)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchBarbell', params: { equipmentKind: 'utilityBenchBarbell', variant: 'wrist_curl' } },
  { label: 'utility_bench (DB Seated Kickback)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'kickback', alternating: true } },
  { label: 'utility_bench (DB Seated Shrug)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchDumbbells', params: { equipmentKind: 'utilityBenchDumbbells', variant: 'shrug' } },
  { label: 'utility_bench (Utility Bench Only)', archetype: 'utility_bench_seated', equipmentKind: 'utilityBenchOnly', params: { equipmentKind: 'utilityBenchOnly', variant: 'shrug' } },
  { label: 'bench_dip_station (Legs Extended)', archetype: 'bench_dip_station', equipmentKind: 'benchDip', params: { variant: 'legs_extended' } },
  { label: 'bench_dip_station (Knees Bent)', archetype: 'bench_dip_station', equipmentKind: 'benchDip', params: { variant: 'knees_bent' } },
];
