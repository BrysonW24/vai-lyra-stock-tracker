# AGENTS.md - Lyra

Instructions for Codex and any other agent that reads AGENTS.md. The project guide is [`CLAUDE.md`](CLAUDE.md): read it for the stack, commands, conventions and the release rule (every shippable change bumps the version through `RELEASES` in `src/lib/version.ts` and `npm run release`).

## Shared context with the Claude lanes - read it first

Codex and the Claude lanes share ONE context file:

`/Users/brysonwalter/Developer/vai-lyra-stock-tracker/AGENTS-SHARED.md`

- Read it at the start of every session, and again before you pick up a row, push a PR, take a version number or take over another agent's PR. It says who is on which rows and PRs, which version numbers are taken, what is live, and what waits on the founder.
- Write to it when you start or finish work, take a version, take over a PR, find something another agent needs, or are blocked: one line in its Log, with Sydney time and your name ("Codex"). Never edit or delete another agent's entry.
- When your PR's checks are green, add a READY line there: PR number, head sha, rows, what you tested, what is unproven. Lyra-comms merges and deploys.
- Always use that absolute path, even from a worktree under `~/.codex/worktrees/`. The file is gitignored and lives only in the main checkout: never copy it, never commit it, and keep secrets and personal data out of it.
- If your sandbox cannot write to that path, put the same lines in your PR description and say so there; Lyra-comms copies them in.
- A founder decision is a quote with a date. If you cannot quote the founder, it is not a founder rule.
