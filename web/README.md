# Pothole Reporter, Bengaluru (web app)

A phone-first web app (PWA). Open it to a live map of active potholes in Bengaluru, tap the
camera button, snap a pothole, and the app detects it on your phone, rates its severity, tags
the GPS location, works out the ward and city corporation, and shows who is responsible for
the road.

## Pages
| URL | Page | Pattern |
|---|---|---|
| `#/` | Full-screen map of active potholes, summary, legend, camera button. Tap a pin for a preview. | Dashboard / Overview |
| `#/capture` | Full-screen camera with live pothole outlines → review → submit | Form (wizard) |
| `#/reports` | Search, filters (status, severity, corporation), sortable table, pagination | List / Index |
| `#/reports/<id>` | Photo, assessment, location map with ward outline; **Who's responsible** tab; *Still there* / *Mark fixed* | Detail / Record |

## Run
```bash
npm install
npm run dev                          # http://localhost:5173
npm run build && npm run preview     # production build with offline support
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
2. In **SQL Editor**, run `../supabase/migrations/001_potholes.sql`.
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
