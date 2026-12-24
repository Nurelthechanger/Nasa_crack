/**
 * A magnifier for the time-series chart. It rests in a slot above the chart;
 * once taken out it can be dragged (or driven with the arrow keys) and shows
 * five years at a time, redrawn from the data.
 *
 * Positions are written straight to the DOM as transforms: React re-renders
 * only when the year under the lens changes. There is no idle animation loop.
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref, type RefObject } from 'react';
import type { ChartModel } from '../analysis/model';
import type { ChartToggles } from '../../state/store';
import { useT } from '../../content/i18n';
import { fmt, fmtSigned, withUnits } from '../../lib/format';
import { reducedMotion, weakDevice } from '../../lib/device';
import { drawLens, readPalette } from './content';
import { decimalYear, HALF_SPAN, readYear } from './lens';
import type { LensRenderer } from './gl';

/** What the chart tells the magnifier about its geometry (px inside the chart box). */
export interface ChartApi {
  msAt(x: number): number | null;
  xAt(ms: number): number | null;
  plot(): { left: number; right: number; top: number; height: number };
  hideTip(): void;
}

export interface LoupeHandle {
  /** Start dragging straight out of the slot. */
  grab(e: ReactPointerEvent): void;
  /** Slot hovered or focused: the resting magnifier perks up. */
  peek(on: boolean): void;
}

export interface LoupeProps {
  ref?: Ref<LoupeHandle>;
  out: boolean;
  onPutAway: () => void;
  /** First frame is on screen (the placeholder icon can go). */
  onDrawn: () => void;
  model: ChartModel;
  show: ChartToggles;
  units: string;
  decimals: number;
  theme: 'dark' | 'light';
  api: RefObject<ChartApi | null>;
  /** Positioning parent of everything the magnifier draws. */
  host: RefObject<HTMLElement | null>;
  chartBox: RefObject<HTMLElement | null>;
  slot: RefObject<HTMLElement | null>;
}

const BOX = 3.6; // canvas side, in lens radii
const CENTRE_Y = 1.4; // lens centre from the canvas top, in lens radii
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const msOfYear = (y: number) => {
  const whole = Math.floor(y);
  const a = Date.UTC(whole, 0, 1);
  return a + (y - whole) * (Date.UTC(whole + 1, 0, 1) - a);
};

interface Pose {
  x: number;
  y: number;
  s: number;
  rx: number;
  ry: number;
  lift: number;
  angle: number;
  lx: number;
  ly: number;
}
const KEYS: (keyof Pose)[] = ['x', 'y', 's', 'rx', 'ry', 'lift', 'angle', 'lx', 'ly'];
const zero = (): Pose => ({ x: 0, y: 0, s: 0.2, rx: 0, ry: 0, lift: 0, angle: Math.PI / 4, lx: -0.55, ly: -0.7 });

