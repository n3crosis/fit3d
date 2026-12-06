/**
 * Wave 2F Modular Classifier Rules — Upper-Body Leverage & Assisted Strength Machines
 *
 * Priorities are strictly bounded in [89..95]:
 *   - Priority 95: Assisted Pull-Up / Chin-Up / Dip Machine (`assistedPullupMachine` / `assistedDipMachine`)
 *   - Priority 94: Leverage Pullover, Pec Fly / Reverse Fly, Lateral Raise, T-Bar Row
 *   - Priority 93: Leverage Arm Curl / Leverage Preacher Curl (`armCurlMachine` — cleanly beats
 *                  free-weight `preacherBench*` at priority 88!), Arm Extension, Seated Dip
 *   - Priority 91: Leverage Chest Press (flat/incline/decline/inner), Shoulder Press, Pulldown, Iso-Row
 *
 * All rules strictly check `ctx.eq === 'leverage machine'` (or `ctx.eq === 'assisted'` for
 * assisted dip/pull-up/chin-up) so free-weight barbell landmine rows, band-assisted pull-ups,
 * bodyweight front levers, cardio machines, lower-body machines, and core machines are never hijacked.
 */

const CAM_CHEST = { pos: [1.05, 1.48, 2.75], target: [0.0, 0.96, 0.08] };
const CAM_SHOULDER = { pos: [2.05, 1.56, 2.25], target: [0.0, 1.08, 0.02] };
const CAM_PEC_FLY = { pos: [1.35, 1.56, 2.75], target: [0.0, 1.00, 0.02] };
const CAM_REV_FLY = { pos: [1.95, 1.54, -2.05], target: [0.0, 1.02, 0.05] };
const CAM_LAT_RAISE = { pos: [1.35, 1.48, 2.65], target: [0.0, 1.00, 0.06] };
const CAM_ISO_ROW = { pos: [2.45, 1.50, -0.40], target: [0.0, 0.94, 0.14] };
const CAM_TBAR = { pos: [2.15, 1.35, 1.85], target: [0.0, 0.84, 0.14] };
const CAM_PULLDOWN = { pos: [2.80, 1.64, -0.60], target: [0.0, 1.12, 0.25] };
const CAM_PULLOVER = { pos: [1.30, 1.54, 2.65], target: [0.0, 1.02, 0.04] };
const CAM_ARM_CURL = { pos: [2.10, 1.68, -1.25], target: [0.0, 0.92, 0.15] };
const CAM_ARM_EXT = { pos: [1.55, 1.62, 2.45], target: [0.0, 0.92, 0.04] };
const CAM_SEATED_DIP = { pos: [2.20, 1.88, -1.75], target: [0.0, 0.85, 0.24] };
const CAM_ASSISTED_PULL = { pos: [1.15, 1.78, 2.95], target: [0.0, 1.42, 0.0] };
const CAM_ASSISTED_DIP = { pos: [1.25, 1.62, 2.85], target: [0.0, 1.15, 0.08] };

