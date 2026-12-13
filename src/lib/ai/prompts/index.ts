/** Every prompt the app can send, for the eval sets and the version pins. */
import type { PromptSpec } from '@/lib/ai/model';
import { RESEARCH_ANALYST, TRADE_READINESS } from '@/lib/ai/run-agent';
import { CHAT_ANSWER } from './chat';
import { DAILY_BRIEF } from './daily-brief';
import { EXPLAIN_SIGNAL } from './explain-signal';
import { FINDINGS_VIEW } from './findings-view';
import { SCOUT_BRIEF } from './scout-brief';
import { SMART_MONEY_EXTRACTION } from './smart-money';
import { MARKET_STORY } from './market-story';

export const PROMPTS = {
  chat: CHAT_ANSWER,
  daily_brief: DAILY_BRIEF,
  explain_signal: EXPLAIN_SIGNAL,
  scout_brief: SCOUT_BRIEF,
  findings_view: FINDINGS_VIEW,
  research_analyst: RESEARCH_ANALYST,
  trade_readiness: TRADE_READINESS,
  smart_money: SMART_MONEY_EXTRACTION,
  market_story: MARKET_STORY,
} as const satisfies Record<string, Pick<PromptSpec<never, unknown>, 'feature' | 'promptVersion'>>;
