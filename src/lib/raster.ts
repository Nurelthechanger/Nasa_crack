/** Fetch a PNG/JPEG and decode its exact RGBA pixels (no colour management). */
import { HttpError, untilSilent, withRetry } from '../data/queue';

export interface Raster {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export async function fetchRaster(url: string, opts: { signal?: AbortSignal; retries?: number; silenceMs?: number } = {}): Promise<Raster> {
  const blob = await withRetry(
    () =>
      untilSilent(
        async (signal) => {
          const r = await fetch(url, { signal });
          if (!r.ok) throw new HttpError(r.status, '', `HTTP ${r.status}`);
          return r.blob();
        },
        { signal: opts.signal, ms: opts.silenceMs },
      ),
    { retries: opts.retries ?? 3, baseDelayMs: 600, signal: opts.signal },
  );
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' })!;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { data: img.data, width: img.width, height: img.height };
}
