import { cache } from 'react';
import { readCompanyFacts, type CompanyFactsRead } from '@/lib/ingestion/company-facts';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * What is stored about one company, read when the page is opened. Nothing is stored and no other site is asked.
 * Several cards use it (what it does, who runs it), so one page view reads it once.
 */
export const readCompany = cache(async (symbol: string): Promise<CompanyFactsRead> => {
  const db = await createSupabaseServerClient().catch(() => null);
  return db ? readCompanyFacts(db, symbol) : { facts: {}, unread: 'all' };
});
