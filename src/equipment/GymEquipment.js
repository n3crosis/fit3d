import * as THREE from 'three';

/**
 * Grounded Commercial-Gym Technogym-Inspired 3D Equipment System
 *
 * Models sleek, grounded commercial gym machinery inspired by Technogym
 * Selection 900, Pure Strength, Dual Adjustable Pulley (DAP), and Technogym
 * Urethane Free Weights:
 *   - Full grounded Cable Pulley Towers (matte anthracite shroud, twin brushed-chrome
 *     guide rods, machined steel weight stack + Technogym yellow selector pin,
 *     auto-tracking sliding pulley carriage, and overhead Lat Pulldown cantilever boom)
 *   - Full grounded Adjustable Bench (Flat / +30° Incline / -14° Decline / Upright Seat)
 *     with steel chassis, stabilizer feet, ladder struts & Olympic rack uprights
 *   - Grounded Selection 900 Leg Extension & Lying Leg Curl frames + side weight stack
 *   - Grounded Pure 45° Leg Press A-frame + twin 45° chrome linear guide rails + plate-loaded sled
 *   - Grounded Pull-Up Tower, Parallel Dip Station, and Open-Front Squat Half-Rack
 *   - Minimalist matte-charcoal Technogym Floor Exercise Mat (top flush at Y = 0.000 m)
 *   - Braided dual-tail triceps rope, cable D-handles, cable ankle cuff, Olympic barbells,
 *     beveled round urethane dumbbells & competition kettlebells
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
    shroud: new THREE.MeshStandardMaterial({
      color: 0x1b1f27,
      roughness: 0.42,
      metalness: 0.48,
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
      color: 0x3b4252,
      roughness: 0.36,
      metalness: 0.64,
    }),
  };
}

function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function addCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 22) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addTorus(parent, radius, tube, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, radialSegs = 10, tubularSegs = 24) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, radialSegs, tubularSegs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** Places a unit-height Y-axis cylinder mesh cleanly between world/local points `a` and `b`. */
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

/** Connects two local points with a solid steel structural strut. */
function addStrut(parent, a, b, radius, mat, segs = 14) {
  const geom = new THREE.CylinderGeometry(radius, radius, 1, segs);
  const mesh = new THREE.Mesh(geom, mat);
  orientSegmentMesh(mesh, a, b);
  parent.add(mesh);
  return mesh;
}

function buildPulleyWheel(mats) {
  const g = new THREE.Group();
  addCyl(g, 0.044, 0.044, 0.016, mats.frameDark, 0, 0, 0, 0, 0, Math.PI / 2, 24);
  addTorus(g, 0.043, 0.005, mats.frame, 0, 0, 0, 0, Math.PI / 2, 0, 8, 24);
  addCyl(g, 0.016, 0.016, 0.022, mats.technoYellow, 0, 0, 0, 0, 0, Math.PI / 2, 18);
  addCyl(g, 0.006, 0.006, 0.028, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 14);
  return g;
}

/**
 * Reusable Grounded Technogym Selection / Dual-Adjustable Pulley Tower.
 * Local origin sits at floor (Y = 0.000) directly beneath the front pulley carriage column;
 * local +Z faces toward the athlete, weight stack & steel shroud extend cleanly behind (-Z).
 */
function buildTechnogymCableTower(mats, { height = 2.16, stackPlates = 11, withCarriage = true, withFootplate = false } = {}) {
  const group = new THREE.Group();
  group.name = 'TechnogymCableTower';

  // Grounded heavy base chassis & rubber stabilizer feet (flush at Y = 0.000)
  addBox(group, 0.56, 0.032, 0.52, mats.frameDark, 0, 0.016, -0.22);
  addBox(group, 0.48, 0.014, 0.44, mats.frame, 0, 0.039, -0.22);
  for (const sgn of [1, -1]) {
    addBox(group, 0.08, 0.012, 0.56, mats.grip, sgn * 0.25, 0.006, -0.22);
  }

  // Twin side matte-anthracite tower uprights + rear shroud panel
  const colH = height - 0.06;
  for (const sgn of [1, -1]) {
    addBox(group, 0.048, colH, 0.064, mats.frame, sgn * 0.23, 0.03 + colH * 0.5, -0.24);
    // Subtle vertical Technogym yellow accent line on outer face of shroud
    addBox(group, 0.005, colH * 0.72, 0.010, mats.technoYellow, sgn * 0.256, 0.03 + colH * 0.54, -0.24);
  }
  // Sleek rear brushed-anthracite weight-stack shroud panel
  addBox(group, 0.46, colH * 0.88, 0.022, mats.shroud, 0, 0.04 + colH * 0.44, -0.43);

  // Top crown beam housing the upper redirect pulleys
  addBox(group, 0.54, 0.085, 0.48, mats.frame, 0, height - 0.042, -0.22);
  addBox(group, 0.55, 0.012, 0.016, mats.technoYellow, 0, height - 0.042, 0.022);

  // Twin brushed-chrome internal guide rods + machined steel weight stack
  for (const sgn of [1, -1]) {
    addCyl(group, 0.010, 0.010, colH - 0.04, mats.chrome, sgn * 0.105, 0.04 + colH * 0.5, -0.24, 0, 0, 0, 12);
  }
  // Center selector stem
  addCyl(group, 0.009, 0.009, 0.96, mats.chrome, 0, 0.56, -0.24, 0, 0, 0, 10);
  // Machined matte-black steel weight stack plates with crisp gaps + yellow selector pin
  for (let i = 0; i < stackPlates; i++) {
    const py = 0.11 + i * 0.056;
    addBox(group, 0.34, 0.046, 0.14, i === stackPlates - 1 ? mats.frame : mats.weightPlate, 0, py, -0.24);
    if (i === 5) {
      // Signature Technogym yellow weight selector pin
      addCyl(group, 0.009, 0.009, 0.055, mats.technoYellow, 0, py, -0.15, Math.PI / 2, 0, 0, 12);
      addCyl(group, 0.018, 0.016, 0.016, mats.technoYellow, 0, py, -0.125, Math.PI / 2, 0, 0, 14);
    }
  }
  // Internal cable rising from top plate into crown beam
  addCyl(group, 0.0032, 0.0032, height - 0.78, mats.cable, 0, 0.74 + (height - 0.78) * 0.5, -0.24, 0, 0, 0, 8);

  // Front brushed-chrome vertical pulley-carriage rail + numbered index strip
  let carriage = null;
  let frontCable = null;
  if (withCarriage) {
    addCyl(group, 0.018, 0.018, colH - 0.02, mats.chrome, 0, 0.03 + colH * 0.5, 0.0, 0, 0, 0, 16);
    addBox(group, 0.042, colH - 0.04, 0.042, mats.frameDark, 0, 0.03 + colH * 0.5, -0.048);

    // Sliding pulley carriage bracket (moves smoothly to anchor.y)
    carriage = new THREE.Group();
    addBox(carriage, 0.072, 0.12, 0.085, mats.frame, 0, 0, -0.006);
    // Yellow pull-pin adjustment knob on side of carriage
    addCyl(carriage, 0.014, 0.012, 0.042, mats.technoYellow, 0.052, 0, -0.006, 0, 0, Math.PI / 2, 14);
    // Pulley yoke extending forward to local Z = +0.068 (where the wheel sits!)
    for (const sgn of [1, -1]) {
      addBox(carriage, 0.008, 0.058, 0.088, mats.frameDark, sgn * 0.020, 0, 0.046);
    }
    const wheel = buildPulleyWheel(mats);
    wheel.position.set(0, 0, 0.070);
    carriage.add(wheel);
    carriage.position.set(0, 1.40, 0);
    group.add(carriage);

    // Vertical feed cable running cleanly from crown beam down to sliding carriage
    frontCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), mats.cable);
    group.add(frontCable);
  }

  // Optional angled brushed-steel low-row footplate bracket (shown on Seated Cable Row)
  let footplate = null;
  if (withFootplate) {
    footplate = new THREE.Group();
    footplate.visible = false;
    addBox(footplate, 0.44, 0.03, 0.24, mats.frameDark, 0, 0.015, 0.12);
    const plate = new THREE.Group();
    plate.position.set(0, 0.19, 0.16);
    plate.rotation.x = -0.58;
    addBox(plate, 0.44, 0.26, 0.022, mats.frame, 0, 0, 0);
    addBox(plate, 0.38, 0.20, 0.008, mats.grip, 0, 0, 0.013);
    addBox(plate, 0.40, 0.010, 0.014, mats.technoYellow, 0, 0.12, 0.012);
    footplate.add(plate);
    group.add(footplate);
  }

  return {
    group,
    carriage,
    frontCable,
    footplate,
    height,
    /** Positions tower on floor behind world `anchor` facing `yaw` and slides carriage to `anchor.y`. */
    syncToAnchor(anchor, yaw) {
      const offset = 0.070;
      group.position.set(
        anchor.x - Math.sin(yaw) * offset,
        0,
        anchor.z - Math.cos(yaw) * offset
      );
      group.rotation.set(0, yaw, 0);
      if (carriage) {
        const cy = THREE.MathUtils.clamp(anchor.y, 0.11, height - 0.12);
        carriage.position.y = cy;
        if (frontCable) {
          orientSegmentMesh(
            frontCable,
            new THREE.Vector3(0, cy + 0.04, 0.048),
            new THREE.Vector3(0, height - 0.05, 0.012)
          );
        }
      }
    },
  };
}

