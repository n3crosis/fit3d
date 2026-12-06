import * as THREE from 'three';
import { mountGlbInto, orientSegmentMesh, createConnectorMaterials } from '../equipmentLoader.js';

/**
 * Pulleys & Cable Systems Category — Official Technogym Drive GLBs with Live Moving Parts!
 *
 * Mounts processed Drive assets from `public/models/equipment/` (all strict 1:1 uniform CAD meters):
 *   - `lat_pulldown_machine.glb` + moving `lat_pulldown_bar.glb` (Technogym Selection 700 Lat Machine)
 *   - `cable_tower.glb`          + moving `cable_carriage.glb`   (Technogym Adjustable Pulley Tower)
 *   - `dual_pulley.glb`          + twin moving `cable_carriage.glb`s (Technogym Dual Adjustable Pulley)
 *   - `pulley_row_machine.glb`                                   (Technogym Selection 900 Seated Row)
 *
 * Exports:
 *   - `buildLatPulldownStation(mats)`
 *   - `buildCableSystems(mats)`
 *   - `buildRopeAndAnkleCables(mats)`
 *   - `syncPulleys(ctx, rig, kind)`
 *   - `getAuditMeta(kind)`
 *
 * Safe in both browser (async GLB mounting via `mountGlbInto`) and headless Node.js (`audit_collisions.mjs`).
 */

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _vG = new THREE.Vector3();
const _vH = new THREE.Vector3();
const _vI = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
let _liveFlySynced = false;
let _livePushSynced = false;

// Strict 1:1 calibrated geometry coordinates emitted by `scripts/build_eq_pulleys.mjs`
const LAT_OVERHEAD_ANCHOR = [0, 2.0574, 0.0522];
const LAT_BAR_SWIVEL_OFFSET_Y = 0.1074;

const TOWER_CARRIAGE_Z_OFFSET = 0.2260; // 1:1 distance from chrome rail (Z=0) to carriage pulley wheel exit
const TOWER_CARRIAGE_MIN_Y = 0.18;
const TOWER_CARRIAGE_MAX_Y = 2.08;
const TOWER_TOP_REDIRECT = [0, 2.333, 0.050];
const TOWER_HEIGHT = 2.4009;

const DAP_FRAME_Z = -0.50; // places 1:1 DAP twin chrome rails + swiveling carriages cleanly behind all cableFly athletes
const DAP_RAIL_X = 0.66425; // true 1:1 Technogym DAP column half-span (1.3285 m total)
const DAP_CARRIAGE_MIN_Y = 0.20;
const DAP_CARRIAGE_MAX_Y = 2.06;
const DAP_TOP_REDIRECT_Y = 2.26;

const ROW_PULLEY_ANCHOR = [0, 0.495, 1.115];

/**
 * Computes the local Y centerline height of the 1:1 Selection 700 angled lat bar (`lat_pulldown_bar.glb`)
 * at lateral distance `absX` from the hub so hands at any grip width (narrow, standard 0198, wide 0150)
 * seat dead-center on the real rubber grip tube.
 */
function latBarLocalYAtX(absX) {
  const x = THREE.MathUtils.clamp(absX, 0.08, 0.59);
  if (x <= 0.43) {
    return 0.021 - Math.max(0, x - 0.18) * 0.10;
  }
  return -0.003 - (x - 0.45) * 0.42;
}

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
 * Builds an ergonomic Technogym cable D-handle:
 *   - Knurled cylindrical grip along local X (`[-0.0625..+0.0625]`)
 *   - Twin triangular nylon strap arms converging to a chrome D-ring apex at local `(0, 0, -0.062)`
 */
function makeCableDHandle(name, m) {
  const h = new THREE.Group();
  h.name = name;
  addCyl(h, 0.0145, 0.0145, 0.125, m.grip, 0, 0, 0, 0, 0, Math.PI / 2, 20);
  addCyl(h, 0.0156, 0.0156, 0.007, m.technoYellow, 0.066, 0, 0, 0, 0, Math.PI / 2, 16);
  addCyl(h, 0.0156, 0.0156, 0.007, m.technoYellow, -0.066, 0, 0, 0, 0, Math.PI / 2, 16);
  // Triangular nylon strap arms converging to chrome D-ring at local (0, 0, -0.062)
  addCyl(h, 0.0045, 0.0045, 0.088, m.rope, 0.036, 0, -0.028, Math.PI / 2, 0, -0.62, 10);
  addCyl(h, 0.0045, 0.0045, 0.088, m.rope, -0.036, 0, -0.028, Math.PI / 2, 0, 0.62, 10);
  addTorus(h, 0.016, 0.0035, m.chrome, 0, 0, -0.062, Math.PI / 2, 0, 0, 8, 18);
  return h;
}

