/** Every eval set under lyra-evals/: the app's in sets/, the messaging lane's in messaging/. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { EvalSet } from '@/lib/ai/eval/features';

export const SET_FOLDERS = ['sets', 'messaging'];

export function loadEvalSets(evalsRoot: string): EvalSet[] {
  return SET_FOLDERS.flatMap((folder) => {
    const dir = join(evalsRoot, folder);
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .sort()
      .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as EvalSet);
  });
}
