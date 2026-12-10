import { describe, it, expect } from 'vitest';
import { findViolations, isUseClient, isComponentName, namedImports } from '../client-boundary.mjs';

/**
 * Row 336 (audit V2-B29): the #167 crash was a server page calling a helper it imported from a
 * 'use client' module, and it passed 2,534 unit tests because the module was mocked. These pin the
 * static check going RED on that shape and GREEN on the legal ones.
 */
const CLIENT_HELPER = "'use client';\nexport function formatThing(x) { return x; }\nexport const LIMIT = 3;\nexport function Chart() { return null; }\nexport function useThing() {}\n";

const repo = (extra) =>
  new Map([
    ['src/components/helper.tsx', CLIENT_HELPER],
    ...Object.entries(extra),
  ]);

describe('client boundary', () => {
  it('flags a server page that imports a function from a use-client module (the #167 shape)', () => {
    const v = findViolations(repo({ 'src/app/x/page.tsx': "import { formatThing } from '@/components/helper';\nexport default function P() { return formatThing(1); }" }));
    expect(v).toEqual([{ file: 'src/app/x/page.tsx', from: 'src/components/helper.tsx', names: ['formatThing'] }]);
  });

  it('flags constants and hooks too, but not components or types', () => {
    const v = findViolations(
      repo({
        'src/app/x/page.tsx': "import { Chart, LIMIT, useThing } from '@/components/helper';\nimport type { Props } from '@/components/helper';\nimport { type Other } from '@/components/helper';\n",
      }),
    );
    expect(v[0].names).toEqual(['LIMIT', 'useThing']);
  });

  it('follows a server component, and a route handler, but not a client entry', () => {
    const v = findViolations(
      repo({
        'src/app/x/page.tsx': "import Card from '../../components/Card';\nexport default Card;",
        'src/components/Card.tsx': "import { formatThing } from './helper';\nexport default function Card() { return formatThing(1); }",
        'src/app/api/r/route.ts': "import { LIMIT } from '@/components/helper';\nexport const GET = () => LIMIT;",
        'src/app/y/page.tsx': "'use client';\nimport { formatThing } from '@/components/helper';\nexport default function Y() { return formatThing(1); }",
      }),
    );
    expect(v.map((x) => x.file).sort()).toEqual(['src/app/api/r/route.ts', 'src/components/Card.tsx']);
  });

  it('does not walk plain .ts helpers (shared by server and client, they may hold client imports they never call here)', () => {
    const v = findViolations(
      repo({
        'src/app/x/route.ts': "import { WEEK } from '@/lib/mixed';\nexport const GET = () => WEEK;",
        'src/lib/mixed.ts': "import { formatThing } from '@/components/helper';\nexport const WEEK = 7;\nexport const f = () => formatThing(1);",
      }),
    );
    expect(v).toEqual([]);
  });

  it('is clean when the server only renders components', () => {
    expect(findViolations(repo({ 'src/app/x/page.tsx': "import { Chart } from '@/components/helper';\nexport default () => <Chart />;" }))).toEqual([]);
  });

  it('reads the directive after comments and ignores one that is not first', () => {
    expect(isUseClient("/* x */\n// y\n'use client'\nexport {}")).toBe(true);
    expect(isUseClient("import a from 'a';\n'use client';")).toBe(false);
  });

  it('tells components from values and reads aliased imports', () => {
    expect(isComponentName('Chart')).toBe(true);
    expect(['LIMIT', 'formatThing', 'useThing'].some(isComponentName)).toBe(false);
    expect(namedImports("import { a as b, type C, D } from './x';")).toEqual([{ specifier: './x', names: ['a', 'D'] }]);
  });
});
