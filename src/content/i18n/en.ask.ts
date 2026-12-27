/**
 * Sherlock's answers to a question asked in someone's own words. They are given
 * in the language of the question: ru.ask.ts and ky.ask.ts have the same shape.
 * Every number comes from the statistical tests; the texts only frame it.
 */
import type { VarCode } from '../../data/catalog';

/** An amount with its units, already written for the language. */
type Sentence = (v: string) => string;
export interface VarTexts {
  name: string;
  up: Sentence;
  down: Sentence;
}
/** "less than 0.1", "about 3", "more than 95" percent. */
export type Share = { size: 'less' | 'about' | 'more'; value: string };

const more = { less: 'less than ', about: 'about ', more: 'more than ' };

export const enAsk = {
  decimal: '.',
  /** Units of a change, by the units of the catalogue. */
  units: (amount: string, unit: string) => {
    const one = amount === '1';
    const word: Record<string, string> = { '0–1': '', 'days/yr': one ? 'day' : 'days', 'mm/yr': 'mm', '%': one ? 'percentage point' : 'percentage points', 'MJ/m²/day': 'MJ/m²' };
    return word[unit] ?? unit;
  },
  vars: {
    T2M: { name: 'Air temperature', up: (v) => `It got warmer by about ${v}`, down: (v) => `It got colder by about ${v}` },
    T2M_MAX: { name: 'Hottest hour of the month', up: (v) => `The hottest hour of the month got hotter by about ${v}`, down: (v) => `The hottest hour of the month got cooler by about ${v}` },
    T2M_MIN: { name: 'Coldest hour of the month', up: (v) => `The coldest hour of the month got warmer by about ${v}`, down: (v) => `The coldest hour of the month got colder by about ${v}` },
    T2M_RANGE: { name: 'Gap between hot and cold', up: (v) => `The gap between the hottest and the coldest hour grew by about ${v}`, down: (v) => `The gap between the hottest and the coldest hour shrank by about ${v}` },
    TS: { name: 'Temperature of the ground', up: (v) => `The surface of the ground got warmer by about ${v}`, down: (v) => `The surface of the ground got colder by about ${v}` },
    T2MDEW: { name: 'Dew point', up: (v) => `The dew point rose by about ${v}`, down: (v) => `The dew point fell by about ${v}` },
    FROST_DAYS: { name: 'Frost days', up: (v) => `There are more frost days in a year, about ${v} more`, down: (v) => `There are fewer frost days in a year, about ${v} fewer` },
    PRECTOTCORR: { name: 'Rain and snowfall', up: (v) => `More rain and snow falls in a year, about ${v} more`, down: (v) => `Less rain and snow falls in a year, about ${v} less` },
    RH2M: { name: 'Humidity of the air', up: (v) => `The air got more humid by about ${v}`, down: (v) => `The air got drier by about ${v}` },
    QV2M: { name: 'Water vapour in the air', up: (v) => `The air holds more water vapour, by about ${v}`, down: (v) => `The air holds less water vapour, by about ${v}` },
    GWETTOP: { name: 'Moisture of the topsoil', up: (v) => `The topsoil got wetter by about ${v} on a scale from 0 to 1`, down: (v) => `The topsoil got drier by about ${v} on a scale from 0 to 1` },
    GWETROOT: { name: 'Moisture at the roots', up: (v) => `The soil at the roots got wetter by about ${v} on a scale from 0 to 1`, down: (v) => `The soil at the roots got drier by about ${v} on a scale from 0 to 1` },
    GWETPROF: { name: 'Moisture deep in the soil', up: (v) => `The deep soil got wetter by about ${v} on a scale from 0 to 1`, down: (v) => `The deep soil got drier by about ${v} on a scale from 0 to 1` },
    SNODP: { name: 'Snow depth', up: (v) => `The snow got deeper by about ${v} (mean over the year)`, down: (v) => `The snow got thinner by about ${v} (mean over the year)` },
    ALLSKY_SFC_SW_DWN: { name: 'Sunlight at the ground', up: (v) => `More sunlight reaches the ground in a day, about ${v} more`, down: (v) => `Less sunlight reaches the ground in a day, about ${v} less` },
    CLRSKY_SFC_SW_DWN: { name: 'Sunlight under a clear sky', up: (v) => `Under a clear sky the sun got stronger, by about ${v} in a day`, down: (v) => `Under a clear sky the sun got weaker, by about ${v} in a day` },
    CLOUD_AMT: { name: 'Cloud cover', up: (v) => `The sky got cloudier by about ${v}`, down: (v) => `The sky got clearer by about ${v}` },
    WS2M: { name: 'Wind near the ground', up: (v) => `The wind got stronger by about ${v}`, down: (v) => `The wind got weaker by about ${v}` },
    WS10M: { name: 'Wind at 10 metres', up: (v) => `The wind at 10 metres got stronger by about ${v}`, down: (v) => `The wind at 10 metres got weaker by about ${v}` },
  } satisfies Record<VarCode, VarTexts> as Record<VarCode, VarTexts>,
  yes: 'Yes.',
  opposite: 'No, the other way round.',
  /** Instead of the sentence, when the tests do not settle it. */
  unsettled: {
    suggestive: 'There is a hint of a change, but not enough evidence yet.',
    'not-significant': 'No significant trend detected for this period.',
    insufficient: 'There is not enough usable data here to test this.',
    split: 'Not settled: the two tests disagree.',
    step: 'Not settled: this looks like one sudden jump, not a steady change.',
    constant: 'It is the same in every year of the record, so there is nothing to test.',
  },
  measured: (sentence: string) => `The trend line itself says: ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}. Single years differ from it a lot.`,
  notTheSame: 'That is not the same as “nothing changes”: a longer record may show more.',
  perDecade: (v: string) => `That is ${v} every ten years.`,
  chance: (s: Share) => `A trend this strong would appear by chance ${more[s.size]}${s.value}% of the time if there were no real change.`,
  forecast: 'I cannot see the future: I only test what has already happened. This is what the record shows so far.',
  cause: 'These data show whether something changed and how much, but not why. This is what they show.',
  season: 'You asked about one season. The test looks at whole years, so this is not yet a yes or a no.',
  country: (place: string) => `A country is too large for one answer, so I looked at its capital, ${place}.`,
  hereNow: (place: string) => `You named no place, so I looked at the one that is open on the page: ${place}.`,
  recordStart: (year: number) => `The data begin in ${year}.`,
  unknown: (name: string) => `I do not know the place “${name}”. Which one do you mean?`,
  which: 'I am not sure what you mean. Which of these is it?',
  none: 'The NASA data on this site cannot answer that.',
  noneHelp: 'I can test temperature, frost, rain, humidity, soil moisture, snow, sunlight, clouds and wind. You could ask, for example:',
  everything: 'Everything at once',
  many: (n: number, of: number) => (n === 0 ? `No significant trend detected in any of the ${of} variables for this period.` : `${n} of ${of} variables changed clearly.`),
  manyNote: (of: number) => `With ${of} tests at once a few always look like a change by accident, so these passed a stricter check. For the rest, no significant trend was detected for this period.`,
  manyFirst: 'The clearest ones:',
  bars: { label: (name: string) => `${name}: yearly values with trend line`, note: 'one bar a year, above or below usual', year: (year: number, dev: string) => `${year}: ${dev} from usual` },
  loading: (place: string) => `Getting the NASA data for ${place}…`,
  failed: (place: string) => `The NASA data for ${place} could not be loaded. Check your connection and try again.`,
  understood: 'How I understood you',
  topic: 'About',
  place: 'Place',
  years: 'Years',
  from: (words: string) => `from “${words}”`,
  fullRecord: 'the full record',
  sure: (percent: number) => `${percent}% sure`,
  notThis: 'Did you mean something else?',
  otherPlace: 'Other place',
  open: 'See the chart and the evidence',
  see: 'See more',
  report: 'Get the full report',
  how: 'A small neural network in your browser reads the question; it is not sent anywhere. The numbers come from the statistical tests on NASA data, not from the network.',
  examples: ['Is it hotter in Madrid than 30 years ago?', 'Is there less snow in Yakutsk?', 'What has changed in Bishkek?'],
};

export type AskTexts = typeof enAsk;
