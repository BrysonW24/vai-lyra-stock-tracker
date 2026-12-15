import { TAP_INLINE } from '@/lib/tap';
import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ExploreFirstLink } from '@/components/simple/ExploreFirstLink';
import { ArrowRight, ChevronDown, Mail, ShieldCheck } from 'lucide-react';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { BrandLogo } from '@/components/BrandLogo';
import { VersionBadge } from '@/components/VersionBadge';
import { BrandHeroGlass } from '@/components/BrandHeroGlass';
import { ArtisticTradingView } from '@/components/ArtisticTradingView';
import { PortfolioTile, BriefTile, AlertTile } from '@/components/FeatureTiles';
import { subscriberBriefingIsOn } from '@/lib/briefing-schedule';
import { UltimateGoals } from '@/components/landing/UltimateGoals';
import { ModelsShowcase } from '@/components/landing/ModelsShowcase';
import { LegalLinks } from '@/components/LegalLinks';
import { BRAND_NAME } from '@/lib/brand';
import { getWelcomeEntry } from '@/lib/welcome-entry';
import { WELCOME_DARK_CSS } from './welcome-theme';

export const metadata: Metadata = {
  title: { absolute: `Welcome · ${BRAND_NAME}` },
  description: 'Track US tech stocks with recovery scores, watchlists and plain-English explanations.',
};

// Light premium "Vivacity.ai" brand surface - the calm front door before the dark command
// centre. See onboarding-aesthetic-prompt.md. Palette grounded in the classic Vivacity mark:
// cream #F7F6F2 · navy #0E1E3A · electric blue #1E63FF · icy cyan #5BC8FF.
const exploreStyle = 'inline-flex min-h-[48px] items-center justify-center rounded-control border border-line-strong bg-white/70 px-2 text-base font-medium';

export default async function WelcomePage() {
  // When Supabase auth is configured, account creation is the start of setup (sign up -> confirm ->
  // onboard), and middleware gates /onboarding behind a signed-in user. In demo mode there's no auth,
  // so the CTA goes straight to onboarding (which the demo middleware allows). Picking the right
  // target here is what makes "Set up my console" actually work instead of bouncing to /welcome.
  const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const soloOnboarded = !supabaseConfigured && (await cookies()).get('lyra_onboarded')?.value === '1';
  const { href: setupHref, label: setupLabel } = getWelcomeEntry(supabaseConfigured, soloOnboarded);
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
        className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-5"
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
          {supabaseConfigured ? (
            <Link href="/auth/login" className="inline-flex min-h-[44px] items-center rounded-full border border-line-strong bg-white/70 px-5 text-sm font-semibold hover:underline">
              Sign in
            </Link>
          ) : (
            <span className="text-sm font-medium text-[#5A6B82]">Solo · No sign-in</span>
          )}
        </header>

        <section aria-labelledby="welcome-title" className="grid items-center gap-x-10 gap-y-4 pb-4 pt-9 sm:pt-14 lg:flex-1 lg:grid-cols-2 lg:py-16">
          <div className="mx-auto w-full min-w-0 max-w-md lg:mx-0">
            <h1 id="welcome-title" className="text-[clamp(1.875rem,9.8vw,3rem)] font-semibold leading-[1.07] tracking-[-0.045em]">
              Which stocks are<br />
              <span className="text-[#1E63FF]">bouncing back?</span>
            </h1>
            <p className="mt-4 max-w-sm text-balance text-base leading-relaxed text-[#5A6B82]">
              Lyra ranks US tech stocks by momentum, trend and volume.
            </p>

            <div className="mt-6 grid gap-2 min-[360px]:grid-cols-2">
              <Link href={setupHref} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-control bg-gradient-to-r from-[#5b7cf0] via-[#43d18b] to-[#f3a33a] px-2 text-base font-semibold text-[#07090c] shadow-[0_8px_22px_-12px_rgba(30,99,255,0.6)] hover:brightness-110">
                {setupLabel} <ArrowRight size={17} aria-hidden="true" />
              </Link>
              {supabaseConfigured ? (
                <a href="/api/demo" className={exploreStyle}>
                  Look around first
                </a>
              ) : (
                <ExploreFirstLink className={exploreStyle} />
              )}
            </div>
            {supabaseConfigured && (
              <p className="mt-2 text-center text-[13px] text-[#5A6B82]">Read-only demo. Sign up to save.</p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 text-sm font-medium sm:gap-x-7">
              <Link href="/telegram" prefetch={false} className="inline-flex min-h-[44px] items-center gap-2 hover:underline">
                <ChannelLogo channel="telegram" size={22} />
                Telegram setup
              </Link>
              {supabaseConfigured && (
                <Link href="/subscribe" className="inline-flex min-h-[44px] items-center gap-2 hover:underline">
                  <Mail size={19} aria-hidden="true" className="text-[#1E63FF]" />
                  {subscriberBriefingIsOn() ? 'Evening briefing' : 'Briefing waitlist'}
                </Link>
              )}
            </div>
            <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[13px] text-[#5A6B82]">
              <ShieldCheck size={14} className="shrink-0" aria-hidden="true" />
              Research only. Not financial advice.
            </p>
            {!supabaseConfigured && (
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

          {/* Glass-perspective brand hero - matches the Vivacity.ai brand-image style */}
          <div id="hero-preview" className="hidden min-w-0 scroll-mt-6 justify-center sm:flex lg:justify-end">
            <BrandHeroGlass />
          </div>
        </section>

        <section id="why" aria-labelledby="welcome-examples" className="scroll-mt-6 pb-8 pt-3 sm:pt-8">
          <h2 id="welcome-examples" className="sr-only sm:not-sr-only sm:mb-5 sm:text-2xl sm:font-semibold sm:tracking-tight sm:text-[#0E1E3A] md:text-3xl">
            A look inside Lyra
          </h2>
          <div className="mx-auto grid max-w-md items-center gap-5 lg:max-w-none lg:grid-cols-[1.35fr_1fr]">
            <ArtisticTradingView />
            <div id="lyra-tiles" className="grid scroll-mt-6 content-between gap-4">
              <PortfolioTile />
              <BriefTile />
              <AlertTile soloMode={!supabaseConfigured} />
            </div>
          </div>
        </section>

        <div className="mb-8 divide-y divide-line border-y border-line">
          {[
            { id: 'models', label: 'How the six models work', content: <ModelsShowcase /> },
            { id: 'goal', label: 'Lyra roadmap', content: <UltimateGoals soloMode={!supabaseConfigured} /> },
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
        <footer className="mt-auto flex flex-col items-center gap-3 border-t border-[#0E1E3A]/10 pt-5 text-center text-[13px] text-[#5A6B82]">
          <div className="flex flex-wrap items-center justify-center gap-x-2">
            <Link href="/privacy" className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]">Privacy</Link>
            <LegalLinks className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]" />
            <Link href={setupHref} className="inline-flex min-h-[44px] items-center px-3 transition hover:text-[#0E1E3A]">{setupLabel}</Link>
          </div>
          <VersionBadge variant="light" showDate />
          <p>© {new Date().getFullYear()} {BRAND_NAME}. Lyra never trades for you.</p>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-[0.14em] text-[#5A6772]">Built by</span>
            <span className="grid h-5 w-5 place-items-center overflow-hidden rounded-md border border-black/5 bg-white shadow-sm">
              <Image src="/brand/vivacity-logo-classic.png" alt="Vivacity.ai" width={16} height={16} />
            </span>
            <span className="text-xs font-semibold text-[#0E1E3A]">Vivacity.ai</span>
          </div>
        </footer>
      </div>
    </main>
  );
}
