import * as THREE from 'three';
import { mountGlbInto } from '../equipmentLoader.js';

/**
 * Machinery & Racks Category — Real Technogym Drive GLBs with Articulated Moving Parts!
 *
 * Exports:
 *   - buildDipStation()          -> dip_station.glb
 *   - buildPullUpRig()           -> pullup_rig.glb
 *   - buildSquatRack()           -> squat_rack.glb
 *   - buildLegExtensionMachine() -> leg_extension_frame.glb + leg_extension_arm.glb (pivoting arm + roller)
 *   - buildLegCurlMachine()      -> leg_curl_frame.glb + leg_curl_arm.glb (pivoting cam arm + roller)
 *   - buildLegPressMachine()     -> leg_press_frame.glb + leg_press_sled.glb (45° rail-sliding yellow sled)
 *
 * Safe in both browser (async GLB mount via `mountGlbInto`) and headless Node.js (`audit_collisions.mjs`).
 */

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _knMid = new THREE.Vector3();
const _ftMid = new THREE.Vector3();
const _shinDir = new THREE.Vector3();
const _normal = new THREE.Vector3();

// Calibrated 1:1 CAD geometry parameters emitted by `scripts/build_eq_machinery.mjs`
const LEG_EXT_PIVOT = [0, 0.747, 0.501];
const LEG_EXT_ROLLER_REST = [0, -0.346, 0.058];

const LEG_CURL_PIVOT = [0, 0.647, -0.629];
const LEG_CURL_ROLLER_REST = [0.007, -0.134, -0.354];

const LEG_PRESS_REST_WORLD = [0, 1.097, 0.806];
const LEG_PRESS_RAIL_DIR = [0, 0.6424, 0.7664];
const LEG_PRESS_PLATE_NORMAL = [0, 0.423, 0.906];

/**
 * Solves exact YZ-plane ray-circle contact so a fixed-length pivoting lever arm
 * keeps its cylindrical ankle roller cleanly tangent to the moving shin!
 */
function solvePivotingRollerAngleX(pivotPos, rollerRestLocal, knMid, ftMid, { anterior = true, contactOffset = 0.114 } = {}) {
  _shinDir.subVectors(ftMid, knMid);
  const shinLen = Math.max(0.12, _shinDir.length());
  _shinDir.divideScalar(shinLen);

  // Unit normal in YZ plane:
  //   anterior=true  (Leg Extension): +Z when hanging down, +Y when extended forward
  //   anterior=false (Prone Leg Curl): +Y when extended back (-Z), +Z when curled up (+Y)
  if (anterior) {
    _normal.set(0, _shinDir.z, -_shinDir.y);
  } else {
    _normal.set(0, -_shinDir.z, _shinDir.y);
  }
  if (_normal.lengthSq() < 1e-6) _normal.set(0, 1, 0);
  else _normal.normalize();

  const armLen = Math.hypot(rollerRestLocal.y, rollerRestLocal.z);
  const oy = knMid.y + _normal.y * contactOffset;
  const oz = knMid.z + _normal.z * contactOffset;
  const dy = _shinDir.y;
  const dz = _shinDir.z;
  const fy = oy - pivotPos.y;
  const fz = oz - pivotPos.z;

  const a = dy * dy + dz * dz;
  const b = 2 * (fy * dy + fz * dz);
  const c = fy * fy + fz * fz - armLen * armLen;
  const disc = b * b - 4 * a * c;

  let s = shinLen * 0.78;
  if (disc >= 0 && a > 1e-6) {
    const sDistal = (-b + Math.sqrt(disc)) / (2 * a);
    s = THREE.MathUtils.clamp(sDistal, shinLen * 0.42, shinLen * 0.96);
  }

  const ty = oy + s * dy;
  const tz = oz + s * dz;

  const restAngle = Math.atan2(rollerRestLocal.z, -rollerRestLocal.y);
  const targetAngle = Math.atan2(tz - pivotPos.z, -(ty - pivotPos.y));
  let rotX = -(targetAngle - restAngle);
  while (rotX > Math.PI) rotX -= Math.PI * 2;
  while (rotX < -Math.PI) rotX += Math.PI * 2;
  return rotX;
}

