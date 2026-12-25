'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { Bot, Calculator, KeyRound, LogIn, Sparkles, UserRound, Waypoints } from 'lucide-react';
import { AiCompanies } from '@/components/AiCompanies';
import { Action, EmptyState, HeadlineFigure, kitLabelClass, ListCard, Notice, NumberTile, PlainRow, SourceLine, TextAction } from '@/components/ScreenKit';
import { FlowSteps } from '@/components/ScreenKitCards';
import { ChoiceList, fieldLabelClass, OpeningRow, PageHeader, Sheet, SwitchRow, TextField } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { DEFAULT_AI, loadAgent, loadAi, saveAgent, saveAi, withoutAiKey, type AiSettings as Choice } from '@/lib/account';
import { AI_COMPANIES, FREE_MODEL_HOSTS, type AiCompany } from '@/lib/ai/companies';
import { aiHostingCopy } from '@/lib/ai/hosted-copy';
import { OWN_KEY_ID, usesOwnKey, whoAnswersReader, type AiStatusFacts, type Answerer } from '@/lib/ai/who-answers';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** What each company's models are called here, which kind it is, and where a reader gets a key for it. */
const PROVIDERS: Record<Choice['provider'], { label: string; example: string; group: 'hosted' | 'free' | 'byo'; keyUrl: string; keyHost: string }> = {
  openai: { label: 'OpenAI', example: 'gpt-5.5', group: 'hosted', keyUrl: 'https://platform.openai.com/api-keys', keyHost: 'platform.openai.com' },
  google: { label: 'Google Gemini (free)', example: 'gemini-3.1-flash-lite', group: 'free', keyUrl: 'https://aistudio.google.com/apikey', keyHost: 'Google AI Studio' },
  openrouter: { label: 'Llama 3.1 (OpenRouter)', example: 'meta-llama/llama-3.1-70b-instruct', group: 'free', keyUrl: 'https://openrouter.ai/keys', keyHost: 'openrouter.ai' },
  anthropic: { label: 'Claude', example: 'claude-haiku-4-5', group: 'byo', keyUrl: 'https://console.anthropic.com/settings/keys', keyHost: 'console.anthropic.com' },
  xai: { label: 'Grok (xAI)', example: 'grok-2-latest', group: 'byo', keyUrl: 'https://console.x.ai', keyHost: 'console.x.ai' },
};
const ORDER: Choice['provider'][] = ['openai', 'google', 'openrouter', 'anthropic', 'xai'];

/** A saved key is there to be used, so it is `byo` for every company: in `free` mode Ask would leave it out. */
const withMode = (choice: Choice): Choice => ({ ...choice, mode: choice.apiKey.trim() ? 'byo' : PROVIDERS[choice.provider].group });

/** The companies whose models answer: named with their marks wherever the page says who answers. */
const answering = (answerer: Answerer | 'own', provider: Choice['provider']): { label: string; ids: AiCompany[] } | null => {
  if (answerer === 'free') return { label: 'Free, run by', ids: FREE_MODEL_HOSTS };
  if (answerer === 'none') return null;
  return { label: answerer === 'own' ? 'Your key is with' : 'Answers come from', ids: [provider] };
};

const CARD = 'terminal-panel rounded-panel';
const CLIPBOARD_EMPTY = 'There is no text on your clipboard, so copy the key first or type it in the box.';
const CLIPBOARD_REFUSED = 'Your browser did not let Lyra read the clipboard, so type the key in the box instead.';

/** What the app does with a question, in three pictures. True whoever answers, and when nobody does. */
const STEPS = [
  { title: 'Maths scores', icon: Calculator, group: 'desk' as const },
  { title: 'AI explains', icon: Sparkles, group: 'learn' as const },
  { title: 'You decide', icon: UserRound, group: 'desk' as const },
];

const bar = (size: string) => <span className={`block ${size} ${SKELETON}`} />;

/** The first card before who answers is known. */
function AnswerOutline() {
  return (
    <div aria-hidden className={`${CARD} grid gap-[8px] p-4`}>
      {bar('h-[16px] w-1/5')}
      {bar('h-[36px] w-[30%]')}
      {bar('h-[34px] w-[70%]')}
      {bar('h-[20px] w-[80%]')}
      {bar('h-[66px] w-full')}
    </div>
  );
}

