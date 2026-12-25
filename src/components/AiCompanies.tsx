import { LogoTile } from '@/components/LogoTile';
import { AI_COMPANIES, type AiCompany } from '@/lib/ai/companies';

/** "Free, run by Cloudflare or Groq", each company's own mark beside its name. */
export function AiCompanies({ label, ids }: { label: string; ids: AiCompany[] }) {
  return (
    <p className="flex flex-wrap items-center gap-x-[8px] gap-y-[6px] text-xs text-ink-3">
      <span>{label}</span>
      {ids.map((id, at) => (
        <span key={id} className="inline-flex items-center gap-[6px]">
          {at ? <span>{' or '}</span> : ' '}
          <LogoTile company={id} size="small" />
          <span className="font-semibold text-ink-2">{AI_COMPANIES[id].name}</span>
        </span>
      ))}
    </p>
  );
}