/**
 * 1. Grounded Technogym Dip Station (`dip_station.glb`)
 *    Parallel handles locked at X = ±0.30 m, Y = 1.08 m, Z = +0.08 m, floor strictly at Y = 0.
 */
export function buildDipStation() {
  const group = new THREE.Group();
  group.name = 'TechnogymDipStation';
  mountGlbInto(group, 'dip_station.glb');

  return {
    group,
    kneePadGroup: new THREE.Group(),
    padCushion: null,
    setKneePad() {},
    setKneePadVisible() {},
  };
}

/**
 * 2. Grounded Technogym Pull-Up Rig (`pullup_rig.glb`)
 *    Wide-open bay with overhead multi-grip pull-up bar aligned at Y = 2.18 m, Z = +0.16 m.
 */
export function buildPullUpRig() {
  const group = new THREE.Group();
  group.name = 'TechnogymPullUpRig';
  mountGlbInto(group, 'pullup_rig.glb');
  return { group };
}

/**
 * 3. Grounded Technogym Squat Rack (`squat_rack.glb`, static barbell stripped)
 *    Mounts as `powerRig.rackGroup`; open front faces +Z behind the squatting lifter.
 */
export function buildSquatRack() {
  const group = new THREE.Group();
  group.name = 'TechnogymSquatRack';
  mountGlbInto(group, 'squat_rack.glb');

  // Guard against cross-exercise barbell tilt leaks (e.g., `0096` side bend -> `0105`/`0106`/`1456`/`0109`):
  // `GymEquipment.setActive(kind)` assigns `this.powerRig.rackGroup.visible = kind === 'squatRack'` on every
  // exercise switch, so resetting sibling `powerBarbell.rotation` here guarantees a level bar for every new exercise!
  let _visible = true;
  Object.defineProperty(group, 'visible', {
    configurable: true,
    enumerable: true,
    get() {
      return _visible;
    },
    set(v) {
      _visible = Boolean(v);
      const parent = group.parent;
      if (parent) {
        for (const ch of parent.children) {
          if (ch !== group && ch.rotation) {
            ch.rotation.set(0, 0, 0);
          }
        }
      }
    },
  });

  return { group };
}

/**
 * 4. Grounded Technogym Pure Strength Leg Extension (`leg_extension_frame.glb` + `leg_extension_arm.glb`)
 *    Real split yellow cam arm + padded ankle roller + weight horn & plate pivoting around exact cam axis!
 */
export function buildLegExtensionMachine() {
  const group = new THREE.Group();
  group.name = 'TechnogymLegExtensionMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'LegExtensionFrame';
  mountGlbInto(frameGroup, 'leg_extension_frame.glb');

  const pivotPos = new THREE.Vector3(...LEG_EXT_PIVOT);
  const rollerRestLocal = new THREE.Vector3(...LEG_EXT_ROLLER_REST);

  const armGroup = new THREE.Group();
  armGroup.name = 'LegExtensionArm';
  armGroup.position.copy(pivotPos);
  mountGlbInto(armGroup, 'leg_extension_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    armGroup,
    pivotPos,
    sync(rig) {
      if (!rig) return;
      const knL = rig.getBoneWorldPosition('shin.L', _vA);
      const knR = rig.getBoneWorldPosition('shin.R', _vB);
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);
      _knMid.addVectors(knL, knR).multiplyScalar(0.5);
      _ftMid.addVectors(ftL, ftR).multiplyScalar(0.5);

      armGroup.rotation.x = solvePivotingRollerAngleX(pivotPos, rollerRestLocal, _knMid, _ftMid, {
        anterior: true,
        contactOffset: 0.128,
      });
    },
  };
}

