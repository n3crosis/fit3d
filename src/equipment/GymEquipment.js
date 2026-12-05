import * as THREE from 'three';
import {
  createConnectorMaterials,
  ensureGroupLoaded,
  onEquipmentAssetLoaded,
  preloadAllRegistered,
  waitForAllEquipmentLoads,
} from './equipmentLoader.js';
import { buildFloorMat } from './categories/floorMat.js';
import { buildBenchRig } from './categories/benches.js';
import {
  buildOlympicBarbell,
  buildDumbbellPair,
  buildKettlebellSet,
  buildDeadliftPlatform,
} from './categories/freeWeights.js';
import {
  buildLatPulldownStation,
  buildCableSystems,
  buildRopeAndAnkleCables,
  syncPulleys,
} from './categories/pulleys.js';
import {
  buildDipStation,
  buildPullUpRig,
  buildSquatRack,
  buildLegExtensionMachine,
  buildLegCurlMachine,
  buildLegPressMachine,
} from './categories/machinery.js';
import { createFunctionalPropsModule } from './categories/functionalProps.js';
import { createCardioMachinesModule } from './categories/cardioMachines.js';
import { createLowerBodyMachinesModule } from './categories/lowerBodyMachines.js';
import { createCoreStationsModule } from './categories/coreAndBenchStations.js';
import { createStrengthMachinesModule } from './categories/strengthMachines.js';

/**
 * Grounded Commercial-Gym Technogym 3D Equipment Manager (Drive GLB Edition)
 *
 * Composes 5 modular equipment categories backed by simplified official Technogym
 * glTF 2.0 `.glb` models in `public/models/equipment/` with articulated moving parts:
 *   1. Floor Mat (`categories/floorMat.js`):
 *        - `floor_mat.glb` (top flush at Y = 0.000 m)
 *   2. Benches (`categories/benches.js`):
 *        - `bench_flat.glb`, `bench_incline.glb`, `bench_decline.glb`
 *        - `bench_olympic_flat.glb`, `bench_olympic_incline.glb`, `bench_olympic_decline.glb`
 *   3. Free Weights (`categories/freeWeights.js`):
 *        - `barbell_shaft.glb` + `barbell_plates.glb`, `dumbbell.glb`, `kettlebell.glb`,
 *          `deadlift_platform.glb`
 *   4. Pulleys & Cables (`categories/pulleys.js`):
 *        - `cable_tower.glb` + sliding `cable_carriage.glb`
 *        - `dual_pulley.glb` + twin sliding/swiveling `cable_carriage.glb`s
 *        - `pulley_row_machine.glb` (Selection 900 Seated Row)
 *        - `lat_pulldown_machine.glb` + moving angled `lat_pulldown_bar.glb`
 *        - Dynamic live taut cables, straight bar, D-handles, braided triceps rope & ankle cuff
 *   5. Machinery & Racks (`categories/machinery.js`):
 *        - `dip_station.glb`, `pullup_rig.glb`, `squat_rack.glb`
 *        - `leg_extension_frame.glb` + pivoting `leg_extension_arm.glb`
 *        - `leg_curl_frame.glb` + pivoting `leg_curl_arm.glb`
 *        - `leg_press_frame.glb` + 45° rail-sliding `leg_press_sled.glb`
 *
 * Works cleanly in both browser WebGL (async cached GLB mounting via `whenReady()`)
 * and headless Node.js (`scripts/audit_collisions.mjs`).
 */

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vF = new THREE.Vector3();
const _quat = new THREE.Quaternion();

