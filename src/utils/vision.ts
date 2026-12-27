import type { TargetColorKey } from '../../shared/types.ts';
import { TARGET_COLOR_OPTIONS } from '../../shared/weapons.ts';

export interface VisionDetectionResult {
  matchedColor: TargetColorKey | null;
  confidence: number; // 0..1
  motionScore: number; // 0..1
  isHeadZone: boolean;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 0.0001) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return [h, s, v];
}

function hueInRanges(h: number, ranges: Array<[number, number]>): boolean {
  return ranges.some(([minH, maxH]) => h >= minH && h <= maxH);
}

/**
 * Lightweight on-device computer vision analyzer sampling the center reticle ROI
 * of the live camera feed. Detects enemy color-tag vests/cards and motion contrast
 * at 30-60 FPS with zero network or external ML model downloads.
 */
export class ReticleVisionScanner {
  private prevLuma: Float32Array | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private sampleSize = 64;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.sampleSize;
    this.canvas.height = this.sampleSize;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  public analyze(video: HTMLVideoElement, enemyColors: TargetColorKey[]): VisionDetectionResult {
    if (!this.ctx || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return { matchedColor: null, confidence: 0, motionScore: 0, isHeadZone: false };
    }

    // Crop central 28% square around crosshair
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const cropDim = Math.round(Math.min(vw, vh) * 0.28);
    const sx = Math.round((vw - cropDim) / 2);
    const sy = Math.round((vh - cropDim) / 2);

    this.ctx.drawImage(video, sx, sy, cropDim, cropDim, 0, 0, this.sampleSize, this.sampleSize);
    const image = this.ctx.getImageData(0, 0, this.sampleSize, this.sampleSize);
    const data = image.data;
    const totalPixels = this.sampleSize * this.sampleSize;

    const counts: Record<TargetColorKey, number> = { red: 0, blue: 0, green: 0, amber: 0 };
    const upperCounts: Record<TargetColorKey, number> = { red: 0, blue: 0, green: 0, amber: 0 };

    const currLuma = new Float32Array(totalPixels);
    let motionAccum = 0;

    for (let i = 0; i < totalPixels; i += 1) {
      const idx = i * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      currLuma[i] = luma;
      if (this.prevLuma) {
        motionAccum += Math.abs(luma - this.prevLuma[i]);
      }

      const [h, s, v] = rgbToHsv(r, g, b);
      const row = Math.floor(i / this.sampleSize);
      const isUpper = row < this.sampleSize * 0.42;

      for (const colorKey of enemyColors) {
        const cfg = TARGET_COLOR_OPTIONS[colorKey];
        if (s >= cfg.minSat && v >= cfg.minVal && hueInRanges(h, cfg.hueRanges)) {
          counts[colorKey] += 1;
          if (isUpper) upperCounts[colorKey] += 1;
        }
      }
    }

    this.prevLuma = currLuma;
    const motionScore = Math.min(1, motionAccum / totalPixels / 28);

    let bestColor: TargetColorKey | null = null;
    let bestCount = 0;
    for (const colorKey of enemyColors) {
      if (counts[colorKey] > bestCount) {
        bestCount = counts[colorKey];
        bestColor = colorKey;
      }
    }

    const ratio = bestCount / totalPixels;
    const confidence = Math.min(1, ratio / 0.18);
    const isHeadZone = bestColor !== null && upperCounts[bestColor] > counts[bestColor] * 0.58;

    return {
      matchedColor: confidence >= 0.34 ? bestColor : null,
      confidence,
      motionScore,
      isHeadZone,
    };
  }
}
