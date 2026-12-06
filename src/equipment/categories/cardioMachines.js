import * as THREE from 'three';
import {
  mountGlbLazy,
  orientSegmentMesh,
  createConnectorMaterials,
} from '../equipmentLoader.js';

/**
 * Cardio Machines Category — 7 Commercial Technogym Drive GLBs with Articulated Moving Parts!
 *
 * Implements the Wave 0 Equipment Module Descriptor contract (`id`, `group`, `kinds`,
 * `handles`, `setActive`, `sync`, `getColliders`, `getPhysicsProfile`, `getAuditMeta`)
 * using lazy on-demand GLB mounting (`mountGlbLazy`).
 *
 * Machines & Kinds (all floor-grounded Y = 0.000 m, athlete facing +Z):
 *   1. `'stationaryBike'`    — Bike REV (`cm_bike_frame/crank/pedal_l/pedal_r.glb`)
 *   2. `'ellipticalMachine'` — Artis Synchro (`cm_elliptical_frame/arm_l/arm_r/pedal_l/pedal_r.glb` + linkages)
 *   3. `'stepmillMachine'`   — Artis Climb (`cm_stepmill_frame.glb` + 4 cycling `cm_stepmill_steps.glb`)
 *   4. `'treadmillMachine'`  — My Run (`cm_treadmill_frame.glb` + scrolling belt slats + UV scroll)
 *   5. `'skiergMachine'`     — Skillup (`cm_skierg_frame.glb` + twin `cm_skierg_handle.glb` + live cables)
 *   6. `'upperBodyErg'`      — Top Excite (`cm_upper_erg_frame/crank.glb`)
 *   7. `'rowErgMachine'`     — Skillrow (`cm_rower_frame/seat/handle.glb` + live cable)
 *
 * Safe in both browser WebGL and headless Node.js (`audit_collisions.mjs`, `audit_all_1324.mjs`).
 */

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _vG = new THREE.Vector3();
const _vH = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();

/**
 * Exact ergonomic calibration coordinates emitted by `scripts/build_eq_cardio.mjs`.
 * Consumed directly by `cardioMachines.js` and Wave 2 `arch-cardio` for 0.0 mm drift!
 */
export const CARDIO_METRICS = {
  stationaryBike: {
    saddleTopY: 0.8504,
    saddleSeatY: 0.8504,
    saddleZ: -0.2931,
    crankCenter: [0, 0.297, -0.184],
    crankRadius: 0.1683,
    pedalX: 0.157,
    pedalSoleOffsetY: 0.020,
    handlebarGripL: [0.252, 1.195, 0.315],
    handlebarGripR: [-0.252, 1.195, 0.315],
    handlebarTopGripL: [0.252, 1.21, 0.315],
    handlebarTopGripR: [-0.252, 1.21, 0.315],
  },
  ellipticalMachine: {
    armPivotWorld: [0, 0.985, 0.65],
    armGripLocalL: [0.2651, 0.4469, -0.1278],
    armGripLocalR: [-0.2651, 0.4469, -0.1278],
    armNeutralGripWorldL: [0.2651, 1.4319, 0.5222],
    armNeutralGripWorldR: [-0.2651, 1.4319, 0.5222],
    armLowerLocalL: [0.21, -0.7936, 0.1794],
    armLowerLocalR: [-0.21, -0.7936, 0.1794],
    armSwingMaxRad: 0.16,
    pedalX: 0.126,
    pedalEllipseCenter: [0, 0.285, 0.04],
    pedalEllipseRy: 0.082,
    pedalEllipseRz: 0.195,
    flywheelHubWorld: [0, 0.22, 0.72],
    flywheelCrankR: 0.095,
  },
  stepmillMachine: {
    stepPitch: [0, 0.2065, 0.2585],
    stepBaseWorld: [0, 0.281, -0.5865],
    stepCount: 4,
    stepWidth: 0.47,
    stepDepth: 0.313,
    activeClimbLowerStepWorld: [0, 0.4875, -0.328],
    activeClimbUpperStepWorld: [0, 0.694, -0.0695],
    handrailGripL: [0.305, 1.505, -0.04],
    handrailGripR: [-0.305, 1.505, -0.04],
    handrailHighGripL: [0.275, 1.585, 0.14],
    handrailHighGripR: [-0.275, 1.585, 0.14],
  },
  treadmillMachine: {
    deckTopY: 0.1604,
    inclinePivotZ: -0.380,
    beltMinX: -0.2575,
    beltMaxX: 0.2575,
    beltMinZ: -0.6816,
    beltMaxZ: 0.7749,
    sideRailX: 0.372,
    handrailGripL: [0.365, 1.125, 0.42],
    handrailGripR: [-0.365, 1.125, 0.42],
    consoleFrontZ: 0.58,
  },
  skiergMachine: {
    frameZ: 0.72,
    flywheelFrontZ: 0.489,
    pulleyAnchorL: [0.235, 2.117, 0.717],
    pulleyAnchorR: [-0.235, 2.117, 0.717],
    handleCordOffsetY: 0.0767,
    standingFootZ: 0.0,
  },
  upperBodyErg: {
    seatTopY: 0.6781,
    seatZ: -0.4144,
    crankCenter: [0, 1.032, 0.0375],
    crankRadius: 0.1603,
    handleX: 0.266,
    footFloorX: 0.27,
    footFloorZ: 0.09,
  },
  rowErgMachine: {
    railMinZ: -0.96,
    railMaxZ: -0.14,
    railSlopeDyDz: -0.0262,
    seatRefZ: -0.008,
    seatRefTopY: 0.5102,
    seatCatchZ: -0.22,
    seatFinishZ: -0.7,
    footstretcherX: 0.114,
    footstretcherHeel: [0.114, 0.285, -0.045],
    footstretcherMid: [0.114, 0.365, 0.045],
    footstretcherToe: [0.114, 0.455, 0.14],
    footPitchDeg: 44,
    cableExitWorld: [0, 0.98, 0.508],
    handleWidth: 0.494,
  },
};

function resolveMats(mats) {
  const fallback = createConnectorMaterials();
  const src = mats || fallback;
  return {
    cable: src.cable || fallback.cable,
    rope: src.rope || fallback.rope,
    frameDark: src.frameDark || fallback.frameDark,
    chrome: src.chrome || fallback.chrome,
    pad: src.pad || fallback.pad,
    technoYellow: src.technoYellow || fallback.technoYellow,
  };
}

