/**
 * Maps all muscle labels from `hasaneyldrm/exercises-dataset`
 * (target, body_part, muscle_group, secondary_muscles, plus smart name hints)
 * to the bilateral superficial `_PART_ID` indices in `public/data/muscles.json`
 * and `public/models/human_body_rigged.glb`.
 *
 * Part ID encoding:
 *   left_id  = 1 + 2 * part_index
 *   right_id = 2 + 2 * part_index
 */

// Direct mapping from canonical fitness muscle terms -> part IDs in muscles.json
const TERM_TO_PARTS = {
  // Chest
  pectorals: [
    'pectoralis_major_clavicular',
    'pectoralis_major_sternocostal',
    'pectoralis_major_abdominal',
  ],
  chest: [
    'pectoralis_major_clavicular',
    'pectoralis_major_sternocostal',
    'pectoralis_major_abdominal',
  ],
  'upper chest': ['pectoralis_major_clavicular'],
  'lower chest': ['pectoralis_major_abdominal', 'pectoralis_major_sternocostal'],
  'serratus anterior': ['serratus_anterior'],

  // Shoulders
  delts: ['deltoid_anterior', 'deltoid_lateral', 'deltoid_posterior'],
  deltoids: ['deltoid_anterior', 'deltoid_lateral', 'deltoid_posterior'],
  shoulders: ['deltoid_anterior', 'deltoid_lateral', 'deltoid_posterior'],
  'front delts': ['deltoid_anterior'],
  'side delts': ['deltoid_lateral'],
  'lateral delts': ['deltoid_lateral'],
  'rear deltoids': ['deltoid_posterior', 'infraspinatus'],
  'rotator cuff': ['infraspinatus', 'deltoid_posterior'],

  // Back & Neck
  lats: ['latissimus_dorsi', 'teres_major'],
  'latissimus dorsi': ['latissimus_dorsi', 'teres_major'],
  'upper back': [
    'trapezius_middle',
    'trapezius_lower',
    'infraspinatus',
    'teres_major',
    'deltoid_posterior',
  ],
  back: ['latissimus_dorsi', 'trapezius_middle', 'trapezius_lower', 'teres_major'],
  traps: ['trapezius_upper', 'trapezius_middle', 'trapezius_lower'],
  trapezius: ['trapezius_upper', 'trapezius_middle', 'trapezius_lower'],
  rhomboids: ['trapezius_middle', 'trapezius_lower', 'infraspinatus'],
  'levator scapulae': ['trapezius_upper', 'sternocleidomastoid'],
  neck: ['sternocleidomastoid', 'trapezius_upper'],
  sternocleidomastoid: ['sternocleidomastoid'],
  spine: ['latissimus_dorsi', 'trapezius_lower'],
  'lower back': ['latissimus_dorsi'],

  // Core / Waist
  abs: ['rectus_abdominis', 'external_oblique'],
  abdominals: ['rectus_abdominis'],
  'lower abs': ['rectus_abdominis'],
  waist: ['rectus_abdominis', 'external_oblique'],
  core: ['rectus_abdominis', 'external_oblique', 'serratus_anterior'],
  obliques: ['external_oblique', 'serratus_anterior'],

  // Arms
  'upper arms': [
    'biceps_brachii_long',
    'biceps_brachii_short',
    'brachialis',
    'triceps_long',
    'triceps_lateral',
  ],
  biceps: ['biceps_brachii_long', 'biceps_brachii_short', 'brachialis'],
  brachialis: ['brachialis', 'biceps_brachii_long'],
  triceps: ['triceps_long', 'triceps_lateral', 'anconeus'],
  'lower arms': [
    'brachioradialis',
    'flexor_carpi_radialis',
    'flexor_carpi_ulnaris_humeral',
    'extensor_carpi_radialis_longus',
    'extensor_digitorum',
  ],
  forearms: [
    'brachioradialis',
    'pronator_teres_humeral',
    'flexor_carpi_radialis',
    'palmaris_longus',
    'flexor_carpi_ulnaris_humeral',
    'flexor_carpi_ulnaris_ulnar',
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'extensor_digitorum',
    'extensor_digiti_minimi',
    'extensor_carpi_ulnaris_humeral',
    'extensor_carpi_ulnaris_ulnar',
  ],
  'wrist flexors': [
    'flexor_carpi_radialis',
    'palmaris_longus',
    'flexor_carpi_ulnaris_humeral',
    'flexor_carpi_ulnaris_ulnar',
    'pronator_teres_humeral',
  ],
  'wrist extensors': [
    'extensor_carpi_radialis_longus',
    'extensor_carpi_radialis_brevis',
    'extensor_digitorum',
    'extensor_digiti_minimi',
    'extensor_carpi_ulnaris_humeral',
    'extensor_carpi_ulnaris_ulnar',
  ],
  wrists: ['flexor_carpi_radialis', 'extensor_carpi_radialis_longus', 'brachioradialis'],
  hands: ['thenar_muscles', 'hypothenar_muscles'],
  'grip muscles': [
    'brachioradialis',
    'flexor_carpi_radialis',
    'thenar_muscles',
    'hypothenar_muscles',
  ],

  // Glutes & Hips
  glutes: ['gluteus_maximus', 'gluteus_medius'],
  abductors: ['gluteus_medius', 'tensor_fasciae_latae'],
  'hip flexors': ['sartorius', 'tensor_fasciae_latae', 'rectus_femoris'],

  // Thighs / Upper Legs
  'upper legs': [
    'rectus_femoris',
    'vastus_lateralis',
    'vastus_medialis',
    'biceps_femoris_long',
    'semitendinosus',
    'semimembranosus',
  ],
  quads: ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis'],
  quadriceps: ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis'],
  hamstrings: ['biceps_femoris_long', 'semitendinosus', 'semimembranosus'],
  adductors: ['adductor_longus', 'gracilis'],
  groin: ['adductor_longus', 'gracilis'],
  'inner thighs': ['adductor_longus', 'gracilis'],

  // Calves & Lower Legs
  'lower legs': ['gastrocnemius_medial', 'gastrocnemius_lateral', 'soleus', 'tibialis_anterior'],
  calves: ['gastrocnemius_medial', 'gastrocnemius_lateral', 'soleus'],
  soleus: ['soleus', 'gastrocnemius_medial', 'gastrocnemius_lateral'],
  shins: ['tibialis_anterior', 'extensor_digitorum_longus', 'fibularis_longus'],
  ankles: ['tibialis_anterior', 'fibularis_longus', 'soleus'],
  'ankle stabilizers': ['tibialis_anterior', 'fibularis_longus', 'soleus'],
  feet: ['tibialis_anterior', 'fibularis_longus'],

  // Cardio
  'cardiovascular system': [
    'rectus_femoris',
    'vastus_lateralis',
    'gastrocnemius_medial',
    'gastrocnemius_lateral',
    'rectus_abdominis',
  ],
  cardio: [
    'rectus_femoris',
    'vastus_lateralis',
    'gastrocnemius_medial',
    'gastrocnemius_lateral',
  ],
};

