import type { Metadata } from 'next';
import { ListCard } from '@/components/ScreenKit';
import { CardPage, CardSource, NameRow } from '@/components/transparency/CardRows';
import { helperName, neverGivenWords, toolWords } from '@/components/transparency/cardWords';
import { AGENT_TOOL_MATRIX, FORBIDDEN_TOOLS, WIRED_AI_AGENT_NAMES } from '@/lib/ai/policy';

export const metadata: Metadata = {
  title: 'What each helper can use',
  description: "What each of Lyra's AI helpers is allowed to use, and what no helper is ever given.",
};

/**
 * What each helper can use, as transparency.html draws it: a card a helper with its tools in plain
 * words, then the tools no helper may have. Read from the policy that enforces the grants, the same
 * lists the system card carries. Only helpers that do work today are listed: one the policy declares
 * but nothing calls (the alert writer) is not shown as a helper Lyra has.
 */
export default function HelpersPage() {
  return (
    <CardPage title="What each helper can use" sub="Each gets only what its job needs" backHref="/transparency/rules">
      {WIRED_AI_AGENT_NAMES.map((agent) => (
        <ListCard key={agent} title={helperName(agent)}>
          {AGENT_TOOL_MATRIX[agent].map((tool) => (
            <NameRow key={tool} name={toolWords(tool)} />
          ))}
        </ListCard>
      ))}
      <ListCard title="Never given to any helper">
        {FORBIDDEN_TOOLS.map((tool) => (
          <NameRow key={tool} name={neverGivenWords(tool)} />
        ))}
      </ListCard>
      <CardSource href="/transparency" />
    </CardPage>
  );
}
