import * as THREE from 'three';
import { mountGlbInto } from '../equipmentLoader.js';

/**
 * Technogym Matte-Charcoal Floor Exercise Mat (`public/models/equipment/floor_mat.glb`).
 *
 * The baked GLB spans ~0.84 m (X) x 0.006 m (Y) x ~1.94 m (Z), centered at Z = +0.02 m,
 * with its top surface strictly at Y = 0.000 m (Y = -0.006..0.000 m) so athlete feet,
 * palms, and knees rest cleanly on top with 0.00 mm penetration.
 *
 * Works safely in both browser WebGL and headless Node.js (`audit_collisions.mjs`).
 */
export function buildFloorMat() {
  const group = new THREE.Group();
  group.name = 'TechnogymFloorMat';
  mountGlbInto(group, 'floor_mat.glb');
  return { group };
}
