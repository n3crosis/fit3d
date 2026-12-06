import '@ui-sdk/core/web.css';
import '@ui-sdk/web/tabs';
import '@ui-sdk/web/segmented-control';
import '@ui-sdk/web/toggle';
import '@ui-sdk/web/slider';
import '@ui-sdk/web/collapsible';
import '@ui-sdk/web/toolbar';
import '@ui-sdk/web/input';
import { createAgent } from '@ui-sdk/web/agent';
import './style.css';

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HumanBodyRig } from './body/HumanBodyRig.js';
import { resolveExerciseMuscles } from './body/ExerciseMuscleMap.js';
import { CollisionDebugOverlay } from './body/CollisionEngine.js';
import { HalfPhysicsSolver } from './physics/HalfPhysicsSolver.js';
import { GymEquipmentManager } from './equipment/GymEquipment.js';
import { ANIMATED_EXERCISES } from './animations/ExerciseAnimations.js';
import { compileExerciseAnimation } from './engine/ExerciseCompiler.js';
import {
  WORKOUT_CATEGORIES,
  EQUIPMENT_GROUPS,
  COMMERCIAL_GYM_LIBRARY,
  COMMERCIAL_BY_ID,
  FEATURED_GYM_ITEMS,
  mapBodyPartToCategory,
  mapEquipmentToGroup,
  formatCatalogEntry,
} from './engine/CommercialGymCatalog.js';

const uiAgent = createAgent();
window.__UI_AGENT__ = uiAgent;

function readSliderScalar(val) {
  return Array.isArray(val) ? Number(val[0]) : Number(val);
}

// ---------------------------------------------------------------------------
// 1. Studio Scene, Renderer & Photography Lighting
// ---------------------------------------------------------------------------
const canvas = document.getElementById('studio-canvas');
const viewportPane = document.getElementById('viewport-pane');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});

let isSoftwareGL = false;
try {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  isSoftwareGL = /swiftshader|llvmpipe|software/i.test(rName);
} catch {
  isSoftwareGL = false;
}

renderer.setPixelRatio(isSoftwareGL ? 1 : Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 40);
camera.position.set(1.82, 2.02, 2.38);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.25;
controls.maxDistance = 6.5;
controls.target.set(-0.08, 1.05, -0.06);

const hemiLight = new THREE.HemisphereLight(0xdce6f7, 0x161922, 0.72);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfffaf4, 1.92);
keyLight.position.set(2.8, 4.4, 3.2);
keyLight.castShadow = false;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x9bb8e8, 0.78);
fillLight.position.set(-3.2, 2.4, 1.8);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xcfe0ff, 1.15);
rimLight.position.set(-1.4, 3.2, -3.4);
scene.add(rimLight);

const equipment = new GymEquipmentManager(scene);
equipment.onAssetLoaded(() => requestRender(false));
const physics = new HalfPhysicsSolver();
const collisionOverlay = new CollisionDebugOverlay(scene);

// ---------------------------------------------------------------------------
// 2. Application State
// ---------------------------------------------------------------------------
const state = {
  tab: 'animations',             // 'animations' | 'dataset'
  playing: true,
  speed: 1.0,
  cycle01: 0.45,
  activeExerciseSpec: null,
  featuredList: [],
  featuredCategory: 'all',
  flagshipIds: new Set(ANIMATED_EXERCISES.map((a) => a.id)),
  showSynergists: true,
  showSkeleton: false,
  showBounds: false,
  physicsEnabled: true,
  styleMode: 0,
  lang: 'en',
  exercises: [],
  exerciseById: new Map(),
  allCatalogEntries: [],
  curatedCatalogEntries: [],
  filteredDataset: [],
  datasetRenderedCount: 0,
  selectedExerciseId: '0025',
  libraryScope: 'all',           // 'curated' | 'all'
  libraryCategory: 'all',
  libraryEquipment: 'All',
  searchQuery: '',
  cameraLerpTarget: null,
  lastPhysicsResult: null,
};

let rig = null;
let syncUiProgrammatic = false;
let datasetObserver = null;
const DATASET_PAGE_SIZE = 100;

// ---------------------------------------------------------------------------
// 3. Camera Transitions & Presets
// ---------------------------------------------------------------------------
let autoFramePendingForExId = null;

const _afBox = new THREE.Box3();
const _afAvatarBox = new THREE.Box3();
const _afEquipBox = new THREE.Box3();
const _afMeshBox = new THREE.Box3();
const _afPt = new THREE.Vector3();
const _afDir = new THREE.Vector3();
const _afForward = new THREE.Vector3();
const _afRight = new THREE.Vector3();
const _afUp = new THREE.Vector3();
const _afWorldUp = new THREE.Vector3(0, 1, 0);
const _afTarget = new THREE.Vector3();
const _afBasePos = new THREE.Vector3();
const _afBaseTarget = new THREE.Vector3();
const _afCorner = new THREE.Vector3();
const _afRel = new THREE.Vector3();

const _AF_BONES = [
  'head', 'neck', 'spine_03', 'spine_02', 'spine_01', 'pelvis',
  'upperarm.L', 'upperarm.R', 'forearm.L', 'forearm.R', 'hand.L', 'hand.R',
  'thigh.L', 'thigh.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R', 'toes.L', 'toes.R',
];

const _PLATE_PROP_KINDS = new Set([
  'freeBarbell', 'squatRack', 'deadliftPlatform', 'benchPress', 'benchFlatBarbell',
  'benchInclinePress', 'benchDeclinePress', 'floorMatBarbell',
  'smithMachine', 'smithBenchFlat', 'smithBenchIncline', 'smithBenchDecline',
  'ezBar', 'ezBarBench', 'ezBarIncline', 'ezBarDecline', 'stabilityBallEzBar',
  'preacherBenchBarbell', 'preacherBenchEzBar', 'utilityBenchBarbell', 'utilityBenchEzBar',
  'trapBar', 'weightPlate', 'weightPlateMat',
]);

