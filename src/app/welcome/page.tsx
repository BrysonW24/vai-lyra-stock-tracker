import { TAP_INLINE } from '@/lib/tap';
import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ExploreFirstLink } from '@/components/simple/ExploreFirstLink';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { VersionBadge } from '@/components/VersionBadge';
import { ArtisticTradingView } from '@/components/ArtisticTradingView';
import { PortfolioTile, BriefTile, AlertTile } from '@/components/FeatureTiles';
import { briefingIsOn, subscriberBriefingIsOn } from '@/lib/briefing-schedule';
import { engineRunState } from '@/lib/emerging-winner/load';
import { asxFeedEnabled } from '@/lib/market/eodhd-asx';
import { UltimateGoals } from '@/components/landing/UltimateGoals';
import { BuiltInTheOpen, GitHubHeaderLink } from '@/components/landing/GitHubMark';
import { AskLyra } from '@/components/landing/AskLyra';
import { DayWithLyra } from '@/components/landing/DayWithLyra';
import { InCharge } from '@/components/landing/InCharge';
import { TwoWaysIn } from '@/components/landing/TwoWaysIn';
import { SelfDriving } from '@/components/landing/SelfDriving';
import { TheModels } from '@/components/landing/TheModels';
import { ToolBands } from '@/components/landing/ToolBands';
import { WhatItReads } from '@/components/landing/WhatItReads';
import { GITHUB_URL, answerChecks, daySteps, feedWall, freeModels, inCharge, levels, ownKeyMakers, sourceCards } from '@/components/landing/landing-facts';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { GOLDEN_CASES } from '@/lib/ai/eval/golden-cases';
import { freePoolAvailable, poolTargets } from '@/lib/ai/free-pool';
import { SUPPORTED_PROVIDERS } from '@/lib/ai/gateway';
import { STOCK_OPS_GUARDS } from '@/lib/ai/guardrails/engine';
import { accountReadsOn } from '@/lib/preferences/market-reads';
import { DEFAULT_SCHEDULE } from '@/lib/preferences/schedule';
import { LegalLinks } from '@/components/LegalLinks';
import { BRAND_NAME } from '@/lib/brand';
import { getWelcomeEntry } from '@/lib/welcome-entry';
import { WELCOME_DARK_CSS } from './welcome-theme';

export const metadata: Metadata = {
  title: { absolute: `Welcome · ${BRAND_NAME}` },
  description: 'Lyra finds US tech stocks that have fallen, and ranks the ones starting to turn up.',
};

// Light premium "Vivacity.ai" brand surface - the calm front door before the dark command
// centre. See onboarding-aesthetic-prompt.md. Palette grounded in the classic Vivacity mark:
// cream #F7F6F2 · navy #0E1E3A · electric blue #1E63FF · icy cyan #5BC8FF.
// Drawn to welcome.html (21 Dec): pictures first, and each picture's words one tap deeper.
/** The research-only line: under the hero's buttons, and again under the two ways in. */
const RESEARCH_ONLY = 'Research only. Not financial advice.';
const exploreStyle = 'inline-flex min-h-[48px] items-center justify-center rounded-control border border-line-strong bg-white/70 px-2 text-base font-medium';

