'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles, MessageSquarePlus, ChevronRight } from 'lucide-react';
import { ChatWidget } from './chat/ChatWidget';
import { FeedbackWidget } from './FeedbackWidget';
import { OPEN_LAUNCHER_EVENT, type CardAsk, type LauncherRequest } from '@/lib/launcher-events';

type Slot = 'chat' | 'feedback';

const SLOTS: { id: Slot; label: string; icon: typeof Sparkles; accent: string; ring: string; bg: string }[] = [
  { id: 'chat', label: 'Ask Lyra', icon: Sparkles, accent: 'text-pending', ring: 'hover:border-pending/45', bg: 'bg-blue-tint' },
  { id: 'feedback', label: 'Feedback', icon: MessageSquarePlus, accent: 'text-accent', ring: 'hover:border-accent/45', bg: 'bg-accent-tint' },
];

/**
 * Dual launcher - one floating control carrying two actions (Ask Lyra + Feedback) on a
 * little carousel. Swipe the pill (or tap the dots / the swap chevron) to bring the other
 * action forward; tap the pill to open it. Owns the open state for both sheets so only one
 * floating control sits in the corner. Replaces the standalone feedback button.
 */
export function DualLauncher({ floating = true, pageFigures = false }: { floating?: boolean; pageFigures?: boolean } = {}) {
  const [active, setActive] = useState<Slot>('chat');
  const [chatOpen, setChatOpen] = useState(false);
  /** The question a card opened the chat with, until the chat closes. A new tap is a new object, even with the same words. */
  const [ask, setAsk] = useState<CardAsk | undefined>(undefined);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const touchX = useRef<number | null>(null);

  const flip = () => setActive((a) => (a === 'chat' ? 'feedback' : 'chat'));
  const open = () => (active === 'chat' ? setChatOpen(true) : setFeedbackOpen(true));

  // Audit V5B-032: the label stays what the reader chose. (A 30-second nudge used to swap it to
  // Feedback for two seconds, so the same pill read two different things.)

  useEffect(() => {
    const onOpen = (event: Event) => {
      const { slot, ask: asked } = (event as CustomEvent<LauncherRequest>).detail;
      if (slot === 'feedback') {
        setFeedbackOpen(true);
        return;
      }
      setAsk(asked ? { ...asked } : undefined);
      setChatOpen(true);
    };
    // A replay can be requested from outside Home. Never leave a second sheet underneath it.
    const onTour = () => {
      setChatOpen(false);
      setAsk(undefined);
      setFeedbackOpen(false);
    };
    window.addEventListener(OPEN_LAUNCHER_EVENT, onOpen);
    window.addEventListener('lyra:tour-open:shown', onTour);
    return () => {
      window.removeEventListener(OPEN_LAUNCHER_EVENT, onOpen);
      window.removeEventListener('lyra:tour-open:shown', onTour);
    };
  }, []);

  const slot = SLOTS.find((s) => s.id === active)!;
  const Icon = slot.icon;

  return (
    <>
      {floating && (
        <>
          {/* Audit V5B-032: a clear strip at the foot of every page on a laptop, so the floating pill never
              sits on the page's last button. The pill only shows from xl up, and so does this. */}
          <div aria-hidden="true" data-testid="launcher-clearance" className="hidden h-20 xl:block" />
          <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-40 hidden flex-col items-center gap-1.5 xl:bottom-4 xl:flex">
            {/* position dots - a cue only: 6px is no tap target, and the chevron and swipe switch */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {SLOTS.map((s) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all ${active === s.id ? `w-4 ${s.id === 'chat' ? 'bg-pending' : 'bg-accent'}` : 'w-1.5 bg-line-hair'}`}
                />
              ))}
            </div>

            {/* the carousel pill */}
            <div
              className="overflow-hidden rounded-full"
              onTouchStart={(e) => {
                touchX.current = e.touches[0].clientX;
              }}
              onTouchEnd={(e) => {
                if (touchX.current == null) return;
                const dx = e.changedTouches[0].clientX - touchX.current;
                if (Math.abs(dx) > 28) flip();
                touchX.current = null;
              }}
            >
              <div
                key={active}
                className="flex items-center gap-0.5 rounded-full border border-line bg-chrome/80 pl-0.5 pr-1 shadow-[0_12px_34px_-12px_rgba(0,0,0,0.85)] backdrop-blur-xl"
                style={{ animation: 'tableRowSlide 220ms ease-out' }}
              >
                <button
                  type="button"
                  onClick={open}
                  aria-label={`Open ${slot.label}`}
                  className={`inline-flex items-center gap-1.5 rounded-full ${slot.bg} px-3 py-2 [@media(pointer:coarse)]:min-h-11 text-xs font-semibold text-ink-title transition border border-transparent ${slot.ring}`}
                >
                  <Icon size={15} className={slot.accent} /> {slot.label}
                </button>
                <button
                  type="button"
                  onClick={flip}
                  aria-label="Switch action"
                  className="grid h-7 w-6 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:min-w-11 place-items-center rounded-full text-ink-dim transition hover:text-ink-title"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      <ChatWidget open={chatOpen} ask={ask} pageFigures={pageFigures} onClose={() => { setChatOpen(false); setAsk(undefined); }} />
      <FeedbackWidget open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </>
  );
}