/**
 * Computes an unobstructed, full-body + primary-equipment auto-framed camera across
 * rep phases [0.00, 0.25, 0.50] so heads, overhead barbell plates, feet, and equipment
 * never crop at viewport edges (preserving calibrated viewing azimuths except armCurlMachine).
 */
function computeAutoFramedCamera(spec) {
  if (!spec || !spec.camera) {
    return { pos: [1.85, 1.42, 2.55], target: [0, 0.92, 0] };
  }
  const origPos = spec._rawCamera?.pos || spec.camera.pos;
  const origTarget = spec._rawCamera?.target || spec.camera.target;
  const kind = spec.equipmentKind || 'none';

  _afBasePos.set(origPos[0], origPos[1], origPos[2]);
  _afBaseTarget.set(origTarget[0], origTarget[1], origTarget[2]);

  // armCurlMachine: verified 0-occlusion front-3/4 corridor clearing restored arched upright mat_0 & preacher pad mat_5.
  if (kind === 'armCurlMachine') {
    _afBasePos.set(2.85, 1.38, 0.55);
    _afBaseTarget.set(0, 0.88, 0.12);
  }

  _afDir.subVectors(_afBasePos, _afBaseTarget);
  const origDist = Math.max(1.2, _afDir.length());
  _afDir.divideScalar(origDist);

  if (!rig) {
    return {
      pos: [_afBasePos.x, _afBasePos.y, _afBasePos.z],
      target: [_afBaseTarget.x, _afBaseTarget.y, _afBaseTarget.z],
    };
  }

  _afAvatarBox.makeEmpty();
  _afEquipBox.makeEmpty();

  const hasBigPlates = _PLATE_PROP_KINDS.has(kind);
  const handPadY = hasBigPlates ? 0.26 : 0.13;
  const handPadXZ = hasBigPlates ? 0.22 : 0.12;

  for (const ph of [0.0, 0.25, 0.5]) {
    spec.evaluate(rig, equipment, ph);
    scene.updateMatrixWorld(true);
    equipment.syncDynamicProps(rig, kind);
    scene.updateMatrixWorld(true);

    for (const bn of _AF_BONES) {
      if (!rig.bones.has(bn)) continue;
      rig.getBoneWorldPosition(bn, _afPt);
      if (bn === 'head') {
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x - 0.13, _afPt.y - 0.08, _afPt.z - 0.13));
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x + 0.13, _afPt.y + 0.19, _afPt.z + 0.13));
      } else if (bn.startsWith('hand.')) {
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x - handPadXZ, _afPt.y - handPadY, _afPt.z - handPadXZ));
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x + handPadXZ, _afPt.y + handPadY, _afPt.z + handPadXZ));
      } else if (bn.startsWith('foot.') || bn.startsWith('toes.')) {
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x - 0.10, Math.min(_afPt.y - 0.06, 0.0), _afPt.z - 0.12));
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x + 0.10, _afPt.y + 0.08, _afPt.z + 0.12));
      } else {
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x - 0.14, _afPt.y - 0.10, _afPt.z - 0.14));
        _afAvatarBox.expandByPoint(_afCorner.set(_afPt.x + 0.14, _afPt.y + 0.10, _afPt.z + 0.14));
      }
    }

    // Union visible equipment mesh bounds (clamped near the athlete so massive towers don't shrink the body)
    if (kind !== 'none') {
      equipment.root.traverse((obj) => {
        if (!obj.visible || !obj.isMesh || !obj.geometry) return;
        let p = obj.parent;
        while (p && p !== equipment.root) {
          if (!p.visible) return;
          p = p.parent;
        }
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        if (!obj.geometry.boundingBox || obj.geometry.boundingBox.isEmpty()) return;
        _afMeshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
        _afEquipBox.union(_afMeshBox);
      });
    }
  }

  if (_afAvatarBox.isEmpty()) {
    return {
      pos: [_afBasePos.x, _afBasePos.y, _afBasePos.z],
      target: [_afBaseTarget.x, _afBaseTarget.y, _afBaseTarget.z],
    };
  }

  // Clamp equipment framing envelope around the athlete so tall rigs/towers stay well-framed without shrinking avatar
  _afBox.copy(_afAvatarBox);
  if (!_afEquipBox.isEmpty()) {
    const eqMinX = Math.max(_afEquipBox.min.x, _afAvatarBox.min.x - 0.85);
    const eqMaxX = Math.min(_afEquipBox.max.x, _afAvatarBox.max.x + 0.85);
    const eqMinY = Math.max(0.0, Math.max(_afEquipBox.min.y, _afAvatarBox.min.y - 0.12));
    const eqMaxY = Math.min(_afEquipBox.max.y, _afAvatarBox.max.y + 0.32);
    const eqMinZ = Math.max(_afEquipBox.min.z, _afAvatarBox.min.z - 0.85);
    const eqMaxZ = Math.min(_afEquipBox.max.z, _afAvatarBox.max.z + 0.85);
    if (eqMinX <= eqMaxX && eqMinY <= eqMaxY && eqMinZ <= eqMaxZ) {
      _afBox.expandByPoint(_afCorner.set(eqMinX, eqMinY, eqMinZ));
      _afBox.expandByPoint(_afCorner.set(eqMaxX, eqMaxY, eqMaxZ));
    }
  }

  const avatarCenter = _afAvatarBox.getCenter(new THREE.Vector3());
  const fitCenter = _afBox.getCenter(new THREE.Vector3());

  // Re-center vertically onto full head-to-toe + overhead-reach span; keep horizontal shift subtle to preserve occlusion clearance
  const desiredY = avatarCenter.y * 0.65 + fitCenter.y * 0.35;
  _afTarget.set(
    THREE.MathUtils.lerp(_afBaseTarget.x, fitCenter.x, 0.30),
    THREE.MathUtils.lerp(_afBaseTarget.y, desiredY, 0.78),
    THREE.MathUtils.lerp(_afBaseTarget.z, fitCenter.z, 0.30)
  );

  // Build camera orthonormal frame along _afDir (camera -> target is _afForward = -_afDir)
  _afForward.copy(_afDir).negate();
  _afRight.crossVectors(_afForward, _afWorldUp);
  if (_afRight.lengthSq() < 1e-6) _afRight.set(1, 0, 0);
  else _afRight.normalize();
  _afUp.crossVectors(_afRight, _afForward).normalize();

  const fovRad = THREE.MathUtils.degToRad(camera.fov || 36);
  const tanHalfV = Math.tan(fovRad * 0.5);
  // Fit inside min(liveAspect, 640/460) so both 4:3 QA frames & wide desktop viewports have zero crop!
  const refAspect = Math.max(0.9, Math.min(camera.aspect || 1.39, 1.39));
  const tanHalfH = tanHalfV * refAspect;

  const requiredDistForBox = (box, fillV, fillH) => {
    let req = 0;
    const xs = [box.min.x, box.max.x];
    const ys = [box.min.y, box.max.y];
    const zs = [box.min.z, box.max.z];
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          _afRel.set(xs[ix] - _afTarget.x, ys[iy] - _afTarget.y, zs[iz] - _afTarget.z);
          const rx = Math.abs(_afRel.dot(_afRight));
          const ry = Math.abs(_afRel.dot(_afUp));
          const rz = _afRel.dot(_afDir);
          const dv = rz + ry / (tanHalfV * fillV);
          const dh = rz + rx / (tanHalfH * fillH);
          if (dv > req) req = dv;
          if (dh > req) req = dh;
        }
      }
    }
    return req;
  };

  const dAvatar = requiredDistForBox(_afAvatarBox, 0.86, 0.88);
  const dFull = requiredDistForBox(_afBox, 0.90, 0.90);
  const finalDist = THREE.MathUtils.clamp(Math.max(origDist, dAvatar, dFull), 1.8, 5.8);

  const pos = [
    Number((_afTarget.x + _afDir.x * finalDist).toFixed(3)),
    Number((_afTarget.y + _afDir.y * finalDist).toFixed(3)),
    Number((_afTarget.z + _afDir.z * finalDist).toFixed(3)),
  ];
  const target = [
    Number(_afTarget.x.toFixed(3)),
    Number(_afTarget.y.toFixed(3)),
    Number(_afTarget.z.toFixed(3)),
  ];
  return { pos, target };
}