// ============================================================================
// 1. STATIONARY BIKE (`stationaryBike`)
// ============================================================================
function buildStationaryBike() {
  const M = CARDIO_METRICS.stationaryBike;
  const group = new THREE.Group();
  group.name = 'TechnogymStationaryBike';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'BikeFrame';
  mountGlbLazy(frameGroup, 'cm_bike_frame.glb');

  const crankGroup = new THREE.Group();
  crankGroup.name = 'BikeCrank';
  crankGroup.position.set(...M.crankCenter);
  mountGlbLazy(crankGroup, 'cm_bike_crank.glb');

  const pedalL = new THREE.Group();
  pedalL.name = 'BikePedalL';
  mountGlbLazy(pedalL, 'cm_bike_pedal_l.glb');

  const pedalR = new THREE.Group();
  pedalR.name = 'BikePedalR';
  mountGlbLazy(pedalR, 'cm_bike_pedal_r.glb');

  group.add(frameGroup, crankGroup, pedalL, pedalR);

  let explicitDriven = false;
  let lastAngle = 0;

  function applyCrankAngle(theta) {
    lastAngle = theta;
    const [, cy, cz] = M.crankCenter;
    const r = M.crankRadius;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    // In Three.js right-handed rotX(-theta), local (0, 0, +r) maps to (0, +r*sin(theta), +r*cos(theta))
    crankGroup.rotation.set(-theta, 0, 0);
    pedalL.position.set(M.pedalX, cy + r * sinT, cz + r * cosT);
    pedalR.position.set(-M.pedalX, cy - r * sinT, cz - r * cosT);
    pedalL.rotation.set(0, 0, 0);
    pedalR.rotation.set(0, 0, 0);
  }
  applyCrankAngle(0);

  return {
    group,
    frameGroup,
    crankGroup,
    pedalL,
    pedalR,
    metrics: M,
    resetExplicit() {
      explicitDriven = false;
    },
    setCrankAngle(thetaRad) {
      explicitDriven = true;
      applyCrankAngle(thetaRad);
    },
    sync(rig) {
      if (explicitDriven) {
        return;
      }
      if (!rig) return;
      const ftL = rig.getBoneWorldPosition('foot.L', _vA);
      const toL = rig.getBoneWorldPosition('toes.L', _vB);
      const ftR = rig.getBoneWorldPosition('foot.R', _vC);
      const toR = rig.getBoneWorldPosition('toes.R', _vD);

      // Estimate ball-of-foot / pedal spindle contact center for L and R
      const ballL = _vE.lerpVectors(ftL, toL, 0.55);
      const ballR = _vF.lerpVectors(ftR, toR, 0.55);
      const [, cy, cz] = M.crankCenter;
      const soleDrop = 0.035;

      const dyL = ballL.y - soleDrop - cy;
      const dzL = ballL.z - cz;
      const dyR = -(ballR.y - soleDrop - cy);
      const dzR = -(ballR.z - cz);
      const lenL = Math.hypot(dyL, dzL);
      const lenR = Math.hypot(dyR, dzR);

      if (lenL > 0.03 || lenR > 0.03) {
        const sy = (lenL > 0.03 ? dyL / lenL : 0) + (lenR > 0.03 ? dyR / lenR : 0);
        const sz = (lenL > 0.03 ? dzL / lenL : 0) + (lenR > 0.03 ? dzR / lenR : 0);
        if (Math.hypot(sy, sz) > 1e-4) {
          applyCrankAngle(Math.atan2(sy, sz));
          return;
        }
      }
      applyCrankAngle(lastAngle);
    },
  };
}

