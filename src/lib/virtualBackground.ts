import type { VirtualBgMode } from '../types';

export interface BuiltinVirtualBg {
  id: Exclude<VirtualBgMode, 'none' | 'blur' | 'custom'>;
  label: string;
  gradientTop: string;
  gradientBottom: string;
}

export const BUILTIN_VIRTUAL_BACKGROUNDS: BuiltinVirtualBg[] = [
  {
    id: 'cinema',
    label: 'Velvet Cinema',
    gradientTop: '#2B162E',
    gradientBottom: '#14101A',
  },
  {
    id: 'lounge',
    label: 'Amber Screening',
    gradientTop: '#4A2B22',
    gradientBottom: '#1A1120',
  },
  {
    id: 'neon',
    label: 'Neon Projector',
    gradientTop: '#31194A',
    gradientBottom: '#2A1424',
  },
];

interface LoadedSegmenter {
  segmentForVideo: (
    video: HTMLVideoElement,
    timestampMs: number
  ) => { categoryMask?: { getAsFloat32Array?: () => Float32Array; width: number; height: number } } | null;
  close?: () => void;
}

let cachedSegmenterPromise: Promise<LoadedSegmenter | null> | null = null;

async function getLazySelfieSegmenter(): Promise<LoadedSegmenter | null> {
  if (!cachedSegmenterPromise) {
    cachedSegmenterPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm'
        );
        const segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: true,
        });
        return segmenter as unknown as LoadedSegmenter;
      } catch {
        return null;
      }
    })();
  }
  return cachedSegmenterPromise;
}

/**
 * Renders a video preview onto a canvas with blur, built-in cinema backdrop, or custom uploaded image.
 * Lazy-loads MediaPipe Selfie Segmentation on demand and gracefully falls back if offline.
 */
export function startVirtualBgLoop(
  videoEl: HTMLVideoElement,
  canvasEl: HTMLCanvasElement,
  getMode: () => { mode: VirtualBgMode; customUrl?: string }
): () => void {
  let active = true;
  let rafId = 0;
  let customImg: HTMLImageElement | null = null;
  let loadedCustomUrl = '';
  let segmenter: LoadedSegmenter | null = null;
  const offscreen = document.createElement('canvas');

  void getLazySelfieSegmenter().then((seg) => {
    if (active) segmenter = seg;
  });

  const drawFrame = () => {
    if (!active) return;
    const { mode, customUrl } = getMode();
    const ctx = canvasEl.getContext('2d');
    if (ctx && videoEl.readyState >= 2) {
      const w = canvasEl.width;
      const h = canvasEl.height;

      if (mode === 'custom' && customUrl && customUrl !== loadedCustomUrl) {
        loadedCustomUrl = customUrl;
        const img = new Image();
        img.src = customUrl;
        img.onload = () => {
          customImg = img;
        };
      }

      if (mode === 'none') {
        ctx.filter = 'none';
        ctx.drawImage(videoEl, 0, 0, w, h);
      } else if (mode === 'blur') {
        // Draw blurred full frame, then draw sharper center vignette
        ctx.save();
        ctx.filter = 'blur(14px)';
        ctx.drawImage(videoEl, 0, 0, w, h);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.54, w * 0.28, h * 0.42, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(videoEl, 0, 0, w, h);
        ctx.restore();
      } else {
        // Draw cinema gradient or custom image backdrop
        const preset = BUILTIN_VIRTUAL_BACKGROUNDS.find((b) => b.id === mode);
        if (mode === 'custom' && customImg) {
          ctx.drawImage(customImg, 0, 0, w, h);
        } else {
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, preset?.gradientTop || '#2B162E');
          grad.addColorStop(1, preset?.gradientBottom || '#14101A');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }

        // If MediaPipe segmenter is ready, composite person mask cleanly; otherwise portrait vignette cutout
        let usedMask = false;
        if (segmenter) {
          try {
            const res = segmenter.segmentForVideo(videoEl, performance.now());
            const mask = res?.categoryMask;
            const arr = mask?.getAsFloat32Array?.();
            if (mask && arr) {
              offscreen.width = w;
              offscreen.height = h;
              const octx = offscreen.getContext('2d');
              if (octx) {
                octx.drawImage(videoEl, 0, 0, w, h);
                const imgData = octx.getImageData(0, 0, w, h);
                const data = imgData.data;
                const mw = mask.width;
                const mh = mask.height;
                for (let y = 0; y < h; y++) {
                  const my = Math.floor((y / h) * mh);
                  for (let x = 0; x < w; x++) {
                    const mx = Math.floor((x / w) * mw);
                    const cat = arr[my * mw + mx];
                    if (cat === 0) {
                      // background pixel in selfie segmenter
                      data[(y * w + x) * 4 + 3] = 0;
                    }
                  }
                }
                octx.putImageData(imgData, 0, 0);
                ctx.drawImage(offscreen, 0, 0, w, h);
                usedMask = true;
              }
            }
          } catch {
            usedMask = false;
          }
        }

        if (!usedMask) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(w / 2, h * 0.56, w * 0.29, h * 0.42, 0, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(videoEl, 0, 0, w, h);
          ctx.restore();
        }
      }
    }
    rafId = window.requestAnimationFrame(drawFrame);
  };

  rafId = window.requestAnimationFrame(drawFrame);
  return () => {
    active = false;
    window.cancelAnimationFrame(rafId);
  };
}
