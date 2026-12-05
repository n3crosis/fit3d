import '@ui-sdk/core/web.css';
import '@ui-sdk/web/tabs';
import '@ui-sdk/web/segmented-control';
import '@ui-sdk/web/toggle';
import '@ui-sdk/web/switch';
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
import { compileExerciseAnimation, CURATED_COMPILED_IDS } from './engine/ExerciseCompiler.js';

// Register @ui-sdk/web agent runtime for structured programmatic UI control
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

// Detect software WebGL (SwiftShader/llvmpipe) to adapt shadow/DPR budget smoothly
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
// Minimal floating stage has no floor plane — skipping the second per-frame skinned shadow pass cuts GPU/CPU load in half!
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

// Subtle PMREM neutral studio reflections for metallic chrome rods & sculptural sheen
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.38;

const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 40);
camera.position.set(1.82, 2.02, 2.38);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.25;
controls.maxDistance = 6.5;
controls.target.set(-0.08, 1.05, -0.06);

// 3-Point Dark Studio Photography Lighting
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

// Minimal floating studio stage (no floor planes)
// Equipment manager, cannon-es Half-Physics solver & 3D collision debug capsules
const equipment = new GymEquipmentManager(scene);
const physics = new HalfPhysicsSolver();
const collisionOverlay = new CollisionDebugOverlay(scene);

// ---------------------------------------------------------------------------
// 2. Application State
// ---------------------------------------------------------------------------
const state = {
  tab: 'animations',         // 'animations' | 'rig' | 'dataset'
  playing: true,
  speed: 1.0,
  cycle01: 0.45,             // Start mid-rep so hero pose & muscle contraction bulge are expressive
  activeExerciseSpec: null,  // Compiled or studio-calibrated animation descriptor
  featuredList: [],          // 7 studio flagships + 6 compiled archetype showcases
  flagshipIds: new Set(ANIMATED_EXERCISES.map((a) => a.id)),
  showSynergists: true,
  showSkeleton: false,
  showBounds: false,
  physicsEnabled: true,
  bulgeEnabled: true,
  fiberBumpEnabled: true,
  styleMode: 0,
  lang: 'en',
  exercises: [],
  exerciseById: new Map(),
  selectedExerciseId: '0009',
  bodyPartFilter: 'all',
  searchQuery: '',
  mirrorRig: true,
  rigPose: {
    pelvisPitch: 0,
    spineFlex: 0,
    spineTwist: 0,
    headNod: 0,
    headTurn: 0,
    shoulderFlex: 8,
    shoulderAbd: 8,
    elbowFlex: 12,
    forearmPron: 60,
    handGrip: 0.15,
    hipFlex: 0,
    kneeFlex: 4,
  },
  cameraLerpTarget: null,
  lastPhysicsResult: null,
};

let rig = null;
let syncUiProgrammatic = false;

// ---------------------------------------------------------------------------
// 3. Camera Transitions & Presets
// ---------------------------------------------------------------------------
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
  const isAnimating = state.tab !== 'rig' && !!anim;
  const center = isAnimating
    ? new THREE.Vector3(...anim.camera.target)
    : new THREE.Vector3(0, 0.92, 0);

  if (preset === 'hero') {
    if (isAnimating) {
      transitionCamera(anim.camera.pos, anim.camera.target);
    } else {
      transitionCamera([1.45, 1.38, 2.25], [0, 0.92, 0]);
    }
  } else if (preset === 'front') {
    transitionCamera([0, center.y + 0.12, 2.65], [center.x, center.y, center.z]);
  } else if (preset === 'side') {
    transitionCamera([2.65, center.y + 0.1, center.z], [center.x, center.y, center.z]);
  } else if (preset === 'back') {
    transitionCamera([0, center.y + 0.15, -2.65], [center.x, center.y, center.z]);
  }
}

controls.addEventListener('start', () => {
  state.cameraLerpTarget = null;
});
controls.addEventListener('change', () => {
  if (!inAnimate) requestRender(false);
});

