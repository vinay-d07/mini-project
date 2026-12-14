// Pure YOLOv8-seg pre/post-processing. No browser or onnxruntime imports here,
// so the same code runs in the app and in the Node test script.

export const MODEL_SIZE = 640
const PROTO_SIZE = 160 // mask prototypes are 160x160 (640 / 4)
const NUM_MASK_COEFFS = 32

export interface RGBAImage {
  data: Uint8ClampedArray | Uint8Array // RGBA, 4 bytes per pixel
  width: number
  height: number
}

export interface Letterbox {
  scale: number // original px -> model px
  padX: number
  padY: number
}

export interface DetectionResult {
  detections: Detection[]
  /** Fraction of the photo covered by any pothole (overlaps counted once). */
  coveredRatio: number
}

export interface Detection {
  box: [number, number, number, number] // x1, y1, x2, y2 in original image pixels
  score: number
  areaRatio: number // fraction of the photo covered by this pothole's mask
  /** 160x160 binary mask in letterboxed model space (1 = pothole). */
  mask: Uint8Array
}

/** Resize with preserved aspect ratio into a 640x640 grey-padded CHW float tensor. */
export function preprocess(img: RGBAImage): { input: Float32Array; lb: Letterbox } {
  const scale = Math.min(MODEL_SIZE / img.width, MODEL_SIZE / img.height)
  const newW = Math.round(img.width * scale)
  const newH = Math.round(img.height * scale)
  const padX = Math.floor((MODEL_SIZE - newW) / 2)
  const padY = Math.floor((MODEL_SIZE - newH) / 2)

  const plane = MODEL_SIZE * MODEL_SIZE
  const input = new Float32Array(3 * plane).fill(114 / 255)

  // Nearest-neighbour sampling: simple, fast and good enough for detection.
  for (let y = 0; y < newH; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y / scale))
    for (let x = 0; x < newW; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / scale))
      const s = (sy * img.width + sx) * 4
      const d = (y + padY) * MODEL_SIZE + (x + padX)
      input[d] = img.data[s] / 255
      input[plane + d] = img.data[s + 1] / 255
      input[2 * plane + d] = img.data[s + 2] / 255
    }
  }
  return { input, lb: { scale, padX, padY } }
}

function iou(a: number[], b: number[]): number {
  const x1 = Math.max(a[0], b[0])
  const y1 = Math.max(a[1], b[1])
  const x2 = Math.min(a[2], b[2])
  const y2 = Math.min(a[3], b[3])
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
  return union > 0 ? inter / union : 0
}

/**
 * @param out0 [1, 4+1+32, N] boxes (cx,cy,w,h), class score, mask coefficients
 * @param out1 [1, 32, 160, 160] mask prototypes
 */
export function postprocess(
  out0: Float32Array,
  numAnchors: number,
  out1: Float32Array,
  lb: Letterbox,
  origW: number,
  origH: number,
  confThreshold = 0.35,
  iouThreshold = 0.45,
): DetectionResult {
  // 1. Collect candidates above the confidence threshold.
  const cands: { box: number[]; score: number; idx: number }[] = []
  for (let i = 0; i < numAnchors; i++) {
    const score = out0[4 * numAnchors + i]
    if (score < confThreshold) continue
    const cx = out0[i]
    const cy = out0[numAnchors + i]
    const w = out0[2 * numAnchors + i]
    const h = out0[3 * numAnchors + i]
    cands.push({ box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], score, idx: i })
  }

  // 2. Non-max suppression (model space).
  cands.sort((a, b) => b.score - a.score)
  const kept: typeof cands = []
  for (const c of cands) {
    if (kept.every((k) => iou(k.box, c.box) < iouThreshold)) kept.push(c)
  }

  // 3. Build each mask: sigmoid(coeffs · prototypes), cropped to the box.
  const protoPlane = PROTO_SIZE * PROTO_SIZE
  const ratio = MODEL_SIZE / PROTO_SIZE
  // Each proto pixel covers (ratio/scale)^2 original pixels.
  const origPxPerProto = (ratio / lb.scale) ** 2

  const union = new Uint8Array(protoPlane)
  const detections = kept.map(({ box, score, idx }): Detection => {
    const coeffs = new Float32Array(NUM_MASK_COEFFS)
    for (let k = 0; k < NUM_MASK_COEFFS; k++) coeffs[k] = out0[(5 + k) * numAnchors + idx]

    const mx1 = Math.max(0, Math.floor(box[0] / ratio))
    const my1 = Math.max(0, Math.floor(box[1] / ratio))
    const mx2 = Math.min(PROTO_SIZE, Math.ceil(box[2] / ratio))
    const my2 = Math.min(PROTO_SIZE, Math.ceil(box[3] / ratio))

    const mask = new Uint8Array(protoPlane)
    let count = 0
    for (let y = my1; y < my2; y++) {
      for (let x = mx1; x < mx2; x++) {
        const p = y * PROTO_SIZE + x
        let v = 0
        for (let k = 0; k < NUM_MASK_COEFFS; k++) v += coeffs[k] * out1[k * protoPlane + p]
        // sigmoid(v) > 0.5  <=>  v > 0
        if (v > 0) {
          mask[p] = 1
          union[p] = 1
          count++
        }
      }
    }

    const toOrig = (v: number, pad: number, max: number) =>
      Math.min(max, Math.max(0, (v - pad) / lb.scale))
    return {
      box: [
        toOrig(box[0], lb.padX, origW),
        toOrig(box[1], lb.padY, origH),
        toOrig(box[2], lb.padX, origW),
        toOrig(box[3], lb.padY, origH),
      ],
      score,
      areaRatio: Math.min(1, (count * origPxPerProto) / (origW * origH)),
      mask,
    }
  })

  let unionCount = 0
  for (let i = 0; i < protoPlane; i++) unionCount += union[i]
  return {
    detections,
    coveredRatio: Math.min(1, (unionCount * origPxPerProto) / (origW * origH)),
  }
}