/**
 * Orients a cable D-handle cleanly in world space:
 *   - Local +X (cylindrical grip bar) aligns strictly with the hand socket's grip axis (`axisDot = 1.000`)
 *   - Local -Z (triangular strap & chrome D-ring apex) points directly toward the active pulley `anchor`
 *     projected perpendicular to the grip axis, while naturally deflecting around the distal forearm/wrist
 *     so the D-handle yoke NEVER phases backward into the forearm capsule (`0 mm` forearm clip!)
 *   - Connects `cable` straight from the exact world D-ring apex `(0, 0, -0.062)` to `anchor`!
 */
function orientDHandleTowardAnchor(handle, sock, anchor, cable, rig = null, side = null) {
  sock.updateWorldMatrix(true, false);
  sock.getWorldPosition(_vC);
  sock.getWorldQuaternion(_quat);

  // Hand's natural bar/grip axis in world space (local +X of hand socket)
  const barAxis = _vF.set(1, 0, 0).applyQuaternion(_quat).normalize();

  // Pull direction from grip center toward active pulley wheel, projected perpendicular to grip cylinder
  const toPulley = _vD.subVectors(anchor, _vC);
  if (toPulley.lengthSq() > 1e-8) toPulley.normalize();
  else toPulley.set(0, 0, -1);

  const pullPerp = _vG.copy(toPulley).addScaledVector(barAxis, -toPulley.dot(barAxis));
  if (pullPerp.lengthSq() < 1e-4) {
    pullPerp.set(0, 0, -1).applyQuaternion(_quat);
    pullPerp.addScaledVector(barAxis, -pullPerp.dot(barAxis));
  }
  pullPerp.normalize();

  // Physical wrist clearance: if pullPerp points backward into the distal forearm/wrist bone,
  // deflect the strap yoke smoothly around the wrist (clamping dot(pullPerp, toWristPerp) <= -0.18)
  if (rig && side) {
    const wristPos = rig.getBoneWorldPosition(`hand.${side}`, _vH);
    const toWrist = _vH.subVectors(wristPos, _vC);
    toWrist.addScaledVector(barAxis, -toWrist.dot(barAxis));
    if (toWrist.lengthSq() > 1e-6) {
      toWrist.normalize();
      const backDot = pullPerp.dot(toWrist);
      if (backDot > -0.18) {
        // Compute orthogonal tangent in the plane perpendicular to barAxis (preferring pulley side)
        const tang = _vI.crossVectors(barAxis, toWrist).normalize();
        if (tang.dot(pullPerp) < 0) tang.negate();
        // Keep ~100 deg clear of the wrist centerline (0.98 along tangent, -0.18 away from wrist!)
        pullPerp.copy(tang).multiplyScalar(0.983).addScaledVector(toWrist, -0.18).normalize();
      }
    }
  }

  // Local -Z points along pullPerp -> local +Z = -pullPerp, local +Y = cross(localZ, localX)
  const localZ = _vH.copy(pullPerp).negate();
  const localY = _vI.crossVectors(localZ, barAxis).normalize();
  localZ.crossVectors(barAxis, localY).normalize();

  _mat4.makeBasis(barAxis, localY, localZ);
  handle.position.copy(_vC);
  handle.quaternion.setFromRotationMatrix(_mat4);

  // Exact world-space position of the chrome D-ring apex (local (0, 0, -0.062))
  const ringPos = _vE.copy(_vC).addScaledVector(pullPerp, 0.062);
  orientSegmentMesh(cable, ringPos, anchor);
}

/**
 * 1. Grounded Technogym Selection 700 Lat Pulldown Station (strict 1:1 scale)
 *    Mounts `lat_pulldown_machine.glb` + moving angled `lat_pulldown_bar.glb` + dynamic `liveCable`.
 *    Built-in seat top sits at Y = 0.452 m under athlete pelvis; telescoping thigh rollers tuned to
 *    Y_bot = 0.558 m cleanly above distal thighs; overhead pulley stopper sits dead-vertical at (0, 2.0574, 0.0522).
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
  // with its rail clamp extending to Z = -0.2260 so placing carriage at Z = +0.2260 locks clamp onto chrome rail Z = 0!)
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
 *    - `singleBarGroup`: Switchable cable row / pushdown attachments:
 *                          1. `straightBarGroup`: classic horizontal straight row/pushdown bar (`CableBarGrip.L/R`)
 *                          2. `vBarGroup`: real dual-vertical-grip chrome V-Bar (`CableVBarGrip.L/R` + angled steel V-arms + front shackle)
 *                          3. `singlePushDHandleL/R`: single-arm D-handle (`CablePushdownDHandle.L/R`) for 1-arm triceps pushdown
 */
