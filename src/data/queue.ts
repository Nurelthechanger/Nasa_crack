/**
 * Tiny request queue: limits concurrency, gives up on silent servers and
 * retries transient failures with exponential backoff + jitter. Validation
 * errors (HTTP 4xx except 429) are never retried.
 */

export class HttpError extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string, message?: string) {
    super(message ?? `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

/** NASA normally answers in 2–4 s. After this much silence it is not going to. */
export const SILENCE_MS = 30_000;

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`No answer within ${Math.round(ms / 1000)} s`);
  }
}

/**
 * Run a request that is cancelled when the caller leaves (`signal`) or when
 * nothing has arrived for `ms`. The job calls `alive()` on every piece of data,
 * so a slow connection is fine and only silence counts.
 */
export async function untilSilent<T>(job: (signal: AbortSignal, alive: () => void) => Promise<T>, opts: { signal?: AbortSignal; ms?: number } = {}): Promise<T> {
  const ms = opts.ms ?? SILENCE_MS;
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(new TimeoutError(ms)), ms);
  };
  const leave = () => ctrl.abort(opts.signal?.reason);
  if (opts.signal?.aborted) leave();
  else opts.signal?.addEventListener('abort', leave, { once: true });
  alive();
  try {
    return await job(ctrl.signal, alive);
  } catch (err) {
    // older browsers reject with a plain AbortError instead of the reason
    throw ctrl.signal.reason instanceof TimeoutError ? ctrl.signal.reason : err;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', leave);
  }
}

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  signal?: AbortSignal;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

function isRetryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.retryable;
  if (err instanceof TimeoutError) return false; // the visitor has waited long enough
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  return true; // network errors (TypeError: Failed to fetch) etc.
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const retries = opts.retries ?? 3;
  const base = opts.baseDelayMs ?? 800;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isRetryable(err) || opts.signal?.aborted) throw err;
      const delay = base * 2 ** attempt * (0.75 + Math.random() * 0.5);
      attempt++;
      await sleep(delay, opts.signal);
    }
  }
}

export class RequestQueue {
  private active = 0;
  private waiting: (() => void)[] = [];
  private readonly concurrency: number;
  constructor(concurrency: number) {
    this.concurrency = concurrency;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}
