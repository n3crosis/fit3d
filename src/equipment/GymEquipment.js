import * as THREE from 'three';

/**
 * Minimalist floating 3D exercise contact props — zero floors, zero platforms,
 * zero bulky towers/cages/weight stacks/racks so the sculpted anatomical human
 * figure stays 100% clean, unobstructed, and collision-free.
 */

function createEquipmentMaterials() {
  return {
    frame: new THREE.MeshStandardMaterial({
      color: 0x3b4150,
      roughness: 0.42,
      metalness: 0.48,
    }),
    frameDark: new THREE.MeshStandardMaterial({
      color: 0x252934,
      roughness: 0.56,
      metalness: 0.34,
    }),
    pad: new THREE.MeshStandardMaterial({
      color: 0x191c24,
      roughness: 0.78,
      metalness: 0.06,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xa2acb9,
      roughness: 0.24,
      metalness: 0.85,
    }),
    weightPlate: new THREE.MeshStandardMaterial({
      color: 0x20232b,
      roughness: 0.58,
      metalness: 0.36,
    }),
    plateRing: new THREE.MeshStandardMaterial({
      color: 0x454b59,
      roughness: 0.42,
      metalness: 0.62,
    }),
    grip: new THREE.MeshStandardMaterial({
      color: 0x16181f,
      roughness: 0.86,
      metalness: 0.08,
    }),
  };
}

function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * 1. Minimal Floating Parallel Dip Handles (X = ±0.30, Y = 1.08, Z = +0.08)
 *    — No cage, no vertical posts, no weight stack, no floor slab.
 */
function buildMinimalDipHandles(mats) {
  const group = new THREE.Group();
  group.name = 'MinimalDipHandles';

  const handleY = 1.08;
  const handleZ = 0.08;

  for (const sgn of [1, -1]) {
    const hx = sgn * 0.30;
    // Official 29 mm diameter grip sleeve (r = 0.0145 m) matching exact 360-degree 0-clip closed fist!
    addCyl(group, 0.0128, 0.0128, 0.40, mats.chrome, hx, handleY, handleZ, Math.PI / 2, 0, 0, 32);
    addCyl(group, 0.0145, 0.0145, 0.24, mats.grip, hx, handleY, handleZ, Math.PI / 2, 0, 0, 32);
    addCyl(group, 0.0175, 0.0175, 0.016, mats.frame, hx, handleY, handleZ + 0.20, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0175, 0.0175, 0.016, mats.frame, hx, handleY, handleZ - 0.20, Math.PI / 2, 0, 0, 24);
  }

  const kneePadGroup = new THREE.Group();
  kneePadGroup.visible = false;

  return {
    group,
    kneePadGroup,
    padCushion: null,
    setKneePad() {},
    setKneePadVisible() {},
  };
}

/**
 * 2. Minimal Floating Pull-Up Bar (Y = 2.18, Z = +0.16, span = 1.24 m, grip r = 0.0155 m)
 */
function buildMinimalPullUpBar(mats) {
  const group = new THREE.Group();
  group.name = 'MinimalPullUpBar';

  const barZ = 0.16;
  const barY = 2.18;

  addCyl(group, 0.0128, 0.0128, 1.24, mats.chrome, 0, barY, barZ, 0, 0, Math.PI / 2, 32);
  addCyl(group, 0.0145, 0.0145, 0.24, mats.grip, 0.36, barY, barZ, 0, 0, Math.PI / 2, 32);
  addCyl(group, 0.0145, 0.0145, 0.24, mats.grip, -0.36, barY, barZ, 0, 0, Math.PI / 2, 32);
  addCyl(group, 0.0175, 0.0175, 0.018, mats.frame, 0.62, barY, barZ, 0, 0, Math.PI / 2, 24);
  addCyl(group, 0.0175, 0.0175, 0.018, mats.frame, -0.62, barY, barZ, 0, 0, Math.PI / 2, 24);

  return { group };
}

/**
 * 3. Minimal Olympic Barbell (sleek shaft r = 0.0145 m + dark matte bumper plates)
 */
function buildOlympicBarbell(mats, { plateCount = 2 } = {}) {
  const bar = new THREE.Group();
  bar.name = 'OlympicBarbell';

  addCyl(bar, 0.0145, 0.0145, 1.42, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 20);
  for (const sgn of [1, -1]) {
    addCyl(bar, 0.024, 0.024, 0.30, mats.chrome, sgn * 0.84, 0, 0, 0, 0, Math.PI / 2, 20);
    addCyl(bar, 0.034, 0.034, 0.026, mats.plateRing, sgn * 0.69, 0, 0, 0, 0, Math.PI / 2, 20);

    for (let i = 0; i < plateCount; i++) {
      const px = sgn * (0.745 + i * 0.058);
      const r = i === 0 ? 0.22 : 0.19;
      addCyl(bar, r, r, 0.044, mats.weightPlate, px, 0, 0, 0, 0, Math.PI / 2, 32);
      addCyl(bar, r * 0.54, r * 0.54, 0.048, mats.plateRing, px, 0, 0, 0, 0, Math.PI / 2, 24);
      addCyl(bar, 0.030, 0.030, 0.052, mats.chrome, px, 0, 0, 0, 0, Math.PI / 2, 16);
    }
  }

  return bar;
}

