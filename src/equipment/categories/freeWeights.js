import * as THREE from 'three';
import { mountGlbInto } from '../equipmentLoader.js';

/**
 * Technogym Free Weights Equipment Builders
 *
 * Mounts official Drive-sourced Technogym glTF 2.0 assets from `public/models/equipment/`:
 *   - `barbell_shaft.glb`     (2.20 m Olympic shaft + 50 mm sleeves along local X, grip span ±0.665 m)
 *   - `barbell_plates.glb`    (4x 44 cm / r = 0.220 m Technogym 20 kg grip bumper plates + locking collars)
 *   - `dumbbell.glb`          (Technogym hex urethane dumbbell, grip midpoint (0,0,0), handle along local Z)
 *   - `kettlebell.glb`        (Technogym 20 kg kettlebell, top grip center (0,0,0), handle along local X, body in -Y)
 *   - `deadlift_platform.glb` (Technogym 60 mm Olympic lifting platform, 3.06 m X x 2.08 m Z, top flush at Y = 0.000 m)
 *
 * All builders safely no-op GLB fetches in headless Node.js (`audit_collisions.mjs`) while preserving
 * the exact THREE.Group hierarchy and `userData` contracts expected by `GymEquipmentManager`,
 * `CollisionEngine`, and `HalfPhysicsSolver`.
 */

/**
 * Technogym Olympic Barbell (`barbell_shaft.glb` + toggleable `barbell_plates.glb`).
 *
 * Local origin sits at shaft grip midpoint `(0, 0, 0)` with bar length along local **X** (`±1.10 m`).
 * `bar.userData.platesGroup` can be toggled hidden when the shaft serves as a cable pulldown bar,
 * alongside optional `bar.userData.cableAttachmentGroup`.
 */
export function buildOlympicBarbell({ withCableOption = false } = {}) {
  const bar = new THREE.Group();
  bar.name = 'TechnogymOlympicBarbell';

  const shaftGroup = new THREE.Group();
  shaftGroup.name = 'TechnogymOlympicBarbellShaft';
  mountGlbInto(shaftGroup, 'barbell_shaft.glb');
  bar.add(shaftGroup);

  const platesGroup = new THREE.Group();
  platesGroup.name = 'TechnogymUrethanePlates';
  mountGlbInto(platesGroup, 'barbell_plates.glb');
  bar.add(platesGroup);

  let cableAttachmentGroup = null;
  if (withCableOption) {
    cableAttachmentGroup = new THREE.Group();
    cableAttachmentGroup.name = 'TechnogymCablePulldownAttachment';
    cableAttachmentGroup.visible = false;
    bar.add(cableAttachmentGroup);
  }

  bar.userData.shaftGroup = shaftGroup;
  bar.userData.platesGroup = platesGroup;
  bar.userData.cableAttachmentGroup = cableAttachmentGroup;
  return bar;
}

/**
 * Pair of Technogym Urethane Hex Dumbbells (`dumbbell.glb`).
 *
 * Each dumbbell's local origin `(0, 0, 0)` sits strictly at the handle grip midpoint, with the
 * handle running along local **Z** and beveled hex heads centered at `Z ≈ ±0.101 m` (`r ≈ 0.061 m`),
 * matching `CollisionEngine` (`Z = ±0.105 m`, `r = 0.064 m`) and `HalfPhysicsSolver`.
 */
export function buildDumbbellPair() {
  const group = new THREE.Group();
  group.name = 'TechnogymDumbbellSet';

  const left = new THREE.Group();
  left.name = 'Dumbbell.L';
  mountGlbInto(left, 'dumbbell.glb');

  const right = new THREE.Group();
  right.name = 'Dumbbell.R';
  mountGlbInto(right, 'dumbbell.glb');

  group.add(left, right);
  return { group, left, right };
}

/**
 * Technogym Matte-Black Urethane Kettlebells (`kettlebell.glb`) — single two-hand swing bell
 * (`scale: 1.06`) plus dual snatch/press pair (`scale: 0.94`).
 *
 * Each kettlebell's local origin `(0, 0, 0)` sits strictly at the top handle grip bar center,
 * with the handle running along local **X** and the weighted sphere hanging downward in **-Y**.
 */