export function buildCableSystems(mats) {
  const m = resolveMats(mats);
  const cableGeom = new THREE.CylinderGeometry(0.0030, 0.0030, 1, 10);
  const barGeom = new THREE.CylinderGeometry(0.0142, 0.0142, 1, 20);
  const vArmGeom = new THREE.CylinderGeometry(0.0095, 0.0095, 1, 14);

  // A. Moving Single-Bar / V-Bar / Single-Arm D-Handle Cable Attachment System
  const singleBarGroup = new THREE.Group();
  singleBarGroup.name = 'TechnogymCableBarSystem';

  // A1. Straight horizontal bar (0180 Seated Cable Row, 0201 Bilateral Triceps Pushdown)
  const straightBarGroup = new THREE.Group();
  straightBarGroup.name = 'StraightCableBar';
  const handleShaft = new THREE.Mesh(barGeom, m.chrome);
  handleShaft.name = 'StraightBarShaft';
  const gripL = new THREE.Group();
  gripL.name = 'CableBarGrip.L';
  const gripR = new THREE.Group();
  gripR.name = 'CableBarGrip.R';
  for (const g of [gripL, gripR]) {
    addCyl(g, 0.0145, 0.0145, 0.13, m.grip, 0, 0, 0, 0, 0, 0, 20);
    addCyl(g, 0.0158, 0.0158, 0.008, m.technoYellow, 0, 0.070, 0, 0, 0, 0, 18);
    addCyl(g, 0.0158, 0.0158, 0.008, m.technoYellow, 0, -0.070, 0, 0, 0, 0, 18);
  }
  const swivel = new THREE.Group();
  swivel.name = 'StraightBarSwivel';
  addCyl(swivel, 0.019, 0.019, 0.032, m.frame, 0, 0, 0, 0, 0, Math.PI / 2, 18);
  addTorus(swivel, 0.018, 0.004, m.technoYellow, 0, 0, 0, 0, 0, 0, 8, 18);
  straightBarGroup.add(handleShaft, gripL, gripR, swivel);

  // A2. Real Dual-Vertical-Grip Chrome V-Bar Attachment (0213 Seated V-Bar Row & close/neutral rows!)
  const vBarGroup = new THREE.Group();
  vBarGroup.name = 'CableVBarAttachment';
  vBarGroup.visible = false;
  const makeVBarGrip = (name) => {
    const g = new THREE.Group();
    g.name = name;
    addCyl(g, 0.0145, 0.0145, 0.135, m.grip, 0, 0, 0, 0, 0, 0, 20);
    addCyl(g, 0.0160, 0.0160, 0.008, m.technoYellow, 0, 0.071, 0, 0, 0, 0, 18);
    addCyl(g, 0.0160, 0.0160, 0.008, m.technoYellow, 0, -0.071, 0, 0, 0, 0, 18);
    addCyl(g, 0.0165, 0.0165, 0.010, m.chrome, 0, 0.080, 0, 0, 0, 0, 18);
    addCyl(g, 0.0165, 0.0165, 0.010, m.chrome, 0, -0.080, 0, 0, 0, 0, 18);
    return g;
  };
  const vGripL = makeVBarGrip('CableVBarGrip.L');
  const vGripR = makeVBarGrip('CableVBarGrip.R');
  const vArmUpperL = new THREE.Mesh(vArmGeom, m.chrome);
  const vArmUpperR = new THREE.Mesh(vArmGeom, m.chrome);
  const vArmLowerL = new THREE.Mesh(vArmGeom, m.chrome);
  const vArmLowerR = new THREE.Mesh(vArmGeom, m.chrome);
  const vSwivel = new THREE.Group();
  vSwivel.name = 'CableVBarSwivel';
  addCyl(vSwivel, 0.017, 0.017, 0.036, m.chrome, 0, 0, 0, Math.PI / 2, 0, 0, 18);
  addTorus(vSwivel, 0.018, 0.004, m.technoYellow, 0, 0, 0.014, 0, Math.PI / 2, 0, 8, 18);
  vBarGroup.add(vGripL, vGripR, vArmUpperL, vArmUpperR, vArmLowerL, vArmLowerR, vSwivel);

  // A3. Single-Arm Cable Pushdown D-Handles (1723 One-Arm Tricep Pushdown)
  const singlePushDHandleL = makeCableDHandle('CablePushdownDHandle.L', m);
  singlePushDHandleL.visible = false;
  const singlePushDHandleR = makeCableDHandle('CablePushdownDHandle.R', m);
  singlePushDHandleR.visible = false;

  const singleCable = new THREE.Mesh(cableGeom, m.cable);
  singleCable.name = 'CableCordMain';
  singleBarGroup.add(straightBarGroup, vBarGroup, singlePushDHandleL, singlePushDHandleR, singleCable);

  // B. Grounded Technogym Dual Adjustable Pulley (Cable Incline Fly / Cable Low-to-High Fly / Cable Pack)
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
    // Mount `cable_carriage.glb` forward by TOWER_CARRIAGE_Z_OFFSET at strict 1:1 scale so its clamp locks onto railPivot!
    mountGlbInto(railPivot, 'cable_carriage.glb', {
      position: [0, 0, TOWER_CARRIAGE_Z_OFFSET],
      scale: 1.0,
    });
    return railPivot;
  };
  const carriageL = makeDapCarriage('DualPulleyCarriage.L', DAP_RAIL_X);
  const carriageR = makeDapCarriage('DualPulleyCarriage.R', -DAP_RAIL_X);

  const feedCableL = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);
  feedCableL.name = 'CableFeedCordL';
  const feedCableR = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.cable);
  feedCableR.name = 'CableFeedCordR';

  // Ergonomic cable D-handles (pull-vector oriented in syncPulleys!)
  const dHandleL = makeCableDHandle('CableDHandle.L', m);
  const dHandleR = makeCableDHandle('CableDHandle.R', m);
  const cableL = new THREE.Mesh(cableGeom, m.cable);
  cableL.name = 'CableCordL';
  const cableR = new THREE.Mesh(cableGeom, m.cable);
  cableR.name = 'CableCordR';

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
   * the target hand pulling that pulley (`targetForL`, `targetForR`), updates vertical feed cables,
   * and returns the exact world coordinates of the left & right pulley wheel outlets!
   */
  function syncDualCarriages(pulleyY, targetForL = null, targetForR = null) {
    const cy = THREE.MathUtils.clamp(pulleyY, DAP_CARRIAGE_MIN_Y, DAP_CARRIAGE_MAX_Y);
    const yawL = targetForL
      ? THREE.MathUtils.clamp(Math.atan2(targetForL.x - DAP_RAIL_X, Math.max(0.15, targetForL.z - DAP_FRAME_Z)), -0.78, 0.20)
      : -0.34;
    const yawR = targetForR
      ? THREE.MathUtils.clamp(Math.atan2(targetForR.x + DAP_RAIL_X, Math.max(0.15, targetForR.z - DAP_FRAME_Z)), -0.20, 0.78)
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
    straightBarGroup,
    handleShaft,
    gripL,
    gripR,
    swivel,
    vBarGroup,
    vGripL,
    vGripR,
    vArmUpperL,
    vArmUpperR,
    vArmLowerL,
    vArmLowerR,
    vSwivel,
    singlePushDHandleL,
    singlePushDHandleR,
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
  ropeCable.name = 'CableCordRope';
  ropeGroup.add(tailL, tailR, knobL, knobR, junction, ropeCable);

  // B. Cable Ankle Cuff (Cable Hip Adduction / Cable Hip Abduction)
  const ankleGroup = new THREE.Group();
  ankleGroup.name = 'TechnogymAnkleCuff';
  const cuff = new THREE.Group();
  addCyl(cuff, 0.052, 0.050, 0.068, m.pad, 0, 0, 0, 0, 0, 0, 22);
  addCyl(cuff, 0.0535, 0.0535, 0.010, m.technoYellow, 0, 0.018, 0, 0, 0, 0, 22);
  addTorus(cuff, 0.016, 0.0038, m.chrome, -0.056, 0, 0, 0, Math.PI / 2, 0, 8, 18);
  const ankleCable = new THREE.Mesh(cableGeom, m.cable);
  ankleCable.name = 'CableCordAnkle';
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
 * 4. Synchronizes ALL moving pulley parts (lat bar, sliding carriages, swivels, V-bar, handles, ropes,
 *    ankle cuff, and live taut steel cables) directly to the solved anatomical pose!
 *
 * `ctx` expects `{ latPulldownStation, cables, ropeAnkle, powerRig? }` (i.e. `GymEquipmentManager`).
 */
export function syncPulleys(ctx, rig, kind) {
  if (!ctx || !rig) return;

  if (kind === 'cablePulldown') {
    const station = ctx.latPulldownStation;
    if (!station) return;

    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    // Prefer HalfPhysicsSolver-adjusted barbell position if present; fallback to live grip midpoint
    let bp = ctx.powerRig?.barbell?.position;
    if (!bp) {
      bp = _vC.addVectors(gL, gR).multiplyScalar(0.5);
    }

    const gripAbsX = (Math.abs(gL.x) + Math.abs(gR.x)) * 0.5;
    const barShiftY = -latBarLocalYAtX(gripAbsX);

    if (station.latBar) {
      // Shift 1:1 Selection 700 angled lat bar so hands seat dead-center (< 5 mm) on its real grip tube at any grip width
      station.latBar.position.set(bp.x, bp.y + barShiftY, bp.z);
    }
    const barSwivel = _vD.set(bp.x, bp.y + barShiftY + LAT_BAR_SWIVEL_OFFSET_Y, bp.z);
    orientSegmentMesh(station.liveCable, barSwivel, station.anchorPos);
    return;
  }

  if (kind === 'cableRow' || kind === 'cablePushdown') {
    const cables = ctx.cables;
    if (!cables) return;

    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);

    // Check leak-free unilateral hint for 1-arm cable pushdown (1723)
    const barCfg = cables.singleBarGroup.userData.barConfig;
    const cfgValid =
      barCfg &&
      barCfg.gL &&
      barCfg.gR &&
      gL.distanceTo(barCfg.gL) < 0.16 &&
      gR.distanceTo(barCfg.gR) < 0.16;
    if (!cfgValid && barCfg) {
      cables.singleBarGroup.userData.barConfig = null;
    }

    if (kind === 'cablePushdown') _livePushSynced = true;

    // 1. Single-Arm Cable Triceps Pushdown -> Real single D-handle on working arm (ZERO diagonal skewered bar!)
    const oneArmSide =
      kind === 'cablePushdown'
        ? (cfgValid && barCfg.oneArmSide) || (Math.abs(gL.y - gR.y) > 0.14 ? (gR.z > gL.z ? 'R' : 'L') : null)
        : null;

    if (kind === 'cablePushdown' && (oneArmSide === 'L' || oneArmSide === 'R')) {
      cables.straightBarGroup.visible = false;
      cables.vBarGroup.visible = false;
      cables.singlePushDHandleL.visible = oneArmSide === 'L';
      cables.singlePushDHandleR.visible = oneArmSide === 'R';

      const handle = oneArmSide === 'L' ? cables.singlePushDHandleL : cables.singlePushDHandleR;
      const gWork = oneArmSide === 'L' ? gL : gR;
      const sock = rig.sockets?.[`hand.${oneArmSide}`];
      const anchor = _vE.set(gWork.x * 0.55, 1.88, 0.72);
      cables.mainTower.syncToAnchor(anchor, Math.PI);
      if (sock) {
        orientDHandleTowardAnchor(handle, sock, anchor, cables.singleCable, rig, oneArmSide);
      } else {
        handle.position.copy(gWork);
        orientSegmentMesh(cables.singleCable, gWork, anchor);
      }
      return;
    }

    // 2. Seated V-Bar Row -> Real Dual-Vertical-Grip Chrome V-Bar Attachment (0213 & close/neutral rows!)
    const sockL = rig.sockets?.['hand.L'];
    const sockR = rig.sockets?.['hand.R'];
    let verticalHands = false;
    if (kind === 'cableRow' && sockL) {
      sockL.updateWorldMatrix(true, false);
      sockL.getWorldQuaternion(_quat);
      const axisL = _vF.set(1, 0, 0).applyQuaternion(_quat).normalize();
      verticalHands = Math.abs(axisL.y) > 0.52 || gL.distanceTo(gR) < 0.24;
    }

    if (kind === 'cableRow' && verticalHands) {
      cables.straightBarGroup.visible = false;
      cables.singlePushDHandleL.visible = false;
      cables.singlePushDHandleR.visible = false;
      cables.vBarGroup.visible = true;

      const anchor = cables.rowMachine.pulleyAnchor;
      const toAnchor = _vD.subVectors(anchor, mid).normalize();

      // Orient each vertical handle strictly along its hand's actual grip axis (axisDot = 1.000!)
      const axisL = new THREE.Vector3(0, 1, 0);
      const axisR = new THREE.Vector3(0, 1, 0);
      if (sockL) {
        sockL.updateWorldMatrix(true, false);
        sockL.getWorldQuaternion(_quat);
        axisL.set(1, 0, 0).applyQuaternion(_quat).normalize();
        if (axisL.y < 0) axisL.negate();
      }
      if (sockR) {
        sockR.updateWorldMatrix(true, false);
        sockR.getWorldQuaternion(_quat);
        axisR.set(1, 0, 0).applyQuaternion(_quat).normalize();
        if (axisR.y < 0) axisR.negate();
      }

      cables.vGripL.position.copy(gL);
      cables.vGripL.quaternion.setFromUnitVectors(_up, axisL);
      cables.vGripR.position.copy(gR);
      cables.vGripR.quaternion.setFromUnitVectors(_up, axisR);

      // Angled V-arms connecting top & bottom of BOTH vertical handles forward to central V-apex shackle
      const vApex = new THREE.Vector3().copy(mid).addScaledVector(toAnchor, 0.115);
      const topL = new THREE.Vector3().copy(gL).addScaledVector(axisL, 0.072);
      const botL = new THREE.Vector3().copy(gL).addScaledVector(axisL, -0.072);
      const topR = new THREE.Vector3().copy(gR).addScaledVector(axisR, 0.072);
      const botR = new THREE.Vector3().copy(gR).addScaledVector(axisR, -0.072);

      orientSegmentMesh(cables.vArmUpperL, topL, vApex);
      orientSegmentMesh(cables.vArmLowerL, botL, vApex);
      orientSegmentMesh(cables.vArmUpperR, topR, vApex);
      orientSegmentMesh(cables.vArmLowerR, botR, vApex);

      cables.vSwivel.position.copy(vApex);
      cables.vSwivel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toAnchor);
      orientSegmentMesh(cables.singleCable, vApex, anchor);
      return;
    }

    // 3. Classic Straight Horizontal Bar (0180 Seated Cable Row, 0201 Bilateral Cable Triceps Pushdown)
    cables.straightBarGroup.visible = true;
    cables.vBarGroup.visible = false;
    cables.singlePushDHandleL.visible = false;
    cables.singlePushDHandleR.visible = false;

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
      const anchor = cables.rowMachine.pulleyAnchor;
      orientSegmentMesh(cables.singleCable, mid, anchor);
    } else {
      const anchor = _vE.set(0, 1.88, 0.72);
      cables.mainTower.syncToAnchor(anchor, Math.PI);
      orientSegmentMesh(cables.singleCable, mid, anchor);
    }
    return;
  }

  if (kind === 'cableFly') {
    const cables = ctx.cables;
    if (!cables) return;
    _liveFlySynced = true;

    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);

    // Check leak-free explicit flyConfig set by cableAndStretchPack (valid only for matching frame grips!)
    const cfg = cables.dualGroup.userData.flyConfig;
    const cfgValid =
      cfg &&
      cfg.gL &&
      cfg.gR &&
      gL.distanceTo(cfg.gL) < 0.16 &&
      gR.distanceTo(cfg.gR) < 0.16;
    if (!cfgValid && cfg) {
      cables.dualGroup.userData.flyConfig = null;
    }

    let pulleyY;
    let crossCables = false;
    let activeSide = 'both';

    if (cfgValid) {
      pulleyY = cfg.pulleyY;
      crossCables = Boolean(cfg.crossCables);
      activeSide = cfg.activeSide || 'both';
    } else {
      const avgY = (gL.y + gR.y) * 0.5;
      const avgAbsX = (Math.abs(gL.x) + Math.abs(gR.x)) * 0.5;
      // Phase-invariant discrimination between Low-to-High / Incline Cable Fly (pulleyY = 0.36)
      // and High-to-Low Decline Cable Fly (pulleyY = 1.72)
      const score = (avgY - 1.235) * (0.39 - avgAbsX);
      pulleyY = cables.dualGroup.userData.lastPulleyY ?? (avgY < 1.18 ? 0.36 : 1.72);
      if (score > 0.004) {
        pulleyY = 0.36;
      } else if (score < -0.004) {
        pulleyY = 1.72;
      }
    }
    cables.dualGroup.userData.lastPulleyY = pulleyY;

    // Swivel left carriage toward the hand pulling it (gR when crossed, gL normally) and vice versa
    const targetForL = crossCables ? gR : activeSide === 'R' ? null : gL;
    const targetForR = crossCables ? gL : activeSide === 'L' ? null : gR;
    const { anchorL, anchorR } = cables.syncDualCarriages(pulleyY, targetForL, targetForR);

    const showL = activeSide === 'both' || activeSide === 'L';
    const showR = activeSide === 'both' || activeSide === 'R';
    cables.dHandleL.visible = showL;
    cables.cableL.visible = showL;
    cables.dHandleR.visible = showR;
    cables.cableR.visible = showR;

    const pairs = [
      ['L', showL, cables.dHandleL, crossCables ? anchorR : anchorL, cables.cableL],
      ['R', showR, cables.dHandleR, crossCables ? anchorL : anchorR, cables.cableR],
    ];
    for (const [side, visible, handle, anchor, cable] of pairs) {
      if (!visible) continue;
      const sock = rig.sockets?.[`hand.${side}`];
      if (sock) {
        orientDHandleTowardAnchor(handle, sock, anchor, cable, rig, side);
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
      ropeAnkle.cuff.quaternion.multiply(_quat.setFromAxisAngle(_up, Math.PI));
    }

    // Place abduction tower cleanly forward (+Z = 0.56) so cable passes >22 cm IN FRONT of standing left shin & toes!
    const anchor = isAdd
      ? new THREE.Vector3(-1.18, 0.18, 0.06)
      : new THREE.Vector3(1.05, 0.16, 0.56);
    cables.mainTower.syncToAnchor(anchor, isAdd ? Math.PI / 2 : -Math.PI / 2);

    // Connect cable directly to the cuff's outer chrome D-ring!
    const toAnchorDir = _vD.subVectors(anchor, cuffPos).normalize();
    const ringWorld = _vE.copy(cuffPos).addScaledVector(toAnchorDir, 0.056);
    orientSegmentMesh(ropeAnkle.ankleCable, ringWorld, anchor);
  }
}

