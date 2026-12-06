import * as THREE from 'three';
import { mountGlbLazy, orientSegmentMesh } from '../equipmentLoader.js';
import { syncKettlebells } from './freeWeights.js';

/**
 * Technogym Functional Props Equipment Category Module (Wave 1 — `eq-functional-props`)
 *
 * Self-contained Wave 0 plugin module owning:
 *   - 9 official Drive-sourced Technogym glTF 2.0 `.glb` assets (`public/models/equipment/fp_*.glb`),
 *     all lazy-mounted via `mountGlbLazy`:
 *       1. `fp_ez_bar.glb`         — Cambered Olympic EZ-Curl bar + 32 cm plates
 *       2. `fp_trap_bar.glb`       — Hex/Trap bar + 44 cm plates (origin at raised handle midpoint)
 *       3. `fp_stability_ball.glb` — 65 cm Wellness/Stability Ball (grounded Y=0, center Y=0.325 m)
 *       4. `fp_medicine_ball.glb`  — 29 cm Medicine Ball (r=0.145 m, centered at origin)
 *       5. `fp_bosu_ball.glb`      — Balance Dome / BOSU (grounded Y=0, dome top Y=0.240 m)
 *       6. `fp_foam_roller.glb`    — 45 cm Foam Roller along X (grounded Y=0, r=0.070 m)
 *       7. `fp_plyo_box.glb`       — 50 cm Plyometric Box (grounded Y=0, topY=0.500 m)
 *       8. `fp_rope_handle.glb`    — Tapered Speed Jump-Rope / Battle-Rope Handle (along Z)
 *       9. `fp_weight_plate.glb`   — Single 36 cm Technogym Urethane Grip Plate (XY face, r=0.180 m)
 *   - 5 lightweight procedural dynamic props (zero heavy meshes):
 *       - Live elastic Resistance Bands (`bandAnchorLow`, `bandAnchorMid`, `bandAnchorHigh`,
 *         `bandUnderFoot`, `bandTwoHand`, `bandAnkleLoop`)
 *       - Rolling Ab Wheel (`abWheel`, r=0.090 m, spins proportionally to Z rollout)
 *       - Battle Rope (`battleRope`, dual oscillating 18-segment wave ropes + Drive rope handles)
 *         + Jump Rope (`jumpRope`, rotating 20-segment speed rope + Drive handles)
 *         + Climbing Rope (`ropeClimb`) & Stretching Strap (`stretchStrap`)
 *       - Tractor Tire & Sledgehammer (`tireHammer`, `tireFlip`)
 */

export const FP_CONSTANTS = {
  ezBar: {
    totalLength: 1.476,
    gripSpanHalf: 0.435,
    gripWidth: 0.24,
    shaftRadius: 0.0145,
    plateRadius: 0.16,
    plateOffsetX: 0.478,
  },
  trapBar: {
    totalLength: 1.8,
    handleOffsetX: 0.34,
    handleHalfLenZ: 0.175,
    handleRadius: 0.013,
    frameOffsetY: -0.124,
    innerHalfX: 0.325,
    innerHalfZ: 0.27,
    plateRadius: 0.22,
    plateOffsetX: 0.505,
    plateBottomLocalY: -0.344,
    minGripY: 0.348,
  },
  stabilityBall: {
    diameter: 0.65,
    radius: 0.325,
    centerY: 0.322,
    topY: 0.644,
  },
  medicineBall: {
    diameter: 0.323,
    radius: 0.1615,
  },
  bosuBall: {
    diameter: 0.611,
    radius: 0.3055,
    topY: 0.212,
  },
  foamRoller: {
    width: 0.324,
    diameter: 0.135,
    radius: 0.0675,
    centerY: 0.0675,
    topY: 0.135,
  },
  plyoBox: {
    widthX: 0.866,
    heightY: 0.403,
    depthZ: 0.768,
    topY: 0.403,
  },
  ropeHandle: {
    lengthZ: 0.178,
    radius: 0.0105,
    tipLocalZ: 0.089,
  },
  weightPlate: {
    diameter: 0.32,
    radius: 0.16,
    thicknessZ: 0.024,
    gripOffsetX: 0.125,
  },
  abWheel: {
    wheelRadius: 0.09,
    wheelWidth: 0.048,
    handleHalfSpanX: 0.14,
    handleRadius: 0.015,
    centerY: 0.09,
  },
  tireHammer: {
    tireOuterR: 0.56,
    tireInnerR: 0.26,
    tireHeight: 0.36,
    tireCenterZ: 0.58,
    hammerLength: 0.88,
    headHalfSize: [0.095, 0.045, 0.045],
  },
  bands: {
    anchorZ: 0.96,
    lowAnchorY: 0.22,
    midAnchorY: 1.12,
    highAnchorY: 2.02,
    underFootY: 0.016,
    bandRadius: 0.0085,
  },
  battleRope: {
    anchorZ: 2.35,
    anchorY: 0.09,
    segments: 18,
    ropeRadius: 0.019,
  },
  jumpRope: {
    segments: 20,
    ropeRadius: 0.0045,
  },
};

export const FUNCTIONAL_PROP_KINDS = [
  'ezBar',
  'ezBarBench',
  'ezBarIncline',
  'ezBarDecline',
  'trapBar',
  'stabilityBall',
  'stabilityBallDumbbells',
  'stabilityBallEzBar',
  'medicineBall',
  'medicineBallMat',
  'bosuBall',
  'bosuBallDumbbells',
  'foamRoller',
  'plyoBox',
  'plyoBoxDumbbells',
  'jumpRope',
  'battleRope',
  'ropeClimb',
  'stretchStrap',
  'bandAnchorLow',
  'bandAnchorMid',
  'bandAnchorHigh',
  'bandUnderFoot',
  'bandTwoHand',
  'bandAnkleLoop',
  'abWheel',
  'tireHammer',
  'tireFlip',
  'weightPlate',
  'weightPlateMat',
  'kettlebellSingle',
  'kettlebellDouble',
];

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false);

function makeCylinderSegment(radius, material, name) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 10, 1, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Builds the procedural Technogym-styled Ab Wheel Roller (`r = 0.090 m`).
 * Local origin sits at wheel axle center `(0, 0, 0)` so grounding places group at `y = 0.090 m`.
 */
function buildProceduralAbWheel(mats) {
  const group = new THREE.Group();
  group.name = 'FP_AbWheel';

  const wheelGroup = new THREE.Group();
  wheelGroup.name = 'FP_AbWheelSpinner';

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.78,
    metalness: 0.08,
  });
  const rimMat = mats.technoYellow || new THREE.MeshStandardMaterial({ color: 0xf5c400, roughness: 0.34, metalness: 0.25 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1f242e, roughness: 0.68, metalness: 0.12 });

  // Rubber tread wheel (axis along local X)
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(FP_CONSTANTS.abWheel.wheelRadius, FP_CONSTANTS.abWheel.wheelRadius, FP_CONSTANTS.abWheel.wheelWidth, 28),
    tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.name = 'FP_AbWheelTire';
  wheelGroup.add(tire);

  // Technogym yellow inner hub + spoke markers (makes rolling rotation clearly readable!)
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.058, FP_CONSTANTS.abWheel.wheelWidth + 0.004, 20),
    rimMat
  );
  hub.rotation.z = Math.PI / 2;
  wheelGroup.add(hub);

  const innerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, FP_CONSTANTS.abWheel.wheelWidth + 0.008, 16),
    mats.frameDark
  );
  innerCap.rotation.z = Math.PI / 2;
  wheelGroup.add(innerCap);

  // 4 radial yellow-to-dark spoke ribs so wheel spin is crisp in motion
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(FP_CONSTANTS.abWheel.wheelWidth + 0.006, 0.11, 0.012), mats.frameDark);
    spoke.rotation.x = (i * Math.PI) / 4;
    wheelGroup.add(spoke);
  }
  group.add(wheelGroup);

  // Steel axle + twin ergonomic grips extending along X = [-0.14, +0.14] m
  const axle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, FP_CONSTANTS.abWheel.handleHalfSpanX * 2, 14),
    mats.chrome
  );
  axle.rotation.z = Math.PI / 2;
  axle.name = 'FP_AbWheelAxle';
  group.add(axle);

  for (const sgn of [-1, 1]) {
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(FP_CONSTANTS.abWheel.handleRadius, FP_CONSTANTS.abWheel.handleRadius, 0.105, 16),
      gripMat
    );
    grip.rotation.z = Math.PI / 2;
    grip.position.x = sgn * 0.088;
    grip.name = sgn < 0 ? 'FP_AbWheelGripR' : 'FP_AbWheelGripL';
    group.add(grip);

    const endCap = new THREE.Mesh(new THREE.SphereGeometry(FP_CONSTANTS.abWheel.handleRadius, 10, 8), rimMat);
    endCap.position.x = sgn * FP_CONSTANTS.abWheel.handleHalfSpanX;
    endCap.name = sgn < 0 ? 'FP_AbWheelGripR' : 'FP_AbWheelGripL';
    group.add(endCap);
  }

  group.position.set(0, FP_CONSTANTS.abWheel.centerY, 0.35);
  group.userData.wheelSpinner = wheelGroup;
  return group;
}

/**
 * Builds the procedural Tractor Tire (grounded at Y = 0.000 m, height 0.36 m, outer r = 0.56 m)
 * and Sledgehammer (grip center along local Y, steel head at +Y tip).
 */