/**
 * 1. Grounded Technogym Pure Parallel Dip Station (Handles at X = ±0.30, Y = 1.08, Z = +0.08)
 */
function buildMinimalDipHandles(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymDipStation';

  const handleY = 1.08;
  const handleZ = 0.08;

  // Heavy grounded rear U-base resting flush at Y = 0.000 (wide & open in center for clear leg hang)
  addBox(group, 0.72, 0.042, 0.068, mats.frameDark, 0, 0.021, -0.34);
  for (const sgn of [1, -1]) {
    const hx = sgn * 0.30;
    const baseX = sgn * 0.34;
    // Ground floor rail + rubber end caps
    addBox(group, 0.064, 0.042, 0.74, mats.frameDark, baseX, 0.021, -0.02);
    addBox(group, 0.072, 0.016, 0.09, mats.grip, baseX, 0.008, 0.34);
    addBox(group, 0.072, 0.016, 0.09, mats.grip, baseX, 0.008, -0.36);

    // Sleek angled rear steel upright rising cleanly from rear base to behind handles
    addStrut(
      group,
      new THREE.Vector3(baseX, 0.04, -0.30),
      new THREE.Vector3(hx, handleY, -0.18),
      0.028,
      mats.frame,
      16
    );
    // Horizontal cantilever support tube behind handle
    addStrut(
      group,
      new THREE.Vector3(hx, handleY - 0.08, -0.20),
      new THREE.Vector3(hx, handleY, -0.13),
      0.020,
      mats.frameDark,
      14
    );
    // Technogym yellow brand stripe on outer column
    addBox(group, 0.008, 0.26, 0.014, mats.technoYellow, baseX + sgn * 0.012, 0.56, -0.25);

    // Parallel ergonomic dip handles (exact X = ±0.30, Y = 1.08, Z = +0.08)
    addCyl(group, 0.0128, 0.0128, 0.42, mats.chrome, hx, handleY, handleZ, Math.PI / 2, 0, 0, 28);
    addCyl(group, 0.0145, 0.0145, 0.25, mats.grip, hx, handleY, handleZ, Math.PI / 2, 0, 0, 28);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, hx, handleY, handleZ + 0.130, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, hx, handleY, handleZ - 0.130, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0172, 0.0160, 0.022, mats.frame, hx, handleY, handleZ + 0.21, Math.PI / 2, 0, 0, 24);
    addCyl(group, 0.0160, 0.0172, 0.022, mats.frame, hx, handleY, handleZ - 0.21, Math.PI / 2, 0, 0, 24);
  }
  // Rear structural crossbar + subtle step-up foot bar cleanly behind legs (Z = -0.26)
  addBox(group, 0.64, 0.044, 0.044, mats.frame, 0, 0.54, -0.26);
  addCyl(group, 0.016, 0.016, 0.62, mats.knurl, 0, 0.24, -0.32, 0, 0, Math.PI / 2, 16);

  return {
    group,
    kneePadGroup: new THREE.Group(),
    padCushion: null,
    setKneePad() {},
    setKneePadVisible() {},
  };
}

/**
 * 2. Grounded Technogym Pure / Artis Pull-Up Rig (Overhead Bar at Y = 2.18, Z = +0.16)
 */
function buildMinimalPullUpBar(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymPullUpRig';

  const barZ = 0.16;
  const barY = 2.18;

  // Twin grounded matte-anthracite vertical steel uprights + base foot skids (flush at Y = 0.000)
  for (const sgn of [1, -1]) {
    const ux = sgn * 0.64;
    // Heavy floor rail + rubber feet
    addBox(group, 0.072, 0.044, 0.86, mats.frameDark, ux, 0.022, barZ - 0.04);
    addBox(group, 0.080, 0.014, 0.10, mats.grip, ux, 0.007, barZ + 0.36);
    addBox(group, 0.080, 0.014, 0.10, mats.grip, ux, 0.007, barZ - 0.44);
    // Main vertical steel post
    addBox(group, 0.064, 2.22, 0.064, mats.frame, ux, 1.13, barZ);
    // Sleek yellow vertical stripe + rear stabilizer gusset
    addBox(group, 0.006, 0.56, 0.014, mats.technoYellow, ux + sgn * 0.033, 1.54, barZ);
    addStrut(
      group,
      new THREE.Vector3(ux, 0.04, barZ - 0.38),
      new THREE.Vector3(ux, 0.52, barZ),
      0.022,
      mats.frameDark,
      14
    );
    // Top cap + bar mounting flange
    addBox(group, 0.076, 0.028, 0.076, mats.frameDark, ux, 2.24, barZ);
  }
  // Low rear cross-tie beam (well behind hanging legs at Z = -0.26)
  addBox(group, 1.28, 0.046, 0.046, mats.frameDark, 0, 0.046, barZ - 0.38);

  // Overhead Pull-Up Bar (exact Y = 2.18, Z = +0.16)
  addCyl(group, 0.0130, 0.0130, 1.24, mats.frame, 0, barY, barZ, 0, 0, Math.PI / 2, 28);
  addCyl(group, 0.0132, 0.0132, 0.34, mats.chrome, 0, barY, barZ, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(group, 0.0145, 0.0145, 0.25, mats.grip, sgn * 0.36, barY, barZ, 0, 0, Math.PI / 2, 28);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, sgn * 0.23, barY, barZ, 0, 0, Math.PI / 2, 24);
    addCyl(group, 0.0156, 0.0156, 0.008, mats.technoYellow, sgn * 0.49, barY, barZ, 0, 0, Math.PI / 2, 24);
    addCyl(group, 0.022, 0.020, 0.036, mats.frameDark, sgn * 0.60, barY, barZ, 0, 0, Math.PI / 2, 24);
  }

  return { group };
}

/**
 * 3. Technogym Olympic Barbell & Beveled Urethane Bumper Plates (FD-UP)
 *    Includes toggleable sleek Lat-Pulldown swivel attachment (cable syncs dynamically to fixed boom pulley!).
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
    bar.add(cableAttachmentGroup);
  }

  bar.userData.platesGroup = platesGroup;
  bar.userData.cableAttachmentGroup = cableAttachmentGroup;
  return bar;
}

/**
 * 4. Grounded Technogym Pure Adjustable Bench (Flat / +30° Incline / -14° Decline / Upright Seat)
 *    + Grounded Olympic Bench Press Rack Uprights + Olympic Barbell
 */