export default async function WelcomePage() {
  // When Supabase auth is configured, account creation is the start of setup (sign up -> confirm ->
  // onboard), and middleware gates /onboarding behind a signed-in user. In demo mode there's no auth,
  // so the CTA goes straight to onboarding (which the demo middleware allows). Picking the right
  // target here is what makes "Set up my console" actually work instead of bouncing to /welcome.
  const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const soloMode = !supabaseConfigured;
  const soloOnboarded = soloMode && (await cookies()).get('lyra_onboarded')?.value === '1';
  const { href: setupHref, label: setupLabel } = getWelcomeEntry(supabaseConfigured, soloOnboarded);
  // Whether the rising names engine has a finished run on this site: the models' statuses hang off it.
  const run = await engineRunState();
  const cards = sourceCards({
    // The account site's scan reads Finnhub with the worker's key; Solo reads it only with its own.
    finnhub: supabaseConfigured || Boolean(process.env.FINNHUB_API_KEY?.trim()),
    asxFeed: supabaseConfigured && asxFeedEnabled(),
    worldEvents: supabaseConfigured && process.env.MARKET_STORY_WORLD_EVENTS_ENABLED === 'true',
  });
  return (
    <main className="welcome-page relative min-h-screen overflow-hidden bg-[#F7F6F2] text-[#0E1E3A]">
      <style>{WELCOME_DARK_CSS}</style>
      {/* Ambient brand glow + light geometric texture - premium, never busy */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#1E63FF]/10 blur-3xl" />
        <div className="absolute right-[-10rem] top-40 h-[28rem] w-[28rem] rounded-full bg-[#5BC8FF]/15 blur-3xl" />
        <div className="absolute bottom-[-12rem] left-1/3 h-96 w-96 rounded-full bg-[#9CC2FF]/20 blur-3xl" />
        {/* Subtle dot-grid texture */}
        <div className="absolute inset-0 bg-[radial-gradient(#0E1E3A_1px,transparent_1px)] opacity-[0.04] [background-size:22px_22px]" />
        {/* Glow anchoring the corner emanation */}
        <div className="absolute -right-16 -top-16 h-72 w-72 rounded-full bg-[#1E63FF]/15 blur-3xl" />
        {/* Radar emanation from the top-right corner - arcs + fine rays sweeping into view */}
        <svg className="absolute right-0 top-0 h-[34rem] w-[34rem]" viewBox="0 0 400 400" fill="none" aria-hidden="true">
          {[110, 180, 250, 320, 390].map((r) => (
            <circle key={r} cx="400" cy="0" r={r} stroke="#1E63FF" strokeOpacity="0.12" strokeWidth="1" />
          ))}
          {[[0, 90], [0, 250], [150, 400], [320, 400]].map(([x, y]) => (
            <line key={`${x}-${y}`} x1="400" y1="0" x2={x} y2={y} stroke="#1E63FF" strokeOpacity="0.08" strokeWidth="1" />
          ))}
          <circle cx="400" cy="0" r="6" fill="#1E63FF" fillOpacity="0.2" />
        </svg>
      </div>

      {/* Safe-area padding: the iOS shell sets contentInset 'never', so the web layer owns
          the insets. Only the VERTICAL pads fold env() in here (py-6) - body already carries
          padding-left/right: env(safe-area-inset-left/right) in globals.css, so repeating the
          horizontal insets here would double-pad the landscape notch ears. px-5 stays flat. */}
      <div
        className="relative mx-auto flex min-h-screen max-w-[1180px] flex-col px-5 lg:px-[60px]"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.5rem)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.5rem)',
        }}
      >
        {/* Top bar - classic Vivacity.ai mark + Lyra product lockup */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={34} />
            <span className="text-[17px] font-semibold tracking-tight text-[#0E1E3A]">{BRAND_NAME}</span>
          </div>
          <div className="flex items-center gap-2">
            <GitHubHeaderLink />
            {supabaseConfigured ? (
              <Link href="/auth/login" className="inline-flex min-h-[44px] items-center rounded-full border border-line-strong bg-white/70 px-5 text-sm font-semibold hover:underline">
                Sign in
              </Link>
            ) : (
              <span className="text-sm font-medium text-[#5A6B82]">Solo · No sign-in</span>
            )}
          </div>
        </header>

        <section aria-labelledby="welcome-title" className="grid items-center gap-5 pb-[14px] pt-[26px] lg:grid-cols-[1fr_1.28fr] lg:gap-11 lg:pb-[26px] lg:pt-12">
          <div className="min-w-0">
            <h1 id="welcome-title" className="text-[clamp(1.875rem,9.6vw,36px)] font-[650] leading-[1.07] tracking-[-0.045em] lg:text-[46px]">
              Which stocks are<br />
              <span className="text-[#1E63FF]">bouncing back?</span>
            </h1>
            <p className="mt-[14px] max-w-[400px] text-[18px] leading-normal text-[#4a5a72]">Self-driving research on US tech stocks.</p>

            <div className="mt-[22px] grid gap-2 min-[360px]:grid-cols-2">
              <Link href={setupHref} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-control bg-gradient-to-r from-[#5b7cf0] via-[#43d18b] to-[#f3a33a] px-2 text-base font-semibold text-[#07090c] shadow-[0_8px_22px_-12px_rgba(30,99,255,0.55)] transition hover:brightness-105">
                {setupLabel} <ArrowRight size={17} aria-hidden="true" />
              </Link>
              {supabaseConfigured ? (
                <a href="/api/demo" className={exploreStyle}>
                  Look around
                </a>
              ) : (
                <ExploreFirstLink className={exploreStyle} label="Look around" />
              )}
            </div>
            <p className="mt-2 text-center text-[13px] text-[#5A6B82]">{RESEARCH_ONLY}</p>
            {soloMode && (
              <details className="group mt-3 rounded-xl border border-line bg-white/60 px-4 text-sm">
                <summary className="flex min-h-[48px] cursor-pointer items-center justify-between gap-2 font-medium">
                  Privacy and alerts in Solo
                  <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
                </summary>
                <div className="space-y-2 pb-3 leading-relaxed text-[#5A6B82]">
                  <p>Your book stays in this browser. It goes to our server only when you use the AI chat or the daily brief.</p>
                  <p>Solo shows changes in the app. For cloud sync and background alerts, use Community.</p>
                  <a href="https://lyra.vivacityai.com.au" className={`inline-flex min-h-[44px] items-center font-semibold text-[#1E63FF] hover:underline ${TAP_INLINE}`}>Open Community</a>
                </div>
              </details>
            )}
          </div>

          {/* The hero picture: GitHub's own preview of the repository, 1280 by 640, stored already compressed. Its size is set, so nothing moves as it loads. */}
          <div id="hero-preview" className="min-w-0 scroll-mt-6">
            <Image
              src="/landing/lyra.webp"
              alt="Lyra. Market intelligence that never sleeps."
              width={1280}
              height={640}
              priority
              unoptimized
              className="block h-auto w-full rounded-[14px] border border-[#7896be]/25 shadow-[0_18px_44px_rgba(20,50,110,0.16)] lg:rounded-[18px]"
            />
          </div>
        </section>

        <BuiltInTheOpen />
        <SelfDriving levels={levels({ soloMode, run })} />
        <WhatItReads cards={cards} wall={soloMode ? [] : feedWall()} soloMode={soloMode} />
        <TheModels run={run} />
        <AskLyra
          free={freePoolAvailable() ? freeModels(poolTargets()) : []}
          ownKey={ownKeyMakers(SUPPORTED_PROVIDERS)}
          checks={answerChecks(STOCK_OPS_GUARDS)}
          safetyTests={GOLDEN_CASES.length}
          modelsCompared={MODEL_POOL.candidates.length}
          soloMode={soloMode}
        />
        <DayWithLyra steps={daySteps({ soloMode, readsOn: accountReadsOn(), morning: DEFAULT_SCHEDULE.morning, evening: DEFAULT_SCHEDULE.evening })} soloMode={soloMode} />
        <ToolBands briefingOn={briefingIsOn()} />
        <InCharge cards={inCharge(soloMode)} />
        <TwoWaysIn soloMode={soloMode} entry={{ href: setupHref, label: setupLabel }} researchLine={RESEARCH_ONLY} />

        {/* Not drawn in welcome.html, so one tap deeper: the example screens and the roadmap. */}
        <div className="mb-8 divide-y divide-line border-y border-line">
          {[
            {
              id: 'why',
              label: 'A look inside Lyra',
              content: (
                <div className="mx-auto grid max-w-md items-center gap-5 lg:max-w-none lg:grid-cols-[1.35fr_1fr]">
                  <ArtisticTradingView />
                  <div id="lyra-tiles" className="grid scroll-mt-6 content-between gap-4">
                    <PortfolioTile />
                    <BriefTile />
                    <AlertTile soloMode={soloMode} />
                  </div>
                </div>
              ),
            },
            { id: 'goal', label: 'Lyra roadmap', content: <UltimateGoals soloMode={soloMode} /> },
          ].map(({ id, label, content }) => (
            <details id={id} key={id} className="group scroll-mt-6">
              <summary className="flex min-h-[56px] cursor-pointer items-center justify-between gap-2 text-base font-semibold">
                {label}
                <ChevronDown size={18} aria-hidden="true" className="group-open:rotate-180" />
              </summary>
              <div className="pb-8 pt-2">{content}</div>
            </details>
          ))}
        </div>

        {/* Footer */}
        <footer className="mt-auto flex flex-col items-center gap-[6px] border-t border-[#0E1E3A]/10 pt-3 text-center text-[13px] text-[#5A6B82]">
          <div className="flex flex-wrap items-center justify-center gap-x-2">
            <Link href="/privacy" className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]">Privacy</Link>
            <LegalLinks className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]" />
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]">GitHub</a>
            {supabaseConfigured && (
              <Link href="/subscribe" className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]">
                {subscriberBriefingIsOn() ? 'Evening briefing' : 'Briefing waitlist'}
              </Link>
            )}
          </div>
          <p>Lyra never trades for you.</p>
          <VersionBadge variant="light" showDate />
        </footer>
      </div>
    </main>
  );
}
