/**
 * Who watches the watchers: each of these gates is run for real on a throwaway clone of the repo,
 * once as it is (green) and once with a defect planted (red). A gate that has quietly become
 * always-pass fails here. version-bump, migrations and schema-drift are pinned in gate-logic.test.mjs.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repo = process.cwd();
let clone;

beforeAll(() => {
  clone = mkdtempSync(join(tmpdir(), 'lyra-gates-'));
  // Tracked and new files, as the gate would see them in a checkout. A copy-on-write clone where
  // the filesystem offers one.
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: repo, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  for (const file of files.split('\0')) {
    if (!file || file === 'node_modules' || !existsSync(join(repo, file))) continue;
    mkdirSync(dirname(join(clone, file)), { recursive: true });
    copyFileSync(join(repo, file), join(clone, file), constants.COPYFILE_FICLONE);
  }
}, 120_000);

afterAll(() => rmSync(clone, { recursive: true, force: true }));

const run = (gate, { args = [], env = {} } = {}) => {
  const clean = { ...process.env };
  for (const name of ['SUPABASE_POOLER_URL', 'SUPABASE_DB_URL', 'DATABASE_URL']) delete clean[name];
  const result = spawnSync(process.execPath, [join(clone, 'scripts', gate), ...args], { cwd: clone, encoding: 'utf8', env: { ...clean, ...env } });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};

/** Change one file of the clone, run, and put it back. */
function withDefect(file, damage, gate) {
  const path = join(clone, file);
  const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
  const after = damage(before ?? '');
  expect(after).not.toBe(before);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, after);
  try {
    return run(gate);
  } finally {
    if (before === null) rmSync(path);
    else writeFileSync(path, before);
  }
}

const GATES = ['check-onboarding-parity.mjs', 'check-onboarding-contract.mjs', 'check-skill-chains.mjs', 'check-ledgers.mjs', 'check-loops.mjs', 'check-guard-lock.mjs', 'check-ai-map.mjs'];

describe('the gates pass on the repo as it is', () => {
  it.each(GATES)('%s', (gate) => {
    expect(run(gate)).toMatchObject({ status: 0 });
  });
});