function buildMinimalBenchRig(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymPureBench';

  const padTopY = 0.46;
  const padThick = 0.056;
  const padCenterY = padTopY - padThick * 0.5;

  // Helper: grounded heavy T-foot resting flush at Y = 0.000
  const addBenchFoot = (parent, width, zPos) => {
    addBox(parent, width, 0.036, 0.064, mats.frameDark, 0, 0.024, zPos);
    for (const sgn of [1, -1]) {
      addBox(parent, 0.068, 0.014, 0.078, mats.grip, sgn * (width * 0.5 - 0.02), 0.007, zPos);
    }
  };

  // --- Mode A: Grounded Flat Bench (exact pad top Y = 0.46 m) ---
  const flatPadGroup = new THREE.Group();
  addBox(flatPadGroup, 0.285, padThick, 0.82, mats.pad, 0, padCenterY, -0.02);
  addBox(flatPadGroup, 0.255, padThick - 0.002, 0.30, mats.padBolster, 0, padCenterY - 0.001, -0.56);
  for (const sgn of [1, -1]) {
    addCyl(flatPadGroup, padThick * 0.47, padThick * 0.47, 0.82, mats.pad, sgn * 0.142, padCenterY, -0.02, Math.PI / 2, 0, 0, 14);
    addCyl(flatPadGroup, padThick * 0.44, padThick * 0.44, 0.29, mats.padBolster, sgn * 0.127, padCenterY - 0.001, -0.56, Math.PI / 2, 0, 0, 14);
  }
  // Under-pad structural frame + grounded front & rear steel legs + floor stabilizer feet!
  addBox(flatPadGroup, 0.12, 0.032, 1.04, mats.frame, 0, padTopY - padThick - 0.018, -0.15);
  addBox(flatPadGroup, 0.22, 0.010, 1.06, mats.frameDark, 0, padTopY - padThick - 0.004, -0.15);
  addCyl(flatPadGroup, 0.009, 0.009, 0.16, mats.technoYellow, 0, padTopY - padThick - 0.018, 0.30, 0, 0, Math.PI / 2, 14);
  addCyl(flatPadGroup, 0.007, 0.007, 0.14, mats.technoYellow, 0, padTopY - padThick - 0.018, -0.58, 0, 0, Math.PI / 2, 14);
  // Front & rear support columns down to floor (Z=+0.28 clears bench-press feet at Z=+0.52!)
  addBox(flatPadGroup, 0.072, 0.35, 0.072, mats.frame, 0, 0.20, 0.26);
  addBox(flatPadGroup, 0.072, 0.35, 0.072, mats.frame, 0, 0.20, -0.58);
  addBox(flatPadGroup, 0.056, 0.044, 0.86, mats.frameDark, 0, 0.068, -0.16);
  addBenchFoot(flatPadGroup, 0.38, 0.26);
  addBenchFoot(flatPadGroup, 0.44, -0.58);
  // Sleek Technogym yellow front carry handle & rear transport casters
  addCyl(flatPadGroup, 0.010, 0.010, 0.13, mats.technoYellow, 0, 0.075, 0.33, 0, 0, Math.PI / 2, 12);
  for (const sgn of [1, -1]) {
    addCyl(flatPadGroup, 0.028, 0.028, 0.016, mats.frameDark, sgn * 0.23, 0.032, -0.60, 0, 0, Math.PI / 2, 16);
  }
  group.add(flatPadGroup);

  // --- Mode B: Grounded +30° Incline Bench (Technogym Pure Adjustable) ---
  const inclinePadGroup = new THREE.Group();
  inclinePadGroup.visible = false;
  // Grounded chassis spine + front/rear feet
  addBox(inclinePadGroup, 0.076, 0.056, 0.94, mats.frameDark, 0, 0.064, -0.18);
  addBenchFoot(inclinePadGroup, 0.38, 0.26);
  addBenchFoot(inclinePadGroup, 0.46, -0.62);
  addBox(inclinePadGroup, 0.068, 0.32, 0.068, mats.frame, 0, 0.23, 0.16);
  // Telescopic chrome ladder strut supporting +30° backrest cleanly from floor beam!
  addStrut(
    inclinePadGroup,
    new THREE.Vector3(0, 0.08, -0.50),
    new THREE.Vector3(0, 0.57, -0.35),
    0.022,
    mats.chrome,
    14
  );
  addBox(inclinePadGroup, 0.09, 0.052, 0.26, mats.frame, 0, 0.09, -0.44);
  addCyl(inclinePadGroup, 0.011, 0.011, 0.13, mats.technoYellow, 0, 0.10, -0.50, 0, 0, Math.PI / 2, 12);

  const seat = new THREE.Group();
  seat.position.set(0, 0.445, 0.17);
  seat.rotation.x = -0.12;
  addBox(seat, 0.28, 0.052, 0.32, mats.pad, 0, -0.026, 0);
  addBox(seat, 0.16, 0.018, 0.28, mats.frame, 0, -0.060, 0);
  inclinePadGroup.add(seat);

  const inclineBack = new THREE.Group();
  inclineBack.position.set(0, 0.44, -0.01);
  inclineBack.rotation.x = 0.52; // +30 deg upward toward -Z!
  addBox(inclineBack, 0.275, 0.054, 0.78, mats.pad, 0, -0.027, -0.39);
  for (const sgn of [1, -1]) {
    addCyl(inclineBack, 0.025, 0.025, 0.78, mats.padBolster, sgn * 0.138, -0.027, -0.39, Math.PI / 2, 0, 0, 12);
  }
  addBox(inclineBack, 0.12, 0.022, 0.72, mats.frame, 0, -0.064, -0.38);
  addCyl(inclineBack, 0.010, 0.010, 0.22, mats.technoYellow, 0, -0.072, -0.12, 0, 0, Math.PI / 2, 14);
  addCyl(inclineBack, 0.008, 0.008, 0.18, mats.technoYellow, 0, -0.072, -0.58, 0, 0, Math.PI / 2, 14);
  inclinePadGroup.add(inclineBack);
  group.add(inclinePadGroup);

  // --- Mode C: Grounded -14° Decline Bench (Technogym Pure Decline) ---
  const declinePadGroup = new THREE.Group();
  declinePadGroup.visible = false;
  addBox(declinePadGroup, 0.076, 0.056, 1.04, mats.frameDark, 0, 0.064, -0.10);
  addBenchFoot(declinePadGroup, 0.38, 0.38);
  addBenchFoot(declinePadGroup, 0.44, -0.58);
  // Tall front post + lower rear post + front leg-catch upright!
  addBox(declinePadGroup, 0.068, 0.38, 0.068, mats.frame, 0, 0.26, 0.14);
  addBox(declinePadGroup, 0.064, 0.24, 0.064, mats.frame, 0, 0.18, -0.52);
  addBox(declinePadGroup, 0.054, 0.42, 0.054, mats.frame, 0, 0.27, 0.40);

  const declineBack = new THREE.Group();
  declineBack.position.set(0, 0.50, 0.16);
  declineBack.rotation.x = -0.24; // -14 deg sloping downward toward -Z
  addBox(declineBack, 0.28, 0.054, 1.06, mats.pad, 0, -0.027, -0.38);
  for (const sgn of [1, -1]) {
    addCyl(declineBack, 0.025, 0.025, 1.06, mats.padBolster, sgn * 0.140, -0.027, -0.38, Math.PI / 2, 0, 0, 12);
  }
  addBox(declineBack, 0.12, 0.022, 0.96, mats.frame, 0, -0.064, -0.38);
  addCyl(declineBack, 0.009, 0.009, 0.20, mats.technoYellow, 0, -0.070, 0.06, 0, 0, Math.PI / 2, 14);
  declinePadGroup.add(declineBack);
  // Padded knee catch roller supported cleanly by the front upright post
  addCyl(declinePadGroup, 0.036, 0.036, 0.44, mats.pad, 0, 0.47, 0.40, 0, 0, Math.PI / 2, 18);
  for (const sgn of [1, -1]) {
    addCyl(declinePadGroup, 0.038, 0.038, 0.008, mats.technoYellow, sgn * 0.21, 0.47, 0.40, 0, 0, Math.PI / 2, 16);
  }
  group.add(declinePadGroup);

  // --- Mode D: Grounded Upright Machine Seat + Backrest (Technogym Selection 900 Leg Extension) ---
  const seatPadGroup = new THREE.Group();
  seatPadGroup.visible = false;
  addBox(seatPadGroup, 0.32, padThick, 0.44, mats.pad, 0, padCenterY, 0.22);
  addBox(seatPadGroup, 0.16, 0.026, 0.38, mats.frame, 0, padTopY - padThick - 0.013, 0.22);
  addCyl(seatPadGroup, 0.009, 0.009, 0.20, mats.technoYellow, 0, padTopY - padThick - 0.014, 0.36, 0, 0, Math.PI / 2, 14);
  // Grounded seat pedestal & base chassis
  addBox(seatPadGroup, 0.088, 0.36, 0.11, mats.frame, 0, 0.21, 0.16);
  addBox(seatPadGroup, 0.12, 0.044, 0.72, mats.frameDark, 0, 0.022, 0.14);
  addBenchFoot(seatPadGroup, 0.46, 0.44);
  addBenchFoot(seatPadGroup, 0.46, -0.18);
  // Side grip stabilizer handles beside hips (where athlete's hands grip on Leg Extension!)
  for (const sgn of [1, -1]) {
    addStrut(
      seatPadGroup,
      new THREE.Vector3(sgn * 0.12, 0.38, 0.20),
      new THREE.Vector3(sgn * 0.23, 0.43, 0.20),
      0.012,
      mats.frame,
      12
    );
    addCyl(seatPadGroup, 0.014, 0.014, 0.22, mats.grip, sgn * 0.23, 0.44, 0.22, Math.PI / 2, 0, 0, 16);
    addCyl(seatPadGroup, 0.0155, 0.0155, 0.008, mats.technoYellow, sgn * 0.23, 0.44, 0.33, Math.PI / 2, 0, 0, 14);
  }
  const seatBack = new THREE.Group();
  seatBack.position.set(0, 0.46, 0.04);
  seatBack.rotation.x = -0.14;
  addBox(seatBack, 0.27, 0.56, 0.052, mats.padBolster, 0, 0.30, -0.04);
  addBox(seatBack, 0.10, 0.50, 0.024, mats.frame, 0, 0.30, -0.078);
  addCyl(seatBack, 0.009, 0.009, 0.16, mats.technoYellow, 0, 0.08, -0.080, 0, 0, Math.PI / 2, 14);
  seatPadGroup.add(seatBack);
  // Structural tie connecting upright backrest cleanly to seat pedestal
  addStrut(
    seatPadGroup,
    new THREE.Vector3(0, 0.20, 0.12),
    new THREE.Vector3(0, 0.48, -0.05),
    0.026,
    mats.frame,
    14
  );
  group.add(seatPadGroup);

  // --- Mode E: Grounded +12° Reclined Leg Press Seat + Backrest ---
  const legPressPadGroup = new THREE.Group();
  legPressPadGroup.visible = false;
  addBox(legPressPadGroup, 0.080, 0.052, 0.94, mats.frameDark, 0, 0.056, -0.18);
  addBenchFoot(legPressPadGroup, 0.42, 0.26);
  addBenchFoot(legPressPadGroup, 0.46, -0.60);
  addBox(legPressPadGroup, 0.068, 0.36, 0.068, mats.frame, 0, 0.24, 0.16);
  addStrut(
    legPressPadGroup,
    new THREE.Vector3(0, 0.08, -0.56),
    new THREE.Vector3(0, 0.56, -0.44),
    0.024,
    mats.frame,
    14
  );
  // Reclined backrest (+12 deg upward toward -Z matching pelvis pitch = -78 deg!)
  const lpBack = new THREE.Group();
  lpBack.position.set(0, 0.46, 0.16);
  lpBack.rotation.x = 0.21; // +12 deg upward toward -Z
  addBox(lpBack, 0.30, 0.056, 0.96, mats.pad, 0, -0.028, -0.34);
  for (const sgn of [1, -1]) {
    addCyl(lpBack, 0.026, 0.026, 0.96, mats.padBolster, sgn * 0.150, -0.028, -0.34, Math.PI / 2, 0, 0, 12);
    // Side stabilizer grip handles beside hips!
    addCyl(lpBack, 0.014, 0.014, 0.22, mats.grip, sgn * 0.22, -0.015, 0.0, Math.PI / 2, 0, 0, 14);
    addCyl(lpBack, 0.0155, 0.0155, 0.008, mats.technoYellow, sgn * 0.22, -0.015, 0.11, Math.PI / 2, 0, 0, 14);
  }
  addBox(lpBack, 0.14, 0.024, 0.90, mats.frame, 0, -0.066, -0.34);
  legPressPadGroup.add(lpBack);
  group.add(legPressPadGroup);

  // --- Grounded Olympic Bench Rack Uprights (shown on Barbell Bench Press modes) ---
  const benchRackGroup = new THREE.Group();
  benchRackGroup.name = 'TechnogymOlympicBenchRack';
  benchRackGroup.visible = false;
  for (const sgn of [1, -1]) {
    const rx = sgn * 0.60;
    // Floor runner + upright steel column behind head end (Z = -0.78 -> clear of pullover/skull crusher!)
    addBox(benchRackGroup, 0.064, 0.042, 0.64, mats.frameDark, rx, 0.021, -0.62);
    addBox(benchRackGroup, 0.058, 1.32, 0.064, mats.frame, rx, 0.68, -0.78);
    addBox(benchRackGroup, 0.006, 0.34, 0.012, mats.technoYellow, rx + sgn * 0.030, 0.88, -0.78);
    // J-cup barbell catches (two heights: flat & incline)
    for (const jy of [0.96, 1.18]) {
      addBox(benchRackGroup, 0.048, 0.024, 0.10, mats.frameDark, rx, jy, -0.71);
      addBox(benchRackGroup, 0.048, 0.056, 0.020, mats.technoYellow, rx, jy + 0.024, -0.665);
    }
    // Diagonal rear gusset
    addStrut(
      benchRackGroup,
      new THREE.Vector3(rx, 0.04, -0.34),
      new THREE.Vector3(rx, 0.42, -0.76),
      0.020,
      mats.frameDark,
      12
    );
  }
  addBox(benchRackGroup, 1.24, 0.044, 0.048, mats.frameDark, 0, 0.044, -0.78);
  group.add(benchRackGroup);

  const barbell = buildOlympicBarbell(mats, { plateCount: 2, withCableOption: false });
  barbell.position.set(0, 1.04, -0.30);
  group.add(barbell);

  return {
    group,
    barbell,
    benchRackGroup,
    setBenchMode(mode) {
      flatPadGroup.visible = mode === 'flat';
      inclinePadGroup.visible = mode === 'incline';
      declinePadGroup.visible = mode === 'decline';
      seatPadGroup.visible = mode === 'seat';
      legPressPadGroup.visible = mode === 'legPress';
    },
  };
}

