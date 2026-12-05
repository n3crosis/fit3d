import * as THREE from 'three';
import { mountGlbInto, orientSegmentMesh, createConnectorMaterials } from '../equipmentLoader.js';

/**
 * Pulleys & Cable Systems Category — Official Technogym Drive GLBs with Live Moving Parts!
 *
 * Mounts processed Drive assets from `public/models/equipment/`:
 *   - `lat_pulldown_machine.glb` + moving `lat_pulldown_bar.glb` (Technogym Artis Lat Machine)
 *   - `cable_tower.glb`          + moving `cable_carriage.glb`   (Technogym Adjustable Pulley Tower)
 *   - `dual_pulley.glb`          + twin moving `cable_carriage.glb`s (Technogym Dual Adjustable Pulley)
 *   - `pulley_row_machine.glb`                                   (Technogym Selection 900 Seated Row)
 *
 * Exports:
 *   - `buildLatPulldownStation(mats)`
 *   - `buildCableSystems(mats)`
 *   - `buildRopeAndAnkleCables(mats)`
 *   - `syncPulleys(ctx, rig, kind)`
 *
 * Safe in both browser (async GLB mounting via `mountGlbInto`) and headless Node.js (`audit_collisions.mjs`).
 */

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

// Calibrated geometry coordinates emitted by `scripts/build_eq_pulleys.mjs`
const LAT_OVERHEAD_ANCHOR = [0, 2.1487, 0.0685];
const LAT_BAR_SWIVEL_OFFSET_Y = 0.104;

const TOWER_CARRIAGE_Z_OFFSET = 0.2147; // distance from chrome rail (Z=0) to carriage pulley wheel exit
const TOWER_CARRIAGE_MIN_Y = 0.17;
const TOWER_CARRIAGE_MAX_Y = 1.98;
const TOWER_TOP_REDIRECT = [0, 2.216, 0.047];
const TOWER_HEIGHT = 2.2813;

const DAP_FRAME_Z = -0.46; // places DAP twin chrome rails cleanly behind cableFly athlete
const DAP_RAIL_X = 0.9167;
const DAP_CARRIAGE_MIN_Y = 0.20;
const DAP_CARRIAGE_MAX_Y = 2.02;
const DAP_TOP_REDIRECT_Y = 2.20;

const ROW_PULLEY_ANCHOR = [0, 0.493, 1.128];

function resolveMats(mats) {
  const fallback = createConnectorMaterials();
  const src = mats || fallback;
  return {
    cable: src.cable || fallback.cable,
    rope: src.rope || src.grip || fallback.rope,
    grip: src.grip || src.rope || fallback.rope,
    frame: src.frame || src.frameDark || fallback.frameDark,
    frameDark: src.frameDark || src.frame || fallback.frameDark,
    chrome: src.chrome || fallback.chrome,
    pad: src.pad || fallback.pad,
    technoYellow: src.technoYellow || fallback.technoYellow,
  };
}

function addCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addTorus(parent, radius, tube, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, rSegs = 8, tSegs = 20) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, rSegs, tSegs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * 1. Grounded Technogym Artis Lat Pulldown Station
 *    Mounts `lat_pulldown_machine.glb` + moving angled `lat_pulldown_bar.glb` + dynamic `liveCable`.
 *    Built-in seat top sits strictly at Y = 0.460 m under athlete pelvis; thigh rollers clear thighs;
 *    overhead pulley outlet sits dead-vertical at (0, 2.1487, 0.0685).
 */
