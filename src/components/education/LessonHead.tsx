'use client';

import { useParams } from 'next/navigation';
import { PageHeader } from '@/components/ScreenKitForms';
import { lessonPlace, namedLesson, trackHref } from '@/lib/lessons';

/** A lesson's name, number and way back, read from the address: what its loading and failed screens can say before the page is there. */
export function LessonHead() {
  const params = useParams<{ track?: string; n?: string }>();
  const found = namedLesson(params?.track ?? '', params?.n ?? '');
  if (!found) return <PageHeader title="Lesson" backHref="/education" />;
  const { track, lesson, n } = found;
  return <PageHeader title={lesson.title} sub={lessonPlace({ title: track.title, length: track.lessons.length }, n)} backHref={trackHref(track.id)} />;
}
