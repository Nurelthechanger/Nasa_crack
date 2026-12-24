import { describe, expect, it } from 'vitest';
import { en } from '../../content/i18n/en';
import { verdictMeaning } from './plainSentences';

describe('verdictMeaning', () => {
  it('speaks of strong evidence only when both tests find the trend', () => {
    expect(verdictMeaning({ verdict: 'significant', agreement: 'agree' }, en)).toMatch(/strong/);
    for (const agreement of ['significance-differs', 'direction-differs'] as const) {
      expect(verdictMeaning({ verdict: 'significant', agreement }, en)).toMatch(/not settled/);
      expect(verdictMeaning({ verdict: 'not-significant', agreement }, en)).toMatch(/no significant trend detected/);
    }
  });
});
