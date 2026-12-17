'use client';

import { useEffect, useState } from 'react';

export const FALLBACK_ZONE = 'Australia/Sydney';

/** "Sydney time", "New York time": the zone by its place name, never a fixed offset or a bare UTC stamp. */
export function zoneLabel(zone: string): string {
  return `${(zone.split('/').pop() ?? zone).replace(/_/g, ' ')} time`;
}

function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_ZONE;
}

function formatTime(iso: string, timeZone: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(at);
}

export function formatDay(iso: string, timeZone: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(at);
}

/**
 * A moment in the reader's own zone, always labelled with the zone's place name. The server cannot know the
 * zone, so the first paint (server and client agree, no hydration mismatch) is Sydney time, and once mounted
 * it switches to the browser's zone and says which.
 */
export function LocalTime({ iso }: { iso: string }) {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => setZone(browserZone()), []);
  const z = zone ?? FALLBACK_ZONE;
  const text = formatTime(iso, z);
  return <time dateTime={iso}>{text ? `${text} ${zoneLabel(z)}` : ''}</time>;
}

/** A calendar day in the reader's zone. Same two-step as LocalTime; a date alone needs no zone label. */
export function LocalDay({ iso }: { iso: string }) {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => setZone(browserZone()), []);
  return <time dateTime={iso}>{formatDay(iso, zone ?? FALLBACK_ZONE)}</time>;
}