/**
 * 5. Technogym Free Olympic Barbell, Grounded Open-Front Squat Half-Rack & Swappable Lat Pulldown Bar
 */
function buildMinimalBarbellRig(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymBarbellRig';

  // Sleek open-front Technogym Pure Half-Rack (shown on squatRack mode; sits cleanly behind athlete at Z = -0.46)
  const rackGroup = new THREE.Group();
  rackGroup.name = 'TechnogymPureHalfRack';
  rackGroup.visible = false;
  for (const sgn of [1, -1]) {
    const ux = sgn * 0.62;
    // Heavy floor skids completely outside squat/sumo stance (X = ±0.62)
    addBox(rackGroup, 0.072, 0.044, 0.96, mats.frameDark, ux, 0.022, -0.34);
    addBox(rackGroup, 0.078, 0.014, 0.10, mats.grip, ux, 0.007, 0.12);
    addBox(rackGroup, 0.078, 0.014, 0.10, mats.grip, ux, 0.007, -0.80);
    // Main vertical column
    addBox(rackGroup, 0.068, 2.12, 0.068, mats.frame, ux, 1.08, -0.48);
    // Technogym yellow stripe & laser-numbered chrome accent
    addBox(rackGroup, 0.006, 0.62, 0.014, mats.technoYellow, ux + sgn * 0.035, 1.38, -0.48);
    // J-cup barbell hook at shoulder rack height
    addBox(rackGroup, 0.056, 0.028, 0.11, mats.frameDark, ux, 1.38, -0.40);
    addBox(rackGroup, 0.056, 0.062, 0.020, mats.technoYellow, ux, 1.405, -0.35);
    // Rear diagonal support & plate storage peg
    addStrut(
      rackGroup,
      new THREE.Vector3(ux, 0.04, -0.78),
      new THREE.Vector3(ux, 0.68, -0.48),
      0.022,
      mats.frameDark,
      12
    );
    addCyl(rackGroup, 0.022, 0.022, 0.24, mats.chrome, ux + sgn * 0.14, 0.42, -0.52, 0, 0, Math.PI / 2, 16);
  }
  // Overhead cross-bridge & low rear tie beam
  addBox(rackGroup, 1.30, 0.056, 0.056, mats.frame, 0, 2.12, -0.48);
  addBox(rackGroup, 1.28, 0.048, 0.048, mats.frameDark, 0, 0.048, -0.78);

  const barbell = buildOlympicBarbell(mats, { plateCount: 2, withCableOption: true });
  barbell.position.set(0, 1.42, -0.04);
  group.add(rackGroup, barbell);

  return { group, rackGroup, barbell };
}

