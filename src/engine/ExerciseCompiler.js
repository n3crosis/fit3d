import { MOTION_ARCHETYPES } from './MotionArchetypes.js';
import { ANIMATED_EXERCISES } from '../animations/ExerciseAnimations.js';
import { resolveExerciseMuscles } from '../body/ExerciseMuscleMap.js';
import { COMMERCIAL_BY_ID, FEATURED_GYM_ITEMS } from './CommercialGymCatalog.js';
import { CARDIO_RULES } from './rules/cardioRules.js';
import { UPPER_MACHINE_RULES } from './rules/upperMachineRules.js';
import { SMITH_AND_LOWER_MACHINE_RULES } from './rules/smithAndLowerMachineRules.js';
import { CORE_STATIONS_RULES } from './rules/coreStationsRules.js';
import { FUNCTIONAL_PROPS_RULES } from './rules/functionalPropsRules.js';
import { EXISTING_EQUIPMENT_RULES } from './rules/existingEquipmentRules.js';

const FLAGSHIP_BY_ID = new Map(ANIMATED_EXERCISES.map((ex) => [ex.id, ex]));

/**
 * Curated studio-featured commercial gym IDs across all 7 workout categories.
 */
export const CURATED_COMPILED_IDS = FEATURED_GYM_ITEMS.filter(
  (item) => !FLAGSHIP_BY_ID.has(item.id)
).map((item) => item.id);

/**
 * Ordered modular rule tables (populated from `src/engine/rules/*.js`).
 * Each rule entry conforms to:
 *   {
 *     priority?: number,             // higher runs first (default 0)
 *     test(ctx): boolean,
 *     compile(ctx): {
 *       archetypeKey: string,
 *       equipmentKind?: string,
 *       params?: object,
 *       cameraOverride?: { pos: number[], target: number[] },
 *       modifiers?: string[],
 *     } | null
 *   }
 */
export const RULE_MODULES = [];

/**
 * Registers one or more modular classifier rules into `RULE_MODULES` (sorted by descending priority).
 */
