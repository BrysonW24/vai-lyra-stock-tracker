'use client';

import { Sparkles } from 'lucide-react';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { openLauncher } from '@/lib/launcher-events';

/**
 * "Ask Lyra" on Home (home-widgets-extras.html): always the same one row, and it opens Ask. Who answers, what is
 * sent and the way to a key of your own are said there and in AI settings. With no model at all Ask still answers
 * with the scan's figures, so the row is true for every reader.
 */
export function SimpleAsk() {
  return <SimpleSection title="Ask Lyra" icon={Sparkles} group="research" sub="About any name or your book" onOpen={() => openLauncher('chat')} linkLabel="Ask Lyra" />;
}