function transitionCamera(posArr, targetArr, immediate = false) {
  const toPos = new THREE.Vector3(...posArr);
  const toTarget = new THREE.Vector3(...targetArr);
  if (immediate || isSoftwareGL) {
    camera.position.copy(toPos);
    controls.target.copy(toTarget);
    controls.update();
    state.cameraLerpTarget = null;
    requestRender(false);
  } else {
    state.cameraLerpTarget = { pos: toPos, target: toTarget };
    requestRender(false);
  }
}

function applyCameraPreset(preset) {
  const anim = state.activeExerciseSpec;
  const center = anim ? new THREE.Vector3(...anim.camera.target) : new THREE.Vector3(0, 0.92, 0);
  const baseDist = anim
    ? Math.max(2.65, new THREE.Vector3(...anim.camera.pos).distanceTo(center))
    : 2.65;

  if (preset === 'hero') {
    if (anim) {
      transitionCamera(anim.camera.pos, anim.camera.target);
    } else {
      transitionCamera([1.45, 1.38, 2.25], [0, 0.92, 0]);
    }
  } else if (preset === 'front') {
    transitionCamera([center.x, center.y + 0.12, center.z + baseDist], [center.x, center.y, center.z]);
  } else if (preset === 'side') {
    transitionCamera([center.x + baseDist, center.y + 0.1, center.z], [center.x, center.y, center.z]);
  } else if (preset === 'back') {
    transitionCamera([center.x, center.y + 0.15, center.z - baseDist], [center.x, center.y, center.z]);
  }
}

controls.addEventListener('start', () => {
  state.cameraLerpTarget = null;
  autoFramePendingForExId = null;
});
controls.addEventListener('change', () => {
  if (!inAnimate) requestRender(false);
});

// ---------------------------------------------------------------------------
// 4. Hero Header & Muscle Activation
// ---------------------------------------------------------------------------
const CATEGORY_LABEL_BY_KEY = new Map(WORKOUT_CATEGORIES.map((c) => [c.key, c.label]));

function updateHeroHeader(exRecord, animSpec = null) {
  const bpEl = document.getElementById('hero-bodypart');
  const eqEl = document.getElementById('hero-equipment');
  const titleEl = document.getElementById('hero-title');
  const subEl = document.getElementById('hero-subtitle');
  const chipsEl = document.getElementById('hero-muscle-chips');

  const curated = exRecord ? COMMERCIAL_BY_ID.get(exRecord.id) : null;
  if (bpEl) {
    const catKey = curated?.category || (exRecord?.body_part ? mapBodyPartToCategory(exRecord.body_part) : null);
    bpEl.textContent = (catKey && CATEGORY_LABEL_BY_KEY.get(catKey)) || exRecord?.body_part || 'Full Body';
  }
  if (eqEl) {
    eqEl.textContent =
      curated?.equipmentGroup ||
      (exRecord?.equipment ? mapEquipmentToGroup(exRecord.equipment, exRecord.name) : 'Bodyweight');
  }

  if (animSpec) {
    titleEl.textContent = animSpec.displayTitle;
    subEl.textContent = animSpec.displaySubtitle;
  }

  const chips = [];
  if (exRecord?.target) {
    chips.push(`<span class="m-chip primary">${exRecord.target}</span>`);
  }
  if (state.showSynergists && exRecord) {
    const secs = new Set();
    if (exRecord.muscle_group && exRecord.muscle_group !== exRecord.target) {
      secs.add(exRecord.muscle_group);
    }
    for (const s of exRecord.secondary_muscles || []) {
      if (s !== exRecord.target) secs.add(s);
    }
    for (const s of Array.from(secs).slice(0, 4)) {
      chips.push(`<span class="m-chip secondary">${s}</span>`);
    }
  }
  chipsEl.innerHTML = chips.join('');
}