// ---------------------------------------------------------------------------
// 4. Hero Header & Muscle Activation
// ---------------------------------------------------------------------------
function updateHeroHeader(exRecord, animSpec = null) {
  const bpEl = document.getElementById('hero-bodypart');
  const eqEl = document.getElementById('hero-equipment');
  const titleEl = document.getElementById('hero-title');
  const subEl = document.getElementById('hero-subtitle');
  const chipsEl = document.getElementById('hero-muscle-chips');

  if (state.tab === 'rig') {
    if (bpEl) bpEl.textContent = 'Anatomy';
    if (eqEl) eqEl.textContent = 'Explorer';
    titleEl.textContent = 'Free Pose';
    subEl.textContent = '';
    chipsEl.innerHTML = `<span class="m-chip primary">Click Any Muscle To Inspect</span>`;
    return;
  }

  if (bpEl) bpEl.textContent = exRecord?.body_part || 'Full Body';
  if (eqEl) eqEl.textContent = exRecord?.equipment || 'Bodyweight';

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
  if (state.tab === 'rig') {
    rig.setMuscleActivation({ primaryParts: [], secondaryParts: [], lowerBack: 0, pulse: 0.5 });
    rig.setContraction(0.35, 0);
    updateHeroHeader(null, null);
  } else {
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
  }
  requestRender(false);
}

// ---------------------------------------------------------------------------
// 5. Exercise Selection (Studio Flagships + Live 1,324 Auto-Compiler)
// ---------------------------------------------------------------------------
function selectExerciseById(exId, immediateCam = false) {
  const ex = state.exerciseById.get(exId) || state.exercises[0];
  if (!ex) return;

  const spec = compileExerciseAnimation(ex);
  state.selectedExerciseId = ex.id;
  state.activeExerciseSpec = spec;

  equipment.setActive(spec.equipmentKind);
  applyMusclesForActiveState();
  transitionCamera(spec.camera.pos, spec.camera.target, immediateCam);

  // Sync featured card highlight, dataset highlight & playback dock visibility
  document.querySelectorAll('.ex-card').forEach((el) => {
    const isMatch = el.dataset.exId === ex.id;
    el.classList.toggle('active', isMatch);
    if (isMatch) el.scrollIntoView({ block: 'nearest' });
  });
  document.querySelectorAll('.ds-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.exId === ex.id);
  });
  document.getElementById('playback-dock').classList.remove('hidden');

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

function applyRigSandboxPose() {
  if (!rig) return;
  const p = state.rigPose;

  rig.applyPose({
    pelvis: { x: 0, y: 0, z: 0, pitch: p.pelvisPitch },
    spine: { flexion: p.spineFlex, twist: p.spineTwist, lateral: 0 },
    neck: { nod: p.headNod * 0.5, turn: p.headTurn * 0.5 },
    head: { nod: p.headNod * 0.5, turn: p.headTurn * 0.5 },
    armL: {
      flexion: p.shoulderFlex,
      abduction: p.shoulderAbd,
      elbowFlex: p.elbowFlex,
      pronation: p.forearmPron,
      grip: p.handGrip,
    },
    armR: state.mirrorRig
      ? {
          flexion: p.shoulderFlex,
          abduction: p.shoulderAbd,
          elbowFlex: p.elbowFlex,
          pronation: p.forearmPron,
          grip: p.handGrip,
        }
      : { flexion: 6, abduction: 7, elbowFlex: 10, pronation: 70, grip: 0.1 },
    legL: { flexion: p.hipFlex, abduction: 4, externalRot: 6, kneeFlex: p.kneeFlex },
    legR: state.mirrorRig
      ? { flexion: p.hipFlex, abduction: 4, externalRot: 6, kneeFlex: p.kneeFlex }
      : { flexion: 0, abduction: 4, externalRot: 6, kneeFlex: 4 },
  });

  // Floor collision guard + Half-Physics narrowphase audit
  const res = physics.resolveAndAudit(rig, equipment, 'none', {
    enforce: state.physicsEnabled,
    groundFeet: true,
  });
  state.lastPhysicsResult = res;
  updateCollisionHud('none', res);
  requestRender(true);
}

// ---------------------------------------------------------------------------
// 6. Tab Navigation & Sidebar Builders
// ---------------------------------------------------------------------------
function handleTabChange(tabName, immediateCam = false) {
  state.tab = tabName;
  const tabsEl = document.getElementById('studio-tabs');
  if (tabsEl && tabsEl.value !== tabName) {
    syncUiProgrammatic = true;
    tabsEl.value = tabName;
    syncUiProgrammatic = false;
  }

  if (tabName === 'animations') {
    selectExerciseById(state.selectedExerciseId, immediateCam);
  } else if (tabName === 'rig') {
    equipment.setActive('none');
    document.getElementById('playback-dock').classList.add('hidden');
    applyMusclesForActiveState();
    applyRigSandboxPose();
    transitionCamera([1.58, 1.28, 2.68], [0, 0.90, 0], immediateCam);
    requestRender(true);
  } else if (tabName === 'dataset') {
    document.getElementById('playback-dock').classList.remove('hidden');
    renderDatasetList();
    if (state.activeExerciseSpec) {
      equipment.setActive(state.activeExerciseSpec.equipmentKind);
      applyMusclesForActiveState();
      evaluateCurrentFrame();
      requestRender(true);
    }
  }
}