const Foot = () => <SourceLine words={['Lyra explains.', 'It never decides or trades.'].join(' ')} />;

/**
 * Account, AI, as account-ai-v3.html draws it: whether AI is on for this reader, what it does as three
 * pictures, then the one switch and the reader's own key, each a tap deep. The big word is worked out from
 * the same rule Ask uses, on the same saved choice (whoAnswersReader), so it can
 * never say On where a question would get no answer.
 */
export function AiSettings() {
  const accounts = isSupabaseConfigured();
  /** Null until the browser's session has been read. A copy with no accounts has nobody to sign in. */
  const [signedIn, setSignedIn] = useState<boolean | null>(accounts ? null : true);
  useEffect(() => {
    if (!accounts) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    let live = true;
    supabase.auth
      .getSession()
      .then(({ data }) => live && setSignedIn(Boolean(data.session)))
      .catch(() => live && setSignedIn(false));
    return () => {
      live = false;
    };
  }, [accounts]);

  return (
    <div className="mx-auto max-w-xl space-y-[12px] xl:max-w-[960px]">
      <PageHeader backHref="/account" title="AI" />
      {signedIn === null ? (
        <>
          <p role="status" className="sr-only">Checking your sign-in…</p>
          <AnswerOutline />
          <div aria-hidden className={`${CARD} grid gap-[8px] p-4`}>
            {bar('h-[52px] w-full')}
            {bar('h-[44px] w-full')}
          </div>
        </>
      ) : signedIn ? (
        <Controls accounts={accounts} />
      ) : (
        <>
          <section aria-label="AI" className={CARD}>
            <EmptyState icon={LogIn} line="Sign in to change AI settings on this site." action={<Action href="/auth/login">Sign in</Action>} />
          </section>
          <Foot />
        </>
      )}
    </div>
  );
}