/**
 * Resolves an exercise record (from exercises-dataset) into exact primary &
 * secondary muscle part names plus regional zone weights (e.g. lowerBack).
 */
export function resolveExerciseMuscles(exercise) {
  const primary = new Set();
  const secondary = new Set();
  let lowerBack = 0.0;
  let upperChestBias = false;

  const addTerm = (term, dest, isPrimary = false) => {
    if (!term) return;
    const key = term.toLowerCase().trim();
    if (key === 'lower back' || key === 'spine') {
      lowerBack = Math.max(lowerBack, isPrimary ? 1.0 : 0.65);
    }
    if (key === 'upper chest') upperChestBias = true;
    const parts = TERM_TO_PARTS[key];
    if (parts) {
      for (const p of parts) dest.add(p);
    }
  };

  const name = (exercise.name || '').toLowerCase();

  // Primary target with smart anatomical specialization from exercise name
  const target = (exercise.target || '').toLowerCase().trim();
  if (target === 'delts') {
    if (name.includes('lateral raise') || name.includes('side raise')) {
      primary.add('deltoid_lateral');
      secondary.add('deltoid_anterior');
      secondary.add('trapezius_upper');
    } else if (name.includes('rear') || name.includes('reverse fly') || name.includes('face pull')) {
      primary.add('deltoid_posterior');
      primary.add('infraspinatus');
      secondary.add('trapezius_middle');
    } else if (name.includes('front raise')) {
      primary.add('deltoid_anterior');
      secondary.add('deltoid_lateral');
      secondary.add('pectoralis_major_clavicular');
    } else {
      addTerm(target, primary, true);
    }
  } else if (target === 'pectorals') {
    if (name.includes('incline')) {
      primary.add('pectoralis_major_clavicular');
      primary.add('pectoralis_major_sternocostal');
      secondary.add('deltoid_anterior');
    } else if (name.includes('decline') || name.includes('dip')) {
      primary.add('pectoralis_major_sternocostal');
      primary.add('pectoralis_major_abdominal');
      primary.add('pectoralis_major_clavicular');
    } else {
      addTerm(target, primary, true);
    }
  } else if (target === 'glutes' && (name.includes('squat') || name.includes('leg press'))) {
    // Squats prominently work BOTH quads & glutes!
    addTerm('glutes', primary, true);
    addTerm('quads', primary, true);
  } else if (target === 'glutes' && name.includes('deadlift')) {
    addTerm('glutes', primary, true);
    addTerm('hamstrings', primary, true);
    lowerBack = Math.max(lowerBack, 0.82);
  } else {
    addTerm(target, primary, true);
  }

  // Fallback if primary is empty
  if (primary.size === 0 && exercise.body_part) {
    addTerm(exercise.body_part, primary, true);
  }

  // Secondary / synergist muscles
  if (exercise.muscle_group) {
    addTerm(exercise.muscle_group, secondary, false);
  }
  if (Array.isArray(exercise.secondary_muscles)) {
    for (const s of exercise.secondary_muscles) {
      addTerm(s, secondary, false);
    }
  }

  // Ensure no overlap: primary takes precedence over secondary
  for (const p of primary) {
    secondary.delete(p);
  }

  return {
    primaryParts: Array.from(primary),
    secondaryParts: Array.from(secondary),
    lowerBack,
    upperChestBias,
  };
}