// ============================================================================
// 2. ELLIPTICAL / CROSS TRAINER (`ellipticalMachine`)
// ============================================================================
function buildEllipticalMachine(m) {
  const M = CARDIO_METRICS.ellipticalMachine;
  const group = new THREE.Group();
  group.name = 'TechnogymEllipticalMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'EllipticalFrame';
  mountGlbLazy(frameGroup, 'cm_elliptical_frame.glb');

  const armL = new THREE.Group();
  armL.name = 'EllipticalArmL';
  armL.position.set(...M.armPivotWorld);
  mountGlbLazy(armL, 'cm_elliptical_arm_l.glb');

  const armR = new THREE.Group();
  armR.name = 'EllipticalArmR';
  armR.position.set(...M.armPivotWorld);
  mountGlbLazy(armR, 'cm_elliptical_arm_r.glb');

  const pedalL = new THREE.Group();
  pedalL.name = 'EllipticalPedalL';
  mountGlbLazy(pedalL, 'cm_elliptical_pedal_l.glb');

  const pedalR = new THREE.Group();
  pedalR.name = 'EllipticalPedalR';
  mountGlbLazy(pedalR, 'cm_elliptical_pedal_r.glb');

  // Sleek matte-steel elliptical stride rails connecting each lower swing-arm clevis directly
  // straight back into its horizontal footplate chassis (zero crossing X-rods or shroud pokes!)
  const rodBackGeom = new THREE.CylinderGeometry(0.016, 0.016, 1, 12);
  const rodFrontGeom = new THREE.CylinderGeometry(0.015, 0.015, 1, 12);
  const linkBackL = new THREE.Mesh(rodBackGeom, m.frameDark);
  linkBackL.name = 'EllipticalLinkBackL';
  const linkBackR = new THREE.Mesh(rodBackGeom, m.frameDark);
  linkBackR.name = 'EllipticalLinkBackR';
  const linkFrontL = new THREE.Mesh(rodFrontGeom, m.frameDark);
  linkFrontL.name = 'EllipticalLinkFrontL';
  const linkFrontR = new THREE.Mesh(rodFrontGeom, m.frameDark);
  linkFrontR.name = 'EllipticalLinkFrontR';

  group.add(
    frameGroup,
    armL,
    armR,
    pedalL,
    pedalR,
    linkBackL,
    linkBackR,
    linkFrontL,
    linkFrontR
  );

  const gripAng0 = Math.atan2(M.armGripLocalL[2], M.armGripLocalL[1]);
  let explicitDriven = false;
  let lastPhi = 0;

  function updateLinkages(phi, rotArmL, rotArmR) {
    // Exact lower swing-arm clevis positions rotated by armL/armR around armPivotWorld
    const [, pivY, pivZ] = M.armPivotWorld;
    const [lx, ly, lz] = M.armLowerLocalL;
    const cL = Math.cos(rotArmL), sL = Math.sin(rotArmL);
    const cR = Math.cos(rotArmR), sR = Math.sin(rotArmR);
    _vE.set(lx, pivY + ly * cL - lz * sL, pivZ + ly * sL + lz * cL);
    _vF.set(-lx, pivY + ly * cR - lz * sR, pivZ + ly * sR + lz * cR);

    // Front stride beam segment: real lower swing-arm clevis -> front underside of pedal rail
    _vG.set(pedalL.position.x + 0.072, pedalL.position.y - 0.044, pedalL.position.z + 0.15);
    _vH.set(pedalR.position.x - 0.072, pedalR.position.y - 0.044, pedalR.position.z + 0.15);
    orientSegmentMesh(linkFrontL, _vG, _vE);
    orientSegmentMesh(linkFrontR, _vH, _vF);

    // Rear stride beam segment: pedal outer rail supporting footplate smoothly front-to-back
    _vC.set(pedalL.position.x + 0.072, pedalL.position.y - 0.044, pedalL.position.z - 0.17);
    _vD.set(pedalR.position.x - 0.072, pedalR.position.y - 0.044, pedalR.position.z - 0.17);
    orientSegmentMesh(linkBackL, _vC, _vG);
    orientSegmentMesh(linkBackR, _vD, _vH);
  }

  function applyState(phi, rotL, rotR) {
    lastPhi = phi;
    const [, cy, cz] = M.pedalEllipseCenter;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    pedalL.position.set(M.pedalX, cy + M.pedalEllipseRy * sinP, cz + M.pedalEllipseRz * cosP);
    pedalR.position.set(-M.pedalX, cy - M.pedalEllipseRy * sinP, cz - M.pedalEllipseRz * cosP);
    armL.rotation.set(rotL, 0, 0);
    armR.rotation.set(rotR, 0, 0);
    updateLinkages(phi, rotL, rotR);
  }
  applyState(0, -M.armSwingMaxRad, M.armSwingMaxRad);

  return {
    group,
    frameGroup,
    armL,
    armR,
    pedalL,
    pedalR,
    linkBackL,
    linkBackR,
    linkFrontL,
    linkFrontR,
    metrics: M,
    resetExplicit() {
      explicitDriven = false;
    },
    /** Directly sets elliptical stride phase `cycle01 in [0, 1)` (counter-phased arms & orbiting pedals). */
    setPhase(cycle01) {
      explicitDriven = true;
      const phi = cycle01 * Math.PI * 2;
      // Opposite arm & leg move together (when Left foot is forward +Z, Left arm is back & Right arm is forward!)
      const rotL = -Math.cos(phi) * M.armSwingMaxRad;
      const rotR = Math.cos(phi) * M.armSwingMaxRad;
      applyState(phi, rotL, rotR);
    },
    sync(rig) {
      if (explicitDriven) {
        return;
      }
      if (!rig) return;
      const [, pivY, pivZ] = M.armPivotWorld;
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);

      // Solve exact pivot angle for each arm directly from live hand grip position
      const angL = Math.atan2(gL.z - pivZ, gL.y - pivY);
      const angR = Math.atan2(gR.z - pivZ, gR.y - pivY);
      const rotL = THREE.MathUtils.clamp(angL - gripAng0, -0.36, 0.36);
      const rotR = THREE.MathUtils.clamp(angR - gripAng0, -0.36, 0.36);

      // Solve elliptical pedal phase from live foot positions around pedalEllipseCenter
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const toL = rig.getBoneWorldPosition('toes.L', _vD);
      const ftR = rig.getBoneWorldPosition('foot.R', _vE);
      const toR = rig.getBoneWorldPosition('toes.R', _vF);
      const soleL = _vG.lerpVectors(ftL, toL, 0.45);
      const soleR = _vH.lerpVectors(ftR, toR, 0.45);

      const [, cy, cz] = M.pedalEllipseCenter;
      const ny = (soleL.y - 0.045 - cy - (soleR.y - 0.045 - cy)) / (2 * M.pedalEllipseRy);
      const nz = (soleL.z - cz - (soleR.z - cz)) / (2 * M.pedalEllipseRz);
      const phi = Math.hypot(ny, nz) > 0.05 ? Math.atan2(ny, nz) : lastPhi;

      applyState(phi, rotL, rotR);
    },
  };
}

// ============================================================================
// 3. STEPMILL / STAIR CLIMBER (`stepmillMachine`)
// ============================================================================
function buildStepmillMachine() {
  const M = CARDIO_METRICS.stepmillMachine;
  const group = new THREE.Group();
  group.name = 'TechnogymStepmillMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'StepmillFrame';
  mountGlbLazy(frameGroup, 'cm_stepmill_frame.glb');

  const stepsGroup = new THREE.Group();
  stepsGroup.name = 'StepmillSteps';

  const stepSlots = [];
  for (let i = 0; i < M.stepCount; i++) {
    const slot = new THREE.Group();
    slot.name = `StepmillStep_${i}`;
    mountGlbLazy(slot, 'cm_stepmill_steps.glb');
    stepsGroup.add(slot);
    stepSlots.push(slot);
  }

  group.add(frameGroup, stepsGroup);

  let explicitDriven = false;
  let lastOffset = 0;

  function applyStepOffset(uRaw) {
    const u = ((uRaw % 1) + 1) % 1;
    lastOffset = u;
    const [bx, by, bz] = M.stepBaseWorld;
    const [, py, pz] = M.stepPitch;
    const n = M.stepCount;

    for (let k = 0; k < n; k++) {
      // Smooth continuous downward escalator cycle: s glides from 3 -> 0 then tucks cleanly inside shroud!
      const s = (((k - u) % n) + n) % n;
      const slot = stepSlots[k];
      if (s <= 3.08) {
        slot.visible = true;
        slot.position.set(bx, by + s * py, bz + s * pz);
        // Gently compress riser height on bottom-most retreating step (s < 0.25) so bottom edge stays >= Y=0.05m
        const bottomTuck = s < 0.22 ? THREE.MathUtils.clamp(0.45 + (s / 0.22) * 0.55, 0.45, 1.0) : 1.0;
        slot.scale.set(1, bottomTuck, 1);
      } else {
        // Hidden while wrapping underneath inside closed chassis
        slot.visible = false;
        slot.position.set(bx, by + 3.0 * py, bz + 3.0 * pz);
        slot.scale.set(1, 0.5, 1);
      }
    }
    // Also expose subtle continuous travel on stepsGroup.userData for diagnostics
    stepsGroup.userData.stepOffset = u;
  }
  applyStepOffset(0);

  return {
    group,
    frameGroup,
    stepsGroup,
    stepSlots,
    metrics: M,
    resetExplicit() {
      explicitDriven = false;
    },
    /** Advances the moving stair treads smoothly downward (`u01 in [0, 1)` = 1 full step descent). */
    setStepOffset(u01) {
      explicitDriven = true;
      applyStepOffset(u01);
    },
    sync(rig) {
      if (explicitDriven) {
        return;
      }
      if (!rig) return;
      // Fallback: derive smooth step descent directly from lower stance foot's height along step incline
      const ftL = rig.getBoneWorldPosition('foot.L', _vA);
      const ftR = rig.getBoneWorldPosition('foot.R', _vB);
      const stanceY = Math.min(ftL.y, ftR.y) - 0.065;
      const upperY = M.activeClimbUpperStepWorld[1];
      const u = THREE.MathUtils.clamp((upperY - stanceY) / M.stepPitch[1], 0, 0.999);
      applyStepOffset(Number.isFinite(u) ? u : lastOffset);
    },
  };
}