export function registerCompilerRules(rules = []) {
  for (const r of rules) {
    if (r && typeof r.test === 'function' && typeof r.compile === 'function') {
      RULE_MODULES.push(r);
    }
  }
  RULE_MODULES.sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

// Register all 6 domain rule modules (sorted descending by priority: Cardio 95..100 -> Upper Machines 91..95 -> Smith/Lower Machines 85..92 -> Core/Bench Stations 86..91 -> Functional Props 73..82 -> Existing Equipment 58..68)
registerCompilerRules([
  ...CARDIO_RULES,
  ...UPPER_MACHINE_RULES,
  ...SMITH_AND_LOWER_MACHINE_RULES,
  ...CORE_STATIONS_RULES,
  ...FUNCTIONAL_PROPS_RULES,
  ...EXISTING_EQUIPMENT_RULES,
]);

/**
 * Parses ALL 28 raw `equipment` strings, body parts, targets, and biomechanical modifiers
 * from an exercise record into a normalized context object shared across rule modules.
 */
export function buildClassificationContext(exRecord, curated = null) {
  const name = (exRecord.name || '').toLowerCase();
  const fullName = `${name} ${(curated?.title || '').toLowerCase()}`;
  const eq = (exRecord.equipment || '').toLowerCase().trim();
  const target = (exRecord.target || '').toLowerCase().trim();
  const bodyPart = (exRecord.body_part || '').toLowerCase().trim();

  const modifiers = [];
  let gripWidth = 1.0;
  if (/\b(wide|wide-grip|wide grip)\b/.test(fullName)) {
    gripWidth = 1.22;
    modifiers.push('wide-grip');
  } else if (/\b(close|narrow|diamond|close-grip)\b/.test(fullName)) {
    gripWidth = 0.72;
    modifiers.push('close-grip');
  }

  let pronation = null;
  if (/\b(hammer|neutral|parallel|v-bar|rope|full can)\b/.test(fullName)) {
    pronation = 'neutral';
    modifiers.push('neutral-grip');
  } else if (
    /\b(chin-?up|underhand|supinated|palms up)\b/.test(fullName) ||
    (/\breverse\b/.test(fullName) &&
      /\b(row|pulldown|pull[- ]?down|pull[- ]?up|press|pushdown|tricep|extension)\b/.test(fullName) &&
      !/\b(curl|wrist|fly|flye|hyper|crunch|plank|lunge|calf|dip)\b/.test(fullName))
  ) {
    pronation = 'supinated';
    modifiers.push('supinated');
  } else if (/\b(reverse|overhand|pronated|palms down)\b/.test(fullName)) {
    pronation = 'pronated';
    modifiers.push('overhand');
  }

  const oneArm = /\b(one[- ]arm|single[- ]arm|one hand)\b/.test(name) && !/\balternat/.test(name);
  const alternating = /\b(alternate|alternating|one arm|single arm)\b/.test(name);
  if (alternating) modifiers.push('alternating');
  if (oneArm) modifiers.push('one-arm');

  const fullCan = /\bfull can\b/.test(fullName);
  if (fullCan) modifiers.push('full-can');

  const sumo = /\bsumo\b/.test(name);
  if (sumo) modifiers.push('sumo');

  // Positional / posture hints
  const seated = /\bseated\b/.test(fullName);
  const incline = /\bincline\b/.test(fullName);
  const decline = /\bdecline\b/.test(fullName);
  const kneeling = /\bkneeling\b/.test(fullName);
  const lying = /\b(lying|prone|supine)\b/.test(fullName);
  const standing = /\bstanding\b/.test(fullName);
  const singleLeg = /\b(single[- ]leg|one[- ]leg|unilateral|pistol|bulgarian|split)\b/.test(fullName);

  // Explicit equipment flags covering all 28 raw `equipment` strings in `public/data/exercises.json`
  const isSmith = eq === 'smith machine' || /\bsmith\b/.test(name);
  const isLeverage = eq === 'leverage machine' || /\blever\b/.test(name);
  const isSled = eq === 'sled machine' || /\bsled\b/.test(name);
  const isAssisted = eq === 'assisted' || /\bassisted\b/.test(name);
  const isEzBar = eq === 'ez barbell' || /\bez[- ]bar(bell)?\b/.test(name);
  const isTrapBar = eq === 'trap bar' || /\btrap bar\b/.test(name);
  const isOlympicBar = eq === 'olympic barbell';
  const isStabilityBall =
    eq === 'stability ball' || /\b(stability ball|exercise ball|swiss ball|on ball)\b/.test(name);
  const isMedBall = eq === 'medicine ball' || /\bmedicine ball\b/.test(name);
  const isBosu = eq === 'bosu ball' || /\bbosu\b/.test(name);
  const isBand = eq === 'band' || eq === 'resistance band' || /\bband\b/.test(name);
  const isRoller = eq === 'roller';
  const isWheelRoller = eq === 'wheel roller' || /\b(wheel roller|ab wheel|ab roller)\b/.test(name);
  const isRope = eq === 'rope' || /\b(battling ropes?|battle ropes?|jump rope)\b/.test(name);
  const isTire = eq === 'tire' || /\btire\b/.test(name);
  const isHammer = eq === 'hammer' || /\bsledge hammer\b/.test(name);
  const isBike = eq === 'stationary bike' || /\b(stationary bike|cycle|cycling|spin bike)\b/.test(name);
  const isElliptical = eq === 'elliptical machine' || /\belliptical\b/.test(name);
  const isStepmill = eq === 'stepmill machine' || /\b(stepmill|stair ?master|stair climber)\b/.test(name);
  const isSkiErg = eq === 'skierg machine' || /\bskierg\b/.test(name);
  const isUpperErg = eq === 'upper body ergometer' || /\bupper body ergometer\b/.test(name);
  const isTreadmill =
    /\b(treadmill|run|running|jog|walk elliptical)\b/.test(name) &&
    (bodyPart === 'cardio' || eq === 'body weight');
  const isWeighted = eq === 'weighted';
  const isBodyweight = eq === 'body weight';
  const isMachine = isLeverage || isSled || isSmith || isAssisted;

  // Legacy convenience flags preserved identically for backwards compatibility
  const isKB = /kettlebell/.test(eq) || /\bkettlebell\b/.test(name);
  const isDB = /dumbbell|kettlebell|weighted/.test(eq) || /\b(dumbbell|kettlebell)\b/.test(name);
  const isBar = /barbell|smith|ez barbell|olympic/.test(eq) || /\b(barbell|ez bar|ez-bar)\b/.test(name);
  const isCable = /cable/.test(eq) || /\bcable\b/.test(name);

  return {
    exRecord,
    curated,
    id: exRecord.id,
    name,
    fullName,
    eq,
    target,
    bodyPart,
    modifiers,
    gripWidth,
    pronation,
    alternating,
    oneArm,
    fullCan,
    sumo,
    seated,
    incline,
    decline,
    kneeling,
    lying,
    standing,
    singleLeg,
    isSmith,
    isLeverage,
    isSled,
    isAssisted,
    isEzBar,
    isTrapBar,
    isOlympicBar,
    isStabilityBall,
    isMedBall,
    isBosu,
    isBand,
    isRoller,
    isWheelRoller,
    isRope,
    isTire,
    isHammer,
    isBike,
    isElliptical,
    isStepmill,
    isSkiErg,
    isUpperErg,
    isTreadmill,
    isWeighted,
    isBodyweight,
    isMachine,
    isKB,
    isDB,
    isBar,
    isCable,
  };
}

/**
 * Classifies ANY of the 1,324 exercise records from `hasaneyldrm/exercises-dataset`
 * into parameterized biomechanical motion archetypes paired with
 * minimalist Technogym-inspired 3D equipment representations.
 */
export function compileExerciseAnimation(exRecord) {
  if (!exRecord) return ANIMATED_EXERCISES[0];

  const curated = COMMERCIAL_BY_ID.get(exRecord.id);

  // 1. Use studio-tuned flagship definition if present
  const flagship = FLAGSHIP_BY_ID.get(exRecord.id);
  if (flagship) {
    const useCalibratedLatRaise = flagship.id === '0334';
    return {
      ...flagship,
      displayTitle: curated?.title || flagship.displayTitle,
      displaySubtitle: curated?.subtitle || flagship.displaySubtitle,
      category: curated?.category || 'chest',
      source: 'studio',
      archetype:
        flagship.id === '0009'
          ? 'dip'
          : flagship.id === '0025'
          ? 'bench_press'
          : flagship.id === '0043'
          ? 'squat'
          : flagship.id === '0652'
          ? 'pullup'
          : flagship.id === '0032'
          ? 'deadlift'
          : flagship.id === '0294'
          ? 'biceps_curl'
          : 'raise_delts',
      modifiers: ['studio-calibrated'],
      ...(useCalibratedLatRaise
        ? {
            evaluate(rig, equip, cycle01) {
              return MOTION_ARCHETYPES.raise_delts.evaluate(rig, equip, cycle01, {
                plane: 'lateral',
                equipmentKind: 'dumbbells',
              });
            },
          }
        : {}),
    };
  }

  const ctx = buildClassificationContext(exRecord, curated);
  const {
    name,
    fullName,
    target,
    bodyPart,
    modifiers,
    gripWidth,
    pronation,
    alternating,
    oneArm,
    fullCan,
    sumo,
    isKB,
    isDB,
    isBar,
    isCable,
  } = ctx;

  let archetypeKey = null;
  let cameraOverride = null;
  let params = {
    gripWidth,
    pronation,
    alternating,
    oneArm,
    sumo,
    ...(fullCan ? { fullCan: true } : {}),
  };

  // 2. Evaluate modular equipment-first rule tables (Wave 2/3 domain rules)
  for (const rule of RULE_MODULES) {
    if (rule && typeof rule.test === 'function' && rule.test(ctx)) {
      const match = rule.compile(ctx);
      if (match && match.archetypeKey && MOTION_ARCHETYPES[match.archetypeKey]) {
        archetypeKey = match.archetypeKey;
        if (match.params) params = { ...params, ...match.params };
        if (match.equipmentKind) params.equipmentKind = match.equipmentKind;
        if (match.cameraOverride) cameraOverride = match.cameraOverride;
        if (Array.isArray(match.modifiers)) modifiers.push(...match.modifiers);
        break;
      }
    }
  }

  // 3. Legacy regex cascade & fallback (preserved 100% regression-free when no modular rule matches)
  if (archetypeKey) {
    // matched by modular rule table above
  } else if (/\b(mountain climber)\b/.test(name)) {
    archetypeKey = 'mountain_climber';
    params.equipmentKind = 'floorMat';
  } else if (/\b(burpee)\b/.test(name)) {
    archetypeKey = 'burpee';
    params.equipmentKind = isDB ? 'dumbbells' : 'none';
  } else if (/\b(jumping jacks?|astride jumps?|star jumps?)\b/.test(name)) {
    archetypeKey = 'jumping_jack';
    params.equipmentKind = 'none';
  } else if (/\b(jump squat|high knee|skater|sprint|backward jump|box jump|scissor jump)\b/.test(name)) {
    archetypeKey = 'jump_squat';
    if (/\b(high knee|sprint)\b/.test(name)) {
      params.variant = 'high_knees';
      if (/\bagainst wall\b/.test(name)) params.againstWall = true;
    } else if (/\bskater\b/.test(name)) params.variant = 'skater_hop';
    else params.variant = 'jump_squat';
    params.equipmentKind = isDB ? 'dumbbells' : 'none';
  } else if (/\b(clean and press|thruster|snatch|clean)\b/.test(name) && !/\bfront squat\b/.test(name)) {
    archetypeKey = 'clean_and_press';
    params.variant = /\bsnatch\b/.test(name)
      ? 'snatch'
      : /\bthruster\b/.test(name)
      ? 'thruster'
      : /\b(press|jerk)\b/.test(name)
      ? 'clean_press'
      : 'clean';
    params.equipmentKind = isKB ? 'kettlebellDouble' : isDB && !isBar ? 'dumbbells' : 'freeBarbell';
  } else if (/\b(kettlebell swing|pull through|swing)\b/.test(name)) {
    archetypeKey = 'kettlebell_swing';
    params.equipmentKind = isKB ? 'kettlebellSingle' : isDB ? 'dumbbells' : 'none';

  // --- Core, Spine & Stability ---
  } else if (/\b(hanging.*(leg|knee)|arm slingers hanging)\b/.test(name)) {
    archetypeKey = 'hanging_leg_raise';
    params.variant = /\bknee\b/.test(name) ? 'knee' : 'straight';
    params.equipmentKind = 'pullupRig';
  } else if (/\b(side plank|side bridge)\b/.test(name)) {
    archetypeKey = 'side_plank';
    params.equipmentKind = 'floorMatWide';
  } else if (/\bplank\b/.test(name)) {
    archetypeKey = 'plank';
    params.equipmentKind = 'floorMat';
  } else if (/\b(russian twist)\b/.test(name)) {
    archetypeKey = 'russian_twist';
    params.equipmentKind = isDB ? 'dumbbells' : 'floorMat';
  } else if (/\b(side bend|woodchop|chop)\b/.test(name)) {
    archetypeKey = 'side_bend';
    params.variant = /\b(woodchop|chop)\b/.test(name) ? 'woodchop' : 'side_bend';
    params.equipmentKind = isDB ? 'dumbbells' : 'none';
  } else if (/\b(hyperextension|back extension|superman|good morning|bird dog)\b/.test(name)) {
    archetypeKey = 'back_extension';
    if (/\bgood morning\b/.test(name)) {
      params.variant = 'good_morning';
      params.equipmentKind = isBar ? 'squatRack' : 'none';
      cameraOverride = { pos: [2.25, 1.44, 2.55], target: [0.0, 0.86, -0.04] };
    } else if (/\bbird dog\b/.test(name)) {
      params.variant = 'bird_dog';
      params.equipmentKind = 'floorMat';
    } else {
      params.variant = 'superman';
      params.equipmentKind = 'floorMat';
    }

  // --- Lower Body & Glutes ---
  } else if (/\b(glute bridge|hip thrust|hip lift)\b/.test(name)) {
    archetypeKey = 'glute_bridge';
    params.equipmentKind = isBar ? 'floorMatBarbell' : 'floorMat';
  } else if (/\b(leg press)\b/.test(name)) {
    archetypeKey = 'leg_press';
    params.equipmentKind = 'legPressMachine';
  } else if (/\b(leg extension)\b/.test(name)) {
    archetypeKey = 'leg_extension';
    params.equipmentKind = 'legExtensionMachine';
  } else if (/\b(leg curl|hamstring curl)\b/.test(name)) {
    archetypeKey = 'leg_curl';
    params.equipmentKind = 'legCurlMachine';
  } else if (/\b(hip abduction|hip adduction|abductor|adductor|hip extension|donkey kick|glute.*kick)\b/.test(name)) {
    archetypeKey = 'hip_kickback';
    if (/\b(abduction|abductor)\b/.test(name)) {
      params.variant = 'abduction';
      params.equipmentKind = 'cableAnkleOut';
      cameraOverride = { pos: [0.35, 1.24, 4.15], target: [0.30, 0.96, 0.08] };
    } else if (/\b(adduction|adductor)\b/.test(name)) {
      params.variant = 'adduction';
      params.equipmentKind = 'cableAnkle';
      cameraOverride = { pos: [-0.15, 1.24, 4.15], target: [-0.30, 0.96, 0.04] };
    } else {
      params.variant = 'donkey';
      params.equipmentKind = 'floorMat';
    }
  } else if (/\b(front squat|goblet squat|pistol|single leg squat)\b/.test(name)) {
    archetypeKey = 'front_squat';
    if (/\b(pistol|single leg squat)\b/.test(name)) {
      params.variant = 'pistol';
      params.equipmentKind = 'none';
    } else if (/\bgoblet\b/.test(name) || (isDB && !isBar)) {
      params.variant = 'goblet';
      params.equipmentKind = 'dumbbells';
    } else {
      params.variant = 'front';
      params.equipmentKind = 'freeBarbell';
    }

  // --- Upper Body Push, Pull & Isolation ---
  } else if (/\b(dip|dips)\b/.test(name)) {
    archetypeKey = 'dip';
    params.tricepsBias = target === 'triceps';
  } else if (/\b(push-?up|push up)\b/.test(name)) {
    archetypeKey = 'pushup';
  } else if (/\b(pullover)\b/.test(name)) {
    archetypeKey = 'pullover';
    if (ctx.decline) {
      params.incline = 'decline';
      params.equipmentKind = isBar ? 'benchDeclinePress' : 'benchDeclineDumbbells';
      cameraOverride = { pos: [2.15, 1.48, 2.18], target: [0.0, 0.60, -0.18] };
      modifiers.push('decline');
    } else {
      params.equipmentKind = isBar ? 'benchFlatBarbell' : 'benchDumbbells';
    }
  } else if (/\b(skull|skullcrusher|lying.*triceps?|lying.*extension|french press)\b/.test(name)) {
    archetypeKey = 'skull_crusher';
    if (ctx.decline) {
      params.incline = 'decline';
      params.equipmentKind = isDB && !isBar ? 'benchDeclineDumbbells' : 'benchDeclinePress';
      cameraOverride = { pos: [2.15, 1.48, 2.18], target: [0.0, 0.60, -0.18] };
      modifiers.push('decline');
    } else {
      params.equipmentKind = isDB && !isBar ? 'benchDumbbells' : 'benchFlatBarbell';
    }
  } else if (/\b(pushdown)\b/.test(name)) {
    archetypeKey = 'triceps_pushdown';
    const isRope = /\brope\b/.test(name);
    params.equipmentKind = isRope
      ? 'cableRopePushdown'
      : isCable || !isDB
      ? 'cablePushdown'
      : 'dumbbells';
    cameraOverride = { pos: [3.15, 1.38, 1.65], target: [0.0, 1.04, 0.42] };
  } else if (/\b(pulldown|pull-down)\b/.test(name)) {
    archetypeKey = 'lat_pulldown';
    params.equipmentKind = isCable || !isBar ? 'cablePulldown' : 'freeBarbell';
  } else if (/\b(pull-?up|chin-?up|muscle-?up)\b/.test(name)) {
    archetypeKey = 'pullup';
    if (/\bchin-?up\b/.test(name)) params.pronation = 'supinated';
  } else if (/\b(upright row|face pull)\b/.test(name)) {
    archetypeKey = 'upright_row';
    params.variant = /\bface pull\b/.test(name) ? 'face_pull' : 'upright_row';
    params.equipmentKind =
      params.variant === 'face_pull' ? 'none' : isDB ? 'dumbbells' : 'freeBarbell';
  } else if (/\b(seated.*row|cable.*row|low.*row|v-bar.*row)\b/.test(name)) {
    archetypeKey = 'seated_row';
    params.equipmentKind = isDB ? 'dumbbells' : 'cableRow';
    cameraOverride = { pos: [2.62, 1.38, 2.30], target: [0.0, 0.88, 0.48] };
  } else if (/\b(wrist curl|wrist roller|forearm)\b/.test(name)) {
    archetypeKey = 'wrist_curl';
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
    if (!params.pronation) {
      params.pronation = /\b(reverse|palms down)\b/.test(name) ? 'pronated' : 'supinated';
    }
  } else if (/\b(bench press|chest press|floor press|incline.*press|decline.*press)\b/.test(name)) {
    archetypeKey = 'bench_press';
    if (/\bincline\b/.test(name)) {
      params.incline = 'incline';
      params.equipmentKind = isDB ? 'benchInclineDumbbells' : 'benchInclinePress';
      cameraOverride = { pos: [2.12, 1.56, 2.26], target: [0.0, 0.78, 0.02] };
      modifiers.push('incline');
    } else if (/\bdecline\b/.test(name)) {
      params.incline = 'decline';
      params.equipmentKind = isDB ? 'benchDeclineDumbbells' : 'benchDeclinePress';
      cameraOverride = { pos: [2.12, 1.46, 2.18], target: [0.0, 0.56, -0.02] };
      modifiers.push('decline');
    } else {
      params.equipmentKind = isDB ? 'benchDumbbells' : 'benchPress';
    }
  } else if (/\b(fly|flye|pec deck|crossover)\b/.test(name)) {
    if (bodyPart === 'shoulders' || /\b(rear|reverse)\b/.test(name)) {
      archetypeKey = 'raise_delts';
      params.plane = 'rear';
      params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
      modifiers.push('rear-delt');
    } else {
      archetypeKey = 'chest_fly';
      if (isCable) {
        params.equipmentKind = 'cableFly';
        params.cableHeight = /\b(low|incline|upper chest)\b/.test(name) ? 'low' : 'high';
        cameraOverride = { pos: [0.46, 1.44, 3.88], target: [0.0, 1.10, -0.06] };
      } else {
        params.equipmentKind = 'benchDumbbells';
      }
    }
  } else if (/\b(shoulder press|overhead press|military press|arnold press|push press|neck press)\b/.test(name)) {
    archetypeKey = 'overhead_press';
    if (/\barnold\b/.test(fullName)) {
      params.variant = 'arnold';
      modifiers.push('arnold-rotation');
    }
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
  } else if (/\b(shrug)\b/.test(name)) {
    archetypeKey = 'raise_delts';
    params.plane = 'shrug';
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
    modifiers.push('shrug');
  } else if (/\b(front raise)\b/.test(name)) {
    archetypeKey = 'raise_delts';
    params.plane = 'front';
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
    modifiers.push('front-plane');
  } else if (/\b(lateral raise|side raise|rear.*raise)\b/.test(name)) {
    archetypeKey = 'raise_delts';
    params.plane = /\brear\b/.test(name) ? 'rear' : 'lateral';
    params.equipmentKind = isBar && params.plane === 'rear' ? 'freeBarbell' : 'dumbbells';
  } else if (/\brow\b/.test(name)) {
    archetypeKey = 'bent_row';
    params.equipmentKind = isDB ? 'dumbbells' : 'freeBarbell';
  } else if (/\bcurl\b/.test(name) && bodyPart !== 'upper legs') {
    archetypeKey = 'biceps_curl';
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
  } else if (/\b(triceps?|kickback|overhead extension)\b/.test(name)) {
    archetypeKey = 'triceps_ext';
    params.variant = /\bkickback\b/.test(name) ? 'kickback' : 'overhead';
    if (params.variant === 'kickback') {
      modifiers.push('kickback');
      params.equipmentKind = 'dumbbells';
    } else if (isCable || /\brope\b/.test(name)) {
      params.equipmentKind = 'cableOverheadRope';
      cameraOverride = { pos: [3.05, 1.48, 2.75], target: [0.0, 1.06, -0.30] };
      modifiers.push('cable-rope');
    } else if (isBar) {
      params.equipmentKind = 'freeBarbell';
      cameraOverride = { pos: [1.92, 1.62, 2.55], target: [0.0, 1.32, 0.0] };
    } else {
      params.equipmentKind = 'dumbbells';
    }
  } else if (/\b(lunge|split squat|step-?up|bulgarian)\b/.test(name)) {
    archetypeKey = 'lunge';
    params.equipmentKind = isBar ? 'squatRack' : isDB ? 'dumbbells' : 'none';
  } else if (/\b(squat|hack|sissy)\b/.test(name)) {
    archetypeKey = 'squat';
    params.equipmentKind = isBar ? 'squatRack' : isDB ? 'dumbbells' : 'none';
  } else if (/\b(deadlift|romanian|rdl)\b/.test(name)) {
    archetypeKey = 'deadlift';
    params.rdl = /\b(romanian|rdl|stiff|straight)\b/.test(name);
    if (params.rdl) modifiers.push('hinge-rdl');
    params.equipmentKind = isDB ? 'dumbbells' : 'deadliftPlatform';
  } else if (/\b(calf|heel raise|toe raise)\b/.test(name)) {
    archetypeKey = 'calf_raise';
    params.seated = /\bseated\b/.test(name);
    if (params.seated) {
      params.equipmentKind = isDB ? 'benchDumbbells' : 'benchOnly';
      cameraOverride = { pos: [2.18, 1.28, 2.10], target: [0.0, 0.66, 0.24] };
      modifiers.push('seated');
    } else {
      params.equipmentKind = isDB ? 'dumbbells' : 'none';
    }
  } else if (/\b(crunch|sit-?up|sit up|leg raise|knee raise|v-up|jackknife|twist|dead bug|hollow|air bike)\b/.test(name)) {
    archetypeKey = 'core_crunch';
    if (isCable && /\bcrunch\b/.test(name)) {
      params.variant = 'cable_crunch';
      params.equipmentKind = 'cableCrunch';
      cameraOverride = { pos: [3.45, 1.42, 1.85], target: [0.0, 0.98, 0.36] };
      modifiers.push('cable-rope');
    } else {
      params.variant = /\b(leg raise|knee raise|v-up|flutter|scissor)\b/.test(name) ? 'leg_raise' : 'crunch';
      params.twist = /\b(twist|oblique|bicycle|air bike)\b/.test(name);
      if (params.twist) modifiers.push('rotational');
      params.equipmentKind = 'floorMat';
    }
  } else {
    if (bodyPart === 'chest') {
      archetypeKey = isBar || isDB ? 'bench_press' : 'pushup';
      params.equipmentKind = isDB ? 'benchDumbbells' : isBar ? 'benchPress' : 'floorMat';
    } else if (bodyPart === 'back') {
      archetypeKey = target === 'lats' ? 'lat_pulldown' : 'bent_row';
      params.equipmentKind =
        archetypeKey === 'lat_pulldown' ? 'cablePulldown' : isDB ? 'dumbbells' : 'freeBarbell';
    } else if (bodyPart === 'shoulders') {
      archetypeKey = 'raise_delts';
      params.equipmentKind = 'dumbbells';
    } else if (bodyPart === 'lower arms') {
      archetypeKey = 'wrist_curl';
      params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
    } else if (bodyPart === 'upper arms') {
      archetypeKey = target === 'triceps' ? 'triceps_ext' : 'biceps_curl';
      params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
    } else if (bodyPart === 'lower legs') {
      archetypeKey = 'calf_raise';
      params.equipmentKind = isDB ? 'dumbbells' : 'none';
    } else if (bodyPart === 'waist') {
      archetypeKey = 'core_crunch';
      params.equipmentKind = 'floorMat';
    } else if (bodyPart === 'cardio') {
      archetypeKey = 'jumping_jack';
      params.equipmentKind = 'none';
    } else if (target === 'hamstrings') {
      archetypeKey = 'deadlift';
      params.rdl = true;
      params.equipmentKind = isDB ? 'dumbbells' : 'deadliftPlatform';
    } else if (target === 'glutes') {
      archetypeKey = 'glute_bridge';
      params.equipmentKind = isBar ? 'freeBarbell' : 'none';
    } else {
      archetypeKey = 'squat';
      params.equipmentKind = isBar ? 'squatRack' : isDB ? 'dumbbells' : 'none';
    }
    modifiers.push('auto-fallback');
  }

  const arch = MOTION_ARCHETYPES[archetypeKey];
  const equipmentKind = params.equipmentKind || arch.defaultEquipment;
  params.equipmentKind = equipmentKind;

  const cleanName = exRecord.name.replace(/\b\w/g, (c) => c.toUpperCase());
  const parenMatch = cleanName.match(/^([^(]+)(\(.+\))$/);
  const displayTitle = curated?.title || (parenMatch ? parenMatch[1].trim() : cleanName);
  const displaySubtitle =
    curated?.subtitle ||
    (parenMatch
      ? parenMatch[2].trim()
      : `(${exRecord.equipment.replace(/\b\w/g, (c) => c.toUpperCase())})`);

  const muscleEx =
    /\bwrist curl\b/.test(name) && target !== 'forearms'
      ? { ...exRecord, target: 'forearms', body_part: 'lower arms' }
      : exRecord;

  return {
    id: exRecord.id,
    displayTitle,
    displaySubtitle,
    category: curated?.category || null,
    equipmentKind,
    cycleSec: 2.7,
    camera: cameraOverride || arch.defaultCamera,
    source: 'compiled',
    archetype: archetypeKey,
    modifiers,
    muscleOverride: resolveExerciseMuscles(muscleEx),
    evaluate(rig, equip, cycle01) {
      return arch.evaluate(rig, equip, cycle01, params);
    },
  };
}