describe('each gate goes red on the thing it exists to catch', () => {
  it('onboarding parity: the served companion falls behind the source', () => {
    const result = withDefect('public/setup-companion.html', (html) => `${html}<!-- stale -->`, 'check-onboarding-parity.mjs');
    expect(result.status).toBe(1);
    expect(result.output).toContain('out of sync');
  });

  it('onboarding contract: an answer is collected and then dropped from the voice', () => {
    const result = withDefect('src/lib/ai/chat-context.ts', (code) => code.replaceAll('beginnerLearningStyle', 'ignored'), 'check-onboarding-contract.mjs');
    expect(result.status).toBe(1);
    expect(result.output).toContain('deriveTone ignores');
  });

  it('skill chains: the map names a path that does not exist', () => {
    const result = withDefect(
      'SKILL-CHAIN.md',
      (md) => md.replace('<!-- chain-coverage:end -->', '| Ghost | `src/lib/not-there` | ai-quality |\n<!-- chain-coverage:end -->'),
      'check-skill-chains.mjs',
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain('src/lib/not-there');
  });

  it('skill chains: a new code section nobody owns', () => {
    const result = withDefect('src/lib/zz-unowned/thing.ts', () => 'export const thing = 1;\n', 'check-skill-chains.mjs');
    expect(result.status).toBe(1);
    expect(result.output).toContain('zz-unowned');
  });

  it('guard lock: a guard loosened without its lock', () => {
    const result = withDefect('workers/stock_scanner/ai_read_guard.py', (code) => `${code}\n# loosened\n`, 'check-guard-lock.mjs');
    expect(result.status).toBe(1);
    expect(result.output).toContain('changed: workers/stock_scanner/ai_read_guard.py');
  });

  it('guard lock: a new guard file nobody locked', () => {
    const result = withDefect('contracts/guardrails/zz-new.json', () => '{ "loose": true }\n', 'check-guard-lock.mjs');
    expect(result.status).toBe(1);
    expect(result.output).toContain('new guard file, not in the lock: contracts/guardrails/zz-new.json');
  });

  describe('AI map: the public page and the code disagree', () => {
    const PARTS = 'src/lib/ai/system-map/parts.ts';
    it.each([
      ['a part on the page that nothing proves', PARTS, (code) => code.replace("{ id: 'ask', name: 'Ask'", "{ id: 'ghost', name: 'Ghost', state: 'working', today: ['Is not there.'] },\n      { id: 'ask', name: 'Ask'"), '"ghost" is on the page and has no proof'],
      ['a night job on the page that no longer runs', '.github/workflows/free-briefing.yml', (yml) => yml.replaceAll('- cron:', '- never:'), '"evening-news" says it is working'],
      ['a job in the code that the page leaves out', 'src/lib/ai/ai-components.json', (json) => json.replace('"components": {', '"components": { "ghost_job": { "mode": "open", "runs": "app" },'), 'a model does "ghost_job" and the page does not show it'],
      ['a part marked not built that has been built', 'src/lib/ai/bad-press.ts', () => 'export {};\n', '"bad-press" says it is planned, and the code now has it'],
    ])('%s', (_name, file, damage, says) => {
      const result = withDefect(file, damage, 'check-ai-map.mjs');
      expect(result.status).toBe(1);
      expect(result.output).toContain(says);
    });
  });

  it('ledgers: a line that no longer parses', () => {
    const result = withDefect('harness-incidents.jsonl', (text) => `${text}{not json\n`, 'check-ledgers.mjs');
    expect(result.status).toBe(1);
    expect(result.output).toContain('invalid JSON');
  });
});

describe('the loop map', () => {
  const loops = (file, damage) => {
    const result = withDefect(file, damage, 'check-loops.mjs');
    expect(result.status).toBe(1);
    return result.output;
  };

  it('a new table with no loop entry', () => {
    expect(loops('supabase/migrations/999_zz.sql', () => 'create table public.zz_orphan (id int);\n')).toContain('zz_orphan exists but has no row');
  });

  it('a new workflow with no loop entry', () => {
    expect(loops('.github/workflows/zz-orphan.yml', () => 'name: zz\n')).toContain('zz-orphan.yml exists but has no row');
  });

  it('a table the schema has dropped', () => {
    expect(loops('supabase/migrations/999_zz.sql', () => 'drop table if exists public.chat_turns;\n')).toContain('names chat_turns, which does not exist');
  });

  it('a workflow the document still names after it has gone', () => {
    expect(loops('LOOPS.md', (md) => `${md}\nSee gone-job.yml.\n`)).toContain('gone-job.yml, which is not a workflow');
  });

  it('a row pointing at a loop that is not there, or at none without a reason', () => {
    expect(loops('LOOPS.md', (md) => md.replace('| `chat_turns` | 8 |', '| `chat_turns` | 42 |'))).toContain('loop "42"');
    expect(loops('LOOPS.md', (md) => md.replace(/\| `activation_events` \| none \| [^|]+ \|/, '| `activation_events` | none |  |'))).toContain('without saying why');
  });
});

describe('data economics', () => {
  /** A stand-in for psql: every monitored table exists, and the database is as big as we say. */
  function fakePsql(dbMb) {
    const gate = readFileSync(join(clone, 'scripts/check-data-economics.mjs'), 'utf8');
    const tables = {};
    for (const [, table, column] of gate.matchAll(/table: '([a-z_]+)', ageColumn: '([a-z_]+)'/g)) tables[table] = [column];
    const bin = join(clone, `fake-bin-${dbMb}`);
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, 'psql'),
      `#!${process.execPath}\nconst q = process.argv.at(-1);\nconsole.log(q.includes('information_schema') ? ${JSON.stringify(JSON.stringify(tables))} : JSON.stringify({ db_bytes: ${dbMb} * 1024 * 1024, tables: [] }));\n`,
    );
    chmodSync(join(bin, 'psql'), 0o755);
    return { PATH: `${bin}:${process.env.PATH}`, DATABASE_URL: 'postgres://fixture@127.0.0.1:1/none' };
  }

  it('fails rather than skips when the database is required and missing', () => {
    expect(run('check-data-economics.mjs', { args: ['--require-db'] }).status).toBe(1);
  });

  it('passes a small database and fails one over the tripwire', () => {
    expect(run('check-data-economics.mjs', { args: ['--require-db'], env: fakePsql(50) }).status).toBe(0);
    const over = run('check-data-economics.mjs', { args: ['--require-db'], env: fakePsql(400) });
    expect(over.status).toBe(1);
    expect(over.output).toContain('tripwire');
  });
});
