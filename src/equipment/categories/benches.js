import * as THREE from 'three';
import { mountGlbInto } from '../equipmentLoader.js';

/**
 * Grounded Technogym Pure & Olympic Bench Rig
 *
 * Manages all 6 Drive-sourced Technogym bench GLBs:
 *   Free benches (dumbbells / bodyweight / benchOnly):
 *     - flatGroup:           bench_flat.glb            (Technogym Pure Flat Bench, pad top strictly Y = 0.460 m)
 *     - inclineGroup:        bench_incline.glb         (Technogym Adjustable Incline Bench)
 *     - declineGroup:        bench_decline.glb         (Technogym Pure Decline Bench)
 *   Olympic barbell benches (static racked barbell stripped; live barbell mounted separately):
 *     - olympicFlatGroup:    bench_olympic_flat.glb    (Technogym Pure Olympic Flat Bench, pad top Y = 0.460 m)
 *     - olympicInclineGroup: bench_olympic_incline.glb (Technogym Pure Olympic Incline Bench)
 *     - olympicDeclineGroup: bench_olympic_decline.glb (Technogym Pure Olympic Decline Bench)
 *
 * Safe in both browser (async GLB mount) and headless Node.js (`audit_collisions.mjs`).
 */
export function buildBenchRig(barbell) {
  const group = new THREE.Group();
  group.name = 'TechnogymPureBench';

  const flatGroup = new THREE.Group();
  flatGroup.name = 'TechnogymPureFlatBench';

  const inclineGroup = new THREE.Group();
  inclineGroup.name = 'TechnogymAdjustableInclineBench';
  inclineGroup.visible = false;

  const declineGroup = new THREE.Group();
  declineGroup.name = 'TechnogymPureDeclineBench';
  // Match bench_olympic_decline.glb on all 4 surfaces simultaneously within 1-6 mm:
  //   floor Y=0.000, seat Y=0.501, knee roller Z=0.389/Y_top=0.690, ankle roller Z=0.719/Y_bot=0.546, backrest Y=0.341@Z=-0.40!
  declineGroup.scale.set(1, 1, 0.942);
  declineGroup.position.set(0, 0, 0.008);
  declineGroup.visible = false;

  const olympicFlatGroup = new THREE.Group();
  olympicFlatGroup.name = 'TechnogymOlympicFlatBench';
  olympicFlatGroup.visible = false;

  const olympicInclineGroup = new THREE.Group();
  olympicInclineGroup.name = 'TechnogymOlympicInclineBench';
  olympicInclineGroup.visible = false;

  const olympicDeclineGroup = new THREE.Group();
  olympicDeclineGroup.name = 'TechnogymOlympicDeclineBench';
  olympicDeclineGroup.visible = false;

  mountGlbInto(flatGroup, 'bench_flat.glb');
  mountGlbInto(inclineGroup, 'bench_incline.glb');
  mountGlbInto(declineGroup, 'bench_decline.glb');
  mountGlbInto(olympicFlatGroup, 'bench_olympic_flat.glb');
  mountGlbInto(olympicInclineGroup, 'bench_olympic_incline.glb');
  mountGlbInto(olympicDeclineGroup, 'bench_olympic_decline.glb');

  group.add(
    flatGroup,
    inclineGroup,
    declineGroup,
    olympicFlatGroup,
    olympicInclineGroup,
    olympicDeclineGroup
  );

  // Synced rack-state marker group so callers checking or toggling `benchRackGroup.visible`
  // stay cleanly synchronized with the Olympic vs free bench variants.
  const benchRackGroup = new THREE.Group();
  benchRackGroup.name = 'TechnogymOlympicBenchRack';
  group.add(benchRackGroup);

  if (barbell) {
    barbell.position.set(0, 1.04, -0.30);
    group.add(barbell);
  }

  let currentMode = 'flat';
  let currentWithRack = false;

  function applyVisibility() {
    const show = currentMode !== 'none';
    const useRack = show && currentWithRack;
    flatGroup.visible = show && !useRack && currentMode === 'flat';
    inclineGroup.visible = show && !useRack && currentMode === 'incline';
    declineGroup.visible = show && !useRack && currentMode === 'decline';
    olympicFlatGroup.visible = useRack && currentMode === 'flat';
    olympicInclineGroup.visible = useRack && currentMode === 'incline';
    olympicDeclineGroup.visible = useRack && currentMode === 'decline';
  }

  Object.defineProperty(benchRackGroup, 'visible', {
    enumerable: true,
    configurable: true,
    get() {
      return currentWithRack && currentMode !== 'none';
    },
    set(val) {
      const next = Boolean(val);
      if (next !== currentWithRack) {
        currentWithRack = next;
        applyVisibility();
      }
    },
  });

  function setBenchMode(mode, withRack = false) {
    if (mode === 'flat' || mode === 'incline' || mode === 'decline' || mode === 'none') {
      currentMode = mode;
    } else {
      currentMode = 'none';
    }
    currentWithRack = currentMode === 'none' ? false : Boolean(withRack);
    applyVisibility();
  }

  applyVisibility();

  return {
    group,
    barbell: barbell || null,
    benchRackGroup,
    flatGroup,
    inclineGroup,
    declineGroup,
    olympicFlatGroup,
    olympicInclineGroup,
    olympicDeclineGroup,
    setBenchMode,
  };
}
