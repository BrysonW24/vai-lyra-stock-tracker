/**
 * The companies the AI screens name, each with its own mark where Lyra holds one. The files are the ones the
 * landing page already serves, so the browser asks nobody else for a logo.
 *
 * A company with no `logo` gets the kit's neutral letters (LogoTile). xAI has none on purpose: the one
 * file Lyra held for it drew the X of SpaceX. The SEC, a part of the US government, has none either.
 */
export type AiCompany = 'openai' | 'google' | 'openrouter' | 'anthropic' | 'xai' | 'cloudflare' | 'groq' | 'yahoo' | 'sec' | 'telegram';

export const AI_COMPANIES: Record<AiCompany, { name: string; logo?: string }> = {
  openai: { name: 'OpenAI', logo: '/landing/ai/openai.png' },
  google: { name: 'Gemini', logo: '/landing/ai/gemini.png' },
  openrouter: { name: 'OpenRouter', logo: '/landing/ai/openrouter.png' },
  anthropic: { name: 'Claude', logo: '/landing/ai/claude.png' },
  xai: { name: 'xAI' },
  cloudflare: { name: 'Cloudflare', logo: '/landing/ai/cloudflare.png' },
  groq: { name: 'Groq', logo: '/landing/ai/groq.png' },
  yahoo: { name: 'Yahoo Finance', logo: '/landing/sources/yahoo-finance.png' },
  sec: { name: 'SEC' },
  telegram: { name: 'Telegram', logo: '/logos/telegram.svg' },
};

/** Who runs the free models, as the sentence "hosted by Cloudflare or Groq" names them. */
export const FREE_MODEL_HOSTS: AiCompany[] = ['cloudflare', 'groq'];
