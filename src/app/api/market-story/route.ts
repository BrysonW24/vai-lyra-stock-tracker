import { NextResponse } from 'next/server';
import { loadStoryPayload } from '@/lib/market-story/server-load';

export const dynamic = 'force-dynamic';

/** The browser still composes the default, model-free story in its own time zone. */
export async function GET() {
  return NextResponse.json(await loadStoryPayload(), { headers: { 'Cache-Control': 'no-store' } });
}