function updateHowTo(exRecord) {
  const stepsEl = document.getElementById('howto-steps');
  if (!stepsEl) return;
  if (!exRecord) {
    stepsEl.innerHTML = '<li>Select an exercise to view step-by-step instructions.</li>';
    return;
  }
  const steps =
    state.lang === 'zh' && exRecord.steps_zh?.length
      ? exRecord.steps_zh
      : exRecord.steps_en || [];
  stepsEl.innerHTML = steps.map((s) => `<li>${s}</li>`).join('');
}

function applyMusclesForActiveState() {
  if (!rig) return;
  const ex = state.exerciseById.get(state.selectedExerciseId);
  const spec = state.activeExerciseSpec;
  const resolved = spec?.muscleOverride || resolveExerciseMuscles(ex || {});
  rig.setMuscleActivation({
    primaryParts: resolved.primaryParts,
    secondaryParts: state.showSynergists ? resolved.secondaryParts : [],
    lowerBack: resolved.lowerBack || 0,
    pulse: 0.65,
  });
  updateHeroHeader(ex, spec);
  updateHowTo(ex);
  requestRender(false);
}

// ---------------------------------------------------------------------------
// 5. Exercise Selection
// ---------------------------------------------------------------------------
function selectExerciseById(exId, immediateCam = false) {
  const ex = state.exerciseById.get(exId) || state.exercises[0];
  if (!ex) return;

  const rawSpec = compileExerciseAnimation(ex);
  const spec = {
    ...rawSpec,
    _rawCamera: rawSpec.camera
      ? { pos: [...rawSpec.camera.pos], target: [...rawSpec.camera.target] }
      : { pos: [1.85, 1.42, 2.55], target: [0, 0.92, 0] },
  };
  state.selectedExerciseId = ex.id;
  state.activeExerciseSpec = spec;
  autoFramePendingForExId = ex.id;

  equipment.setActive(spec.equipmentKind);
  spec.camera = computeAutoFramedCamera(spec);
  equipment.whenReady(spec.equipmentKind).then(() => {
    if (state.selectedExerciseId === ex.id) {
      if (autoFramePendingForExId === ex.id) {
        spec.camera = computeAutoFramedCamera(spec);
        transitionCamera(spec.camera.pos, spec.camera.target, immediateCam);
        autoFramePendingForExId = null;
      }
      evaluateCurrentFrame();
      requestRender(false);
    }
  });
  applyMusclesForActiveState();
  transitionCamera(spec.camera.pos, spec.camera.target, immediateCam);

  document.querySelectorAll('.ex-card').forEach((el) => {
    const isMatch = el.dataset.exId === ex.id;
    el.classList.toggle('active', isMatch);
    if (isMatch) el.scrollIntoView({ block: 'nearest' });
  });
  document.querySelectorAll('.ds-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.exId === ex.id);
  });

  const camGroup = document.getElementById('cam-group');
  if (camGroup) {
    syncUiProgrammatic = true;
    camGroup.value = 'hero';
    syncUiProgrammatic = false;
  }

  evaluateCurrentFrame();
  requestRender(true);
}

function selectFeaturedIndex(idx, immediateCam = false) {
  const item = state.featuredList[idx] || state.featuredList[0];
  if (item) selectExerciseById(item.id, immediateCam);
}

// ---------------------------------------------------------------------------
// 6. Tab Navigation & Categorized Commercial Gym Lists
// ---------------------------------------------------------------------------
function handleTabChange(tabName, immediateCam = false) {
  const normalized = tabName === 'dataset' ? 'dataset' : 'animations';
  state.tab = normalized;
  const tabsEl = document.getElementById('studio-tabs');
  if (tabsEl && tabsEl.value !== normalized) {
    syncUiProgrammatic = true;
    tabsEl.value = normalized;
    syncUiProgrammatic = false;
  }

  if (normalized === 'animations') {
    renderFeaturedList();
    selectExerciseById(state.selectedExerciseId, immediateCam);
  } else {
    renderDatasetList();
  }
}

function buildFeaturedUI() {
  state.featuredList = FEATURED_GYM_ITEMS.map((item) => {
    const ex = state.exerciseById.get(item.id);
    const spec = compileExerciseAnimation(
      ex || { id: item.id, name: item.title, equipment: item.equipmentGroup }
    );
    return {
      ...spec,
      category: item.category,
      equipmentGroup: item.equipmentGroup,
    };
  });

  const filterWrap = document.getElementById('featured-category-filters');
  filterWrap.innerHTML = '';
  for (const cat of WORKOUT_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill${cat.key === state.featuredCategory ? ' active' : ''}`;
    btn.textContent = cat.label;
    btn.addEventListener('click', () => {
      state.featuredCategory = cat.key;
      filterWrap.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderFeaturedList();
    });
    filterWrap.appendChild(btn);
  }

  renderFeaturedList();
}

function renderFeaturedList() {
  const container = document.getElementById('animated-exercise-list');
  container.innerHTML = '';

  const visible = state.featuredList.filter(
    (spec) => state.featuredCategory === 'all' || spec.category === state.featuredCategory
  );

  const countEl = document.getElementById('featured-count');
  if (countEl) {
    countEl.textContent = `${visible.length} ${visible.length === 1 ? 'exercise' : 'exercises'}`;
  }

  visible.forEach((spec) => {
    const ex = state.exerciseById.get(spec.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ex-card${spec.id === state.selectedExerciseId ? ' active' : ''}`;
    btn.id = `anim-card-${spec.id}`;
    btn.dataset.exId = spec.id;
    btn.innerHTML = `
      <div class="ex-card-top">
        <span class="ex-card-name">${spec.displayTitle} <span style="font-weight:500;color:var(--text-secondary)">${spec.displaySubtitle}</span></span>
      </div>
      <div class="ex-card-meta">
        <span class="ex-card-dot"></span>
        <span>${ex?.target || CATEGORY_LABEL_BY_KEY.get(spec.category) || 'muscle'}</span>
        <span>·</span>
        <span>${spec.equipmentGroup}</span>
      </div>
    `;
    btn.addEventListener('click', () => selectExerciseById(spec.id));
    container.appendChild(btn);
  });
}

