import type { Lang } from '../../ai/model';
import { enAsk, type AskTexts } from './en.ask';
import { kyAsk } from './ky.ask';
import { ruAsk } from './ru.ask';

/** Sherlock answers in the language of the question; the rest of the site is in English. */
export const ASK: Record<Lang, AskTexts> = { en: enAsk, ru: ruAsk, ky: kyAsk };
