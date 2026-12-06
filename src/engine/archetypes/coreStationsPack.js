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
  abHandle: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.30, 0.95)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.30, 0.95)),
  },
  rotaryHandle: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.88, 0, 0.47)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.88, 0, 0.47)),
  },
  benchDipPalm: {
    L: HumanBodyRig.makeHandAnchorQuat('L', new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)),
    R: HumanBodyRig.makeHandAnchorQuat('R', new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)),
  },
};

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
  const barDir = new THREE.Vector3(0, 0.96, -0.28).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  const palmDir = new THREE.Vector3(-sgn, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  return HumanBodyRig.makeHandAnchorQuat(side, barDir, palmDir);
}

// Natural athletic arms crossed tightly over upper chest (left hand slightly higher near right collarbone,
// right hand ~6 cm lower on left pec so hands NEVER self-clip; elbowBend <= 108°, upperarmTwist <= 48°).
const CHEST_CROSS_ARM_L = {
  flexion: 36,
  abduction: 14,
  internalRot: -42,
  elbowFlex: 94,
  pronation: 95,
  wristFlex: -6,
  clavicleElevate: -1,
  clavicleProtract: 12,
  grip: 0.35,
};
const CHEST_CROSS_ARM_R = {
  flexion: 14,
  abduction: 14,
  internalRot: -42,
  elbowFlex: 90,
  pronation: 95,
  wristFlex: -6,
  clavicleElevate: -5,
  clavicleProtract: 12,
  grip: 0.35,
};

