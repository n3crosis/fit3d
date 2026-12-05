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
