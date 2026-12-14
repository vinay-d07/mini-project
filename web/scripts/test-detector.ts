// Runs the pothole model on JPEG files in Node, using the same yolo.ts / severity.ts as the app.
// Usage: node scripts/test-detector.ts <image.jpg> [...more]
import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-node'
import jpeg from 'jpeg-js'
import { MODEL_SIZE, preprocess, postprocess, type RGBAImage } from '../src/lib/yolo.ts'
import { computeSeverity } from '../src/lib/severity.ts'

const session = await ort.InferenceSession.create('public/model/pothole-seg.onnx')

async function run(name: string, img: RGBAImage) {
  const { input, lb } = preprocess(img)
  const t = Date.now()
  const out = await session.run({ images: new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE]) })
  const o0 = out.output0
  const res = postprocess(o0.data as Float32Array, o0.dims[2], out.output1.data as Float32Array, lb, img.width, img.height, Number(process.env.CONF ?? 0.35))
  const sev = computeSeverity(res)
  const dets = res.detections
  console.log(`${name.slice(0, 30).padEnd(30)} ${img.width}x${img.height} ${Date.now() - t}ms  potholes=${dets.length}`,
    `severity=${sev.level} score=${sev.score.toFixed(2)} area=${sev.totalAreaPct.toFixed(1)}%`,
    dets.map((d) => `[${d.box.map(Math.round).join(',')} ${d.score.toFixed(2)}]`).join(' '))
}

for (const f of process.argv.slice(2)) {
  const img = jpeg.decode(readFileSync(f), { useTArray: true })
  await run(f.split(/[\\/]/).pop()!, img)
}
// Negative control: a flat grey "road" with no potholes should give 0 detections.
const w = 800, h = 600
await run('flat-grey (negative control)', { data: new Uint8Array(w * h * 4).fill(128), width: w, height: h })