export class GymEquipmentManager {
  constructor(parentScene) {
    this.mats = createConnectorMaterials();
    this.root = new THREE.Group();
    this.root.name = 'GymEquipmentRoot';
    parentScene.add(this.root);

    // 1. Floor Mat
    this.floorMat = buildFloorMat();

    // 2. Free Weights (barbells, dumbbells, kettlebells, deadlift platform)
    const benchBarbell = buildOlympicBarbell({ withCableOption: false });
    const powerBarbell = buildOlympicBarbell({ withCableOption: true });
    this.dumbbells = buildDumbbellPair();
    this.kettlebells = buildKettlebellSet();
    this.deadliftPlatform = buildDeadliftPlatform();

    // 3. Benches (free & Olympic flat/incline/decline)
    this.benchRig = buildBenchRig(benchBarbell);

    // 4. Machinery & Racks (dip, pull-up, squat rack, articulated leg machines)
    this.dipTower = buildDipStation();
    this.pullupRig = buildPullUpRig();
    const squatRack = buildSquatRack();
    squatRack.group.visible = false;

    const powerGroup = new THREE.Group();
    powerGroup.name = 'TechnogymBarbellRig';
    powerBarbell.position.set(0, 1.42, -0.04);
    powerGroup.add(squatRack.group, powerBarbell);
    this.powerRig = {
      group: powerGroup,
      rackGroup: squatRack.group,
      barbell: powerBarbell,
    };

    this.legExtension = buildLegExtensionMachine();
    this.legCurl = buildLegCurlMachine();
    this.legPress = buildLegPressMachine();
    // Backwards-compatible aliases
    this.legRoller = this.legExtension;
    this.legPressSled = this.legPress;

    // 5. Pulleys & Cable Systems (with extracted moving carriages & lat bar)
    this.latPulldownStation = buildLatPulldownStation(this.mats);
    this.cables = buildCableSystems(this.mats);
    this.ropeAnkle = buildRopeAndAnkleCables(this.mats);

    this.root.add(
      this.dipTower.group,
      this.pullupRig.group,
      this.benchRig.group,
      this.powerRig.group,
      this.deadliftPlatform.group,
      this.latPulldownStation.group,
      this.dumbbells.group,
      this.kettlebells.group,
      this.legExtension.group,
      this.legCurl.group,
      this.legPress.group,
      this.cables.singleBarGroup,
      this.cables.dualGroup,
      this.cables.mainTower.group,
      this.cables.rowMachine.group,
      this.floorMat.group,
      this.ropeAnkle.ropeGroup,
      this.ropeAnkle.ankleGroup
    );

    // 6. Modular Plugin Equipment Categories (Wave 1+ self-contained lazy-loaded GLB categories)
    this.modules = [];
    this.moduleByKind = new Map();
    this._activeLazyGroup = null;
    this.registerModule(createFunctionalPropsModule(this.mats));
    this.registerModule(createCardioMachinesModule(this.mats));
    this.registerModule(createLowerBodyMachinesModule(this.mats));
    this.registerModule(createCoreStationsModule(this.mats));
    this.registerModule(createStrengthMachinesModule(this.mats));

    this.activeKind = 'none';
    this.setActive('none');
  }

  /**
   * Registers a self-contained equipment category module (`src/equipment/categories/*.js`).
   * Idempotent by `mod.id` so standalone test harnesses can safely call `registerModule`.
   * Module descriptor contract:
   *   {
   *     id: string,
   *     group: THREE.Group,
   *     kinds: string[],
   *     handles?: Record<string, any>,
   *     setActive(kind, ctx): THREE.Object3D | void,
   *     sync?(rig, kind, ctx): void,
   *     getColliders?(kind, ctx): { boxes?, capsules?, audit? },
   *     getPhysicsProfile?(kind, ctx): object | null,
   *     getAuditMeta?(kind, ctx): object | null,
   *   }
   */
  registerModule(mod) {
    if (!mod || !mod.id || !mod.group) {
      throw new Error('[GymEquipmentManager] Invalid equipment module descriptor (requires id & group).');
    }
    const existing = this.modules.find((m) => m.id === mod.id);
    if (existing) {
      return existing;
    }
    this.modules.push(mod);
    this.root.add(mod.group);
    if (Array.isArray(mod.kinds)) {
      for (const kind of mod.kinds) {
        this.moduleByKind.set(kind, mod);
      }
    }
    if (mod.handles && typeof mod.handles === 'object') {
      for (const [handleName, handleObj] of Object.entries(mod.handles)) {
        if (!(handleName in this)) {
          this[handleName] = handleObj;
        }
      }
    }
    return mod;
  }

  /** Returns the plugin equipment module owning `kind`, or `null` for legacy built-in kinds. */
  getModuleForKind(kind) {
    return this.moduleByKind.get(kind) || null;
  }

  /** Returns audit metadata (groundedParts, cushionMeshes, gripParts, movingParts) for `kind` if provided by its module. */
  collectAuditMeta(kind) {
    const mod = this.getModuleForKind(kind);
    if (mod && typeof mod.getAuditMeta === 'function') {
      return mod.getAuditMeta(kind, this) || null;
    }
    return null;
  }

  /** Lists all known equipment kinds (built-in legacy kinds + all registered module kinds). */
  getAllRegisteredKinds() {
    const legacy = [
      'none',
      'dipTower',
      'pullupRig',
      'benchPress',
      'benchFlatBarbell',
      'benchDumbbells',
      'benchOnly',
      'benchInclinePress',
      'benchInclineDumbbells',
      'benchDeclinePress',
      'benchDeclineDumbbells',
      'squatRack',
      'deadliftPlatform',
      'freeBarbell',
      'floorMat',
      'floorMatWide',
      'floorMatBarbell',
      'dumbbells',
      'kettlebellSingle',
      'kettlebellDouble',
      'legExtensionMachine',
      'legCurlMachine',
      'legPressMachine',
      'cablePulldown',
      'cableRow',
      'cableFly',
      'cablePushdown',
      'cableRopePushdown',
      'cableOverheadRope',
      'cableCrunch',
      'cableAnkle',
      'cableAnkleOut',
    ];
    return Array.from(new Set([...legacy, ...this.moduleByKind.keys()]));
  }

