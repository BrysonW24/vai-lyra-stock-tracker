'use client';

import { useEffect, useState } from 'react';
import { Segmented } from '@/components/ScreenKitForms';
import { chooseTourBook, loadTourBook, PORTFOLIO_CHANGED_EVENT, TOUR_BOOK_EVENT, type TourBook } from '@/lib/local-portfolio';

/**
 * Which holdings a visitor looking around is shown: the sample book, or the ones kept on this device.
 * It is the sample until this browser has been read, as the page the server sent is.
 */
export function useTourBook(): TourBook {
  const [book, setBook] = useState<TourBook>('sample');
  useEffect(() => {
    const read = () => setBook(loadTourBook());
    // A tap carries its own choice, so a browser that keeps nothing still shows it for this page.
    const chosen = (event: Event) => setBook((event as CustomEvent<TourBook>).detail);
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
