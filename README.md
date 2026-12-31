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
- 🏋️ **Gym-specific catalog.** 60 exercises mapped to the real equipment at McFit Roma, with Italian and English names and primary and secondary muscles.
- 📅 **Real dates.** Browse any week or jump to any date. Move a session to another day, skip a day, or change one date without touching the weekly plan.
- 📝 **Workout log.** Log sets, reps and weight per exercise. After the first set, a row of weight chips is centred on the last weight you used (e.g. 30 kg → 20…50 kg), pre-filled with the last reps, so repeating a set is one tap. Hit 10+ reps on every set last time and it suggests one step heavier. Each exercise shows its last 5 sessions.
- ⚖️ **Weight counted per machine.** Every exercise has a `load_type`: pin stack, plates per side (+ bar), dumbbell per hand, bodyweight (+ added) or assisted (counterweight).
- 💪 **Workout mode.** Start the day's workout, tap through its machines and count reps. Sets save as you count, and a progress bar shows how much of the plan is done (each machine has its own sets × reps target, 3 × 10 to start with). Remove a machine from today only, then undo. End workout marks the session done and optionally logs body weight for that date.
- 🍽️ **Pre-gym fuel.** Set your usual gym times for the week, then change one date when the day slips. The app times meals before that start and scales carbs and protein to your body weight so you arrive fed, not stuffed.
- 📸 **Food calories.** On the Fuel tab, take a photo of a meal or describe it, and Amazon Bedrock estimates calories, protein, carbs and fat. Check and correct the numbers before saving, or enter a meal by hand. Set daily calorie and protein goals. Photos aren't stored unless you turn on keeping copies on this device. See [AI food estimates](#ai-food-estimates).
- ⏱️ **Workout timers.** A session clock and a rest countdown sit on today's workout. Rest starts after Next set or Next machine, with +15s and Skip.
- 📷 **Snap a machine.** Photograph a machine on the Workout tab. The app matches it to the catalog and opens that counter, or you can pick the machine by hand. Photos are not stored.
- 🎙️ **Voice log.** Hold the mic and say a set. Confirm the parsed chips before anything is saved. The iPhone app uses the device speech recognizer; the website uses the browser.
- 🧍 **Machine cards.** Focus an exercise to see a drawing and setup tips. On a phone the card sits in the plan or workout list; on a wide screen it sits next to the body.
- 📈 **Recovery and coach.** Home tints idle muscles by how recovered they are, and the daily coach uses that recovery plus your plan. The iPhone app can import Apple Health, and the website can import a Health zip or `export.xml`. Weigh-ins are charted. Heart rate, sleep and steps are previewed.
- 🏃 **Treadmill.** Cardio is logged as time, speed and calories. Pace and distance are shown from time and speed. Apply `migrations/20261229100000_treadmill_metrics.sql` so those fields can be stored.
- 💾 **Saved plans and logs.** Signed in, your plan and log are stored in your account (Postgres with row level security). Signed out, they stay in this browser.
- 📶 **Works through a bad signal.** Every set, plan edit and target is saved on the device first and uploaded when the connection returns, even if the page was closed in between.
- 🤖 **AI assistant (MCP).** Connect Claude or any MCP client, then say what you did ("chest press 3×10 at 40") or hand it your routine as a Markdown/text file, and it's stored as structured sets and a weekly plan. See [Connect your AI assistant](#connect-your-ai-assistant).
- ⬇️ **Export your data.** Account → Your data downloads everything as JSON, or the workout log as CSV.