// ============================================================================
// 4. TREADMILL (`treadmillMachine` — supports real motorized incline elevation!)
// ============================================================================
function buildTreadmillMachine(m) {
  const M = CARDIO_METRICS.treadmillMachine;
  const group = new THREE.Group();
  group.name = 'TechnogymTreadmillMachine';

  // Motorized incline pivot anchored cleanly at rear floor roller (`Z = -0.58 m, Y = 0.000 m`)
  const deckPivot = new THREE.Group();
  deckPivot.name = 'TreadmillDeckPivot';
  deckPivot.position.set(0, 0, M.inclinePivotZ);

  let beltMap = null;
  const frameGroup = new THREE.Group();
  frameGroup.name = 'TreadmillFrame';
  frameGroup.position.set(0, 0, -M.inclinePivotZ);
  mountGlbLazy(frameGroup, 'cm_treadmill_frame.glb', {
    onMounted(clone) {
      // Grab textured running belt map if present so UV offset scrolls seamlessly with slats
      clone.traverse((obj) => {
        if (!obj.isMesh || beltMap) return;
        const matsArr = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of matsArr) {
          if (mat?.map && obj.geometry?.boundingBox) {
            mat.map.wrapS = THREE.RepeatWrapping;
            mat.map.wrapT = THREE.RepeatWrapping;
            beltMap = mat.map;
          }
        }
      });
    },
  });

  // Crisp, subtle commercial moving belt motion markers (10 dark-titanium tread slats + center alignment ticks)
  // resting flush at Y = deckTopY so running/walking motion reads unmistakably at ANY incline angle!
  const beltGroup = new THREE.Group();
  beltGroup.name = 'TreadmillBelt';
  beltGroup.position.set(0, 0, -M.inclinePivotZ);
  const slatMat = new THREE.MeshStandardMaterial({
    color: 0x323946,
    roughness: 0.62,
    metalness: 0.24,
  });
  const slatGeom = new THREE.BoxGeometry(0.46, 0.0022, 0.015);
  const tickGeom = new THREE.BoxGeometry(0.056, 0.0028, 0.016);
  const SLAT_COUNT = 10;
  const BELT_Z_MIN = M.beltMinZ + 0.06;
  const BELT_Z_MAX = M.beltMaxZ - 0.10;
  const BELT_SPAN = BELT_Z_MAX - BELT_Z_MIN;
  const beltSlats = [];

  for (let i = 0; i < SLAT_COUNT; i++) {
    const slat = new THREE.Group();
    slat.name = `BeltSlat_${i}`;
    const bar = new THREE.Mesh(slatGeom, slatMat);
    slat.add(bar);
    if (i % 2 === 0) {
      const tick = new THREE.Mesh(tickGeom, m.technoYellow);
      tick.position.y = 0.0005;
      slat.add(tick);
    }
    beltGroup.add(slat);
    beltSlats.push(slat);
  }

  deckPivot.add(frameGroup, beltGroup);

  // Sturdy commercial front incline lift jack struts grounding the raised front deck cleanly to Y = 0.000 m!
  const inclineJackGroup = new THREE.Group();
  inclineJackGroup.name = 'TreadmillInclineLiftJacks';
  inclineJackGroup.visible = false;
  const jackFootGeom = new THREE.BoxGeometry(0.68, 0.024, 0.14);
  const jackFoot = new THREE.Mesh(jackFootGeom, m.frameDark);
  jackFoot.position.set(0, 0.012, 0.64);
  const jackStrutGeom = new THREE.CylinderGeometry(0.020, 0.024, 1, 14);
  const jackStrutL = new THREE.Mesh(jackStrutGeom, m.chrome);
  const jackStrutR = new THREE.Mesh(jackStrutGeom, m.chrome);
  inclineJackGroup.add(jackFoot, jackStrutL, jackStrutR);

  group.add(deckPivot, inclineJackGroup);

  let explicitDriven = false;
  let lastBeltU = 0;
  let lastFootDiff = null;
  let currentInclineDeg = 0;

  function applyIncline(deg) {
    const clamped = THREE.MathUtils.clamp(deg || 0, 0, 15);
    currentInclineDeg = clamped;
    const rad = clamped * (Math.PI / 180);
    // Negative X rotation lifts front (+Z) end UP while rear rubber feet at Z = -0.380 stay grounded at Y = 0.000!
    deckPivot.position.y = clamped > 0.5 ? -0.0055 * (clamped / 9) : 0;
    deckPivot.rotation.set(-rad, 0, 0);
    if (clamped > 0.5) {
      inclineJackGroup.visible = true;
      const jackZ = 0.64;
      const deckBottomAtJack = (jackZ - M.inclinePivotZ) * Math.sin(rad) + deckPivot.position.y + 0.055;
      orientSegmentMesh(jackStrutL, _vA.set(0.28, 0.018, jackZ), _vB.set(0.28, deckBottomAtJack, jackZ));
      orientSegmentMesh(jackStrutR, _vA.set(-0.28, 0.018, jackZ), _vB.set(-0.28, deckBottomAtJack, jackZ));
    } else {
      inclineJackGroup.visible = false;
    }
  }

  function getDeckSurfaceY(worldZ) {
    const rad = currentInclineDeg * (Math.PI / 180);
    // Exact world Y of a point originally at (0, M.deckTopY, worldZ) rotated by -rad around (0, deckPivot.y, inclinePivotZ)
    return deckPivot.position.y + M.deckTopY * Math.cos(rad) + (worldZ - M.inclinePivotZ) * Math.sin(rad);
  }

  function applyBeltPhase(uRaw) {
    const u = ((uRaw % 1) + 1) % 1;
    lastBeltU = u;
    const ySlat = M.deckTopY - 0.0004;
    for (let i = 0; i < SLAT_COUNT; i++) {
      // Slats move backward (-Z) as phase increases!
      const frac = (((i / SLAT_COUNT) - u) % 1 + 1) % 1;
      beltSlats[i].position.set(0, ySlat, BELT_Z_MIN + frac * BELT_SPAN);
    }
    if (beltMap) {
      beltMap.offset.y = u;
    }
  }
  applyIncline(0);
  applyBeltPhase(0);

  return {
    group,
    deckPivot,
    frameGroup,
    beltGroup,
    beltSlats,
    inclineJackGroup,
    metrics: M,
    getInclineDeg: () => currentInclineDeg,
    getDeckSurfaceY,
    resetExplicit() {
      explicitDriven = false;
      applyIncline(0);
    },
    /** Elevates the treadmill deck smoothly around its rear floor hinge (`deg in [0..15]`). */
    setInclineDeg(deg) {
      applyIncline(deg);
    },
    /** Directly advances belt motion phase (`u01 in [0, 1)` scrolls belt backward -Z). */
    setBeltPhase(u01) {
      explicitDriven = true;
      applyBeltPhase(u01);
    },
    sync(rig) {
      if (explicitDriven) {
        return;
      }
      if (!rig) return;
      // Fallback: integrate stride motion smoothly from stance foot displacement
      const ftL = rig.getBoneWorldPosition('foot.L', _vA);
      const ftR = rig.getBoneWorldPosition('foot.R', _vB);
      const diff = ftL.z - ftR.z;
      if (lastFootDiff !== null) {
        const delta = Math.abs(diff - lastFootDiff);
        if (delta > 1e-4 && delta < 0.35) {
          lastBeltU = (lastBeltU + delta * 0.45) % 1;
        }
      }
      lastFootDiff = diff;
      applyBeltPhase(lastBeltU);
    },
  };
}