function buildFeaturedListUI() {
  const container = document.getElementById('animated-exercise-list');
  container.innerHTML = '';

  const featured = [];
  for (const a of ANIMATED_EXERCISES) {
    const ex = state.exerciseById.get(a.id);
    featured.push(compileExerciseAnimation(ex || { id: a.id, name: a.displayTitle, equipment: '' }));
  }
  for (const cid of CURATED_COMPILED_IDS) {
    const ex = state.exerciseById.get(cid);
    if (ex) featured.push(compileExerciseAnimation(ex));
  }
  state.featuredList = featured;

  featured.forEach((spec) => {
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
        <span>${ex?.target || 'muscle'}</span>
        <span>·</span>
        <span>${ex?.equipment || ''}</span>
      </div>
    `;
    btn.addEventListener('click', () => selectExerciseById(spec.id));
    container.appendChild(btn);
  });
}

const RIG_SLIDERS = [
  { key: 'pelvisPitch', label: 'Torso Lean', min: -90, max: 75, step: 1, unit: '°' },
  { key: 'spineFlex', label: 'Spine Arch / Curl', min: -35, max: 50, step: 1, unit: '°' },
  { key: 'spineTwist', label: 'Torso Twist', min: -45, max: 45, step: 1, unit: '°' },
  { key: 'shoulderFlex', label: 'Shoulder Raise (Front)', min: -45, max: 170, step: 1, unit: '°' },
  { key: 'shoulderAbd', label: 'Shoulder Raise (Side)', min: 0, max: 160, step: 1, unit: '°' },
  { key: 'elbowFlex', label: 'Elbow Bend', min: 0, max: 145, step: 1, unit: '°' },
  { key: 'forearmPron', label: 'Forearm Rotation', min: 0, max: 165, step: 1, unit: '°' },
  { key: 'handGrip', label: 'Hand Grip', min: 0, max: 1, step: 0.05, unit: '' },
  { key: 'hipFlex', label: 'Hip Bend', min: -25, max: 120, step: 1, unit: '°' },
  { key: 'kneeFlex', label: 'Knee Bend', min: 0, max: 135, step: 1, unit: '°' },
  { key: 'headNod', label: 'Head Tilt', min: -35, max: 35, step: 1, unit: '°' },
  { key: 'headTurn', label: 'Head Turn', min: -55, max: 55, step: 1, unit: '°' },
];

const POSE_PRESETS = {
  rest: { pelvisPitch: 0, spineFlex: 0, spineTwist: 0, headNod: 0, headTurn: 0, shoulderFlex: 0, shoulderAbd: 0, elbowFlex: 0, forearmPron: 0, handGrip: 0, hipFlex: 0, kneeFlex: 0 },
  athletic: { pelvisPitch: 8, spineFlex: 4, spineTwist: 0, headNod: -6, headTurn: 0, shoulderFlex: 12, shoulderAbd: 12, elbowFlex: 24, forearmPron: 80, handGrip: 0.45, hipFlex: 18, kneeFlex: 22 },
  overhead: { pelvisPitch: -2, spineFlex: -6, spineTwist: 0, headNod: -10, headTurn: 0, shoulderFlex: 18, shoulderAbd: 150, elbowFlex: 12, forearmPron: 145, handGrip: 0.85, hipFlex: 4, kneeFlex: 6 },
  squat: { pelvisPitch: 28, spineFlex: 6, spineTwist: 0, headNod: -22, headTurn: 0, shoulderFlex: 62, shoulderAbd: 14, elbowFlex: 18, forearmPron: 95, handGrip: 0.3, hipFlex: 102, kneeFlex: 112 },
  biceps: { pelvisPitch: -3, spineFlex: -5, spineTwist: 0, headNod: 0, headTurn: 0, shoulderFlex: 4, shoulderAbd: 88, elbowFlex: 108, forearmPron: 8, handGrip: 0.95, hipFlex: 4, kneeFlex: 6 },
  hinge: { pelvisPitch: 56, spineFlex: 4, spineTwist: 0, headNod: -30, headTurn: 0, shoulderFlex: 58, shoulderAbd: 6, elbowFlex: 6, forearmPron: 140, handGrip: 0.85, hipFlex: 76, kneeFlex: 28 },
};

function applyPosePreset(presetKey) {
  const preset = POSE_PRESETS[presetKey];
  if (!preset) return;
  Object.assign(state.rigPose, preset);
  syncUiProgrammatic = true;
  for (const s of RIG_SLIDERS) {
    const el = document.getElementById(`rng-${s.key}`);
    if (el) el.value = state.rigPose[s.key];
    const vEl = document.getElementById(`val-${s.key}`);
    if (vEl) vEl.textContent = `${state.rigPose[s.key]}${s.unit}`;
  }
  syncUiProgrammatic = false;
  document.querySelectorAll('.preset-btn').forEach((b) =>
    b.classList.toggle('active', b.dataset.preset === presetKey)
  );
  applyRigSandboxPose();
}

function buildRigSlidersUI() {
  const stack = document.getElementById('rig-sliders');
  stack.innerHTML = '';

  for (const s of RIG_SLIDERS) {
    const row = document.createElement('div');
    row.className = 'joint-slider';
    row.innerHTML = `
      <div class="joint-slider-head">
        <span class="joint-slider-label">${s.label}</span>
        <span class="joint-slider-val" id="val-${s.key}">${state.rigPose[s.key]}${s.unit}</span>
      </div>
      <ui-slider class="rig-ui-slider" id="rng-${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" value="${state.rigPose[s.key]}">
        <ui-slider-control>
          <ui-slider-track>
            <ui-slider-indicator></ui-slider-indicator>
            <ui-slider-thumb aria-label="${s.label}"></ui-slider-thumb>
          </ui-slider-track>
        </ui-slider-control>
      </ui-slider>
    `;

    const sliderEl = row.querySelector('ui-slider');
    sliderEl.addEventListener('valuechange', (e) => {
      if (syncUiProgrammatic) return;
      const val = readSliderScalar(e.detail?.value ?? sliderEl.value);
      if (Number.isNaN(val)) return;
      state.rigPose[s.key] = Math.round(val * 100) / 100;
      document.getElementById(`val-${s.key}`).textContent = `${state.rigPose[s.key]}${s.unit}`;
      document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
      applyRigSandboxPose();
    });

    stack.appendChild(row);
  }

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyPosePreset(btn.dataset.preset));
  });

  document.getElementById('sw-mirror').addEventListener('checkedchange', (e) => {
    state.mirrorRig = Boolean(e.detail?.value);
    if (state.tab === 'rig') applyRigSandboxPose();
  });

  document.getElementById('sw-bulge').addEventListener('checkedchange', (e) => {
    state.bulgeEnabled = Boolean(e.detail?.value);
    if (rig) rig.setBulgeStrength(state.bulgeEnabled ? 1.0 : 0.0);
    requestRender(false);
  });

  document.getElementById('sw-fiber').addEventListener('checkedchange', (e) => {
    state.fiberBumpEnabled = Boolean(e.detail?.value);
    if (rig) rig.setFiberBump(state.fiberBumpEnabled ? 1.0 : 0.0);
    requestRender(false);
  });

  document.getElementById('btn-reset-pose').addEventListener('click', () => {
    applyPosePreset('rest');
  });
}

function buildDatasetFiltersUI() {
  const parts = ['all', 'chest', 'back', 'shoulders', 'upper arms', 'upper legs', 'waist', 'lower legs', 'lower arms'];
  const container = document.getElementById('bodypart-filters');
  container.innerHTML = '';
  for (const bp of parts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill${bp === state.bodyPartFilter ? ' active' : ''}`;
    btn.textContent = bp;
    btn.addEventListener('click', () => {
      state.bodyPartFilter = bp;
      container.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderDatasetList();
    });
    container.appendChild(btn);
  }

  document.getElementById('dataset-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderDatasetList();
  });
}