export const UPPER_MACHINE_RULES = [
  // =========================================================================
  // Priority 95: Assisted Pull-Up / Chin-Up / Dip Machine (Kneeling Easy Chin Dip)
  // =========================================================================
  {
    priority: 95,
    test: (ctx) =>
      (ctx.eq === 'leverage machine' || ctx.eq === 'assisted') &&
      /\bassisted\b/.test(ctx.name) &&
      /\b(pull-?up|chin-?up)\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const isChin = /\bchin-?up\b/.test(n);
      const isClose = isChin || /\b(close|narrow|parallel)\b/.test(n);
      const pronation = isChin
        ? 'supinated'
        : /\b(parallel|neutral)\b/.test(n)
          ? 'neutral'
          : 'pronated';
      return {
        archetypeKey: 'machine_assisted_pullup',
        equipmentKind: 'assistedPullupMachine',
        params: {
          grip: isClose ? 'close' : 'wide',
          pronation,
          standing: /\bstanding\b/.test(n),
        },
        cameraOverride: CAM_ASSISTED_PULL,
        modifiers: ['assisted-machine'],
      };
    },
  },
  {
    priority: 95,
    test: (ctx) =>
      (ctx.eq === 'leverage machine' || ctx.eq === 'assisted') &&
      /\bassisted\b/.test(ctx.name) &&
      /\bdip\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const chestBias = /\b(chest|wide)\b/.test(n) || ctx.target === 'pectorals';
      return {
        archetypeKey: 'machine_assisted_dip',
        equipmentKind: 'assistedDipMachine',
        params: {
          chestBias,
          tricepsBias: !chestBias,
        },
        cameraOverride: CAM_ASSISTED_DIP,
        modifiers: ['assisted-machine'],
      };
    },
  },

  // =========================================================================
  // Priority 94: Specialized Upper-Body Leverage Machines
  // (Pullover, Reverse Fly, Pec Fly, Lateral Raise, T-Bar Row)
  // =========================================================================
  {
    priority: 94,
    test: (ctx) => ctx.eq === 'leverage machine' && /\bpullover\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'machine_pullover',
      equipmentKind: 'pulloverMachine',
      params: {},
      cameraOverride: CAM_PULLOVER,
      modifiers: ['leverage-machine'],
    }),
  },
  {
    priority: 94,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\b(reverse fly|rear delt)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'machine_reverse_fly',
      equipmentKind: 'reverseFlyMachine',
      params: {
        pronation: /\b(parallel|neutral)\b/.test(ctx.name) ? 'neutral' : 'pronated',
      },
      cameraOverride: CAM_REV_FLY,
      modifiers: ['leverage-machine'],
    }),
  },
  {
    priority: 94,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\b(fly|pec deck|butterfly)\b/.test(ctx.name) &&
      !/\breverse\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'machine_pec_fly',
      equipmentKind: 'pecFlyMachine',
      params: {},
      cameraOverride: CAM_PEC_FLY,
      modifiers: ['leverage-machine'],
    }),
  },
  {
    priority: 94,
    test: (ctx) => ctx.eq === 'leverage machine' && /\blateral raise\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'machine_lateral_raise',
      equipmentKind: 'lateralRaiseMachine',
      params: {},
      cameraOverride: CAM_LAT_RAISE,
      modifiers: ['leverage-machine'],
    }),
  },
  {
    priority: 94,
    test: (ctx) => ctx.eq === 'leverage machine' && /\bt[- ]?bar\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const narrow = /\b(reverse|narrow|close|neutral)\b/.test(n);
      return {
        archetypeKey: 'machine_tbar_row',
        equipmentKind: 'tbarRowMachine',
        params: {
          narrow,
          pronation: narrow ? 'neutral' : 'pronated',
        },
        cameraOverride: CAM_TBAR,
        modifiers: ['leverage-machine'],
      };
    },
  },

  // =========================================================================
  // Priority 93: Leverage Arm Curl / Leverage Preacher Curl, Arm Extension, Seated Dip
  // (Priority 93 ensures leverage preacher curls route to Artis Arm Curl rather than
  //  free-weight preacher bench at priority 88!)
  // =========================================================================
  {
    priority: 93,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\b(preacher curl|bicep curl|arm curl)\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const pronation = /\b(hammer|neutral)\b/.test(n)
        ? 'neutral'
        : /\b(reverse|pronated)\b/.test(n)
          ? 'pronated'
          : 'supinated';
      return {
        archetypeKey: 'machine_arm_curl',
        equipmentKind: 'armCurlMachine',
        params: { pronation },
        cameraOverride: CAM_ARM_CURL,
        modifiers: ['leverage-machine'],
      };
    },
  },
  {
    priority: 93,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\b(triceps extension|arm extension)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'machine_arm_extension',
      equipmentKind: 'armExtensionMachine',
      params: {},
      cameraOverride: CAM_ARM_EXT,
      modifiers: ['leverage-machine'],
    }),
  },
  {
    priority: 93,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\bdip\b/.test(ctx.name) &&
      !/\bassisted\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'machine_seated_dip',
      equipmentKind: 'seatedDipMachine',
      params: {
        overhand: /\boverhand\b/.test(ctx.name),
      },
      cameraOverride: CAM_SEATED_DIP,
      modifiers: ['leverage-machine'],
    }),
  },

  // =========================================================================
  // Priority 91: Leverage Chest Press, Shoulder Press, Pulldown, Iso-Row
  // =========================================================================
  {
    priority: 91,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\bchest press\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const isIncline = /\bincline\b/.test(n);
      const isInner = /\binner\b/.test(n);
      return {
        archetypeKey: 'machine_chest_press',
        equipmentKind: isIncline ? 'inclineChestPressMachine' : 'chestPressMachine',
        params: {
          incline: isIncline,
          inner: isInner,
          pronation: isInner ? 'neutral' : 'pronated',
          alternating: ctx.alternating,
        },
        cameraOverride: CAM_CHEST,
        modifiers: ['leverage-machine'],
      };
    },
  },
  {
    priority: 91,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\b(shoulder press|military press)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'machine_shoulder_press',
      equipmentKind: 'shoulderPressMachine',
      params: {
        alternating: ctx.alternating || /\bone arm\b/.test(ctx.name),
      },
      cameraOverride: CAM_SHOULDER,
      modifiers: ['leverage-machine'],
    }),
  },
  {
    priority: 91,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\bpulldown\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const isSup = /\b(reverse grip|underhand|supinated)\b/.test(n);
      return {
        archetypeKey: 'machine_leverage_pulldown',
        equipmentKind: 'leveragePulldownMachine',
        params: {
          pronation: isSup ? 'supinated' : 'pronated',
          alternating: ctx.alternating || /\bone arm\b/.test(n),
        },
        cameraOverride: CAM_PULLDOWN,
        modifiers: ['leverage-machine'],
      };
    },
  },
  {
    priority: 91,
    test: (ctx) =>
      ctx.eq === 'leverage machine' &&
      /\brow\b/.test(ctx.name) &&
      !/\bt[- ]?bar\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const isSup = /\breverse grip\b/.test(n);
      const isHigh = /\bhigh row\b/.test(n);
      const isAlt = ctx.alternating || /\b(unilateral|one arm|alternating)\b/.test(n);
      return {
        archetypeKey: 'machine_iso_row',
        equipmentKind: 'isoRowMachine',
        params: {
          alternating: isAlt,
          highRow: isHigh,
          pronation: isSup ? 'supinated' : /\b(narrow|v-bar|neutral)\b/.test(n) ? 'neutral' : 'neutral',
        },
        cameraOverride: CAM_ISO_ROW,
        modifiers: ['leverage-machine'],
      };
    },
  },
];