/**
 * 6. Grounded Technogym Selection 900 Lat Pulldown Station
 *    (Seat + Thigh Hold-Down Rollers + Cable Weight-Stack Tower + Overhead Cantilever Boom + Dynamic Cable)
 */
function buildLatPulldownStation(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymLatPulldownStation';

  // Grounded cable weight-stack tower standing cleanly in front of seated athlete at Z = +0.86
  const tower = buildTechnogymCableTower(mats, { height: 2.26, stackPlates: 11, withCarriage: false });
  tower.group.position.set(0, 0, 0.86);
  tower.group.rotation.y = Math.PI; // Weight stack behind (+Z), front faces athlete (-Z)
  group.add(tower.group);

  // Overhead steel cantilever boom extending cleanly back from tower top (Z = +0.86) to above bar (Z = +0.06)
  addBox(group, 0.084, 0.088, 0.92, mats.frame, 0, 2.24, 0.48);
  addBox(group, 0.090, 0.012, 0.84, mats.technoYellow, 0, 2.24, 0.46);
  // Diagonal brace under boom
  addStrut(
    group,
    new THREE.Vector3(0, 1.88, 0.84),
    new THREE.Vector3(0, 2.20, 0.48),
    0.024,
    mats.frameDark,
    14
  );
  // Fixed overhead pulley yoke & wheel right at (0, 2.18, 0.06)
  for (const sgn of [1, -1]) {
    addBox(group, 0.008, 0.072, 0.056, mats.frameDark, sgn * 0.022, 2.18, 0.06);
  }
  const topPulley = buildPulleyWheel(mats);
  topPulley.position.set(0, 2.16, 0.06);
  group.add(topPulley);

  // Low floor frame beam connecting cable tower to seated bench pedestal (flush at Y = 0.000)
  addBox(group, 0.092, 0.044, 1.12, mats.frameDark, 0, 0.022, 0.24);
  addBox(group, 0.44, 0.036, 0.064, mats.frameDark, 0, 0.022, -0.24);

  // Grounded Lat Pulldown Seat (top flush at Y = 0.46 m under athlete's pelvis at Z = -0.10)
  addBox(group, 0.076, 0.37, 0.092, mats.frame, 0, 0.22, -0.08);
  addBox(group, 0.30, 0.056, 0.40, mats.pad, 0, 0.432, -0.06);
  addBox(group, 0.16, 0.022, 0.34, mats.frame, 0, 0.394, -0.06);

  // Center thigh hold-down stanchion + twin padded knee/thigh lock rollers (cleanly above knees at Y = 0.67, Z = +0.26)
  addBox(group, 0.056, 0.66, 0.056, mats.frame, 0, 0.35, 0.26);
  addCyl(group, 0.011, 0.011, 0.11, mats.technoYellow, 0, 0.56, 0.26, 0, 0, Math.PI / 2, 12);
  addCyl(group, 0.044, 0.044, 0.46, mats.pad, 0, 0.67, 0.26, 0, 0, Math.PI / 2, 20);
  for (const sgn of [1, -1]) {
    addCyl(group, 0.046, 0.046, 0.008, mats.technoYellow, sgn * 0.22, 0.67, 0.26, 0, 0, Math.PI / 2, 18);
  }

  // Dynamic taut cable from moving lat bar swivel straight up to fixed overhead pulley (0, 2.16, 0.06)
  const liveCable = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 1, 10), mats.cable);
  group.add(liveCable);

  return { group, topPulley, liveCable, anchorPos: new THREE.Vector3(0, 2.16, 0.06) };
}

/**
 * 7. Pair of Technogym Urethane Round Dumbbells (A0001-UDB)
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
 * 8. Technogym Matte-Black Urethane Kettlebells (Single centered or Dual pair)
 */
function buildKettlebellSet(mats) {
  const makeKB = (name, { scale = 1.0, wideHandle = false } = {}) => {
    const kb = new THREE.Group();
    kb.name = name;
    const hw = wideHandle ? 0.105 : 0.064 * scale;
    addCyl(kb, 0.0144 * scale, 0.0144 * scale, hw * 1.92, mats.grip, 0, 0, 0, 0, 0, Math.PI / 2, 22);
    for (const sgn of [1, -1]) {
      addCyl(kb, 0.0140 * scale, 0.0155 * scale, 0.11 * scale, mats.frame, sgn * (hw * 0.88), -0.055 * scale, 0, 0, 0, sgn * 0.26, 18);
      addCyl(kb, 0.0164 * scale, 0.0164 * scale, 0.010 * scale, mats.technoYellow, sgn * (hw * 0.78), -0.088 * scale, 0, 0, 0, sgn * 0.26, 18);
    }
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.092 * scale, 28, 22), mats.weightPlate);
    sphere.scale.set(1.02, 0.96, 0.94);
    sphere.position.set(0, -0.175 * scale, 0);
    kb.add(sphere);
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
 * 9. Grounded Technogym Selection 900 Leg Extension & Lying Leg Curl Mechanism
 *    (Ankle Roller, Pivoting Cam Arms, Grounded Stanchion Columns + Far-Side Weight-Stack Tower!)
 */
