import * as THREE from 'three';

/**
 * Minimalist Technogym-inspired 3D Equipment Representations
 *
 * Distills the signature industrial design of Technogym Pure Strength, Selection 900,
 * and Technogym Urethane Free Weights into clean, unobstructed floating studio props:
 *   - Matte anthracite carbon frames & ergonomic black upholstery
 *   - Satin brushed steel shafts & fully knurled chrome handles (unified 29 mm grip)
 *   - Beveled matte-black urethane round dumbbells & Olympic bumper plates
 *   - Signature Technogym Yellow (#F5C400) anodized index rings & adjustment accents
 *   - Zero floor slabs, zero opaque weight stacks, zero visual obstruction of muscles
 */

function createEquipmentMaterials() {
  return {
    frame: new THREE.MeshStandardMaterial({
      color: 0x262a33,
      roughness: 0.36,
      metalness: 0.62,
    }),
    frameDark: new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.48,
      metalness: 0.44,
    }),
    pad: new THREE.MeshStandardMaterial({
      color: 0x171a21,
      roughness: 0.72,
      metalness: 0.08,
    }),
    padBolster: new THREE.MeshStandardMaterial({
      color: 0x1d212a,
      roughness: 0.66,
      metalness: 0.10,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xc2cbd6,
      roughness: 0.22,
      metalness: 0.88,
    }),
    knurl: new THREE.MeshStandardMaterial({
      color: 0x8d96a4,
      roughness: 0.46,
      metalness: 0.78,
    }),
    weightPlate: new THREE.MeshStandardMaterial({
      color: 0x181b22,
      roughness: 0.46,
      metalness: 0.22,
    }),
    plateRing: new THREE.MeshStandardMaterial({
      color: 0x353b47,
      roughness: 0.38,
      metalness: 0.58,
    }),
    grip: new THREE.MeshStandardMaterial({
      color: 0x14171d,
      roughness: 0.82,
      metalness: 0.10,
    }),
    technoYellow: new THREE.MeshStandardMaterial({
      color: 0xf5c400,
      roughness: 0.34,
      metalness: 0.26,
    }),
    cable: new THREE.MeshStandardMaterial({
      color: 0x2a2f3a,
      roughness: 0.42,
      metalness: 0.55,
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

function addCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addTorus(parent, radius, tube, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, radialSegs = 12, tubularSegs = 28) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, radialSegs, tubularSegs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * 1. Technogym Pure Parallel Dip Handles (X = ±0.30, Y = 1.08, Z = +0.08)
 *    Matte-black ergonomic 29 mm sleeves, satin-chrome end caps, and yellow collar accents.
 */
function buildMinimalDipHandles(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymDipHandles';

  const handleY = 1.08;
  const handleZ = 0.08;

  for (const sgn of [1, -1]) {
    const hx = sgn * 0.30;
    // Core stainless tube & exact 29 mm (r = 0.0145 m) ergonomic matte grip
    addCyl(group, 0.0128, 0.0128, 0.42, mats.chrome, hx, handleY, handleZ, Math.PI / 2, 0, 0, 28);
    addCyl(group, 0.0145, 0.0145, 0.25, mats.grip, hx, handleY, handleZ, Math.PI / 2, 0, 0, 28);
    // Signature Technogym Yellow anodized stop rings flanking grip zone
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, hx, handleY, handleZ + 0.130, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, hx, handleY, handleZ - 0.130, Math.PI / 2, 0, 0, 24);
    // Anthracite beveled end caps
    addCyl(group, 0.0172, 0.0160, 0.022, mats.frame, hx, handleY, handleZ + 0.21, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0160, 0.0172, 0.022, mats.frame, hx, handleY, handleZ - 0.21, Math.PI / 2, 0, 0, 24);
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
 * 2. Technogym Pure / Artis Overhead Pull-Up Bar (Y = 2.18, Z = +0.16, span = 1.24 m)
 */
function buildMinimalPullUpBar(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymPullUpBar';

  const barZ = 0.16;
  const barY = 2.18;

  // Satin anthracite steel crossbar
  addCyl(group, 0.0130, 0.0130, 1.24, mats.frame, 0, barY, barZ, 0, 0, Math.PI / 2, 28);
  // Subtle chrome inner shaft band & exact 29 mm ergonomic grips
  addCyl(group, 0.0132, 0.0132, 0.34, mats.chrome, 0, barY, barZ, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(group, 0.0145, 0.0145, 0.25, mats.grip, sgn * 0.36, barY, barZ, 0, 0, Math.PI / 2, 28);
    // Technogym yellow grip alignment collar rings
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, sgn * 0.23, barY, barZ, 0, 0, Math.PI / 2, 24);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, sgn * 0.49, barY, barZ, 0, 0, Math.PI / 2, 24);
    // Machined end caps
    addCyl(group, 0.0185, 0.0165, 0.024, mats.frameDark, sgn * 0.625, barY, barZ, 0, 0, Math.PI / 2, 24);
  }

  return { group };
}

/**
 * 3. Technogym Olympic Barbell & Beveled Urethane Bumper Plates (FD-UP style)
 *    Also carries a toggleable sleek Cable Lat-Pulldown attachment (swivel + vertical cable)
 *    so cable bar movements render without Olympic bumper plates!
 */
function buildOlympicBarbell(mats, { plateCount = 2, withCableOption = false } = {}) {
  const bar = new THREE.Group();
  bar.name = 'TechnogymOlympicBarbell';

  // High-strength brushed steel Olympic shaft (29 mm = r 0.0145 m) with knurled grip zones
  addCyl(bar, 0.0143, 0.0143, 1.42, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(bar, 0.0145, 0.0145, 0.34, mats.knurl, sgn * 0.36, 0, 0, 0, 0, Math.PI / 2, 24);
    // Signature Technogym yellow Olympic knurl index ring
    addCyl(bar, 0.0147, 0.0147, 0.007, mats.technoYellow, sgn * 0.405, 0, 0, 0, 0, Math.PI / 2, 20);
  }

  const platesGroup = new THREE.Group();
  platesGroup.name = 'TechnogymUrethanePlates';
  bar.add(platesGroup);

  for (const sgn of [1, -1]) {
    // Rotating brushed steel Olympic sleeves & inner collar
    addCyl(platesGroup, 0.024, 0.024, 0.30, mats.chrome, sgn * 0.84, 0, 0, 0, 0, Math.PI / 2, 24);
    addCyl(platesGroup, 0.035, 0.035, 0.026, mats.frame, sgn * 0.69, 0, 0, 0, 0, Math.PI / 2, 24);
    // Technogym yellow spring-lock outer collar accent
    addCyl(platesGroup, 0.031, 0.031, 0.022, mats.technoYellow, sgn * (0.745 + plateCount * 0.058), 0, 0, 0, 0, Math.PI / 2, 20);

    for (let i = 0; i < plateCount; i++) {
      const px = sgn * (0.745 + i * 0.058);
      const r = i === 0 ? 0.22 : 0.185;
      // Matte-black beveled urethane plate body
      addCyl(platesGroup, r, r, 0.036, mats.weightPlate, px, 0, 0, 0, 0, Math.PI / 2, 36);
      // Chamfered outer rim lip for crisp studio highlights
      addCyl(platesGroup, r * 0.96, r, 0.006, mats.weightPlate, px + sgn * 0.021, 0, 0, 0, 0, Math.PI / 2, 36);
      addCyl(platesGroup, r, r * 0.96, 0.006, mats.weightPlate, px - sgn * 0.021, 0, 0, 0, 0, Math.PI / 2, 36);
      // Recessed anthracite inner web + brushed 50 mm stainless steel hub
      addCyl(platesGroup, r * 0.62, r * 0.62, 0.044, mats.plateRing, px, 0, 0, 0, 0, Math.PI / 2, 28);
      addCyl(platesGroup, 0.034, 0.034, 0.049, mats.chrome, px, 0, 0, 0, 0, Math.PI / 2, 20);
      // Subtle Technogym yellow calibrated rim stripe on outer face of primary 20 kg plate
      if (i === 0) {
        addTorus(platesGroup, r * 0.76, 0.0045, mats.technoYellow, px + sgn * 0.022, 0, 0, 0, Math.PI / 2, 0, 8, 32);
        addTorus(platesGroup, r * 0.76, 0.0045, mats.technoYellow, px - sgn * 0.022, 0, 0, 0, Math.PI / 2, 0, 8, 32);
      }
    }
  }

  let cableAttachmentGroup = null;
  if (withCableOption) {
    cableAttachmentGroup = new THREE.Group();
    cableAttachmentGroup.name = 'TechnogymCablePulldownAttachment';
    cableAttachmentGroup.visible = false;
    // Sleek Technogym lat bar rubberized end tips + yellow end bands
    for (const sgn of [1, -1]) {
      addCyl(cableAttachmentGroup, 0.0158, 0.0158, 0.009, mats.technoYellow, sgn * 0.56, 0, 0, 0, 0, Math.PI / 2, 20);
      addCyl(cableAttachmentGroup, 0.0175, 0.0160, 0.034, mats.frameDark, sgn * 0.70, 0, 0, 0, 0, Math.PI / 2, 20);
    }
    // Central brushed aluminum swivel mount + yellow Technogym carabiner accent + vertical tension cable
    addCyl(cableAttachmentGroup, 0.020, 0.020, 0.038, mats.frame, 0, 0, 0, 0, 0, Math.PI / 2, 20);
    addTorus(cableAttachmentGroup, 0.020, 0.0042, mats.technoYellow, 0, 0.028, 0, 0, 0, 0, 10, 20);
    addCyl(cableAttachmentGroup, 0.012, 0.009, 0.032, mats.frameDark, 0, 0.062, 0, 0, 0, 0, 16);
    addCyl(cableAttachmentGroup, 0.0032, 0.0032, 0.92, mats.cable, 0, 0.53, 0, 0, 0, 0, 10);
    bar.add(cableAttachmentGroup);
  }

  bar.userData.platesGroup = platesGroup;
  bar.userData.cableAttachmentGroup = cableAttachmentGroup;
  return bar;
}

/**
 * 4. Technogym Pure Flat Bench Pad + Olympic Barbell
 *    Sculpted contoured bolster profile with anthracite under-chassis spine & signature yellow
 *    adjustment accent pin. Top surface strictly at Y = 0.46 m (zero collision regression).
 */
function buildMinimalBenchRig(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymPureBench';

  const padTopY = 0.46;
  const padThick = 0.056;
  const padCenterY = padTopY - padThick * 0.5;

  // Main contoured Technogym black leather-grain torso pad (clean tapered silhouette)
  addBox(group, 0.285, padThick, 0.82, mats.pad, 0, padCenterY, -0.02);
  // Subtle ergonomic shoulder/head taper pad at the upper end (-Z)
  addBox(group, 0.255, padThick - 0.002, 0.30, mats.padBolster, 0, padCenterY - 0.001, -0.56);
  // Rounded side bolster rails along bench perimeter for premium upholstered look
  for (const sgn of [1, -1]) {
    addCyl(group, padThick * 0.47, padThick * 0.47, 0.82, mats.pad, sgn * 0.142, padCenterY, -0.02, Math.PI / 2, 0, 0, 14);
    addCyl(group, padThick * 0.44, padThick * 0.44, 0.29, mats.padBolster, sgn * 0.127, padCenterY - 0.001, -0.56, Math.PI / 2, 0, 0, 14);
  }
  // Sleek Technogym anthracite aluminum spine rail under cushion
  addBox(group, 0.12, 0.024, 1.04, mats.frame, 0, padTopY - padThick - 0.012, -0.15);
  addBox(group, 0.22, 0.010, 1.06, mats.frameDark, 0, padTopY - padThick - 0.004, -0.15);
  // Subtle Technogym Yellow adjustment handle/pin detail beneath front & rear rail
  addCyl(group, 0.009, 0.009, 0.16, mats.technoYellow, 0, padTopY - padThick - 0.014, 0.32, 0, 0, Math.PI / 2, 14);
  addCyl(group, 0.007, 0.007, 0.14, mats.technoYellow, 0, padTopY - padThick - 0.014, -0.58, 0, 0, Math.PI / 2, 14);

  const barbell = buildOlympicBarbell(mats, { plateCount: 2, withCableOption: false });
  barbell.position.set(0, 1.04, -0.30);
  group.add(barbell);

  return { group, barbell };
}

/**
 * 5. Technogym Free Olympic Barbell & Swappable Lat Pulldown Cable Bar
 */
function buildMinimalBarbellRig(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymBarbellRig';

  const rackGroup = new THREE.Group();
  const barbell = buildOlympicBarbell(mats, { plateCount: 2, withCableOption: true });
  barbell.position.set(0, 1.42, -0.04);
  group.add(rackGroup, barbell);

  return { group, rackGroup, barbell };
}

/**
 * 6. Pair of Technogym Urethane Round Dumbbells (A0001-UDB minimalist representation)
 *    Fully knurled 29 mm satin-chrome handle, beveled matte-black cylindrical urethane heads,
 *    brushed steel recessed end caps, and signature Technogym yellow inner collar ring.
 *    Outer envelope matches exact r = 0.062 m, z = ±0.10 m collision clearance bounds.
 */
function buildDumbbellPair(mats) {
  const makeDB = (name) => {
    const db = new THREE.Group();
    db.name = name;
    // Satin chrome & knurled 29 mm grip shaft
    addCyl(db, 0.0132, 0.0132, 0.145, mats.chrome, 0, 0, 0, Math.PI / 2, 0, 0, 22);
    addCyl(db, 0.0145, 0.0145, 0.095, mats.knurl, 0, 0, 0, Math.PI / 2, 0, 0, 22);

    for (const sgn of [1, -1]) {
      // Signature Technogym yellow collar ring at head-to-handle junction
      addCyl(db, 0.0195, 0.0195, 0.006, mats.technoYellow, 0, 0, sgn * 0.061, Math.PI / 2, 0, 0, 22);
      // Beveled matte-black Technogym round urethane head (smooth 28-seg cylinder + tapered bevels)
      addCyl(db, 0.062, 0.062, 0.056, mats.weightPlate, 0, 0, sgn * 0.100, Math.PI / 2, 0, 0, 28);
      addCyl(db, 0.055, 0.062, 0.008, mats.weightPlate, 0, 0, sgn * 0.132, Math.PI / 2, 0, 0, 28);
      addCyl(db, 0.062, 0.055, 0.008, mats.weightPlate, 0, 0, sgn * 0.068, Math.PI / 2, 0, 0, 28);
      // Recessed satin-chrome circular end-cap medallion + fine yellow perimeter accent
      addCyl(db, 0.036, 0.036, 0.004, mats.chrome, 0, 0, sgn * 0.136, Math.PI / 2, 0, 0, 24);
      addTorus(db, 0.041, 0.0022, mats.technoYellow, 0, 0, sgn * 0.135, 0, 0, 0, 8, 24);
    }
    return db;
  };

  const group = new THREE.Group();
  group.name = 'TechnogymDumbbellSet';
  const left = makeDB('Dumbbell.L');
  const right = makeDB('Dumbbell.R');
  group.add(left, right);

  return { group, left, right };
}

/**
 * Minimal Technogym-styled Equipment Manager mounted into the Three.js scene.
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
    const isCableBar = kind === 'cablePulldown';
    this.dipTower.group.visible = kind === 'dipTower';
    this.pullupRig.group.visible = kind === 'pullupRig';
    this.benchRig.group.visible = kind === 'benchPress' || kind === 'benchDumbbells' || kind === 'benchOnly';
    this.benchRig.barbell.visible = kind === 'benchPress';
    this.powerRig.group.visible =
      kind === 'squatRack' || kind === 'deadliftPlatform' || kind === 'freeBarbell' || isCableBar;
    if (this.powerRig.barbell.userData.platesGroup) {
      this.powerRig.barbell.userData.platesGroup.visible = !isCableBar;
    }
    if (this.powerRig.barbell.userData.cableAttachmentGroup) {
      this.powerRig.barbell.userData.cableAttachmentGroup.visible = isCableBar;
    }
    this.dumbbells.group.visible = kind === 'dumbbells' || kind === 'benchDumbbells';
  }
}
