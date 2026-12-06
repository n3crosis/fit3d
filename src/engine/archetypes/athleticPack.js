import * as THREE from 'three';
import { HumanBodyRig } from '../../body/HumanBodyRig.js';
import {
  lerp,
  ARCH_HAND_Q,
  FLAT_PALM_LOCAL,
  syncDumbbellToHand,
} from './shared.js';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

/**
 * Smooth periodic clean-and-press hand anchor quaternion rotating continuously
 * around the bar axis (X) from overhand hang (theta=0, palm back) through high-pull
 * (theta=90, palm down) to front-rack/overhead (theta=180..215, palm forward/up).
 */
function makeBarTurnoverQuat(side, thetaDeg) {
  const rad = thetaDeg * DEG;
  const thumbDir = side === 'L' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(1, 0, 0);
  const palmDir = new THREE.Vector3(0, -Math.sin(rad), -Math.cos(rad));
  return HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
}

/**
 * Smooth scapular-plane dumbbell turnover quaternion for clean-and-press / snatch.
 */
function makeDBTurnoverQuat(side, thetaDeg) {
  const sgn = side === 'L' ? 1 : -1;
  const rad = thetaDeg * DEG;
  const thumbDir = new THREE.Vector3(-sgn * 0.94, 0, -0.34).normalize();
  const palmDir = new THREE.Vector3(-sgn * 0.18 * Math.max(0, -Math.cos(rad - Math.PI)), -Math.sin(rad), -Math.cos(rad));
  return HumanBodyRig.makeHandAnchorQuat(side, thumbDir, palmDir);
}

/**
 * Athletic, Kettlebell & Cardio/Plyometrics Motion Pack (6 Archetypes):
 *   1. kettlebell_swing  (dumbbells / bodyweight hip-hinge ballistic swing)
 *   2. clean_and_press   (barbell / dumbbells: clean_press, thruster, snatch)
 *   3. jumping_jack      (rhythmic double-hop cardio star jump)
 *   4. mountain_climber  (fixed flat-palm high-plank alternating sprint drive)
 *   5. burpee            (bodyweight / dumbbells squat-thrust & vertical reach)
 *   6. jump_squat        (jump_squat / high_knees / skater_hop, bodyweight / DB)
 */