/**
 * 4. Minimal Floating Flat Bench Pad + Olympic Barbell (no rack uprights, no legs, no floor!)
 *    Top surface strictly at Y = 0.46 m.
 */
function buildMinimalBenchRig(mats) {
  const group = new THREE.Group();
  group.name = 'MinimalBenchRig';

  const padTopY = 0.46;
  const padThick = 0.058;

  addBox(group, 0.30, padThick, 1.14, mats.pad, 0, padTopY - padThick * 0.5, -0.14);
  addBox(group, 0.24, 0.018, 1.06, mats.frameDark, 0, padTopY - padThick - 0.009, -0.14);

  const barbell = buildOlympicBarbell(mats, { plateCount: 2 });
  barbell.position.set(0, 1.04, -0.30);
  group.add(barbell);

  return { group, barbell };
}

/**
 * 5. Minimal Free Olympic Barbell (for Squat, Deadlift, Bent Row, Barbell Curl — no rack, no platform!)
 */
function buildMinimalBarbellRig(mats) {
  const group = new THREE.Group();
  group.name = 'MinimalBarbellRig';

  const rackGroup = new THREE.Group();
  const barbell = buildOlympicBarbell(mats, { plateCount: 2 });
  barbell.position.set(0, 1.42, -0.04);
  group.add(rackGroup, barbell);

  return { group, rackGroup, barbell };
}

/**
 * 6. Pair of Minimal Architectural Hex Dumbbells (ergonomic 31 mm handle, zero floor mat!)
 */
function buildDumbbellPair(mats) {
  const makeDB = (name) => {
    const db = new THREE.Group();
    db.name = name;
    addCyl(db, 0.0128, 0.0128, 0.14, mats.chrome, 0, 0, 0, Math.PI / 2, 0, 0, 20);
    addCyl(db, 0.0145, 0.0145, 0.095, mats.grip, 0, 0, 0, Math.PI / 2, 0, 0, 20);
    addCyl(db, 0.062, 0.062, 0.072, mats.weightPlate, 0, 0, 0.10, Math.PI / 2, 0, 0, 6);
    addCyl(db, 0.062, 0.062, 0.072, mats.weightPlate, 0, 0, -0.10, Math.PI / 2, 0, 0, 6);
    addCyl(db, 0.038, 0.038, 0.076, mats.plateRing, 0, 0, 0.10, Math.PI / 2, 0, 0, 6);
    addCyl(db, 0.038, 0.038, 0.076, mats.plateRing, 0, 0, -0.10, Math.PI / 2, 0, 0, 6);
    return db;
  };

  const group = new THREE.Group();
  group.name = 'DumbbellSet';
  const left = makeDB('Dumbbell.L');
  const right = makeDB('Dumbbell.R');
  group.add(left, right);

  return { group, left, right };
}

/**
 * Minimal Equipment Manager mounted into the Three.js scene (zero floors, zero bulky machinery).
 */
export class GymEquipmentManager {
  constructor(parentScene) {
    this.mats = createEquipmentMaterials();
    this.root = new THREE.Group();
    this.root.name = 'GymEquipmentRoot';
    parentScene.add(this.root);

    this.dipTower = buildMinimalDipHandles(this.mats);
    this.pullupRig = buildMinimalPullUpBar(this.mats);
    this.benchRig = buildMinimalBenchRig(this.mats);
    this.powerRig = buildMinimalBarbellRig(this.mats);
    this.dumbbells = buildDumbbellPair(this.mats);

    this.root.add(
      this.dipTower.group,
      this.pullupRig.group,
      this.benchRig.group,
      this.powerRig.group,
      this.dumbbells.group
    );

    this.setActive('none');
  }

  setActive(kind) {
    this.dipTower.group.visible = kind === 'dipTower';
    this.pullupRig.group.visible = kind === 'pullupRig';
    this.benchRig.group.visible = kind === 'benchPress' || kind === 'benchDumbbells' || kind === 'benchOnly';
    this.benchRig.barbell.visible = kind === 'benchPress';
    this.powerRig.group.visible = kind === 'squatRack' || kind === 'deadliftPlatform' || kind === 'freeBarbell';
    this.dumbbells.group.visible = kind === 'dumbbells' || kind === 'benchDumbbells';
  }
}
