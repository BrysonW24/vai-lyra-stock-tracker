'use client';

import { useCallback, useEffect, useState } from 'react';
import { Action, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { readSections, type Loaded } from '@/components/account/KnowsView';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * /account/knows/where (account-knows.html: "where each item is kept: one muted line, with the per-item
 * detail behind Where each item lives"). Each thing Lyra holds and the one place it is kept: this device
 * or the account. It reads what What Lyra knows reads, so the two never disagree.
 */
export function KnowsWhere() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const load = useCallback(async () => setLoaded(await readSections(accounts)), [accounts]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader backHref="/account/knows" title="Where each item lives" />
      {loaded === null && <SettingsLoading rows={4} label="Loading where each item lives" />}
      {loaded?.status === 'unavailable' && (
        <div className="space-y-2">
          <Notice kind="trouble" headline="Your account: data unavailable" lines={['Lyra could not read what your account holds.']} />
          <Action quiet onClick={() => void load()}>
            Try again
          </Action>
        </div>
      )}
      {loaded?.status === 'ready' && (
        <ListCard label="Where each item lives">
          {loaded.sections.map((section) => (
            <PlainRow key={section.id} name={section.title} second={section.home === 'account' ? 'Your account' : 'This device only'} />
          ))}
          <PlainRow name="Facts you told Lyra" second={loaded.signedIn ? 'Your account' : accounts ? 'Your account, once you sign in' : 'Needs an account'} />
        </ListCard>
      )}
    </div>
  );
}