function buildProceduralTireAndHammer(mats) {
  const root = new THREE.Group();
  root.name = 'FP_TireHammerRoot';

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.86,
    metalness: 0.06,
  });
  const treadMat = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    roughness: 0.82,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x2a303b,
    roughness: 0.36,
    metalness: 0.82,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x22262f,
    roughness: 0.62,
    metalness: 0.18,
  });

  // Tractor tire pivot group (origin at bottom-far edge for flipping, or centered on floor)
  const tireGroup = new THREE.Group();
  tireGroup.name = 'FP_TractorTire';
  const tireInner = new THREE.Group();
  tireInner.name = 'FP_TractorTireMesh';

  const { tireOuterR, tireInnerR, tireHeight } = FP_CONSTANTS.tireHammer;
  const majorR = (tireOuterR + tireInnerR) * 0.5; // 0.41 m
  const tubeR = (tireOuterR - tireInnerR) * 0.5;  // 0.15 m

  // Main flattened rubber tire carcass (bottom strictly at Y = 0.000 m, top at Y = 0.360 m)
  const torus = new THREE.Mesh(new THREE.TorusGeometry(majorR, tubeR, 14, 32), rubberMat);
  torus.rotation.x = Math.PI / 2;
  torus.scale.set(1, 1, (tireHeight * 0.5) / tubeR);
  torus.position.y = tireHeight * 0.5;
  tireInner.add(torus);

  // Molded chevron tread lugs around outer perimeter
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.055, tireHeight * 0.72, 0.085), treadMat);
    lug.position.set(Math.cos(a) * (tireOuterR - 0.025), tireHeight * 0.5, Math.sin(a) * (tireOuterR - 0.025));
    lug.rotation.y = -a;
    tireInner.add(lug);
  }

  // Technogym yellow stripe accent band on outer sidewall
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(tireOuterR - 0.018, 0.008, 8, 32), mats.technoYellow);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = tireHeight * 0.82;
  tireInner.add(stripe);

  tireGroup.add(tireInner);
  tireGroup.position.set(0, 0, FP_CONSTANTS.tireHammer.tireCenterZ);
  root.add(tireGroup);

  // Sledgehammer (local +Y runs from lower hand butt Y = -0.35 m up to steel head center Y = +0.53 m)
  const hammerGroup = new THREE.Group();
  hammerGroup.name = 'FP_SledgeHammer';
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, FP_CONSTANTS.tireHammer.hammerLength, 14), handleMat);
  shaft.position.y = 0.09;
  shaft.name = 'FP_SledgeHammerShaft';
  hammerGroup.add(shaft);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.07, 12), mats.technoYellow);
  collar.position.y = 0.455;
  hammerGroup.add(collar);

  const [hx, hy, hz] = FP_CONSTANTS.tireHammer.headHalfSize;
  const head = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), steelMat);
  head.position.y = 0.525;
  head.name = 'FP_SledgeHammerHead';
  hammerGroup.add(head);

  // Chamfered striking end caps
  for (const sgn of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.012, hy * 1.75, hz * 1.75), mats.chrome);
    face.position.set(sgn * (hx + 0.004), 0.525, 0);
    hammerGroup.add(face);
  }

  root.add(hammerGroup);
  return { group: root, tireGroup, tireInner, hammerGroup };
}

/**
 * Builds the live elastic Resistance Band system (compact anchor stanchion + taut stretching band tubes).
 */
function buildProceduralBandSystem(mats) {
  const group = new THREE.Group();
  group.name = 'FP_ResistanceBandSystem';

  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xf5c400, // Technogym yellow resistance band for crisp visibility against dark studio
    roughness: 0.52,
    metalness: 0.08,
  });
  const handleMat = mats.frameDark;

  // Compact floor-grounded vertical band anchor post (visible only for bandAnchorLow/Mid/High)
  const anchorPost = new THREE.Group();
  anchorPost.name = 'FP_BandAnchorPost';
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.022, 20), mats.frameDark);
  basePlate.position.y = 0.011;
  anchorPost.add(basePlate);

  const upright = new THREE.Mesh(new THREE.BoxGeometry(0.068, 2.18, 0.068), mats.frameDark);
  upright.position.y = 1.09;
  anchorPost.add(upright);

  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 16), mats.chrome);
  ringMesh.rotation.y = Math.PI / 2;
  ringMesh.position.set(0, FP_CONSTANTS.bands.midAnchorY, -0.045);
  ringMesh.name = 'FP_BandAnchorRing';
  anchorPost.add(ringMesh);

  anchorPost.position.set(0, 0, FP_CONSTANTS.bands.anchorZ);
  group.add(anchorPost);

  // 4 reusable dynamic band segments (L strand, R strand, cross/base strand, auxiliary strand)
  const r = FP_CONSTANTS.bands.bandRadius;
  const segL = makeCylinderSegment(r, bandMat, 'FP_BandStrandL');
  const segR = makeCylinderSegment(r, bandMat, 'FP_BandStrandR');
  const segBase = makeCylinderSegment(r * 0.9, bandMat, 'FP_BandStrandBase');
  const segLoop2 = makeCylinderSegment(r * 0.9, bandMat, 'FP_BandStrandLoop2');

  // Compact D-handle grip bars oriented along local X (matching hand socket bar axis inside closed palm!)
  const gripGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.11, 10);
  gripGeo.rotateZ(Math.PI / 2);
  const gripL = new THREE.Mesh(gripGeo, handleMat);
  const gripR = new THREE.Mesh(gripGeo, handleMat);
  gripL.name = 'FP_BandHandleL';
  gripR.name = 'FP_BandHandleR';

  group.add(segL, segR, segBase, segLoop2, gripL, gripR);

  return {
    group,
    anchorPost,
    ringMesh,
    segL,
    segR,
    segBase,
    segLoop2,
    gripL,
    gripR,
    anchorWorld: new THREE.Vector3(0, FP_CONSTANTS.bands.midAnchorY, FP_CONSTANTS.bands.anchorZ - 0.045),
  };
}

/**
 * Builds the multi-segment dynamic Rope systems (Battle Ropes, Jump Rope, Climbing Rope, Stretch Strap)
 * paired with lazy-loaded Drive `fp_rope_handle.glb` grips!
 */
function buildRopeSystems(mats) {
  const group = new THREE.Group();
  group.name = 'FP_RopeSystems';

  const battleMat = new THREE.MeshStandardMaterial({
    color: 0x1c2028,
    roughness: 0.88,
    metalness: 0.05,
  });
  const jumpRopeMat = new THREE.MeshStandardMaterial({
    color: 0xf5c400,
    roughness: 0.45,
    metalness: 0.15,
  });
  const climbMat = new THREE.MeshStandardMaterial({
    color: 0x9b8362,
    roughness: 0.92,
    metalness: 0.02,
  });

  // 1. Lazy-loaded Drive rope handles (shared between jumpRope & battleRope)
  const handlesGroup = new THREE.Group();
  handlesGroup.name = 'FP_RopeHandles';
  const handleL = new THREE.Group();
  handleL.name = 'FP_RopeHandleL';
  mountGlbLazy(handleL, 'fp_rope_handle.glb');
  const handleR = new THREE.Group();
  handleR.name = 'FP_RopeHandleR';
  mountGlbLazy(handleR, 'fp_rope_handle.glb');
  handlesGroup.add(handleL, handleR);
  group.add(handlesGroup);

  // 2. Battle Rope (anchored bollard at Z = +2.35 m + twin 18-segment oscillating wave ropes)
  const battleGroup = new THREE.Group();
  battleGroup.name = 'FP_BattleRope';
  const bollard = new THREE.Group();
  bollard.name = 'FP_BattleRopeAnchor';
  const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.025, 18), mats.frameDark);
  bBase.position.y = 0.0125;
  const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 14), mats.frameDark);
  bPost.position.y = 0.09;
  const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.01, 8, 16), mats.technoYellow);
  bRing.rotation.x = Math.PI / 2;
  bRing.position.y = FP_CONSTANTS.battleRope.anchorY;
  bollard.add(bBase, bPost, bRing);
  bollard.position.set(0, 0, FP_CONSTANTS.battleRope.anchorZ);
  battleGroup.add(bollard);

  const battleSegsL = [];
  const battleSegsR = [];
  for (let i = 0; i < FP_CONSTANTS.battleRope.segments; i++) {
    const sL = makeCylinderSegment(FP_CONSTANTS.battleRope.ropeRadius, battleMat, `FP_BattleRopeL_${i}`);
    const sR = makeCylinderSegment(FP_CONSTANTS.battleRope.ropeRadius, battleMat, `FP_BattleRopeR_${i}`);
    battleSegsL.push(sL);
    battleSegsR.push(sR);
    battleGroup.add(sL, sR);
  }
  group.add(battleGroup);

  // 3. Jump Rope (20-segment rotating catenary speed cord)
  const jumpGroup = new THREE.Group();
  jumpGroup.name = 'FP_JumpRope';
  const jumpSegs = [];
  for (let i = 0; i < FP_CONSTANTS.jumpRope.segments; i++) {
    const seg = makeCylinderSegment(FP_CONSTANTS.jumpRope.ropeRadius, jumpRopeMat, `FP_JumpRopeSeg_${i}`);
    jumpSegs.push(seg);
    jumpGroup.add(seg);
  }
  group.add(jumpGroup);

  // 4. Vertical Climbing Rope
  const climbGroup = new THREE.Group();
  climbGroup.name = 'FP_ClimbRope';
  const climbShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 3.2, 12), climbMat);
  climbShaft.position.y = 1.6;
  climbShaft.name = 'FP_ClimbRopeShaft';
  const climbCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 12), mats.frameDark);
  climbCollar.position.y = 3.18;
  climbCollar.name = 'FP_ClimbRopeCollar';
  climbGroup.add(climbShaft, climbCollar);
  group.add(climbGroup);

  // 5. Stretch Strap (single taut elastic/nylon band between hands or hand-to-foot)
  const strapGroup = new THREE.Group();
  strapGroup.name = 'FP_StretchStrap';
  const strapSegL = makeCylinderSegment(0.007, jumpRopeMat, 'FP_StretchStrapL');
  const strapSegR = makeCylinderSegment(0.007, jumpRopeMat, 'FP_StretchStrapR');
  strapGroup.add(strapSegL, strapSegR);
  group.add(strapGroup);

  return {
    group,
    handlesGroup,
    handleL,
    handleR,
    battleGroup,
    bollard,
    battleSegsL,
    battleSegsR,
    jumpGroup,
    jumpSegs,
    climbGroup,
    strapGroup,
    strapSegL,
    strapSegR,
  };
}

/**
 * Helper: Positions a hand-held object strictly at a hand socket's world pose.
 */
function attachToHandSocket(rig, side, obj) {
  const sock = rig.sockets?.[`hand.${side}`];
  if (sock) {
    sock.updateWorldMatrix(true, false);
    sock.getWorldPosition(obj.position);
    sock.getWorldQuaternion(obj.quaternion);
    return true;
  }
  rig.getGripWorldPosition(side, obj.position);
  obj.quaternion.identity();
  return false;
}

