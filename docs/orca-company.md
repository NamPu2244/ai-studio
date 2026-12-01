# Orca Company operating guide

Open the `lemo-opuscar-standalone` workspace in Orca. Start a new Codex chat with a model available to the signed-in ChatGPT account. From a terminal in this folder, use the following command with a working model from the current account. `gpt-5.6-sol` at low effort is a previously verified example.

```sh
orca agent launch --environment local --worktree current --agent codex --model gpt-5.6-sol --effort low --focus
```

Submit one message:

> Act as the Orca Company Coordinator. [Objective, constraints, and how I will accept the result.]

The project `AGENTS.md` is the shared entry point for Codex and Antigravity. Use the account already signed in to each agent. Orca registration and new-agent permissions are machine settings. This guide and the two official stubs under `.agents/skills/` belong to this workspace. The stubs load the full command guides from the running version of Orca. Leave account data, agent history, rate-limit data, and Orca runtime state in their provider and application directories.

## Roles

- **CEO / Product Owner** — the human sets direction, priorities, acceptance criteria and budget, and approves consequential changes.
- **Coordinator / CTO** — owns the Run, scopes the objective, chooses workers, dispatches and supervises work, resolves conflicts, verifies integration, and reports results and open decisions to the human.
- **Engineering workers** — Codex and Antigravity are available for any suitable role. Give each worker a single clearly bounded assignment. Workers communicate with the Coordinator via Orca and avoid recursive delegation.
- **Independent reviewer** — use a worker other than the implementer when practical. Review the actual diff and test evidence for defects, regressions, security risks, and missed requirements.

## From instruction to result

1. Read the project context below and inspect current workspace and Git state. Establish acceptance criteria, inputs, and any genuine decision gates.
2. Read `orca skills get orchestration --full` and relevant CLI help before mutating orchestration state. Use `orca status --environment local --json` to confirm runtime connectivity. In Orca, use the session's injected identity and exact workspace. Keep local dispatches on `--environment local` where supported.
3. Create one tracked Run for the objective. Create Tasks with self-contained specs, exact file boundaries, evidence and dependencies. Persist the acceptance criteria in Orca. Start only ready Tasks, cap active workers at two, and start independent Tasks together when useful. A Task spec authorizes only the actions it lists.
4. Use native `worker-start` and the lifecycle below. Inspect workers through `worker-show` and `worker-read`. Wait for Orca's native wake-up in a Coordinator session and reconcile each delivered batch before taking the next.
5. Review the reported evidence, supervise integration, and run acceptance checks. Keep any implementation or merge decision traceable to the Run. Report each Task's outcome, evidence, relevant IDs, and remaining blockers. Release eligible test or finished workers through Orca after settlement, respecting ownership and Keep open.

Use existing subscription sessions. Keep approval prompts enabled. Get the human's approval before destructive or privileged operations, account changes, consequential merges, or actions that require a new paid service. Never request API keys or handle private tokens or cookies. Do not store credentials, local configuration, personal media, caches, or sensitive environment details in Git or in Task bodies.

Orca may pause a Coordinator or worker on an individual CLI call. Inspect the exact command in that chat. When approval is needed, the human can allow the scoped command once and Orca resumes the existing operation.

## Worker lifecycle

- **Blocking decisions.** If the answer controls what the worker does, use the installed `ask --question ... --wait` with a bounded timeout. The worker applies the actual matching reply before continuing and reports the question ID and decision with the result. Resume the same pending question with `ask --resume <message-id> --wait`. A fallback status, inferred choice, or timeout leaves the acceptance criterion pending.
- **Coordinator response and gates.** Reply to the matching question ID during the turn that handles it. Use a native decision gate when approval or a decision must block a Task. Resolve it only after the authorized answer is recorded. Keep dependent work gated until the prerequisite evidence is accepted.
- **Dispatch and completion.** Confirm Task ID, Dispatch ID, ownership and active status before resuming or sending completion. The assigned worker submits one native `worker_done` with those IDs and evidence. If delivery is uncertain, inspect the record and use only the CLI's exact replay guidance. On long assignments, follow Orca's injected heartbeat instructions with the same IDs. Silence alone does not prove a worker stopped.
- **Inbox and release.** Review each native delivery, reconcile the reported evidence and explicitly acknowledge acceptance in the Coordinator's summary. A consuming `check` marks its delivered batch handled. Use `--ack` only if older Orca indicates it needs it. Observers use `inbox` or `check --peek` to preserve delivery. Verify settlement and release eligibility before using `worker-release` or waiting for auto-close.
- **Follow-up and stale attempts.** For new work after completion, send a scoped follow-up to the exact Dispatch using Orca's supported flow. Preserve the earlier Task and record the new IDs. If a stale or inactive Dispatch refuses a reply or completion, inspect that attempt and liveness before taking the CLI's recovery action. Reuse the same Task for documented retries and keep unrelated sessions intact.

