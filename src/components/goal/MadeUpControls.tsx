'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { Segmented, Sheet, TextField } from '@/components/ScreenKitForms';
import { feeWords, madeUpHref, MOST_FEE_PCT, readFee } from '@/lib/goal-made-up';

type View = 'past' | 'made-up';

/** The past replayed, or made-up markets. The choice is kept in the page address, not in the account. */
export function MadeUpSwitch({ view }: { view: View }) {
  const router = useRouter();
  // What was pressed shows at once: the other view takes a moment to work out.
  const [chosen, setChosen] = useState(view);
  return (
    <Segmented
      label="Which markets"
      value={chosen}
      onChange={(next) => {
        setChosen(next);
        router.replace(next === 'made-up' ? madeUpHref() : '/goal', { scroll: false });
      }}
      options={[{ value: 'past', label: 'The past' }, { value: 'made-up', label: 'Made-up' }]}
    />
  );
}

/** The one figure a reader can add. The box starts empty: Lyra suggests none. */
export function YearlyFee({ feePct }: { feePct: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState(false);
  const show = (fee: number | null) => {
    if (fee === null) return setWrong(true);
    setOpen(false);
    if (fee !== feePct) router.replace(madeUpHref(fee), { scroll: false });
  };
  return (
    <>
      <Action
        quiet
        wide
        onClick={() => {
          setTyped(feePct > 0 ? feeWords(feePct).replace('%', '') : '');
          setWrong(false);
          setOpen(true);
        }}
      >
        {feePct > 0 ? 'Change your fee' : 'Add your fee'}
      </Action>
      <Sheet open={open} title="Your yearly fee" onClose={() => setOpen(false)}>
        <form
          noValidate
          className="grid gap-[12px]"
          onSubmit={(event) => {
            event.preventDefault();
            show(readFee(typed));
          }}
        >
          <p className="text-sub text-ink-2"><Sentences plain headline="What your fund or broker takes each year." lines={['Lyra does not suggest one.']} /></p>
          <TextField
            label="Yearly fee, if any"
            value={typed}
            onChange={(next) => {
              setTyped(next);
              setWrong(false);
            }}
            inputMode="decimal"
            placeholder="Type a figure"
            input={{ autoComplete: 'off', maxLength: 6 }}
            suffix={<span className="whitespace-nowrap pr-[8px] text-sub text-ink-3">% a year</span>}
            hint={<Sentences plain headline="Taken off growth each year." lines={['Empty means no fee']} />}
            error={wrong ? `Type a figure from 0 to ${MOST_FEE_PCT}, such as 0.5` : undefined}
          />
          <Action type="submit" wide>Show this range</Action>
          <Action quiet wide onClick={() => show(0)}>Take no fee</Action>
          <p className="text-small text-ink-3"><Sentences plain headline="Only for this look." lines={['Your goal stays as it is.']} /></p>
        </form>
      </Sheet>
    </>
  );
}
