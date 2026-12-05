/**
 * Wave 2C Modular Classifier Rules — Dedicated Cardio Machine Exercises
 *
 * Priorities are in [94..100] so explicit cardio machines always route directly to
 * our 7 calibrated Technogym cardio machines (`stationaryBike`, `ellipticalMachine`,
 * `stepmillMachine`, `treadmillMachine`, `skiergMachine`, `upperBodyErg`, `rowErgMachine`)
 * while strictly keeping non-machine floor cardio (`air bike` abs crunch, `mountain climber`,
 * `skater hops`, `high knee against wall`, `walking high knees lunge`, `smith sprint lunge`,
 * `standing calf raise (on a staircase)`, `jump rope`, `burpee`) untouched!
 */

export const CARDIO_RULES = [
  // 1. Upper Body Ergometer / "Hands Bike" (priority 100)
  {
    priority: 100,
    test: (ctx) =>
      ctx.eq === 'upper body ergometer' ||
      ctx.isUpperErg ||
      /\b(hands bike|upper body ergometer|arm ergometer)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'upper_body_erg',
      equipmentKind: 'upperBodyErg',
      params: {},
      modifiers: ['cardio-machine', 'upper-body-erg'],
    }),
  },

  // 2. SkiErg Machine (priority 100)
  {
    priority: 100,
    test: (ctx) =>
      ctx.eq === 'skierg machine' ||
      ctx.isSkiErg ||
      /\b(ski ergometer|skierg|ski erg)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'skierg_pull',
      equipmentKind: 'skiergMachine',
      params: {},
      modifiers: ['cardio-machine', 'skierg'],
    }),
  },

  // 3. Elliptical / Cross Trainer (priority 99 — above bike so `cycle cross trainer` routes here!)
  {
    priority: 99,
    test: (ctx) =>
      ctx.eq === 'elliptical machine' ||
      ctx.isElliptical ||
      /\b(elliptical|cross trainer)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'elliptical_stride',
      equipmentKind: 'ellipticalMachine',
      params: { variant: /\bcycle\b/.test(ctx.name) ? 'cycle' : 'walk' },
      modifiers: ['cardio-machine', 'elliptical'],
    }),
  },

  // 4. Stepmill / Stair Climber (priority 98 — excludes `mountain climber` & `staircase` calf raises)
  {
    priority: 98,
    test: (ctx) =>
      ctx.eq === 'stepmill machine' ||
      ctx.isStepmill ||
      (/\b(stepmill|stair ?master|stair climber)\b/.test(ctx.name) &&
        !/\b(mountain climber|staircase)\b/.test(ctx.name)),
    compile: () => ({
      archetypeKey: 'stepmill_climb',
      equipmentKind: 'stepmillMachine',
      params: {},
      modifiers: ['cardio-machine', 'stepmill'],
    }),
  },

  // 5. Stationary Bike / Spin / Recumbent Bike (priority 97 — excludes `air bike` abs crunch & `hands bike`)
  {
    priority: 97,
    test: (ctx) =>
      ctx.eq === 'stationary bike' ||
      (/\b(stationary bike|spin bike|recumbent bike|exercise bike|indoor cycling)\b/.test(ctx.name) &&
        !/\b(air bike|hands bike)\b/.test(ctx.name)) ||
      (ctx.bodyPart === 'cardio' &&
        /\b(bike|cycling|cycle)\b/.test(ctx.name) &&
        !/\b(air bike|hands bike|cross trainer|elliptical)\b/.test(ctx.name)),
    compile: (ctx) => ({
      archetypeKey: 'stationary_bike',
      equipmentKind: 'stationaryBike',
      params: { variant: /\bwalk\b/.test(ctx.name) ? 'walk' : 'run' },
      modifiers: ['cardio-machine', 'stationary-bike'],
    }),
  },

  // 6. Indoor Rowing Ergometer (priority 96 — excludes cable/barbell/dumbbell/leverage strength rows)
  {
    priority: 96,
    test: (ctx) =>
      /\b(rowing machine|row erg|rowing ergometer|indoor row|skillrow|concept ?2)\b/.test(ctx.name) ||
      (ctx.bodyPart === 'cardio' && /\b(row|rowing|ergometer)\b/.test(ctx.name) && !/\bski\b/.test(ctx.name)),
    compile: () => ({
      archetypeKey: 'row_erg_stroke',
      equipmentKind: 'rowErgMachine',
      params: {},
      modifiers: ['cardio-machine', 'row-erg'],
    }),
  },

  // 7. Treadmill — Explicit treadmill + cardio running/jogging moves (priority 95)
  //    Strictly excludes floor/plyo/lunge/Smith moves (`smith sprint lunge`, `walking high knees lunge`,
  //    `mountain climber`, `skater`, `high knee`, `jumping jack`, `wind sprints` waist).
  {
    priority: 95,
    test: (ctx) => {
      if (/\btreadmill\b/.test(ctx.name)) return true;
      if (ctx.bodyPart !== 'cardio') return false;
      if (/\b(lunge|mountain|skater|high knee|jump|burpee|crawl|step|bike|elliptical|stepmill)\b/.test(ctx.name)) {
        return false;
      }
      return /\b(run|running|jog|jogging|sprint)\b/.test(ctx.name);
    },
    compile: (ctx) => {
      let variant = 'run';
      if (/\b(incline|walk)\b/.test(ctx.name)) variant = 'incline_walk';
      else if (/\b(sprint|wheel run|push to run)\b/.test(ctx.name)) variant = 'sprint';
      return {
        archetypeKey: 'treadmill_run',
        equipmentKind: 'treadmillMachine',
        params: { variant },
        modifiers: ['cardio-machine', 'treadmill'],
      };
    },
  },
];
