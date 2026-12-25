import { dateWords } from '@/lib/date-words';
import { localDayIso, writtenDay } from '@/lib/local-day';

/** A run's start, with a named zone and locale: the server and the reader's browser must print the same text. */
export const runTime = (iso: string) => {
  const at = dateWords(new Date(iso), 'Australia/Sydney');
  return at ? `${at.day} ${at.month} ${at.year}, ${at.clock} Sydney` : 'time unknown';
};

/** A run's day in Sydney, short, as the source line writes it: "2 Dec". Never the engine's internal version id. */
export const runDay = (iso: string) => writtenDay(localDayIso(new Date(iso), 'Australia/Sydney')).replace(/ \d{4}$/, '');