/**
 * 5. Grounded Technogym Selection 900 Prone Lying Leg Curl (`leg_curl_frame.glb` + `leg_curl_arm.glb`)
 *    Weight-stack tower on far -X side; real split pivoting lever arm + padded ankle roller!
 */
export function buildLegCurlMachine() {
  const group = new THREE.Group();
  group.name = 'TechnogymLegCurlMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'LegCurlFrame';
  mountGlbInto(frameGroup, 'leg_curl_frame.glb');

  const pivotPos = new THREE.Vector3(...LEG_CURL_PIVOT);
  const rollerRestLocal = new THREE.Vector3(...LEG_CURL_ROLLER_REST);

  const armGroup = new THREE.Group();
  armGroup.name = 'LegCurlArm';
  armGroup.position.copy(pivotPos);
  mountGlbInto(armGroup, 'leg_curl_arm.glb');

  group.add(frameGroup, armGroup);

  return {
    group,
    armGroup,
    pivotPos,
    sync(rig) {
      if (!rig) return;
      const knL = rig.getBoneWorldPosition('shin.L', _vA);
      const knR = rig.getBoneWorldPosition('shin.R', _vB);
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);
      _knMid.addVectors(knL, knR).multiplyScalar(0.5);
      _ftMid.addVectors(ftL, ftR).multiplyScalar(0.5);

      armGroup.rotation.x = solvePivotingRollerAngleX(pivotPos, rollerRestLocal, _knMid, _ftMid, {
        anterior: false,
        contactOffset: 0.098,
      });
    },
  };
}

/**
 * 6. Grounded Technogym Pure Strength 45° Linear Leg Press (`leg_press_frame.glb` + `leg_press_sled.glb`)
 *    Real split yellow footplate sled + weight horns + plates sliding linearly along twin chrome 45° guide rails!
 */
export function buildLegPressMachine() {
  const group = new THREE.Group();
  group.name = 'TechnogymLegPressMachine';

  const frameGroup = new THREE.Group();
  frameGroup.name = 'LegPressFrame';
  mountGlbInto(frameGroup, 'leg_press_frame.glb');

  const restFootplate = new THREE.Vector3(...LEG_PRESS_REST_WORLD);
  const railDir = new THREE.Vector3(...LEG_PRESS_RAIL_DIR).normalize();
  const plateNormal = new THREE.Vector3(...LEG_PRESS_PLATE_NORMAL).normalize();
  const restDepth = restFootplate.dot(plateNormal);
  const railDotNormal = Math.max(0.2, plateNormal.dot(railDir));

  const sledGroup = new THREE.Group();
  sledGroup.name = 'LegPressSled';
  sledGroup.position.copy(restFootplate);
  mountGlbInto(sledGroup, 'leg_press_sled.glb');

  group.add(frameGroup, sledGroup);

  return {
    group,
    sledGroup,
    plate: sledGroup,
    sync(rig) {
      if (!rig) return;
      const ftL = rig.getBoneWorldPosition('foot.L', _vA);
      const ftR = rig.getBoneWorldPosition('foot.R', _vB);
      const toL = rig.getBoneWorldPosition('toes.L', _vC);
      const toR = rig.getBoneWorldPosition('toes.R', _vD);

      // Track the active pressing foot (further along plateNormal) for unilateral & bilateral leg press!
      const dL = Math.max(ftL.dot(plateNormal) + 0.072, toL.dot(plateNormal) + 0.042);
      const dR = Math.max(ftR.dot(plateNormal) + 0.072, toR.dot(plateNormal) + 0.042);
      const maxSoleDepth = Math.max(dL, dR);
      const slideU = THREE.MathUtils.clamp((maxSoleDepth - restDepth) / railDotNormal, -0.44, 0.36);
      sledGroup.position.copy(restFootplate).addScaledVector(railDir, slideU);
    },
  };
}
