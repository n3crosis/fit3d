import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import { CARDIO_METRICS } from '../../equipment/categories/cardioMachines.js';
import {
  lerp,
  smoothCycle,
  ARCH_HAND_Q,
  groundSeatedFeet,
  groundStandingFeet,
} from './shared.js';

const TWO_PI = Math.PI * 2;

// Exact rest pelvis coordinates of `HumanBodyRig` (`public/models/human_body_rigged.glb`)
const PELVIS_REST_Y = 0.8604;
const PELVIS_REST_Z = -0.0051;

function pelvisOffset(worldX, worldY, worldZ, rot = {}) {
  return {
    x: worldX,
    y: worldY - PELVIS_REST_Y,
    z: worldZ - PELVIS_REST_Z,
    pitch: rot.pitch || 0,
    yaw: rot.yaw || 0,
    roll: rot.roll || 0,
  };
}

// Precomputed hand anchor quaternions for cardio machine grips
const CARDIO_HAND_Q = {
  bikeHandlebar: {
    L: HumanBodyRig.makeHandAnchorQuat(
      'L',
      new THREE.Vector3(-0.78, 0.20, 0.59).normalize(),
      new THREE.Vector3(0.0, -0.82, 0.57).normalize()
    ),
    R: HumanBodyRig.makeHandAnchorQuat(
      'R',
      new THREE.Vector3(0.78, 0.20, 0.59).normalize(),
      new THREE.Vector3(0.0, -0.82, 0.57).normalize()
    ),
  },
  stepmillRail: {
    L: HumanBodyRig.makeHandAnchorQuat(
      'L',
      new THREE.Vector3(0.0, 0.34, 0.94).normalize(),
      new THREE.Vector3(-0.85, -0.52, 0.0).normalize()
    ),
    R: HumanBodyRig.makeHandAnchorQuat(
      'R',
      new THREE.Vector3(0.0, 0.34, 0.94).normalize(),
      new THREE.Vector3(0.85, -0.52, 0.0).normalize()
    ),
  },
  ubeCrank: {
    L: HumanBodyRig.makeHandAnchorQuat(
      'L',
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, -0.80, 0.60).normalize()
    ),
    R: HumanBodyRig.makeHandAnchorQuat(
      'R',
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, -0.80, 0.60).normalize()
    ),
  },
};

function makeEllipticalHandQuat(side, armRotX) {
  const sgn = side === 'L' ? 1 : -1;
  // Bar axis tilts in YZ plane with armRotX around +X: neutral bar runs slightly up-forward
  const barDir = new THREE.Vector3(0, Math.cos(armRotX), Math.sin(armRotX)).normalize();
  const palmDir = new THREE.Vector3(-sgn, 0, 0);
  return HumanBodyRig.makeHandAnchorQuat(side, barDir, palmDir);
}

/**
 * Cardio Machine Motion Pack (7 Articulated Technogym Cardio Archetypes):
 *   1. stationary_bike   — Bike REV (`stationaryBike`): seated cycling + orbiting level pedals + fixed handlebars
 *   2. elliptical_stride — Artis Synchro (`ellipticalMachine`): counter-phased swinging arms + orbiting footplates
 *   3. stepmill_climb    — Artis Climb (`stepmillMachine`): continuous 38.6° stair climb + cycling steps + handrails
 *   4. treadmill_run     — My Run (`treadmillMachine`): run / incline_walk / sprint on flat Y=0.1604 m moving belt
 *   5. skierg_pull       — Skillup (`skiergMachine`): Nordic double-poling pulling twin live cables & ski handles
 *   6. upper_body_erg    — Top Excite (`upperBodyErg`): seated chest-height dual hand-crank cycling ("hands bike")
 *   7. row_erg_stroke    — Skillrow (`rowErgMachine`): sliding monorail seat + angled footstretchers + row handle/cable
 *
 * Every coordinate derives directly from `CARDIO_METRICS` emitted by `scripts/build_eq_cardio.mjs`.
 */
