import { NextResponse } from 'next/server';
import { fxRate } from '@/lib/fx';

export const dynamic = 'force-dynamic';

/** Who publishes the rate `fxRate` reads (src/lib/fx.ts). */
const RATE_SOURCE = 'Yahoo Finance';

export async function GET() {
  const rate = await fxRate('USD', 'AUD').catch(() => null);
  // The rate's source goes with it, so a trade logged at this rate can say where it came from for good.
  return NextResponse.json({ audPerUsd: rate?.rate ?? null, rateSession: rate?.session ?? null, source: rate ? RATE_SOURCE : null });
}
