import { asReturningVisitor, expect, test } from './support';

/**
 * The page's policy is sent in report-only form. With nowhere to report, it does nothing, and Safari's engine says
 * so with an error in the console on a page: that is what turned Back in Themes red there (25 Dec 2026). The policy
 * now names an address, and the address answers.
 */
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
