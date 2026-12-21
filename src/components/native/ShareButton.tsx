'use client';

import { useEffect, useState } from 'react';
import { Check, Navigation, Share2 } from 'lucide-react';
import { Action, ICON } from '@/components/ScreenKit';
import { absoluteShareUrl, shareCapability, shareLink, type ShareLinkData } from '@/lib/native/share';

interface ShareButtonProps extends ShareLinkData {
  /**
   * 'header' matches SaveButton's scale; 'toolbar' matches PineExportButton's; 'wide' is the kit's quiet
   * full-width button, as practice-track-record.html draws Share at the foot of a page.
   */
  variant?: 'header' | 'toolbar' | 'wide';
  /**
   * Also show where there is no share sheet but the link can be copied (most laptop browsers), and copy it:
   * More about draws Share on every screen (mockups/ticker-more.html).
   */
  copyWithoutSheet?: boolean;
}

/**
 * Share a page via the system share sheet. Unless `copyWithoutSheet`, renders ONLY where navigator.share
 * exists (iOS Safari, the native shell, Android Chrome, desktop Safari/Chrome/
 * Edge) - hidden everywhere else per the brief, so clipboard-only browsers see
 * no new affordance. Detection happens client-side after mount, so server and
 * client HTML always match. If the sheet errors mid-share, shareLink falls back
 * to clipboard ('Copied' beat, same as PineExportButton) and, failing even
 * that, a copyable prompt - never a silent no-op.
 */
export function ShareButton({ title, text, url, variant = 'header', copyWithoutSheet = false }: ShareButtonProps) {
  const [supported, setSupported] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const can = shareCapability();
    if (can === 'share' || (copyWithoutSheet && can === 'clipboard')) setSupported(true);
  }, [copyWithoutSheet]);

  if (!supported) return null;

  const share = async () => {
    const outcome = await shareLink({ title, text, url });
    if (outcome === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } else if (outcome === 'failed') {
      window.prompt('Copy the link:', absoluteShareUrl(url));
    }
  };
  // Inside a row that is itself a link, a tap shares and goes nowhere else.
  const onClick = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void share();
  };

  if (variant === 'wide') {
    return (
      <Action quiet wide onClick={() => void share()}>
        {copied ? <Check aria-hidden size={ICON.body} strokeWidth={ICON.stroke} /> : <Navigation aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />}
        {copied ? 'Copied' : 'Share'}
      </Action>
    );
  }

  const scale =
    variant === 'header'
      ? 'gap-1.5 rounded-md px-2 py-1 text-xs tracking-[0.1em]'
      : 'gap-1 rounded px-1.5 py-1 text-xs font-semibold tracking-[0.08em]';
  const iconSize = variant === 'header' ? 13 : 12;

  return (
    <button
      type="button"
      onClick={onClick}
      title={`Share ${title}`}
      className={`inline-flex min-h-[44px] items-center border font-mono uppercase transition ${scale} ${
        copied
          ? 'border-positive/50 bg-positive-tint text-positive'
          : 'border-line-strong bg-panel text-ink-3 hover:border-line-hair hover:text-ink'
      }`}
    >
      {copied ? <Check size={iconSize} /> : <Share2 size={iconSize} />}
      {copied ? 'Copied' : 'Share'}
    </button>
  );
}