function buildLegRollerAttachment(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymSelectionLegMachine';

  // Dynamic ankle roller pad
  const roller = new THREE.Group();
  addCyl(roller, 0.044, 0.044, 0.44, mats.pad, 0, 0, 0, 0, 0, Math.PI / 2, 24);
  for (const sgn of [1, -1]) {
    addCyl(roller, 0.045, 0.045, 0.009, mats.technoYellow, sgn * 0.205, 0, 0, 0, 0, Math.PI / 2, 22);
    addCyl(roller, 0.032, 0.032, 0.014, mats.chrome, sgn * 0.224, 0, 0, 0, 0, Math.PI / 2, 18);
  }
  group.add(roller);

  const armGeom = new THREE.CylinderGeometry(0.012, 0.012, 1, 14);
  const armL = new THREE.Mesh(armGeom, mats.frame);
  const armR = new THREE.Mesh(armGeom, mats.frame);
  const stanchionL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1, 14), mats.frame);
  const stanchionR = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1, 14), mats.frame);
  const crossBase = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.042, 0.068), mats.frameDark);
  const hubL = new THREE.Group();
  const hubR = new THREE.Group();
  for (const h of [hubL, hubR]) {
    addCyl(h, 0.036, 0.036, 0.026, mats.frameDark, 0, 0, 0, 0, 0, Math.PI / 2, 20);
    addTorus(h, 0.030, 0.0045, mats.technoYellow, 0, 0, 0, 0, Math.PI / 2, 0, 8, 20);
    addCyl(h, 0.011, 0.011, 0.032, mats.chrome, 0, 0, 0, 0, 0, Math.PI / 2, 14);
  }

  // Compact Selection 900 Weight Stack Tower placed cleanly on the FAR side (X = -0.82)
  // so it grounds the machine realistically WITHOUT ever obstructing the +X 3/4 camera view!
  const sideStack = buildTechnogymCableTower(mats, { height: 1.48, stackPlates: 9, withCarriage: false });
  sideStack.group.position.set(-0.78, 0, 0.14);
  sideStack.group.rotation.y = Math.PI / 2;
  const sideTie = addBox(group, 0.62, 0.044, 0.072, mats.frameDark, -0.44, 0.022, 0.14);

  group.add(armL, armR, stanchionL, stanchionR, crossBase, hubL, hubR, sideStack.group, sideTie);

  return { group, roller, armL, armR, stanchionL, stanchionR, crossBase, hubL, hubR, sideStack, sideTie };
}

/**
 * 10. Grounded Technogym Pure 45° Plate-Loaded Leg Press Machine
 *     (Heavy Base Frame + Tall Front Gantry + Twin Brushed-Chrome 45° Guide Rails + Plate-Loaded Sled!)
 */
function buildLegPressSled(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymPureLegPress';

  // Grounded heavy steel base rails (flush at Y = 0.000, X = ±0.38 clear of athlete & seat!)
  for (const sgn of [1, -1]) {
    const rx = sgn * 0.38;
    addBox(group, 0.068, 0.048, 2.04, mats.frameDark, rx, 0.024, 0.42);
    addBox(group, 0.076, 0.014, 0.12, mats.grip, rx, 0.007, 1.40);
    addBox(group, 0.076, 0.014, 0.12, mats.grip, rx, 0.007, -0.56);

    // Tall front angled gantry upright (at Z = +1.36) supporting upper ends of twin 45° guide rails
    addStrut(
      group,
      new THREE.Vector3(rx, 0.04, 1.38),
      new THREE.Vector3(rx, 1.62, 1.44),
      0.032,
      mats.frame,
      14
    );
    // Diagonal front brace
    addStrut(
      group,
      new THREE.Vector3(rx, 0.04, 0.82),
      new THREE.Vector3(rx, 1.24, 1.40),
      0.024,
      mats.frameDark,
      14
    );
    // Lower guide rail mounting column (Z = +0.50)
    addBox(group, 0.056, 0.34, 0.056, mats.frame, rx, 0.19, 0.50);
    // Technogym yellow stripe on gantry column
    addBox(group, 0.006, 0.44, 0.014, mats.technoYellow, rx + sgn * 0.028, 1.02, 1.42);

    // Twin brushed-chrome 45° linear guide rails running directly behind & parallel to sled trajectory!
    addStrut(
      group,
      new THREE.Vector3(sgn * 0.21, 0.36, 0.48),
      new THREE.Vector3(sgn * 0.21, 1.60, 1.44),
      0.016,
      mats.chrome,
      16
    );
  }
  // Upper & lower crossbeams tying gantry rigid
  addBox(group, 0.82, 0.064, 0.064, mats.frame, 0, 1.60, 1.44);
  addBox(group, 0.80, 0.046, 0.056, mats.frameDark, 0, 0.046, 1.38);
  addBox(group, 0.80, 0.046, 0.056, mats.frameDark, 0, 0.046, -0.54);
  addBox(group, 0.80, 0.046, 0.056, mats.frameDark, 0, 0.34, 0.50);

  // Dynamic plate-loaded footplate sled riding along the twin 45° guide rails
  const plate = new THREE.Group();
  addBox(plate, 0.58, 0.40, 0.032, mats.frame, 0, 0, 0.016);
  addBox(plate, 0.52, 0.34, 0.008, mats.pad, 0, 0, -0.002);
  for (const sgn of [1, -1]) {
    addBox(plate, 0.012, 0.38, 0.036, mats.technoYellow, sgn * 0.292, 0, 0.016);
    // Linear bearing sleeves riding around guide rails
    addCyl(plate, 0.024, 0.024, 0.14, mats.frameDark, sgn * 0.21, 0, 0.095, Math.PI / 2, 0, 0, 16);
    // Side Olympic weight horns + loaded Technogym urethane plates!
    addCyl(plate, 0.022, 0.022, 0.24, mats.chrome, sgn * 0.42, 0.04, 0.09, 0, 0, Math.PI / 2, 16);
    addCyl(plate, 0.17, 0.17, 0.034, mats.weightPlate, sgn * 0.36, 0.04, 0.09, 0, 0, Math.PI / 2, 28);
    addTorus(plate, 0.13, 0.004, mats.technoYellow, sgn * 0.38, 0.04, 0.09, 0, Math.PI / 2, 0, 8, 24);
    addCyl(plate, 0.14, 0.14, 0.030, mats.weightPlate, sgn * 0.41, 0.04, 0.09, 0, 0, Math.PI / 2, 26);
  }
  group.add(plate);

  return { group, plate };
}

/**
 * 11. Dynamic Technogym Cable Attachments + Grounded Single & Dual Cable Crossover Towers!
 */
function buildCableSystems(mats) {
  const cableGeom = new THREE.CylinderGeometry(0.0030, 0.0030, 1, 10);
  const barGeom = new THREE.CylinderGeometry(0.0142, 0.0142, 1, 20);

  // Single-Bar Cable Attachments (Seated Row, Straight-Bar Triceps Pushdown)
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
  singleBarGroup.add(handleShaft, gripL, gripR, swivel, singleCable);

  // Dual Adjustable Pulley Cable Crossover (Cable Incline Fly / Cable Low Fly)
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
  const towerDualL = buildTechnogymCableTower(mats, { height: 2.16, stackPlates: 11, withCarriage: true });
  const towerDualR = buildTechnogymCableTower(mats, { height: 2.16, stackPlates: 11, withCarriage: true });
  // Sleek overhead steel crossover arch linking the left & right cable columns cleanly behind the athlete!
  const crossoverBridge = addBox(dualGroup, 2.74, 0.068, 0.072, mats.frame, 0, 2.12, -0.52);
  addBox(dualGroup, 2.50, 0.010, 0.014, mats.technoYellow, 0, 2.12, -0.48);
  dualGroup.add(dHandleL, dHandleR, cableL, cableR, towerDualL.group, towerDualR.group, crossoverBridge);

  // Shared Grounded Single Cable Tower (serves Pushdown, Rope Pushdown, Overhead Rope, Cable Crunch, Seated Row, Cable Ankle)
  const mainTower = buildTechnogymCableTower(mats, {
    height: 2.16,
    stackPlates: 11,
    withCarriage: true,
    withFootplate: true,
  });

  return {
    singleBarGroup,
    handleShaft,
    gripL,
    gripR,
    swivel,
    singleCable,
    dualGroup,
    dHandleL,
    dHandleR,
    cableL,
    cableR,
    towerDualL,
    towerDualR,
    mainTower,
  };
}