  /** Subscribes to equipment GLB load completions (triggers scene re-render in main.js). */
  onAssetLoaded(cb) {
    return onEquipmentAssetLoaded(cb);
  }

  /**
   * Resolves once equipment `.glb` models have finished loading and mounting.
   * When `kind` is passed and owned by a lazy module, ensures that module's active GLBs are loaded.
   */
  async whenReady(kind = null) {
    const targetKind = kind || this.activeKind;
    const mod = targetKind ? this.getModuleForKind(targetKind) : null;
    if (mod) {
      const targetGroup =
        targetKind === this.activeKind && this._activeLazyGroup ? this._activeLazyGroup : mod.group;
      await ensureGroupLoaded(targetGroup);
    } else if (this._activeLazyGroup) {
      await ensureGroupLoaded(this._activeLazyGroup);
    }
    await waitForAllEquipmentLoads();
  }

  /** Preloads every eager and lazy registered equipment GLB (for headless audits & batch QA). */
  async preloadAll() {
    await preloadAllRegistered();
  }

  setActive(kind) {
    this.activeKind = kind;

    const isCablePulldown = kind === 'cablePulldown';
    const isFlatBench =
      kind === 'benchPress' ||
      kind === 'benchFlatBarbell' ||
      kind === 'benchDumbbells' ||
      kind === 'benchOnly';
    const isInclineBench =
      kind === 'benchInclinePress' || kind === 'benchInclineDumbbells';
    const isDeclineBench =
      kind === 'benchDeclinePress' || kind === 'benchDeclineDumbbells';
    const isBenchBar =
      kind === 'benchPress' ||
      kind === 'benchFlatBarbell' ||
      kind === 'benchInclinePress' ||
      kind === 'benchDeclinePress';
    const hasBenchRack =
      kind === 'benchPress' || kind === 'benchInclinePress' || kind === 'benchDeclinePress';
    const showBench = isFlatBench || isInclineBench || isDeclineBench;

    this.dipTower.group.visible = kind === 'dipTower';
    this.pullupRig.group.visible = kind === 'pullupRig';

    // Benches (complete machines like Leg Extension, Leg Curl, Leg Press & Seated Row
    // provide their own real built-in Technogym seats/benches!)
    this.benchRig.group.visible = showBench;
    if (isInclineBench) this.benchRig.setBenchMode('incline', hasBenchRack);
    else if (isDeclineBench) this.benchRig.setBenchMode('decline', hasBenchRack);
    else if (isFlatBench) this.benchRig.setBenchMode('flat', hasBenchRack);
    else this.benchRig.setBenchMode('none', false);
    if (this.benchRig.barbell) {
      this.benchRig.barbell.visible = isBenchBar;
    }

    // Free barbell, squat rack & deadlift platform
    // Note: On `cablePulldown`, hide `powerRig.group` visually because `latPulldownStation.latBar`
    // renders the real extracted Technogym angled lat bar driven by `powerRig.barbell.position`.
    this.powerRig.group.visible =
      kind === 'squatRack' ||
      kind === 'deadliftPlatform' ||
      kind === 'freeBarbell' ||
      kind === 'floorMatBarbell';
    this.powerRig.rackGroup.visible = kind === 'squatRack';
    if (this.powerRig.barbell.userData.platesGroup) {
      this.powerRig.barbell.userData.platesGroup.visible = !isCablePulldown;
    }
    if (this.powerRig.barbell.userData.cableAttachmentGroup) {
      this.powerRig.barbell.userData.cableAttachmentGroup.visible = false;
    }
    this.deadliftPlatform.group.visible = kind === 'deadliftPlatform';

    // Dedicated commercial machines (each with real Drive GLB frame + articulated moving part)
    this.latPulldownStation.group.visible = isCablePulldown;
    this.legExtension.group.visible = kind === 'legExtensionMachine';
    this.legCurl.group.visible = kind === 'legCurlMachine';
    this.legPress.group.visible = kind === 'legPressMachine';

    // Free weights (dumbbells & kettlebells)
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

    // Pulleys & Cable Systems
    this.cables.singleBarGroup.visible = kind === 'cableRow' || kind === 'cablePushdown';
    this.cables.dualGroup.visible = kind === 'cableFly';
    this.cables.rowMachine.group.visible = kind === 'cableRow';

    const usesMainTower =
      kind === 'cablePushdown' ||
      kind === 'cableRopePushdown' ||
      kind === 'cableOverheadRope' ||
      kind === 'cableCrunch' ||
      kind === 'cableAnkle' ||
      kind === 'cableAnkleOut';
    this.cables.mainTower.group.visible = usesMainTower;

    this.ropeAnkle.ropeGroup.visible =
      kind === 'cableRopePushdown' || kind === 'cableOverheadRope' || kind === 'cableCrunch';
    this.ropeAnkle.ankleGroup.visible = kind === 'cableAnkle' || kind === 'cableAnkleOut';

    // Floor Exercise Mat (top flush at Y = 0.000 m; rotates 90° for lateral Side Plank)
    const showMat =
      kind === 'floorMat' ||
      kind === 'floorMatWide' ||
      kind === 'floorMatBarbell' ||
      kind === 'cableCrunch';
    this.floorMat.group.visible = showMat;
    this.floorMat.group.rotation.y = kind === 'floorMatWide' ? Math.PI / 2 : 0;
    this.floorMat.group.position.z = kind === 'cableCrunch' ? -0.22 : 0;

    // Plugin Equipment Modules: deactivate non-owning modules first, then activate owning module + trigger lazy load
    const activeMod = this.getModuleForKind(kind);
    this._activeLazyGroup = null;
    for (const mod of this.modules) {
      if (mod === activeMod) continue;
      if (typeof mod.setActive === 'function') {
        mod.setActive(kind, this);
      } else {
        mod.group.visible = false;
      }
    }
    if (activeMod) {
      activeMod.group.visible = true;
      const activeSub =
        typeof activeMod.setActive === 'function' ? activeMod.setActive(kind, this) : activeMod.group;
      const loadTarget = activeSub && activeSub.isObject3D ? activeSub : activeMod.group;
      this._activeLazyGroup = loadTarget;
      ensureGroupLoaded(loadTarget);
    }
  }

