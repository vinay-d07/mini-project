# Pothole Reporter, Bengaluru (two web apps)

| App | For | Dev URL | Code |
|---|---|---|---|
| **Citizen app** (PWA) | anyone: snap and report potholes, see the map | http://localhost:5173 | `src/` |
| **Admin app** (repair desk) | government officials: sign in, rank, log repairs | http://localhost:3001 | `admin/` (+ shared `src/lib`, `src/components`) |

Both live in this one project (one `npm install`). They share the data layer, map and design,
and talk to the same Supabase database.

A phone-first web app (PWA). Open it to a live map of active potholes in Bengaluru, tap the
camera button, snap a pothole, and the app detects it on your phone, rates its severity, tags
the GPS location, works out the ward and city corporation, and shows who is responsible for
the road.

## Pages
| URL | Page | Pattern |
|---|---|---|
| `#/` | Full-screen map of open potholes as pins coloured and lettered by severity (H/M/L/?, spanner badge = repair in progress). The legend doubles as a filter. Tap a pin for a preview. | Dashboard / Overview |
| `#/capture` | Full-screen camera with live pothole outlines → review → submit | Form (wizard) |
| `#/reports` | Search, filters (status, severity, corporation), sortable table, pagination | List / Index |
| `#/reports/<id>` | Photo (before/after once repaired), assessment, **repair history**, location map with ward outline; **Who's responsible** tab; *Still there* / *Mark fixed* / *Not fixed? Reopen* | Detail / Record |

## Admin app pages (http://localhost:3001)
| URL | Page |
|---|---|
| sign-in screen | **Sign in** or **Create account** (email + password, plus name/designation and department) |
| `#/queue` | KPIs, work queue ranked by priority, status tabs, search, corporation filter, CSV export |
| `#/map` | The same queue as severity pins on a map; tap a pin to update it |
| `#/hotspots` | Wards ranked by open potholes, with fix rate and median days to fix |
| `#/<tab>/<id>` | Slide-over to log work: start repair, mark repaired (after photo, cost), reject with a reason, reopen, add a note |

## Repair desk (officials)
- **Priority** = severity (high 50, medium 30, low 15, unverified 5) + 5 per extra confirmation (max 25) + 1 per day waiting (max 25). Urgent ≥ 70, High ≥ 45.
- Every update is public: it appears in the report's repair history, and the after photo is shown next to the original.
- Statuses: *Reported* → *Repair in progress* → *Fixed*, or *Rejected* (not a pothole / duplicate). Citizens can reopen a fixed pothole.
- **Accounts:** officials create their own account in the admin app with email + password.
  - Supabase: free Supabase Auth. Migration `003_admin_accounts.sql` turns each new account into an official.
    In Supabase → Authentication → Sign In / Providers → Email, turn **Confirm email** off for the demo (the free
    mailer sends only a few emails an hour), and turn **Allow new users to sign up** off once everyone has an account.
  - Demo mode: accounts are kept in the browser (password stored as a SHA-256 hash). The admin app runs on a
    different port, so in demo mode it has its own reports; use **Add 4 demo reports** there.

## Fast loading
- Only the map page is in the first download (~120 KB gzipped). The other pages, the Supabase library and the
  detector load on demand.
- The 28 MB detector (runtime + model) is no longer downloaded on every first visit. It loads when the user
  reaches for the camera button, or in the background on a fast connection without Data Saver.
- The service worker caches map tiles, photos and the model after first use. In Supabase mode the last list of
  reports is kept on the device, so pins appear instantly while fresh data loads.

## Run
```bash
npm install
npm run dev                          # citizen app  http://localhost:5173
npm run dev:admin                    # admin app    http://localhost:3001   (run both in two terminals)
npm run build && npm run preview     # citizen production build (dist/) with offline support
npm run build:admin && npm run preview:admin   # admin production build (dist-admin/)
npm run test:detector -- photo.jpg   # run the pothole model in Node on any JPEG
```
The camera and GPS need HTTPS (or localhost). To try it on a phone, deploy to Vercel or Netlify (free).

## Who's responsible: how it's worked out
1. **Ward and corporation**: the GPS point is matched to the 369-ward Greater Bengaluru Authority
   map (Nov 2025) in the browser. That gives the ward, zone, city corporation and assembly constituency.
2. **Road authority**: OpenStreetMap (via Nominatim) gives the road name and highway number.
   NH roads point to **NHAI** (helpline 1033), SH roads to **Karnataka PWD**, and other roads to the **city corporation** (GBA helpline 1533).
   This is an inference. The app says so, because some highway stretches have been handed over to the city.
3. **Contractor**: not shown yet. BBMP work orders on OpenCity use the old 225-ward numbering, and
   naming the wrong firm is worse than naming none.

## Storage: demo mode or Supabase
With no settings, reports are saved in this browser (IndexedDB). An empty map offers **Add 4 demo reports**.

To share reports between everyone (free):
1. Create a project at supabase.com.
2. In **SQL Editor**, run `../supabase/migrations/001_potholes.sql`, then `002_repair_desk.sql`, then `003_admin_accounts.sql`.
3. Copy `.env.example` to `.env.local` and fill in the project URL and the **publishable key**
   (`sb_publishable_…`, from Project Settings → API Keys).
4. Restart `npm run dev`.

**Never put a secret key (`sb_secret_…`) in any `.env` file.** Every `VITE_` variable is copied
into the public JavaScript, and a secret key bypasses all database security. The build refuses to run if it finds one.

## Detection
- `src/lib/yolo.ts`: preprocessing and postprocessing (letterbox, NMS, masks). Shared by the app and the Node test.
- `src/lib/severity.ts`: score = 0.6 × share of photo covered (max at 25%) + 0.25 × number of potholes (max at 5) + 0.15 × confidence.
- `src/lib/detector.ts`: onnxruntime-web (WebAssembly). Live camera frames and the final photo share one queued session.

## Data and credits
- Pothole model: `keremberke/yolov8n-pothole-segmentation` (Ultralytics YOLOv8, AGPL-3.0), ONNX export
  `seanjudelyons/yolov8n-pothole-segmentation-onnx`. Training data: Roboflow pothole dataset, CC BY 4.0.
- Ward map: Greater Bengaluru Authority, 369 wards, notified Nov 2025, from OpenCity via
  bharatlas.com (CC0). Simplified with mapshaper to 15% of vertices (`public/data/gba-wards.geojson`).
  It matched the original ward for 397 of 400 random test points; the 3 misses were on ward borders.
- Maps, road names and highway numbers: © OpenStreetMap contributors (ODbL).
- Helplines: GBA 1533 (GBA's official posts), NHAI 1033.

## Note on Windows
`package.json` overrides `rollup` with `@rollup/wasm-node`, because Windows Application Control
blocks Rollup's native binary, which the PWA plugin uses.

## Deploying the two apps
Deploy `dist/` and `dist-admin/` as two free sites (e.g. two Vercel or Netlify projects from the same repo:
build commands `npm run build` and `npm run build:admin`). Set `VITE_CLIENT_URL` and `VITE_ADMIN_URL` in both
so the "Officials" and "Citizen app" links point at each other.
