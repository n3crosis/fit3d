# fit3d — Interactive 3D Anatomical Exercise Studio

An interactive WebGL / Three.js 3D anatomical exercise studio featuring a sculpted 56-bone rigged human figure, 108 bilateral superficial muscles with anti-aliased striated shaders, **40 biomechanical motion archetypes**, a consolidated **Commercial Gym Library** (88 mainstream workouts across 7 training types), minimalist **Technogym-inspired** 3D equipment, and a real-time skinned-surface collision & anchor solver.

**Live Demo (GitHub Pages):** https://n3crosis.github.io/fit3d/

## Highlights

- **40 Biomechanical Motion Archetypes**: Modular motion packs across Lower Body & Glutes, Core & Stability, Upper Body & Pull, and Athletic & HIIT/Cardio — audited across **7,175 frames** with 0 collisions, 0 stutters, 0 hairpin folds, and 0.00 mm world-space anchor drift.
- **Consolidated Commercial Gym Studio**:
  - **Exercises**: Categorized featured commercial-gym workouts (`All`, `Chest`, `Back`, `Shoulders`, `Arms`, `Legs & Glutes`, `Core`, `Cardio & HIIT`) with bilingual `EN / 中文` step-by-step `HOW TO` guides.
  - **Gym Library**: Curated 88-exercise commercial gym catalog filterable by muscle group, equipment (`Barbell`, `Dumbbell`, `Cable`, `Machine`, `Bodyweight`, `Kettlebell`), and search.
- **Minimalist Technogym-Inspired 3D Props**: Matte anthracite frames, contoured flat bench pad, beveled matte-black urethane Olympic plates & round dumbbells with satin-chrome shafts, brushed cable lat pulldown bar + vertical tension cable, and signature `#F5C400` calibration/collar accents.
- **Muscular Optimized 3D Rig**: 56-bone humanoid skeleton (`52,340` triangles via `meshoptimizer`, `1.15 MB` gzip across 3 chunks) with `fwidth()` anti-aliased GLSL muscle-fiber rendering and click-to-inspect anatomical labels.

## Quick Start

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite development server (`http://localhost:5173`)
- `npm run build` — Build production bundle into `dist/`
- `npm run audit` — Run the 8-gate 7,175-frame collision, smoothness & anchor audit
- `npm run deploy:pages` — Build `dist/` and publish directly to the `gh-pages` branch

## Attribution & Licenses

See [`NOTICE.md`](./NOTICE.md) for anatomical mesh (CC BY-SA 4.0) and exercise dataset (MIT) attributions.