// ============================================================================
// 5. SKIERG MACHINE (`skiergMachine`)
// ============================================================================
function buildSkiErgMachine(m) {
  const M = CARDIO_METRICS.skiergMachine;
  const group = new THREE.Group();
  group.name = 'TechnogymSkiErgMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'SkiErgFrame';
  mountGlbLazy(frameGroup, 'cm_skierg_frame.glb');

  const handleL = new THREE.Group();
  handleL.name = 'SkiErgHandleL';
  handleL.position.set(0.24, 1.35, 0.16);
  mountGlbLazy(handleL, 'cm_skierg_handle.glb');

  const handleR = new THREE.Group();
  handleR.name = 'SkiErgHandleR';
  handleR.position.set(-0.24, 1.35, 0.16);
  mountGlbLazy(handleR, 'cm_skierg_handle.glb');

  const cableGeom = new THREE.CylinderGeometry(0.0032, 0.0032, 1, 10);
  const cableL = new THREE.Mesh(cableGeom, m.cable);
  cableL.name = 'SkiErgCableL';
  const cableR = new THREE.Mesh(cableGeom, m.cable);
  cableR.name = 'SkiErgCableR';

  const pulleyAnchorL = new THREE.Vector3(...M.pulleyAnchorL);
  const pulleyAnchorR = new THREE.Vector3(...M.pulleyAnchorR);

  group.add(frameGroup, handleL, handleR, cableL, cableR);

  // Initialize default cables cleanly
  orientSegmentMesh(cableL, _vA.set(0.24, 1.35 + M.handleCordOffsetY, 0.16), pulleyAnchorL);
  orientSegmentMesh(cableR, _vB.set(-0.24, 1.35 + M.handleCordOffsetY, 0.16), pulleyAnchorR);

  return {
    group,
    frameGroup,
    handleL,
    handleR,
    cableL,
    cableR,
    pulleyAnchorL,
    pulleyAnchorR,
    metrics: M,
    sync(rig) {
      if (!rig) return;
      for (const [side, handle, cable, anchor] of [
        ['L', handleL, cableL, pulleyAnchorL],
        ['R', handleR, cableR, pulleyAnchorR],
      ]) {
        const sock = rig.sockets?.[`hand.${side}`];
        if (sock) {
          sock.updateWorldMatrix(true, false);
          sock.getWorldPosition(_vA);
          sock.getWorldQuaternion(_quat);
          handle.position.copy(_vA);
          // Point handle's top cord-eyelet (+Y local) smoothly along live taut cable toward overhead pulley!
          const toPulley = _vB.subVectors(anchor, _vA).normalize();
          handle.quaternion.setFromUnitVectors(_up, toPulley);
          const eyelet = _vC.copy(_vA).addScaledVector(toPulley, M.handleCordOffsetY);
          orientSegmentMesh(cable, eyelet, anchor);
        } else {
          const g = rig.getGripWorldPosition(side, _vA);
          handle.position.copy(g);
          const toPulley = _vB.subVectors(anchor, g).normalize();
          handle.quaternion.setFromUnitVectors(_up, toPulley);
          const eyelet = _vC.copy(g).addScaledVector(toPulley, M.handleCordOffsetY);
          orientSegmentMesh(cable, eyelet, anchor);
        }
      }
    },
  };
}

// ============================================================================
// 6. UPPER BODY ERGOMETER / "HANDS BIKE" (`upperBodyErg`)
// ============================================================================
function buildUpperBodyErg() {
  const M = CARDIO_METRICS.upperBodyErg;
  const group = new THREE.Group();
  group.name = 'TechnogymUpperBodyErg';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'UpperErgFrame';
  mountGlbLazy(frameGroup, 'cm_upper_erg_frame.glb');

  const crankGroup = new THREE.Group();
  crankGroup.name = 'UpperErgCrank';
  crankGroup.position.set(...M.crankCenter);
  mountGlbLazy(crankGroup, 'cm_upper_erg_crank.glb');

  group.add(frameGroup, crankGroup);

  let explicitDriven = false;
  let lastAngle = 0;

  function applyCrankAngle(theta) {
    lastAngle = theta;
    // rotX(-theta) rotates Left (+X) grip from (0, 0, +R) to (0, +R*sin(theta), +R*cos(theta))
    crankGroup.rotation.set(-theta, 0, 0);
  }
  applyCrankAngle(0);

  return {
    group,
    frameGroup,
    crankGroup,
    metrics: M,
    resetExplicit() {
      explicitDriven = false;
    },
    setCrankAngle(thetaRad) {
      explicitDriven = true;
      applyCrankAngle(thetaRad);
    },
    sync(rig) {
      if (explicitDriven) {
        return;
      }
      if (!rig) return;
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const [, cy, cz] = M.crankCenter;

      const dyL = gL.y - cy;
      const dzL = gL.z - cz;
      const dyR = -(gR.y - cy);
      const dzR = -(gR.z - cz);
      const lenL = Math.hypot(dyL, dzL);
      const lenR = Math.hypot(dyR, dzR);

      if (lenL > 0.03 || lenR > 0.03) {
        const sy = (lenL > 0.03 ? dyL / lenL : 0) + (lenR > 0.03 ? dyR / lenR : 0);
        const sz = (lenL > 0.03 ? dzL / lenL : 0) + (lenR > 0.03 ? dzR / lenR : 0);
        if (Math.hypot(sy, sz) > 1e-4) {
          applyCrankAngle(Math.atan2(sy, sz));
          return;
        }
      }
      applyCrankAngle(lastAngle);
    },
  };
}