export const ATHLETIC_ARCHETYPES = {
  // 1. Kettlebell / Dumbbell Hip-Hinge Swing (and Cable Pull-Through / Bodyweight)
  kettlebell_swing: {
    defaultEquipment: 'dumbbells',
    defaultCamera: { pos: [2.05, 1.32, 2.38], target: [0.0, 0.84, 0.06] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const eqKind = params.equipmentKind || 'dumbbells';
      const isKB = eqKind === 'kettlebellSingle';
      const isDB = eqKind === 'dumbbells';

      // Smooth C-infinity cyclic hip-hinge & ballistic upswing wave:
      // c = 0.0 -> full standing lockout (swing = 1, hinge = 0)
      // c = 0.5 -> deep athletic hip hinge (hinge = 1, swing = 0)
      const hinge = 0.5 - 0.5 * Math.cos(TWO_PI * c);
      const swing = 1 - hinge;
      const upswing = Math.max(0, -Math.sin(TWO_PI * c));

      const halfStance = 0.24;
      const hipDrop = lerp(-0.012, -0.175, hinge);
      const hipBack = lerp(0.015, -0.245, hinge);
      const torsoPitch = lerp(4, 52, hinge);

      // Arms stay long and athletic, sweeping cleanly in front of thighs/pelvis at bottom
      // up to chest/shoulder lockout height at full hip extension.
      const armFlex = lerp(52, 92, swing);
      const armAbd = isKB ? lerp(7, 5, swing) : isDB ? lerp(18, 15, swing) : lerp(12, 10, swing);
      const elbowFlex = lerp(12, 16, swing);

      const pose = {
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoPitch },
        spine: { flexion: lerp(1, 5, hinge), lateral: 0, twist: 0 },
        neck: { nod: lerp(-2, -26, hinge), turn: 0, tilt: 0 },
        head: { nod: lerp(-1, -14, hinge), turn: 0, tilt: 0 },
      };
      if (!isKB) {
        const swingPron = isDB ? 85 : 146;
        pose.armL = {
          flexion: armFlex,
          abduction: armAbd,
          elbowFlex,
          pronation: swingPron,
          wristFlex: lerp(4, -2, swing),
          clavicleElevate: lerp(0, 14, swing),
          clavicleProtract: lerp(6, 4, swing),
          grip: isDB ? 1.0 : 0.65,
        };
        pose.armR = {
          flexion: armFlex,
          abduction: armAbd,
          elbowFlex,
          pronation: swingPron,
          wristFlex: lerp(4, -2, swing),
          clavicleElevate: lerp(0, 14, swing),
          clavicleProtract: lerp(6, 4, swing),
          grip: isDB ? 1.0 : 0.65,
        };
      }
      rig.applyPose(pose);

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * halfStance, 0.066, -0.02),
          new THREE.Vector3(sgn * (halfStance + 0.05), lerp(0.46, 0.44, hinge), lerp(0.32, 0.24, hinge)),
          { footFlat: true, footYaw: sgn * 14, maxTwistDeg: 44 }
        );
      }

      if (isKB) {
        if (equip?.kettlebells?.single) equip.kettlebells.single.userData.hangMode = 'swing';
        // Two-hand competition kettlebell swing: both hands grip side-by-side at X = ±0.064 m on the handle!
        const shL = rig.getBoneWorldPosition('upperarm.L');
        const shR = rig.getBoneWorldPosition('upperarm.R');
        const shY = (shL.y + shR.y) * 0.5;
        const shZ = (shL.z + shR.z) * 0.5;
        const swingAng = lerp(0.18, 1.48, swing); // 0 = straight down, 1.48 rad = chest height forward!
        const armLen = 0.525;
        const kbY = shY - Math.cos(swingAng) * armLen;
        const kbZ = Math.max(0.24, shZ + Math.sin(swingAng) * armLen);
        const palmDir = new THREE.Vector3(0, -Math.sin(swingAng), -Math.cos(swingAng)).normalize();

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const handQ = HumanBodyRig.makeHandAnchorQuat(side, new THREE.Vector3(-sgn, 0, 0), palmDir);
          rig.solveAnchoredHandIK(
            side,
            new THREE.Vector3(sgn * 0.064, kbY, kbZ),
            handQ,
            new THREE.Vector3(sgn * 0.26, kbY - 0.14, kbZ - 0.24),
            {
              clavicleElevate: lerp(0, 12, swing),
              clavicleProtract: lerp(6, 10, swing),
              grip: 1.0,
              maxBendDeg: 92,
              maxTwistDeg: 44,
              fixedInWorld: false,
            }
          );
        }
      } else if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return {
        pulse: 0.28 + 0.72 * upswing,
        contraction: 0.30 + 0.45 * swing + 0.25 * upswing,
      };
    },
  },

  // 2. Clean & Press / Thruster / Snatch (Barbell, Dumbbell, or Double Kettlebell)
  clean_and_press: {
    defaultEquipment: 'freeBarbell',
    defaultCamera: { pos: [2.28, 1.50, 3.24], target: [0.0, 1.08, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const isKB = params.equipmentKind === 'kettlebellDouble';
      const isDB = params.equipmentKind === 'dumbbells' || isKB;
      const variant = params.variant || 'clean_press';
      const isThruster = variant === 'thruster';
      const isSnatch = variant === 'snatch';

      // Smooth C-infinity phase u in [0, 1]:
      // u = 0 (c = 0) -> bottom squat / hang position
      // u = 1 (c = 0.5) -> full standing overhead lockout
      const u = 0.5 - 0.5 * Math.cos(TWO_PI * c);
      const liftDrive = Math.max(0, Math.sin(TWO_PI * c));

      const lowAmt = (1 - u) * (1 - u);
      const pressAmt = u * u;

      let hipDrop;
      let hipBack;
      let torsoPitch;
      let spineFlex;
      let neckNod;
      let headNod;
      let stanceX;
      let toeOut;
      let kneeZ;

      if (isThruster) {
        hipDrop = lerp(-0.014, -0.345, lowAmt);
        hipBack = lerp(-0.01, -0.185, lowAmt);
        torsoPitch = lerp(-1, 24, lowAmt);
        spineFlex = lerp(-2, 6, lowAmt);
        neckNod = lerp(-4, -16, lowAmt);
        headNod = lerp(-2, -10, lowAmt);
        stanceX = 0.19;
        toeOut = 14;
        kneeZ = lerp(0.35, 0.50, lowAmt);
      } else if (isSnatch) {
        hipDrop = lerp(-0.014, -0.255, lowAmt);
        hipBack = lerp(-0.01, -0.215, lowAmt);
        torsoPitch = lerp(-1, 44, lowAmt);
        spineFlex = lerp(-2, 5, lowAmt);
        neckNod = lerp(-4, -22, lowAmt);
        headNod = lerp(-2, -12, lowAmt);
        stanceX = 0.21;
        toeOut = 15;
        kneeZ = lerp(0.34, 0.36, lowAmt);
      } else {
        hipDrop = lerp(-0.014, -0.235, lowAmt);
        hipBack = lerp(-0.01, -0.195, lowAmt);
        torsoPitch = lerp(-1, 38, lowAmt);
        spineFlex = lerp(-2, 5, lowAmt);
        neckNod = lerp(-4, -20, lowAmt);
        headNod = lerp(-2, -10, lowAmt);
        stanceX = 0.185;
        toeOut = 12;
        kneeZ = lerp(0.35, 0.38, lowAmt);
      }

      if (isKB && equip?.kettlebells) {
        if (equip.kettlebells.left) equip.kettlebells.left.userData.hidden = Boolean(params.oneArm);
        if (equip.kettlebells.right) equip.kettlebells.right.userData.hidden = false;
      }

      const isOneArmKB = isKB && Boolean(params.oneArm);
      rig.applyPose({
        pelvis: { x: 0, y: hipDrop, z: hipBack, pitch: torsoPitch },
        spine: { flexion: spineFlex, lateral: 0, twist: 0 },
        neck: { nod: neckNod, turn: 0, tilt: 0 },
        head: { nod: headNod, turn: 0, tilt: 0 },
        ...(isOneArmKB
          ? {
              armL: {
                flexion: 6,
                abduction: lerp(22, 28, u),
                internalRot: 0,
                elbowFlex: 18,
                pronation: 85,
                wristFlex: 0,
                grip: 0.15,
              },
            }
          : {}),
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, 0.066, 0.0),
          new THREE.Vector3(sgn * lerp(stanceX + 0.03, stanceX + 0.10, lowAmt), lerp(0.46, 0.47, lowAmt), kneeZ),
          { footFlat: true, footYaw: sgn * toeOut, maxTwistDeg: 44 }
        );
      }

      const midArc = Math.sin(u * Math.PI);
      const shL = rig.getBoneWorldPosition('upperarm.L', new THREE.Vector3());
      let barY;
      let barZ;
      let gripX;
      let handTheta;
      let polePhiDeg;
      let poleOutX;

      if (isThruster) {
        barY = lerp(1.18, 1.88, u) + 0.06 * midArc;
        barZ = lerp(0.25, 0.10, pressAmt) + 0.03 * midArc;
        gripX = isDB ? lerp(0.36, 0.30, pressAmt) : 0.43 * (params.gripWidth || 1.0);
        handTheta = lerp(188, 214, pressAmt);
        polePhiDeg = lerp(-76, -24, pressAmt);
        poleOutX = 0.26;
      } else if (isSnatch && isKB) {
        barY = lerp(0.68, 1.90, u) + 0.04 * midArc;
        barZ = lerp(0.32, 0.10, pressAmt) + 0.14 * midArc;
        gripX = lerp(0.29, 0.24, u);
        handTheta = lerp(112, 206, u);
        polePhiDeg = lerp(-102, -22, u);
        poleOutX = 0.16;
      } else if (isSnatch) {
        barY = lerp(0.64, 1.86, u) + 0.05 * midArc;
        barZ = lerp(0.29, 0.11, pressAmt) + 0.07 * midArc;
        gripX = isDB ? lerp(0.34, 0.32, u) : 0.51 * (params.gripWidth || 1.0);
        handTheta = lerp(64, 208, u);
        polePhiDeg = lerp(-122, -20, u);
        poleOutX = 0.34;
      } else {
        barY = lerp(0.70, 1.88, u) + 0.08 * midArc;
        barZ = lerp(0.29, 0.11, pressAmt) + 0.09 * midArc;
        gripX = isDB ? lerp(0.35, 0.31, pressAmt) : isKB ? lerp(0.28, 0.24, pressAmt) : 0.43 * (params.gripWidth || 1.0);
        handTheta = lerp(74, 212, u);
        polePhiDeg = lerp(-118, -18, u);
        poleOutX = isKB ? 0.18 : 0.28;
      }

      if (!isDB && !isKB) {
        equip.powerRig.barbell.position.set(0, barY, barZ);
      }

      const poleRad = polePhiDeg * DEG;
      const poleY = shL.y + 0.46 * Math.sin(poleRad);
      const poleZ = shL.z + 0.46 * Math.cos(poleRad);

      const activeSides = isOneArmKB ? ['R'] : ['L', 'R'];
      for (const side of activeSides) {
        const sgn = side === 'L' ? 1 : -1;
        const handQ = isDB ? makeDBTurnoverQuat(side, handTheta) : makeBarTurnoverQuat(side, handTheta);
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * gripX, barY, barZ),
          handQ,
          new THREE.Vector3(sgn * (shL.x + poleOutX), poleY, poleZ),
          {
            clavicleElevate: lerp(-2, 22, u),
            clavicleProtract: lerp(4, 0, u),
            grip: 1.0,
            maxBendDeg: 112,
            maxTwistDeg: 46,
            fixedInWorld: false,
          }
        );
      }

      if (params.equipmentKind === 'dumbbells') {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return {
        pulse: 0.30 + 0.70 * liftDrive,
        contraction: 0.25 + 0.50 * u + 0.25 * liftDrive,
      };
    },
  },

  // 3. Jumping Jack / Star Jump (Pure Lateral Arm Abduction + Full-Body Framed Camera!)
  jumping_jack: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [1.15, 1.38, 3.68], target: [0.0, 0.96, 0.0] },
    evaluate(rig, equip, cycle01) {
      const c = ((cycle01 % 1) + 1) % 1;

      // open = 0 at narrow landing (c=0), open = 1 at wide star landing (c=0.5)
      const open = 0.5 - 0.5 * Math.cos(TWO_PI * c);
      // Double-frequency hop: airborne at c=0.25 (outward hop) and c=0.75 (inward hop)
      const air = 0.5 - 0.5 * Math.cos(2 * TWO_PI * c);

      const stanceX = lerp(0.115, 0.34, open);
      const landPelvisY = lerp(-0.042, -0.095, open);
      const pelvisY = landPelvisY + 0.145 * air;
      const ankleY = 0.066 + 0.105 * air;
      const footPitch = 13 * air;

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: 0, pitch: lerp(2, 0, air) },
        spine: { flexion: lerp(1, -1, open), lateral: 0, twist: 0 },
        neck: { nod: -2, turn: 0, tilt: 0 },
        head: { nod: -1, turn: 0, tilt: 0 },
        // Pure lateral plane abduction (flexion ~2 deg -> zero 35-40° anterior lean, straight athletic wrists!)
        armL: {
          flexion: lerp(2, 3, open),
          abduction: lerp(10, 152, open),
          internalRot: 0,
          elbowFlex: lerp(12, 14, open),
          pronation: lerp(85, 22, open),
          wristFlex: 0,
          clavicleElevate: lerp(0, 20, open),
          clavicleProtract: 0,
          grip: 0.15,
        },
        armR: {
          flexion: lerp(2, 3, open),
          abduction: lerp(10, 152, open),
          internalRot: 0,
          elbowFlex: lerp(12, 14, open),
          pronation: lerp(85, 22, open),
          wristFlex: 0,
          clavicleElevate: lerp(0, 20, open),
          clavicleProtract: 0,
          grip: 0.15,
        },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, ankleY, 0.0),
          new THREE.Vector3(sgn * (stanceX + 0.04), 0.45 + pelvisY * 0.7, 0.36),
          { footFlat: true, footPitch, footYaw: sgn * lerp(6, 16, open), maxTwistDeg: 44 }
        );
      }

      return {
        pulse: 0.32 + 0.68 * air,
        contraction: 0.30 + 0.45 * open + 0.25 * air,
      };
    },
  },

  // 4. Mountain Climber (High-Plank Alternating Knee Drive — cos(2πc) so p=0.00 & p=0.50 show FULL Opposite Strides!)
  mountain_climber: {
    defaultEquipment: 'floorMat',
    fixedHandAnchor: true,
    defaultCamera: { pos: [1.98, 0.94, 1.88], target: [0.0, 0.34, 0.02] },
    evaluate(rig, equip, cycle01) {
      const c = ((cycle01 % 1) + 1) % 1;

      // cos(2πc): c=0.00 -> Left knee fully tucked, Right leg straight back; c=0.50 -> Right knee fully tucked, Left straight back!
      const s = Math.cos(TWO_PI * c);
      const driveL = 0.5 + 0.5 * s;
      const driveR = 0.5 - 0.5 * s;

      const tuckL = 1 - (1 - driveL) * (1 - driveL);
      const tuckR = 1 - (1 - driveR) * (1 - driveR);

      const bodyPitch = 78.5;
      const pelvisY = 0.478 - rig.metrics.pelvisHeight;
      const pelvisZ = 0.04;

      const legPose = (drive, tuck) => ({
        flexion: lerp(16, 114, drive),
        abduction: lerp(3.5, 6.5, drive),
        externalRot: 2,
        kneeFlex: lerp(6, 128, tuck),
        ankleDorsi: lerp(18, -48, tuck),
      });

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch: bodyPitch },
        spine: { flexion: 2, lateral: 0, twist: 0 },
        neck: { nod: -22, turn: 0, tilt: 0 },
        head: { nod: -14, turn: 0, tilt: 0 },
        legL: legPose(driveL, tuckL),
        legR: legPose(driveR, tuckR),
      });

      const handX = 0.28;
      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveAnchoredHandIK(
          side,
          new THREE.Vector3(sgn * handX, 0.038, 0.54),
          ARCH_HAND_Q.pushup[side],
          new THREE.Vector3(sgn * (handX + 0.16), 0.36, 0.28),
          {
            clavicleElevate: 2,
            clavicleProtract: 6,
            grip: 0.0,
            maxBendDeg: 106,
            maxTwistDeg: 46,
            fixedInWorld: true,
          }
        );
      }

      return {
        pulse: 0.35 + 0.65 * Math.abs(s),
        contraction: 0.40 + 0.60 * Math.abs(s),
      };
    },
  },

  // 5. Burpee (True 3-Stage Athletic Burpee: Vertical Jump Reach -> Squat-Thrust -> Floor Push-Up Plank!)
  burpee: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [2.56, 1.48, 3.58], target: [0.0, 0.94, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const isDB = params.equipmentKind === 'dumbbells';

      // Smooth C-infinity phase u in [0, 1]:
      //   u = 0.0 (c = 0.00) -> standing vertical jump reach (arms overhead cleanly inside frame!)
      //   u = 0.5 (c = 0.25 / 0.75) -> athletic squat-thrust crouch placing hands toward floor
      //   u = 1.0 (c = 0.50) -> REAL horizontal floor plank / push-up phase (legs extended straight back!)
      const u = 0.5 - 0.5 * Math.cos(TWO_PI * c);
      const stand = 1 - u;
      const hop = stand * stand; // gentle C-infinity hop -> 0 shin jump/stutter near c=0.95!
      const plankAmt = u * u * (3 - 2 * u) * u;
      const crouchBell = Math.sin(u * Math.PI);
      const explode = Math.max(0, -Math.sin(TWO_PI * c));

      const pelvisY = lerp(-0.032, -0.455, u) - 0.08 * crouchBell + (isDB ? 0.035 : 0.055) * hop;
      const pelvisZ = lerp(0.0, -0.18, u) - 0.08 * crouchBell;
      const pelvisPitch = lerp(-2, 74, u * u) + 14 * crouchBell;

      const stanceX = lerp(0.16, 0.19, u);
      const footZ = lerp(0.02, -0.74, plankAmt);
      const ankleY = lerp(0.066, 0.136, plankAmt) + (isDB ? 0.035 : 0.055) * hop + 0.03 * crouchBell;
      const footPitch = lerp(0, 32, plankAmt) + 10 * hop;

      const armFlex = lerp(8, 80, u * u) + 18 * crouchBell;
      const armAbd = lerp(isDB ? 132 : 138, isDB ? 16 : 14, u);
      const elbowFlex = lerp(24, 34, u) + 10 * crouchBell;

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch: pelvisPitch },
        spine: { flexion: lerp(-1, 2, u) + 7 * crouchBell, lateral: 0, twist: 0 },
        neck: { nod: lerp(-3, -18, u), turn: 0, tilt: 0 },
        head: { nod: lerp(-2, -10, u), turn: 0, tilt: 0 },
        armL: {
          flexion: armFlex,
          abduction: armAbd,
          elbowFlex,
          pronation: isDB ? lerp(85, 130, u) : lerp(75, 140, u),
          wristFlex: lerp(0, isDB ? 0 : -58, plankAmt),
          clavicleElevate: lerp(14, 2, u),
          clavicleProtract: lerp(0, 6, u),
          grip: isDB ? 1.0 : lerp(0.15, 0.0, plankAmt),
        },
        armR: {
          flexion: armFlex,
          abduction: armAbd,
          elbowFlex,
          pronation: isDB ? lerp(85, 130, u) : lerp(75, 140, u),
          wristFlex: lerp(0, isDB ? 0 : -58, plankAmt),
          clavicleElevate: lerp(14, 2, u),
          clavicleProtract: lerp(0, 6, u),
          grip: isDB ? 1.0 : lerp(0.15, 0.0, plankAmt),
        },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, ankleY, footZ),
          new THREE.Vector3(
            sgn * (stanceX + 0.04 + 0.06 * crouchBell),
            lerp(0.47, 0.24, plankAmt) + 0.06 * hop,
            lerp(0.36, -0.42, plankAmt) + 0.16 * crouchBell
          ),
          {
            footFlat: true,
            footPitch,
            footYaw: sgn * lerp(8, 6, plankAmt),
            maxTwistDeg: 44,
          }
        );
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return {
        pulse: 0.30 + 0.70 * explode,
        contraction: 0.28 + 0.42 * stand + 0.30 * explode,
      };
    },
  },

  // 6. Jump Squat / High Knees / Skater Hop (Explosive Plyometrics & Athletic Agility)
  jump_squat: {
    defaultEquipment: 'none',
    defaultCamera: { pos: [2.02, 1.38, 2.74], target: [0.0, 0.90, 0.02] },
    evaluate(rig, equip, cycle01, params = {}) {
      const c = ((cycle01 % 1) + 1) % 1;
      const variant = params.variant || 'jump_squat';
      const isDB = params.equipmentKind === 'dumbbells';

      if (variant === 'high_knees') {
        // Dynamic athletic high-knees running march in place
        const s = Math.sin(TWO_PI * c);
        const liftL = 0.5 + 0.5 * s;
        const liftR = 0.5 - 0.5 * s;
        const bounce = 1 - s * s; // slight upward spring on foot exchange

        const pelvisY = -0.028 + 0.044 * bounce;
        const stanceX = 0.135;

        const armPose = (armDrive) => {
          const d = 0.5 + 0.5 * armDrive;
          return {
            flexion: lerp(isDB ? -12 : -22, isDB ? 46 : 58, d),
            abduction: isDB ? 18 : 13,
            elbowFlex: lerp(72, 92, d),
            pronation: 85,
            clavicleElevate: lerp(0, 6, d),
            grip: isDB ? 1.0 : 0.75,
          };
        };

        rig.applyPose({
          pelvis: { x: 0, y: pelvisY, z: 0, pitch: 5 },
          spine: { flexion: 2, lateral: 0, twist: -8 * s },
          neck: { nod: -3, turn: 5 * s, tilt: 0 },
          head: { nod: -2, turn: 3 * s, tilt: 0 },
          armL: armPose(-s), // contralateral: right knee up -> left arm forward
          armR: armPose(s),  // contralateral: left knee up -> right arm forward
        });

        for (const [side, lift] of [['L', liftL], ['R', liftR]]) {
          const sgn = side === 'L' ? 1 : -1;
          const liftSq = lift * lift;
          const ankleY = lerp(0.066, 0.45, liftSq) + 0.015 * bounce;
          const ankleZ = lerp(-0.02, 0.14, lift);
          const kneeY = lerp(0.46, 0.96, lift);
          const kneeZ = lerp(0.36, 0.56, lift);
          rig.solveLegIK(
            side,
            new THREE.Vector3(sgn * stanceX, ankleY, ankleZ),
            new THREE.Vector3(sgn * (stanceX + 0.02), kneeY, kneeZ),
            {
              footFlat: true,
              footPitch: lerp(0, 14, liftSq),
              footYaw: sgn * 6,
              maxTwistDeg: 44,
            }
          );
        }

        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }

        return {
          pulse: 0.35 + 0.65 * Math.abs(s),
          contraction: 0.35 + 0.65 * Math.abs(s),
        };
      }

      if (variant === 'skater_hop') {
        // Dynamic lateral skater bounds with trailing leg sweep & contralateral arm drive
        const s = Math.sin(TWO_PI * c);
        const land = s * s; // 1 on L/R lateral landing, 0 at mid-bound apex

        const pelvisX = 0.26 * s;
        const pelvisY = lerp(-0.075, -0.245, land);
        const pelvisZ = lerp(-0.06, -0.145, land);
        const pelvisPitch = lerp(16, 29, land);

        const armPose = (forwardDrive) => {
          const d = 0.5 + 0.5 * forwardDrive;
          return {
            flexion: lerp(-24, 54, d),
            abduction: isDB ? lerp(20, 18, d) : lerp(18, 14, d),
            elbowFlex: lerp(52, 78, d),
            pronation: 85,
            clavicleProtract: lerp(-6, 8, d),
            grip: isDB ? 1.0 : 0.65,
          };
        };

        rig.applyPose({
          pelvis: { x: pelvisX, y: pelvisY, z: pelvisZ, pitch: pelvisPitch, roll: -5 * s },
          spine: { flexion: lerp(3, 7, land), lateral: -3 * s, twist: 11 * s },
          neck: { nod: lerp(-8, -16, land), turn: -7 * s, tilt: 0 },
          head: { nod: lerp(-4, -8, land), turn: -4 * s, tilt: 0 },
          armL: armPose(-s), // landing on R (s=-1) -> L arm drives forward
          armR: armPose(s),  // landing on L (s=+1) -> R arm drives forward
        });

        for (const side of ['L', 'R']) {
          const sgn = side === 'L' ? 1 : -1;
          const stance01 = 0.5 + 0.5 * sgn * s; // 1 = planted stance leg, 0 = trailing sweep behind
          const trail = 1 - stance01;
          const trailSq = trail * trail;

          const ankleOffsetX = sgn * (0.115 - 0.145 * trailSq);
          const ankleX = pelvisX + ankleOffsetX;
          const ankleY = 0.066 + 0.10 * (1 - land) + 0.18 * trailSq;
          const ankleZ = lerp(-0.42, 0.06, stance01);

          const kneePoleX = pelvisX + sgn * lerp(0.06, 0.16, stance01);
          const kneePoleY = lerp(0.28, 0.44, stance01) + 0.06 * (1 - land);
          const kneePoleZ = lerp(-0.04, 0.44, stance01);

          rig.solveLegIK(
            side,
            new THREE.Vector3(ankleX, ankleY, ankleZ),
            new THREE.Vector3(kneePoleX, kneePoleY, kneePoleZ),
            {
              footFlat: true,
              footPitch: 16 * trail + 8 * (1 - land),
              footYaw: sgn * lerp(4, 10, stance01),
              maxTwistDeg: 44,
            }
          );
        }

        if (isDB) {
          syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
          syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
        }

        return {
          pulse: 0.30 + 0.70 * (1 - land),
          contraction: 0.35 + 0.65 * land,
        };
      }

      // Default variant: Explosive Countermovement Jump Squat
      // c = 0.0 -> airborne jump apex (squat = 0)
      // c = 0.5 -> deep countermovement squat (squat = 1)
      const squat = 0.5 - 0.5 * Math.cos(TWO_PI * c);
      const jump = 1 - squat;
      const air = jump * jump * jump; // smooth C-infinity airborne lift
      const takeoff = Math.max(0, -Math.sin(TWO_PI * c));

      const stanceX = 0.19;
      const pelvisY = lerp(0.005, -0.375, squat) + (isDB ? 0.115 : 0.165) * air;
      const pelvisZ = lerp(0.0, -0.205, squat);
      const pelvisPitch = lerp(-2, 28, squat);
      const ankleY = 0.066 + (isDB ? 0.125 : 0.175) * air;

      rig.applyPose({
        pelvis: { x: 0, y: pelvisY, z: pelvisZ, pitch: pelvisPitch },
        spine: { flexion: lerp(-2, 7, squat), lateral: 0, twist: 0 },
        neck: { nod: lerp(-3, -18, squat), turn: 0, tilt: 0 },
        head: { nod: lerp(-2, -10, squat), turn: 0, tilt: 0 },
        armL: {
          flexion: isDB ? lerp(28, 8, squat) : lerp(68, -26, squat),
          abduction: isDB ? 17 : 13,
          elbowFlex: isDB ? lerp(22, 16, squat) : lerp(36, 22, squat),
          pronation: 85,
          clavicleElevate: lerp(10, -2, squat),
          grip: isDB ? 1.0 : 0.45,
        },
        armR: {
          flexion: isDB ? lerp(28, 8, squat) : lerp(68, -26, squat),
          abduction: isDB ? 17 : 13,
          elbowFlex: isDB ? lerp(22, 16, squat) : lerp(36, 22, squat),
          pronation: 85,
          clavicleElevate: lerp(10, -2, squat),
          grip: isDB ? 1.0 : 0.45,
        },
      });

      for (const side of ['L', 'R']) {
        const sgn = side === 'L' ? 1 : -1;
        rig.solveLegIK(
          side,
          new THREE.Vector3(sgn * stanceX, ankleY, 0.02),
          new THREE.Vector3(sgn * lerp(stanceX + 0.03, stanceX + 0.12, squat), lerp(0.46, 0.45, squat) + 0.12 * air, lerp(0.32, 0.54, squat)),
          {
            footFlat: true,
            footPitch: 22 * air,
            footYaw: sgn * 12,
            maxTwistDeg: 44,
          }
        );
      }

      if (isDB) {
        syncDumbbellToHand(rig, 'L', equip.dumbbells.left);
        syncDumbbellToHand(rig, 'R', equip.dumbbells.right);
      }

      return {
        pulse: 0.30 + 0.70 * takeoff,
        contraction: 0.28 + 0.42 * squat + 0.30 * takeoff,
      };
    },
  },
};

export const AUDIT_VARIANTS = [
  {
    label: 'kettlebell_swing(none)',
    archetype: 'kettlebell_swing',
    params: { equipmentKind: 'none' },
  },
  {
    label: 'clean_and_press(DB)',
    archetype: 'clean_and_press',
    params: { equipmentKind: 'dumbbells' },
  },
  {
    label: 'clean_and_press(thruster)',
    archetype: 'clean_and_press',
    params: { variant: 'thruster' },
  },
  {
    label: 'clean_and_press(snatch)',
    archetype: 'clean_and_press',
    params: { variant: 'snatch' },
  },
  {
    label: 'burpee(DB)',
    archetype: 'burpee',
    params: { equipmentKind: 'dumbbells' },
  },
  {
    label: 'jump_squat(DB)',
    archetype: 'jump_squat',
    params: { equipmentKind: 'dumbbells' },
  },
  {
    label: 'jump_squat(high_knees)',
    archetype: 'jump_squat',
    params: { variant: 'high_knees' },
  },
  {
    label: 'jump_squat(skater_hop)',
    archetype: 'jump_squat',
    params: { variant: 'skater_hop' },
  },
];
