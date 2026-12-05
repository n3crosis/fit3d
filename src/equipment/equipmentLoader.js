import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const gltfLoader = new GLTFLoader();
const gltfCache = new Map();
const pendingLoads = new Set();
const loadedListeners = new Set();
const lazyMountRegistry = new Set();
const registeredGlbFiles = new Set();

export function onEquipmentAssetLoaded(cb) {
  loadedListeners.add(cb);
  return () => loadedListeners.delete(cb);
}

/**
 * Returns the deduplicated list of all equipment `.glb` filenames registered
 * (both eager and lazy) for asset integrity verification.
 */
export function getRegisteredEquipmentGlbs() {
  return Array.from(registeredGlbFiles);
}

function notifyLoaded() {
  for (const cb of loadedListeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

/**
 * Shared dark-studio-calibrated material set ONLY for thin dynamic flexible connectors
 * (live stretching steel cables, braided rope tails, ankle strap) that deform continuously
 * between moving body sockets and Drive GLB machines.
 */
export function createConnectorMaterials() {
  return {
    cable: new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      roughness: 0.34,
      metalness: 0.68,
    }),
    rope: new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.84,
      metalness: 0.08,
    }),
    frameDark: new THREE.MeshStandardMaterial({
      color: 0x181c24,
      roughness: 0.44,
      metalness: 0.48,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xc2cbd6,
      roughness: 0.22,
      metalness: 0.88,
    }),
    pad: new THREE.MeshStandardMaterial({
      color: 0x181b22,
      roughness: 0.72,
      metalness: 0.08,
    }),
    technoYellow: new THREE.MeshStandardMaterial({
      color: 0xf5c400,
      roughness: 0.34,
      metalness: 0.26,
    }),
  };
}

/**
 * Places a unit-height Y-axis cylinder mesh cleanly between world/local points `a` and `b`.
 */
export function orientSegmentMesh(mesh, a, b) {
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

/**
 * Normalizes imported Technogym GLB materials for our dark ACES studio lighting:
 * lifts pitch-black albedos just enough so sculpted frame contours stay readable,
 * preserves Technogym yellow accents, chrome, leather cushions, and logos.
 */
export function polishGlbScene(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.frustumCulled = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || !m.isMeshStandardMaterial) continue;
      if (m.envMapIntensity !== undefined) {
        m.envMapIntensity = Math.max(m.envMapIntensity || 1.0, 1.15);
      }
      // Subtle dark-studio legibility lift on ultra-black untextured paint so silhouettes never crush to #000
      if (!m.map && m.color) {
        const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
        if (lum < 0.035) {
          m.color.setRGB(
            Math.max(m.color.r, 0.032),
            Math.max(m.color.g, 0.036),
            Math.max(m.color.b, 0.044)
          );
        }
      }
      m.needsUpdate = true;
    }
  });
  return root;
}

/**
 * Loads a Drive-sourced equipment `.glb` from `public/models/equipment/<filename>`
 * with in-memory Promise caching so multiple instances share one fetch & parse.
 *
 * Safely no-ops in headless Node.js (`audit_collisions.mjs`), returning null.
 */
export function loadEquipmentGlb(filename, { baseUrl = './models/equipment/' } = {}) {
  registeredGlbFiles.add(filename);
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  const url = `${baseUrl}${filename}`;
  let cached = gltfCache.get(url);
  if (!cached) {
    cached = gltfLoader
      .loadAsync(url)
      .then((gltf) => {
        polishGlbScene(gltf.scene);
        return gltf.scene;
      })
      .catch((err) => {
        console.error(`[GymEquipment] Failed to load ${url}:`, err);
        return null;
      });
    gltfCache.set(url, cached);
    pendingLoads.add(cached);
    cached.finally(() => {
      pendingLoads.delete(cached);
      notifyLoaded();
    });
  }
  return cached.then((sceneTemplate) => (sceneTemplate ? sceneTemplate.clone(true) : null));
}