export function buildKettlebellSet() {
  const group = new THREE.Group();
  group.name = 'TechnogymKettlebells';

  const single = new THREE.Group();
  single.name = 'Kettlebell.Center';
  mountGlbInto(single, 'kettlebell.glb', { scale: 1.06 });

  const left = new THREE.Group();
  left.name = 'Kettlebell.L';
  mountGlbInto(left, 'kettlebell.glb', { scale: 0.94 });

  const right = new THREE.Group();
  right.name = 'Kettlebell.R';
  mountGlbInto(right, 'kettlebell.glb', { scale: 0.94 });

  group.add(single, left, right);
  return { group, single, left, right };
}

/**
 * Technogym 60 mm Olympic Deadlift & Lifting Platform (`deadlift_platform.glb`).
 *
 * Spans `3.06 m (X) x 2.08 m (Z)` with left/right shock-absorbing rubber drop-zone tiles flanking
 * the solid center stance deck, and its top surface strictly flush at `Y = 0.000 m`
 * (`Y = -0.059..0.000 m`, ZERO foot penetration).
 */
export function buildDeadliftPlatform() {
  const group = new THREE.Group();
  group.name = 'TechnogymDeadliftPlatform';
  mountGlbInto(group, 'deadlift_platform.glb');
  return { group };
}

const _kbA = new THREE.Vector3();
const _kbB = new THREE.Vector3();
const _kbC = new THREE.Vector3();
const _kbD = new THREE.Vector3();
const _kbE = new THREE.Vector3();
const _kbF = new THREE.Vector3();
const _kbX = new THREE.Vector3();
const _kbY = new THREE.Vector3();
const _kbZ = new THREE.Vector3();
const _kbPalm = new THREE.Vector3();
const _kbForearm = new THREE.Vector3();
const _kbHang = new THREE.Vector3();
const _kbRack = new THREE.Vector3();
const _kbQuat = new THREE.Quaternion();
const _kbMat4 = new THREE.Matrix4();

/**
 * Gravity- and dorsal-forearm-aware kettlebell synchronization for both `kettlebellSingle`
 * and `kettlebellDouble`:
 *   - `kettlebellSingle`: ALWAYS centers the handle strictly at the midpoint of `hand.L` & `hand.R`
 *     with local +X along `(gL - gR)`. In ballistic `'swing'` mode the bell aligns outward along the
 *     arm swing vector; in `'gravity'` mode (goblet/front squat, figure-8, high pull) the heavy sphere
 *     hangs cleanly downward under gravity (zero sideways wrist offset, zero forward protrusion).
 *   - `kettlebellDouble`: At hang/bottom/rows/lunges the heavy bell hangs naturally downward under
 *     gravity (`-Y`). In rack/overhead press/snatch/windmill/thruster/floor-press the heavy bell rests
 *     cleanly downward against the posterior/dorsal forearm (zero gravity-defying 90° horizontal wing!).
 */
