import { LogoTile } from '@/components/LogoTile';
import { AI_COMPANIES, type AiCompany } from '@/lib/ai/companies';

const IDS = Object.keys(AI_COMPANIES) as AiCompany[];
const NAMED = new RegExp(`\\b(${IDS.map((id) => AI_COMPANIES[id].name).join('|')})\\b`);

/** Words with each company they name drawn with its own mark, just before the name. The words do not change. */
export function MarkedText({ text }: { text: string }) {
  return text.split(NAMED).map((part, at) => {
    const id = at % 2 ? IDS.find((one) => AI_COMPANIES[one].name === part) : undefined;
    if (!id) return part;
    // The mark and its name never part at the end of a line.
    return (
      <span key={at} className="whitespace-nowrap">
        <span className="mr-[4px] inline-block align-[-5px]"><LogoTile company={id} size="small" /></span>
        {part}
      </span>
    );
  });
}