// ============================================================================
// 7. ROWING ERGOMETER (`rowErgMachine`)
// ============================================================================
function buildRowErgMachine(m) {
  const M = CARDIO_METRICS.rowErgMachine;
  const group = new THREE.Group();
  group.name = 'TechnogymRowErgMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'RowerFrame';
  mountGlbLazy(frameGroup, 'cm_rower_frame.glb');

  const seatGroup = new THREE.Group();
  seatGroup.name = 'RowerSeat';
  mountGlbLazy(seatGroup, 'cm_rower_seat.glb');

  const handleGroup = new THREE.Group();
  handleGroup.name = 'RowerHandle';
  mountGlbLazy(handleGroup, 'cm_rower_handle.glb');

  const liveCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 1, 10), m.cable);
  liveCable.name = 'RowerLiveCable';

  const cableExit = new THREE.Vector3(...M.cableExitWorld);
  group.add(frameGroup, seatGroup, handleGroup, liveCable);

  function getSeatTopY(z) {
    return M.seatRefTopY + M.railSlopeDyDz * (z - M.seatRefZ);
  }

  // Initialize catch resting pose
  seatGroup.position.set(0, getSeatTopY(-0.36), -0.36);
  handleGroup.position.set(0, 0.88, 0.15);
  orientSegmentMesh(liveCable, _vA.set(0, 0.88, 0.17), cableExit);

  return {
    group,
    frameGroup,
    seatGroup,
    handleGroup,
    liveCable,
    cableExit,
    metrics: M,
    getSeatTopY,
    sync(rig) {
      if (!rig) return;
      // 1. Slide seat smoothly along sloped monorail directly underneath rower's pelvis
      const pel = rig.getBoneWorldPosition('pelvis', _vA);
      const seatZ = THREE.MathUtils.clamp(pel.z, M.railMinZ, M.railMaxZ);
      seatGroup.position.set(0, getSeatTopY(seatZ), seatZ);

      // 2. Track ergonomic curved rowing handle dead-center between Left & Right hand grips
      const gL = rig.getGripWorldPosition('L', _vB);
      const gR = rig.getGripWorldPosition('R', _vC);
      const mid = _vD.addVectors(gL, gR).multiplyScalar(0.5);

      const xAxis = _vE.subVectors(gL, gR);
      if (xAxis.lengthSq() < 1e-5) xAxis.set(1, 0, 0);
      else xAxis.normalize();

      const zAxis = _vF.subVectors(cableExit, mid);
      zAxis.addScaledVector(xAxis, -zAxis.dot(xAxis));
      if (zAxis.lengthSq() < 1e-5) zAxis.set(0, 0, 1);
      else zAxis.normalize();

      const yAxis = _vG.crossVectors(zAxis, xAxis).normalize();
      zAxis.crossVectors(xAxis, yAxis).normalize();

      _mat4.makeBasis(xAxis, yAxis, zAxis);
      handleGroup.position.copy(mid);
      handleGroup.quaternion.setFromRotationMatrix(_mat4);

      // 3. Connect live taut rowing cable from front flywheel roller outlet straight into handle center
      const cableAttach = _vH.copy(mid).addScaledVector(zAxis, 0.018);
      orientSegmentMesh(liveCable, cableAttach, cableExit);
    },
  };
}