function Controls({ accounts }: { accounts: boolean }) {
  const [saved, setSaved] = useState<Choice>(DEFAULT_AI);
  const [suggests, setSuggests] = useState(false);
  const [status, setStatus] = useState<AiStatusFacts | 'reading' | 'failed'>('reading');
  const [sheet, setSheet] = useState<'key' | 'actions' | null>(null);
  const [more, setMore] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    setSaved(loadAi());
    setSuggests(loadAgent().actionsEnabled);
    // A link to /account/ai#own-key lands on the key box, once: closing it leaves it closed.
    if (window.location.hash === `#${OWN_KEY_ID}`) setSheet('key');
  }, []);
  useEffect(() => {
    let live = true;
    fetch('/api/ai/status')
      .then((response) => (response.ok ? response.json() : null))
      .then((facts: AiStatusFacts | null) => live && setStatus(facts ?? 'failed'))
      .catch(() => live && setStatus('failed'));
    return () => {
      live = false;
    };
  }, []);

  const facts = typeof status === 'string' ? null : status;
  const answerer = whoAnswersReader(facts, saved);
  const ownKey = answerer === 'own';
  // Keys for Gemini and Llama used to be saved in a mode where Ask leaves them out. Those readers are told so,
  // and saving again turns the key on: where their questions go does not change without them.
  const idleKey = Boolean(saved.apiKey?.trim()) && !usesOwnKey(saved);
  // A key of the reader's own answers whatever the site can say about its own.
  const unknown = status === 'failed' && !ownKey;
  const on = answerer !== 'none';
  const from = answering(answerer, saved.provider);
  const heldKey = ownKey || idleKey;
  const how = ownKey
    ? 'Your own key answers.'
    : idleKey
      ? 'Ask is not using your saved key.'
      : answerer === 'free'
        ? 'A key of your own is optional.'
        : answerer === 'hosted'
          ? 'No key needed.'
          : 'Add your own key below to turn it on.';

  const openKey = () => {
    setDone(null);
    setSheet('key');
  };
  const close = useCallback(() => {
    setSheet(null);
    setMore(false);
  }, []);
  const kept = (next: Choice, words: string) => {
    setSaved(next);
    setDone(words);
    close();
  };

  return (
    <>
      {unknown ? <Notice kind="caution" headline="Lyra could not check who answers just now." lines={['Your settings below still work.']} /> : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-2 xl:grid-rows-[auto_1fr] xl:items-start xl:gap-x-[16px]">
        <div className="grid gap-[12px]">
          {status === 'reading' && !ownKey ? (
            <>
              <p role="status" className="sr-only">Checking who answers</p>
              <AnswerOutline />
            </>
          ) : (
            <section aria-label="AI" className={`${CARD} grid gap-[16px] p-4`}>
              {unknown ? (
                <p>
                  <span className={`block ${kitLabelClass}`}>AI</span>
                  <span className="mt-[4px] block text-xs text-ink-3">Lyra explains in plain English.</span>
                </p>
              ) : (
                <HeadlineFigure
                  label="AI"
                  value={on ? 'On' : 'Off'}
                  note={['Lyra explains in plain English.', how].map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                />
              )}
              {!unknown && from ? <AiCompanies {...from} /> : null}
              <FlowSteps short label="What AI does in Lyra" steps={STEPS} />
            </section>
          )}
          {idleKey || (status !== 'reading' && !unknown && !on) ? (
            <Action wide onClick={openKey}>
              {idleKey ? 'Use your key' : 'Add your key'}
            </Action>
          ) : null}
        </div>
        <div className="grid gap-[12px] xl:row-span-2">
          <ListCard label="Suggested actions">
            <SwitchRow
              name="Let Lyra suggest actions"
              second="You confirm each one"
              checked={suggests}
              onChange={(next: boolean) => {
                setSuggests(next);
                saveAgent({ actionsEnabled: next });
              }}
            />
            <PlainRow name="How suggested actions work" onClick={() => setSheet('actions')} chevron />
          </ListCard>
          <ListCard label="More AI settings">
            <PlainRow name="How Lyra's AI works" second="What it reads, how it is checked and what it can do" href="/transparency" icon={Waypoints} group="learn" chevron />
            <PlainRow name="Choose a different AI" second={heldKey ? `Your key is with ${AI_COMPANIES[saved.provider].name}` : 'Or use your own key'} value={ownKey ? 'Your key' : idleKey ? 'Not in use' : 'Off'} icon={KeyRound} company={heldKey ? saved.provider : undefined} onClick={openKey} chevron />
            {/* The practice account already exists, so this row goes to it (Lyra-comms, 17 Dec). */}
            <PlainRow name="Practice account" href="/paper-bot" icon={Bot} group="practice" chevron />
          </ListCard>
          {done ? <p role="status" className="px-1 text-sub text-ink-2">{done}</p> : null}
        </div>
        <Foot />
      </div>

      <Sheet open={sheet === 'key'} title="Use your own key" onClose={close}>
        {sheet === 'key' ? <OwnKey saved={saved} accounts={accounts} facts={facts} onKept={kept} /> : null}
      </Sheet>
      <Sheet open={sheet === 'actions'} title="How suggested actions work" onClose={close}>
        <ol className="grid gap-[12px]">
          {['Lyra suggests an action, as a card', 'The card shows what would change', 'Nothing happens until you confirm'].map((step, place) => (
            <li key={step} className="flex items-center gap-[12px] text-body text-ink">
              <NumberTile n={place + 1} />
              {step}
            </li>
          ))}
        </ol>
        {more ? (
          <div className="mt-[12px] grid gap-[4px] text-sub text-ink-2">
            <p>When on, Lyra can propose reversible actions in chat - like adding a stock to your watchlist, portfolio, or trade log - and you confirm each one.</p>
            <p>Lyra never changes your data on its own, and never trades.</p>
            {/* Undo is refused when the holding has since changed too much to put back (#1120). */}
            <p>{"You can undo what you confirm, unless you've since changed that holding too much to put it back."}</p>
          </div>
        ) : (
          <p className="mt-[4px] flex flex-wrap items-center gap-x-[8px] text-xs text-ink-3">
            Lyra never trades. <TextAction label="More" onClick={() => setMore(true)} />
          </p>
        )}
      </Sheet>
    </>
  );
}

/** Who would answer if the key were taken away: the same rule, on the choice Remove key would leave. */
const whoWithoutKey = (facts: AiStatusFacts, saved: Choice): Answerer => {
  const answerer = whoAnswersReader(facts, withMode(withoutAiKey(saved)));
  return answerer === 'own' ? 'none' : answerer;
};

/**
 * The reader's own model and key. Nothing here is kept until Save: closing the sheet leaves the saved choice as
 * it was. The key is saved in this browser only, never shown back in words, and never sent anywhere from here.
 */
function OwnKey({ saved, accounts, facts, onKept }: { saved: Choice; accounts: boolean; facts: AiStatusFacts | null; onKept: (next: Choice, words: string) => void }) {
  const [draft, setDraft] = useState(saved);
  const [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const provider = PROVIDERS[draft.provider];
  const modelId = useId();
  const who = facts ? whoWithoutKey(facts, saved) : null;
  const from = who ? answering(who, saved.provider) : null;
  // Asked of the company picked just now, not of the saved one.
  const freeWithoutKey = facts !== null && whoWithoutKey(facts, draft) === 'free';
  const copy = aiHostingCopy(who === 'hosted', who === 'free');

  const keep = (choice: Choice, words: string) => {
    const next = withMode(choice);
    if (saveAi(next)) onKept(next, words);
    else setFailed(true);
  };
  const paste = async () => {
    setProblem(null);
    try {
      const key = (await navigator.clipboard.readText()).trim();
      if (key) setDraft((now) => ({ ...now, apiKey: key }));
      else setProblem(CLIPBOARD_EMPTY);
    } catch {
      setProblem(CLIPBOARD_REFUSED);
    }
  };

  return (
    <div className="grid gap-[12px]">
      {failed ? <Notice kind="trouble" headline="Not saved" lines={['Check browser storage permissions and try again.']} /> : null}
      <div>
        <p id={modelId} className={fieldLabelClass}>Model</p>
        <ChoiceList
          label="Model"
          labelledBy={modelId}
          mark="tile"
          value={draft.provider}
          choices={ORDER.map((value) => ({ value, label: PROVIDERS[value].label, company: value }))}
          // Another company's model takes neither the last one's key nor its version.
          onChange={(next) => setDraft((now) => (next === now.provider ? now : { ...now, provider: next, apiKey: '', model: '' }))}
        />
        {freeWithoutKey ? <p className="mt-[4px] text-xs text-ink-3">With no key, a free open model answers.</p> : null}
      </div>
      <TextField
        label="Version (optional)"
        value={draft.model}
        placeholder="Default"
        hint={`Such as ${provider.example}`}
        input={{ autoComplete: 'off', autoCapitalize: 'none' }}
        onChange={(model) => setDraft((now) => ({ ...now, model }))}
      />
      <TextField
        label="API key"
        type="password"
        value={draft.apiKey}
        placeholder="Paste your key"
        error={problem}
        hint={provider.group === 'free' ? 'Free from them, with no card needed' : undefined}
        input={{ autoComplete: 'off' }}
        suffix={<TextAction label="Paste" onClick={() => void paste()} />}
        onChange={(apiKey) => {
          setProblem(null);
          setDraft((now) => ({ ...now, apiKey }));
        }}
      />
      <Action wide onClick={() => keep(draft, 'Saved in this browser.')}>
        {failed ? 'Try again' : 'Save AI settings'}
      </Action>
      {saved.apiKey ? (
        <div className="justify-self-center">
          <TextAction label="Remove key" danger onClick={() => keep(withoutAiKey(saved), 'Your key was removed from this browser.')} />
        </div>
      ) : null}
      {failed ? <p className="text-xs text-ink-3">Nothing was changed.</p> : null}
      <div className="grid text-xs text-ink-3">
        <p>Saved only in this browser, and sent with each question.</p>
        {accounts ? <p>Signing out removes this key from this device.</p> : null}
        <a
          href={provider.keyUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Where do I get a key? (${provider.keyHost})`}
          className="inline-flex min-h-[44px] items-center justify-self-start text-blue-info underline"
        >
          Where do I get a key?
        </a>
      </div>
      {/* Who answers without a key, and where that runs: the site's own words, one tap deeper. Left out while it is not known. */}
      {who ? (
        <ul>
          <OpeningRow name="Who answers without a key">
            <p className="pb-3 text-sub text-ink-2">{copy.panelSubtitle}</p>
            {from ? <AiCompanies {...from} /> : null}
          </OpeningRow>
        </ul>
      ) : null}
    </div>
  );
}
