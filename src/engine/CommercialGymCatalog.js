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
  'Machine',
  'Smith',
  'Cable',
  'Barbell',
  'Dumbbell',
  'Kettlebell',
  'Bodyweight',
  'Cardio',
  'Bands & Tools',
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
  { id: '0577', category: 'chest', title: 'Machine Chest Press', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: true },
  { id: '1299', category: 'chest', title: 'Machine Incline Chest Press', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: false },
  { id: '0596', category: 'chest', title: 'Pec Deck Machine Fly', subtitle: '(Seated)', equipmentGroup: 'Machine', featured: true },
  { id: '0748', category: 'chest', title: 'Smith Bench Press', subtitle: '(Flat)', equipmentGroup: 'Smith', featured: true },
  { id: '0757', category: 'chest', title: 'Smith Incline Bench Press', subtitle: '(Incline)', equipmentGroup: 'Smith', featured: false },
  { id: '0753', category: 'chest', title: 'Smith Decline Bench Press', subtitle: '(Decline)', equipmentGroup: 'Smith', featured: false },
  { id: '2364', category: 'chest', title: 'Assisted Chest Dip', subtitle: '(Kneeling)', equipmentGroup: 'Machine', featured: false },
  { id: '1254', category: 'chest', title: 'Band Chest Press', subtitle: '(Resistance Band)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '1302', category: 'chest', title: 'Medicine Ball Chest Pass', subtitle: '(Explosive)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '0653', category: 'chest', title: 'BOSU Push-Up', subtitle: '(Balance Dome)', equipmentGroup: 'Bands & Tools', featured: false },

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
  { id: '0489', category: 'back', title: 'Back Extension', subtitle: '(45° Roman Chair)', equipmentGroup: 'Bodyweight', featured: true },
  { id: '0073', category: 'back', title: 'Barbell Pullover', subtitle: '(Lats)', equipmentGroup: 'Barbell', featured: false },
  { id: '0588', category: 'back', title: 'Machine Seated Iso-Row', subtitle: '(Chest-Supported)', equipmentGroup: 'Machine', featured: true },
  { id: '0606', category: 'back', title: 'T-Bar Row Machine', subtitle: '(Chest-Supported)', equipmentGroup: 'Machine', featured: true },
  { id: '0579', category: 'back', title: 'Leverage Lat Pulldown', subtitle: '(Iso-Lateral)', equipmentGroup: 'Machine', featured: true },
  { id: '2285', category: 'back', title: 'Machine Pullover', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: false },
  { id: '0017', category: 'back', title: 'Assisted Pull-Up', subtitle: '(Counterweight)', equipmentGroup: 'Machine', featured: true },
  { id: '0015', category: 'back', title: 'Assisted Close-Grip Pull-Up', subtitle: '(Parallel)', equipmentGroup: 'Machine', featured: false },
  { id: '1359', category: 'back', title: 'Smith Bent-Over Row', subtitle: '(Guided)', equipmentGroup: 'Smith', featured: false },
  { id: '0573', category: 'back', title: 'Seated Lower Back Machine', subtitle: '(Extension)', equipmentGroup: 'Machine', featured: true },
  { id: '0578', category: 'back', title: 'Leverage Deadlift', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: false },
  { id: '0988', category: 'back', title: 'Band Standing Row', subtitle: '(Resistance Band)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '1344', category: 'back', title: 'EZ-Bar Reverse-Grip Row', subtitle: '(Bent-Over)', equipmentGroup: 'Barbell', featured: false },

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
  { id: '0603', category: 'shoulders', title: 'Machine Shoulder Press', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: true },
  { id: '0584', category: 'shoulders', title: 'Machine Lateral Raise', subtitle: '(Seated Delts)', equipmentGroup: 'Machine', featured: true },
  { id: '0602', category: 'shoulders', title: 'Machine Reverse Pec Fly', subtitle: '(Rear Delts)', equipmentGroup: 'Machine', featured: false },
  { id: '0765', category: 'shoulders', title: 'Smith Seated Shoulder Press', subtitle: '(Guided)', equipmentGroup: 'Smith', featured: false },
  { id: '0993', category: 'shoulders', title: 'Band Reverse Fly', subtitle: '(Pull-Apart)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '0834', category: 'shoulders', title: 'Weight Plate Front Raise', subtitle: '(Urethane Plate)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '0580', category: 'shoulders', title: 'Leverage Gripless Shrug', subtitle: '(Machine)', equipmentGroup: 'Machine', featured: false },

  // ---- ARMS ----
  { id: '0294', category: 'arms', title: 'Dumbbell Biceps Curl', subtitle: '(Supinated)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0031', category: 'arms', title: 'Barbell Curl', subtitle: '(Straight Bar)', equipmentGroup: 'Barbell', featured: true },
  { id: '0447', category: 'arms', title: 'EZ-Bar Curl', subtitle: '(EZ Bar)', equipmentGroup: 'Barbell', featured: false },
  { id: '0313', category: 'arms', title: 'Dumbbell Hammer Curl', subtitle: '(Neutral Grip)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '0070', category: 'arms', title: 'Barbell Preacher Curl', subtitle: '(Scott Bench)', equipmentGroup: 'Barbell', featured: false },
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
  { id: '0575', category: 'arms', title: 'Machine Biceps Curl', subtitle: '(Artis Arm Curl)', equipmentGroup: 'Machine', featured: true },
  { id: '0607', category: 'arms', title: 'Machine Triceps Extension', subtitle: '(Artis)', equipmentGroup: 'Machine', featured: true },
  { id: '1451', category: 'arms', title: 'Seated Dip Machine', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: false },
  { id: '0019', category: 'arms', title: 'Assisted Triceps Dip', subtitle: '(Kneeling)', equipmentGroup: 'Machine', featured: false },
  { id: '1627', category: 'arms', title: 'EZ-Bar Preacher Curl', subtitle: '(Scott Bench)', equipmentGroup: 'Barbell', featured: false },
  { id: '0195', category: 'arms', title: 'Cable Preacher Curl', subtitle: '(Scott Bench)', equipmentGroup: 'Cable', featured: false },
  { id: '1647', category: 'arms', title: 'Dumbbell Preacher Curl', subtitle: '(Scott Bench)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0129', category: 'arms', title: 'Bench Dip', subtitle: '(Bodyweight)', equipmentGroup: 'Bodyweight', featured: false },
  { id: '0968', category: 'arms', title: 'Band Alternating Biceps Curl', subtitle: '(Under-Foot)', equipmentGroup: 'Bands & Tools', featured: false },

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
  { id: '0597', category: 'legs', title: 'Hip Abduction', subtitle: '(Artis Machine)', equipmentGroup: 'Machine', featured: false },
  { id: '0168', category: 'legs', title: 'Cable Hip Adduction', subtitle: '(Inner Thigh)', equipmentGroup: 'Cable', featured: false },
  { id: '0417', category: 'legs', title: 'Standing Calf Raise', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: true },
  { id: '1379', category: 'legs', title: 'Seated Calf Raise', subtitle: '(Dumbbell)', equipmentGroup: 'Dumbbell', featured: false },
  { id: '0044', category: 'legs', title: 'Barbell Good Morning', subtitle: '(Posterior Chain)', equipmentGroup: 'Barbell', featured: false },
  { id: '1759', category: 'legs', title: 'Pistol Squat', subtitle: '(Single-Leg)', equipmentGroup: 'Bodyweight', featured: false },
  { id: '3281', category: 'legs', title: 'Smith Full Squat', subtitle: '(Multipower)', equipmentGroup: 'Smith', featured: true },
  { id: '0743', category: 'legs', title: 'Hack Squat Machine', subtitle: '(45° Sled)', equipmentGroup: 'Machine', featured: true },
  { id: '0599', category: 'legs', title: 'Seated Leg Curl', subtitle: '(Artis Machine)', equipmentGroup: 'Machine', featured: true },
  { id: '0598', category: 'legs', title: 'Seated Hip Adductor', subtitle: '(Artis Machine)', equipmentGroup: 'Machine', featured: false },
  { id: '0594', category: 'legs', title: 'Seated Calf Machine', subtitle: '(Pure Strength)', equipmentGroup: 'Machine', featured: false },
  { id: '0605', category: 'legs', title: 'Standing Calf Machine', subtitle: '(Selection 900)', equipmentGroup: 'Machine', featured: false },
  { id: '2286', category: 'legs', title: 'Rear Kick Machine', subtitle: '(Glute Kickback)', equipmentGroup: 'Machine', featured: false },
  { id: '0811', category: 'legs', title: 'Trap Bar Deadlift', subtitle: '(Hex Bar)', equipmentGroup: 'Barbell', featured: true },
  { id: '3193', category: 'legs', title: 'Glute-Ham Raise', subtitle: '(GHD Bench)', equipmentGroup: 'Bodyweight', featured: false },
  { id: '1705', category: 'legs', title: 'BOSU Squat', subtitle: '(Balance Dome)', equipmentGroup: 'Bands & Tools', featured: false },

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
  { id: '1452', category: 'core', title: 'Machine Ab Crunch', subtitle: '(Total Abdominal)', equipmentGroup: 'Machine', featured: true },
  { id: '0583', category: 'core', title: 'Rotary Torso Machine', subtitle: '(Oblique Twist)', equipmentGroup: 'Machine', featured: true },
  { id: '0271', category: 'core', title: 'Stability Ball Crunch', subtitle: '(Wellness Ball)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '0857', category: 'core', title: 'Ab Wheel Rollout', subtitle: '(Floor Mat)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '2204', category: 'core', title: 'Foam Roller Body Saw', subtitle: '(Myofascial)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '0846', category: 'core', title: 'Weighted Russian Twist', subtitle: '(Weight Plate)', equipmentGroup: 'Bands & Tools', featured: false },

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
  { id: '2138', category: 'cardio', title: 'Stationary Bike Sprint', subtitle: '(Bike REV)', equipmentGroup: 'Cardio', featured: true },
  { id: '2141', category: 'cardio', title: 'Elliptical Cross Trainer', subtitle: '(Artis Synchro)', equipmentGroup: 'Cardio', featured: true },
  { id: '2311', category: 'cardio', title: 'Stepmill Stair Climber', subtitle: '(Artis Climb)', equipmentGroup: 'Cardio', featured: true },
  { id: '3666', category: 'cardio', title: 'Treadmill Incline Walk', subtitle: '(My Run)', equipmentGroup: 'Cardio', featured: true },
  { id: '0685', category: 'cardio', title: 'Treadmill Run', subtitle: '(My Run)', equipmentGroup: 'Cardio', featured: false },
  { id: '2142', category: 'cardio', title: 'SkiErg Machine', subtitle: '(Skillup)', equipmentGroup: 'Cardio', featured: true },
  { id: '2139', category: 'cardio', title: 'Upper Body Ergometer', subtitle: '(Hands Bike)', equipmentGroup: 'Cardio', featured: false },
  { id: '0128', category: 'cardio', title: 'Battle Ropes', subtitle: '(Alternating Waves)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '1354', category: 'cardio', title: 'Medicine Ball Slam', subtitle: '(Overhead)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '1496', category: 'cardio', title: 'Sledgehammer Tire Slam', subtitle: '(Conditioning)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '2459', category: 'cardio', title: 'Tire Flip', subtitle: '(Power Conditioning)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '2612', category: 'cardio', title: 'Jump Rope', subtitle: '(Speed Rope)', equipmentGroup: 'Bands & Tools', featured: false },
  { id: '1374', category: 'cardio', title: 'Plyo Box Jump', subtitle: '(50 cm Box)', equipmentGroup: 'Bands & Tools', featured: false },
];

export const COMMERCIAL_BY_ID = new Map(COMMERCIAL_GYM_LIBRARY.map((item) => [item.id, item]));
export const FEATURED_GYM_ITEMS = COMMERCIAL_GYM_LIBRARY.filter((item) => item.featured);

const BODY_PART_TO_CATEGORY = {
  chest: 'chest',
  back: 'back',
  shoulders: 'shoulders',
  neck: 'shoulders',
  'upper arms': 'arms',
  'lower arms': 'arms',
  'upper legs': 'legs',
  'lower legs': 'legs',
  waist: 'core',
  cardio: 'cardio',
};

const RAW_EQUIPMENT_TO_GROUP = {
  'smith machine': 'Smith',
  'leverage machine': 'Machine',
  'sled machine': 'Machine',
  assisted: 'Machine',
  cable: 'Cable',
  barbell: 'Barbell',
  'ez barbell': 'Barbell',
  'olympic barbell': 'Barbell',
  'trap bar': 'Barbell',
  dumbbell: 'Dumbbell',
  kettlebell: 'Kettlebell',
  'body weight': 'Bodyweight',
  weighted: 'Bodyweight',
  'stationary bike': 'Cardio',
  'elliptical machine': 'Cardio',
  'stepmill machine': 'Cardio',
  'skierg machine': 'Cardio',
  'upper body ergometer': 'Cardio',
  band: 'Bands & Tools',
  'resistance band': 'Bands & Tools',
  'stability ball': 'Bands & Tools',
  'medicine ball': 'Bands & Tools',
  'bosu ball': 'Bands & Tools',
  roller: 'Bands & Tools',
  'wheel roller': 'Bands & Tools',
  rope: 'Bands & Tools',
  tire: 'Bands & Tools',
  hammer: 'Bands & Tools',
};

/**
 * Deterministic mapping from all 10 raw dataset `body_part` values -> `WORKOUT_CATEGORIES` key.
 */
export function mapBodyPartToCategory(bodyPart) {
  const key = String(bodyPart || '').toLowerCase().trim();
  return BODY_PART_TO_CATEGORY[key] || 'core';
}

/**
 * Deterministic mapping from all 28 raw dataset `equipment` values -> `EQUIPMENT_GROUPS` label.
 */
export function mapEquipmentToGroup(rawEquipment, name = '') {
  const eq = String(rawEquipment || '').toLowerCase().trim();
  if (RAW_EQUIPMENT_TO_GROUP[eq]) return RAW_EQUIPMENT_TO_GROUP[eq];
  const n = String(name || '').toLowerCase();
  if (/smith/.test(eq) || /\bsmith\b/.test(n)) return 'Smith';
  if (/cable/.test(eq)) return 'Cable';
  if (/machine|sled|assisted/.test(eq)) return 'Machine';
  if (/barbell|trap bar/.test(eq)) return 'Barbell';
  if (/dumbbell/.test(eq)) return 'Dumbbell';
  if (/kettlebell/.test(eq)) return 'Kettlebell';
  if (/bike|elliptical|stepmill|skierg|ergometer|treadmill/.test(eq)) return 'Cardio';
  if (/band|ball|bosu|roller|rope|tire|hammer/.test(eq)) return 'Bands & Tools';
  return 'Bodyweight';
}

function formatDisplayTitle(rawName) {
  const cleaned = String(rawName || '')
    .replace(/в°|Â°/g, '°')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bEz\b/g, 'EZ')
    .replace(/\bBosu\b/g, 'BOSU')
    .replace(/\bHiit\b/g, 'HIIT')
    .replace(/\bGhd\b/g, 'GHD')
    .replace(/\bRdl\b/g, 'RDL')
    .replace(/\bSkierg\b/g, 'SkiErg')
    .replace(/\bV-Bar\b/gi, 'V-Bar')
    .replace(/\bT-Bar\b/gi, 'T-Bar');
}

/**
 * Normalizes any raw `exercises.json` record (all 1,324) into a consistent UI catalog entry,
 * preserving curated Commercial Gym display titles/metadata when available.
 */
export function formatCatalogEntry(exRecord) {
  const id = exRecord?.id || '';
  const curated = COMMERCIAL_BY_ID.get(id) || null;
  const rawEq = String(exRecord?.equipment || '').trim();
  const rawBodyPart = String(exRecord?.body_part || '').trim();
  const rawTarget = String(exRecord?.target || '').trim();

  const category = curated?.category || mapBodyPartToCategory(rawBodyPart);
  const equipmentGroup = curated?.equipmentGroup || mapEquipmentToGroup(rawEq, exRecord?.name);

  let title;
  let subtitle;
  if (curated) {
    title = curated.title;
    subtitle = curated.subtitle;
  } else {
    const cleanName = formatDisplayTitle(exRecord?.name || id);
    const parenMatch = cleanName.match(/^([^(]+)(\(.+\))$/);
    title = parenMatch ? parenMatch[1].trim() : cleanName;
    subtitle = parenMatch ? parenMatch[2].trim() : `(${formatDisplayTitle(rawEq || 'Bodyweight')})`;
  }

  const searchBlob = [
    id,
    title,
    subtitle,
    exRecord?.name || '',
    equipmentGroup,
    rawEq,
    rawBodyPart,
    rawTarget,
    exRecord?.muscle_group || '',
    ...(exRecord?.secondary_muscles || []),
  ]
    .join(' ')
    .toLowerCase();

  return {
    id,
    category,
    title,
    subtitle,
    equipmentGroup,
    target: rawTarget,
    bodyPart: rawBodyPart,
    rawEquipment: rawEq,
    curated: Boolean(curated),
    featured: Boolean(curated?.featured),
    searchBlob,
  };
}