// ============================================================================
// WAVE 0 EQUIPMENT MODULE FACTORY
// ============================================================================
export function createCardioMachinesModule(mats) {
  const m = resolveMats(mats);
  const group = new THREE.Group();
  group.name = 'CardioMachinesCategory';

  const stationaryBike = buildStationaryBike();
  const ellipticalMachine = buildEllipticalMachine(m);
  const stepmillMachine = buildStepmillMachine();
  const treadmillMachine = buildTreadmillMachine(m);
  const skiergMachine = buildSkiErgMachine(m);
  const upperBodyErg = buildUpperBodyErg();
  const rowErgMachine = buildRowErgMachine(m);

  const byKind = {
    stationaryBike,
    ellipticalMachine,
    stepmillMachine,
    treadmillMachine,
    skiergMachine,
    upperBodyErg,
    rowErgMachine,
  };

  for (const sub of Object.values(byKind)) {
    sub.group.visible = false;
    group.add(sub.group);
  }

  return {
    id: 'cardioMachines',
    group,
    kinds: Object.keys(byKind),
    handles: {
      stationaryBike,
      ellipticalMachine,
      stepmillMachine,
      treadmillMachine,
      skiergMachine,
      upperBodyErg,
      rowErgMachine,
      cardioMetrics: CARDIO_METRICS,
    },

    setActive(kind) {
      let activeSub = null;
      for (const [k, sub] of Object.entries(byKind)) {
        const show = k === kind;
        sub.group.visible = show;
        if (typeof sub.resetExplicit === 'function') {
          sub.resetExplicit();
        }
        if (show) activeSub = sub.group;
      }
      group.visible = Boolean(activeSub);
      return activeSub;
    },

    sync(rig, kind) {
      const sub = byKind[kind];
      if (sub && typeof sub.sync === 'function') {
        sub.sync(rig);
      }
    },

    getColliders(kind) {
      // Honest frame-obstacle colliders (console/column/housing boxes) keeping intentional
      // grip, pedal, step, belt, and seated saddle contacts free of false positives.
      if (kind === 'stationaryBike') {
        return {
          boxes: [
            {
              name: 'bikeConsoleColumn',
              min: new THREE.Vector3(-0.14, 0.40, 0.34),
              max: new THREE.Vector3(0.14, 1.30, 0.56),
              checkKeys: ['head', 'neck', 'chest', 'midTorso', 'kneeL', 'kneeR', 'shinL', 'shinR'],
            },
          ],
          capsules: [],
        };
      }
      if (kind === 'ellipticalMachine') {
        return {
          boxes: [
            {
              name: 'ellipticalConsoleMast',
              min: new THREE.Vector3(-0.15, 0.35, 0.68),
              max: new THREE.Vector3(0.15, 1.65, 0.96),
              checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'kneeL', 'kneeR'],
            },
          ],
          capsules: [],
        };
      }
      if (kind === 'stepmillMachine') {
        return {
          boxes: [
            {
              name: 'stepmillConsole',
              min: new THREE.Vector3(-0.20, 1.30, 0.34),
              max: new THREE.Vector3(0.20, 1.88, 0.62),
              checkKeys: ['head', 'neck', 'chest', 'midTorso'],
            },
          ],
          capsules: [],
        };
      }
      if (kind === 'treadmillMachine') {
        const incDeg = treadmillMachine.getInclineDeg();
        const incRad = incDeg * (Math.PI / 180);
        const consoleLiftY = Math.sin(incRad) * (0.78 - CARDIO_METRICS.treadmillMachine.inclinePivotZ);
        return {
          boxes: [
            {
              name: 'treadmillConsole',
              min: new THREE.Vector3(-0.36, 0.88 + consoleLiftY, 0.64),
              max: new THREE.Vector3(0.36, 1.24 + consoleLiftY, 0.96),
              checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'kneeL', 'kneeR'],
            },
          ],
          capsules: [],
          audit(body, check, { boxes, capsuleBoxClearance }) {
            for (const box of boxes) {
              for (const k of box.checkKeys) {
                if (body[k]) check(`${body[k].name} vs ${box.name}`, capsuleBoxClearance(body[k], box));
              }
            }
            // Feet must stay on/above running belt deck (supports both flat 0° and motorized incline!)
            for (const k of ['footL', 'footR']) {
              const cap = body[k];
              const footZ = (cap.a.z + cap.b.z) * 0.5;
              const deckY = treadmillMachine.getDeckSurfaceY(footZ);
              const lowY = Math.min(cap.a.y, cap.b.y) - 0.018;
              check(`${cap.name} vs treadmillDeck`, lowY - deckY);
            }
          },
        };
      }
      if (kind === 'skiergMachine') {
        return {
          boxes: [
            {
              name: 'skiergTower',
              min: new THREE.Vector3(-0.22, 0.05, 0.50),
              max: new THREE.Vector3(0.22, 2.15, 0.94),
              checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'kneeL', 'kneeR', 'footL', 'footR'],
            },
          ],
          capsules: [],
        };
      }
      if (kind === 'upperBodyErg') {
        return {
          boxes: [
            {
              name: 'upperErgConsole',
              min: new THREE.Vector3(-0.18, 1.14, 0.34),
              max: new THREE.Vector3(0.18, 1.44, 0.68),
              checkKeys: ['head', 'neck', 'chest'],
            },
          ],
          capsules: [],
        };
      }
      if (kind === 'rowErgMachine') {
        return {
          boxes: [
            {
              name: 'rowerFlywheel',
              min: new THREE.Vector3(-0.22, 0.45, 0.68),
              max: new THREE.Vector3(0.22, 1.15, 1.20),
              checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis'],
            },
          ],
          capsules: [],
        };
      }
      return { boxes: [], capsules: [] };
    },

    getPhysicsProfile(kind) {
      if (kind === 'treadmillMachine') {
        const incDeg = treadmillMachine.getInclineDeg();
        if (incDeg > 0.5) {
          const rad = incDeg * (Math.PI / 180);
          return {
            supportPlane: {
              type: 'inclined',
              origin: [0, treadmillMachine.getDeckSurfaceY(0), 0],
              normal: [0, Math.cos(rad), -Math.sin(rad)],
              bodyKeys: ['footL', 'footR'],
              margin: 0.022,
              pushPad: 0.002,
            },
          };
        }
        return {
          supportPlane: {
            type: 'flat',
            topY: CARDIO_METRICS.treadmillMachine.deckTopY,
            bodyKeys: ['footL', 'footR'],
            margin: 0.02,
            pushPad: 0.002,
          },
        };
      }
      return null;
    },

    getAuditMeta(kind) {
      if (kind === 'stationaryBike') {
        return {
          groundedParts: ['BikeFrame'],
          cushionMeshes: ['BikeFrame::mat_16'],
          gripParts: ['BikeFrame::mat_17', 'BikeFrame::mat_10', 'BikeFrame::mat_13'],
          footplateParts: ['BikePedalL', 'BikePedalR'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['BikeFrame::mat_17'], maxDistMm: 20, label: 'left handlebar grip' },
            { body: 'hand.R', targetParts: ['BikeFrame::mat_17'], maxDistMm: 20, label: 'right handlebar grip' },
            { body: 'pelvis', targetParts: ['BikeFrame::mat_16'], maxDistMm: 26, label: 'bike saddle cushion' },
            { body: 'foot.L', targetParts: ['BikePedalL'], maxDistMm: 24, label: 'left orbiting pedal' },
            { body: 'foot.R', targetParts: ['BikePedalR'], maxDistMm: 24, label: 'right orbiting pedal' },
          ],
          movingParts: [
            { name: 'BikeCrank', ref: stationaryBike.crankGroup, expectedAxis: 'rot', minDelta: 0.08 },
            { name: 'BikePedalL', ref: stationaryBike.pedalL, expectedAxis: 'pos', minDelta: 0.05 },
            { name: 'BikePedalR', ref: stationaryBike.pedalR, expectedAxis: 'pos', minDelta: 0.05 },
          ],
        };
      }
      if (kind === 'ellipticalMachine') {
        return {
          groundedParts: ['EllipticalFrame'],
          gripParts: ['EllipticalArmL::mat_9', 'EllipticalArmR::mat_9'],
          footplateParts: ['EllipticalPedalL', 'EllipticalPedalR'],
          nonBlockingParts: [
            'EllipticalLinkBackL',
            'EllipticalLinkBackR',
            'EllipticalLinkFrontL',
            'EllipticalLinkFrontR',
          ],
          contactTargets: [
            { body: 'hand.L', targetParts: ['EllipticalArmL::mat_9'], maxDistMm: 20, label: 'left moving arm grip' },
            { body: 'hand.R', targetParts: ['EllipticalArmR::mat_9'], maxDistMm: 20, label: 'right moving arm grip' },
            { body: 'foot.L', targetParts: ['EllipticalPedalL'], maxDistMm: 22, label: 'left orbiting footplate' },
            { body: 'foot.R', targetParts: ['EllipticalPedalR'], maxDistMm: 22, label: 'right orbiting footplate' },
          ],
          movingParts: [
            { name: 'EllipticalArmL', ref: ellipticalMachine.armL, expectedAxis: 'rot', minDelta: 0.04 },
            { name: 'EllipticalArmR', ref: ellipticalMachine.armR, expectedAxis: 'rot', minDelta: 0.04 },
            { name: 'EllipticalPedalL', ref: ellipticalMachine.pedalL, expectedAxis: 'pos', minDelta: 0.05 },
            { name: 'EllipticalPedalR', ref: ellipticalMachine.pedalR, expectedAxis: 'pos', minDelta: 0.05 },
          ],
        };
      }
      if (kind === 'stepmillMachine') {
        return {
          groundedParts: ['StepmillFrame'],
          gripParts: ['StepmillFrame::mat_10', 'StepmillFrame::mat_7'],
          footplateParts: ['StepmillSteps', 'StepmillStep_0', 'StepmillStep_1', 'StepmillStep_2', 'StepmillStep_3'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['StepmillFrame::mat_10'], maxDistMm: 22, label: 'left stepmill handrail' },
            { body: 'hand.R', targetParts: ['StepmillFrame::mat_10'], maxDistMm: 22, label: 'right stepmill handrail' },
            { body: 'foot.L', targetParts: ['StepmillStep_0', 'StepmillStep_1', 'StepmillStep_2', 'StepmillStep_3'], maxDistMm: 26, phases: [0.0, 0.25, 0.5], label: 'left stance foot on step' },
            { body: 'foot.R', targetParts: ['StepmillStep_0', 'StepmillStep_1', 'StepmillStep_2', 'StepmillStep_3'], maxDistMm: 26, phases: [0.0, 0.5, 0.75], label: 'right stance foot on step' },
          ],
          movingParts: [
            { name: 'StepmillStep_1', ref: stepmillMachine.stepSlots[1], expectedAxis: 'pos', minDelta: 0.03 },
            { name: 'StepmillStep_2', ref: stepmillMachine.stepSlots[2], expectedAxis: 'pos', minDelta: 0.03 },
          ],
        };
      }
      if (kind === 'treadmillMachine') {
        const slatNames = treadmillMachine.beltSlats.map((s) => s.name);
        return {
          groundedParts: ['TreadmillFrame'],
          footplateParts: ['TreadmillBelt', 'TreadmillFrame::mat_9', ...slatNames],
          nonBlockingParts: ['TreadmillBelt', ...slatNames],
          contactTargets: [
            { body: 'foot.L', targetParts: ['TreadmillBelt', 'TreadmillFrame::mat_9', ...slatNames], maxDistMm: 24, phases: [0.0, 0.25, 0.5], label: 'left stance foot on belt' },
            { body: 'foot.R', targetParts: ['TreadmillBelt', 'TreadmillFrame::mat_9', ...slatNames], maxDistMm: 24, phases: [0.0, 0.5, 0.75], label: 'right stance foot on belt' },
          ],
          movingParts: [
            { name: 'BeltSlat_0', ref: treadmillMachine.beltSlats[0], expectedAxis: 'pos', minDelta: 0.02 },
          ],
        };
      }
      if (kind === 'skiergMachine') {
        return {
          groundedParts: ['SkiErgFrame'],
          gripParts: ['SkiErgHandleL', 'SkiErgHandleR'],
          nonBlockingParts: ['SkiErgCableL', 'SkiErgCableR'],
          noCollisionParts: ['SkiErgCableL', 'SkiErgCableR'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['SkiErgHandleL'], maxDistMm: 18, label: 'left SkiErg handle' },
            { body: 'hand.R', targetParts: ['SkiErgHandleR'], maxDistMm: 18, label: 'right SkiErg handle' },
          ],
          movingParts: [
            { name: 'SkiErgHandleL', ref: skiergMachine.handleL, expectedAxis: 'pos', minDelta: 0.08 },
            { name: 'SkiErgHandleR', ref: skiergMachine.handleR, expectedAxis: 'pos', minDelta: 0.08 },
          ],
        };
      }
      if (kind === 'upperBodyErg') {
        return {
          groundedParts: ['UpperErgFrame'],
          cushionMeshes: ['UpperErgFrame::mat_6'],
          gripParts: ['UpperErgCrank::mat_11', 'UpperErgCrank::mat_4'],
          footplateParts: ['UpperErgFrame::mat_0'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['UpperErgCrank::mat_11'], maxDistMm: 20, label: 'left revolving crank grip' },
            { body: 'hand.R', targetParts: ['UpperErgCrank::mat_11'], maxDistMm: 20, label: 'right revolving crank grip' },
            { body: 'pelvis', targetParts: ['UpperErgFrame::mat_6'], maxDistMm: 25, label: 'UBE seat cushion' },
            { body: 'foot.L', targetParts: ['UpperErgFrame::mat_0'], maxDistMm: 24, label: 'left angled UBE footrest' },
            { body: 'foot.R', targetParts: ['UpperErgFrame::mat_0'], maxDistMm: 24, label: 'right angled UBE footrest' },
          ],
          movingParts: [
            { name: 'UpperErgCrank', ref: upperBodyErg.crankGroup, expectedAxis: 'rot', minDelta: 0.08 },
          ],
        };
      }
      if (kind === 'rowErgMachine') {
        return {
          groundedParts: ['RowerFrame'],
          cushionMeshes: ['RowerSeat'],
          gripParts: ['RowerHandle'],
          footplateParts: ['RowerFrame::mat_1'],
          nonBlockingParts: ['RowerLiveCable'],
          noCollisionParts: ['RowerLiveCable'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['RowerHandle'], maxDistMm: 20, label: 'left hand on rower bar' },
            { body: 'hand.R', targetParts: ['RowerHandle'], maxDistMm: 20, label: 'right hand on rower bar' },
            { body: 'pelvis', targetParts: ['RowerSeat'], maxDistMm: 24, label: 'sliding rower seat' },
            { body: 'foot.L', targetParts: ['RowerFrame::mat_1'], maxDistMm: 24, label: 'left angled footstretcher' },
            { body: 'foot.R', targetParts: ['RowerFrame::mat_1'], maxDistMm: 24, label: 'right angled footstretcher' },
          ],
          movingParts: [
            { name: 'RowerSeat', ref: rowErgMachine.seatGroup, expectedAxis: 'pos', minDelta: 0.06 },
            { name: 'RowerHandle', ref: rowErgMachine.handleGroup, expectedAxis: 'pos', minDelta: 0.08 },
          ],
        };
      }
      return null;
    },
  };
}