function setLibraryScope(nextScope) {
  const normalized = nextScope === 'curated' ? 'curated' : 'all';
  state.libraryScope = normalized;
  const scopeEl = document.getElementById('library-scope');
  if (scopeEl && scopeEl.value !== normalized) {
    syncUiProgrammatic = true;
    scopeEl.value = normalized;
    syncUiProgrammatic = false;
  }
  const pane = document.getElementById('pane-dataset');
  if (pane) pane.scrollTop = 0;
  renderDatasetList();
}

function buildDatasetFiltersUI() {
  const curatedLabelEl = document.getElementById('scope-curated-item');
  if (curatedLabelEl) {
    curatedLabelEl.textContent = `Curated (${state.curatedCatalogEntries.length})`;
  }
  const allLabelEl = document.getElementById('scope-all-item');
  if (allLabelEl) {
    allLabelEl.textContent = `All ${state.allCatalogEntries.length.toLocaleString()}`;
  }

  const scopeEl = document.getElementById('library-scope');
  if (scopeEl) {
    syncUiProgrammatic = true;
    scopeEl.value = state.libraryScope;
    syncUiProgrammatic = false;
    scopeEl.addEventListener('valuechange', (e) => {
      if (syncUiProgrammatic) return;
      if (e.detail?.value) setLibraryScope(e.detail.value);
    });
  }

  const catWrap = document.getElementById('bodypart-filters');
  catWrap.innerHTML = '';
  for (const cat of WORKOUT_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill${cat.key === state.libraryCategory ? ' active' : ''}`;
    btn.textContent = cat.label;
    btn.addEventListener('click', () => {
      state.libraryCategory = cat.key;
      catWrap.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderDatasetList();
    });
    catWrap.appendChild(btn);
  }

  const eqWrap = document.getElementById('equipment-filters');
  eqWrap.innerHTML = '';
  for (const eq of EQUIPMENT_GROUPS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill${eq === state.libraryEquipment ? ' active' : ''}`;
    btn.textContent = eq;
    btn.addEventListener('click', () => {
      state.libraryEquipment = eq;
      eqWrap.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderDatasetList();
    });
    eqWrap.appendChild(btn);
  }

  let searchTimer = null;
  document.getElementById('dataset-search').addEventListener('input', (e) => {
    const nextVal = e.target.value.trim().toLowerCase();
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = nextVal;
      renderDatasetList();
    }, 60);
  });
}

