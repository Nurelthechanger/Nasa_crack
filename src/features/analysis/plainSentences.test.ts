import { describe, expect, it } from 'vitest';
import { en } from '../../content/i18n/en';
import { verdictMeaning } from './plainSentences';

describe('verdictMeaning', () => {
  it('speaks of strong evidence only for a steady change that both tests find', () => {
    expect(verdictMeaning({ verdict: 'significant', agreement: 'agree', warnings: [] }, en)).toMatch(/strong/);
    expect(verdictMeaning({ verdict: 'significant', agreement: 'agree', warnings: ['possible-step'] }, en)).toMatch(/sudden jump/);
    for (const agreement of ['significance-differs', 'direction-differs'] as const) {
      expect(verdictMeaning({ verdict: 'significant', agreement, warnings: [] }, en)).toMatch(/not settled/);
      expect(verdictMeaning({ verdict: 'not-significant', agreement, warnings: [] }, en)).toMatch(/no significant trend detected/);
    }
  });
});