function triggerLazyEntry(entry) {
  if (!entry.started) {
    entry.started = true;
    entry.promise = mountGlbInto(entry.targetGroup, entry.filename, {
      ...entry.opts,
      lazy: false,
    });
  }
  return entry.promise;
}

/**
 * Registers a deferred (lazy/on-demand) GLB mount into `targetGroup`.
 * Nothing is fetched until `ensureGroupLoaded(rootGroup)` or `preloadAllRegistered()` is called,
 * keeping initial page load fast even with 60+ commercial gym machines.
 */
export function mountGlbLazy(targetGroup, filename, opts = {}) {
  registeredGlbFiles.add(filename);
  const entry = {
    targetGroup,
    filename,
    opts,
    started: false,
    promise: null,
  };
  if (!targetGroup.userData._lazyMounts) {
    targetGroup.userData._lazyMounts = [];
  }
  targetGroup.userData._lazyMounts.push(entry);
  lazyMountRegistry.add(entry);
  return {
    filename,
    trigger: () => triggerLazyEntry(entry),
  };
}

/**
 * Mounts a loaded GLB clone into `targetGroup` (optionally applying local transform
 * and clearing any prior children). Pass `lazy: true` to defer fetching until
 * `ensureGroupLoaded(...)` activates the subtree.
 * Returns the mount Promise (or lazy handle when `lazy: true`).
 */
export function mountGlbInto(
  targetGroup,
  filename,
  {
    position = null,
    rotation = null,
    scale = null,
    clearFirst = false,
    onMounted = null,
    baseUrl = './models/equipment/',
    lazy = false,
  } = {}
) {
  if (lazy) {
    return mountGlbLazy(targetGroup, filename, {
      position,
      rotation,
      scale,
      clearFirst,
      onMounted,
      baseUrl,
    });
  }
  const p = loadEquipmentGlb(filename, { baseUrl }).then((clone) => {
    if (!clone) return null;
    if (clearFirst) targetGroup.clear();
    if (position) clone.position.set(position[0], position[1], position[2]);
    if (rotation) clone.rotation.set(rotation[0], rotation[1], rotation[2]);
    if (scale !== null) {
      if (Array.isArray(scale)) clone.scale.set(scale[0], scale[1], scale[2]);
      else clone.scale.setScalar(scale);
    }
    targetGroup.add(clone);
    if (onMounted) onMounted(clone);
    notifyLoaded();
    return clone;
  });
  pendingLoads.add(p);
  p.finally(() => pendingLoads.delete(p));
  return p;
}

/**
 * Triggers and awaits all lazy GLB mounts registered anywhere inside `rootGroup`.
 * Safe no-op in headless Node.js or on groups without lazy mounts.
 */
export async function ensureGroupLoaded(rootGroup) {
  if (!rootGroup) return [];
  const promises = [];
  rootGroup.traverse((obj) => {
    const entries = obj.userData?._lazyMounts;
    if (!entries || entries.length === 0) return;
    for (const entry of entries) {
      promises.push(triggerLazyEntry(entry));
    }
  });
  if (promises.length === 0) return [];
  return Promise.all(promises);
}

/**
 * Triggers and awaits ALL lazily registered equipment GLBs across the entire studio
 * (used by headless verification & real 3D GLB mesh audits).
 */
export async function preloadAllRegistered() {
  const promises = [];
  for (const entry of lazyMountRegistry) {
    promises.push(triggerLazyEntry(entry));
  }
  if (promises.length > 0) {
    await Promise.all(promises);
  }
  await waitForAllEquipmentLoads();
}

/**
 * Resolves once all currently queued equipment `.glb` loads have finished mounting.
 */
export async function waitForAllEquipmentLoads() {
  while (pendingLoads.size > 0) {
    await Promise.all(Array.from(pendingLoads));
  }
}
