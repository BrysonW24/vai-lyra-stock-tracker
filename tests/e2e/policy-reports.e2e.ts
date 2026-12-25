import { asReturningVisitor, expect, test } from './support';

/** The page policy names a report address, and the address answers. Read in both engines. */
test('the page policy names where its reports go, and that address answers', async ({ page, problems }) => {
  await asReturningVisitor(page);
  const answer = await page.goto('/themes');
  const policy = answer!.headers()['content-security-policy-report-only'] ?? '';
  expect(policy).toMatch(/(^|;\s*)report-uri \/api\/csp-report(;|$)/);

  const report = await page.request.post('/api/csp-report', {
    headers: { 'content-type': 'application/csp-report' },
    data: JSON.stringify({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'https://example.com/a.png' } }),
  });
  expect(report.status()).toBe(204);
  expect(problems).toEqual([]);
});
