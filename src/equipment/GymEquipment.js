import * as THREE from 'three';

/**
 * Minimalist Technogym-inspired 3D Equipment System
 *
 * Distills the industrial design of Technogym Pure Strength, Selection 900,
 * Dual Adjustable Pulley, and Technogym Urethane Free Weights into sleek,
 * unobstructed floating studio props:
 *   - Matte anthracite carbon frames & contoured black leather upholstery
 *   - Brushed satin-chrome shafts & knurled 29 mm ergonomic grips
 *   - Beveled matte-black round urethane dumbbells, Olympic plates & kettlebells
 *   - Dynamic Selection 900 ankle roller cam (Leg Extension / Lying Leg Curl),
 *     Pure 45° Leg Press sled footplate, Adjustable Incline/Decline Bench,
 *     and Dual-Pulley / Lat-Pulldown / Seated-Row / Pushdown cable attachments
 *   - Signature Technogym Yellow (#F5C400) anodized rings, pins & pulley hubs
 */

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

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
      color: 0x343a47,
      roughness: 0.38,
      metalness: 0.62,
    }),
  };
}

function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function addCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addTorus(parent, radius, tube, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, radialSegs = 10, tubularSegs = 28) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, radialSegs, tubularSegs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** Places a unit-height Y-axis cylinder mesh cleanly between world points `a` and `b`. */
function orientSegmentMesh(mesh, a, b) {
  _dir.subVectors(b, a);
  const len = _dir.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(_up, _dir.divideScalar(len));
}

function buildPulleyWheel(mats) {
  const g = new THREE.Group();
  // Matte-anthracite sleek pulley wheel + yellow Technogym hub + minimalist yoke
  addCyl(g, 0.044, 0.044, 0.016, mats.frameDark, 0, 0, 0, 0, 0, Math.PI / 2, 24);
  addTorus(g, 0.043, 0.005, mats.frame, 0, 0, 0, 0, Math.PI / 2, 0, 8, 24);
  addCyl(g, 0.016, 0.016, 0.022, mats.technoYellow, 0, 0, 0, 0, 0, Math.PI / 2, 18);
  addCyl(g, 0.006, 0.006, 0.028, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 14);
  return g;
}

/**
 * 1. Technogym Pure Parallel Dip Handles (X = ±0.30, Y = 1.08, Z = +0.08)
 */
function buildMinimalDipHandles(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymDipHandles';

  const handleY = 1.08;
  const handleZ = 0.08;

  for (const sgn of [1, -1]) {
    const hx = sgn * 0.30;
    addCyl(group, 0.0128, 0.0128, 0.42, mats.chrome, hx, handleY, handleZ, Math.PI / 2, 0, 0, 28);
    addCyl(group, 0.0145, 0.0145, 0.25, mats.grip, hx, handleY, handleZ, Math.PI / 2, 0, 0, 28);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, hx, handleY, handleZ + 0.130, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, hx, handleY, handleZ - 0.130, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0172, 0.0160, 0.022, mats.frame, hx, handleY, handleZ + 0.21, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0160, 0.0172, 0.022, mats.frame, hx, handleY, handleZ - 0.21, Math.PI / 2, 0, 0, 24);
  }

  return {
    group,
    kneePadGroup: new THREE.Group(),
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

  addCyl(group, 0.0130, 0.0130, 1.24, mats.frame, 0, barY, barZ, 0, 0, Math.PI / 2, 28);
  addCyl(group, 0.0132, 0.0132, 0.34, mats.chrome, 0, barY, barZ, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(group, 0.0145, 0.0145, 0.25, mats.grip, sgn * 0.36, barY, barZ, 0, 0, Math.PI / 2, 28);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, sgn * 0.23, barY, barZ, 0, 0, Math.PI / 2, 24);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, sgn * 0.49, barY, barZ, 0, 0, Math.PI / 2, 24);
    addCyl(group, 0.0185, 0.0165, 0.024, mats.frameDark, sgn * 0.625, barY, barZ, 0, 0, Math.PI / 2, 24);
  }

  return { group };
}

/**
 * 3. Technogym Olympic Barbell & Beveled Urethane Bumper Plates (FD-UP)
 *    Includes toggleable sleek Cable Lat-Pulldown attachment (swivel + vertical tension cable).
 */