export function syncKettlebells(rig, kind, ctx) {
  const kbs = ctx?.kettlebells;
  if (!rig || !kbs) return;

  if (kind === 'kettlebellSingle') {
    const kb = kbs.single;
    if (!kb) return;
    const gL = rig.getGripWorldPosition('L', _kbA);
    const gR = rig.getGripWorldPosition('R', _kbB);
    const mid = _kbC.addVectors(gL, gR).multiplyScalar(0.5);

    _kbX.subVectors(gL, gR);
    if (_kbX.lengthSq() < 1e-5) _kbX.set(1, 0, 0);
    else _kbX.normalize();

    if (kb.userData?.hangMode === 'swing') {
      const shL = rig.getBoneWorldPosition('upperarm.L', _kbD);
      const shR = rig.getBoneWorldPosition('upperarm.R', _kbE);
      const shMid = _kbF.addVectors(shL, shR).multiplyScalar(0.5);
      _kbY.subVectors(shMid, mid); // local +Y points back toward shoulders so -Y (bell) points outward along swing
      if (_kbY.lengthSq() < 1e-5) _kbY.set(0, 1, 0);
      else _kbY.normalize();
    } else {
      // Gravity hang: local -Y (bell sphere) hangs straight down, slight forward tilt (+0.12 Z) clears sternum
      _kbY.set(0, 0.992, -0.125).normalize();
    }

    _kbY.addScaledVector(_kbX, -_kbY.dot(_kbX));
    if (_kbY.lengthSq() < 1e-4) _kbY.set(0, 1, 0);
    _kbY.normalize();
    _kbZ.crossVectors(_kbX, _kbY).normalize();
    _kbX.crossVectors(_kbY, _kbZ).normalize();
    _kbMat4.makeBasis(_kbX, _kbY, _kbZ);

    kb.position.copy(mid);
    kb.quaternion.setFromRotationMatrix(_kbMat4);
    return;
  }

  if (kind === 'kettlebellDouble') {
    for (const [side, kb] of [
      ['L', kbs.left],
      ['R', kbs.right],
    ]) {
      if (!kb) continue;
      if (kb.userData?.hidden) {
        kb.visible = false;
        continue;
      }
      kb.visible = true;
      const sock = rig.sockets?.[`hand.${side}`];
      if (!sock) continue;
      const sgn = side === 'L' ? 1 : -1;
      sock.updateWorldMatrix(true, false);
      sock.getWorldPosition(_kbC);
      sock.getWorldQuaternion(_kbQuat);

      const sh = rig.getBoneWorldPosition(`upperarm.${side}`, _kbD);
      const el = rig.getBoneWorldPosition(`forearm.${side}`, _kbE);
      const wr = rig.getBoneWorldPosition(`hand.${side}`, _kbF);
      const mode = kb.userData?.kbMode || 'auto';

      let bellDir;
      if (mode === 'floor_vertical') {
        bellDir = _kbHang.set(0, -1, 0);
      } else if (mode === 'hang') {
        bellDir = _kbHang.set(sgn * 0.14, -0.985, 0.10).normalize();
      } else {
        const rawT = THREE.MathUtils.clamp((_kbC.y - (sh.y - 0.10)) / 0.30, 0, 1);
        let rackBlend = rawT * rawT * (3 - 2 * rawT);
        if (mode === 'rack_overhead') rackBlend = Math.max(rackBlend, 0.90);

        _kbHang.set(sgn * 0.14, -0.985, 0.10).normalize();

        _kbForearm.subVectors(el, wr);
        if (_kbForearm.lengthSq() < 1e-5) _kbForearm.set(0, -1, 0);
        else _kbForearm.normalize();

        _kbPalm.set(0, 0, 1).applyQuaternion(_kbQuat).normalize();

        // Rest heavy sphere cleanly behind dorsal/lateral wrist so 90mm bell completely clears 42mm forearm capsule!
        _kbRack
          .copy(_kbForearm)
          .multiplyScalar(0.24)
          .addScaledVector(_kbPalm, -0.95)
          .add(_kbA.set(sgn * 0.30, -0.22, 0));
        if (_kbRack.y > -0.28) _kbRack.y = -0.28;
        _kbRack.normalize();

        bellDir = _kbHang.lerp(_kbRack, rackBlend).normalize();
      }

      // Local +Y is opposite the bell body (-Y)
      _kbY.copy(bellDir).negate().normalize();

      // Align kettlebell handle bar (local +X) cleanly with hand bar axis (socket local +X)
      _kbX.set(1, 0, 0).applyQuaternion(_kbQuat);
      _kbX.addScaledVector(_kbY, -_kbX.dot(_kbY));
      if (_kbX.lengthSq() < 1e-4) _kbX.set(1, 0, 0);
      _kbX.normalize();
      _kbZ.crossVectors(_kbX, _kbY).normalize();
      _kbX.crossVectors(_kbY, _kbZ).normalize();
      _kbMat4.makeBasis(_kbX, _kbY, _kbZ);

      kb.position.copy(_kbC);
      kb.quaternion.setFromRotationMatrix(_kbMat4);
    }
  }
}
