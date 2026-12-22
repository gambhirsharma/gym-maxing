<p align="center">
  <img src="public/brand/logo-wordmark.png" alt="GymMaxing" width="420" />
</p>

<p align="center"><em>Train the right muscle, on the right machine, on the right day.</em></p>

GymMaxing shows your weekly training plan on an interactive **3D human body**. Pick a day and the muscles it trains light up: rust for primary movers, tan for assisting muscles. Click any exercise to see exactly what that one machine works. Hover over a muscle to see which exercises hit it.

It's built for people who walk into a gym full of machines and don't know what to train, or what a machine actually does.

## Features

**Available now**

- 🧍 **3D muscle map.** Rotate and zoom an anatomical body built from real anatomy data, with 24 muscle regions you can hover over.
- 🗓️ **Weekly split planner.** Name each day (Push, Pull, Legs…), add or remove exercises, and see the whole day's muscle coverage at a glance.
- 🎯 **Single-exercise focus.** Click an exercise to see only the muscles it works.
- 🏋️ **Gym-specific catalog.** 46 exercises mapped to the real equipment at McFit Roma, with Italian and English names and primary and secondary muscles.
- 💾 **Saved plans.** Your plan is kept in the browser's local storage, so it's still there when you come back.

**Planned** (see the [Roadmap](#roadmap))

- 📸 Calorie and protein estimates from a meal photo
- 🔍 Snap a gym machine to identify it and see its muscles on the body
- ⌚ Import health data (Apple Health export, wearables) for sleep, HRV and resting heart rate
- 🟢 Per-muscle recovery shown on the 3D body
- 🤖 AI coach: "what should I train today, on which machine, and how hard?"

## Tech stack

| Layer | Tech |
|---|---|
| UI | React 19, TypeScript, Vite |
| 3D | three.js, @react-three/fiber, @react-three/drei |
| 3D model | BodyParts3D meshes, simplified and grouped by muscle region (`scripts/build_model.py`) |
| Hosting (planned) | AWS Amplify |
| AI (planned) | Amazon Bedrock (vision model for meal and machine photos) |

## Getting started

### Prerequisites

- Node.js 20.19+ or 22.12+ (required by Vite 8)
- pnpm (recommended) or npm

### Run locally

```bash
git clone <your-repo-url> gym-maxing
cd gym-maxing
pnpm install
pnpm dev
```

Open the URL Vite prints, usually <http://localhost:5173>. The dev server is started with `--host`, so you can also open it from your phone on the same network.

### Build for production

```bash
pnpm build      # type-checks, then builds to dist/
pnpm preview    # serves the production build locally
```

## Project structure

```
.
├── data/
│   └── exercises.json      # Exercise catalog: codes, names, equipment, primary/secondary muscles
├── public/
│   ├── logo.svg            # App icon (Hex Rank-Up mark)
│   ├── favicon.ico, apple-touch-icon.png, manifest.webmanifest
│   ├── brand/              # Logo mark, wordmark, PWA icons, social preview image
│   └── model/
│       ├── body.glb        # 3D body, one mesh group per muscle region
│       └── ATTRIBUTION.md  # License for the 3D model
├── scripts/
│   └── build_model.py      # Regenerates body.glb from BodyParts3D STL files
├── src/
│   ├── App.tsx             # Layout, day planner, exercise list, 3D viewer
│   ├── Body.tsx            # Loads the GLB and colors muscle regions by activation
│   ├── muscles.ts          # Muscle-to-region mapping and activation logic
│   ├── plan.ts             # Weekly plan model, starter split, local storage
│   ├── main.tsx            # React entry point
│   └── styles.css
└── index.html
```

## How it works

1. **The exercise catalog** (`data/exercises.json`) lists each exercise's code, equipment and the muscles it uses as `primary` and `secondary`. Codes follow the gym's own labels: `A` chest, `B` back, `C` shoulders, `D` arms, `E` legs, `F` core.
2. **Muscle mapping** (`src/muscles.ts`) translates muscle names such as `"upper back"` into regions on the 3D model, such as `traps` and `rhomboids`.
3. **Activation** (`computeActivation`) merges every exercise in a day into one map. Each region is marked primary or secondary, along with the exercises responsible for it.
4. **Rendering** (`src/Body.tsx`) colors each mesh group by its activation level.

### Adding exercises

Add an entry to `data/exercises.json`:

```json
{
  "code": "A30",
  "name_it": "Panca Inclinata",
  "name_en": "Incline Bench Press",
  "group": "chest",
  "equipment": "barbell",
  "source": "Free weights",
  "primary": ["upper chest"],
  "secondary": ["front delts", "triceps"]
}
```

Muscle names must be keys in `MUSCLE_TO_REGIONS` in `src/muscles.ts`.

### Rebuilding the 3D model (optional)

You only need this to change how the body is split into regions. It requires Python 3 with `numpy`, `trimesh` and `fast-simplification`, plus the BodyParts3D STL files.

```bash
pip install numpy trimesh fast-simplification
python scripts/build_model.py <cache_dir> public/model/body.glb
```

`cache_dir` must contain `stl/*.stl`, `parts_list_e.txt` and `sel.json`. See the docstring in the script for details.

## Roadmap

- [ ] Deploy on AWS Amplify with a public URL
- [ ] User accounts and per-user cloud storage for plans and workout logs
- [ ] Workout logging (sets, reps, weight)
- [ ] Meal photo → calories and macros (Amazon Bedrock), with manual correction
- [ ] Machine photo → exercise identification and muscle map
- [ ] Apple Health export upload, plus one wearable integration
- [ ] Muscle recovery model and readiness view on the 3D body
- [ ] AI coach for daily session recommendations
- [ ] Support for any gym's equipment, not only McFit Roma

## Brand

The logo is the **Hex Rank-Up** mark: a hex weight plate with stacked chevrons for "leveling up". In the app it is drawn inline (`src/BrandMark.tsx`) in the same colors the app uses for muscles.

The app theme is defined as CSS variables in `src/styles.css`: charcoal surfaces, a rust accent with tan as support ("Rust & Forged Iron"), pill-shaped controls and large rounded cards. Fills are solid colors, with no gradients. Frosted glass (`backdrop-filter`) is used only for things that float over the 3D body or over scrolling content.

| Token | Hex | Used for |
|---|---|---|
| `--rust` | `#de6b35` | Top chevron, "Maxing", primary muscles, main buttons, selection |
| `--tan` | `#a47b58` | Middle chevron, secondary muscles |
| `--line-strong` | `#47463f` | Hex outline, base chevron |
| `--text` | `#efece6` | Text |
| `--surface` | `#1c1c1b` | Cards and inputs |
| `--bg` | `#131312` | Page background, theme color |

On phones the 3D body fills the screen and the plan is a frosted sheet over its lower half; the handle at the top of the sheet tucks it away to show the whole body. Icons are [Phosphor](https://phosphoricons.com) in the Bold weight, whose thick rounded strokes match the logo; the selected account section uses the Fill weight.

The static brand files (favicon, PWA icons, social images) and the landing page in `docs/` still use the earlier red and amber palette. The source files are in `public/logo.svg` and `public/brand/*.svg`. The PNG icons are rendered from them, for example `rsvg-convert -w 512 -h 512 public/logo.svg -o public/brand/icon-512.png`.

## Credits and licenses

- **3D anatomy:** `public/model/body.glb` is derived from [BodyParts3D](https://lifesciencedb.jp/bp3d/), © The Database Center for Life Science, licensed under [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). The derived model is shared under the same license. See [`public/model/ATTRIBUTION.md`](public/model/ATTRIBUTION.md).
- **Exercise catalog:** compiled from the equipment at McFit Roma.

## Disclaimer

GymMaxing is a training aid, not medical advice. Check with a qualified professional before starting a new training or nutrition program.
