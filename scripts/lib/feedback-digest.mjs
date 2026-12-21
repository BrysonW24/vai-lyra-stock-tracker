/**
 * The daily feedback digest: one comment on one pinned issue saying which issues readers raised from the app,
 * changed and closed since the last one, by kind. Counting and wording are code; no model reads anything.
 *
 * It never copies a reader's words, not even a title. GitHub keeps the old text of an edited comment for
 * anyone to read, so a title copied here would outlive the issue a reader asked to have removed.
 */

export const DIGEST_LABEL = 'feedback-digest';
export const DIGEST_TITLE = 'Feedback digest';
const DAY_MS = 86_400_000;
/** On every issue the app files (issue.ts). Only these are counted. */
const BETA_LABEL = 'beta';
/** The three kinds the feedback box labels an issue with, in the order they are listed. */
const KINDS = ['bug', 'enhancement', 'feedback'];
/** GitHub refuses a comment over 65,536 characters. Four full lists of this many stay well under it. */
const MOST_PER_LIST = 70;

/** Every label the feedback box and this digest use. A missing one is made; one that exists is never changed. */
export const LABELS = [
  { name: 'bug', color: 'd73a4a', description: "Something isn't working" },
  { name: 'enhancement', color: 'a2eeef', description: 'New feature or request' },
  { name: 'feedback', color: '1E63FF', description: 'Sent from the feedback box in the Lyra app' },
  { name: 'beta', color: '8250DF', description: 'Raised by a beta reader from inside the app' },
  { name: DIGEST_LABEL, color: 'ededed', description: 'The daily summary of what was raised, changed and closed' },
];

const DIGEST_BODY = `One comment a day, written by code, on a day when an issue raised from the Lyra app was opened, changed or closed. A day with nothing writes nothing.

Each comment counts them by kind and gives each one's number and link. No reader's words are copied here, so removing an issue removes all of it.

Every issue raised from the Lyra app: \`gh issue list --label beta --state all\``;