  /**
   * Synchronizes all dynamic moving parts (pivoting leg extension/curl cam arms,
   * 45° sliding leg press sled, moving angled lat pulldown bar, sliding pulley carriages,
   * live taut cables, D-handles, braided triceps rope, ankle cuff, kettlebells,
   * and any plugin equipment module moving parts)
   * directly to the solved anatomical pose after HalfPhysicsSolver.
   */
  syncDynamicProps(rig, kind) {
    if (!rig) return;

    const mod = this.getModuleForKind(kind);
    if (mod) {
      if (typeof mod.sync === 'function') {
        mod.sync(rig, kind, this);
      }
      return;
    }

    if (kind === 'legExtensionMachine') {
      this.legExtension.sync(rig);
    } else if (kind === 'legCurlMachine') {
      this.legCurl.sync(rig);
    } else if (kind === 'legPressMachine') {
      this.legPress.sync(rig);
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
      // Gravity- & forearm-aware kettlebell orientation:
      //   - At hang (below shoulder): heavy bell hangs downward under gravity (0 inversion, 0 forearm clip!)
      //   - Overhead lockout: bell rests cleanly along the outer-dorsal wrist/forearm (+17 mm clearance!)
      for (const [side, kb] of [
        ['L', this.kettlebells.left],
        ['R', this.kettlebells.right],
      ]) {
        const sock = rig.sockets[`hand.${side}`];
        if (!sock) continue;
        const sgn = side === 'L' ? 1 : -1;
        sock.updateWorldMatrix(true, false);
        sock.getWorldPosition(_vC);
        sock.getWorldQuaternion(_quat);
        const sh = rig.getBoneWorldPosition(`upperarm.${side}`, _vD);

        const rawT = THREE.MathUtils.clamp((_vC.y - (sh.y - 0.04)) / 0.36, 0, 1);
        const overheadBlend = rawT * rawT * (3 - 2 * rawT);

        // Local -Y = direction of spherical bell body from handle center (0,0,0)
        const hangBell = _vA.set(sgn * 0.16, -0.96, 0.22).normalize();
        const overheadBell = _vB.set(sgn * 0.62, -0.44, -0.65).normalize();
        const bellDir = hangBell.lerp(overheadBell, overheadBlend).normalize();
        const yAxis = bellDir.clone().negate();

        // Keep kettlebell handle aligned across palm (local X) projected orthogonal to bell axis
        const xAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(_quat);
        xAxis.addScaledVector(yAxis, -xAxis.dot(yAxis));
        if (xAxis.lengthSq() < 1e-4) xAxis.set(1, 0, 0);
        xAxis.normalize();
        const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
        xAxis.crossVectors(yAxis, zAxis).normalize();

        const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
        kb.position.copy(_vC);
        kb.quaternion.setFromRotationMatrix(basis);
      }
    } else {
      syncPulleys(this, rig, kind);
    }
  }
}