export function buildLatPulldownStation(mats) {
  const m = resolveMats(mats);
  const group = new THREE.Group();
  group.name = 'TechnogymLatPulldownStation';

  const machineGroup = new THREE.Group();
  machineGroup.name = 'TechnogymLatPulldownMachine';
  mountGlbInto(machineGroup, 'lat_pulldown_machine.glb');

  const latBar = new THREE.Group();
  latBar.name = 'TechnogymLatPulldownBar';
  latBar.position.set(0, 1.60, 0.055);
  mountGlbInto(latBar, 'lat_pulldown_bar.glb');

  const liveCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 1, 10), m.cable);
  liveCable.name = 'LatPulldownLiveCable';

  const anchorPos = new THREE.Vector3(...LAT_OVERHEAD_ANCHOR);
  group.add(machineGroup, latBar, liveCable);

  return { group, machineGroup, latBar, liveCable, anchorPos };
}

/**
 * Helper: Grounded Technogym Single Adjustable Pulley Tower (`cable_tower.glb` + moving `cable_carriage.glb`).
 * Local origin sits at floor (Y = 0) directly beneath the front chrome rail (Z = 0); +Z faces athlete.
 */
function buildSingleCableTower(m) {
  const group = new THREE.Group();
  group.name = 'TechnogymCableTower';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'CableTowerFrame';
  mountGlbInto(frameGroup, 'cable_tower.glb');

  // Moving sliding Technogym pulley carriage (extracted `cable_carriage.glb` centered at its pulley outlet (0,0,0),
  // with its rail clamp extending to Z = -0.2147 so placing carriage at Z = +0.2147 locks clamp onto chrome rail Z = 0!)
  const carriage = new THREE.Group();
  carriage.name = 'CableTowerCarriage';
  carriage.position.set(0, 1.40, TOWER_CARRIAGE_Z_OFFSET);
  mountGlbInto(carriage, 'cable_carriage.glb');

  // Vertical feed cable from tower top redirect pulley straight into moving carriage pulley housing
  const frontCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);
  frontCable.name = 'CableTowerFeedCable';

  group.add(frameGroup, carriage, frontCable);

  const topRedirect = new THREE.Vector3(...TOWER_TOP_REDIRECT);
  const carriageTop = new THREE.Vector3();

  return {
    group,
    frameGroup,
    carriage,
    frontCable,
    footplate: null,
    height: TOWER_HEIGHT,
    /**
     * Grounds tower behind world `anchor` facing `yaw` so the moving carriage pulley wheel exit
     * lands EXACTLY at `anchor`, and slides the carriage vertically along the chrome rail to `anchor.y`.
     */
    syncToAnchor(anchor, yaw) {
      group.position.set(
        anchor.x - Math.sin(yaw) * TOWER_CARRIAGE_Z_OFFSET,
        0,
        anchor.z - Math.cos(yaw) * TOWER_CARRIAGE_Z_OFFSET
      );
      group.rotation.set(0, yaw, 0);

      const cy = THREE.MathUtils.clamp(anchor.y, TOWER_CARRIAGE_MIN_Y, TOWER_CARRIAGE_MAX_Y);
      carriage.position.set(0, cy, TOWER_CARRIAGE_Z_OFFSET);

      carriageTop.set(0, cy + 0.055, TOWER_CARRIAGE_Z_OFFSET - 0.085);
      orientSegmentMesh(frontCable, carriageTop, topRedirect);
    },
  };
}

/**
 * 2. Complete Commercial Cable Systems:
 *    - `mainTower`:      Single Adjustable Pulley (`cable_tower.glb` + sliding `cable_carriage.glb`)
 *    - `rowMachine`:     Seated Cable Row (`pulley_row_machine.glb` + calibrated `pulleyAnchor`)
 *    - `dualGroup`:      Dual Adjustable Pulley (`dual_pulley.glb` + twin sliding/swiveling `cable_carriage.glb`s + D-handles + cables)
 *    - `singleBarGroup`: Moving chrome/grip cable bar (`handleShaft`, `gripL`, `gripR`, `swivel`) + live taut `singleCable`
 */