## Model selection

- Use a verified model and low or default effort for routine coordination, engineering, research and documentation. Raise effort for architectural tradeoffs and complex debugging when the expected benefit justifies quota use. Assign independent review based on the change and available provider, preferably to an agent other than the implementer.
- Discover candidates with `codex debug models` and `agy models` when availability changes. The displayed catalog is advisory. An actual successful turn verifies a model for that account. Use per-launch overrides when needed and keep the subscription provider settings intact.
- For a rejected model, record the refusal and select a known working candidate once. When rate limited, use the provider's retry window or reassign settled work to the other existing account if it fits. Preserve the Run and its evidence, and avoid repeated probes or parallel duplicate attempts.

## Lemo project context

- [Studio user and runtime guide](studio.md) covers the localhost UI, Codex job queue, and project storage. The Node entry point is `studio/server.mjs`, job execution is in `studio/jobs.mjs`, and local project data is managed by `studio/store.mjs`. Source UI assets live in `studio/public/`.
- [Codex and local toolchain](codex.md) covers the film-production skill, dependency tiers, browser runtime, and authentication checks. The existing [film and style instructions](../AGENTS.md), [render tooling reference](../core/README.md), and [maintainer guide](../MAINTAINING.md) cover their respective domains.
- Lemo delivery and architecture decisions should reference the affected files, the chosen approach and its rationale, the tradeoffs, and the validation evidence. Keep task handoffs and operational decisions in Orca. Record durable design decisions alongside the affected project documentation only when those decisions need to outlive the Run.
- Lemo Studio uses ESM and Node 20+. Match local module conventions. For Studio changes, check affected JavaScript with `node --check` and exercise the affected entry point with disposable local data. For attempts that depend on Chromium, media tooling, or provider calls, report which runtime checks actually ran. Use repo checks that match the change and ask before chargeable generation or sending private media.
- The standalone baseline covers the source materialized from the sparse upstream checkout, the Studio customization, and company configuration. Optional demos and asset packs may need to be retrieved separately. Inventory the available source before planning work that needs those assets.

## Workspace and integration

Read-only workers can use the shared project folder with a bounded spec. For implementation, use one isolated Orca Git worktree per independent assignment, based on an explicitly verified committed baseline. Keep the working copy and any uncommitted changes intact. Git worktrees isolate files and branches. Agent sandbox and permissions govern system access.

Use the standalone local `main` baseline for worktrees. Keep personal films and generated media, dependencies, caches and account data outside version control. Preserve licensing files and review the staged paths before each commit. The owner chooses any remote or publication.

Set non-overlapping file scopes or model overlaps as dependencies. Review candidate diffs and test them in their worktrees, then integrate under Coordinator supervision with the required approval. Keep the branch and its evidence until integration is verified.

Use `orca orchestration worker-start --worktree new-child` from the registered Git workspace to provision an isolated worktree for a Task. Verify the project path, base ref and setup policy before dispatching. Keep dependencies and temporary outputs scoped to each checkout or a disposable test directory. Sharing mutable project source between worktrees defeats isolation.

## Recovery and resource limits

| Situation | Coordinator action |
| --- | --- |
| Authentication failure | Verify the selected agent and host, preserve existing authentication, and request user sign-in only if the provider requires it. |
| Rate limit or exhausted quota | Record the provider and retry window if reported. Reassign a settled Task only when the other existing subscription is suitable, or resume after the limit clears. |
| Worker timeout, lost worker or interrupted session | Read the exact Dispatch receipt and liveness. Keep unknown attempts in place until reconciled. Use the version-matched recovery commands for a proven failed or stopped attempt. |
| Failed tests or incomplete work | Save the relevant evidence and unmet acceptance criteria. Resolve with the assigned worker or a linked follow-up. Keep dependent acceptance work gated on evidence. |
| Overlapping changes | Pause integration, inspect both diffs, choose ownership, and re-run affected checks after resolving conflicts. |
| Coordinator restart or context loss | Reopen the same Orca workspace and Coordinator if available. Locate the Run ID, inspect its Task and worker lists and coordinator inbox, and use the installed guide for rebinding or recovery. Resume existing Tasks using their IDs. |
| Duplicate or unknown mutation | Keep the request ID and exact command. Inspect the Run and follow the CLI's exact replay or recovery instructions before issuing another dispatch. |

For handoff and recovery, retain the Run ID, Task and Dispatch IDs, owner, workspace and branch, completion evidence, open decision gates, and next action. Read liveness and cleanup separately from Task outcome.

The setup smoke test exposed a race in native ask/reply. Orca gave the worker a fallback when the Coordinator's turn stopped. The worker chose its own answer and settled, so the delayed reply failed with `dispatch_inactive`. Use the blocking decision procedure above when an actual answer is part of acceptance.