function renderDatasetList() {
  const q = state.searchQuery;
  const bp = state.bodyPartFilter;
  const filtered = state.exercises.filter((e) => {
    if (bp !== 'all' && e.body_part !== bp) return false;
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.target.toLowerCase().includes(q) ||
      e.equipment.toLowerCase().includes(q)
    );
  });

  document.getElementById('dataset-count').textContent =
    filtered.length > 80
      ? `Showing 80 of ${filtered.length.toLocaleString()} exercises`
      : `${filtered.length.toLocaleString()} ${filtered.length === 1 ? 'exercise' : 'exercises'}`;

  const list = document.getElementById('dataset-list');
  list.innerHTML = '';

  const ordered = [...filtered].sort((a, b) => {
    const aAnim = state.flagshipIds.has(a.id) ? 0 : 1;
    const bAnim = state.flagshipIds.has(b.id) ? 0 : 1;
    return aAnim - bAnim;
  });

  for (const e of ordered.slice(0, 80)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ds-item${e.id === state.selectedExerciseId ? ' active' : ''}`;
    btn.dataset.exId = e.id;
    btn.innerHTML = `
      <div class="ds-item-title">
        <span>${e.name}</span>
      </div>
      <div class="ds-item-sub">${e.target} · ${e.equipment}</div>
    `;
    btn.addEventListener('click', () => {
      selectExerciseById(e.id);
    });
    list.appendChild(btn);
  }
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
  if (!rig || state.tab === 'rig' || !state.activeExerciseSpec) return;

  const spec = state.activeExerciseSpec;
  const evalRes = spec.evaluate(rig, equipment, state.cycle01) || {};
  scene.updateMatrixWorld(true);

  const physRes = physics.resolveAndAudit(rig, equipment, spec.equipmentKind, {
    enforce: state.physicsEnabled,
    audit: state.showBounds,
  });
  state.lastPhysicsResult = physRes;

  // Drive Shader v2 muscle-belly contraction bulge & concentric fiber wave from kinematic pulse + gravity torque
  const pulse = typeof evalRes.pulse === 'number' ? evalRes.pulse : 0.6;
  const load = typeof physRes.load01 === 'number' ? physRes.load01 : 0.6;
  const contraction = THREE.MathUtils.clamp(pulse * 0.68 + load * 0.32, 0.12, 1.0);
  rig.setPulse(pulse);
  rig.setContraction(contraction, state.cycle01);

  updateCollisionHud(spec.equipmentKind, physRes);
}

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

  if (rig && state.tab !== 'rig' && state.playing && state.activeExerciseSpec) {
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
// 10. Bootstrap Application & Expose Public Reusable Hook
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
    ]);

    rig = loadedRig;
    scene.add(rig.root);

    state.exercises = exercisesData;
    state.exerciseById = new Map(state.exercises.map((e) => [e.id, e]));

    buildFeaturedListUI();
    buildRigSlidersUI();
    buildDatasetFiltersUI();

    // Parse optional URL parameters (?ex=0..12|id=0662&phase=0..1&style=0..2&tab=animations|rig|dataset&syn=0|1&skel=0|1&bounds=0|1)
    const params = new URLSearchParams(window.location.search);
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
        syncPhaseSliderUI(state.cycle01);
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
        transitionCamera(nums.slice(0, 3), nums.slice(3, 6), true);
      }
    }

    if (params.get('tab') === 'rig') {
      state.playing = false;
      updatePlayButton(true);
      handleTabChange('rig', true);
    } else if (params.get('tab') === 'dataset') {
      state.playing = false;
      updatePlayButton(true);
      handleTabChange('dataset', true);
    }

    const loader = document.getElementById('loader-overlay');
    loader.classList.add('fade-out');
    setTimeout(() => loader.remove(), 350);

    // Expose programmatic API for scripting, automated QA, and downstream integration
    window.__STUDIO__ = {
      rig,
      equipment,
      physics,
      uiAgent,
      state,
      compileExerciseAnimation,
      featured: state.featuredList,
      selectExerciseById: (id, phase = 0.5) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase);
        selectExerciseById(id, true);
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
      },
      selectExerciseByIndex: (idx, phase = 0.5) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase);
        selectFeaturedIndex(idx, true);
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
      },
      setPhase: (phase) => {
        state.playing = false;
        updatePlayButton(true);
        state.cycle01 = phase;
        syncPhaseSliderUI(phase);
        evaluateCurrentFrame();
        renderer.shadowMap.needsUpdate = true;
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
        transitionCamera(pos, target, true);
        renderer.render(scene, camera);
      },
      switchTab: handleTabChange,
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