export function buildCableSystems(mats) {
  const m = resolveMats(mats);
  const cableGeom = new THREE.CylinderGeometry(0.0030, 0.0030, 1, 10);
  const barGeom = new THREE.CylinderGeometry(0.0142, 0.0142, 1, 20);

  // A. Moving Single-Bar Cable Attachment (Seated Cable Row & Straight-Bar Triceps Pushdown)
  const singleBarGroup = new THREE.Group();
  singleBarGroup.name = 'TechnogymCableBarSystem';
  const handleShaft = new THREE.Mesh(barGeom, m.chrome);
  const gripL = new THREE.Group();
  const gripR = new THREE.Group();
  for (const g of [gripL, gripR]) {
    addCyl(g, 0.0145, 0.0145, 0.13, m.grip, 0, 0, 0, 0, 0, 0, 20);
    addCyl(g, 0.0158, 0.0158, 0.008, m.technoYellow, 0, 0.070, 0, 0, 0, 0, 18);
    addCyl(g, 0.0158, 0.0158, 0.008, m.technoYellow, 0, -0.070, 0, 0, 0, 0, 18);
  }
  const swivel = new THREE.Group();
  addCyl(swivel, 0.019, 0.019, 0.032, m.frame, 0, 0, 0, 0, 0, Math.PI / 2, 18);
  addTorus(swivel, 0.018, 0.004, m.technoYellow, 0, 0, 0, 0, 0, 0, 8, 18);
  const singleCable = new THREE.Mesh(cableGeom, m.cable);
  singleBarGroup.add(handleShaft, gripL, gripR, swivel, singleCable);

  // B. Grounded Technogym Dual Adjustable Pulley (Cable Incline Fly / Cable Low-to-High Fly)
  const dualGroup = new THREE.Group();
  dualGroup.name = 'TechnogymDualPulleySystem';

  const dapFrame = new THREE.Group();
  dapFrame.name = 'DualPulleyFrame';
  dapFrame.position.set(0, 0, DAP_FRAME_Z);
  mountGlbInto(dapFrame, 'dual_pulley.glb');

  // Twin moving sliding & swiveling pulley carriages mounted directly on DAP's left & right chrome rails
  const makeDapCarriage = (name, railX) => {
    const railPivot = new THREE.Group();
    railPivot.name = name;
    railPivot.position.set(railX, 1.72, DAP_FRAME_Z);
    // Mount `cable_carriage.glb` forward by TOWER_CARRIAGE_Z_OFFSET so its clamp locks strictly onto railPivot!
    mountGlbInto(railPivot, 'cable_carriage.glb', {
      position: [0, 0, TOWER_CARRIAGE_Z_OFFSET],
      scale: 1.04,
    });
    return railPivot;
  };
  const carriageL = makeDapCarriage('DualPulleyCarriage.L', DAP_RAIL_X);
  const carriageR = makeDapCarriage('DualPulleyCarriage.R', -DAP_RAIL_X);

  const feedCableL = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);
  const feedCableR = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);

  // Ergonomic cable D-handles
  const makeDHandle = (name) => {
    const h = new THREE.Group();
    h.name = name;
    addCyl(h, 0.0145, 0.0145, 0.125, m.grip, 0, 0, 0, 0, 0, Math.PI / 2, 20);
    addCyl(h, 0.0156, 0.0156, 0.007, m.technoYellow, 0.066, 0, 0, 0, 0, Math.PI / 2, 16);
    addCyl(h, 0.0156, 0.0156, 0.007, m.technoYellow, -0.066, 0, 0, 0, 0, Math.PI / 2, 16);
    // Triangular nylon strap arms converging to chrome D-ring
    addCyl(h, 0.0045, 0.0045, 0.088, m.rope, 0.036, 0, -0.028, Math.PI / 2, 0, -0.62, 10);
    addCyl(h, 0.0045, 0.0045, 0.088, m.rope, -0.036, 0, -0.028, Math.PI / 2, 0, 0.62, 10);
    addTorus(h, 0.016, 0.0035, m.chrome, 0, 0, -0.062, Math.PI / 2, 0, 0, 8, 18);
    return h;
  };
  const dHandleL = makeDHandle('CableDHandle.L');
  const dHandleR = makeDHandle('CableDHandle.R');
  const cableL = new THREE.Mesh(cableGeom, m.cable);
  const cableR = new THREE.Mesh(cableGeom, m.cable);

  dualGroup.add(
    dapFrame,
    carriageL,
    carriageR,
    feedCableL,
    feedCableR,
    dHandleL,
    dHandleR,
    cableL,
    cableR
  );

  const anchorL = new THREE.Vector3();
  const anchorR = new THREE.Vector3();
  const feedTopL = new THREE.Vector3(DAP_RAIL_X, DAP_TOP_REDIRECT_Y, DAP_FRAME_Z + 0.04);
  const feedTopR = new THREE.Vector3(-DAP_RAIL_X, DAP_TOP_REDIRECT_Y, DAP_FRAME_Z + 0.04);
  const feedBotL = new THREE.Vector3();
  const feedBotR = new THREE.Vector3();

  /**
   * Slides both DAP pulley carriages to `pulleyY`, swivels each pulley fork cleanly toward
   * the corresponding hand target (`targetL`, `targetR`), updates vertical feed cables,
   * and returns the exact world coordinates of the left & right pulley wheel outlets!
   */
  function syncDualCarriages(pulleyY, targetL = null, targetR = null) {
    const cy = THREE.MathUtils.clamp(pulleyY, DAP_CARRIAGE_MIN_Y, DAP_CARRIAGE_MAX_Y);
    const yawL = targetL
      ? THREE.MathUtils.clamp(Math.atan2(targetL.x - DAP_RAIL_X, targetL.z - DAP_FRAME_Z), -0.62, 0.20)
      : -0.34;
    const yawR = targetR
      ? THREE.MathUtils.clamp(Math.atan2(targetR.x + DAP_RAIL_X, targetR.z - DAP_FRAME_Z), -0.20, 0.62)
      : 0.34;

    carriageL.position.set(DAP_RAIL_X, cy, DAP_FRAME_Z);
    carriageL.rotation.set(0, yawL, 0);
    carriageR.position.set(-DAP_RAIL_X, cy, DAP_FRAME_Z);
    carriageR.rotation.set(0, yawR, 0);

    // Exact world-space cable outlet of each swiveling pulley wheel
    anchorL.set(
      DAP_RAIL_X + Math.sin(yawL) * TOWER_CARRIAGE_Z_OFFSET,
      cy,
      DAP_FRAME_Z + Math.cos(yawL) * TOWER_CARRIAGE_Z_OFFSET
    );
    anchorR.set(
      -DAP_RAIL_X + Math.sin(yawR) * TOWER_CARRIAGE_Z_OFFSET,
      cy,
      DAP_FRAME_Z + Math.cos(yawR) * TOWER_CARRIAGE_Z_OFFSET
    );

    feedBotL.set(DAP_RAIL_X, cy + 0.06, DAP_FRAME_Z + 0.04);
    feedBotR.set(-DAP_RAIL_X, cy + 0.06, DAP_FRAME_Z + 0.04);
    orientSegmentMesh(feedCableL, feedBotL, feedTopL);
    orientSegmentMesh(feedCableR, feedBotR, feedTopR);

    return { anchorL, anchorR };
  }

  // C. Grounded Technogym Single Adjustable Pulley Tower (Pushdowns, Overhead Rope, Crunch, Ankle Cables)
  const mainTower = buildSingleCableTower(m);

  // D. Grounded Technogym Selection 900 Seated Cable Row Machine (Dedicated Row Station!)
  const rowMachineGroup = new THREE.Group();
  rowMachineGroup.name = 'TechnogymSelectionRowMachine';
  mountGlbInto(rowMachineGroup, 'pulley_row_machine.glb');
  const rowMachine = {
    group: rowMachineGroup,
    pulleyAnchor: new THREE.Vector3(...ROW_PULLEY_ANCHOR),
  };

  return {
    singleBarGroup,
    handleShaft,
    gripL,
    gripR,
    swivel,
    singleCable,
    dualGroup,
    dapFrame,
    carriageL,
    carriageR,
    feedCableL,
    feedCableR,
    dHandleL,
    dHandleR,
    cableL,
    cableR,
    syncDualCarriages,
    mainTower,
    rowMachine,
  };
}