/**
 * Converts a set of part slug names (e.g. 'pectoralis_major_sternocostal')
 * into bilateral _PART_ID numbers using muscles.json.
 */
export function buildPartIdLookup(musclesData) {
  const bySlug = new Map();
  const byId = new Map();
  const musclesById = new Map();
  for (const m of musclesData.muscles || []) {
    musclesById.set(m.id, m);
  }
  const groupsById = new Map();
  for (const g of musclesData.groups || []) {
    groupsById.set(g.id, g);
  }

  (musclesData.parts || []).forEach((p, idx) => {
    const leftId = 1 + 2 * idx;
    const rightId = 2 + 2 * idx;
    bySlug.set(p.id, [leftId, rightId]);

    const muscleObj = musclesById.get(p.muscle) || {};
    const groupObj = groupsById.get(muscleObj.group) || {};
    const enName =
      p.names?.en?.primary || muscleObj.names?.en?.primary || p.id.replace(/_/g, ' ');
    const latin = p.latin || muscleObj.latin || '';
    const groupName = groupObj.names?.en?.primary || muscleObj.group || '';

    const meta = {
      partSlug: p.id,
      muscleId: p.muscle,
      name: enName,
      latin,
      group: groupName,
      groupId: muscleObj.group || '',
      layer: p.layer || muscleObj.layer || 'superficial',
    };
    byId.set(leftId, { ...meta, side: 'Left', partId: leftId });
    byId.set(rightId, { ...meta, side: 'Right', partId: rightId });
  });

  return { bySlug, byId };
}
