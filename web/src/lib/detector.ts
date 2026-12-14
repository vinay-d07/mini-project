// Browser wrapper: loads the ONNX model with onnxruntime-web (WebAssembly) and
// turns a photo File into detections + severity.
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import { MODEL_SIZE, postprocess, preprocess, type DetectionResult, type Letterbox } from './yolo.ts'
import { computeSeverity, type Severity } from './severity.ts'

// Serve the WebAssembly runtime from our own build (works offline, no CDN).
ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl }

const MODEL_URL = '/model/pothole-seg.onnx'
const MAX_PHOTO_SIDE = 1280 // downscale big camera photos: faster and smaller uploads

let sessionPromise: Promise<ort.InferenceSession> | null = null

export function loadModel(): Promise<ort.InferenceSession> {
  sessionPromise ??= ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] })
  return sessionPromise
}

export interface AnalysedPhoto {
  canvas: HTMLCanvasElement // the (downscaled) photo
  result: DetectionResult
  severity: Severity
  letterbox: Letterbox
  ms: number
}

// One inference at a time: live camera frames and the final photo share a session.
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn)
  queue = next.catch(() => undefined)
  return next
}

async function runModel(img: ImageData) {
  const session = await loadModel()
  return serial(async () => {
    const t = performance.now()
    const { input, lb } = preprocess(img)
    const out = await session.run({
      images: new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE]),
    })
    const o0 = out.output0
    const result = postprocess(
      o0.data as Float32Array,
      o0.dims[2],
      out.output1.data as Float32Array,
      lb,
      img.width,
      img.height,
    )
    return { result, lb, ms: Math.round(performance.now() - t) }
  })
}

function scaledCanvas(src: CanvasImageSource, w: number, h: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d')!.drawImage(src, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  // imageOrientation fixes sideways phone photos (EXIF rotation).
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const canvas = scaledCanvas(bmp, bmp.width, bmp.height, MAX_PHOTO_SIDE)
  bmp.close()
  return canvas
}

export async function analyseCanvas(canvas: HTMLCanvasElement): Promise<AnalysedPhoto> {
  const img = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const { result, lb, ms } = await runModel(img)
  return { canvas, result, severity: computeSeverity(result), letterbox: lb, ms }
}

export async function analysePhoto(file: File): Promise<AnalysedPhoto> {
  return analyseCanvas(await fileToCanvas(file))
}

/** Grab the current camera frame as a photo (full resolution, capped at 1280 px). */
export function captureFrame(video: HTMLVideoElement): HTMLCanvasElement {
  return scaledCanvas(video, video.videoWidth, video.videoHeight, MAX_PHOTO_SIDE)
}

/** Fast detection on a small copy of the live frame, for the viewfinder overlay. */
export async function detectLive(video: HTMLVideoElement) {
  const frame = scaledCanvas(video, video.videoWidth, video.videoHeight, MODEL_SIZE)
  const img = frame.getContext('2d')!.getImageData(0, 0, frame.width, frame.height)
  const { result } = await runModel(img)
  return { result, width: frame.width, height: frame.height }
}

/** Draws the photo with red pothole outlines (masks) and boxes onto `target`. */
export function drawOverlay(target: HTMLCanvasElement, a: AnalysedPhoto) {
  const { canvas, result, letterbox: lb } = a
  target.width = canvas.width
  target.height = canvas.height
  const ctx = target.getContext('2d')!
  ctx.drawImage(canvas, 0, 0)

  // Paint all masks onto one 160x160 layer, then stretch it over the photo.
  const P = 160
  const layer = new ImageData(P, P)
  for (const d of result.detections) {
    for (let i = 0; i < d.mask.length; i++) {
      if (d.mask[i]) {
        layer.data.set([239, 68, 68, 120], i * 4)
      }
    }
  }
  const off = document.createElement('canvas')
  off.width = P
  off.height = P
  off.getContext('2d')!.putImageData(layer, 0, 0)
  const r = P / MODEL_SIZE // model px -> proto px
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(
    off,
    lb.padX * r,
    lb.padY * r,
    canvas.width * lb.scale * r,
    canvas.height * lb.scale * r,
    0,
    0,
    canvas.width,
    canvas.height,
  )

  const lw = Math.max(2, canvas.width / 300)
  ctx.lineWidth = lw
  ctx.font = `600 ${Math.max(14, canvas.width / 40)}px system-ui, sans-serif`
  for (const d of result.detections) {
    const [x1, y1, x2, y2] = d.box
    ctx.strokeStyle = '#ef4444'
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1)
    const label = `pothole ${Math.round(d.score * 100)}%`
    const tw = ctx.measureText(label).width
    const th = parseInt(ctx.font.split(' ')[1]) * 1.3
    const ly = y1 > th ? y1 - th : y1
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(x1 - lw / 2, ly, tw + 12, th)
    ctx.fillStyle = '#fff'
    ctx.fillText(label, x1 + 6, ly + th * 0.78)
  }
}