function syncSeatedDumbbells(rig, equip, rotEuler = new THREE.Euler(0, Math.PI / 2, 0)) {
  if (!equip?.dumbbells) return;
  syncDumbbellToHand(rig, 'L', equip.dumbbells.left, rotEuler);
  syncDumbbellToHand(rig, 'R', equip.dumbbells.right, rotEuler);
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
    defaultCamera: { pos: [2.35, 1.52, -0.22], target: [0.0, 0.84, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const { t, concentric } = repWave(cycle01);
      const sp = CORE_STATION_SPECS.preacherBench;
      const kind = params.equipmentKind || 'preacherBenchBarbell';
      const isDB = kind === 'preacherBenchDumbbells';
      const isBar = kind === 'preacherBenchBarbell';
      const isAlt = Boolean(params.alternating) && isDB;

      const pronDeg =
        params.pronation === 'pronated' ? 152 : params.pronation === 'neutral' ? 88 : 16;
      const isClose = (params.gripWidth || 1.0) < 0.85;
      const abdDeg = isClose ? 4 : isBar ? 10 : 7;

      const pose = {
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.124 - rig.metrics.pelvisHeight,
          z: -0.195,
          pitch: 10,
        },
        spine: { flexion: 3, lateral: 0, twist: 0 },
        neck: { nod: 5, turn: 0, tilt: 0 },
        head: { nod: 3, turn: 0, tilt: 0 },
      };

      for (const [side, key] of [
        ['L', 'armL'],
        ['R', 'armR'],
      ]) {
        const w = phaseForSide(cycle01, side, isAlt);
        pose[key] = {
          flexion: 56,
          abduction: abdDeg,
          internalRot: 0,
          elbowFlex: lerp(22, 98, w.t),
          pronation: pronDeg,
          wristFlex: params.pronation === 'neutral' ? -4 : lerp(-4, 6, w.t),
          clavicleElevate: 4,
          clavicleProtract: 10,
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
      } else if (kind === 'preacherBenchEzBar' && equip?.csEzBar) {
        rig.root.updateMatrixWorld(true);
        const gL = rig.getGripWorldPosition('L', new THREE.Vector3());
        const gR = rig.getGripWorldPosition('R', new THREE.Vector3());
        equip.csEzBar.position.addVectors(gL, gR).multiplyScalar(0.5);
        equip.csEzBar.position.y -= 0.014;
        equip.csEzBar.rotation.set(0, 0, 0);
      } else if (isDB) {
        syncSeatedDumbbells(rig, equip);
      }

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
        const hipFlex = lerp(32, 18, t);
        rig.applyPose({
          pelvis: {
            x: 0,
            y: sp.bolsterTopY + 0.116 - rig.metrics.pelvisHeight,
            z: sp.bolsterCenter[2] - 0.015,
            pitch: 84,
            yaw: 180,
          },
          spine: { flexion: lerp(4, -4, t), lateral: 0, twist: 0 },
          neck: { nod: -16, turn: 0, tilt: 0 },
          head: { nod: -8, turn: 0, tilt: 0 },
          legL: { flexion: hipFlex, abduction: 6, externalRot: 4, kneeFlex: lerp(14, 8, t), ankleDorsi: -8 },
          legR: { flexion: hipFlex, abduction: 6, externalRot: 4, kneeFlex: lerp(14, 8, t), ankleDorsi: -8 },
          armL: {
            flexion: 18,
            abduction: 48,
            internalRot: 8,
            elbowFlex: 86,
            pronation: 95,
            wristFlex: 0,
            clavicleElevate: 6,
            clavicleProtract: 4,
            grip: 0.85,
          },
          armR: {
            flexion: 18,
            abduction: 48,
            internalRot: 8,
            elbowFlex: 86,
            pronation: 95,
            wristFlex: 0,
            clavicleElevate: 6,
            clavicleProtract: 4,
            grip: 0.85,
          },
        });
        return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
      }

      const kneePivotY = 1.112;
      const kneePivotZ = -0.025;
      const thighR = 0.382;
      const arcDeg = lerp(34, 16, t);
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

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.150, 1.110, -0.425),
          new THREE.Vector3(sgn * 0.160, 1.114, -0.02),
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
      const isChestPad = variant === 'chest_pad';

      const crunchDeg = lerp(-3, isChestPad ? 24 : 23, t);
      const crunchRad = crunchDeg * DEG;
      equip?.abCrunch?.setArmAngle?.(crunchRad);

      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.112 - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ + 0.000,
          pitch: lerp(-2, isChestPad ? 13 : 12, t),
        },
        spine: { flexion: lerp(4, isChestPad ? 22 : 20, t), lateral: 0, twist: 0 },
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
          maxBendDeg: 112,
          maxTwistDeg: 46,
          fixedInWorld: false,
        });
      }

      return { pulse: concentric, contraction: t * 0.65 + concentric * 0.35 };
    },
  },

  // ===========================================================================
  // 5. SEATED ROTARY TORSO MACHINE (Selection 900, strict 1:1 `scale = 1.0`, rotating upper carriage!)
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

      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.112 - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ - 0.045,
          pitch: -4,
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
        const elbowWorld = rotY(sgn * 0.29, h[1] - 0.21, h[2] - 0.04);
        solveMachineHandleIK(
          rig,
          side,
          handleWorld,
          makeRotaryHandQuat(side, yawRad),
          elbowWorld,
          {
            clavicleElevate: 4,
            clavicleProtract: 6,
            maxBendDeg: 108,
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

      rig.applyPose({
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.112 - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ + 0.015,
          pitch: lerp(24, -12, t),
        },
        spine: { flexion: lerp(14, -6, t), lateral: 0, twist: 0 },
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
      const isAlt = Boolean(params.alternating) && isDB;

      const isForwardLean =
        variant === 'wrist_curl' || variant === 'kickback' || (variant === 'concentration_curl' && isDB);
      const isBehindHeadWork =
        variant === 'overhead_triceps' || (variant === 'shoulder_press' && Boolean(params.behindNeck));

      // Single unified pose object — NEVER call `rig.applyPose()` twice (second call resets legs to standing!)
      const basePose = {
        pelvis: {
          x: 0,
          y: sp.seatTopY + 0.114 - rig.metrics.pelvisHeight,
          z: sp.seatCenterZ + (isForwardLean || isBehindHeadWork ? 0.045 : 0.015),
          pitch:
            variant === 'kickback'
              ? 32
              : variant === 'wrist_curl'
                ? 16
                : variant === 'concentration_curl' && isDB
                  ? 20
                  : isBehindHeadWork
                    ? 2
                    : -8,
        },
        spine: {
          flexion:
            variant === 'kickback'
              ? 8
              : variant === 'wrist_curl'
                ? 6
                : variant === 'concentration_curl' && isDB
                  ? 8
                  : isBehindHeadWork
                    ? 4
                    : -1,
          lateral: 0,
          twist: 0,
        },
        neck: { nod: isForwardLean ? -10 : isBehindHeadWork ? 8 : 2, turn: 0, tilt: 0 },
        head: { nod: isForwardLean ? -5 : isBehindHeadWork ? 6 : 1, turn: 0, tilt: 0 },
      };

      const footOpts = {
        stanceX: variant === 'concentration_curl' || variant === 'wrist_curl' ? 0.23 : 0.20,
        footY: 0.066,
        footZ: 0.45,
        kneeY: 0.56,
        kneeZ: 0.45,
        toeOut: 9,
      };

      if (variant === 'shoulder_press') {
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);

        const isBehind = Boolean(params.behindNeck);
        const isParallel = params.pronation === 'neutral';
        const baseGripX = isBar ? (isBehind ? 0.36 : 0.34) : isEz ? 0.25 : 0.29;
        const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.20, 0.42);
        const qMap = isDB ? (isParallel ? HAND_Q.rotaryHandle : ARCH_HAND_Q.overheadDB) : ARCH_HAND_Q.overhead;

        let avgY = 0;
        let avgZ = 0;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, isAlt);
          const curX = isDB ? lerp(gripX + 0.02, gripX - 0.04, w.t) : gripX;
          const curY = lerp(isBehind ? 1.24 : 1.20, 1.54, w.t);
          const curZ = isBehind ? lerp(-0.14, -0.10, w.t) : lerp(0.14, 0.08, w.t);
          avgY += curY * 0.5;
          avgZ += curZ * 0.5;

          const elbowPole = new THREE.Vector3(
            sgn * (curX + 0.20),
            lerp(0.98, 1.26, w.t),
            isBehind ? -0.18 : lerp(0.10, 0.02, w.t)
          );
          solveMachineHandleIK(rig, side, new THREE.Vector3(sgn * curX, curY, curZ), qMap[side], elbowPole, {
            clavicleElevate: lerp(2, 14, w.t),
            clavicleProtract: lerp(-4, 0, w.t),
            maxBendDeg: 106,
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
          const curX = lerp(0.20, 0.27, Math.sin(s * Math.PI * 0.5));
          const curY = lerp(1.16, 1.54, s);
          const curZ = lerp(0.26, 0.08, s);
          const handQ = HAND_Q.rotaryHandle[side].clone().slerp(ARCH_HAND_Q.overheadDB[side], s);
          const elbowPole = new THREE.Vector3(
            sgn * lerp(0.28, 0.44, s),
            lerp(0.94, 1.28, s),
            lerp(0.22, 0.02, s)
          );
          solveMachineHandleIK(rig, side, new THREE.Vector3(sgn * curX, curY, curZ), handQ, elbowPole, {
            clavicleElevate: lerp(0, 14, s),
            clavicleProtract: lerp(6, -2, s),
            maxBendDeg: 104,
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

          const gripX = THREE.MathUtils.clamp((isBar ? 0.24 : 0.19) * (params.gripWidth || 1.0), 0.16, 0.30);
          const qSet =
            params.pronation === 'pronated'
              ? HAND_Q.curlRev
              : params.pronation === 'neutral'
                ? HAND_Q.curlNeut
                : HAND_Q.curlSup;
          const handY = lerp(0.76, 1.06, t);
          const handZ = lerp(0.38, 0.34, t);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * gripX, handY, handZ),
              qSet[side],
              new THREE.Vector3(sgn * (gripX + 0.08), 0.80, 0.10),
              { clavicleElevate: -2, clavicleProtract: 4, maxBendDeg: 104, maxTwistDeg: 44 }
            );
          }
          if (isBar) {
            syncSeatedBarbell(rig, equip);
          }
        } else if (isToPress) {
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);

          const s = smoothCycle(cycle01);
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            const handX = lerp(0.28, 0.26, s);
            const handY = lerp(0.78, 1.52, s);
            const handZ = lerp(0.28, 0.10, s) + 0.10 * Math.sin(s * Math.PI);
            const handQ = HAND_Q.rotaryHandle[side].clone().slerp(ARCH_HAND_Q.overheadDB[side], s);
            const elbowPole = new THREE.Vector3(
              sgn * lerp(0.32, 0.44, s),
              lerp(0.84, 1.24, s),
              lerp(0.06, 0.04, s)
            );
            solveMachineHandleIK(rig, side, new THREE.Vector3(sgn * handX, handY, handZ), handQ, elbowPole, {
              clavicleElevate: lerp(-2, 14, s),
              clavicleProtract: lerp(2, 0, s),
              maxBendDeg: 104,
              maxTwistDeg: 46,
            });
          }
          syncSeatedDumbbells(rig, equip);
        } else {
          for (const [side, key] of [
            ['L', 'armL'],
            ['R', 'armR'],
          ]) {
            const w = phaseForSide(cycle01, side, isAlt);
            basePose[key] = {
              flexion: isConc ? lerp(28, 36, w.t) : lerp(10, 24, w.t),
              abduction: isConc ? 32 : 26,
              internalRot: isConc ? 6 : 0,
              elbowFlex: isConc ? lerp(32, 98, w.t) : lerp(16, 98, w.t),
              pronation: pron,
              wristFlex: lerp(-2, 6, w.t),
              clavicleElevate: -2,
              clavicleProtract: isConc ? 6 : 0,
              grip: 1.0,
            };
          }
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);
          syncSeatedDumbbells(rig, equip);
        }
      } else if (variant === 'lateral_raise') {
        const isBent = Boolean(params.bentArm);
        for (const [side, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          const w = phaseForSide(cycle01, side, isAlt);
          basePose[key] = {
            flexion: lerp(10, 14, w.t),
            abduction: lerp(24, 86, w.t),
            internalRot: lerp(0, 8, w.t),
            elbowFlex: isBent ? 74 : lerp(18, 24, w.t),
            pronation: 120,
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
            flexion: lerp(14, 92, w.t),
            abduction: 24,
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
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);

        const baseGripX = isBar ? 0.22 : isEz ? 0.19 : 0.23;
        const gripX = THREE.MathUtils.clamp(baseGripX * (params.gripWidth || 1.0), 0.17, 0.28);
        const pivotY = 1.40;
        const pivotZ = 0.28;
        const r = 0.285;
        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const w = phaseForSide(cycle01, side, isAlt);
          const ang = lerp(1.38, 0.24, w.t);
          const handY = pivotY + Math.cos(ang) * r;
          const handZ = pivotZ - Math.sin(ang) * r;
          const palmDir = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang)).normalize();
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          solveMachineHandleIK(
            rig,
            side,
            new THREE.Vector3(sgn * gripX, handY, handZ),
            handQ,
            new THREE.Vector3(sgn * (gripX + 0.02), 1.30, 0.72),
            { clavicleElevate: 16, clavicleProtract: 6, maxBendDeg: 106, maxTwistDeg: 46 }
          );
        }
        if (isBar) {
          syncSeatedBarbell(rig, equip);
        } else if (isDB) {
          syncSeatedDumbbells(rig, equip);
        }
      } else if (variant === 'wrist_curl') {
        const isRev = params.pronation === 'pronated';
        const isNeut = params.pronation === 'neutral';
        const pron = isRev ? 148 : isNeut ? 88 : 16;
        if (isBar || isEz) {
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);

          const gripX = isBar ? 0.22 : 0.17;
          const handY = lerp(0.68, 0.74, t);
          const handZ = lerp(0.47, 0.45, t);
          const qSet = isRev ? HAND_Q.curlRev : isNeut ? HAND_Q.curlNeut : HAND_Q.curlSup;
          for (const side of ['L', 'R']) {
            const sgn = side === 'L' ? 1 : -1;
            solveMachineHandleIK(
              rig,
              side,
              new THREE.Vector3(sgn * gripX, handY, handZ),
              qSet[side],
              new THREE.Vector3(sgn * (gripX + 0.06), 0.72, 0.22),
              { clavicleElevate: -4, clavicleProtract: 6, maxBendDeg: 100, maxTwistDeg: 44 }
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
            const w = phaseForSide(cycle01, side, isAlt);
            basePose[key] = {
              flexion: lerp(34, 38, w.t),
              abduction: 24,
              internalRot: 0,
              elbowFlex: lerp(78, 82, w.t),
              pronation: params.rotate ? lerp(28, 138, w.t) : pron,
              wristFlex: isRev ? lerp(24, -36, w.t) : lerp(-30, 40, w.t),
              clavicleElevate: -2,
              clavicleProtract: 6,
              grip: 1.0,
            };
          }
          rig.applyPose(basePose);
          groundSeatedFeet(rig, footOpts);
          syncSeatedDumbbells(rig, equip);
        }
      } else if (variant === 'kickback') {
        for (const [side, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          const w = phaseForSide(cycle01, side, isAlt);
          basePose[key] = {
            flexion: -18,
            abduction: 26,
            internalRot: 0,
            elbowFlex: lerp(90, 10, w.t),
            pronation: 88,
            wristFlex: 0,
            clavicleElevate: -2,
            clavicleProtract: -4,
            grip: 1.0,
          };
        }
        rig.applyPose(basePose);
        groundSeatedFeet(rig, footOpts);
        if (isDB) syncSeatedDumbbells(rig, equip);
      } else {
        // Seated shrug
        for (const [, key] of [
          ['L', 'armL'],
          ['R', 'armR'],
        ]) {
          basePose[key] = {
            flexion: 8,
            abduction: 26,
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
  // 8. TRANSVERSE BENCH DIP STATION (`benchDip`, 0.00 mm Fixed Flat-Palm Anchors!)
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

      const pelvisY = lerp(0.45, 0.25, t);
      rig.applyPose({
        pelvis: {
          x: 0,
          y: pelvisY - rig.metrics.pelvisHeight,
          z: lerp(0.06, 0.09, t),
          pitch: lerp(-8, -2, t),
        },
        spine: { flexion: lerp(6, 10, t), lateral: 0, twist: 0 },
        neck: { nod: 4, turn: 0, tilt: 0 },
        head: { nod: 2, turn: 0, tilt: 0 },
      });

      const footZ = isBentKnees ? 0.56 : 0.78;
      const kneeY = isBentKnees ? lerp(0.48, 0.44, t) : lerp(0.32, 0.24, t);
      const kneeZ = isBentKnees ? 0.42 : 0.45;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * 0.15, 0.066, footZ),
          new THREE.Vector3(sgn * 0.16, kneeY, kneeZ),
          { footFlat: isBentKnees, footPitch: isBentKnees ? 0 : -24, footYaw: sgn * 6, maxTwistDeg: 44 }
        );
      }

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handX, sp.padTopY + 0.032, sp.frontEdgeZ - 0.035),
          HAND_Q.benchDipPalm[side],
          new THREE.Vector3(sgn * (handX + 0.04), lerp(0.74, 0.62, t), -0.44),
          {
            clavicleElevate: lerp(-4, 14, t),
            clavicleProtract: lerp(-6, -12, t),
            grip: 0.15,
            localAnchorOffset: FLAT_PALM_LOCAL,
            maxBendDeg: 102,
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