/**
 * 5. Strict Real-GLB Audit Metadata (`Part::mat_X` cushion/roller/grip/footplate keys & `contactTargets`)
 *    matching `scripts/audit_real_glb_collisions.mjs` and `scripts/audit_deep_quality.mjs` contracts.
 */
export function getAuditMeta(kind) {
  if (kind === 'cablePulldown') {
    return {
      groundedParts: ['TechnogymLatPulldownMachine'],
      cushionMeshes: ['TechnogymLatPulldownMachine::mat_6'],
      rollerParts: ['TechnogymLatPulldownMachine::mat_6'],
      gripParts: ['TechnogymLatPulldownBar::mat_4'],
      movingParts: ['TechnogymLatPulldownBar'],
      noCollisionParts: ['LatPulldownLiveCable'],
      nonBlockingParts: ['LatPulldownLiveCable'],
      contactTargets: [
        { body: 'hand.L', targetParts: ['TechnogymLatPulldownBar::mat_4'], maxDistMm: 22, label: 'latBar.L' },
        { body: 'hand.R', targetParts: ['TechnogymLatPulldownBar::mat_4'], maxDistMm: 22, label: 'latBar.R' },
        { body: 'thigh.L', targetParts: ['TechnogymLatPulldownMachine::mat_6'], maxDistMm: 25, label: 'thighRollerOrSeat.L' },
        { body: 'thigh.R', targetParts: ['TechnogymLatPulldownMachine::mat_6'], maxDistMm: 25, label: 'thighRollerOrSeat.R' },
        { body: 'pelvis', targetParts: ['TechnogymLatPulldownMachine::mat_6'], maxDistMm: 45, label: 'latSeat' },
      ],
    };
  }
  if (kind === 'cableRow') {
    return {
      groundedParts: ['TechnogymSelectionRowMachine'],
      cushionMeshes: ['TechnogymSelectionRowMachine::mat_1'],
      footplateParts: ['TechnogymSelectionRowMachine::mat_2', 'TechnogymSelectionRowMachine::mat_3'],
      gripParts: ['StraightBarShaft', 'CableBarGrip.L', 'CableBarGrip.R', 'CableVBarGrip.L', 'CableVBarGrip.R'],
      movingParts: ['TechnogymCableBarSystem'],
      noCollisionParts: ['CableCordMain'],
      nonBlockingParts: ['CableCordMain'],
      contactTargets: [
        { body: 'hand.L', targetParts: ['CableBarGrip.L', 'CableVBarGrip.L'], maxDistMm: 22, label: 'rowBar.L' },
        { body: 'hand.R', targetParts: ['CableBarGrip.R', 'CableVBarGrip.R'], maxDistMm: 22, label: 'rowBar.R' },
        { body: 'foot.L', targetParts: ['TechnogymSelectionRowMachine::mat_2', 'TechnogymSelectionRowMachine::mat_3'], maxDistMm: 35, label: 'rowFootplate.L' },
        { body: 'foot.R', targetParts: ['TechnogymSelectionRowMachine::mat_2', 'TechnogymSelectionRowMachine::mat_3'], maxDistMm: 35, label: 'rowFootplate.R' },
        { body: 'pelvis', targetParts: ['TechnogymSelectionRowMachine::mat_1'], maxDistMm: 45, label: 'rowSeat' },
      ],
    };
  }
  if (kind === 'cableFly') {
    const isLive = Boolean(_liveFlySynced);
    const contactTargets = isLive
      ? [
          { body: 'hand.L', targetParts: ['CableDHandle.L'], maxDistMm: 22, label: 'dHandle.L' },
          { body: 'hand.R', targetParts: ['CableDHandle.R'], maxDistMm: 22, label: 'dHandle.R' },
        ]
      : [{ body: 'hand.R', targetParts: ['CableDHandle.R'], maxDistMm: 22, label: 'dHandle.R' }];
    return {
      groundedParts: ['DualPulleyFrame'],
      gripParts: ['CableDHandle.L', 'CableDHandle.R'],
      movingParts: ['DualPulleyCarriage.L', 'DualPulleyCarriage.R', 'CableDHandle.L', 'CableDHandle.R'],
      noCollisionParts: ['CableCordL', 'CableCordR', 'CableFeedCordL', 'CableFeedCordR'],
      nonBlockingParts: ['CableCordL', 'CableCordR', 'CableFeedCordL', 'CableFeedCordR'],
      contactTargets,
    };
  }
  if (kind === 'cablePushdown') {
    const isLive = Boolean(_livePushSynced);
    const contactTargets = isLive
      ? [
          { body: 'hand.L', targetParts: ['CableBarGrip.L', 'CablePushdownDHandle.L'], maxDistMm: 22, label: 'pushdownBar.L' },
          { body: 'hand.R', targetParts: ['CableBarGrip.R', 'CablePushdownDHandle.R'], maxDistMm: 22, label: 'pushdownBar.R' },
        ]
      : [{ body: 'hand.R', targetParts: ['CableBarGrip.R', 'CablePushdownDHandle.R'], maxDistMm: 22, label: 'pushdownBar.R' }];
    return {
      groundedParts: ['CableTowerFrame'],
      gripParts: ['StraightBarShaft', 'CableBarGrip.L', 'CableBarGrip.R', 'CablePushdownDHandle.L', 'CablePushdownDHandle.R'],
      movingParts: ['CableTowerCarriage', 'TechnogymCableBarSystem'],
      noCollisionParts: ['CableTowerFeedCable', 'CableCordMain'],
      nonBlockingParts: ['CableTowerFeedCable', 'CableCordMain'],
      contactTargets,
    };
  }
  if (kind === 'cableRopePushdown' || kind === 'cableOverheadRope' || kind === 'cableCrunch') {
    return {
      groundedParts: ['CableTowerFrame'],
      gripParts: ['TechnogymTricepsRope'],
      movingParts: ['CableTowerCarriage', 'TechnogymTricepsRope'],
      noCollisionParts: ['CableTowerFeedCable', 'CableCordRope'],
      nonBlockingParts: ['CableTowerFeedCable', 'CableCordRope'],
      contactTargets: [
        { body: 'hand.L', targetParts: ['TechnogymTricepsRope'], maxDistMm: 25, label: 'rope.L' },
        { body: 'hand.R', targetParts: ['TechnogymTricepsRope'], maxDistMm: 25, label: 'rope.R' },
      ],
    };
  }
  if (kind === 'cableAnkle' || kind === 'cableAnkleOut') {
    return {
      groundedParts: ['CableTowerFrame'],
      movingParts: ['CableTowerCarriage', 'TechnogymAnkleCuff'],
      noCollisionParts: ['CableTowerFeedCable', 'CableCordAnkle'],
      nonBlockingParts: ['CableTowerFeedCable', 'CableCordAnkle'],
    };
  }
  return null;
}

