import { NextResponse } from 'next/server';
import { fxRate } from '@/lib/fx';

export const dynamic = 'force-dynamic';

export async function GET() {
  const rate = await fxRate('USD', 'AUD').catch(() => null);
  return NextResponse.json({ audPerUsd: rate?.rate ?? null, rateSession: rate?.session ?? null });
}
