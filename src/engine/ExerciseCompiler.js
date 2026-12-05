import { MOTION_ARCHETYPES } from './MotionArchetypes.js';
import { ANIMATED_EXERCISES } from '../animations/ExerciseAnimations.js';
import { resolveExerciseMuscles } from '../body/ExerciseMuscleMap.js';

const FLAGSHIP_BY_ID = new Map(ANIMATED_EXERCISES.map((ex) => [ex.id, ex]));

/**
 * Extra studio-curated showcase exercises compiled purely from MotionArchetypes
 * (demonstrating how porting a brand-new exercise takes just ~6 lines of JSON!).
 */
export const CURATED_COMPILED_IDS = [
  '0662', // push-up
  '0027', // barbell bent over row
  '0426', // dumbbell standing overhead press
  '0336', // dumbbell lunge
  '0001', // 3/4 sit-up
  '0417', // dumbbell standing calf raise
];

/**
 * Classifies ANY of the 1,324 exercise records from `hasaneyldrm/exercises-dataset`
 * into a parameterized biomechanical motion recipe, then compiles it into a
 * ready-to-run 3D animation descriptor!
 */
export function compileExerciseAnimation(exRecord) {
  if (!exRecord) return ANIMATED_EXERCISES[0];

  // 1. Use studio-tuned flagship definition if present
  const flagship = FLAGSHIP_BY_ID.get(exRecord.id);
  if (flagship) {
    return {
      ...flagship,
      source: 'studio',
      archetype: flagship.id === '0009' ? 'dip'
        : flagship.id === '0025' ? 'bench_press'
        : flagship.id === '0043' ? 'squat'
        : flagship.id === '0652' ? 'pullup'
        : flagship.id === '0032' ? 'deadlift'
        : flagship.id === '0294' ? 'biceps_curl'
        : 'raise_delts',
      modifiers: ['studio-calibrated'],
    };
  }

  const name = (exRecord.name || '').toLowerCase();
  const eq = (exRecord.equipment || '').toLowerCase();
  const target = (exRecord.target || '').toLowerCase();
  const bodyPart = (exRecord.body_part || '').toLowerCase();

  // Extract biomechanical modifiers automatically from exercise title + equipment
  const modifiers = [];
  let gripWidth = 1.0;
  if (/\b(wide|wide-grip|wide grip)\b/.test(name)) {
    gripWidth = 1.22;
    modifiers.push('wide-grip');
  } else if (/\b(close|narrow|diamond|close-grip)\b/.test(name)) {
    gripWidth = 0.72;
    modifiers.push('close-grip');
  }

  let pronation = null;
  if (/\b(hammer|neutral|parallel)\b/.test(name)) {
    pronation = 'neutral';
    modifiers.push('neutral-grip');
  } else if (/\b(reverse|overhand|pronated)\b/.test(name)) {
    pronation = 'pronated';
    modifiers.push('overhand');
  } else if (/\b(chin-?up|underhand|supinated|palms up)\b/.test(name)) {
    pronation = 'supinated';
    modifiers.push('supinated');
  }

  const alternating = /\b(alternate|alternating)\b/.test(name);
  if (alternating) modifiers.push('alternating');

  const sumo = /\bsumo\b/.test(name);
  if (sumo) modifiers.push('sumo');

  const isDB = /dumbbell|kettlebell|weighted/.test(eq) || /\b(dumbbell|kettlebell)\b/.test(name);
  const isBar = /barbell|smith|ez barbell|olympic/.test(eq) || /\b(barbell|ez bar)\b/.test(name);

  // Match biomechanical movement archetype
  let archetypeKey = null;
  const params = { gripWidth, pronation, alternating, sumo };

  if (/\b(dip|dips)\b/.test(name)) {
    archetypeKey = 'dip';
    params.tricepsBias = target === 'triceps';
  } else if (/\b(push-?up|push up)\b/.test(name)) {
    archetypeKey = 'pushup';
  } else if (/\b(bench press|chest press|floor press|incline.*press|decline.*press)\b/.test(name)) {
    archetypeKey = 'bench_press';
    params.equipmentKind = isDB ? 'benchDumbbells' : 'benchPress';
  } else if (/\b(fly|flye|pec deck|crossover)\b/.test(name)) {
    if (bodyPart === 'shoulders' || /\b(rear|reverse)\b/.test(name)) {
      archetypeKey = 'raise_delts';
      params.plane = 'rear';
      modifiers.push('rear-delt');
    } else {
      archetypeKey = 'chest_fly';
    }
  } else if (/\b(shoulder press|overhead press|military press|arnold press|push press|neck press)\b/.test(name)) {
    archetypeKey = 'overhead_press';
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
  } else if (/\b(shrug)\b/.test(name)) {
    archetypeKey = 'raise_delts';
    params.plane = 'shrug';
    modifiers.push('shrug');
  } else if (/\b(front raise)\b/.test(name)) {
    archetypeKey = 'raise_delts';
    params.plane = 'front';
    modifiers.push('front-plane');
  } else if (/\b(lateral raise|side raise|rear.*raise|upright row)\b/.test(name)) {
    archetypeKey = 'raise_delts';
    params.plane = /\brear\b/.test(name) ? 'rear' : 'lateral';
  } else if (/\b(pull-?up|chin-?up|muscle-?up|pulldown|pull-down)\b/.test(name)) {
    archetypeKey = 'pullup';
    if (/\bchin-?up\b/.test(name)) params.pronation = 'supinated';
  } else if (/\b(row|face pull|pullover)\b/.test(name)) {
    archetypeKey = 'bent_row';
    params.equipmentKind = isDB ? 'dumbbells' : 'freeBarbell';
  } else if (/\bcurl\b/.test(name) && bodyPart !== 'upper legs') {
    archetypeKey = 'biceps_curl';
    params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
  } else if (/\b(tricep|pushdown|skull|kickback|french press|overhead extension|lying extension)\b/.test(name)) {
    archetypeKey = 'triceps_ext';
    params.variant = /\bkickback\b/.test(name) ? 'kickback' : 'overhead';
    if (params.variant === 'kickback') modifiers.push('kickback');
  } else if (/\b(lunge|split squat|step-?up|bulgarian)\b/.test(name)) {
    archetypeKey = 'lunge';
    params.equipmentKind = isDB ? 'dumbbells' : 'none';
  } else if (/\b(squat|hack|sissy|thruster)\b/.test(name)) {
    archetypeKey = 'squat';
    params.equipmentKind = isBar ? 'squatRack' : isDB ? 'dumbbells' : 'none';
  } else if (/\b(deadlift|good morning|romanian|rdl|hyperextension|swing)\b/.test(name)) {
    archetypeKey = 'deadlift';
    params.rdl = /\b(romanian|rdl|stiff|straight|good morning)\b/.test(name);
    if (params.rdl) modifiers.push('hinge-rdl');
    params.equipmentKind = isDB ? 'dumbbells' : 'deadliftPlatform';
  } else if (/\b(calf|heel raise|toe raise)\b/.test(name)) {
    archetypeKey = 'calf_raise';
    params.equipmentKind = isDB ? 'dumbbells' : 'none';
  } else if (/\b(crunch|sit-?up|sit up|leg raise|knee raise|v-up|jackknife|twist|plank|dead bug|hollow)\b/.test(name)) {
    archetypeKey = 'core_crunch';
    params.variant = /\b(leg raise|knee raise|v-up|flutter|scissor)\b/.test(name) ? 'leg_raise' : 'crunch';
    params.twist = /\b(twist|oblique|bicycle|russian)\b/.test(name);
    if (params.twist) modifiers.push('rotational');
  } else {
    // Smart fallback by anatomical body_part / target so EVERY exercise in the 1,324 dataset is playable!
    if (bodyPart === 'chest') {
      archetypeKey = isBar || isDB ? 'bench_press' : 'pushup';
      params.equipmentKind = isDB ? 'benchDumbbells' : isBar ? 'benchPress' : 'floorMat';
    } else if (bodyPart === 'back') {
      archetypeKey = target === 'lats' ? 'pullup' : 'bent_row';
      params.equipmentKind = archetypeKey === 'pullup' ? 'pullupRig' : isDB ? 'dumbbells' : 'freeBarbell';
    } else if (bodyPart === 'shoulders') {
      archetypeKey = 'raise_delts';
      params.equipmentKind = 'dumbbells';
    } else if (bodyPart === 'upper arms' || bodyPart === 'lower arms') {
      archetypeKey = target === 'triceps' ? 'triceps_ext' : 'biceps_curl';
      params.equipmentKind = isBar ? 'freeBarbell' : 'dumbbells';
    } else if (bodyPart === 'lower legs') {
      archetypeKey = 'calf_raise';
      params.equipmentKind = isDB ? 'dumbbells' : 'none';
    } else if (bodyPart === 'waist') {
      archetypeKey = 'core_crunch';
      params.equipmentKind = 'floorMat';
    } else if (target === 'hamstrings') {
      archetypeKey = 'deadlift';
      params.rdl = true;
      params.equipmentKind = isDB ? 'dumbbells' : 'deadliftPlatform';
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
  const displayTitle = parenMatch ? parenMatch[1].trim() : cleanName;
  const displaySubtitle = parenMatch
    ? parenMatch[2].trim()
    : `(${exRecord.equipment.replace(/\b\w/g, (c) => c.toUpperCase())})`;

  return {
    id: exRecord.id,
    displayTitle,
    displaySubtitle,
    equipmentKind,
    cycleSec: 2.7,
    camera: arch.defaultCamera,
    source: 'compiled',
    archetype: archetypeKey,
    modifiers,
    muscleOverride: resolveExerciseMuscles(exRecord),
    evaluate(rig, equip, cycle01) {
      return arch.evaluate(rig, equip, cycle01, params);
    },
  };
}