/**
 * 3. Dynamic Braided Dual-Tail Triceps Rope & Cable Ankle Cuff
 */
export function buildRopeAndAnkleCables(mats) {
  const m = resolveMats(mats);
  const cableGeom = new THREE.CylinderGeometry(0.0030, 0.0030, 1, 10);
  const ropeGeom = new THREE.CylinderGeometry(0.0132, 0.0132, 1, 16);

  // A. Dual-Tail Braided Triceps Rope (Rope Pushdown / Overhead Rope Extension / Cable Crunch)
  const ropeGroup = new THREE.Group();
  ropeGroup.name = 'TechnogymTricepsRope';
  const tailL = new THREE.Mesh(ropeGeom, m.rope);
  const tailR = new THREE.Mesh(ropeGeom, m.rope);
  const makeKnob = () => {
    const k = new THREE.Group();
    addCyl(k, 0.024, 0.021, 0.044, m.frameDark, 0, 0, 0, 0, 0, 0, 18);
    addCyl(k, 0.025, 0.025, 0.008, m.technoYellow, 0, 0.014, 0, 0, 0, 0, 18);
    return k;
  };
  const knobL = makeKnob();
  const knobR = makeKnob();
  const junction = new THREE.Group();
  addCyl(junction, 0.020, 0.018, 0.036, m.chrome, 0, 0, 0, 0, 0, 0, 18);
  addTorus(junction, 0.019, 0.004, m.technoYellow, 0, 0.022, 0, 0, 0, 0, 8, 18);
  const ropeCable = new THREE.Mesh(cableGeom, m.cable);
  ropeGroup.add(tailL, tailR, knobL, knobR, junction, ropeCable);

  // B. Cable Ankle Cuff (Cable Hip Adduction / Cable Hip Abduction)
  const ankleGroup = new THREE.Group();
  ankleGroup.name = 'TechnogymAnkleCuff';
  const cuff = new THREE.Group();
  addCyl(cuff, 0.052, 0.050, 0.068, m.pad, 0, 0, 0, 0, 0, 0, 22);
  addCyl(cuff, 0.0535, 0.0535, 0.010, m.technoYellow, 0, 0.018, 0, 0, 0, 0, 22);
  addTorus(cuff, 0.016, 0.0038, m.chrome, -0.056, 0, 0, 0, Math.PI / 2, 0, 8, 18);
  const ankleCable = new THREE.Mesh(cableGeom, m.cable);
  ankleGroup.add(cuff, ankleCable);

  return {
    ropeGroup,
    tailL,
    tailR,
    knobL,
    knobR,
    junction,
    ropeCable,
    ankleGroup,
    cuff,
    ankleCable,
  };
}

