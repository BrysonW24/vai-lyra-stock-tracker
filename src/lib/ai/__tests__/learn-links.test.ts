import { describe, expect, it } from 'vitest';
import { EDUCATION_MODULES } from '@/lib/education';
import { LEARN_LINKS_MAX, LEARN_TERMS, learnLinksFor, learnPage } from '@/lib/ai/learn-links';
import { TRACKS } from '@/lib/lessons';

const titles = (question: string) => learnLinksFor(question).map((link) => link.title);

describe('the words that lead from Ask to Learn', () => {
  it('names only pages that are written', () => {
    for (const { page } of LEARN_TERMS) expect(learnPage(page), JSON.stringify(page)).not.toBeNull();
  });

  it('gives each term to one page, in lower case', () => {
    const all = LEARN_TERMS.flatMap(({ terms, ends = [] }) => [...terms, ...ends]);
    expect(new Set(all).size).toBe(all.length);
    for (const term of all) expect(term, term).toBe(term.toLowerCase().trim());
  });

  it('lists a page once', () => {
    const pages = LEARN_TERMS.map(({ page }) => JSON.stringify(page));
    expect(new Set(pages).size).toBe(pages.length);
  });

  it('returns no link to a page that is not written', () => {
    expect(learnPage({ topic: 'no-such-topic' })).toBeNull();
    expect(learnPage({ lesson: ['lyra-itself', 'no-such-lesson'] })).toBeNull();
    expect(learnPage({ lesson: ['no-such-track', 'rsi-in-plain-words'] })).toBeNull();
  });

  it('uses the titles and addresses the app already has', () => {
    const rsi = TRACKS[0]!.lessons.find((lesson) => lesson.id === 'rsi-in-plain-words')!;
    expect(learnLinksFor('What is RSI?')).toEqual([{ title: rsi.title, href: '/education/lesson/lyra-itself/rsi-in-plain-words' }]);
    expect(EDUCATION_MODULES.some((topic) => topic.id === 'gross-margin')).toBe(true);
    expect(learnLinksFor('What is gross margin?')).toEqual([{ title: 'Gross margin', href: '/education/topics/gross-margin' }]);
  });
});

describe('the Learn links for a question', () => {
  it('links the lesson or topic the question touches', () => {
    expect(titles('Is the RSI oversold on HLDN?')).toEqual(['RSI in plain words']);
    expect(titles('how does position sizing work')).toEqual(['Risk comes first']);
    expect(titles('What does free cash flow tell me?')).toEqual(['Free Cash Flow']);
    expect(titles('Why does liquidity matter?')).toEqual(['Liquidity']);
  });

  it('reads a hyphen as a space and allows a plural', () => {
    expect(titles('What is the 200-day moving average?')).toEqual(['Moving Averages']);
    expect(titles('Do moving averages matter?')).toEqual(['Moving Averages']);
    expect(titles('Is it above its 200-day average?')).toEqual(['Moving Averages']);
    expect(titles('risk-reward on CNDL')).toEqual(['Risk/Reward Ratio']);
  });

  it('lets the longer term win over a shorter one inside it', () => {
    expect(titles('What is EV/EBITDA?')).toEqual(['EV/EBITDA Multiple']);
    expect(titles('What is a momentum recovery?')).toEqual(['Momentum Recovery Signal']);
    expect(titles('What is momentum?')).toEqual(['Price and momentum']);
  });

  it('gives at most two, in the order the question names them', () => {
    expect(LEARN_LINKS_MAX).toBe(2);
    expect(titles('How do volume and RSI fit together?')).toEqual(['Volume Confirmation', 'RSI in plain words']);
    expect(titles('Explain RSI, MACD and volume.')).toEqual(['RSI in plain words', 'MACD in plain words']);
  });

  it('gives none when nothing matches', () => {
    for (const question of ['', "What is HLDN's score today?", 'Does Lyra support the ASX?', 'Add CNDL to my watchlist', 'Is it a small company?']) {
      expect(learnLinksFor(question), question).toEqual([]);
    }
    expect(learnLinksFor(null)).toEqual([]);
    expect(learnLinksFor(undefined)).toEqual([]);
  });

  it('reads a share question only where the question ends on it', () => {
    for (const question of ['What is a share?', 'what is a stock', 'So what are shares?', 'What are stocks.']) expect(titles(question), question).toEqual(['What a share is']);
    for (const question of ['What are stocks doing today?', 'What is a stock split?', 'What is a share buyback?', 'What is a stock option?']) {
      expect(learnLinksFor(question), question).toEqual([]);
    }
  });

  it('does not take an everyday word for a lesson', () => {
    for (const question of [
      'What did HLDN do over the last 50 days?',
      'How has it moved over the past 200 days?',
      'Is CNDL near its 50-day high?',
      'Which charts can you show me?',
      'Are defensive weapons makers in the scan?',
      'Does antibiotic resistance matter for this company?',
      'How much to put in super each year?',
    ]) {
      expect(learnLinksFor(question), question).toEqual([]);
    }
  });

  it('knows the long and the short name', () => {
    expect(titles('What is earnings per share?')).toEqual(['Earnings per share growth']);
    expect(titles('What is EPS?')).toEqual(['Earnings per share growth']);
    expect(titles('How do I read a candlestick?')).toEqual(['Candle Closes & Timeframes']);
    expect(titles('Which chart should I look at?')).toEqual(['Timeframes - which chart to read']);
    expect(titles('Where is the resistance level on HLDN?')).toEqual(['Support & Resistance']);
    expect(titles('Are defensive stocks leading?')).toEqual(['Inside the share market']);
  });

  it('gives none for a subject Learn has no page on yet', () => {
    // No lesson or topic teaches these today. Each gets a link the day its lesson adds its terms.
    for (const question of ['What is short selling?', 'How does an option work?', 'What is a margin loan?', 'What is the fear index?', 'Where should my stop go?']) {
      expect(learnLinksFor(question), question).toEqual([]);
    }
  });
});
