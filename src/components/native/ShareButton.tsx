'use client';

import { useEffect, useState } from 'react';
import { Check, Navigation, Share } from 'lucide-react';
import { Action, ICON } from '@/components/ScreenKit';
import { absoluteShareUrl, shareCapability, shareLink, type ShareLinkData } from '@/lib/native/share';

interface ShareButtonProps extends ShareLinkData {
  /**
   * Both are the kit's quiet button. 'header' sits beside Save, as ticker-more.html draws it; 'wide' is
   * full width, as practice-track-record.html draws Share at the foot of a page.
   */
  variant?: 'header' | 'wide';
  /**
   * Also show where there is no share sheet but the link can be copied (most laptop browsers), and copy it:
   * More about draws Share on every screen (mockups/ticker-more.html).
   */
  copyWithoutSheet?: boolean;
  /**
   * Names what the wide button sends, where a page also holds something private (Track Record: "Share the score
   * test", beside a reader's own trades). Drawn with the share mark, as practice-track-record-pretend-trades-v3 has it.
   */
  label?: string;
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
export function ShareButton({ title, text, url, variant = 'header', copyWithoutSheet = false, label }: ShareButtonProps) {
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

  if (variant === 'wide') {
    const Mark = copied ? Check : label ? Share : Navigation;
    return (
      <Action quiet wide onClick={() => void share()}>
        <Mark aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
        {copied ? 'Copied' : (label ?? 'Share')}
      </Action>
    );
  }

  const Icon = copied ? Check : Share;
  return (
    <Action quiet onClick={() => void share()}>
      <Icon aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
      {copied ? 'Copied' : 'Share'}
    </Action>
  );
}
