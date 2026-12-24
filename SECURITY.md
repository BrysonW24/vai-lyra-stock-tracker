# Security

How Lyra is kept safe, and what every lane (a person or an AI agent) must do to keep it that way.

Read this before touching sign-in, data access, secrets or workflows. For what Lyra is for read [PRODUCT.md](PRODUCT.md). For screens read [DESIGN.md](DESIGN.md).

This repository is public, and so are its Actions logs. This file describes controls, not their settings. The longer model is [docs/security/architecture.md](docs/security/architecture.md), with [the threat model](docs/security/threat-model.md) and [what to do in an incident](docs/security/incident-response.md).

## Reporting a problem

Please do not open a public issue or pull request that contains the details of a weakness.

1. **Preferred:** GitHub's private reporting. Open the **Security** tab of this repository and choose **Report a vulnerability**. It opens a private advisory that only the maintainer can see.
2. **Otherwise:** contact the maintainer through their GitHub profile, and allow time for a fix before saying anything in public.

This is a research project with one maintainer. Expect an acknowledgement within a few days and the most serious problems handled first. There is no bounty.

The feedback box inside the app posts a public issue. Never use it for a security problem.

## What is protected

1. **Accounts and sign-in.** Who you are, and the session that proves it.
2. **What a person keeps in Lyra.** Their holdings, watchlist, trades, notes, alert rules and the chats they have linked.
3. **The keys that run Lyra.** The database's privileged key, the messaging keys and the AI keys.
4. **The record of what Lyra said.** The stored signals and the log of AI runs, which must not be rewritten.

Solo keeps a person's records in their own browser, not in Lyra's database.

## The rules

Each rule is one line, then why, then where the code holds it.

### Secrets

1. **A secret never goes in a variable the browser can read.** Because everything with the public prefix is bundled into the page and visible to anyone. Only values that are public by design carry that prefix. See `.env.example`.
2. **Server secrets stay on the server and in the workers.** Because the browser is not a safe place. The privileged database client is built from a key the browser is never given, and it is never imported into a screen component (`src/lib/supabase/admin.ts`).
3. **Never commit a real environment file.** Only the example file with placeholders is committed. `.gitignore` lists the real ones, and that is a help, not a guard.
4. **Anything that leaks is replaced at once,** at the provider that issued it. Because a leaked key in a public history cannot be taken back.
5. **A key a person brings for AI is theirs.** It is kept by their own browser, sent with their own request and not stored on the server.

### Data access

1. **The database decides who may read a row, not the page.** Because hiding data in the page is not a control. Row-level rules are switched on table by table in `supabase/migrations/`.
2. **A person's rows are theirs alone.** They can read and change only rows that carry their own id.
3. **Shared market data is written by the server and the workers, never from a page.** A new shared table ships with the page able to read it at most.
4. **The log of AI runs can be added to and not rewritten** from any page.
5. **A new table that holds anything about a person ships with its row-level rules in the same migration.** Because a table without them is open the moment it exists.
6. **No migration is applied, and no existing row is deleted or rewritten, without the release owner's yes.**

### Sign-in and requests

1. **When a database is configured, a visitor with no session who asks for a signed-in page is sent to the welcome page.** Held by `src/middleware.ts`. That guard does not cover API routes: a route that reads or changes anything about a person must check the session itself.
2. **With no database configured, Lyra runs in demo mode on built-in sample data and makes no privileged call.** Demo mode is the safe default, and the recommended way to show the app to someone.
3. **An inbound message from a chat provider is checked before it is read.** A request that does not prove where it came from is refused, and it is refused when the check is not set up. Held by the routes under `src/app/api/webhooks/`.
4. **Text from outside is data, never an instruction.** News, filings, documents and inbound chat are untrusted. The fence for them is in `src/lib/ai/guardrails/injection.ts`, and any new path that puts outside text in front of a model must go through it.

### Trading and AI

1. **Lyra places no order.** The pre-trade engine refuses every live mode (`src/lib/trading/risk-engine.ts`).
2. **A model never makes a decision.** It explains figures the code has already produced, and the tools that would create an order, send a notification or change a setting are refused for every agent (`src/lib/ai/policy.ts`).
3. **What is unknown is refused.** A missing limit, a stale price or an unknown tool fails the check. Nothing defaults to open.

### The public repository and its logs

Everything pushed here, and every line a workflow prints, can be read by anyone and is kept.

1. **Never commit or print** a key, a token, a password, a project id, an internal address, or anything that helps an attacker.
2. **Never commit or print anything about a real person:** a name, an email, a chat id, a holding, an amount or a trade. Samples and test rows use made-up people and made-up figures.
3. **A picture in this repository shows only the signed-out sample or made-up rows.** Never a real account.
4. **Logs name what happened, not what was said.** Tokens are masked and inbound text is not written out (`src/lib/notifications/`).
5. **Every workflow states the permissions it needs,** and no more.
6. **A workflow is not started by hand, and no variable or secret is set, without the release owner's yes.**
7. **A check is never weakened to make a change pass.** Fix the code or the note, never the gate.

## If something goes wrong

1. **Say so at once** to the maintainer, privately. Do not fix it quietly.
2. **Replace the leaked secret first,** then look for where it was used.
3. **Follow [the incident guide](docs/security/incident-response.md).**

## Where the longer guides live

These stay. This file points at them and replaces none of them.

- [Security architecture](docs/security/architecture.md): the trust boundaries and each control with its code path.
- [Threat model](docs/security/threat-model.md), [secrets management](docs/security/secrets-management.md), [webhooks](docs/security/webhooks.md), [AI security](docs/security/ai-security.md) and [trading risk controls](docs/security/trading-risk-controls.md).
- [Privacy](PRIVACY.md): what Lyra keeps about a person and how to have it removed.

## How this file changes

1. **A rule is added or changed only on the founder's word,** with the date beside it.
2. **A lane does not weaken or remove a rule.** It proposes the change in the [backlog](backlog/README.md).
3. **A lane may correct a file name or add a control it has read in the code,** and says so in its pull request.