function appendNextDatasetBatch() {
  const list = document.getElementById('dataset-list');
  if (!list) return;
  const oldBtn = list.querySelector('.dataset-load-more');
  if (oldBtn) oldBtn.remove();
  if (datasetObserver) {
    datasetObserver.disconnect();
    datasetObserver = null;
  }

  const filtered = state.filteredDataset;
  const start = state.datasetRenderedCount;
  const end = Math.min(filtered.length, start + DATASET_PAGE_SIZE);
  if (start >= end) return;

  const frag = document.createDocumentFragment();
  for (let i = start; i < end; i++) {
    const item = filtered[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ds-item${item.id === state.selectedExerciseId ? ' active' : ''}`;
    btn.dataset.exId = item.id;
    const curatedDot =
      state.libraryScope === 'all' && item.curated ? '<span class="ds-curated-dot" title="Curated gym staple"></span>' : '';
    btn.innerHTML = `
      <div class="ds-item-title">
        <span>${item.title} <span style="font-weight:500;color:var(--text-secondary)">${item.subtitle}</span></span>
        ${curatedDot}
      </div>
      <div class="ds-item-sub">${item.target || CATEGORY_LABEL_BY_KEY.get(item.category)} · ${item.equipmentGroup}</div>
    `;
    btn.addEventListener('click', () => {
      selectExerciseById(item.id);
    });
    frag.appendChild(btn);
  }
  state.datasetRenderedCount = end;

  const remaining = filtered.length - end;
  if (remaining > 0) {
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'dataset-load-more';
    moreBtn.textContent = `Load more (${remaining.toLocaleString()} remaining)`;
    moreBtn.addEventListener('click', () => appendNextDatasetBatch());
    frag.appendChild(moreBtn);

    if (typeof IntersectionObserver !== 'undefined') {
      const scrollRoot = document.getElementById('pane-dataset');
      datasetObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((en) => en.isIntersecting)) {
            appendNextDatasetBatch();
          }
        },
        { root: scrollRoot || null, rootMargin: '160px' }
      );
      datasetObserver.observe(moreBtn);
    }
  }

  list.appendChild(frag);
}

function renderDatasetList() {
  const q = state.searchQuery;
  const cat = state.libraryCategory;
  const eqGroup = state.libraryEquipment;
  const sourceList = state.libraryScope === 'curated' ? state.curatedCatalogEntries : state.allCatalogEntries;

  const filtered = sourceList.filter((item) => {
    if (cat !== 'all' && item.category !== cat) return false;
    if (eqGroup !== 'All' && item.equipmentGroup !== eqGroup) return false;
    if (!q) return true;
    return item.searchBlob.includes(q);
  });

  state.filteredDataset = filtered;
  state.datasetRenderedCount = 0;

  const countEl = document.getElementById('dataset-count');
  if (countEl) {
    const total = sourceList.length;
    const isFiltered = Boolean(q || cat !== 'all' || eqGroup !== 'All');
    countEl.textContent = isFiltered
      ? `${filtered.length.toLocaleString()} of ${total.toLocaleString()} ${filtered.length === 1 ? 'exercise' : 'exercises'}`
      : `${filtered.length.toLocaleString()} ${filtered.length === 1 ? 'exercise' : 'exercises'}`;
  }

  const list = document.getElementById('dataset-list');
  if (list) list.innerHTML = '';
  if (datasetObserver) {
    datasetObserver.disconnect();
    datasetObserver = null;
  }

  appendNextDatasetBatch();
}

// ---------------------------------------------------------------------------
// 7. Interactive Click-to-Inspect Muscle Raycasting
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointerup', (e) => {
  if (!rig) return;
  const dx = e.clientX - pointerDownPos.x;
  const dy = e.clientY - pointerDownPos.y;
  if (Math.hypot(dx, dy) > 5) return;

  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const picked = rig.pickMuscle(raycaster);
  const inspector = document.getElementById('muscle-inspector');

  if (picked && picked.partId > 0) {
    rig.setSelectedPartId(picked.partId);
    document.getElementById('insp-name').textContent = picked.name;
    document.getElementById('insp-latin').textContent = picked.latin || picked.partSlug;
    document.getElementById('insp-meta').textContent = `${picked.side} · ${picked.group}`;
    inspector.classList.remove('hidden');
  } else {
    rig.setSelectedPartId(-1);
    inspector.classList.add('hidden');
  }
  requestRender(false);
});

document.getElementById('insp-close').addEventListener('click', () => {
  if (rig) rig.setSelectedPartId(-1);
  document.getElementById('muscle-inspector').classList.add('hidden');
  requestRender(false);
});

// ---------------------------------------------------------------------------
// 8. Wire Up UI Component Events
// ---------------------------------------------------------------------------
const studioTabs = document.getElementById('studio-tabs');
studioTabs.addEventListener('valuechange', (e) => {
  if (syncUiProgrammatic) return;
  const nextTab = e.detail?.value;
  if (nextTab) handleTabChange(nextTab);
});

const styleModeGroup = document.getElementById('style-mode-group');
styleModeGroup.addEventListener('valuechange', (e) => {
  if (syncUiProgrammatic) return;
  const nextStyle = parseInt(e.detail?.value, 10);
  if (!Number.isNaN(nextStyle)) {
    state.styleMode = nextStyle;
    if (rig) rig.setStyleMode(nextStyle);
    requestRender(false);
  }
});

const skelToggle = document.getElementById('btn-toggle-skeleton');
skelToggle.addEventListener('pressedchange', (e) => {
  state.showSkeleton = Boolean(e.detail?.value);
  if (rig) rig.setSkeletonVisible(state.showSkeleton);
  requestRender(false);
});

const synergistToggle = document.getElementById('btn-toggle-synergist');
synergistToggle.addEventListener('pressedchange', (e) => {
  state.showSynergists = Boolean(e.detail?.value);
  applyMusclesForActiveState();
});

const sidebarToggle = document.getElementById('btn-toggle-sidebar');
sidebarToggle.addEventListener('pressedchange', (e) => {
  const showPanel = Boolean(e.detail?.value);
  document.getElementById('side-panel').classList.toggle('collapsed', !showPanel);
  setTimeout(handleResize, 220);
});

const playToggle = document.getElementById('btn-play');
const iconPause = document.getElementById('icon-pause');
const iconPlay = document.getElementById('icon-play');
function updatePlayButton(syncAttr = true) {
  iconPause.classList.toggle('hidden', !state.playing);
  iconPlay.classList.toggle('hidden', state.playing);
  if (syncAttr && playToggle && playToggle.pressed !== state.playing) {
    syncUiProgrammatic = true;
    playToggle.pressed = state.playing;
    syncUiProgrammatic = false;
  }
}
playToggle.addEventListener('pressedchange', (e) => {
  if (syncUiProgrammatic) return;
  state.playing = Boolean(e.detail?.value);
  updatePlayButton(false);
  if (state.playing) {
    lastTime = performance.now();
    requestRender(true);
  }
});

const phaseSlider = document.getElementById('phase-slider');
const phasePct = document.getElementById('phase-pct');
let lastSyncedPct = -1;
function syncPhaseSliderUI(cycle01, force = false) {
  const pct = Math.round(cycle01 * 100);
  if (!force && pct === lastSyncedPct) return;
  lastSyncedPct = pct;
  syncUiProgrammatic = true;
  phaseSlider.value = Math.round(cycle01 * 1000);
  syncUiProgrammatic = false;
  phasePct.textContent = `${pct}%`;
}

phaseSlider.addEventListener('valuechange', (e) => {
  if (syncUiProgrammatic) return;
  const raw = readSliderScalar(e.detail?.value ?? phaseSlider.value);
  if (Number.isNaN(raw)) return;
  state.playing = false;
  updatePlayButton(true);
  state.cycle01 = THREE.MathUtils.clamp(raw / 1000, 0, 1);
  lastSyncedPct = Math.round(state.cycle01 * 100);
  phasePct.textContent = `${lastSyncedPct}%`;
  evaluateCurrentFrame();
  requestRender(false);
});

document.getElementById('speed-group').addEventListener('valuechange', (e) => {
  const v = parseFloat(e.detail?.value);
  if (!Number.isNaN(v)) state.speed = v;
});

document.getElementById('cam-group').addEventListener('valuechange', (e) => {
  if (syncUiProgrammatic) return;
  if (e.detail?.value) applyCameraPreset(e.detail.value);
});

document.getElementById('lang-switch').addEventListener('valuechange', (e) => {
  if (!e.detail?.value) return;
  state.lang = e.detail.value;
  const ex = state.exerciseById.get(state.selectedExerciseId);
  updateHowTo(ex);
});

// ---------------------------------------------------------------------------
// 9. Silent Half-Physics Enforcement & Smart On-Demand Animation Loop
// ---------------------------------------------------------------------------
function updateCollisionHud(kind = 'none', physicsRes = null) {
  if (!rig || !state.showBounds) return;
  const res =
    physicsRes ||
    physics.resolveAndAudit(rig, equipment, kind, { enforce: false, audit: true });
  collisionOverlay.update(rig, equipment, kind, res);
}

let needsRender = true;
let rafScheduled = false;
let inAnimate = false;
let lastTime = performance.now();

function requestRender(updateShadow = false) {
  needsRender = true;
  if (updateShadow && renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
  if (!rafScheduled && !document.hidden) {
    rafScheduled = true;
    requestAnimationFrame(animate);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (state.playing || needsRender)) {
    lastTime = performance.now();
    requestRender(false);
  }
});

function evaluateCurrentFrame() {
  if (!rig || !state.activeExerciseSpec) return;

  const spec = state.activeExerciseSpec;
  const evalRes = spec.evaluate(rig, equipment, state.cycle01) || {};
  scene.updateMatrixWorld(true);

  // Sync moving equipment before HalfPhysicsSolver so barProjection, handProps,
  // and moving-pad colliders see the current frame's transforms (zero 1-frame lag).
  equipment.syncDynamicProps(rig, spec.equipmentKind);
  scene.updateMatrixWorld(true);

  const physRes = physics.resolveAndAudit(rig, equipment, spec.equipmentKind, {
    enforce: state.physicsEnabled,
    audit: state.showBounds,
  });
  state.lastPhysicsResult = physRes;

  // If HalfPhysicsSolver projected pelvis/bar/anchors, re-sync dynamic props so
  // live cables, bars, and articulated levers track the final projected pose.
  if (physRes.corrections > 0) {
    equipment.syncDynamicProps(rig, spec.equipmentKind);
    scene.updateMatrixWorld(true);
  }

  const pulse = typeof evalRes.pulse === 'number' ? evalRes.pulse : 0.6;
  const load = typeof physRes.load01 === 'number' ? physRes.load01 : 0.6;
  const contraction = THREE.MathUtils.clamp(pulse * 0.68 + load * 0.32, 0.12, 1.0);
  rig.setPulse(pulse);
  rig.setContraction(contraction, state.cycle01);

  updateCollisionHud(spec.equipmentKind, physRes);
}

// Keyboard shortcuts: Space (play/pause), ArrowDown/ArrowUp (next/prev exercise), 1/2/3 (render style)
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.code === 'Space') {
    e.preventDefault();
    state.playing = !state.playing;
    updatePlayButton(true);
    if (state.playing) {
      lastTime = performance.now();
      requestRender(true);
    }
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const cards = Array.from(
      document.querySelectorAll(state.tab === 'dataset' ? '.ds-item' : '.ex-card')
    );
    if (!cards.length) return;
    e.preventDefault();
    const idx = cards.findIndex((el) => el.dataset.exId === state.selectedExerciseId);
    const delta = e.key === 'ArrowDown' ? 1 : -1;
    const nextIdx = (idx + delta + cards.length) % cards.length;
    selectExerciseById(cards[nextIdx].dataset.exId);
  } else if (e.key === '1' || e.key === '2' || e.key === '3') {
    const nextStyle = Number(e.key) - 1;
    state.styleMode = nextStyle;
    if (rig) rig.setStyleMode(nextStyle);
    syncUiProgrammatic = true;
    styleModeGroup.value = String(nextStyle);
    syncUiProgrammatic = false;
    requestRender(false);
  }
});

function handleResize() {
  const w = viewportPane.clientWidth;
  const h = viewportPane.clientHeight;
  if (w === 0 || h === 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  requestRender(false);
}
window.addEventListener('resize', handleResize);
handleResize();

function animate(now) {
  rafScheduled = false;
  if (document.hidden) return;
  inAnimate = true;
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  let keepLooping = false;

  if (rig && state.playing && state.activeExerciseSpec) {
    const spec = state.activeExerciseSpec;
    state.cycle01 = (state.cycle01 + (dt * state.speed) / (spec.cycleSec || 2.7)) % 1;
    syncPhaseSliderUI(state.cycle01, false);
    evaluateCurrentFrame();
    needsRender = true;
    keepLooping = true;
  }

  if (state.cameraLerpTarget) {
    camera.position.lerp(state.cameraLerpTarget.pos, 1 - Math.exp(-8 * dt));
    controls.target.lerp(state.cameraLerpTarget.target, 1 - Math.exp(-8 * dt));
    needsRender = true;
    if (
      camera.position.distanceTo(state.cameraLerpTarget.pos) < 0.008 &&
      controls.target.distanceTo(state.cameraLerpTarget.target) < 0.008
    ) {
      camera.position.copy(state.cameraLerpTarget.pos);
      controls.target.copy(state.cameraLerpTarget.target);
      state.cameraLerpTarget = null;
    } else {
      keepLooping = true;
    }
  }

  const controlsChanged = controls.update();
  if (controlsChanged) {
    needsRender = true;
    if (!isSoftwareGL) keepLooping = true;
  }

  if (needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
  }

  inAnimate = false;

  if (keepLooping && !document.hidden) {
    rafScheduled = true;
    requestAnimationFrame(animate);
  }
}

if (isSoftwareGL) {
  controls.enableDamping = false;
}

// ---------------------------------------------------------------------------
// 10. Bootstrap Application & Public Studio Hook
// ---------------------------------------------------------------------------
async function fetchExercisesCatalog() {
  try {
    const res = await fetch('./data/exercises.zbin');
    if (res.ok) {
      const ab = await res.arrayBuffer();
      const bytes = new Uint8Array(ab);
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const ds = new DecompressionStream('gzip');
        const text = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).text();
        return JSON.parse(text);
      }
      return JSON.parse(new TextDecoder().decode(bytes));
    }
  } catch {
    // Fall back to uncompressed JSON below
  }
  const fallback = await fetch('./data/exercises.json');
  if (!fallback.ok) throw new Error(`Failed to load exercises catalog: ${fallback.status}`);
  return fallback.json();
}

async function init() {
  try {
    const [loadedRig, exercisesData] = await Promise.all([
      HumanBodyRig.load('./models/body_manifest.json', './data/muscles.json'),
      fetchExercisesCatalog(),
      equipment.whenReady(),
    ]);

    rig = loadedRig;
    scene.add(rig.root);

    state.exercises = exercisesData;
    state.exerciseById = new Map(state.exercises.map((e) => [e.id, e]));
    state.allCatalogEntries = state.exercises.map((e) => formatCatalogEntry(e));
    state.curatedCatalogEntries = COMMERCIAL_GYM_LIBRARY.map((item) => {
      const raw = state.exerciseById.get(item.id);
      return raw ? formatCatalogEntry(raw) : { ...item, target: '', bodyPart: '', rawEquipment: '', curated: true, searchBlob: `${item.id} ${item.title} ${item.subtitle} ${item.equipmentGroup} ${item.category}`.toLowerCase() };
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('scope') === 'curated' || params.get('scope') === 'all') {
      state.libraryScope = params.get('scope');
    }

    buildFeaturedUI();
    buildDatasetFiltersUI();
    renderDatasetList();
    if (params.has('syn')) {
      state.showSynergists = params.get('syn') !== '0';
      syncUiProgrammatic = true;
      synergistToggle.pressed = state.showSynergists;
      syncUiProgrammatic = false;
    }
    if (params.has('style')) {
      const s = parseInt(params.get('style'), 10);
      if (!Number.isNaN(s)) {
        state.styleMode = s;
        rig.setStyleMode(s);
        syncUiProgrammatic = true;
        styleModeGroup.value = String(s);
        syncUiProgrammatic = false;
      }
    }
    if (params.has('skel') && params.get('skel') === '1') {
      state.showSkeleton = true;
      rig.setSkeletonVisible(true);
      syncUiProgrammatic = true;
      skelToggle.pressed = true;
      syncUiProgrammatic = false;
    }
    if (params.has('bounds') && params.get('bounds') === '1') {
      state.showBounds = true;
      collisionOverlay.setVisible(true);
    }
    if (params.has('phase')) {
      const ph = parseFloat(params.get('phase'));
      if (!Number.isNaN(ph)) {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = THREE.MathUtils.clamp(ph, 0, 1);
        syncPhaseSliderUI(state.cycle01, true);
      }
    }

    if (params.has('id') && state.exerciseById.has(params.get('id'))) {
      selectExerciseById(params.get('id'), true);
    } else {
      const startExIdx = params.has('ex')
        ? THREE.MathUtils.clamp(parseInt(params.get('ex'), 10) || 0, 0, state.featuredList.length - 1)
        : 0;
      selectFeaturedIndex(startExIdx, true);
    }

    if (params.has('cam')) {
      const nums = params.get('cam').split(',').map(Number);
      if (nums.length === 6 && nums.every((n) => !Number.isNaN(n))) {
        autoFramePendingForExId = null;
        transitionCamera(nums.slice(0, 3), nums.slice(3, 6), true);
      }
    }

    if (params.get('tab') === 'dataset') {
      handleTabChange('dataset', true);
    }

    const loader = document.getElementById('loader-overlay');
    loader.classList.add('fade-out');
    setTimeout(() => loader.remove(), 350);

    window.__STUDIO__ = {
      scene,
      camera,
      renderer,
      controls,
      rig,
      equipment,
      physics,
      uiAgent,
      state,
      exercises: state.exercises,
      compileExerciseAnimation,
      featured: state.featuredList,
      getAllExerciseIds: () => state.exercises.map((e) => e.id),
      selectExerciseById: (id, phase = 0.5) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase, true);
        selectExerciseById(id, true);
        renderer.render(scene, camera);
      },
      selectExerciseByIdAsync: async (id, phase = 0.5) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase, true);
        selectExerciseById(id, true);
        await equipment.whenReady(state.activeExerciseSpec?.equipmentKind);
        if (state.activeExerciseSpec && autoFramePendingForExId === state.selectedExerciseId) {
          state.activeExerciseSpec.camera = computeAutoFramedCamera(state.activeExerciseSpec);
          transitionCamera(
            state.activeExerciseSpec.camera.pos,
            state.activeExerciseSpec.camera.target,
            true
          );
          autoFramePendingForExId = null;
        }
        evaluateCurrentFrame();
        renderer.render(scene, camera);
        return state.activeExerciseSpec;
      },
      selectExerciseByIndex: (idx, phase = 0.5) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase, true);
        selectFeaturedIndex(idx, true);
        renderer.render(scene, camera);
      },
      setPhase: (phase) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase, true);
        evaluateCurrentFrame();
        renderer.render(scene, camera);
      },
      setStyle: (mode) => {
        state.styleMode = mode;
        rig.setStyleMode(mode);
        syncUiProgrammatic = true;
        styleModeGroup.value = String(mode);
        syncUiProgrammatic = false;
        renderer.render(scene, camera);
      },
      setSynergists: (show) => {
        state.showSynergists = show;
        syncUiProgrammatic = true;
        synergistToggle.pressed = show;
        syncUiProgrammatic = false;
        applyMusclesForActiveState();
        renderer.render(scene, camera);
      },
      setCamera: (pos, target) => {
        autoFramePendingForExId = null;
        transitionCamera(pos, target, true);
        renderer.render(scene, camera);
      },
      switchTab: handleTabChange,
      setLibraryScope,
    };

    lastTime = performance.now();
    requestRender(true);
  } catch (err) {
    console.error('Failed to initialize AnatomyMotion 3D:', err);
    const loader = document.getElementById('loader-overlay');
    if (loader) {
      loader.innerHTML = `<div class="loader-card"><div class="loader-title">Load Error</div><div class="loader-sub">${err.message}</div></div>`;
    }
  }
}

init();