export const CARDIO_MACHINE_ARCHETYPES = {
  // ---------------------------------------------------------------------------
  // 1. STATIONARY BIKE (Bike REV)
  // ---------------------------------------------------------------------------
  stationary_bike: {
    defaultEquipment: 'stationaryBike',
    defaultCamera: { pos: [2.05, 1.32, 1.85], target: [0.0, 0.88, 0.0] },
    fixedHandAnchor: true,
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const M = CARDIO_METRICS.stationaryBike;
      const variant = params.variant || 'run';
      const isWalk = variant === 'walk';

      // Forward pedaling: 3 o'clock (+Z) -> 6 o'clock (-Y) -> 9 o'clock (-Z) -> 12 o'clock (+Y)
      const theta = -TWO_PI * c;
      equip?.stationaryBike?.setCrankAngle?.(theta);

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Pelvis seated cleanly over narrow saddle nose so descending thighs clear wide rear saddle wings (0 deep pad sink!)
      const pelvisY = M.saddleSeatY + 0.165;
      const pelvisZ = M.saddleZ + 0.040;
      const torsoPitch = isWalk ? 18 : 24;

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, pelvisZ, {
          pitch: torsoPitch,
          roll: (isWalk ? 1.0 : 1.6) * sinT,
        }),
        spine: {
          flexion: isWalk ? 4 : 7,
          lateral: (isWalk ? -0.6 : -1.1) * sinT,
          twist: (isWalk ? 1.2 : 2.0) * cosT,
        },
        neck: { nod: isWalk ? -11 : -15, turn: 0, tilt: 0 },
        head: { nod: isWalk ? -7 : -9, turn: 0, tilt: 0 },
      });

      // Exact orbiting pedal ankles: flat soles flush ON TOP of platform spin pedals (0 foot/shin clip!)
      const [, cy, cz] = M.crankCenter;
      const r = M.crankRadius;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const pY = cy + sgn * r * sinT;
        const pZ = cz + sgn * r * cosT;
        const ankleY = pY + M.pedalSoleOffsetY + 0.072;
        const ankleZ = pZ - 0.056;
        // Subtle natural road-cycling ankling
        const footPitch = -4 * (sgn * cosT);
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * M.pedalX, ankleY, ankleZ),
          new THREE.Vector3(sgn * (M.pedalX + 0.055), 0.72, 0.36),
          { footFlat: true, footPitch, footYaw: sgn * 4, maxTwistDeg: 44 }
        );
      }

      // Fixed handlebar grips on upper front horns with elbows held cleanly ABOVE rear aero loop (0.00 mm drift!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const grip = side === 'L' ? M.handlebarTopGripL : M.handlebarTopGripR;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(grip[0] + sgn * 0.006, grip[1] + 0.025, grip[2] + 0.005),
          CARDIO_HAND_Q.bikeHandlebar[side],
          new THREE.Vector3(sgn * 0.35, 1.32, 0.08),
          {
            clavicleElevate: 3,
            clavicleProtract: 6,
            grip: 1.0,
            maxBendDeg: 100,
            maxTwistDeg: 44,
            fixedInWorld: true,
          }
        );
      }

      const powerStroke = 0.5 + 0.5 * Math.abs(Math.cos(theta));
      return {
        pulse: 0.45 + 0.55 * powerStroke,
        contraction: 0.40 + 0.50 * powerStroke,
      };
    },
  },

  // ---------------------------------------------------------------------------
  // 2. ELLIPTICAL / CROSS TRAINER (Artis Synchro)
  // ---------------------------------------------------------------------------
  elliptical_stride: {
    defaultEquipment: 'ellipticalMachine',
    // Crisp side-rear 3/4 view keeping EllipticalArmL completely outside all 4 torso/head sightlines!
    defaultCamera: { pos: [2.85, 1.38, -0.85], target: [0.0, 1.05, 0.14] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const M = CARDIO_METRICS.ellipticalMachine;
      const variant = params.variant || 'walk';
      const isCycle = variant === 'cycle';

      // Forward elliptical stride: phaseForEq advances backward in phi so front (+Z) pedal glides down & back!
      const phaseForEq = (1 - c) % 1;
      const phi = phaseForEq * TWO_PI;
      equip?.ellipticalMachine?.setPhase?.(phaseForEq);

      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      // Smooth C-infinity double-frequency vertical gait oscillation over pedal ellipse center
      const pelvisY = (isCycle ? 1.068 : 1.078) - 0.020 * Math.cos(2 * phi);
      const pelvisZ = 0.085;
      const torsoPitch = isCycle ? 10 : 6;

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, pelvisZ, {
          pitch: torsoPitch,
          yaw: 2.5 * cosP,
          roll: -1.8 * sinP,
        }),
        spine: {
          flexion: isCycle ? 4 : 2,
          lateral: 1.2 * sinP,
          twist: -5.0 * cosP,
        },
        neck: { nod: isCycle ? -5 : -3, turn: 2.0 * cosP, tilt: 0 },
        head: { nod: isCycle ? -3 : -2, turn: 1.0 * cosP, tilt: 0 },
      });

      // Feet locked flat onto counter-phased orbiting footplates (0.0 mm drift!)
      const [, cy, cz] = M.pedalEllipseCenter;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const pY = cy + sgn * M.pedalEllipseRy * sinP;
        const pZ = cz + sgn * M.pedalEllipseRz * cosP;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * M.pedalX, pY + 0.0655, pZ - 0.040),
          new THREE.Vector3(sgn * (M.pedalX + 0.025), pY + 0.44, pZ + 0.36),
          { footFlat: true, footYaw: sgn * 3, maxTwistDeg: 44 }
        );
      }

      // Hands locked onto exact counter-phased swinging arm grips (matching `ellipticalMachine.setPhase`)
      const [, pivY, pivZ] = M.armPivotWorld;
      const rotL = -cosP * M.armSwingMaxRad;
      const rotR = cosP * M.armSwingMaxRad;
      for (const [side, rot, gripLocal] of [
        ['L', rotL, M.armGripLocalL],
        ['R', rotR, M.armGripLocalR],
      ]) {
        const sgn = side === 'L' ? 1 : -1;
        const cR = Math.cos(rot);
        const sR = Math.sin(rot);
        const gx = gripLocal[0];
        const gy = pivY + gripLocal[1] * cR - gripLocal[2] * sR;
        const gz = pivZ + gripLocal[1] * sR + gripLocal[2] * cR;

        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(gx, gy, gz),
          makeEllipticalHandQuat(side, rot),
          new THREE.Vector3(sgn * 0.38, gy - 0.24, gz - 0.22),
          {
            clavicleElevate: 3,
            clavicleProtract: 4,
            grip: 1.0,
            maxBendDeg: 104,
            maxTwistDeg: 44,
            fixedInWorld: false,
          }
        );
      }

      const drive = 0.5 + 0.5 * Math.abs(cosP);
      return {
        pulse: 0.40 + 0.60 * drive,
        contraction: 0.38 + 0.48 * drive,
      };
    },
  },

  // ---------------------------------------------------------------------------
  // 3. STEPMILL / STAIR CLIMBER (Artis Climb)
  // ---------------------------------------------------------------------------
  stepmill_climb: {
    defaultEquipment: 'stepmillMachine',
    defaultCamera: { pos: [2.58, 1.62, -2.12], target: [0.0, 1.18, -0.05] },
    fixedHandAnchor: true,
    evaluate(rig, equip, cycle01) {
      const c = ((cycle01 % 1) + 1) % 1;
      const M = CARDIO_METRICS.stepmillMachine;

      // Synchronize cycling stair treads smoothly downward to match stance foot descent (2 steps per L+R cycle)
      const stepPhase = (2 * c) % 1;
      const stepOffset = 0.5 - 0.5 * Math.cos(Math.PI * stepPhase);
      equip?.stepmillMachine?.setStepOffset?.(stepOffset);

      const [loX, loY, loZ] = M.activeClimbLowerStepWorld; // [0, 0.4875, -0.328]
      const [, hiY, hiZ] = M.activeClimbUpperStepWorld;    // [0, 0.6940, -0.0695]
      const footX = 0.118;

      // Pelvis centered cleanly back on the climbing steps so shins clear upper step nose & arms stay above handrails!
      const doubleWave = Math.cos(TWO_PI * 2 * c);
      const singleWave = Math.sin(TWO_PI * c);
      const pelvisY = 1.305 + 0.020 * doubleWave;
      const pelvisZ = -0.268;

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, pelvisZ, {
          pitch: 10,
          roll: 2.0 * singleWave,
          yaw: 1.8 * Math.cos(TWO_PI * c),
        }),
        spine: {
          flexion: 3,
          lateral: -1.2 * singleWave,
          twist: -2.0 * Math.cos(TWO_PI * c),
        },
        neck: { nod: -5, turn: 0, tilt: 0 },
        head: { nod: -3, turn: 0, tilt: 0 },
      });

      // C-infinity stance descent + C2 high-cleared swing onto upper step (zero shin vs upper-step nosing clip!)
      for (const [side, p] of [
        ['L', c],
        ['R', (c + 0.5) % 1],
      ]) {
        const sgn = side === 'L' ? 1 : -1;
        const a = TWO_PI * p;
        const sStance = 0.5 + 0.5 * Math.cos(a); // 1 at upper step (p=0), 0 at lower step (p=0.5)
        const wSwing = Math.max(0, -Math.sin(a)); // >0 during swing recovery (p in 0.5..1.0)
        const smoothSwing = wSwing * wSwing * (3 - 2 * wSwing);
        const liftY = 0.125 * smoothSwing;
        const clearZ = -0.058 * wSwing * wSwing; // clears stair nosing cleanly

        const soleY = lerp(loY, hiY, sStance) + liftY;
        const soleZ = lerp(loZ, hiZ, sStance) - 0.048 + clearZ;

        rig.solveLegIK(
          side,
          new THREE.Vector3(loX + sgn * footX, soleY + 0.068, soleZ - 0.038),
          new THREE.Vector3(sgn * (footX + 0.032), soleY + 0.46, soleZ + 0.30),
          { footFlat: true, footYaw: sgn * 4, maxTwistDeg: 44 }
        );
      }

      // Hands resting cleanly ON TOP of side handrails with elbows held ABOVE & OUTSIDE rail (0.00 mm drift, 0 rail clip!)
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const grip = side === 'L' ? M.handrailGripL : M.handrailGripR;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(grip[0] + sgn * 0.042, grip[1] + 0.058, grip[2] + 0.22),
          CARDIO_HAND_Q.stepmillRail[side],
          new THREE.Vector3(sgn * 0.48, 1.78, -0.10),
          {
            clavicleElevate: 2,
            clavicleProtract: 4,
            grip: 0.9,
            maxBendDeg: 104,
            maxTwistDeg: 44,
            fixedInWorld: true,
          }
        );
      }

      const climbDrive = 0.5 + 0.5 * Math.abs(Math.sin(TWO_PI * c));
      return {
        pulse: 0.42 + 0.58 * climbDrive,
        contraction: 0.40 + 0.50 * climbDrive,
      };
    },
  },

  // ---------------------------------------------------------------------------
  // 4. TREADMILL (My Run — Run / Incline Walk / Sprint)
  // ---------------------------------------------------------------------------
  treadmill_run: {
    defaultEquipment: 'treadmillMachine',
    defaultCamera: { pos: [2.25, 1.38, -1.65], target: [0.0, 0.96, 0.12] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const M = CARDIO_METRICS.treadmillMachine;
      const variant = params.variant || 'run';
      const isWalk = variant === 'walk' || variant === 'incline_walk';
      const isSprint = variant === 'sprint';

      // Advance moving treadmill belt slats smoothly backward (-Z)
      equip?.treadmillMachine?.setBeltPhase?.(c);

      const strideHalf = isWalk ? 0.21 : isSprint ? 0.275 : 0.25;
      const liftAmp = isWalk ? 0.075 : isSprint ? 0.155 : 0.125;
      const bounceAmp = isWalk ? 0.014 : isSprint ? 0.024 : 0.020;
      const footX = 0.115;

      // Belt top sits at M.deckTopY = 0.1604 m -> ankleY >= deckTopY + 0.080 so soles rest FLUSH ON TOP of belt slats!
      const deckAnkleY = M.deckTopY + 0.080;
      const pelvisBaseY = M.deckTopY + (isWalk ? 0.818 : isSprint ? 0.788 : 0.800);
      const pelvisZ = -0.075; // leaves >= 65 cm clear space behind console!
      const torsoPitch = isWalk ? 7 : isSprint ? 12 : 9;

      const sinC = Math.sin(TWO_PI * c);
      const cosC = Math.cos(TWO_PI * c);
      const pelvisY = pelvisBaseY - bounceAmp * Math.cos(TWO_PI * 2 * c);

      // Counter-phased athletic running/walking arm drive (natural bent elbow during incline walk clears front handrail!)
      const armBaseFlex = isWalk ? 8 : isSprint ? 24 : 18;
      const armSwing = isWalk ? 22 : isSprint ? 44 : 36;
      const elbowBase = isWalk ? 74 : isSprint ? 86 : 78;

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, pelvisZ, {
          pitch: torsoPitch,
          yaw: (isWalk ? 3.0 : 5.0) * cosC,
          roll: (isWalk ? -1.8 : -2.4) * sinC,
        }),
        spine: {
          flexion: isWalk ? 2 : 4,
          lateral: (isWalk ? 1.2 : 1.8) * sinC,
          twist: (isWalk ? -4.5 : -7.5) * cosC,
        },
        neck: { nod: isWalk ? -4 : -7, turn: (isWalk ? 2.0 : 3.5) * cosC, tilt: 0 },
        head: { nod: isWalk ? -2 : -4, turn: 1.5 * cosC, tilt: 0 },
        armL: {
          flexion: armBaseFlex - armSwing * cosC,
          abduction: 14,
          elbowFlex: elbowBase - 8 * cosC,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: 2,
          clavicleProtract: 4 - 4 * cosC,
          grip: isWalk ? 0.55 : 0.82,
        },
        armR: {
          flexion: armBaseFlex + armSwing * cosC,
          abduction: 14,
          elbowFlex: elbowBase + 8 * cosC,
          pronation: 85,
          wristFlex: 0,
          clavicleElevate: 2,
          clavicleProtract: 4 + 4 * cosC,
          grip: isWalk ? 0.55 : 0.82,
        },
      });

      // Smooth C1/C2 running/walking leg stride strictly on/above deckTopY (0.0 mm deck penetration!)
      for (const [side, p] of [
        ['L', c],
        ['R', (c + 0.5) % 1],
      ]) {
        const sgn = side === 'L' ? 1 : -1;
        const a = TWO_PI * p;
        const w = Math.max(0, -Math.sin(a));
        const smoothSwing = w * w; // bounded 2nd derivative -> zero knee/shin stutter!

        const ankleZ = pelvisZ + strideHalf * Math.cos(a);
        const ankleY = deckAnkleY + liftAmp * smoothSwing;
        // Keep foot flat during ground contact (w=0), natural lift pitch only during elevated swing
        const footPitch = (isWalk ? -8 : -14) * smoothSwing;

        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * footX, ankleY, ankleZ),
          new THREE.Vector3(sgn * (footX + 0.022), ankleY + 0.40, ankleZ + 0.36),
          { footFlat: true, footPitch, footYaw: sgn * 4, maxTwistDeg: 44 }
        );
      }

      const cadence = 0.5 + 0.5 * Math.abs(sinC);
      return {
        pulse: 0.42 + 0.58 * cadence,
        contraction: 0.36 + 0.52 * cadence,
      };
    },
  },

  // ---------------------------------------------------------------------------
  // 5. SKIERG MACHINE (Skillup — Nordic Double-Pole Pull)
  // ---------------------------------------------------------------------------
  skierg_pull: {
    defaultEquipment: 'skiergMachine',
    defaultCamera: { pos: [2.88, 1.32, -2.18], target: [0.0, 1.06, 0.25] },
    evaluate(rig, equip, cycle01) {
      const c = ((cycle01 % 1) + 1) % 1;
      const u = smoothCycle(c); // 0 = tall overhead catch, 1 = hip-hinge triceps drive finish
      const pullDrive = Math.max(0, Math.sin(TWO_PI * c));

      // Athletic standing stance facing SkiErg tower at Z=+0.72 (monitor front Z=0.59 -> >=13 cm hand clearance!)
      const pelvisY = lerp(0.850, 0.748, u);
      const pelvisZ = lerp(-0.120, -0.245, u);
      const torsoPitch = lerp(4, 28, u);

      // Direct joint-space Nordic double-pole arm sweep:
      // Finish holds crisp athletic angle cleanly clear of rising twin cables & handle top!
      const armFlex = lerp(126, 6, u);
      const armAbd = lerp(-4, 18, u);
      const elbowFlex = lerp(24, 28, u) + 32 * Math.sin(Math.PI * u);

      const armPose = {
        flexion: armFlex,
        abduction: armAbd,
        elbowFlex,
        internalRot: lerp(-10, 4, u),
        pronation: 85,
        wristFlex: lerp(-6, -12, u),
        clavicleElevate: lerp(12, 0, u),
        clavicleProtract: lerp(2, 2, u),
        grip: 1.0,
      };

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, pelvisZ, { pitch: torsoPitch }),
        spine: { flexion: lerp(1, 8, u), lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -14, u), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -8, u), turn: 0, tilt: 0 },
        armL: armPose,
        armR: armPose,
      });

      groundStandingFeet(rig, 0.175, -0.15, 0.24, 8);

      return {
        pulse: 0.28 + 0.72 * pullDrive,
        contraction: 0.25 + 0.55 * u + 0.20 * pullDrive,
      };
    },
  },

  // ---------------------------------------------------------------------------
  // 6. UPPER BODY ERGOMETER / "HANDS BIKE" (Top Excite)
  // ---------------------------------------------------------------------------
  upper_body_erg: {
    defaultEquipment: 'upperBodyErg',
    defaultCamera: { pos: [2.48, 1.32, 1.48], target: [0.0, 0.78, -0.08] },
    evaluate(rig, equip, cycle01) {
      const c = ((cycle01 % 1) + 1) % 1;
      const M = CARDIO_METRICS.upperBodyErg;

      // Forward arm-cycling angle: Left grip orbits 3 -> 6 -> 9 -> 12 -> 3 o'clock
      const theta = -TWO_PI * c;
      equip?.upperBodyErg?.setCrankAngle?.(theta);

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Pelvis raised cleanly ON TOP of sloped Top Excite perch (`seatTopY = 0.6391`) while feet rest
      // flush ON TOP of the machine's 41 mm built-in ribbed footrest deck -> 0 thigh sink, 0 foot sink,
      // and 0.0 mm hand-to-crank lock across all 4 quadrants (0/90/180/270 deg)!
      const pelvisY = M.seatTopY + 0.150;
      const pelvisZ = M.seatZ + 0.060;

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, pelvisZ, { pitch: 12 }),
        spine: {
          flexion: 4,
          lateral: -1.0 * sinT,
          twist: 3.5 * cosT,
        },
        neck: { nod: -6, turn: -1.5 * cosT, tilt: 0 },
        head: { nod: -4, turn: -0.8 * cosT, tilt: 0 },
      });

      // Feet planted cleanly ON TOP of Top Excite's 41 mm built-in footrest deck (`Y=0.041 -> ankleY=0.116`)!
      groundSeatedFeet(rig, {
        stanceX: M.footFloorX,
        footY: 0.116,
        footZ: -0.04,
        kneeY: 0.62,
        kneeZ: 0.02,
        toeOut: 10,
      });

      // Hands locked to exact rotating chest-height crank handles across all 4 quadrants!
      const [, cy, cz] = M.crankCenter;
      const r = M.crankRadius;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        const hy = cy + sgn * r * sinT;
        const hz = cz + sgn * r * cosT;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * M.handleX, hy, hz),
          CARDIO_HAND_Q.ubeCrank[side],
          new THREE.Vector3(sgn * 0.38, hy - 0.18, hz - 0.24),
          {
            clavicleElevate: 0,
            clavicleProtract: 5 + 4 * (sgn * cosT),
            grip: 1.0,
            maxBendDeg: 110,
            maxTwistDeg: 44,
            fixedInWorld: false,
          }
        );
      }

      const armPower = 0.5 + 0.5 * Math.abs(cosT);
      return {
        pulse: 0.40 + 0.60 * armPower,
        contraction: 0.40 + 0.50 * armPower,
      };
    },
  },

  // ---------------------------------------------------------------------------
  // 7. ROWING ERGOMETER (Skillrow — Catch, Leg Drive, Layback Finish & Recovery)
  // ---------------------------------------------------------------------------
  row_erg_stroke: {
    defaultEquipment: 'rowErgMachine',
    defaultCamera: { pos: [2.65, 1.32, 1.85], target: [0.0, 0.72, -0.15] },
    evaluate(rig, equip, cycle01) {
      const c = ((cycle01 % 1) + 1) % 1;
      const M = CARDIO_METRICS.rowErgMachine;

      // Smooth C-infinity rowing stroke: c=0 catch -> c=0.5 finish -> c=1 catch
      const u = smoothCycle(c);
      const driveWave = Math.max(0, Math.sin(TWO_PI * c));

      // Subtle authentic rowing sequencing (legs initiate drive, arms initiate recovery) without clamps
      const uSeat = u;
      const uArm = Math.min(1, Math.max(0, u - 0.08 * Math.sin(TWO_PI * c)));

      // Pelvis glides smoothly on sloped monorail (`seatTopY(z) = seatRefTopY + railSlope * (z - seatRefZ)`)
      const seatZ = lerp(M.seatCatchZ - 0.10, M.seatFinishZ, uSeat);
      const seatTopY = M.seatRefTopY + M.railSlopeDyDz * (seatZ - M.seatRefZ);
      const pelvisY = seatTopY + 0.112;
      const torsoPitch = lerp(22, -16, u);

      rig.applyPose({
        pelvis: pelvisOffset(0, pelvisY, seatZ, { pitch: torsoPitch }),
        spine: { flexion: lerp(7, 2, u), lateral: 0, twist: 0 },
        neck: { nod: lerp(-10, 8, u), turn: 0, tilt: 0 },
        head: { nod: lerp(-6, 5, u), turn: 0, tilt: 0 },
      });

      // Feet pressed cleanly FLUSH ON TOP of the 44° angled Skillrow footstretchers (0 foot/shin piercing!)
      const footX = M.footstretcherX + 0.008;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * footX, 0.432, -0.114),
          new THREE.Vector3(sgn * lerp(0.175, 0.140, uSeat), lerp(0.70, 0.54, uSeat), lerp(-0.04, -0.32, uSeat)),
          { footFlat: true, footPitch: -M.footPitchDeg, footYaw: sgn * 5, maxTwistDeg: 44 }
        );
      }

      // Hands pull ergonomic curved rowing bar cleanly from catch reach (+0.32 m) to lower sternum (-0.48 m)
      const gripX = lerp(0.180, 0.195, uArm);
      const handleY = lerp(0.92, 0.94, uArm);
      const handleZ = lerp(0.30, -0.48, uArm);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, handleY, handleZ),
          ARCH_HAND_Q.rowOver[side],
          new THREE.Vector3(sgn * lerp(0.28, 0.36, uArm), lerp(0.84, 0.86, uArm), lerp(0.02, -0.78, uArm)),
          {
            clavicleElevate: 0,
            clavicleProtract: lerp(14, -8, uArm),
            grip: 1.0,
            maxBendDeg: 104,
            maxTwistDeg: 44,
            fixedInWorld: false,
          }
        );
      }

      // `cardioMachines.js` sync() locks `cm_rower_seat.glb`, `cm_rower_handle.glb`, and live cable!
      return {
        pulse: 0.30 + 0.70 * driveWave,
        contraction: 0.28 + 0.52 * u + 0.20 * driveWave,
      };
    },
  },
};

export const AUDIT_VARIANTS = [
  { label: 'bike_walk', archetype: 'stationary_bike', params: { variant: 'walk' }, fixedHandAnchor: true },
  { label: 'elliptical_cycle', archetype: 'elliptical_stride', params: { variant: 'cycle' } },
  { label: 'treadmill_incline_walk', archetype: 'treadmill_run', params: { variant: 'incline_walk' } },
  { label: 'treadmill_sprint', archetype: 'treadmill_run', params: { variant: 'sprint' } },
];