/**
 * 12. Minimalist Technogym Matte-Charcoal Floor Exercise Mat
 *     Top surface strictly at Y = 0.000 m (spans Y = -0.012..0.000) so feet/palms/knees
 *     rest cleanly on top with 0.00 mm penetration!
 */
function buildFloorMat(mats) {
  const group = new THREE.Group();
  group.name = 'TechnogymFloorMat';

  addBox(group, 0.86, 0.012, 1.96, mats.pad, 0, -0.006, 0.02);
  addBox(group, 0.78, 0.001, 1.88, mats.padBolster, 0, -0.0003, 0.02);
  addBox(group, 0.09, 0.0015, 0.022, mats.technoYellow, 0.31, 0.0002, 0.88);
  return { group };
}

/**
 * 13. Technogym Braided Dual-Tail Triceps Rope & Cable Ankle Cuff
 */
function buildRopeAndAnkleCables(mats) {
  const cableGeom = new THREE.CylinderGeometry(0.0030, 0.0030, 1, 10);
  const ropeGeom = new THREE.CylinderGeometry(0.0132, 0.0132, 1, 16);

  // A. Dual-Tail Braided Triceps Rope (Pushdown / Overhead Extension / Cable Crunch)
  const ropeGroup = new THREE.Group();
  ropeGroup.name = 'TechnogymTricepsRope';
  const tailL = new THREE.Mesh(ropeGeom, mats.grip);
  const tailR = new THREE.Mesh(ropeGeom, mats.grip);
  const makeKnob = () => {
    const k = new THREE.Group();
    addCyl(k, 0.024, 0.021, 0.044, mats.frameDark, 0, 0, 0, 0, 0, 0, 18);
    addCyl(k, 0.025, 0.025, 0.008, mats.technoYellow, 0, 0.014, 0, 0, 0, 0, 18);
    return k;
  };
  const knobL = makeKnob();
  const knobR = makeKnob();
  const junction = new THREE.Group();
  addCyl(junction, 0.020, 0.018, 0.036, mats.chrome, 0, 0, 0, 0, 0, 0, 18);
  addTorus(junction, 0.019, 0.004, mats.technoYellow, 0, 0.022, 0, 0, 0, 0, 8, 18);
  const ropeCable = new THREE.Mesh(cableGeom, mats.cable);
  ropeGroup.add(tailL, tailR, knobL, knobR, junction, ropeCable);

  // B. Cable Ankle Cuff (Cable Hip Adduction / Abduction)
  const ankleGroup = new THREE.Group();
  ankleGroup.name = 'TechnogymAnkleCuff';
  const cuff = new THREE.Group();
  addCyl(cuff, 0.052, 0.050, 0.068, mats.pad, 0, 0, 0, 0, 0, 0, 22);
  addCyl(cuff, 0.0535, 0.0535, 0.010, mats.technoYellow, 0, 0.018, 0, 0, 0, 0, 22);
  addTorus(cuff, 0.016, 0.0038, mats.chrome, -0.056, 0, 0, 0, Math.PI / 2, 0, 8, 18);
  const ankleCable = new THREE.Mesh(cableGeom, mats.cable);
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
 * Grounded Commercial-Gym Equipment Manager mounted into the Three.js scene.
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
    this.latPulldownStation = buildLatPulldownStation(this.mats);
    this.dumbbells = buildDumbbellPair(this.mats);
    this.kettlebells = buildKettlebellSet(this.mats);
    this.legRoller = buildLegRollerAttachment(this.mats);
    this.legPressSled = buildLegPressSled(this.mats);
    this.cables = buildCableSystems(this.mats);
    this.floorMat = buildFloorMat(this.mats);
    this.ropeAnkle = buildRopeAndAnkleCables(this.mats);

    this.root.add(
      this.dipTower.group,
      this.pullupRig.group,
      this.benchRig.group,
      this.powerRig.group,
      this.latPulldownStation.group,
      this.dumbbells.group,
      this.kettlebells.group,
      this.legRoller.group,
      this.legPressSled.group,
      this.cables.singleBarGroup,
      this.cables.dualGroup,
      this.cables.mainTower.group,
      this.floorMat.group,
      this.ropeAnkle.ropeGroup,
      this.ropeAnkle.ankleGroup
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
    const isBenchBar =
      kind === 'benchPress' || kind === 'benchInclinePress' || kind === 'benchDeclinePress';

    this.dipTower.group.visible = kind === 'dipTower';
    this.pullupRig.group.visible = kind === 'pullupRig';

    this.benchRig.group.visible = showBench;
    if (isSeatBench) this.benchRig.setBenchMode('seat');
    else if (kind === 'legPressMachine') this.benchRig.setBenchMode('legPress');
    else if (isInclineBench) this.benchRig.setBenchMode('incline');
    else if (isDeclineBench) this.benchRig.setBenchMode('decline');
    else this.benchRig.setBenchMode('flat');
    this.benchRig.barbell.visible = isBenchBar;
    this.benchRig.benchRackGroup.visible = isBenchBar;

    this.powerRig.group.visible =
      kind === 'squatRack' ||
      kind === 'deadliftPlatform' ||
      kind === 'freeBarbell' ||
      kind === 'floorMatBarbell' ||
      isCablePulldown;
    this.powerRig.rackGroup.visible = kind === 'squatRack';
    if (this.powerRig.barbell.userData.platesGroup) {
      this.powerRig.barbell.userData.platesGroup.visible = !isCablePulldown;
    }
    if (this.powerRig.barbell.userData.cableAttachmentGroup) {
      this.powerRig.barbell.userData.cableAttachmentGroup.visible = isCablePulldown;
    }

    this.latPulldownStation.group.visible = isCablePulldown;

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

    const usesMainTower =
      kind === 'cableRow' ||
      kind === 'cablePushdown' ||
      kind === 'cableRopePushdown' ||
      kind === 'cableOverheadRope' ||
      kind === 'cableCrunch' ||
      kind === 'cableAnkle' ||
      kind === 'cableAnkleOut';
    this.cables.mainTower.group.visible = usesMainTower;
    if (this.cables.mainTower.footplate) {
      this.cables.mainTower.footplate.visible = kind === 'cableRow';
    }

    const showMat =
      kind === 'floorMat' || kind === 'floorMatBarbell' || kind === 'cableCrunch';
    this.floorMat.group.visible = showMat;
    // Slide mat slightly rearward on Cable Crunch so the front cable tower base sits cleanly beside the mat edge!
    this.floorMat.group.position.z = kind === 'cableCrunch' ? -0.22 : 0;

    this.ropeAnkle.ropeGroup.visible =
      kind === 'cableRopePushdown' || kind === 'cableOverheadRope' || kind === 'cableCrunch';
    this.ropeAnkle.ankleGroup.visible = kind === 'cableAnkle' || kind === 'cableAnkleOut';
  }

  /**
   * Synchronizes dynamic machine attachments, pulleys, sliding tower carriages, cables & kettlebells
   * directly to the solved anatomical pose after HalfPhysicsSolver.
   */
  syncDynamicProps(rig, kind) {
    if (!rig) return;

    if (kind === 'cablePulldown') {
      const bp = this.powerRig.barbell.position;
      const barSwivel = _vA.set(bp.x, bp.y + 0.068, bp.z);
      orientSegmentMesh(this.latPulldownStation.liveCable, barSwivel, this.latPulldownStation.anchorPos);
    } else if (kind === 'legExtensionMachine' || kind === 'legCurlMachine') {
      const knL = rig.getBoneWorldPosition('shin.L', _vA);
      const knR = rig.getBoneWorldPosition('shin.R', _vB);
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);

      const knMid = _vE.addVectors(knL, knR).multiplyScalar(0.5);
      const ftMid = _vF.addVectors(ftL, ftR).multiplyScalar(0.5);

      const shinDir = new THREE.Vector3().subVectors(ftMid, knMid);
      const shinLen = Math.max(0.1, shinDir.length());
      shinDir.divideScalar(shinLen);

      const normal = new THREE.Vector3(0, shinDir.z, -shinDir.y);
      if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
      else normal.normalize();

      const contactDir = kind === 'legExtensionMachine' ? normal : normal.clone().negate();
      const rollerPos = knMid
        .clone()
        .addScaledVector(shinDir, shinLen * 0.80)
        .addScaledVector(contactDir, 0.088);

      this.legRoller.roller.position.copy(rollerPos);

      const hubPosL = new THREE.Vector3(0.26, knMid.y, knMid.z);
      const hubPosR = new THREE.Vector3(-0.26, knMid.y, knMid.z);
      this.legRoller.hubL.position.copy(hubPosL);
      this.legRoller.hubR.position.copy(hubPosR);

      orientSegmentMesh(this.legRoller.armL, hubPosL, new THREE.Vector3(0.22, rollerPos.y, rollerPos.z));
      orientSegmentMesh(this.legRoller.armR, hubPosR, new THREE.Vector3(-0.22, rollerPos.y, rollerPos.z));

      // Ground both pivot hubs straight down onto the floor chassis!
      orientSegmentMesh(this.legRoller.stanchionL, new THREE.Vector3(0.26, 0.02, knMid.z), hubPosL);
      orientSegmentMesh(this.legRoller.stanchionR, new THREE.Vector3(-0.26, 0.02, knMid.z), hubPosR);
      this.legRoller.crossBase.position.set(0, 0.021, knMid.z);
      this.legRoller.sideStack.group.position.set(-0.78, 0, knMid.z);
      this.legRoller.sideTie.position.set(-0.44, 0.022, knMid.z);
    } else if (kind === 'legPressMachine') {
      const ftL = rig.getBoneWorldPosition('foot.L', _vA);
      const ftR = rig.getBoneWorldPosition('foot.R', _vB);
      const toL = rig.getBoneWorldPosition('toes.L', _vC);
      const toR = rig.getBoneWorldPosition('toes.R', _vD);

      const ankleMid = _vE.addVectors(ftL, ftR).multiplyScalar(0.5);
      const toeMid = _vF.addVectors(toL, toR).multiplyScalar(0.5);
      const footMid = ankleMid.clone().lerp(toeMid, 0.55);

      const sledNormal = new THREE.Vector3(0, 0.64, 0.77).normalize();
      const heelDepth = ankleMid.dot(sledNormal);
      const toeDepth = toeMid.dot(sledNormal);
      const maxFootDepth = Math.max(heelDepth, toeDepth);
      const padCenter = footMid.clone().addScaledVector(sledNormal, maxFootDepth - footMid.dot(sledNormal) + 0.048);

      this.legPressSled.plate.position.copy(padCenter);
      this.legPressSled.plate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sledNormal);
    } else if (kind === 'cableRow' || kind === 'cablePushdown') {
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const mid = _vC.addVectors(gL, gR).multiplyScalar(0.5);

      const span = Math.max(0.24, gL.distanceTo(gR) + 0.16);
      const axis = new THREE.Vector3().subVectors(gL, gR).normalize();
      const endA = mid.clone().addScaledVector(axis, span * 0.5);
      const endB = mid.clone().addScaledVector(axis, -span * 0.5);
      orientSegmentMesh(this.cables.handleShaft, endA, endB);

      this.cables.gripL.position.copy(gL);
      this.cables.gripL.quaternion.setFromUnitVectors(_up, axis);
      this.cables.gripR.position.copy(gR);
      this.cables.gripR.quaternion.setFromUnitVectors(_up, axis);
      this.cables.swivel.position.copy(mid);

      // Fixed grounded cable tower in front of athlete (never slides across the floor!)
      const anchor =
        kind === 'cableRow'
          ? new THREE.Vector3(0, 0.54, 1.04)
          : new THREE.Vector3(0, 1.88, 0.72);
      this.cables.mainTower.syncToAnchor(anchor, Math.PI);
      orientSegmentMesh(this.cables.singleCable, mid, anchor);
    } else if (kind === 'cableFly') {
      const gL = rig.getGripWorldPosition('L', _vA);
      const gR = rig.getGripWorldPosition('R', _vB);
      const avgY = (gL.y + gR.y) * 0.5;
      const pulleyY = avgY < 1.18 ? 0.36 : 1.72;
      const pL = new THREE.Vector3(1.22, pulleyY, -0.34);
      const pR = new THREE.Vector3(-1.22, pulleyY, -0.34);

      this.cables.towerDualL.syncToAnchor(pL, -Math.PI * 0.42);
      this.cables.towerDualR.syncToAnchor(pR, Math.PI * 0.42);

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
      const shL = rig.getBoneWorldPosition('upperarm.L', _vD);
      const shR = rig.getBoneWorldPosition('upperarm.R', _vE);
      const shMid = _vF.addVectors(shL, shR).multiplyScalar(0.5);
      const armOut = new THREE.Vector3().subVectors(mid, shMid).normalize();
      const xAxis = new THREE.Vector3(1, 0, 0);
      const yAxis = armOut.clone().negate();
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
    } else if (
      kind === 'cableRopePushdown' ||
      kind === 'cableOverheadRope' ||
      kind === 'cableCrunch'
    ) {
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
        // Kneeling cable crunch: grounded front cable tower cleanly ahead of floor mat!
        anchor = new THREE.Vector3(0, 1.56, 0.86);
        towerYaw = Math.PI;
      }

      this.cables.mainTower.syncToAnchor(anchor, towerYaw);

      const toAnchor = new THREE.Vector3().subVectors(anchor, mid).normalize();
      const juncPos = mid.clone().addScaledVector(toAnchor, 0.16);

      this.ropeAnkle.junction.position.copy(juncPos);
      this.ropeAnkle.junction.quaternion.setFromUnitVectors(_up, toAnchor);
      orientSegmentMesh(this.ropeAnkle.ropeCable, juncPos, anchor);

      for (const [grip, tail, knob] of [
        [gL, this.ropeAnkle.tailL, this.ropeAnkle.knobL],
        [gR, this.ropeAnkle.tailR, this.ropeAnkle.knobR],
      ]) {
        const tailDir = new THREE.Vector3().subVectors(grip, juncPos).normalize();
        const knobPos = grip.clone().addScaledVector(tailDir, 0.068);
        orientSegmentMesh(tail, juncPos, knobPos);
        knob.position.copy(knobPos);
        knob.quaternion.setFromUnitVectors(_up, tailDir);
      }
    } else if (kind === 'cableAnkle' || kind === 'cableAnkleOut') {
      const ankleR = rig.getBoneWorldPosition('foot.R', _vA);
      const kneeR = rig.getBoneWorldPosition('shin.R', _vB);
      const shinUp = new THREE.Vector3().subVectors(kneeR, ankleR).normalize();
      const cuffPos = ankleR.clone().addScaledVector(shinUp, 0.065);
      this.ropeAnkle.cuff.position.copy(cuffPos);
      this.ropeAnkle.cuff.quaternion.setFromUnitVectors(_up, shinUp);

      const isAdd = kind === 'cableAnkle';
      const anchor = isAdd
        ? new THREE.Vector3(-1.18, 0.14, 0.06)
        : new THREE.Vector3(1.14, 0.14, 0.18);
      this.cables.mainTower.syncToAnchor(anchor, isAdd ? Math.PI / 2 : -Math.PI / 2);
      orientSegmentMesh(this.ropeAnkle.ankleCable, cuffPos, anchor);
    }
  }
}
