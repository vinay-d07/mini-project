# Pothole Reporter (Bengaluru): Architecture

A college mini project inspired by Gaurav Sen's "Pothole Reporter". Everything runs on free tiers.

## Decisions
| Area | Choice | Why |
|---|---|---|
| App type | PWA (React + Vite + TypeScript) | One codebase for Android and iPhone; camera and GPS work in the browser; installable |
| Detection | YOLOv8n pothole **segmentation** model → ONNX → `onnxruntime-web`, running on the phone | Free, unlimited, works offline. Segmentation masks give the pothole's area, which feeds severity |
| Backend + DB | Supabase free tier (Postgres + PostGIS, Storage, Auth) | Spatial queries ("which ward / road is this point on?"), photo storage, no server to run |
| Map | Leaflet + OpenStreetMap tiles | Free, no API key |
| Address lookup | Nominatim (OSM) reverse geocoding | Free. Max 1 request per second, which is fine for a demo |
| Complaint | Prefilled email (`mailto:`) + downloadable PDF + link to BBMP Sahaaya | No paid email service. The user reviews before sending, like the original |
| Hosting | Vercel or Netlify (free) | HTTPS is required for camera and GPS access |

## Flow
```
Phone (PWA)
  1. Capture photo + GPS
  2. YOLO (onnxruntime-web) → boxes + masks + confidence
  3. Severity = f(mask area % of frame, number of potholes, confidence)
  4. Upload photo + report ───────────────► Supabase
                                              ├─ Storage: photos
                                              ├─ potholes table (PostGIS point)
                                              └─ RPC find_responsible(lat,lng)
                                                   ├─ ward polygon  (ST_Contains)
                                                   ├─ nearest road  (ST_DWithin on road segments)
                                                   └─ contracts / ward engineer for that ward+road
  5. Show "Responsible: <contractor / AEE, ward, zone>"
  6. Generate complaint → mailto + PDF
Map page: all active potholes (Leaflet), filter by severity, upvote "still there", mark fixed
```

## Two apps (spec 04)
- Citizen app: `web/src`, port 5173, PWA.
- Admin app (repair desk): `web/admin`, port 3001, own Vite config (`vite.admin.config.ts`), no service worker,
  no detector. It imports shared code from `web/src/lib` and `web/src/components`.
- Officials create accounts themselves (Supabase Auth email + password); a trigger on `auth.users`
  (`003_admin_accounts.sql`) adds each new account to `officials`.

## Repair desk (spec 03)
Officials sign in, see a priority-ranked queue, and log work. Each action is a row in
`work_updates` (public), written only through `submit_work_update()`, which checks the caller is in `officials`.
Statuses: active → in_progress → fixed, or rejected; reopened → active.

## Data model (Postgres)
- `potholes`: id, location `geography(Point)`, photo_url, severity (low/medium/high), score, confidence, status (active/fixed), ward_id, road_name, upvotes, created_at
- `wards`: id, name, zone, boundary `geography(MultiPolygon)`, engineer_name, engineer_email, office_phone
- `road_contracts`: id, ward_id, road_name, contractor, work_order_no, amount, completion_date, defect_liability_until
- `officials`: user_id (auth.users), name, department
- `work_updates`: id, pothole_id, action (in_progress/fixed/rejected/reopened/note), note, officer, department, cost_inr, photo_path, by_official, created_at
- `complaints`: id, pothole_id, recipient, body, created_at

Duplicate check: a new report within 15 m of an active pothole counts as an upvote on that pothole, not a new record.

## Severity (no extra model)
`score = 0.6·area_ratio_norm + 0.25·count_norm + 0.15·confidence` → low < 0.33 ≤ medium < 0.66 ≤ high.
Optional: the user taps a reference object to estimate real size (a later stretch goal).

## Data sources to collect (not yet checked, do this first)
- BBMP ward boundaries GeoJSON: opencity.in / DataMeet
- BBMP works and contract data: opencity.in BBMP datasets, BBMP e-procurement (Karnataka KPPP) tender listings
- Ward engineer contacts: BBMP website, ward pages
- Fallback when no contract matches: show the ward's Assistant Executive Engineer + BBMP Sahaaya helpline

## Model
- Start from a public pretrained YOLOv8n pothole-segmentation model (e.g. on Hugging Face), check its license, export it to ONNX (~7 MB).
- Optional: fine-tune on Indian road images in Google Colab (free GPU).

## Folder layout (planned)
```
/web        React PWA (camera, detection, map, complaint)
/web/public/model/pothole-seg.onnx
/supabase   SQL migrations, RPC functions, seed scripts
/data       ward GeoJSON, contracts CSV + import script
```

## Build order
1. PWA shell + camera + GPS + in-browser YOLO detection + severity
2. Supabase schema, upload, map of active potholes
3. Load ward/contract data + `find_responsible` RPC
4. Complaint generation (mailto + PDF)
5. Polish: dedupe, upvotes, mark fixed, offline queue
