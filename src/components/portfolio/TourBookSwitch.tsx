'use client';

import { useEffect, useState } from 'react';
import { Segmented } from '@/components/ScreenKitForms';
import { chooseTourBook, loadTourBook, PORTFOLIO_CHANGED_EVENT, TOUR_BOOK_EVENT, type TourBook } from '@/lib/local-portfolio';
import { rememberTour, TOUR_BOOK_COOKIE } from '@/lib/looking-around';

/** What creating an account brings with it: the holdings kept on this device. */
export const comeAlong = (held: number) => (held === 1 ? 'Your holding comes along' : `Your ${held} holdings come along`);

/**
 * Which holdings a visitor looking around is shown: the sample book, or the ones kept on this device.
 * Until this browser has been read it is `start`, what the server drew: the one this browser last showed.
 */
export function useTourBook(start: TourBook = 'sample'): TourBook {
  const [book, setBook] = useState<TourBook>(start);
  useEffect(() => {
    const show = (next: TourBook) => {
      setBook(next);
      rememberTour(TOUR_BOOK_COOKIE, next);
    };
    const read = () => show(loadTourBook());
    // A tap carries its own choice, so a browser that keeps nothing still shows it for this page.
    const chosen = (event: Event) => show((event as CustomEvent<TourBook>).detail);
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(TOUR_BOOK_EVENT, chosen);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(TOUR_BOOK_EVENT, chosen);
    };
  }, []);
  return book;
}

const BOOKS: { value: TourBook; label: string }[] = [
  { value: 'sample', label: 'Sample' },
  { value: 'mine', label: 'Mine' },
];

/** look-around-v3.html: the one switch under the page title, the sample or your own holdings. */
export function TourBookSwitch({ book }: { book: TourBook }) {
  return (
    <div className="md:max-w-[320px]">
      <Segmented label="Holdings shown" value={book} onChange={chooseTourBook} options={BOOKS} />
    </div>
  );
}