/**
 * Factory creating the self-contained Functional Props equipment plugin module.
 * Implements the complete Wave 0 `GymEquipmentManager.registerModule(mod)` contract.
 */
export function createFunctionalPropsModule(mats) {
  const root = new THREE.Group();
  root.name = 'FunctionalPropsModule';
  root.visible = false;

  // 1. Drive-sourced lazy GLB groups
  const ezBar = new THREE.Group();
  ezBar.name = 'FP_EzBar';
  mountGlbLazy(ezBar, 'fp_ez_bar.glb');

  const trapBar = new THREE.Group();
  trapBar.name = 'FP_TrapBar';
  mountGlbLazy(trapBar, 'fp_trap_bar.glb');

  const stabilityBall = new THREE.Group();
  stabilityBall.name = 'FP_StabilityBall';
  mountGlbLazy(stabilityBall, 'fp_stability_ball.glb');

  const medicineBall = new THREE.Group();
  medicineBall.name = 'FP_MedicineBall';
  mountGlbLazy(medicineBall, 'fp_medicine_ball.glb');

  const bosuBall = new THREE.Group();
  bosuBall.name = 'FP_BosuBall';
  mountGlbLazy(bosuBall, 'fp_bosu_ball.glb');

  const foamRoller = new THREE.Group();
  foamRoller.name = 'FP_FoamRoller';
  mountGlbLazy(foamRoller, 'fp_foam_roller.glb');

  const plyoBox = new THREE.Group();
  plyoBox.name = 'FP_PlyoBox';
  mountGlbLazy(plyoBox, 'fp_plyo_box.glb');

  const weightPlate = new THREE.Group();
  weightPlate.name = 'FP_WeightPlate';
  mountGlbLazy(weightPlate, 'fp_weight_plate.glb');

  // 2. Procedural dynamic props
  const abWheel = buildProceduralAbWheel(mats);
  const tireHammer = buildProceduralTireAndHammer(mats);
  const bands = buildProceduralBandSystem(mats);
  const ropes = buildRopeSystems(mats);

  root.add(
    ezBar,
    trapBar,
    stabilityBall,
    medicineBall,
    bosuBall,
    foamRoller,
    plyoBox,
    weightPlate,
    abWheel,
    tireHammer.group,
    bands.group,
    ropes.group
  );

  const subGroups = [
    ezBar,
    trapBar,
    stabilityBall,
    medicineBall,
    bosuBall,
    foamRoller,
    plyoBox,
    weightPlate,
    abWheel,
    tireHammer.group,
    bands.group,
    ropes.group,
  ];

  // Track previous Z for rolling Ab Wheel spin & animation wave phase
  let waveClock = 0;

  function hideAll() {
    for (const g of subGroups) g.visible = false;
    ropes.handlesGroup.visible = false;
    ropes.battleGroup.visible = false;
    ropes.jumpGroup.visible = false;
    ropes.climbGroup.visible = false;
    ropes.strapGroup.visible = false;
    bands.anchorPost.visible = false;
    tireHammer.tireGroup.visible = false;
    tireHammer.hammerGroup.visible = false;
  }

  function setActive(kind, ctx) {
    hideAll();
    if (!FUNCTIONAL_PROP_KINDS.includes(kind)) {
      root.visible = false;
      return null;
    }

    if (kind === 'kettlebellSingle' || kind === 'kettlebellDouble') {
      root.visible = false;
      if (ctx?.kettlebells?.single) ctx.kettlebells.single.userData.hangMode = 'gravity';
      if (ctx?.kettlebells?.left) ctx.kettlebells.left.userData.kbMode = 'auto';
      if (ctx?.kettlebells?.right) ctx.kettlebells.right.userData.kbMode = 'auto';
      return ctx?.kettlebells?.group || root;
    }

    root.visible = true;

    // Reset default grounded placements cleanly on every mode switch
    stabilityBall.position.set(0, 0, 0);
    bosuBall.position.set(0, 0, 0);
    foamRoller.position.set(0, 0.002, 0);
    plyoBox.position.set(0, 0, 0);
    stabilityBall.userData.activeVariant = null;
    bosuBall.userData.activeVariant = null;
    foamRoller.userData.activeVariant = null;
    plyoBox.userData.activeVariant = null;
    weightPlate.userData.activeVariant = null;
    medicineBall.userData.activeVariant = null;
    ezBar.userData.manualPose = false;
    trapBar.userData.manualPose = false;
    medicineBall.userData.manualPose = false;
    weightPlate.userData.manualPose = false;
    bands.group.userData.anchorSide = 1;
    bands.group.userData.underFootMode = 'both';
    bands.group.userData.oneArmSide = null;
    bands.group.userData.isPullup = false;
    bands.group.userData.showMat = false;
    ropes.group.userData.jumpCycle = 0;

    if (kind === 'ezBar' || kind === 'ezBarBench' || kind === 'ezBarIncline' || kind === 'ezBarDecline') {
      ezBar.visible = true;
      if (ctx?.benchRig && kind !== 'ezBar') {
        ctx.benchRig.group.visible = true;
        const mode = kind === 'ezBarIncline' ? 'incline' : kind === 'ezBarDecline' ? 'decline' : 'flat';
        ctx.benchRig.setBenchMode(mode, false);
        if (ctx.benchRig.barbell) ctx.benchRig.barbell.visible = false;
      }
      return ezBar;
    }

    if (kind === 'trapBar') {
      trapBar.visible = true;
      return trapBar;
    }

    if (kind === 'stabilityBall' || kind === 'stabilityBallDumbbells' || kind === 'stabilityBallEzBar') {
      stabilityBall.visible = true;
      if (kind === 'stabilityBallDumbbells' && ctx?.dumbbells) {
        ctx.dumbbells.group.visible = true;
      }
      if (kind === 'stabilityBallEzBar') {
        ezBar.visible = true;
        return root; // triggers lazy load of BOTH stabilityBall & ezBar
      }
      return stabilityBall;
    }

    if (kind === 'medicineBall' || kind === 'medicineBallMat') {
      medicineBall.visible = true;
      if (kind === 'medicineBallMat' && ctx?.floorMat) {
        ctx.floorMat.group.visible = true;
      }
      return medicineBall;
    }

    if (kind === 'bosuBall' || kind === 'bosuBallDumbbells') {
      bosuBall.visible = true;
      if (kind === 'bosuBallDumbbells' && ctx?.dumbbells) {
        ctx.dumbbells.group.visible = true;
      }
      return bosuBall;
    }

    if (kind === 'foamRoller') {
      foamRoller.visible = true;
      if (ctx?.floorMat) {
        ctx.floorMat.group.visible = true;
        ctx.floorMat.group.rotation.y = 0;
        ctx.floorMat.group.position.z = 0;
      }
      return foamRoller;
    }

    if (kind === 'plyoBox' || kind === 'plyoBoxDumbbells') {
      plyoBox.visible = true;
      if (kind === 'plyoBoxDumbbells' && ctx?.dumbbells) {
        ctx.dumbbells.group.visible = true;
      }
      return plyoBox;
    }

    if (kind === 'weightPlate' || kind === 'weightPlateMat') {
      weightPlate.visible = true;
      if (kind === 'weightPlateMat' && ctx?.floorMat) {
        ctx.floorMat.group.visible = true;
      }
      return weightPlate;
    }

    if (kind === 'abWheel') {
      abWheel.visible = true;
      if (ctx?.floorMat) {
        ctx.floorMat.group.visible = true;
        ctx.floorMat.group.rotation.y = 0;
        ctx.floorMat.group.position.z = 0;
      }
      return abWheel;
    }

    if (kind === 'tireHammer' || kind === 'tireFlip') {
      tireHammer.group.visible = true;
      tireHammer.tireGroup.visible = true;
      tireHammer.tireGroup.position.set(0, 0, FP_CONSTANTS.tireHammer.tireCenterZ);
      tireHammer.tireGroup.rotation.set(0, 0, 0);
      tireHammer.hammerGroup.visible = kind === 'tireHammer';
      return tireHammer.group;
    }

    if (kind.startsWith('band')) {
      bands.group.visible = true;
      const hasPost = kind === 'bandAnchorLow' || kind === 'bandAnchorMid' || kind === 'bandAnchorHigh';
      bands.anchorPost.visible = hasPost;
      if (hasPost) {
        const ay =
          kind === 'bandAnchorLow'
            ? FP_CONSTANTS.bands.lowAnchorY
            : kind === 'bandAnchorHigh'
              ? FP_CONSTANTS.bands.highAnchorY
              : FP_CONSTANTS.bands.midAnchorY;
        bands.anchorPost.position.set(0, 0, FP_CONSTANTS.bands.anchorZ);
        bands.ringMesh.position.set(0, ay, -0.045);
        bands.anchorWorld.set(0, ay, FP_CONSTANTS.bands.anchorZ - 0.045);
      }
      return bands.group;
    }

    if (kind === 'jumpRope' || kind === 'battleRope' || kind === 'ropeClimb' || kind === 'stretchStrap') {
      ropes.group.visible = true;
      ropes.handlesGroup.visible = kind === 'jumpRope' || kind === 'battleRope';
      ropes.jumpGroup.visible = kind === 'jumpRope';
      ropes.battleGroup.visible = kind === 'battleRope';
      ropes.climbGroup.visible = kind === 'ropeClimb';
      ropes.strapGroup.visible = kind === 'stretchStrap';
      if (kind === 'stretchStrap' && ctx?.floorMat) {
        ctx.floorMat.group.visible = true;
      }
      return ropes.group;
    }

    return root;
  }

  function syncEzBar(rig) {
    if (ezBar.userData.manualPose) return;
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    ezBar.position.addVectors(gL, gR).multiplyScalar(0.5);
    ezBar.position.y = Math.max(ezBar.position.y, FP_CONSTANTS.ezBar.plateRadius + 0.005);

    // Local +X runs R -> L (matching standard barbell X convention)
    _xAxis.subVectors(gL, gR);
    if (_xAxis.lengthSq() < 1e-5) _xAxis.set(1, 0, 0);
    _xAxis.normalize();

    // Orient W-camber cleanly in the arm plane
    const shL = rig.getBoneWorldPosition('upperarm.L', _vC);
    const shR = rig.getBoneWorldPosition('upperarm.R', _vD);
    _vE.addVectors(shL, shR).multiplyScalar(0.5);
    _zAxis.subVectors(ezBar.position, _vE);
    _zAxis.addScaledVector(_xAxis, -_zAxis.dot(_xAxis));
    if (_zAxis.lengthSq() < 1e-4) _zAxis.set(0, 0, 1);
    _zAxis.normalize();
    _yAxis.crossVectors(_zAxis, _xAxis).normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    ezBar.quaternion.setFromRotationMatrix(_mat4);
  }

  function syncTrapBar(rig) {
    if (trapBar.userData.manualPose) return;
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    trapBar.position.addVectors(gL, gR).multiplyScalar(0.5);
    trapBar.position.y = Math.max(trapBar.position.y, FP_CONSTANTS.trapBar.minGripY);

    // Keep hex bar level on XZ plane aligned to athlete's side-to-side hand span
    _xAxis.set(gL.x - gR.x, 0, gL.z - gR.z);
    if (_xAxis.lengthSq() < 1e-5) _xAxis.set(1, 0, 0);
    _xAxis.normalize();
    _yAxis.set(0, 1, 0);
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _xAxis.crossVectors(_yAxis, _zAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    trapBar.quaternion.setFromRotationMatrix(_mat4);
  }

  function syncMedicineBall(rig) {
    if (medicineBall.userData.manualPose) return;
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const r = FP_CONSTANTS.medicineBall.radius;
    _vC.addVectors(gL, gR).multiplyScalar(0.5);

    // If hands are resting down on top of the ball (e.g. medicine-ball push-up), seat ball cleanly on floor underneath hands
    const isFloorPushup = gL.y < 0.34 && gR.y < 0.34 && Math.abs(gL.y - gR.y) < 0.14;
    if (isFloorPushup) {
      medicineBall.position.set(_vC.x, r, _vC.z);
      medicineBall.quaternion.identity();
      return;
    }

    medicineBall.position.set(_vC.x, Math.max(_vC.y, r + 0.004), _vC.z);
    _xAxis.subVectors(gL, gR);
    if (_xAxis.lengthSq() < 1e-5) _xAxis.set(1, 0, 0);
    _xAxis.normalize();
    _yAxis.set(0, 1, 0);
    _yAxis.addScaledVector(_xAxis, -_yAxis.dot(_xAxis));
    if (_yAxis.lengthSq() < 1e-4) _yAxis.set(0, 0, 1);
    _yAxis.normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    medicineBall.quaternion.setFromRotationMatrix(_mat4);
  }

  function syncWeightPlate(rig, ctx) {
    if (weightPlate.userData.manualPose) return;
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const span = gL.distanceTo(gR);

    // Show Technogym floor mat beneath seated Russian Twist weight-plate exercises (`0846`)
    if (weightPlate.userData.activeVariant === 'russian_twist' && ctx?.floorMat) {
      ctx.floorMat.group.visible = true;
      ctx.floorMat.group.rotation.y = 0;
      ctx.floorMat.group.position.z = 0;
    }

    // If athlete is in plank (hands near floor), rest plate FLUSH & parallel along the live thoracic upper-back slope (`2135`)!
    if (gL.y < 0.18 && gR.y < 0.18) {
      const s2 = rig.getBoneWorldPosition('spine_02', _vC);
      const s3 = rig.getBoneWorldPosition('spine_03', _vD);
      const mid = _vE.lerpVectors(s2, s3, 0.45);
      const dz = Math.max(0.01, s3.z - s2.z);
      const dy = s3.y - s2.y;
      const slope = Math.atan2(dy, dz);
      // Normal pointing straight out of posterior upper back: (-sin(slope), cos(slope)) in (Z, Y)
      const nY = Math.cos(slope);
      const nZ = -Math.sin(slope);
      // Thoracic dorsal skin + plate half thickness = 0.120m -> sweet spot flush (gap <= 12mm, pen <= 12mm)!
      weightPlate.position.set(mid.x, mid.y + nY * 0.120, mid.z + nZ * 0.120);
      weightPlate.rotation.set(Math.PI / 2 - slope, 0, 0);
      return;
    }

    weightPlate.position.addVectors(gL, gR).multiplyScalar(0.5);
    weightPlate.position.y = Math.max(weightPlate.position.y, FP_CONSTANTS.weightPlate.radius + 0.005);

    if (span > 0.04) {
      _xAxis.subVectors(gL, gR).normalize();
    } else {
      _xAxis.set(1, 0, 0);
    }

    if (
      weightPlate.userData.activeVariant === 'svend_press' ||
      weightPlate.userData.activeVariant === 'cossack_squat'
    ) {
      // Strictly VERTICAL upright plate squeezed cleanly between both palms in front of chest!
      _yAxis.set(0, 1, 0);
      _yAxis.addScaledVector(_xAxis, -_yAxis.dot(_xAxis));
      if (_yAxis.lengthSq() < 1e-4) _yAxis.set(0, 1, 0);
      _yAxis.normalize();
      _zAxis.crossVectors(_xAxis, _yAxis).normalize();
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();
      _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
      weightPlate.quaternion.setFromRotationMatrix(_mat4);
      return;
    }

    const shL = rig.getBoneWorldPosition('upperarm.L', _vC);
    const shR = rig.getBoneWorldPosition('upperarm.R', _vD);
    _vE.addVectors(shL, shR).multiplyScalar(0.5);
    _yAxis.subVectors(weightPlate.position, _vE);
    _yAxis.addScaledVector(_xAxis, -_yAxis.dot(_xAxis));
    if (_yAxis.lengthSq() < 1e-4) _yAxis.set(0, 1, 0);
    _yAxis.normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _yAxis.crossVectors(_zAxis, _xAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    weightPlate.quaternion.setFromRotationMatrix(_mat4);
  }

  function syncAbWheel(rig) {
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);
    const midX = (gL.x + gR.x) * 0.5;
    const midZ = (gL.z + gR.z) * 0.5;
    abWheel.position.set(midX, FP_CONSTANTS.abWheel.centerY, midZ);
    abWheel.rotation.set(0, 0, 0);
    if (abWheel.userData.wheelSpinner) {
      abWheel.userData.wheelSpinner.rotation.x = midZ / FP_CONSTANTS.abWheel.wheelRadius;
    }
  }

  function syncBands(rig, kind, ctx) {
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);

    bands.segL.visible = false;
    bands.segR.visible = false;
    bands.segBase.visible = false;
    bands.segLoop2.visible = false;
    bands.gripL.visible = false;
    bands.gripR.visible = false;

    if (bands.group.userData.showMat && ctx?.floorMat) {
      ctx.floorMat.group.visible = true;
      ctx.floorMat.group.rotation.y = 0;
      ctx.floorMat.group.position.z = 0;
    }

    // Band-Assisted Pull-Up (`0970`): show overhead Technogym pull-up rig + yellow band looping from bar under knees!
    if (kind === 'bandAnchorHigh' && bands.group.userData.isPullup) {
      bands.anchorPost.visible = false;
      if (ctx?.pullupRig) ctx.pullupRig.group.visible = true;
      const knL = rig.getBoneWorldPosition('shin.L', _vC);
      const knR = rig.getBoneWorldPosition('shin.R', _vD);
      const barL = _vE.set(0.14, 2.18, 0.16);
      const barR = _vF.set(-0.14, 2.18, 0.16);
      const underKneeL = knL.clone();
      const underKneeR = knR.clone();
      underKneeL.y -= 0.055;
      underKneeR.y -= 0.055;
      orientSegmentMesh(bands.segL, barL, underKneeL);
      orientSegmentMesh(bands.segR, barR, underKneeR);
      orientSegmentMesh(bands.segBase, underKneeL, underKneeR);
      return;
    }

    if (kind === 'bandTwoHand') {
      orientSegmentMesh(bands.segL, gL, gR);
      bands.gripL.visible = true;
      bands.gripR.visible = true;
      attachToHandSocket(rig, 'L', bands.gripL);
      attachToHandSocket(rig, 'R', bands.gripR);
      return;
    }

    if (kind === 'bandAnkleLoop') {
      const fL = rig.getBoneWorldPosition('shin.L', _vC);
      const fR = rig.getBoneWorldPosition('shin.R', _vD);
      const aL = rig.getBoneWorldPosition('foot.L', _vE);
      const aR = rig.getBoneWorldPosition('foot.R', _vF);
      // Lower-shin/ankle elastic mini-band loop cleanly spanning the open gap outside calf capsules
      _vA.lerpVectors(fL, aL, 0.84);
      _vB.lerpVectors(fR, aR, 0.84);
      const spanVec = _xAxis.subVectors(_vA, _vB);
      const spanLen = spanVec.length();
      if (spanLen > 0.12) {
        spanVec.divideScalar(spanLen);
        const trim = 0.022; // wraps snugly around lower-shin ankle surface (r=0.046 m) -> <= 15 mm contact!
        _vC.copy(_vA).addScaledVector(spanVec, -trim);
        _vD.copy(_vB).addScaledVector(spanVec, trim);
        _vE.copy(_vC);
        _vF.copy(_vD);
        _vC.z += 0.036;
        _vD.z += 0.036;
        _vE.z -= 0.036;
        _vF.z -= 0.036;
        orientSegmentMesh(bands.segBase, _vC, _vD);
        orientSegmentMesh(bands.segLoop2, _vE, _vF);
      }
      return;
    }

    if (kind === 'bandUnderFoot') {
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const toL = rig.getBoneWorldPosition('toes.L', _vE);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);
      const toR = rig.getBoneWorldPosition('toes.R', _vF);

      // Exact planted foot-arch midpoints cleanly UNDER each sole (zero floating 25 cm air kink!)
      const archL = new THREE.Vector3(
        THREE.MathUtils.lerp(ftL.x, toL.x, 0.52),
        0.008,
        THREE.MathUtils.lerp(ftL.z, toL.z, 0.52)
      );
      const archR = new THREE.Vector3(
        THREE.MathUtils.lerp(ftR.x, toR.x, 0.52),
        0.008,
        THREE.MathUtils.lerp(ftR.z, toR.z, 0.52)
      );

      if (bands.group.userData.underFootMode === 'front_foot') {
        // Single-leg split squat (`0987`): pin band cleanly under the front planted left foot arch!
        const outerL = archL.clone().add(new THREE.Vector3(0.045, 0.002, 0.0));
        const innerL = archL.clone().add(new THREE.Vector3(-0.045, 0.002, 0.0));
        orientSegmentMesh(bands.segBase, innerL, outerL);
        if (bands.group.userData.oneArmSide === 'R') {
          orientSegmentMesh(bands.segR, innerL, gR);
          orientSegmentMesh(bands.segL, outerL, gR);
          bands.gripR.visible = true;
          attachToHandSocket(rig, 'R', bands.gripR);
        } else if (bands.group.userData.oneArmSide === 'L') {
          orientSegmentMesh(bands.segL, outerL, gL);
          orientSegmentMesh(bands.segR, innerL, gL);
          bands.gripL.visible = true;
          attachToHandSocket(rig, 'L', bands.gripL);
        } else {
          orientSegmentMesh(bands.segL, outerL, gL);
          orientSegmentMesh(bands.segR, innerL, gR);
          bands.gripL.visible = true;
          bands.gripR.visible = true;
          attachToHandSocket(rig, 'L', bands.gripL);
          attachToHandSocket(rig, 'R', bands.gripR);
        }
        return;
      }

      // Bilateral under-foot band (`0968`, `0997`, `0977`):
      // Pin flat across floor right under BOTH foot arches, emerging snugly from each outer foot edge
      // cleanly up to each hand handle (zero body/deltoid slicing, zero floating U-bend!)
      const edgeL = new THREE.Vector3(archL.x + 0.048, 0.010, archL.z + 0.015);
      const edgeR = new THREE.Vector3(archR.x - 0.048, 0.010, archR.z + 0.015);
      orientSegmentMesh(bands.segBase, edgeL, edgeR);
      orientSegmentMesh(bands.segL, edgeL, gL);
      orientSegmentMesh(bands.segR, edgeR, gR);
      bands.gripL.visible = true;
      bands.gripR.visible = true;
      attachToHandSocket(rig, 'L', bands.gripL);
      attachToHandSocket(rig, 'R', bands.gripR);
      return;
    }

    // bandAnchorLow / bandAnchorMid / bandAnchorHigh
    const anchorSide = bands.group.userData.anchorSide ?? 1; // +1 front (+Z), -1 rear (-Z), 'side' lateral (+X for Pallof Press!)
    bands.anchorPost.visible = true;
    if (anchorSide === 'side') {
      bands.anchorPost.position.set(0.96, 0, 0.24);
      bands.ringMesh.position.set(-0.045, 1.18, 0);
      bands.anchorWorld.set(0.915, 1.18, 0.24);
    } else {
      bands.anchorPost.position.set(0, 0, anchorSide * FP_CONSTANTS.bands.anchorZ);
      bands.ringMesh.position.set(0, bands.anchorWorld.y, -anchorSide * 0.045);
      bands.anchorWorld.x = 0;
      bands.anchorWorld.z = anchorSide * (FP_CONSTANTS.bands.anchorZ - 0.045);
    }

    const anchor = bands.anchorWorld;
    orientSegmentMesh(bands.segL, anchor, gL);
    orientSegmentMesh(bands.segR, anchor, gR);
    bands.gripL.visible = true;
    bands.gripR.visible = true;
    attachToHandSocket(rig, 'L', bands.gripL);
    attachToHandSocket(rig, 'R', bands.gripR);
  }

  function syncRopes(rig, kind) {
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);

    if (kind === 'ropeClimb') {
      const midX = (gL.x + gR.x) * 0.5;
      const midZ = (gL.z + gR.z) * 0.5;
      ropes.climbGroup.position.set(midX, 0, midZ);
      return;
    }

    if (kind === 'stretchStrap') {
      // Connect twin taut yellow stretch straps cleanly from left/right hands directly around balls of feet!
      const ftL = rig.getBoneWorldPosition('foot.L', _vC);
      const toL = rig.getBoneWorldPosition('toes.L', _vE);
      const ftR = rig.getBoneWorldPosition('foot.R', _vD);
      const toR = rig.getBoneWorldPosition('toes.R', _vF);
      const ballL = _vC.lerpVectors(ftL, toL, 0.62);
      const ballR = _vD.lerpVectors(ftR, toR, 0.62);
      orientSegmentMesh(ropes.strapSegL, gL, ballL);
      orientSegmentMesh(ropes.strapSegR, gR, ballR);
      return;
    }

    // Mount tapered Drive rope handles into L/R hands
    attachToHandSocket(rig, 'L', ropes.handleL);
    attachToHandSocket(rig, 'R', ropes.handleR);
    if (kind === 'jumpRope') {
      // Rotate speed-rope handles cleanly across palms so tapered rope-exit tips point OUTWARD laterally (±X)!
      ropes.handleL.quaternion.multiply(_quat.setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)));
      ropes.handleR.quaternion.multiply(_quat.setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)));
    }
    ropes.handleL.updateWorldMatrix(true, false);
    ropes.handleR.updateWorldMatrix(true, false);

    // Exact rope-exit tips at local Z = +0.089 m
    const tipL = _vC.set(0, 0, FP_CONSTANTS.ropeHandle.tipLocalZ).applyMatrix4(ropes.handleL.matrixWorld);
    const tipR = _vD.set(0, 0, FP_CONSTANTS.ropeHandle.tipLocalZ).applyMatrix4(ropes.handleR.matrixWorld);

    if (kind === 'jumpRope') {
      // Full smooth 360-degree dynamic jump-rope orbit driven by `ropes.group.userData.jumpCycle`:
      //   c = 0.00 -> rope sweeps cleanly UNDER lifted feet (y = 0.012 m, z = 0.00 m, ZERO leg clip!)
      //   c = 0.25 -> rope arcs cleanly FAR IN FRONT of torso/legs (z = +0.92 m!)
      //   c = 0.50 -> rope arcs HIGH OVERHEAD (y = 2.12 m, z = 0.00 m!)
      //   c = 0.75 -> rope arcs cleanly FAR BEHIND body (z = -0.92 m!)
      const c = ropes.group.userData.jumpCycle || 0;
      const arcAngle = c * Math.PI * 2;
      const cosA = Math.cos(arcAngle); // +1 under feet, -1 overhead
      const sinA = Math.sin(arcAngle); // +1 in front, -1 behind
      const N = ropes.jumpSegs.length;
      const prev = new THREE.Vector3();
      const curr = new THREE.Vector3();
      const midY = (tipL.y + tipR.y) * 0.5;
      const midZ = (tipL.z + tipR.z) * 0.5;
      // Vertical radius clears BOTH feet below (midY - 0.94 -> 0.012 m) AND head above (midY + 1.15 -> 2.12 m)!
      const vertRadius = cosA >= 0 ? Math.max(0.86, midY - 0.014) : 1.14;
      const zRadius = 0.88;
      // Slight lateral outward bow near hips/thighs guarantees 100% clearance from legs at EVERY angle!
      const sideBow = 0.14;

      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const sag = Math.sin(t * Math.PI);
        const bowSign = Math.sin(t * Math.PI * 2); // + near L (t<0.5), - near R (t>0.5)
        const bx = THREE.MathUtils.lerp(tipL.x, tipR.x, t) + sideBow * bowSign * (0.4 + 0.6 * Math.abs(cosA));
        const by = THREE.MathUtils.lerp(tipL.y, tipR.y, t) - cosA * vertRadius * sag;
        const bz = THREE.MathUtils.lerp(tipL.z, tipR.z, t) + sinA * zRadius * sag;
        curr.set(bx, Math.max(0.010, by), bz);
        if (i > 0) orientSegmentMesh(ropes.jumpSegs[i - 1], prev, curr);
        prev.copy(curr);
      }
      return;
    }

    if (kind === 'battleRope') {
      waveClock += 0.22;
      const aL = _vE.set(0.06, FP_CONSTANTS.battleRope.anchorY, FP_CONSTANTS.battleRope.anchorZ);
      const aR = _vF.set(-0.06, FP_CONSTANTS.battleRope.anchorY, FP_CONSTANTS.battleRope.anchorZ);
      const N = ropes.battleSegsL.length;
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();

      const syncWave = (tip, anchor, segs, phaseOffset, handHeightBias) => {
        const amp = 0.18 + Math.abs(handHeightBias) * 0.25;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const env = Math.sin(t * Math.PI) * (1 - 0.3 * t);
          const x = THREE.MathUtils.lerp(tip.x, anchor.x, t);
          const z = THREE.MathUtils.lerp(tip.z, anchor.z, t);
          const baseY = THREE.MathUtils.lerp(tip.y, anchor.y, t);
          const waveY = Math.sin(t * Math.PI * 3.0 - waveClock + phaseOffset) * amp * env;
          const sagY = -0.18 * env;
          p1.set(x, Math.max(0.022, baseY + waveY + sagY), z);
          if (i > 0) orientSegmentMesh(segs[i - 1], p0, p1);
          p0.copy(p1);
        }
      };

      syncWave(tipL, aL, ropes.battleSegsL, 0, gL.y - 0.92);
      syncWave(tipR, aR, ropes.battleSegsR, Math.PI, gR.y - 0.92);
    }
  }

  function syncTireAndHammer(rig, kind) {
    const gL = rig.getGripWorldPosition('L', _vA);
    const gR = rig.getGripWorldPosition('R', _vB);

    if (kind === 'tireFlip') {
      // Exact grounded rigid pivot around far edge (Z = farZ, Y = 0):
      const avgY = (gL.y + gR.y) * 0.5;
      const r = FP_CONSTANTS.tireHammer.tireOuterR;
      const farZ = FP_CONSTANTS.tireHammer.tireCenterZ + r;
      const A = r - -0.42; // 0.98
      const B = 0.32;
      const amp = Math.hypot(A, B);
      const phi = Math.atan2(B, A);
      const tilt = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(avgY / amp, -1, 1)) - phi, 0, 0.85);
      tireHammer.tireGroup.position.set(0, r * Math.sin(tilt), farZ - r * Math.cos(tilt));
      tireHammer.tireGroup.rotation.set(tilt, 0, 0);
      return;
    }

    // tireHammer: orient deterministically from right hand (handle butt) -> left hand (toward steel head)
    _yAxis.subVectors(gL, gR);
    if (_yAxis.lengthSq() < 1e-4) _yAxis.set(0, 0.7, 0.7);
    _yAxis.normalize();

    _xAxis.set(1, 0, 0);
    _xAxis.addScaledVector(_yAxis, -_xAxis.dot(_yAxis));
    if (_xAxis.lengthSq() < 1e-4) _xAxis.set(0, 0, 1);
    _xAxis.normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);

    // Position handle butt (local y = -0.35 m) strictly at right hand gR so BOTH hands sit strictly on shaft!
    tireHammer.hammerGroup.position.copy(gR).addScaledVector(_yAxis, 0.35);
    tireHammer.hammerGroup.quaternion.setFromRotationMatrix(_mat4);
  }

  function sync(rig, kind, ctx) {
    if (!rig) return;
    if (kind === 'kettlebellSingle' || kind === 'kettlebellDouble') {
      syncKettlebells(rig, kind, ctx);
    } else if (kind === 'ezBar' || kind === 'ezBarBench' || kind === 'ezBarIncline' || kind === 'ezBarDecline') {
      syncEzBar(rig);
    } else if (kind === 'stabilityBallEzBar') {
      syncEzBar(rig);
    } else if (kind === 'trapBar') {
      syncTrapBar(rig);
    } else if (kind === 'medicineBall' || kind === 'medicineBallMat') {
      if (medicineBall.userData.activeVariant === 'russian_twist' && ctx?.floorMat) {
        ctx.floorMat.group.visible = true;
        ctx.floorMat.group.rotation.y = 0;
        ctx.floorMat.group.position.z = 0;
      }
      syncMedicineBall(rig);
    } else if (kind === 'weightPlate' || kind === 'weightPlateMat') {
      syncWeightPlate(rig, ctx);
    } else if (kind === 'abWheel') {
      syncAbWheel(rig);
    } else if (kind.startsWith('band')) {
      syncBands(rig, kind, ctx);
    } else if (kind === 'jumpRope' || kind === 'battleRope' || kind === 'ropeClimb' || kind === 'stretchStrap') {
      syncRopes(rig, kind);
    } else if (kind === 'tireHammer' || kind === 'tireFlip') {
      syncTireAndHammer(rig, kind);
    }
  }

  function getColliders(kind) {
    const boxes = [];
    const capsules = [];

    if (kind === 'ezBar' || kind === 'ezBarBench' || kind === 'ezBarIncline' || kind === 'ezBarDecline' || kind === 'stabilityBallEzBar') {
      ezBar.updateWorldMatrix(true, false);
      const a = new THREE.Vector3(-FP_CONSTANTS.ezBar.gripSpanHalf, 0, 0).applyMatrix4(ezBar.matrixWorld);
      const b = new THREE.Vector3(FP_CONSTANTS.ezBar.gripSpanHalf, 0, 0).applyMatrix4(ezBar.matrixWorld);
      capsules.push({
        name: 'ezBarShaft',
        a,
        b,
        r: FP_CONSTANTS.ezBar.shaftRadius,
        checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR'],
      });
    } else if (kind === 'trapBar') {
      trapBar.updateWorldMatrix(true, false);
      const y = FP_CONSTANTS.trapBar.frameOffsetY;
      // Front & rear hex frame rails
      const fA = new THREE.Vector3(-0.34, y, FP_CONSTANTS.trapBar.innerHalfZ).applyMatrix4(trapBar.matrixWorld);
      const fB = new THREE.Vector3(0.34, y, FP_CONSTANTS.trapBar.innerHalfZ).applyMatrix4(trapBar.matrixWorld);
      const rA = new THREE.Vector3(-0.34, y, -FP_CONSTANTS.trapBar.innerHalfZ).applyMatrix4(trapBar.matrixWorld);
      const rB = new THREE.Vector3(0.34, y, -FP_CONSTANTS.trapBar.innerHalfZ).applyMatrix4(trapBar.matrixWorld);
      capsules.push(
        { name: 'trapBarFrontRail', a: fA, b: fB, r: 0.016, checkKeys: ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR'] },
        { name: 'trapBarRearRail', a: rA, b: rB, r: 0.016, checkKeys: ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR'] }
      );
    } else if (kind === 'medicineBall' || kind === 'medicineBallMat') {
      medicineBall.updateWorldMatrix(true, false);
      const c = new THREE.Vector3().setFromMatrixPosition(medicineBall.matrixWorld);
      capsules.push({
        name: 'medicineBall',
        a: c,
        b: c.clone(),
        r: FP_CONSTANTS.medicineBall.radius - 0.01,
        checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis'],
      });
    } else if (kind === 'plyoBox' || kind === 'plyoBoxDumbbells') {
      const px = plyoBox.position.x;
      const pz = plyoBox.position.z;
      boxes.push({
        name: 'plyoBox',
        min: new THREE.Vector3(px - 0.425, 0, pz - 0.375),
        max: new THREE.Vector3(px + 0.425, FP_CONSTANTS.plyoBox.topY - 0.015, pz + 0.375),
        checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis'],
      });
    } else if (
      (kind === 'bandAnchorLow' || kind === 'bandAnchorMid' || kind === 'bandAnchorHigh') &&
      bands.anchorPost.visible
    ) {
      const az = bands.anchorPost.position.z;
      boxes.push({
        name: 'bandAnchorPost',
        min: new THREE.Vector3(-0.04, 0, az - 0.04),
        max: new THREE.Vector3(0.04, 2.18, az + 0.04),
        checkKeys: ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR', 'shinL', 'shinR'],
      });
    }

    return { boxes, capsules };
  }

  function getPhysicsProfile(kind) {
    if (kind === 'stabilityBall' || kind === 'stabilityBallDumbbells' || kind === 'stabilityBallEzBar') {
      const v = stabilityBall.userData.activeVariant || 'crunch';
      if (
        v === 'pushup' ||
        v === 'dip' ||
        v === 'pike_rollout' ||
        v === 'glute_bridge' ||
        v === 'glute_bridge_single' ||
        v === 'prone_leg_raise' ||
        v === 'back_extension' ||
        v === 'wall_calf_raise'
      ) {
        return null;
      }
      return {
        supportPlane: {
          type: 'sphere',
          center: [stabilityBall.position.x, FP_CONSTANTS.stabilityBall.centerY, stabilityBall.position.z],
          radius: FP_CONSTANTS.stabilityBall.radius,
          margin: 0.022,
          bodyKeys: v === 'supine_fly' || v === 'supine_press' || v === 'supine_pullover' ? ['chest', 'midTorso'] : ['pelvis', 'midTorso', 'chest'],
        },
      };
    }
    if (kind === 'ezBar' || kind === 'ezBarBench' || kind === 'ezBarIncline' || kind === 'ezBarDecline') {
      const profile = {
        customResolve(rig, _equip, caps, helpers) {
          syncEzBar(rig);
          ezBar.updateWorldMatrix(true, false);
          if (kind === 'ezBar' && caps && helpers?.capsuleCapsuleClearance) {
            const halfW = FP_CONSTANTS.ezBar.gripSpanHalf;
            const barR = FP_CONSTANTS.ezBar.shaftRadius;
            let pushZ = 0;
            const barCap = {
              a: new THREE.Vector3(-halfW, 0, 0).applyMatrix4(ezBar.matrixWorld),
              b: new THREE.Vector3(halfW, 0, 0).applyMatrix4(ezBar.matrixWorld),
              r: barR,
            };
            for (const k of ['pelvis', 'midTorso', 'chest', 'thighL', 'thighR']) {
              if (!caps[k]) continue;
              const clr = helpers.capsuleCapsuleClearance(caps[k], barCap);
              if (clr < 0.008) pushZ = Math.max(pushZ, 0.009 - clr);
            }
            if (pushZ > 0.0005) {
              ezBar.position.z += pushZ;
              ezBar.updateWorldMatrix(true, false);
              if (typeof helpers.relockAnchors === 'function') {
                helpers.relockAnchors({ barPos: ezBar.position });
              }
              return 1;
            }
          }
          return 0;
        },
      };
      if (kind === 'ezBarBench') {
        profile.supportPlane = {
          type: 'flat',
          topY: 0.46,
          margin: 0.014,
          bodyKeys: ['head', 'chest', 'midTorso', 'pelvis'],
        };
      }
      return profile;
    }
    return null;
  }

  const jumpRopeSegNames = Array.from({ length: FP_CONSTANTS.jumpRope.segments }, (_, i) => `FP_JumpRopeSeg_${i}`);
  const battleRopeSegNames = [
    ...Array.from({ length: FP_CONSTANTS.battleRope.segments }, (_, i) => `FP_BattleRopeL_${i}`),
    ...Array.from({ length: FP_CONSTANTS.battleRope.segments }, (_, i) => `FP_BattleRopeR_${i}`),
  ];

  function getAuditMeta(kind) {
    if (kind === 'kettlebellSingle' || kind === 'kettlebellDouble') return null;
    switch (kind) {
      case 'ezBar':
      case 'ezBarBench':
      case 'ezBarIncline':
      case 'ezBarDecline':
        return {
          gripParts: ['FP_EzBar::mat_0', 'FP_EzBar::mat_1'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_EzBar::mat_0'], maxDistMm: 22, label: 'ez_bar_knurled_shaft_L' },
            { body: 'hand.R', targetParts: ['FP_EzBar::mat_0'], maxDistMm: 22, label: 'ez_bar_knurled_shaft_R' },
          ],
          movingParts: [{ name: 'FP_EzBar', ref: ezBar, expectedAxis: 'pos', minDelta: 0.02 }],
        };
      case 'trapBar':
        return {
          gripParts: ['FP_TrapBar::mat_0'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_TrapBar::mat_0'], maxDistMm: 22, label: 'trap_bar_handle_L' },
            { body: 'hand.R', targetParts: ['FP_TrapBar::mat_0'], maxDistMm: 22, label: 'trap_bar_handle_R' },
          ],
          movingParts: [{ name: 'FP_TrapBar', ref: trapBar, expectedAxis: 'pos', minDelta: 0.04 }],
        };
      case 'stabilityBall':
      case 'stabilityBallDumbbells':
      case 'stabilityBallEzBar': {
        const v = stabilityBall.userData.activeVariant || 'crunch';
        const ballMeshes = ['FP_StabilityBall::mat_1', 'FP_StabilityBall::mat_2'];
        const contactTargets = [];
        const gripParts = [];
        let cushionBodies;
        if (v === 'seated_press' || v === 'seated_curl' || v === 'french_press') {
          contactTargets.push({ body: 'pelvis', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_seated_pelvis' });
          cushionBodies = { 'FP_StabilityBall::mat_1': ['pelvis', 'thigh.L', 'thigh.R'], 'FP_StabilityBall::mat_2': ['pelvis', 'thigh.L', 'thigh.R'] };
        } else if (v === 'supine_fly' || v === 'supine_press' || v === 'supine_pullover') {
          contactTargets.push({ body: 'back', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_supine_upper_back' });
          cushionBodies = { 'FP_StabilityBall::mat_1': ['chest', 'midTorso'], 'FP_StabilityBall::mat_2': ['chest', 'midTorso'] };
        } else if (v === 'pike_rollout') {
          contactTargets.push(
            { body: 'shin.L', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_pike_shin_L' },
            { body: 'shin.R', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_pike_shin_R' }
          );
          cushionBodies = { 'FP_StabilityBall::mat_1': ['shin.L', 'shin.R', 'foot.L', 'foot.R'], 'FP_StabilityBall::mat_2': ['shin.L', 'shin.R', 'foot.L', 'foot.R'] };
        } else if (v === 'glute_bridge_single') {
          contactTargets.push({ body: 'foot.L', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_bridge_heel_L' });
          cushionBodies = { 'FP_StabilityBall::mat_1': ['foot.L', 'shin.L'], 'FP_StabilityBall::mat_2': ['foot.L', 'shin.L'] };
        } else if (v === 'glute_bridge') {
          contactTargets.push(
            { body: 'foot.L', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_bridge_heel_L' },
            { body: 'foot.R', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_bridge_heel_R' }
          );
          cushionBodies = { 'FP_StabilityBall::mat_1': ['foot.L', 'foot.R', 'shin.L', 'shin.R'], 'FP_StabilityBall::mat_2': ['foot.L', 'foot.R', 'shin.L', 'shin.R'] };
        } else if (v === 'back_extension' || v === 'prone_leg_raise') {
          contactTargets.push({ body: 'pelvis', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_prone_hips' });
          cushionBodies = { 'FP_StabilityBall::mat_1': ['pelvis', 'midTorso', 'thigh.L', 'thigh.R'], 'FP_StabilityBall::mat_2': ['pelvis', 'midTorso', 'thigh.L', 'thigh.R'] };
        } else if (v === 'wall_calf_raise') {
          contactTargets.push({ body: 'midTorso', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 25, label: 'ball_wall_lumbar' });
          cushionBodies = { 'FP_StabilityBall::mat_1': ['pelvis', 'midTorso', 'chest'], 'FP_StabilityBall::mat_2': ['pelvis', 'midTorso', 'chest'] };
        } else if (v === 'pushup' || v === 'dip') {
          gripParts.push('FP_StabilityBall::mat_1');
          contactTargets.push(
            { body: 'hand.L', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 22, label: 'ball_hand_L' },
            { body: 'hand.R', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 22, label: 'ball_hand_R' }
          );
          cushionBodies = { 'FP_StabilityBall::mat_1': ['hand.L', 'hand.R'], 'FP_StabilityBall::mat_2': ['hand.L', 'hand.R'] };
        } else {
          // 'crunch'
          contactTargets.push({ body: 'midTorso', targetParts: ['FP_StabilityBall::mat_1'], maxDistMm: 20, label: 'ball_crunch_lower_back' });
          cushionBodies = { 'FP_StabilityBall::mat_1': ['pelvis', 'midTorso', 'chest'], 'FP_StabilityBall::mat_2': ['pelvis', 'midTorso', 'chest'] };
        }
        if (kind === 'stabilityBallEzBar') {
          gripParts.push('FP_EzBar::mat_0');
          contactTargets.push(
            { body: 'hand.L', targetParts: ['FP_EzBar::mat_0'], maxDistMm: 22, label: 'ball_ez_bar_L' },
            { body: 'hand.R', targetParts: ['FP_EzBar::mat_0'], maxDistMm: 22, label: 'ball_ez_bar_R' }
          );
        }
        return {
          groundedParts: v === 'wall_calf_raise' ? [] : ['FP_StabilityBall'],
          cushionMeshes: ballMeshes,
          cushionBodies,
          gripParts,
          contactTargets,
          movingParts:
            kind === 'stabilityBallEzBar'
              ? [{ name: 'FP_EzBar', ref: ezBar, expectedAxis: 'pos', minDelta: 0.02 }]
              : [],
        };
      }
      case 'medicineBall':
        return {
          gripParts: ['FP_MedicineBall::mat_11'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_MedicineBall::mat_11'], maxDistMm: 22, label: 'medball_grip_L' },
            { body: 'hand.R', targetParts: ['FP_MedicineBall::mat_11'], maxDistMm: 22, label: 'medball_grip_R' },
          ],
          movingParts: [{ name: 'FP_MedicineBall', ref: medicineBall, expectedAxis: 'pos', minDelta: 0.02 }],
        };
      case 'medicineBallMat':
        return {
          groundedParts: ['FP_MedicineBall'],
          gripParts: ['FP_MedicineBall::mat_11'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_MedicineBall::mat_11'], maxDistMm: 22, label: 'medball_pushup_L' },
            { body: 'hand.R', targetParts: ['FP_MedicineBall::mat_11'], maxDistMm: 22, label: 'medball_pushup_R' },
          ],
        };
      case 'bosuBall':
      case 'bosuBallDumbbells': {
        const v = bosuBall.userData.activeVariant || 'squat';
        const domeMeshes = ['FP_BosuBall::mat_9', 'FP_BosuBall::mat_10'];
        if (v === 'pushup') {
          return {
            groundedParts: ['FP_BosuBall'],
            cushionMeshes: domeMeshes,
            cushionBodies: { 'FP_BosuBall::mat_9': ['hand.L', 'hand.R'], 'FP_BosuBall::mat_10': ['hand.L', 'hand.R'] },
            gripParts: domeMeshes,
            contactTargets: [
              { body: 'hand.L', targetParts: domeMeshes, maxDistMm: 22, label: 'bosu_pushup_hand_L' },
              { body: 'hand.R', targetParts: domeMeshes, maxDistMm: 22, label: 'bosu_pushup_hand_R' },
            ],
          };
        }
        if (v === 'crunch' || v === 'vsit_curl' || v === 'side_bend') {
          return {
            groundedParts: ['FP_BosuBall'],
            cushionMeshes: ['FP_BosuBall::mat_9'],
            cushionBodies: { 'FP_BosuBall::mat_9': ['pelvis'] },
            contactTargets: [
              { body: 'pelvis', targetParts: ['FP_BosuBall::mat_9'], maxDistMm: 25, label: 'bosu_crunch_pelvis' },
            ],
          };
        }
        return {
          groundedParts: ['FP_BosuBall'],
          footplateParts: domeMeshes,
          contactTargets: [
            { body: 'foot.L', targetParts: domeMeshes, maxDistMm: 25, label: 'bosu_squat_foot_L' },
            { body: 'foot.R', targetParts: domeMeshes, maxDistMm: 25, label: 'bosu_squat_foot_R' },
          ],
        };
      }
      case 'foamRoller': {
        const v = foamRoller.userData.activeVariant || 'back_roll';
        const rollerMeshes = ['FP_FoamRoller::mat_21', 'FP_FoamRoller::mat_22'];
        if (v === 'body_saw') {
          return {
            groundedParts: ['FP_FoamRoller'],
            cushionMeshes: rollerMeshes,
            cushionBodies: {
              'FP_FoamRoller::mat_21': ['shin.L', 'shin.R', 'foot.L', 'foot.R'],
              'FP_FoamRoller::mat_22': ['shin.L', 'shin.R', 'foot.L', 'foot.R'],
            },
            contactTargets: [
              { body: 'shin.L', targetParts: rollerMeshes, maxDistMm: 20, label: 'roller_bodysaw_shin_L' },
              { body: 'shin.R', targetParts: rollerMeshes, maxDistMm: 20, label: 'roller_bodysaw_shin_R' },
            ],
          };
        }
        if (v === 'hip_roll') {
          return {
            groundedParts: ['FP_FoamRoller'],
            cushionMeshes: rollerMeshes,
            cushionBodies: { 'FP_FoamRoller::mat_21': ['pelvis'], 'FP_FoamRoller::mat_22': ['pelvis'] },
            contactTargets: [
              { body: 'pelvis', targetParts: rollerMeshes, maxDistMm: 25, label: 'roller_hip_pelvis' },
            ],
          };
        }
        return {
          groundedParts: ['FP_FoamRoller'],
          cushionMeshes: rollerMeshes,
          cushionBodies: {
            'FP_FoamRoller::mat_21': ['chest', 'midTorso'],
            'FP_FoamRoller::mat_22': ['chest', 'midTorso'],
          },
          contactTargets: [
            { body: 'chest', targetParts: rollerMeshes, maxDistMm: 25, label: 'roller_back_thoracic' },
          ],
        };
      }
      case 'plyoBox':
      case 'plyoBoxDumbbells': {
        const v = plyoBox.userData.activeVariant || 'step_up';
        if (v === 'incline_pushup') {
          return {
            groundedParts: ['FP_PlyoBox'],
            gripParts: ['FP_PlyoBox::mat_0'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 22, label: 'plyo_pushup_hand_L' },
              { body: 'hand.R', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 22, label: 'plyo_pushup_hand_R' },
            ],
          };
        }
        if (v === 'split_squat') {
          return {
            groundedParts: ['FP_PlyoBox'],
            footplateParts: ['FP_PlyoBox::mat_0'],
            contactTargets: [
              { body: 'foot.L', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 28, label: 'plyo_split_squat_rear_foot' },
            ],
          };
        }
        if (v === 'box_jump') {
          return {
            groundedParts: ['FP_PlyoBox'],
            footplateParts: ['FP_PlyoBox::mat_0'],
            contactTargets: [
              { body: 'foot.L', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 28, phases: [0.5], label: 'plyo_box_jump_land_L' },
              { body: 'foot.R', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 28, phases: [0.5], label: 'plyo_box_jump_land_R' },
            ],
          };
        }
        return {
          groundedParts: ['FP_PlyoBox'],
          footplateParts: ['FP_PlyoBox::mat_0'],
          contactTargets: [
            { body: 'foot.R', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 28, label: 'plyo_stepup_lead_foot' },
            { body: 'foot.L', targetParts: ['FP_PlyoBox::mat_0'], maxDistMm: 28, phases: [0.5], label: 'plyo_stepup_trail_foot' },
          ],
        };
      }
      case 'weightPlate':
        return {
          gripParts: ['FP_WeightPlate::mat_4', 'FP_WeightPlate::mat_0'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_WeightPlate::mat_4'], maxDistMm: 22, label: 'weight_plate_rim_L' },
            { body: 'hand.R', targetParts: ['FP_WeightPlate::mat_4'], maxDistMm: 22, label: 'weight_plate_rim_R' },
          ],
          movingParts: [{ name: 'FP_WeightPlate', ref: weightPlate, expectedAxis: 'pos', minDelta: 0.02 }],
        };
      case 'weightPlateMat':
        return {
          gripParts: [],
          skipAutoGripLinkage: true,
          cushionMeshes: ['FP_WeightPlate::mat_4'],
          cushionBodies: { 'FP_WeightPlate::mat_4': ['chest', 'midTorso'] },
          contactTargets: [
            { body: 'chest', targetParts: ['FP_WeightPlate::mat_4'], maxDistMm: 25, label: 'weighted_plank_back_plate' },
          ],
        };
      case 'abWheel':
        return {
          gripParts: ['FP_AbWheelGripL', 'FP_AbWheelGripR', 'FP_AbWheelAxle'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_AbWheelGripL'], maxDistMm: 20, label: 'abwheel_grip_L' },
            { body: 'hand.R', targetParts: ['FP_AbWheelGripR'], maxDistMm: 20, label: 'abwheel_grip_R' },
          ],
          movingParts: [{ name: 'FP_AbWheel', ref: abWheel, expectedAxis: 'pos', minDelta: 0.04 }],
        };
      case 'jumpRope':
        return {
          gripParts: ['FP_RopeHandleL::mat_0', 'FP_RopeHandleR::mat_0'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_RopeHandleL::mat_0'], maxDistMm: 20, label: 'jumprope_handle_L' },
            { body: 'hand.R', targetParts: ['FP_RopeHandleR::mat_0'], maxDistMm: 20, label: 'jumprope_handle_R' },
          ],
          noCollisionParts: [...jumpRopeSegNames],
          nonBlockingParts: ['FP_JumpRope', 'FP_RopeHandleL', 'FP_RopeHandleR', ...jumpRopeSegNames],
          movingParts: [{ name: 'FP_RopeHandleL', ref: ropes.handleL, expectedAxis: 'pos', minDelta: 0.01 }],
        };
      case 'battleRope':
        return {
          groundedParts: ['FP_BattleRopeAnchor'],
          gripParts: ['FP_RopeHandleL::mat_0', 'FP_RopeHandleR::mat_0'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_RopeHandleL::mat_0'], maxDistMm: 20, label: 'battlerope_handle_L' },
            { body: 'hand.R', targetParts: ['FP_RopeHandleR::mat_0'], maxDistMm: 20, label: 'battlerope_handle_R' },
          ],
          noCollisionParts: [...battleRopeSegNames],
          nonBlockingParts: ['FP_BattleRope', 'FP_RopeHandleL', 'FP_RopeHandleR', ...battleRopeSegNames],
          movingParts: [{ name: 'FP_RopeHandleL', ref: ropes.handleL, expectedAxis: 'pos', minDelta: 0.03 }],
        };
      case 'ropeClimb':
        return {
          gripParts: ['FP_ClimbRopeShaft'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_ClimbRopeShaft'], maxDistMm: 22, label: 'climb_rope_hand_L' },
            { body: 'hand.R', targetParts: ['FP_ClimbRopeShaft'], maxDistMm: 22, label: 'climb_rope_hand_R' },
          ],
          nonBlockingParts: ['FP_ClimbRope', 'FP_ClimbRopeShaft'],
        };
      case 'stretchStrap':
        return {
          gripParts: ['FP_StretchStrapL', 'FP_StretchStrapR'],
          noCollisionParts: ['FP_StretchStrapL', 'FP_StretchStrapR'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_StretchStrapL'], maxDistMm: 20, label: 'stretch_strap_hand_L' },
            { body: 'hand.R', targetParts: ['FP_StretchStrapR'], maxDistMm: 20, label: 'stretch_strap_hand_R' },
            { body: 'foot.L', targetParts: ['FP_StretchStrapL'], maxDistMm: 25, label: 'stretch_strap_foot_L' },
            { body: 'foot.R', targetParts: ['FP_StretchStrapR'], maxDistMm: 25, label: 'stretch_strap_foot_R' },
          ],
          nonBlockingParts: ['FP_StretchStrap', 'FP_StretchStrapL', 'FP_StretchStrapR'],
        };
      case 'tireHammer':
        return {
          groundedParts: ['FP_TractorTire'],
          gripParts: ['FP_SledgeHammerShaft'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_SledgeHammerShaft'], maxDistMm: 22, label: 'sledgehammer_shaft_L' },
            { body: 'hand.R', targetParts: ['FP_SledgeHammerShaft'], maxDistMm: 22, label: 'sledgehammer_shaft_R' },
          ],
          movingParts: [{ name: 'FP_SledgeHammer', ref: tireHammer.hammerGroup, expectedAxis: 'pos', minDelta: 0.05 }],
        };
      case 'tireFlip':
        return {
          groundedParts: ['FP_TractorTire'],
          gripParts: ['FP_TractorTireMesh'],
          contactTargets: [
            { body: 'hand.L', targetParts: ['FP_TractorTireMesh'], maxDistMm: 22, label: 'tire_flip_rim_L' },
            { body: 'hand.R', targetParts: ['FP_TractorTireMesh'], maxDistMm: 22, label: 'tire_flip_rim_R' },
          ],
          movingParts: [{ name: 'FP_TractorTire', ref: tireHammer.tireGroup, expectedAxis: 'rot', minDelta: 0.05 }],
        };
      default:
        if (kind === 'bandAnkleLoop') {
          return {
            groundedParts: [],
            gripParts: [],
            skipAutoGripLinkage: true,
            noCollisionParts: ['FP_BandStrandBase', 'FP_BandStrandLoop2'],
            contactTargets: [
              { body: 'shin.L', targetParts: ['FP_BandStrandBase', 'FP_BandStrandLoop2'], maxDistMm: 28, label: 'ankle_band_shin_L' },
              { body: 'shin.R', targetParts: ['FP_BandStrandBase', 'FP_BandStrandLoop2'], maxDistMm: 28, label: 'ankle_band_shin_R' },
            ],
            nonBlockingParts: ['FP_BandStrandBase', 'FP_BandStrandLoop2'],
          };
        }
        if (kind === 'bandAnchorHigh' && bands.group.userData.isPullup) {
          return {
            groundedParts: [],
            gripParts: ['TechnogymPullUpRig::mat_1', 'TechnogymPullUpRig::mat_2', 'TechnogymPullUpRig::mat_0'],
            noCollisionParts: ['FP_BandStrandL', 'FP_BandStrandR', 'FP_BandStrandBase'],
            contactTargets: [
              { body: 'hand.L', targetParts: ['TechnogymPullUpRig::mat_1', 'TechnogymPullUpRig::mat_2', 'TechnogymPullUpRig::mat_0'], maxDistMm: 22, label: 'band_pullup_bar_L' },
              { body: 'hand.R', targetParts: ['TechnogymPullUpRig::mat_1', 'TechnogymPullUpRig::mat_2', 'TechnogymPullUpRig::mat_0'], maxDistMm: 22, label: 'band_pullup_bar_R' },
            ],
            nonBlockingParts: ['FP_BandStrandL', 'FP_BandStrandR', 'FP_BandStrandBase', 'FP_BandStrandLoop2'],
          };
        }
        if (kind.startsWith('band')) {
          const oneArm = bands.group.userData.oneArmSide;
          const cts = [];
          const gps = [];
          if (!oneArm || oneArm === 'L') {
            gps.push('FP_BandHandleL');
            cts.push({ body: 'hand.L', targetParts: ['FP_BandHandleL'], maxDistMm: 20, label: 'band_handle_L' });
          }
          if (!oneArm || oneArm === 'R') {
            gps.push('FP_BandHandleR');
            cts.push({ body: 'hand.R', targetParts: ['FP_BandHandleR'], maxDistMm: 20, label: 'band_handle_R' });
          }
          return {
            groundedParts: bands.anchorPost.visible ? ['FP_BandAnchorPost'] : [],
            gripParts: gps,
            skipAutoGripLinkage: Boolean(oneArm),
            noCollisionParts: ['FP_BandStrandL', 'FP_BandStrandR', 'FP_BandStrandBase', 'FP_BandStrandLoop2'],
            contactTargets: cts,
            nonBlockingParts: [
              'FP_BandHandleL',
              'FP_BandHandleR',
              'FP_BandStrandL',
              'FP_BandStrandR',
              'FP_BandStrandBase',
              'FP_BandStrandLoop2',
            ],
          };
        }
        return null;
    }
  }

  return {
    id: 'functionalProps',
    group: root,
    kinds: FUNCTIONAL_PROP_KINDS,
    handles: {
      ezBar,
      trapBar,
      stabilityBall,
      medicineBall,
      bosuBall,
      foamRoller,
      plyoBox,
      weightPlate,
      abWheel,
      tireHammer,
      bands,
      ropes,
      fpConstants: FP_CONSTANTS,
    },
    setActive,
    sync,
    getColliders,
    getPhysicsProfile,
    getAuditMeta,
  };
}