**Planned** (see the [Roadmap](#roadmap))

- ⌚ Wearables and HRV
- ☁️ Optional private S3 storage for meal photos
- 📱 Real-device camera, pose, voice, HealthKit, and TestFlight checks on a Mac and iPhone

## Tech stack

| Layer | Tech |
|---|---|
| UI | React 19, TypeScript, Vite |
| 3D | three.js, @react-three/fiber, @react-three/drei |
| 3D model | BodyParts3D meshes, simplified and grouped by muscle region (`scripts/build_model.py`) |
| Hosting (planned) | AWS Amplify |
| AI | Amazon Bedrock (Claude Haiku 5.5 by default, for meal photos) |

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
pnpm test       # catalog, plan, logging, storage and API checks
```

GitHub Actions runs the same tests and a production build on every push and pull request.

The production build registers a service worker and precaches the app shell plus the 3D model, so a later visit can open offline. Apply `migrations/20261230120000_food_items.sql` when the backend is provisioned so edited meal items stay with the meal. Until that column exists, totals still save.

### Run the API (MCP endpoint) locally

The `/api` server (`server/`) holds the MCP endpoint. Deployed, Amplify routes `/api/*` to it and serves the app as static files (`@aws-amplifygen3/adapter-nodejs`, see `amplify.jsonc`). Locally, with the backend running (`aws amplifygen3 local run`):

```bash
AMPLIFY_BACKEND_URL=http://localhost:3001 pnpm dev:api   # http://127.0.0.1:8787/api, proxied by `pnpm dev` at /api
```

### AI food estimates

`POST /api/food/estimate` sends the photo or description to Amazon Bedrock. `POST /api/machine/identify` does the same for a machine photo. Both need a signed-in user, and each account gets 40 photo checks per 24 hours. Photos are not written to disk or object storage. You can keep meal photos on this device from Account → Preferences. Without Bedrock access, the Calories section on Fuel still works and meals can be entered by hand.

Locally, run the API with AWS credentials that allow `bedrock:InvokeModel`:

```bash
AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
  BEDROCK_REGION=eu-central-1 pnpm dev:api
```

Deployed, connect Bedrock to the app once per environment: `aws amplifygen3 integration connect bedrock --name food-ai --env preview`.

| Variable | Default | What it does |
|---|---|---|
| `BEDROCK_REGION` | `AWS_REGION` | Region to call; the Amplify integration sets it |
| `AI_MODEL_ID` | `global.anthropic.claude-haiku-5-5` | Any Bedrock model with image input and tool use. The `global.` profile can process photos in any Region; use `eu.anthropic.claude-haiku-5-5` to keep them in the EU |
| `FOOD_DAILY_LIMIT` | `40` | Estimates per account per 24 hours |
| `GYM_API_URL` | the backend URL | Build-time, iPhone app only: the web app's URL, when `/api` is not on the backend's host |

### Test on your phone with Tailscale

With `aws amplifygen3 local run` (and optionally `dev:api`) running, and Tailscale on both devices:

```bash
pnpm phone                       # production build on port 4173 (about 3 MB; the dev server sends over 45 MB). Re-run after code changes
sudo tailscale serve --bg 4173   # prints https://<machine>.<tailnet>.ts.net, reachable only on your tailnet
sudo tailscale serve reset       # removes all serve config when you're done
```

Open the HTTPS URL, not `http://<ip>:5173`: logging sets and creating tokens need a secure page, and the app only uses the local backend proxy on `.ts.net` addresses.

### iPhone app (Capacitor)

The native app is the same React UI in a Capacitor shell. This Linux machine can generate and sync the Xcode project; installing on a simulator or iPhone needs a Mac with Xcode.

The iPhone app asks you to sign in or create an account before anything else. The first login sets up your name and training goal, then a short tour of Home, Plan, Fuel, Workout, and Profile. After that, only that signed-in account can use the app. The website stays usable without an account.

Keep the local backend running, and keep Tailscale Serve pointing at the Vite server (`pnpm dev` on 5173, or `pnpm phone` on 4173). The iPhone must be on the same tailnet.

```bash
aws amplifygen3 local run          # backend on localhost:3001, plus the Vite server
pnpm ios                           # bundled app; API calls go to https://<machine>.<tailnet>.ts.net
pnpm ios:live                      # WebView loads that Tailscale URL (handy while changing the UI)
```

On the Mac:

```bash
pnpm ios:open                      # or: open ios/App/App.xcodeproj
```

Pick your iPhone in Xcode and press Run. Trust the developer certificate on the phone if iOS asks.

In Xcode, confirm the App target has the HealthKit capability and the `App.entitlements` file. On the phone, check:

- Camera pose counting, with the model loaded from the app rather than the network
- Hold-to-talk voice logging
- Account → Your data → Import from Apple Health, then a weigh-in and End workout writing back to Health
- Camera, microphone, speech, and Health permission prompts

TestFlight still needs your Apple Developer team:

```bash
pnpm ios
APPLE_TEAM_ID=ABCDE12345 pnpm ios:testflight
```

Upload `ios/App/output/export` with Transporter or Xcode Organizer. HealthKit must also be enabled for the `app.gymmaxing.ios` App ID in the Apple Developer portal.

The bundled app is served from `https://localhost` inside the WebView, so sign-in uses token mode against the Tailscale backend. Later, point it at production:

```bash
GYM_BACKEND_URL=https://your-production-host GYM_BACKEND_KEY=hpk_… GYM_API_URL=https://your-app-host pnpm ios
```

Add that production origin, and `https://localhost`, to `trustedOrigins` in `amplify.jsonc` before you ship.

### Android app (Capacitor)

The same React UI in an Android shell, with the same sign-in, first-login tour and backend setup as the iPhone app. It builds on Linux, macOS or Windows with JDK 21 or newer and the Android SDK (`ANDROID_HOME`). The phone needs Android 8 or newer and must be on the same tailnet.

```bash
pnpm android                       # build and sync the bundled app; then open android/ in Android Studio if you like
pnpm android:apk                   # also build android/app/build/outputs/apk/debug/app-debug.apk
pnpm android:run                   # also install and open it on a phone connected with USB debugging
pnpm android:live                  # WebView loads the Tailscale URL (then run it from Android Studio)
```

Set `GYM_BACKEND_URL` and `GYM_BACKEND_KEY` to build against production, as for the iPhone app.

GitHub Actions (`.github/workflows/android.yml`) builds a debug APK for every pull request and push to `main`; download `gymmaxing-debug-apk` from the run. It uses the repository variables `GYM_BACKEND_URL` and `GYM_BACKEND_KEY`. Without them the APK works with accounts turned off.

## Connect your AI assistant

GymMaxing is an [MCP](https://modelcontextprotocol.io) server at `https://<your-app>/api/mcp` (Streamable HTTP).

1. In the app, open **Account → AI assistants** and create a token. It's shown once; only its SHA-256 hash is stored. Revoke it there any time.
2. Add the server to your client. The page shows these with your URL and token filled in:

   **Claude Code**
   ```bash
   claude mcp add --transport http gymmaxing https://<your-app>/api/mcp \
     --header "Authorization: Bearer gmx_…"
   ```

   **Claude Desktop** (`claude_desktop_config.json`, through [`mcp-remote`](https://www.npmjs.com/package/mcp-remote))
   ```json
   {
     "mcpServers": {
       "gymmaxing": {
         "command": "npx",
         "args": ["-y", "mcp-remote", "https://<your-app>/api/mcp", "--header", "Authorization:${AUTH_HEADER}"],
         "env": { "AUTH_HEADER": "Bearer gmx_…" }
       }
     }
   }
   ```

3. Ask things like:
   - "Log today: chest press 3×10 at 40 kg, then butterfly 3×12 at 30."
   - "Here's my routine (`examples/routine.md`). Set it up as my weekly plan." (or the `import_routine` prompt)
   - "Move tomorrow's session to Saturday."
   - "What did I do on lat pulldown last time, and what should I try next?"

| Tool | What it does |
|---|---|
| `list_exercises`, `search_exercises` | The catalog, and fuzzy search over English/Italian names, codes, equipment and muscles |
| `get_week`, `get_plan` | Weekly template and what's planned on each date |
| `set_weekly_plan` | Save the weekly plan (routine import); unknown codes are rejected, nothing half-saved |
| `set_date_session`, `clear_date_session` | Move, add or skip a session on one date |
| `log_sets` | Log sets for a date (`source = 'mcp'`) |
| `get_history`, `get_workout_log` | Recent sessions with a next-weight suggestion; every set in a date range |
| `delete_sets` | Fix mistakes |
| `export_my_data` | Plan, date changes and log as JSON |

Prompts: `import_routine` (routine text → weekly plan, with a confirmation step) and `log_workout`.

**Security.** The token resolves to one user. The server talks to the backend as `service_role` (Gen 3 server code can't act as a user without their session), so every query in `server/data.ts` is pinned to that user's id in one class (`UserData`), and nothing else touches the client. The app itself still uses the user's session and RLS.

## Project structure

```
.
├── data/
│   └── exercises.json      # Exercise catalog: codes, names, equipment, primary/secondary muscles
├── public/
│   ├── logo.svg            # App icon (Hex Rank-Up mark)
│   ├── favicon.ico, apple-touch-icon.png, manifest.webmanifest
│   ├── brand/              # Logo mark, wordmark, PWA icons, social preview image
│   ├── mediapipe/          # On-device pose model; WASM is copied at build time
│   └── model/
│       ├── body.glb        # 3D body, one mesh group per muscle region
│       └── ATTRIBUTION.md  # License for the 3D model
├── scripts/
│   └── build_model.py      # Regenerates body.glb from BodyParts3D STL files
├── src/
│   ├── App.tsx             # Layout, day planner, exercise list, 3D viewer
│   ├── Body.tsx            # Loads the GLB and colors muscle regions by activation
│   ├── muscles.ts          # Muscle-to-region mapping and activation logic
│   ├── plan.ts             # Weekly plan, per-date overrides, date helpers
│   ├── log/                # Workout logging: load types, storage (cloud/local, offline queue), date strip, set logger, export
│   ├── workout/            # Workout mode: machine list, rep counter with autosave, progress, end session
│   ├── food/               # Calorie log on Fuel: meal log, calorie goal, AI estimate client
├── server/                 # /api server: routes (index.ts), meal estimates (food.ts), MCP tools (tools.ts), user-scoped data (data.ts)
├── examples/routine.md     # Sample routine to import through an AI assistant
│   ├── native.ts           # Capacitor status bar, haptics, keep-awake
│   ├── main.tsx            # React entry point
│   └── styles.css
├── capacitor.config.ts     # Native iOS and Android shell
├── ios/                    # Xcode project generated by Capacitor
├── scripts/ios.mjs         # `pnpm ios` build + sync
├── android/                # Gradle project generated by Capacitor
├── scripts/android.mjs     # `pnpm android` build, sync and APK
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

Each exercise also says how its weight is counted, which drives the set logger:

| `load_type` | Machine | You enter | Effective load |
|---|---|---|---|
| `stack` | Pin-selected weight stack, cable | Weight on the pin | as entered |
| `plates_per_side` | Plate-loaded machine, barbell, EZ bar | Plates on one side | 2 × side + `bar_kg` |
| `dumbbell_each` | Dumbbells | One dumbbell | 2 × dumbbell |
| `bodyweight` | Push-ups, dips, crunches | Added weight (0 = none) | added weight |
| `assisted` | Assisted pull-up/dip | Counterweight | negative counterweight |

Optional fields: `step_kg` (chip and +/- step), `min_kg`, `max_kg`, `bar_kg`.

### Rebuilding the 3D model (optional)

You only need this to change how the body is split into regions. It requires Python 3 with `numpy`, `trimesh` and `fast-simplification`, plus the BodyParts3D STL files.

```bash
pip install numpy trimesh fast-simplification
python scripts/build_model.py <cache_dir> public/model/body.glb
```

`cache_dir` must contain `stl/*.stl`, `parts_list_e.txt` and `sel.json`. See the docstring in the script for details.

## Roadmap

- [ ] Deploy on AWS Amplify with a public URL
- [x] User accounts and per-user cloud storage for plans and workout logs
- [x] Workout logging (sets, reps, weight; treadmill time, speed and calories)
- [x] Log workouts and import routines from an AI assistant (MCP server)
- [x] Meal photo → calories and macros (Amazon Bedrock), with manual correction
- [x] Machine photo → exercise identification and muscle map
- [x] Apple Health export upload
- [x] Apple Health read and write from the iPhone app
- [ ] One wearable integration
- [x] Muscle recovery model used by the daily coach
- [x] AI coach for daily session recommendations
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

The static brand files (favicon, PWA icons, social images) use the same Hex Rank-Up mark and Rust & Forged Iron colors as the home-screen icon. The source files are in `public/logo.svg` and `public/brand/*.svg`. The PNG icons are rendered from them, for example `rsvg-convert -w 512 -h 512 public/logo.svg -o public/brand/icon-512.png`. The first launch, and the first sign-in, play a short rank-up animation of this mark.

## Credits and licenses

- **3D anatomy:** `public/model/body.glb` is derived from [BodyParts3D](https://lifesciencedb.jp/bp3d/), © The Database Center for Life Science, licensed under [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). The derived model is shared under the same license. See [`public/model/ATTRIBUTION.md`](public/model/ATTRIBUTION.md).
- **Exercise catalog:** compiled from the equipment at McFit Roma.

## Disclaimer

GymMaxing is a training aid, not medical advice. Check with a qualified professional before starting a new training or nutrition program.