export default function Loupe(props: LoupeProps) {
  const t = useT();
  const { out } = props;
  const body = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const hitLens = useRef<HTMLDivElement>(null);
  const hitHandle = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const [year, setYear] = useState<number | null>(null);
  const engine = useRef<{ wake(): void; refresh(): void; layout(): void; grab(e: ReactPointerEvent, fromSlot: boolean): void; peek(on: boolean): void; stepTo(y: number): void; year(): number } | null>(null);

  useImperativeHandle(props.ref, () => ({ grab: (e) => engine.current?.grab(e, true), peek: (on) => engine.current?.peek(on) }), []);

  useEffect(() => {
    const root = body.current!;
    const reduce = reducedMotion();
    const picture = document.createElement('canvas');
    const stage = document.createElement('canvas');
    let gl: LensRenderer | null = null;
    let flat: { lens: HTMLDivElement; handle: HTMLDivElement } | null = null;
    let disposed = false;
    let pal = readPalette(live.current.model.tone);
    let R = 0; // set by the first layout, from the card width
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    let fringe = true;
    let chart = { left: 0, top: 0, width: 0, height: 0 };
    let slot = { x: 0, y: 0, size: 56 };
    let width = 0;
    let height = 0;
    const cur = zero();
    const tgt = zero();
    let drag: { id: number; dx: number; dy: number; px: number; py: number; fromSlot: boolean; moved: boolean } | null = null;
    let peeking = false;
    let wasOut = false;
    let raf = 0;
    let last = 0;
    let slow = 0;
    let frames = 0;
    let drawnYear = NaN;
    let dirty = true;
    let announced = false;
    // where the pinned year sits when the lens is driven by keyboard or first taken out
    let homeYear: number | null = null;

    /** x of the lens centre ↔ x on the chart: the lens stays inside the card, yet reaches both ends. */
    const travel = () => {
      const plot = live.current.api.current?.plot() ?? { left: 0, right: chart.width, top: 0, height: chart.height };
      const min = Math.max(chart.left + plot.left, R * 1.15);
      const max = Math.min(chart.left + plot.right, width - R * 1.15);
      return { plot, min, max: Math.max(max, min + 1) };
    };
    const yearAt = (x: number): number => {
      const api = live.current.api.current;
      const { plot, min, max } = travel();
      const px = plot.left + ((x - min) / (max - min)) * (plot.right - plot.left);
      const ms = api?.msAt(clamp(px, plot.left, plot.right));
      const [a, b] = live.current.model.extent;
      return ms === null || ms === undefined ? b - 2 : clamp(decimalYear(ms), a, b + 0.999);
    };
    const xOfYear = (y: number): number => {
      const { plot, min, max } = travel();
      const px = live.current.api.current?.xAt(msOfYear(y)) ?? plot.right;
      return clamp(min + ((px - plot.left) / (plot.right - plot.left)) * (max - min), min, max);
    };

    const park = () => {
      const s = (slot.size / (2.6 * R)) * (peeking ? 1.18 : 1);
      tgt.s = s;
      tgt.x = slot.x - 0.2 * R * s;
      tgt.y = slot.y - 0.2 * R * s;
      tgt.lift = peeking ? 0.6 : 0;
      tgt.angle = Math.PI / 4;
      tgt.rx = peeking ? -10 : 0;
      tgt.ry = peeking ? 12 : 0;
    };

    const aim = (x: number, y: number) => {
      const { min, max } = travel();
      tgt.x = clamp(x, min, max);
      tgt.y = clamp(y, chart.top + R * 0.5, chart.top + chart.height - R * 0.2);
      // the handle swings round as the lens approaches the right edge
      const k = clamp(((tgt.x - min) / (max - min) - 0.55) / 0.35, 0, 1);
      tgt.angle = Math.PI / 4 + (k * k * (3 - 2 * k) * Math.PI) / 2;
    };

    const paint = () => {
      const p = live.current;
      const c = R * (BOX / 2);
      const cy = R * CENTRE_Y;
      root.style.transform = `translate3d(${cur.x - c}px, ${cur.y - cy}px, 0) scale(${cur.s})`;
      const yr = yearAt(tgt.s === 1 || live.current.out ? cur.x : travel().max);
      const changed = dirty || Math.abs(yr - drawnYear) > 0.004;
      if (changed) {
        drawnYear = yr;
        const d = R * 2;
        const ctx = picture.getContext('2d');
        if (ctx) drawLens(ctx, d, dpr, p.model, p.show, yr, pal);
        gl?.setPicture(picture);
        dirty = false;
        setYear(Math.floor(yr));
      }
      if (gl) {
        stage.style.transformOrigin = `${c}px ${cy}px`;
        stage.style.transform = `perspective(640px) rotateX(${cur.rx}deg) rotateY(${cur.ry}deg)`;
        gl.draw({ cx: c, cy, r: R, angle: cur.angle, light: [cur.lx, cur.ly], lift: cur.lift }, fringe);
      } else if (flat) {
        flat.handle.style.transform = `rotate(${cur.angle}rad) translateX(${R}px)`;
      }

      const active = p.out;
      for (const [el, wrap] of [
        [hitLens.current, false],
        [hitHandle.current, true],
      ] as const) {
        if (!el) continue;
        el.style.display = active ? '' : 'none';
        el.style.transform = wrap
          ? `translate3d(${cur.x}px, ${cur.y - R * 0.22}px, 0) rotate(${cur.angle}rad) translateX(${R}px)`
          : `translate3d(${cur.x - R * 1.11}px, ${cur.y - R * 1.11}px, 0)`;
      }

      // the stretch of the chart that is under the glass
      if (band.current) {
        const api = p.api.current;
        const plot = travel().plot;
        const x0 = clamp(api?.xAt(msOfYear(yr - HALF_SPAN)) ?? plot.left, plot.left, plot.right);
        const x1 = clamp(api?.xAt(msOfYear(yr + HALF_SPAN)) ?? plot.right, plot.left, plot.right);
        band.current.style.display = active ? '' : 'none';
        band.current.style.height = `${plot.height}px`;
        band.current.style.transform = `translate3d(${chart.left + x0}px, ${chart.top + plot.top}px, 0) scaleX(${(x1 - x0) / 100})`;
      }
      if (note.current) {
        const n = note.current;
        n.style.visibility = active ? 'visible' : 'hidden';
        // above the glass, where the handle never goes
        const above = cur.y - R * 1.11 - 10 - n.offsetHeight;
        const top = above > 4 ? above : Math.min(cur.y + R * 1.11 + 10, height - n.offsetHeight - 4);
        const left = clamp(cur.x - n.offsetWidth / 2, 4, Math.max(4, width - n.offsetWidth - 4));
        n.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      }
    };

    const tick = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(64, now - last) : 16;
      // frame-rate guard: a sustained slow drag drops resolution and colour fringing once
      if (last && drag && fringe) {
        frames++;
        if (now - last > 26) slow++;
        if (frames >= 30) {
          if (slow > 15) {
            fringe = false;
            dpr = 1;
            sizeBuffers();
          }
          frames = slow = 0;
        }
      }
      last = now;
      const k = reduce ? 1 : 1 - Math.exp(-dt / (drag ? 45 : 85));
      let moving = false;
      for (const key of KEYS) {
        const gap = tgt[key] - cur[key];
        if (Math.abs(gap) > (key === 's' || key === 'lift' || key === 'angle' || key === 'lx' || key === 'ly' ? 0.002 : 0.2)) {
          cur[key] += gap * k;
          moving = true;
        } else cur[key] = tgt[key];
      }
      paint();
      if (moving || dirty) wake();
      else last = 0;
    };
    const wake = () => {
      if (!raf && !disposed) raf = requestAnimationFrame(tick);
    };

    const sizeBuffers = () => {
      const side = R * BOX;
      root.style.width = root.style.height = `${side}px`;
      root.style.transformOrigin = `${side / 2}px ${R * CENTRE_Y}px`;
      picture.width = picture.height = Math.round(R * 2 * dpr);
      gl?.resize(side, dpr);
      if (flat) {
        const c = side / 2;
        const cy = R * CENTRE_Y;
        Object.assign(flat.lens.style, { left: `${c - R - 8}px`, top: `${cy - R - 8}px`, width: `${2 * R + 16}px`, height: `${2 * R + 16}px` });
        Object.assign(flat.handle.style, { left: `${c}px`, top: `${cy - 8}px`, width: `${R * 0.9}px` });
        Object.assign(picture.style, { width: '100%', height: '100%', borderRadius: '50%' });
      }
      dirty = true;
    };

    const layout = () => {
      const host = live.current.host.current;
      const box = live.current.chartBox.current;
      const sl = live.current.slot.current;
      if (!host || !box || !sl) return;
      const h = host.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const s = sl.getBoundingClientRect();
      width = h.width;
      height = h.height;
      chart = { left: b.left - h.left, top: b.top - h.top, width: b.width, height: b.height };
      slot = { x: s.left - h.left + s.width / 2, y: s.top - h.top + s.height / 2, size: s.width };
      const radius = h.width < 480 ? 68 : 92;
      if (radius !== R) {
        R = radius;
        if (hitLens.current) Object.assign(hitLens.current.style, { width: `${R * 2.22}px`, height: `${R * 2.22}px` });
        if (hitHandle.current) Object.assign(hitHandle.current.style, { width: `${R * 1.05}px`, height: `${R * 0.44}px`, transformOrigin: `0 ${R * 0.22}px` });
        sizeBuffers();
      }
      dirty = true;
      if (live.current.out) aim(xOfYear(homeYear ?? yearAt(tgt.x)), tgt.y || chart.top + chart.height / 2);
      else park();
    };

    const refresh = () => {
      const p = live.current;
      pal = readPalette(p.model.tone);
      dirty = true;
      if (p.out && !wasOut) {
        if (!drag) {
          // lands on the recent years, where a trend is most often questioned
          homeYear = p.model.extent[1] - 2;
          aim(xOfYear(homeYear + 0.5), chart.top + chart.height * 0.5);
        }
        tgt.s = 1;
        tgt.rx = tgt.ry = 0;
        tgt.lift = 0;
        hitLens.current?.style.removeProperty('display');
        hitLens.current?.focus({ preventScroll: true });
      } else if (!p.out) {
        drag = null;
        homeYear = null;
        park();
      }
      wasOut = p.out;
      wake();
    };

    const local = (e: { clientX: number; clientY: number }) => {
      const h = live.current.host.current!.getBoundingClientRect();
      return { x: e.clientX - h.left, y: e.clientY - h.top };
    };

    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const p = local(e);
      if (!drag.moved && Math.hypot(p.x - drag.px, p.y - drag.py) < 6) return;
      drag.moved = true;
      if (drag.fromSlot && !live.current.out) return; // AnalysisPanel is about to take it out
      homeYear = null;
      const vx = p.x - drag.px;
      const vy = p.y - drag.py;
      drag.px = p.x;
      drag.py = p.y;
      aim(p.x - drag.dx, p.y - drag.dy);
      tgt.s = 1;
      tgt.lift = 1;
      if (!reduce) {
        tgt.ry = clamp(vx * 1.2, -18, 18);
        tgt.rx = clamp(-vy * 1.2, -18, 18);
      }
      wake();
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      tgt.lift = tgt.rx = tgt.ry = 0;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      wake();
    };

    const grab = (e: ReactPointerEvent, fromSlot: boolean) => {
      if (e.button !== 0 || (fromSlot && live.current.out)) return;
      const p = local(e);
      const touch = e.pointerType !== 'mouse';
      const onGlass = e.currentTarget === hitLens.current;
      // a finger on the glass would hide what it reads: the lens floats above it
      const dy = fromSlot || (touch && onGlass) ? (touch ? R + 36 : 0) : p.y - tgt.y;
      drag = { id: e.pointerId, dx: fromSlot ? 0 : p.x - tgt.x, dy, px: p.x, py: p.y, fromSlot, moved: false };
      homeYear = null;
      live.current.api.current?.hideTip();
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };

    // hover: the glass turns a little towards the pointer
    const onHover = (e: PointerEvent) => {
      if (reduce || drag || !live.current.out || e.pointerType !== 'mouse') return;
      const p = local(e);
      tgt.ry = clamp((p.x - cur.x) / 28, -11, 11);
      tgt.rx = clamp((cur.y - p.y) / 28, -11, 11);
      wake();
    };
    const onLeave = () => {
      if (drag) return;
      if (live.current.out) tgt.rx = tgt.ry = 0;
      wake();
    };
    // scrolling moves the light across the steel
    let visible = true;
    const onScroll = () => {
      const host = live.current.host.current;
      if (reduce || !visible || !host) return;
      const k = clamp(host.getBoundingClientRect().top / window.innerHeight, -1, 1);
      tgt.lx = -0.55 - k * 0.7;
      tgt.ly = -0.7 + k * 0.5;
      wake();
    };

    const toFlat = () => {
      gl?.dispose();
      gl = null;
      stage.remove();
      const lens = document.createElement('div');
      lens.className = 'loupe-flat-lens';
      lens.style.overflow = 'hidden';
      const handle = document.createElement('div');
      handle.className = 'loupe-flat-handle';
      lens.append(picture);
      root.append(handle, lens);
      flat = { lens, handle };
      sizeBuffers();
      wake();
    };

    const host = live.current.host.current!;
    const ro = new ResizeObserver(() => {
      layout();
      wake();
    });
    const io = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      if (visible) onScroll();
    });

    engine.current = {
      wake,
      refresh,
      layout,
      grab,
      peek: (on) => {
        peeking = on;
        if (!live.current.out) {
          park();
          wake();
        }
      },
      stepTo: (y) => {
        const [a, b] = live.current.model.extent;
        homeYear = clamp(y, a, b) + 0.5;
        aim(xOfYear(homeYear), tgt.y);
        wake();
      },
      year: () => Math.floor(yearAt(tgt.x)),
    };

    const start = async () => {
      if (!weakDevice()) {
        const { createLensRenderer } = await import('./gl').catch(() => ({ createLensRenderer: null }));
        if (disposed) return;
        gl = createLensRenderer?.(stage, () => toFlat()) ?? null;
      }
      if (gl) root.append(stage);
      R = 0; // the canvas exists only now: size it, even if an effect laid out earlier
      layout();
      if (!gl) toFlat();
      Object.assign(cur, tgt);
      wasOut = false;
      refresh();
      ro.observe(host);
      io.observe(host);
      host.addEventListener('pointermove', onHover);
      host.addEventListener('pointerleave', onLeave);
      window.addEventListener('scroll', onScroll, { passive: true });
      if (!announced) {
        announced = true;
        live.current.onDrawn();
      }
    };
    void start();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      host.removeEventListener('pointermove', onHover);
      host.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      gl?.dispose();
      root.replaceChildren();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    // after the chart has applied the same change
    const id = requestAnimationFrame(() => {
      engine.current?.layout();
      engine.current?.refresh();
    });
    return () => cancelAnimationFrame(id);
  }, [out, props.model, props.show, props.theme]);

  // the card around the lens changed height (new text): place the note again
  useEffect(() => engine.current?.wake(), [year]);

  const read = year === null ? null : readYear(props.model, year);
  const v = (x: number) => withUnits(props.model.anomalies ? fmtSigned(x) : fmt(x, props.decimals), props.units);
  const lines = read
    ? [
        read.mean === null ? t.loupe.noData : t.loupe.yearly(v(read.mean), props.model.anomalies),
        read.offTrend === null ? '' : t.loupe.offTrend(withUnits(fmt(Math.abs(read.offTrend), props.decimals), props.units), read.offTrend > 0),
        read.range === null ? '' : t.loupe.months(v(read.range[0]), v(read.range[1])),
      ].filter(Boolean)
    : [];

  const onKey = useCallback((e: KeyboardEvent) => {
    const now = engine.current?.year();
    if (now === undefined) return;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5, Home: -999, End: 999 };
    if (e.key === 'Escape') {
      live.current.onPutAway();
      live.current.slot.current?.closest('button')?.focus();
    } else if (e.key in step) engine.current?.stepTo(now + step[e.key]);
    else return;
    e.preventDefault();
    e.stopPropagation(); // Case Files also listens to the arrow keys
  }, []);

  const hidden: CSSProperties = { display: 'none', left: 0, top: 0, zIndex: 13 };
  return (
    <>
      <div ref={band} className="loupe-window" style={{ display: 'none' }} aria-hidden="true" />
      <div ref={body} className="loupe-body" aria-hidden="true" data-testid="loupe" />
      <div ref={hitHandle} className="loupe-hit" style={hidden} aria-hidden="true" onPointerDown={(e) => engine.current?.grab(e, false)} />
      <div
        ref={hitLens}
        className="loupe-hit"
        style={hidden}
        role="slider"
        tabIndex={out ? 0 : -1}
        aria-label={t.loupe.label}
        aria-valuemin={props.model.extent[0]}
        aria-valuemax={props.model.extent[1]}
        aria-valuenow={year ?? props.model.extent[1]}
        aria-valuetext={[year, ...lines].join('. ')}
        onPointerDown={(e) => engine.current?.grab(e, false)}
        onKeyDown={onKey}
      />
      <div ref={note} className="loupe-readout" style={{ visibility: 'hidden' }} aria-hidden="true" data-testid="loupe-readout">
        <div className="num text-[17px] font-semibold leading-tight text-ink-1">{year}</div>
        {lines.map((l) => (
          <div key={l} className="num">
            {l}
          </div>
        ))}
      </div>
    </>
  );
}
