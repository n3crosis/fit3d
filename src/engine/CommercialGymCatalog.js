/**
 * Curated Commercial Gym Catalog
 *
 * Consolidates the raw 1,324-entry dataset into clean, mainstream commercial-gym
 * workouts grouped by training category and equipment — eliminating obscure drills,
 * redundant "v. 2 / v. 3" duplicates, and raw encoding artifacts while preserving
 * authentic step-by-step EN/中文 instructions and anatomical muscle heatmaps.
 */

export const WORKOUT_CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'chest', label: 'Chest' },
  { key: 'back', label: 'Back' },
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'arms', label: 'Arms' },
  { key: 'legs', label: 'Legs & Glutes' },
  { key: 'core', label: 'Core' },
  { key: 'cardio', label: 'Cardio & HIIT' },
];

export const EQUIPMENT_GROUPS = [
  'All',
  'Barbell',
  'Dumbbell',
  'Cable',
  'Machine',
  'Bodyweight',
  'Kettlebell',
];

export const COMMERCIAL_GYM_LIBRARY = [
  // ---- CHEST ----
  { id: '0025', category: 'chest', title: 'Barbell Bench Press', subtitle: '(Flat)', equipmentGroup: 'Barbell', featured: true },
  { id: '0289', category: 'chest', title: 'Dumbbell Bench Press', subtitle: '(Flat)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0047', category: 'chest', title: 'Incline Barbell Bench Press', subtitle: '(Upper Chest)', equipmentGroup: 'Barbell', featured: true },
  { id: '0314', category: 'chest', title: 'Incline Dumbbell Bench Press', subtitle: '(Upper Chest)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0033', category: 'chest', title: 'Decline Barbell Bench Press', subtitle: '(Lower Chest)', equipmentGroup: 'Barbell', featured: false },
  { id: '0301', category: 'chest', title: 'Decline Dumbbell Bench Press', subtitle: '(Lower Chest)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0009', category: 'chest', title: 'Chest Dip', subtitle: '(Parallel Bars)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0308', category: 'chest', title: 'Dumbbell Chest Fly', subtitle: '(Flat Bench)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0171', category: 'chest', title: 'Incline Cable Chest Fly', subtitle: '(Cable)', equipmentGroup: 'Cable', featured: false },
  { id: '0179', category: 'chest', title: 'Low-to-High Cable Fly', subtitle: '(Upper Chest)', equipmentGroup: 'Cable', featured: false },
  { id: '0662', category: 'chest', title: 'Push-Up', subtitle: '(Bodyweight)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0375', category: 'chest', title: 'Dumbbell Pullover', subtitle: '(Chest & Lats)', equipmentGroup: 'Dumbbell', featured: true },

  // ---- BACK ----
  { id: '0652', category: 'back', title: 'Pull-Up', subtitle: '(Overhand Grip)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '1326', category: 'back', title: 'Chin-Up', subtitle: '(Underhand Grip)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0198', category: 'back', title: 'Lat Pulldown', subtitle: '(Cable)', equipmentGroup: 'Cable', featured: true },
  { id: '0150', category: 'back', title: 'Wide-Grip Lat Pulldown', subtitle: '(Cable)', equipmentGroup: 'Cable', featured: false },
  { id: '0027', category: 'back', title: 'Barbell Bent-Over Row', subtitle: '(Barbell)', equipmentGroup: 'Barbell', featured: true },
  { id: '0293', category: 'back', title: 'Dumbbell Bent-Over Row', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0292', category: 'back', title: 'One-Arm Dumbbell Row', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0180', category: 'back', title: 'Seated Cable Row', subtitle: '(Low Pulley)', equipmentGroup: 'Cable', featured: true },
  { id: '0213', category: 'back', title: 'Seated V-Bar Row', subtitle: '(Cable)', equipmentGroup: 'Cable', featured: false },
  { id: '0032', category: 'back', title: 'Barbell Deadlift', subtitle: '(Conventional)', equipmentGroup: 'Barbell', featured: true },
  { id: '0117', category: 'back', title: 'Sumo Deadlift', subtitle: '(Barbell)', equipmentGroup: 'Barbell', featured: false },
  { id: '0489', category: 'back', title: 'Back Extension', subtitle: '(Posterior Chain)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0073', category: 'back', title: 'Barbell Pullover', subtitle: '(Lats)', equipmentGroup: 'Barbell', featured: false },

  // ---- SHOULDERS ----
  { id: '0426', category: 'shoulders', title: 'Dumbbell Overhead Press', subtitle: '(Standing)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0091', category: 'shoulders', title: 'Barbell Overhead Press', subtitle: '(Military)', equipmentGroup: 'Barbell', featured: true },
  { id: '2137', category: 'shoulders', title: 'Arnold Press', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0334', category: 'shoulders', title: 'Dumbbell Lateral Raise', subtitle: '(Side Delts)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0310', category: 'shoulders', title: 'Dumbbell Front Raise', subtitle: '(Front Delts)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0041', category: 'shoulders', title: 'Barbell Front Raise', subtitle: '(Front Delts)', equipmentGroup: 'Barbell', featured: false },
  { id: '0075', category: 'shoulders', title: 'Rear Delt Raise', subtitle: '(Posterior Delts)', equipmentGroup: 'Barbell', featured: true },
  { id: '0326', category: 'shoulders', title: 'Dumbbell Rear Delt Fly', subtitle: '(Posterior Delts)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0120', category: 'shoulders', title: 'Barbell Upright Row', subtitle: '(Delts & Traps)', equipmentGroup: 'Barbell', featured: true },
  { id: '0095', category: 'shoulders', title: 'Barbell Shrug', subtitle: '(Upper Traps)', equipmentGroup: 'Barbell', featured: true },
  { id: '0406', category: 'shoulders', title: 'Dumbbell Shrug', subtitle: '(Upper Traps)', equipmentGroup: 'Dumbbell', featured: false },

  // ---- ARMS ----
  { id: '0294', category: 'arms', title: 'Dumbbell Biceps Curl', subtitle: '(Supinated)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0031', category: 'arms', title: 'Barbell Curl', subtitle: '(Straight Bar)', equipmentGroup: 'Barbell', featured: true },
  { id: '0447', category: 'arms', title: 'EZ-Bar Curl', subtitle: '(EZ Bar)', equipmentGroup: 'Barbell', featured: false },
  { id: '0313', category: 'arms', title: 'Dumbbell Hammer Curl', subtitle: '(Neutral Grip)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0070', category: 'arms', title: 'Barbell Preacher Curl', subtitle: '(Biceps)', equipmentGroup: 'Barbell', featured: false },
  { id: '0201', category: 'arms', title: 'Cable Triceps Pushdown', subtitle: '(Bar)', equipmentGroup: 'Cable', featured: true },
  { id: '0200', category: 'arms', title: 'Rope Triceps Pushdown', subtitle: '(Cable)', equipmentGroup: 'Cable', featured: false },
  { id: '0060', category: 'arms', title: 'Barbell Skull Crusher', subtitle: '(Lying Extension)', equipmentGroup: 'Barbell', featured: true },
  { id: '0351', category: 'arms', title: 'Dumbbell Lying Triceps Extension', subtitle: '(Flat Bench)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0194', category: 'arms', title: 'Overhead Rope Triceps Extension', subtitle: '(Cable)', equipmentGroup: 'Cable', featured: true },
  { id: '0092', category: 'arms', title: 'Barbell Overhead Triceps Extension', subtitle: '(Barbell)', equipmentGroup: 'Barbell', featured: false },
  { id: '0333', category: 'arms', title: 'Dumbbell Triceps Kickback', subtitle: '(Isolation)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0030', category: 'arms', title: 'Close-Grip Bench Press', subtitle: '(Triceps)', equipmentGroup: 'Barbell', featured: false },
  { id: '0082', category: 'arms', title: 'Reverse Wrist Curl', subtitle: '(Forearms)', equipmentGroup: 'Barbell', featured: true },
  { id: '1412', category: 'arms', title: 'Barbell Wrist Curl', subtitle: '(Forearms)', equipmentGroup: 'Barbell', featured: false },

  // ---- LEGS & GLUTES ----
  { id: '0043', category: 'legs', title: 'Barbell Full Squat', subtitle: '(High-Bar)', equipmentGroup: 'Barbell', featured: true },
  { id: '0042', category: 'legs', title: 'Barbell Front Squat', subtitle: '(Anterior Rack)', equipmentGroup: 'Barbell', featured: true },
  { id: '1760', category: 'legs', title: 'Dumbbell Goblet Squat', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0085', category: 'legs', title: 'Barbell Romanian Deadlift', subtitle: '(Hamstrings)', equipmentGroup: 'Barbell', featured: true },
  { id: '1459', category: 'legs', title: 'Dumbbell Romanian Deadlift', subtitle: '(Hamstrings)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0336', category: 'legs', title: 'Dumbbell Lunge', subtitle: '(Split Stance)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0054', category: 'legs', title: 'Barbell Lunge', subtitle: '(Barbell)', equipmentGroup: 'Barbell', featured: false },
  { id: '0099', category: 'legs', title: 'Barbell Split Squat', subtitle: '(Single-Leg)', equipmentGroup: 'Barbell', featured: false },
  { id: '0739', category: 'legs', title: '45° Leg Press', subtitle: '(Machine)', equipmentGroup: 'Machine', featured: true },
  { id: '0585', category: 'legs', title: 'Leg Extension', subtitle: '(Machine)', equipmentGroup: 'Machine', featured: true },
  { id: '0586', category: 'legs', title: 'Lying Leg Curl', subtitle: '(Machine)', equipmentGroup: 'Machine', featured: true },
  { id: '1409', category: 'legs', title: 'Barbell Glute Bridge', subtitle: '(Hip Thrust)', equipmentGroup: 'Barbell', featured: true },
  { id: '0130', category: 'legs', title: 'Glute Kickback', subtitle: '(Hip Extension)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0597', category: 'legs', title: 'Hip Abduction', subtitle: '(Outer Glutes)', equipmentGroup: 'Machine', featured: false },
  { id: '0168', category: 'legs', title: 'Cable Hip Adduction', subtitle: '(Inner Thigh)', equipmentGroup: 'Cable', featured: false },
  { id: '0417', category: 'legs', title: 'Standing Calf Raise', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '1379', category: 'legs', title: 'Seated Calf Raise', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0044', category: 'legs', title: 'Barbell Good Morning', subtitle: '(Posterior Chain)', equipmentGroup: 'Barbell', featured: false },
  { id: '1759', category: 'legs', title: 'Pistol Squat', subtitle: '(Single-Leg)', equipmentGroup: 'Bodyweight', featured: false },

  // ---- CORE ----
  { id: '0001', category: 'core', title: 'Sit-Up', subtitle: '(Floor)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0274', category: 'core', title: 'Floor Crunch', subtitle: '(Abs)', equipmentGroup: 'Bodyweight', featured: false },
  { id: '0472', category: 'core', title: 'Hanging Leg Raise', subtitle: '(Pull-Up Bar)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0620', category: 'core', title: 'Lying Leg Raise', subtitle: '(Lower Abs)', equipmentGroup: 'Bodyweight', featured: false },
  { id: '0464', category: 'core', title: 'Front Plank', subtitle: '(Core Stability)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '3544', category: 'core', title: 'Side Plank', subtitle: '(Obliques)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0687', category: 'core', title: 'Russian Twist', subtitle: '(Rotational Core)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0407', category: 'core', title: 'Dumbbell Side Bend', subtitle: '(Obliques)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0175', category: 'core', title: 'Cable Crunch', subtitle: '(Weighted Abs)', equipmentGroup: 'Cable', featured: false },

  // ---- CARDIO & HIIT ----
  { id: '0549', category: 'cardio', title: 'Kettlebell Swing', subtitle: '(Hip Power)', equipmentGroup: 'Kettlebell', featured: true },
  { id: '0028', category: 'cardio', title: 'Barbell Clean & Press', subtitle: '(Full Body)', equipmentGroup: 'Barbell', featured: true },
  { id: '3305', category: 'cardio', title: 'Barbell Thruster', subtitle: '(Full Body)', equipmentGroup: 'Barbell', featured: false },
  { id: '0529', category: 'cardio', title: 'Kettlebell Double Snatch', subtitle: '(Explosive)', equipmentGroup: 'Kettlebell', featured: false },
  { id: '0630', category: 'cardio', title: 'Mountain Climber', subtitle: '(HIIT Core)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0514', category: 'cardio', title: 'Jump Squat', subtitle: '(Plyometrics)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '1160', category: 'cardio', title: 'Burpee', subtitle: '(Full-Body HIIT)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '3220', category: 'cardio', title: 'Jumping Jacks', subtitle: '(Cardio)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '3361', category: 'cardio', title: 'Skater Hops', subtitle: '(Lateral Cardio)', equipmentGroup: 'Bodyweight', featured: false },
];

export const COMMERCIAL_BY_ID = new Map(COMMERCIAL_GYM_LIBRARY.map((item) => [item.id, item]));
export const FEATURED_GYM_ITEMS = COMMERCIAL_GYM_LIBRARY.filter((item) => item.featured);
