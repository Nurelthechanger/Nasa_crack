import { describe, expect, it, vi } from 'vitest';
import { TimeoutError, untilSilent, withRetry } from './queue';

/** A server that never answers, as fetch shows it: it only ends when cancelled. */
const silent = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason as Error)));

describe('a silent server', () => {
  it('is given up on, once', async () => {
    const ask = vi.fn(() => untilSilent(silent, { ms: 20 }));
    await expect(withRetry(ask, { baseDelayMs: 1 })).rejects.toBeInstanceOf(TimeoutError);
    expect(ask).toHaveBeenCalledTimes(1); // the visitor has waited long enough
  });

  it('a slow answer that keeps coming is waited for', async () => {
    const slow = untilSilent(
      async (_, alive) => {
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setTimeout(r, 15));
          alive();
        }
        return 'all of it';
      },
      { ms: 60 },
    );
    await expect(slow).resolves.toBe('all of it');
  });

  it('stops at once when the visitor leaves', async () => {
    const visit = new AbortController();
    const answer = untilSilent(silent, { signal: visit.signal });
    visit.abort();
    await expect(answer).rejects.toHaveProperty('name', 'AbortError');
  });
});
