'use client';

import { useParams } from 'next/navigation';
import { PageHeader } from '@/components/ScreenKitForms';
import { namedLesson, shownNumber, trackHref } from '@/lib/lessons';

/** A lesson's name, number and way back, read from the address: what its loading and failed screens can say before the page is there. */
export function LessonHead() {
  const params = useParams<{ track?: string; n?: string }>();
  const found = namedLesson(params?.track ?? '', params?.n ?? '');
  if (!found) return <PageHeader title="Lesson" backHref="/education" />;
  const { track, lesson, n } = found;
  return <PageHeader title={lesson.title} sub={`Lesson ${shownNumber(track, n)} · ${track.title}`} backHref={trackHref(track.id)} />;
}