const sydney = (date, options) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', ...options }).format(date);
const day = (date) => sydney(date, { day: 'numeric', month: 'short', year: 'numeric' });
const clock = (date) => sydney(date, { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, '').toLowerCase();

/** Where the last digest stopped reading. Only a comment this workflow wrote counts. */
export function lastRead(comments) {
  const ends = comments
    .filter((comment) => comment.viewerDidAuthor || /^github-actions(\[bot\])?$/.test(comment.author?.login ?? ''))
    .map((comment) => Date.parse(/<!-- lyra-feedback-digest until=(\S+) -->/.exec(comment.body)?.[1] ?? ''))
    .filter((time) => !Number.isNaN(time));
  return ends.length ? new Date(Math.max(...ends)) : null;
}

const ENDED = { NOT_PLANNED: 'not planned', DUPLICATE: 'duplicate' };

function list(kind, issues, repo, about) {
  if (!issues.length) return [];
  // A plain #12 would leave a "mentioned" line on that issue, and tomorrow's digest would list it as changed.
  const rows = issues.slice(0, MOST_PER_LIST).map((issue) => `- [#${issue.number}](https://redirect.github.com/${repo}/issues/${issue.number}) ${about(issue)}`);
  const more = issues.length - rows.length;
  return ['', `**${kind}: ${issues.length}**`, ...rows, ...(more > 0 ? [`- and ${more} more`] : [])];
}

/** The comment for one stretch of time. Null when nothing happened in it. */
export function digest({ issues, from, now, repo }) {
  const within = (time) => Boolean(time) && Date.parse(time) >= from.getTime();
  const seen = issues.filter((issue) => issue.labels.includes(BETA_LABEL) && !issue.labels.includes(DIGEST_LABEL) && within(issue.updatedAt)).sort((a, b) => a.number - b.number);
  if (!seen.length) return null;
  const opened = seen.filter((issue) => within(issue.createdAt));
  const closed = seen.filter((issue) => issue.state === 'CLOSED' && within(issue.closedAt));
  const changed = seen.filter((issue) => !opened.includes(issue) && !closed.includes(issue));
  const about = (issue) =>
    [
      ...(opened.includes(issue) ? ['new'] : changed.includes(issue) ? ['changed'] : []),
      ...(issue.state === 'CLOSED' ? ['closed', ENDED[issue.stateReason] ?? 'done'] : ['open']),
    ].join(', ');
  const kindOf = (issue) => KINDS.find((kind) => issue.labels.includes(kind)) ?? 'no kind';
  return [
    `**${day(now)}**, since ${day(from)} ${clock(from)} Sydney time`,
    '',
    `${opened.length} new, ${closed.length} closed, ${changed.length} changed.`,
    ...[...KINDS, 'no kind'].flatMap((kind) => list(kind, seen.filter((issue) => kindOf(issue) === kind), repo, about)),
    '',
    `<!-- lyra-feedback-digest until=${now.toISOString()} -->`,
  ].join('\n');
}

const HOME = `query($owner:String!,$name:String!,$label:String!){repository(owner:$owner,name:$name){
  issues(first:10,labels:[$label],orderBy:{field:CREATED_AT,direction:DESC}){nodes{number state createdAt comments(last:100){nodes{body viewerDidAuthor author{login}}}}}}}`;
// GraphQL's issues leave pull requests out; the REST list would mix a hundred of them in.
const CHANGED = `query($owner:String!,$name:String!,$label:String!,$since:DateTime!,$after:String){repository(owner:$owner,name:$name){
  issues(first:100,after:$after,labels:[$label],filterBy:{since:$since},orderBy:{field:UPDATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor}
    nodes{number state stateReason createdAt closedAt updatedAt labels(first:20){nodes{name}}}}}}`;

/**
 * One run. `rest(method, path, body)` and `graphql(query, variables)` talk to GitHub and throw on a refusal.
 * It reads from where the last digest stopped, so a late or failed run loses nothing. A rehearsal writes nothing.
 */
export async function runDigest({ rest, graphql, repo, now, rehearsal = false, warn = () => {} }) {
  const [owner, name] = repo.split('/');
  const found = (await graphql(HOME, { owner, name, label: DIGEST_LABEL })).repository.issues.nodes;
  const home = found.find((issue) => issue.state === 'OPEN') ?? found[0] ?? null;
  const from = (home && lastRead(home.comments.nodes)) ?? new Date((home ? Date.parse(home.createdAt) : now.getTime()) - DAY_MS);

  const issues = [];
  for (let after = null, more = true; more; ) {
    const page = (await graphql(CHANGED, { owner, name, label: BETA_LABEL, since: from.toISOString(), after })).repository.issues;
    issues.push(...page.nodes.map((issue) => ({ ...issue, labels: issue.labels.nodes.map((label) => label.name) })));
    ({ hasNextPage: more, endCursor: after } = page.pageInfo);
  }

  const text = digest({ issues, from, now, repo });
  if (!text || rehearsal) return { text, wrote: null };

  const have = new Set((await rest('GET', `/repos/${repo}/labels?per_page=100`)).map((label) => label.name.toLowerCase()));
  for (const label of LABELS) if (!have.has(label.name)) await rest('POST', `/repos/${repo}/labels`, label);

  let number = home?.number;
  if (!number) {
    const made = await rest('POST', `/repos/${repo}/issues`, { title: DIGEST_TITLE, body: DIGEST_BODY, labels: [DIGEST_LABEL] });
    number = made.number;
    await graphql('mutation($id:ID!){pinIssue(input:{issueId:$id}){issue{number}}}', { id: made.node_id }).catch((error) => warn(`Could not pin issue ${number}: ${error.message}. Pin it by hand once.`));
  }
  await rest('POST', `/repos/${repo}/issues/${number}/comments`, { body: text });
  return { text, wrote: number };
}