function buildOlympicBarbell(mats, { plateCount = 2, withCableOption = false } = {}) {
  const bar = new THREE.Group();
  bar.name = 'TechnogymOlympicBarbell';

  addCyl(bar, 0.0143, 0.0143, 1.42, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(bar, 0.0145, 0.0145, 0.34, mats.knurl, sgn * 0.36, 0, 0, 0, 0, Math.PI / 2, 24);
    addCyl(bar, 0.0147, 0.0147, 0.007, mats.technoYellow, sgn * 0.405, 0, 0, 0, 0, Math.PI / 2, 20);
  }

  const platesGroup = new THREE.Group();
  platesGroup.name = 'TechnogymUrethanePlates';
  bar.add(platesGroup);

  for (const sgn of [1, -1]) {
    addCyl(platesGroup, 0.024, 0.024, 0.30, mats.chrome, sgn * 0.84, 0, 0, 0, 0, Math.PI / 2, 24);
    addCyl(platesGroup, 0.035, 0.035, 0.026, mats.frame, sgn * 0.69, 0, 0, 0, 0, Math.PI / 2, 24);
    addCyl(platesGroup, 0.031, 0.031, 0.022, mats.technoYellow, sgn * (0.745 + plateCount * 0.058), 0, 0, 0, 0, Math.PI / 2, 20);

    for (let i = 0; i < plateCount; i++) {
      const px = sgn * (0.745 + i * 0.058);
      const r = i === 0 ? 0.22 : 0.185;
      addCyl(platesGroup, r, r, 0.036, mats.weightPlate, px, 0, 0, 0, 0, Math.PI / 2, 36);
      addCyl(platesGroup, r * 0.96, r, 0.006, mats.weightPlate, px + sgn * 0.021, 0, 0, 0, 0, Math.PI / 2, 36);
      addCyl(platesGroup, r, r * 0.96, 0.006, mats.weightPlate, px - sgn * 0.021, 0, 0, 0, 0, Math.PI / 2, 36);
      addCyl(platesGroup, r * 0.62, r * 0.62, 0.044, mats.plateRing, px, 0, 0, 0, 0, Math.PI / 2, 28);
      addCyl(platesGroup, 0.034, 0.034, 0.049, mats.chrome, px, 0, 0, 0, 0, Math.PI / 2, 20);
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
    for (const sgn of [1, -1]) {
      addCyl(cableAttachmentGroup, 0.0158, 0.0158, 0.009, mats.technoYellow, sgn * 0.56, 0, 0, 0, 0, Math.PI / 2, 20);
      addCyl(cableAttachmentGroup, 0.0175, 0.0160, 0.034, mats.frameDark, sgn * 0.70, 0, 0, 0, 0, Math.PI / 2, 20);
    }
    addCyl(cableAttachmentGroup, 0.020, 0.020, 0.038, mats.frame, 0, 0, 0, 0, 0, Math.PI / 2, 20);
    addTorus(cableAttachmentGroup, 0.020, 0.0042, mats.technoYellow, 0, 0.028, 0, 0, 0, 0, 10, 20);
    addCyl(cableAttachmentGroup, 0.012, 0.009, 0.032, mats.frameDark, 0, 0.062, 0, 0, 0, 0, 16);
    addCyl(cableAttachmentGroup, 0.0032, 0.0032, 0.96, mats.cable, 0, 0.55, 0, 0, 0, 0, 10);
    const topPulley = buildPulleyWheel(mats);
    topPulley.position.set(0, 1.04, 0);
    cableAttachmentGroup.add(topPulley);
    bar.add(cableAttachmentGroup);
  }

  bar.userData.platesGroup = platesGroup;
  bar.userData.cableAttachmentGroup = cableAttachmentGroup;
  return bar;
}

/**
 * 4. Technogym Pure Adjustable Bench (Flat / +30° Incline / -14° Decline) + Olympic Barbell
 */
function buildMinimalBenchRig(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymPureBench';

  const padTopY = 0.46;
  const padThick = 0.056;
  const padCenterY = padTopY - padThick * 0.5;

  // --- Mode A: Flat Bench Pad (exact Y = 0.46 m) ---
  const flatPadGroup = new THREE.Group();
  addBox(flatPadGroup, 0.285, padThick, 0.82, mats.pad, 0, padCenterY, -0.02);
  addBox(flatPadGroup, 0.255, padThick - 0.002, 0.30, mats.padBolster, 0, padCenterY - 0.001, -0.56);
  for (const sgn of [1, -1]) {
    addCyl(flatPadGroup, padThick * 0.47, padThick * 0.47, 0.82, mats.pad, sgn * 0.142, padCenterY, -0.02, Math.PI / 2, 0, 0, 14);
    addCyl(flatPadGroup, padThick * 0.44, padThick * 0.44, 0.29, mats.padBolster, sgn * 0.127, padCenterY - 0.001, -0.56, Math.PI / 2, 0, 0, 14);
  }
  addBox(flatPadGroup, 0.12, 0.024, 1.04, mats.frame, 0, padTopY - padThick - 0.012, -0.15);
  addBox(flatPadGroup, 0.22, 0.010, 1.06, mats.frameDark, 0, padTopY - padThick - 0.004, -0.15);
  addCyl(flatPadGroup, 0.009, 0.009, 0.16, mats.technoYellow, 0, padTopY - padThick - 0.014, 0.32, 0, 0, Math.PI / 2, 14);
  addCyl(flatPadGroup, 0.007, 0.007, 0.14, mats.technoYellow, 0, padTopY - padThick - 0.014, -0.58, 0, 0, Math.PI / 2, 14);
  group.add(flatPadGroup);

  // --- Mode B: +30° Incline Bench Pad (Technogym Pure Adjustable) ---
  const inclinePadGroup = new THREE.Group();
  inclinePadGroup.visible = false;
  // Slightly tilted seat cushion (Z in [+0.02, +0.34])
  const seat = new THREE.Group();
  seat.position.set(0, 0.445, 0.17);
  seat.rotation.x = -0.12;
  addBox(seat, 0.28, 0.052, 0.32, mats.pad, 0, -0.026, 0);
  addBox(seat, 0.16, 0.018, 0.28, mats.frame, 0, -0.060, 0);
  inclinePadGroup.add(seat);
  // +30° inclined backrest pivoting cleanly behind pelvis (hinge at Z = -0.01, Y = 0.44)
  const inclineBack = new THREE.Group();
  inclineBack.position.set(0, 0.44, -0.01);
  inclineBack.rotation.x = 0.52; // +30 deg upward toward -Z!
  addBox(inclineBack, 0.275, 0.054, 0.78, mats.pad, 0, -0.027, -0.39);
  for (const sgn of [1, -1]) {
    addCyl(inclineBack, 0.025, 0.025, 0.78, mats.padBolster, sgn * 0.138, -0.027, -0.39, Math.PI / 2, 0, 0, 12);
  }
  addBox(inclineBack, 0.12, 0.022, 0.72, mats.frame, 0, -0.064, -0.38);
  // Signature yellow Technogym adjustment pin & strut bracket
  addCyl(inclineBack, 0.010, 0.010, 0.22, mats.technoYellow, 0, -0.072, -0.12, 0, 0, Math.PI / 2, 14);
  addCyl(inclineBack, 0.008, 0.008, 0.18, mats.technoYellow, 0, -0.072, -0.58, 0, 0, Math.PI / 2, 14);
  inclinePadGroup.add(inclineBack);
  group.add(inclinePadGroup);

  // --- Mode C: -14° Decline Bench Pad (Technogym Pure Decline) ---
  const declinePadGroup = new THREE.Group();
  declinePadGroup.visible = false;
  const declineBack = new THREE.Group();
  declineBack.position.set(0, 0.50, 0.16);
  declineBack.rotation.x = -0.24; // -14 deg sloping downward toward -Z (head lower than hips)
  addBox(declineBack, 0.28, 0.054, 1.06, mats.pad, 0, -0.027, -0.38);
  for (const sgn of [1, -1]) {
    addCyl(declineBack, 0.025, 0.025, 1.06, mats.padBolster, sgn * 0.140, -0.027, -0.38, Math.PI / 2, 0, 0, 12);
  }
  addBox(declineBack, 0.12, 0.022, 0.96, mats.frame, 0, -0.064, -0.38);
  addCyl(declineBack, 0.009, 0.009, 0.20, mats.technoYellow, 0, -0.070, 0.06, 0, 0, Math.PI / 2, 14);
  declinePadGroup.add(declineBack);
  // Sleek front thigh/knee catch bar with yellow accent collars
  addCyl(declinePadGroup, 0.036, 0.036, 0.44, mats.pad, 0, 0.47, 0.40, 0, 0, Math.PI / 2, 18);
  for (const sgn of [1, -1]) {
    addCyl(declinePadGroup, 0.038, 0.038, 0.008, mats.technoYellow, sgn * 0.21, 0.47, 0.40, 0, 0, Math.PI / 2, 16);
  }
  group.add(declinePadGroup);

  // --- Mode D: Upright Machine Seat + Backrest (Technogym Selection 900 Leg Extension) ---
  const seatPadGroup = new THREE.Group();
  seatPadGroup.visible = false;
  addBox(seatPadGroup, 0.32, padThick, 0.44, mats.pad, 0, padCenterY, 0.22);
  addBox(seatPadGroup, 0.16, 0.022, 0.38, mats.frame, 0, padTopY - padThick - 0.011, 0.22);
  addCyl(seatPadGroup, 0.009, 0.009, 0.20, mats.technoYellow, 0, padTopY - padThick - 0.012, 0.36, 0, 0, Math.PI / 2, 14);
  // Subtle ergonomic upright backrest cleanly behind the torso (tilted 8 deg back, Z = 0.04)
  const seatBack = new THREE.Group();
  seatBack.position.set(0, 0.46, 0.04);
  seatBack.rotation.x = -0.14;
  addBox(seatBack, 0.27, 0.56, 0.052, mats.padBolster, 0, 0.30, -0.04);
  addBox(seatBack, 0.10, 0.50, 0.020, mats.frame, 0, 0.30, -0.076);
  addCyl(seatBack, 0.009, 0.009, 0.16, mats.technoYellow, 0, 0.08, -0.078, 0, 0, Math.PI / 2, 14);
  seatPadGroup.add(seatBack);
  group.add(seatPadGroup);

  const barbell = buildOlympicBarbell(mats, { plateCount: 2, withCableOption: false });
  barbell.position.set(0, 1.04, -0.30);
  group.add(barbell);

  return {
    group,
    barbell,
    setBenchMode(mode) {
      flatPadGroup.visible = mode === 'flat';
      inclinePadGroup.visible = mode === 'incline';
      declinePadGroup.visible = mode === 'decline';
      seatPadGroup.visible = mode === 'seat';
    },
  };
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
 * 6. Pair of Technogym Urethane Round Dumbbells (A0001-UDB)
 */
function buildDumbbellPair(mats) {
  const makeDB = (name) => {
    const db = new THREE.Group();
    db.name = name;
    addCyl(db, 0.0132, 0.0132, 0.145, mats.chrome, 0, 0, 0, Math.PI / 2, 0, 0, 22);
    addCyl(db, 0.0145, 0.0145, 0.095, mats.knurl, 0, 0, 0, Math.PI / 2, 0, 0, 22);

    for (const sgn of [1, -1]) {
      addCyl(db, 0.0195, 0.0195, 0.006, mats.technoYellow, 0, 0, sgn * 0.061, Math.PI / 2, 0, 0, 22);
      addCyl(db, 0.062, 0.062, 0.056, mats.weightPlate, 0, 0, sgn * 0.100, Math.PI / 2, 0, 0, 28);
      addCyl(db, 0.055, 0.062, 0.008, mats.weightPlate, 0, 0, sgn * 0.132, Math.PI / 2, 0, 0, 28);
      addCyl(db, 0.062, 0.055, 0.008, mats.weightPlate, 0, 0, sgn * 0.068, Math.PI / 2, 0, 0, 28);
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
 * 7. Technogym Matte-Black Urethane Kettlebells (Single centered or Dual pair)
 *    Handle center sits at local origin (0,0,0) along local X axis; sphere hangs along local -Y!
 */
function buildKettlebellSet(mats) {
  const makeKB = (name, { scale = 1.0, wideHandle = false } = {}) => {
    const kb = new THREE.Group();
    kb.name = name;
    const hw = wideHandle ? 0.105 : 0.064 * scale;
    // Wide ergonomic competition handle bar along local X at Y = 0
    addCyl(kb, 0.0144 * scale, 0.0144 * scale, hw * 1.92, mats.grip, 0, 0, 0, 0, 0, Math.PI / 2, 22);
    // Twin sleek handle horns curving smoothly down into the bell shoulders
    for (const sgn of [1, -1]) {
      addCyl(kb, 0.0140 * scale, 0.0155 * scale, 0.11 * scale, mats.frame, sgn * (hw * 0.88), -0.055 * scale, 0, 0, 0, sgn * 0.26, 18);
      // Signature Technogym yellow weight-band collars on handle horns
      addCyl(kb, 0.0164 * scale, 0.0164 * scale, 0.010 * scale, mats.technoYellow, sgn * (hw * 0.78), -0.088 * scale, 0, 0, 0, sgn * 0.26, 18);
    }
    // Matte-black urethane spherical bell body hanging cleanly below handle along local -Y
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.092 * scale, 28, 22), mats.weightPlate);
    sphere.scale.set(1.02, 0.96, 0.94);
    sphere.position.set(0, -0.175 * scale, 0);
    kb.add(sphere);
    // Brushed steel recessed front & back medallions + fine yellow ring
    for (const sgn of [1, -1]) {
      addCyl(kb, 0.034 * scale, 0.034 * scale, 0.005, mats.chrome, 0, -0.175 * scale, sgn * 0.085 * scale, Math.PI / 2, 0, 0, 20);
      addTorus(kb, 0.038 * scale, 0.0022, mats.technoYellow, 0, -0.175 * scale, sgn * 0.085 * scale, 0, 0, 0, 8, 22);
    }
    return kb;
  };

  const group = new THREE.Group();
  group.name = 'TechnogymKettlebells';
  const single = makeKB('Kettlebell.Center', { scale: 1.05, wideHandle: true });
  const left = makeKB('Kettlebell.L', { scale: 0.92, wideHandle: false });
  const right = makeKB('Kettlebell.R', { scale: 0.92, wideHandle: false });
  group.add(single, left, right);
  return { group, single, left, right };
}

/**
 * 8. Dynamic Technogym Selection 900 Ankle Roller & Pivoting Cam Arm
 */
function buildLegRollerAttachment(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymSelectionLegRoller';

  const roller = new THREE.Group();
  addCyl(roller, 0.044, 0.044, 0.44, mats.pad, 0, 0, 0, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(roller, 0.045, 0.045, 0.009, mats.technoYellow, sgn * 0.205, 0, 0, 0, 0, Math.PI / 2, 22);
    addCyl(roller, 0.032, 0.032, 0.014, mats.chrome, sgn * 0.224, 0, 0, 0, 0, Math.PI / 2, 18);
  }
  group.add(roller);

  const armGeom = new THREE.CylinderGeometry(0.011, 0.011, 1, 14);
  const armL = new THREE.Mesh(armGeom, mats.frame);
  const armR = new THREE.Mesh(armGeom, mats.frame);
  const hubL = new THREE.Group();
  const hubR = new THREE.Group();
  for (const h of [hubL, hubR]) {
    addCyl(h, 0.032, 0.032, 0.022, mats.frameDark, 0, 0, 0, 0, 0, Math.PI / 2, 20);
    addTorus(h, 0.026, 0.004, mats.technoYellow, 0, 0, 0, 0, Math.PI / 2, 0, 8, 20);
    addCyl(h, 0.010, 0.010, 0.028, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 14);
  }
  group.add(armL, armR, hubL, hubR);

  return { group, roller, armL, armR, hubL, hubR };
}

/**
 * 9. Dynamic Technogym Pure 45° Leg Press Footplate Sled
 */
function buildLegPressSled(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymLegPressSled';

  const plate = new THREE.Group();
  addBox(plate, 0.56, 0.38, 0.028, mats.frame, 0, 0, 0.014);
  addBox(plate, 0.50, 0.32, 0.008, mats.pad, 0, 0, -0.002);
  for (const sgn of [1, -1]) {
    addBox(plate, 0.012, 0.36, 0.032, mats.technoYellow, sgn * 0.282, 0, 0.014);
    addCyl(plate, 0.012, 0.012, 0.52, mats.chrome, sgn * 0.21, 0, 0.28, Math.PI / 2, 0, 0, 16);
    addCyl(plate, 0.020, 0.020, 0.032, mats.frameDark, sgn * 0.21, 0, 0.044, Math.PI / 2, 0, 0, 16);
  }
  group.add(plate);

  return { group, plate };
}

/**
 * 10. Dynamic Technogym Cable Attachments (Seated Row, Triceps Pushdown, Dual Pulley Fly)
 */
function buildCableSystems(mats) {
  const cableGeom = new THREE.CylinderGeometry(0.0030, 0.0030, 1, 10);
  const barGeom = new THREE.CylinderGeometry(0.0142, 0.0142, 1, 20);

  const singleBarGroup = new THREE.Group();
  singleBarGroup.name = 'TechnogymCableBarSystem';
  const handleShaft = new THREE.Mesh(barGeom, mats.chrome);
  const gripL = new THREE.Group();
  const gripR = new THREE.Group();
  for (const g of [gripL, gripR]) {
    addCyl(g, 0.0145, 0.0145, 0.13, mats.grip, 0, 0, 0, 0, 0, 0, 20);
    addCyl(g, 0.0158, 0.0158, 0.008, mats.technoYellow, 0, 0.070, 0, 0, 0, 0, 18);
    addCyl(g, 0.0158, 0.0158, 0.008, mats.technoYellow, 0, -0.070, 0, 0, 0, 0, 18);
  }
  const swivel = new THREE.Group();
  addCyl(swivel, 0.019, 0.019, 0.032, mats.frame, 0, 0, 0, 0, 0, Math.PI / 2, 18);
  addTorus(swivel, 0.018, 0.004, mats.technoYellow, 0, 0, 0, 0, 0, 0, 8, 18);
  const singleCable = new THREE.Mesh(cableGeom, mats.cable);
  const singlePulley = buildPulleyWheel(mats);
  singleBarGroup.add(handleShaft, gripL, gripR, swivel, singleCable, singlePulley);

  const dualGroup = new THREE.Group();
  dualGroup.name = 'TechnogymDualPulleySystem';
  const makeDHandle = () => {
    const h = new THREE.Group();
    addCyl(h, 0.0145, 0.0145, 0.125, mats.grip, 0, 0, 0, 0, 0, Math.PI / 2, 20);
    addCyl(h, 0.0156, 0.0156, 0.007, mats.technoYellow, 0.066, 0, 0, 0, 0, Math.PI / 2, 16);
    addCyl(h, 0.0156, 0.0156, 0.007, mats.technoYellow, -0.066, 0, 0, 0, 0, Math.PI / 2, 16);
    addTorus(h, 0.016, 0.0035, mats.chrome, 0, 0, -0.055, Math.PI / 2, 0, 0, 8, 18);
    return h;
  };
  const dHandleL = makeDHandle();
  const dHandleR = makeDHandle();
  const cableL = new THREE.Mesh(cableGeom, mats.cable);
  const cableR = new THREE.Mesh(cableGeom, mats.cable);
  const pulleyL = buildPulleyWheel(mats);
  const pulleyR = buildPulleyWheel(mats);
  dualGroup.add(dHandleL, dHandleR, cableL, cableR, pulleyL, pulleyR);

  return {
    singleBarGroup,
    handleShaft,
    gripL,
    gripR,
    swivel,
    singleCable,
    singlePulley,
    dualGroup,
    dHandleL,
    dHandleR,
    cableL,
    cableR,
    pulleyL,
    pulleyR,
  };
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
    this.kettlebells = buildKettlebellSet(this.mats);
    this.legRoller = buildLegRollerAttachment(this.mats);
    this.legPressSled = buildLegPressSled(this.mats);
    this.cables = buildCableSystems(this.mats);

    this.root.add(
      this.dipTower.group,
      this.pullupRig.group,
      this.benchRig.group,
      this.powerRig.group,
      this.dumbbells.group,
      this.kettlebells.group,
      this.legRoller.group,
      this.legPressSled.group,
      this.cables.singleBarGroup,
      this.cables.dualGroup
    );

    this.activeKind = 'none';
    this.setActive('none');
  }

  setActive(kind) {
    this.activeKind = kind;
    const isCablePulldown = kind === 'cablePulldown';
    const isFlatBench =
      kind === 'benchPress' ||
      kind === 'benchDumbbells' ||
      kind === 'benchOnly' ||
      kind === 'legCurlMachine' ||
      kind === 'legPressMachine' ||
      kind === 'cableRow';
    const isSeatBench = kind === 'legExtensionMachine';
    const isInclineBench = kind === 'benchInclinePress' || kind === 'benchInclineDumbbells';
    const isDeclineBench = kind === 'benchDeclinePress' || kind === 'benchDeclineDumbbells';
    const showBench = isFlatBench || isSeatBench || isInclineBench || isDeclineBench;

    this.dipTower.group.visible = kind === 'dipTower';
    this.pullupRig.group.visible = kind === 'pullupRig';

    this.benchRig.group.visible = showBench;
    if (isSeatBench) this.benchRig.setBenchMode('seat');
    else if (isInclineBench) this.benchRig.setBenchMode('incline');
    else if (isDeclineBench) this.benchRig.setBenchMode('decline');
    else this.benchRig.setBenchMode('flat');
    this.benchRig.barbell.visible =
      kind === 'benchPress' || kind === 'benchInclinePress' || kind === 'benchDeclinePress';

    this.powerRig.group.visible =
      kind === 'squatRack' ||
      kind === 'deadliftPlatform' ||
      kind === 'freeBarbell' ||
      isCablePulldown;
    if (this.powerRig.barbell.userData.platesGroup) {
      this.powerRig.barbell.userData.platesGroup.visible = !isCablePulldown;
    }
    if (this.powerRig.barbell.userData.cableAttachmentGroup) {
      this.powerRig.barbell.userData.cableAttachmentGroup.visible = isCablePulldown;
    }

    this.dumbbells.group.visible =
      kind === 'dumbbells' ||
      kind === 'benchDumbbells' ||
      kind === 'benchInclineDumbbells' ||
      kind === 'benchDeclineDumbbells';

    const isKBSingle = kind === 'kettlebellSingle';
    const isKBDouble = kind === 'kettlebellDouble';
    this.kettlebells.group.visible = isKBSingle || isKBDouble;
    this.kettlebells.single.visible = isKBSingle;
    this.kettlebells.left.visible = isKBDouble;
    this.kettlebells.right.visible = isKBDouble;

    this.legRoller.group.visible = kind === 'legExtensionMachine' || kind === 'legCurlMachine';
    this.legPressSled.group.visible = kind === 'legPressMachine';
    this.cables.singleBarGroup.visible = kind === 'cableRow' || kind === 'cablePushdown';
    this.cables.dualGroup.visible = kind === 'cableFly';
  }

  /**
   * Synchronizes dynamic Technogym machine/cable contact props to the live posed rig
   * with millimeter precision and zero mesh clipping.
   */
  syncDynamicProps(rig, kind = this.activeKind) {
    if (!rig) return;

    if (kind === 'legExtensionMachine' || kind === 'legCurlMachine') {
      const kL = rig.getBoneWorldPosition('shin.L', _vA);
      const kR = rig.getBoneWorldPosition('shin.R', _vB);
      const aL = rig.getBoneWorldPosition('foot.L', _vC);
      const aR = rig.getBoneWorldPosition('foot.R', _vD);

      const midK = _vE.addVectors(kL, kR).multiplyScalar(0.5);
      const midA = _vF.addVectors(aL, aR).multiplyScalar(0.5);

      const shinDir = new THREE.Vector3().subVectors(midA, midK).normalize();
      // Right-hand cross(shinDir, +X):
      //   - Seated leg extension (shinDir along +Z / -Y): points UP & FORWARD (anterior shin crest!)
      //   - Prone leg curl (shinDir along -Z / +Y): points UP & BACKWARD (posterior Achilles!)
      const contactNormal = new THREE.Vector3().crossVectors(shinDir, new THREE.Vector3(1, 0, 0)).normalize();
      const contactPos = new THREE.Vector3().lerpVectors(midK, midA, 0.78);
      if (kind === 'legExtensionMachine') {
        // Seated facing +Z: shinDir x (+X) points UP & FORWARD onto anterior lower shin crest!
        contactPos.addScaledVector(contactNormal, 0.088);
      } else {
        // Prone facing +Z: (+X) x shinDir (= -contactNormal) points UP / TOWARD GLUTES onto posterior Achilles!
        contactPos.addScaledVector(contactNormal, -0.092);
      }

      this.legRoller.roller.position.copy(contactPos);

      const hubPosL = new THREE.Vector3(0.24, midK.y, midK.z);
      const hubPosR = new THREE.Vector3(-0.24, midK.y, midK.z);
      this.legRoller.hubL.position.copy(hubPosL);
      this.legRoller.hubR.position.copy(hubPosR);

      orientSegmentMesh(this.legRoller.armL, hubPosL, new THREE.Vector3(0.22, contactPos.y, contactPos.z));
      orientSegmentMesh(this.legRoller.armR, hubPosR, new THREE.Vector3(-0.22, contactPos.y, contactPos.z));
    } else if (kind === 'legPressMachine') {
      const fL = rig.getBoneWorldPosition('foot.L', _vA);
      const fR = rig.getBoneWorldPosition('foot.R', _vB);
      const tL = rig.getBoneWorldPosition('toes.L', _vC);
      const tR = rig.getBoneWorldPosition('toes.R', _vD);
      const midAnkle = _vE.addVectors(fL, fR).multiplyScalar(0.5);
      const midToes = _vF.addVectors(tL, tR).multiplyScalar(0.5);

      // Compute exact maximum sole/toe projection along the 45° press axis so 0 toe tips ever poke through!
      const pressAxis = new THREE.Vector3(0, 0.62, 0.785).normalize();
      const soleMid = new THREE.Vector3().lerpVectors(midAnkle, midToes, 0.48);
      const maxProj = Math.max(
        fL.dot(pressAxis),
        fR.dot(pressAxis),
        tL.dot(pressAxis),
        tR.dot(pressAxis)
      );
      const curProj = soleMid.dot(pressAxis);
      const platePos = soleMid.clone().addScaledVector(pressAxis, maxProj - curProj + 0.048);

      this.legPressSled.plate.position.copy(platePos);
      this.legPressSled.plate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pressAxis);
    } else if (kind === 'cableRow' || kind === 'cablePushdown') {
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);

      const barAxis = new THREE.Vector3().subVectors(gL, gR);
      const span = Math.max(0.26, barAxis.length() + 0.16);
      const axisDir = barAxis.length() > 1e-3 ? barAxis.clone().normalize() : new THREE.Vector3(1, 0, 0);

      const endA = mid.clone().addScaledVector(axisDir, span * 0.5);
      const endB = mid.clone().addScaledVector(axisDir, -span * 0.5);
      orientSegmentMesh(this.cables.handleShaft, endB, endA);

      this.cables.gripL.position.copy(gL);
      this.cables.gripL.quaternion.setFromUnitVectors(_up, axisDir);
      this.cables.gripR.position.copy(gR);
      this.cables.gripR.quaternion.setFromUnitVectors(_up, axisDir);
      this.cables.swivel.position.copy(mid);

      // Pushdown overhead pulley sits cleanly FORWARD (+Z = 0.54) in front of the chest/head and inside viewport (Y = 1.90)!
      const anchor =
        kind === 'cableRow'
          ? new THREE.Vector3(0, 0.88, 1.38)
          : new THREE.Vector3(0, 1.88, Math.max(0.52, mid.z + 0.24));
      this.cables.singlePulley.position.copy(anchor);
      orientSegmentMesh(this.cables.singleCable, mid, anchor);
    } else if (kind === 'cableFly') {
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const isBench = Math.abs(rig.bones.get('pelvis').position.y - 0.605) < 0.18;

      const anchorY = isBench ? 0.42 : Math.max(0.45, (gL.y + gR.y) * 0.5 + 0.14);
      const anchorZ = isBench ? (gL.z + gR.z) * 0.5 : (gL.z + gR.z) * 0.5 - 0.10;
      const pL = new THREE.Vector3(1.12, anchorY, anchorZ);
      const pR = new THREE.Vector3(-1.12, anchorY, anchorZ);

      this.cables.pulleyL.position.copy(pL);
      this.cables.pulleyR.position.copy(pR);

      for (const [side, handle, anchor, cable] of [
        ['L', this.cables.dHandleL, pL, this.cables.cableL],
        ['R', this.cables.dHandleR, pR, this.cables.cableR],
      ]) {
        const sock = rig.sockets[`hand.${side}`];
        if (sock) {
          sock.updateWorldMatrix(true, false);
          sock.getWorldPosition(_vC);
          sock.getWorldQuaternion(_quat);
          handle.position.copy(_vC);
          handle.quaternion.copy(_quat);
          orientSegmentMesh(cable, _vC, anchor);
        }
      }
    } else if (kind === 'kettlebellSingle') {
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);
      // Build exact orthonormal basis: local X along hand-to-hand bar axis (+X),
      // local -Y pointing radially outward from shoulders along the centrifugal swing vector!
      const shL = rig.getBoneWorldPosition('upperarm.L', _vD);
      const shR = rig.getBoneWorldPosition('upperarm.R', _vE);
      const shMid = _vF.addVectors(shL, shR).multiplyScalar(0.5);
      const armOut = new THREE.Vector3().subVectors(mid, shMid).normalize();
      const xAxis = new THREE.Vector3(1, 0, 0);
      const yAxis = armOut.clone().negate();
      // Orthogonalize yAxis against xAxis
      yAxis.addScaledVector(xAxis, -yAxis.dot(xAxis)).normalize();
      const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
      const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);

      this.kettlebells.single.position.copy(mid);
      this.kettlebells.single.quaternion.setFromRotationMatrix(basis);
    } else if (kind === 'kettlebellDouble') {
      for (const [side, kb] of [
        ['L', this.kettlebells.left],
        ['R', this.kettlebells.right],
      ]) {
        const sock = rig.sockets[`hand.${side}`];
        if (sock) {
          sock.updateWorldMatrix(true, false);
          sock.getWorldPosition(_vC);
          sock.getWorldQuaternion(_quat);
          kb.position.copy(_vC);
          kb.quaternion.copy(_quat);
          kb.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0, 0)));
        }
      }
    }
  }
}
