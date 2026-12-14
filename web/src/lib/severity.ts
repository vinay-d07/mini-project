import type { DetectionResult } from './yolo.ts'

export type SeverityLevel = 'none' | 'low' | 'medium' | 'high'

export interface Severity {
  level: SeverityLevel
  score: number // 0..1
  potholeCount: number
  totalAreaPct: number // % of the photo covered by potholes
  confidence: number // best detection confidence
}

/**
 * Heuristic severity score (no extra model):
 *   0.6 * how much of the photo is pothole (25% of the frame or more = max)
 * + 0.25 * how many potholes (5 or more = max)
 * + 0.15 * how sure the model is
 *
 * Limitation: area depends on how close the photo was taken. The app asks
 * users to shoot from standing height, which keeps photos comparable.
 */
export function computeSeverity({ detections: dets, coveredRatio }: DetectionResult): Severity {
  if (dets.length === 0) {
    return { level: 'none', score: 0, potholeCount: 0, totalAreaPct: 0, confidence: 0 }
  }
  const totalArea = coveredRatio
  const confidence = Math.max(...dets.map((d) => d.score))

  const areaNorm = Math.min(totalArea / 0.25, 1)
  const countNorm = Math.min(dets.length / 5, 1)
  // Rounded to 2 decimals so the label always matches the "score /100" shown.
  const score = Math.round((0.6 * areaNorm + 0.25 * countNorm + 0.15 * confidence) * 100) / 100

  const level: SeverityLevel = score < 0.33 ? 'low' : score < 0.66 ? 'medium' : 'high'
  return {
    level,
    score,
    potholeCount: dets.length,
    totalAreaPct: totalArea * 100,
    confidence,
  }
}