/**
 * 4. Synchronizes ALL moving pulley parts (lat bar, sliding carriages, swivels, handles, ropes,
 *    ankle cuff, and live taut steel cables) directly to the solved anatomical pose!
 *
 * `ctx` expects `{ latPulldownStation, cables, ropeAnkle, powerRig? }` (i.e. `GymEquipmentManager`).
 */
export function syncPulleys(ctx, rig, kind) {
  if (!ctx || !rig) return;

  if (kind === 'cablePulldown') {
    const station = ctx.latPulldownStation;
    if (!station) return;

    // Prefer HalfPhysicsSolver-adjusted barbell position if present; fallback to live grip midpoint
    let bp = ctx.powerRig?.barbell?.position;
    if (!bp) {
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      bp = _vC.addVectors(gL, gR).multiplyScalar(0.5);
    }

    if (station.latBar) {
      // Lift angled lat bar +3.2 cm so hands seat dead-center on the downward-angled outer grip slopes
      station.latBar.position.set(bp.x, bp.y + 0.032, bp.z);
    }
    const barSwivel = _vD.set(bp.x, bp.y + 0.032 + LAT_BAR_SWIVEL_OFFSET_Y, bp.z);
    orientSegmentMesh(station.liveCable, barSwivel, station.anchorPos);
    return;
  }

  if (kind === 'cableRow' || kind === 'cablePushdown') {
    const cables = ctx.cables;
    if (!cables) return;

    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);

    const span = Math.max(0.24, gL.distanceTo(gR) + 0.16);
    const axis = _vD.subVectors(gL, gR).normalize();
    const endA = _vE.copy(mid).addScaledVector(axis, span * 0.5);
    const endB = new THREE.Vector3().copy(mid).addScaledVector(axis, -span * 0.5);
    orientSegmentMesh(cables.handleShaft, endA, endB);

    cables.gripL.position.copy(gL);
    cables.gripL.quaternion.setFromUnitVectors(_up, axis);
    cables.gripR.position.copy(gR);
    cables.gripR.quaternion.setFromUnitVectors(_up, axis);
    cables.swivel.position.copy(mid);

    if (kind === 'cableRow') {
      // Dedicated Technogym Selection 900 Seated Cable Row station: live cable runs straight into real low pulley wheel!
      const anchor = cables.rowMachine.pulleyAnchor;
      orientSegmentMesh(cables.singleCable, mid, anchor);
    } else {
      // Standing Triceps Pushdown on Single Adjustable Pulley Tower
      const anchor = _vE.set(0, 1.88, 0.72);
      cables.mainTower.syncToAnchor(anchor, Math.PI);
      orientSegmentMesh(cables.singleCable, mid, anchor);
    }
    return;
  }

  if (kind === 'cableFly') {
    const cables = ctx.cables;
    if (!cables) return;

    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const avgY = (gL.y + gR.y) * 0.5;
    const avgAbsX = (Math.abs(gL.x) + Math.abs(gR.x)) * 0.5;

    // Robust phase-invariant discrimination between High/Incline Cable Fly (0171 -> pulleyY = 1.72)
    // and Low-to-High Cable Fly (0179 -> pulleyY = 0.36) so DAP carriages NEVER jump mid-rep!
    //   - Low-to-High (0179): wide arms are LOW (y~1.07, |x|~0.54), narrow hands are HIGH (y~1.40, |x|~0.21) -> score > 0
    //   - High/Incline (0171): wide arms are HIGH (y~1.38, |x|~0.56), narrow hands are LOW (y~1.09, |x|~0.20) -> score < 0
    const score = (avgY - 1.235) * (0.39 - avgAbsX);
    let pulleyY = cables.dualGroup.userData.lastPulleyY ?? (avgY < 1.18 ? 0.36 : 1.72);
    if (score > 0.004) {
      pulleyY = 0.36;
    } else if (score < -0.004) {
      pulleyY = 1.72;
    }
    cables.dualGroup.userData.lastPulleyY = pulleyY;

    const { anchorL, anchorR } = cables.syncDualCarriages(pulleyY, gL, gR);

    for (const [side, handle, anchor, cable] of [
      ['L', cables.dHandleL, anchorL, cables.cableL],
      ['R', cables.dHandleR, anchorR, cables.cableR],
    ]) {
      const sock = rig.sockets?.[`hand.${side}`];
      if (sock) {
        sock.updateWorldMatrix(true, false);
        sock.getWorldPosition(_vC);
        sock.getWorldQuaternion(_quat);
        handle.position.copy(_vC);
        handle.quaternion.copy(_quat);
        // Connect cable to the D-ring back of the handle cleanly aligned toward the pulley
        const toPulley = _vD.subVectors(anchor, _vC).normalize();
        const ringPos = _vE.copy(_vC).addScaledVector(toPulley, 0.055);
        orientSegmentMesh(cable, ringPos, anchor);
      }
    }
    return;
  }

  if (kind === 'cableRopePushdown' || kind === 'cableOverheadRope' || kind === 'cableCrunch') {
    const cables = ctx.cables;
    const ropeAnkle = ctx.ropeAnkle;
    if (!cables || !ropeAnkle) return;

    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);

    let anchor;
    let towerYaw;
    if (kind === 'cableRopePushdown') {
      anchor = new THREE.Vector3(0, 1.88, 0.72);
      towerYaw = Math.PI;
    } else if (kind === 'cableOverheadRope') {
      anchor = new THREE.Vector3(0, 1.76, -0.88);
      towerYaw = 0;
    } else {
      // Kneeling Cable Crunch: tower placed cleanly ahead of floor mat & deep crunch hands (Z max ~0.77m)
      anchor = new THREE.Vector3(0, 1.62, 0.96);
      towerYaw = Math.PI;
    }

    cables.mainTower.syncToAnchor(anchor, towerYaw);

    const toAnchor = _vD.subVectors(anchor, mid).normalize();
    const juncPos = new THREE.Vector3().copy(mid).addScaledVector(toAnchor, 0.16);

    ropeAnkle.junction.position.copy(juncPos);
    ropeAnkle.junction.quaternion.setFromUnitVectors(_up, toAnchor);
    orientSegmentMesh(ropeAnkle.ropeCable, juncPos, anchor);

    for (const [grip, tail, knob] of [
      [gL, ropeAnkle.tailL, ropeAnkle.knobL],
      [gR, ropeAnkle.tailR, ropeAnkle.knobR],
    ]) {
      const tailDir = _vE.subVectors(grip, juncPos).normalize();
      const knobPos = new THREE.Vector3().copy(grip).addScaledVector(tailDir, 0.068);
      orientSegmentMesh(tail, juncPos, knobPos);
      knob.position.copy(knobPos);
      knob.quaternion.setFromUnitVectors(_up, tailDir);
    }
    return;
  }

  if (kind === 'cableAnkle' || kind === 'cableAnkleOut') {
    const cables = ctx.cables;
    const ropeAnkle = ctx.ropeAnkle;
    if (!cables || !ropeAnkle) return;

    const ankleR = rig.getBoneWorldPosition('foot.R', _vA);
    const kneeR = rig.getBoneWorldPosition('shin.R', _vB);
    const shinUp = _vC.subVectors(kneeR, ankleR).normalize();
    const cuffPos = new THREE.Vector3().copy(ankleR).addScaledVector(shinUp, 0.065);
    ropeAnkle.cuff.position.copy(cuffPos);
    ropeAnkle.cuff.quaternion.setFromUnitVectors(_up, shinUp);

    const isAdd = kind === 'cableAnkle';
    // Orient cuff D-ring directly toward active cable tower (-X for adduction, +X for abduction)
    if (!isAdd) {
      ropeAnkle.cuff.quaternion.multiply(
        _quat.setFromAxisAngle(_up, Math.PI)
      );
    }

    // Place abduction tower cleanly forward (+Z = 0.34) so cable passes cleanly IN FRONT of standing left shin!
    const anchor = isAdd
      ? new THREE.Vector3(-1.18, 0.18, 0.06)
      : new THREE.Vector3(1.14, 0.18, 0.34);
    cables.mainTower.syncToAnchor(anchor, isAdd ? Math.PI / 2 : -Math.PI / 2);

    // Connect cable directly to the cuff's outer chrome D-ring!
    const toAnchorDir = _vD.subVectors(anchor, cuffPos).normalize();
    const ringWorld = _vE.copy(cuffPos).addScaledVector(toAnchorDir, 0.056);
    orientSegmentMesh(ropeAnkle.ankleCable, ringWorld, anchor);
  }
}
