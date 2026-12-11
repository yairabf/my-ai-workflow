# My AI Workflow - Project Overview

<!-- blueprint:source-hash 6b8769a4e1ce6e28ddb4fa9f4fe7ec35bfebacc21ede10e97d27ac7e9c34a902 -->

> A reusable development workflow and skills pack for Pi, OpenCode, Claude Code, and Codex.

## Problem

Switching repositories or agent harnesses means moving skills and rewriting prompts, which makes handoffs inconsistent. Initiate prepares a target repository before its first mission. A canonical workflow, role skills, and handoff templates give each fresh session the context it needs and let reviewers assess a specific commit independently.

## Users

- **Primary** - One operator managing personal GitHub projects across multiple harnesses.
- **Future** - Individual developers or small teams adopting the workflow across repositories.
- **Future clients** - GrokBot, Hermes, and other tools that submit missions and query progress.

## Usage model

- One operator, trusted private-network clients; Phase 1 qualifies two overlapping same-repository missions.
- Initiate uses authorized write access before the first investigation. Record readiness per harness after verifying all six prerequisites in the [preparation checklist](../../engineering-workflows/.agents/skills/workflow-initiate/references/preparation.md). Reuse a ready checkout. Report missing prerequisites in a previously marked checkout.
- Start roles in fresh sessions with explicit handoff files. Investigation can experiment in an isolated disposable copy when the builder provides one. Review has read-only access. Implementation can write to its dedicated worktree.
- Require human approval of the plan before coding. Pause for a decision when missing information would change scope or acceptance criteria.
- Review the exact candidate commit against the original mission, approved plan, code, and test evidence. Keep the coder's chat and self-assessment out of the review handoff.
- Return blocking findings to the coder. Review each revised commit in a fresh session and pause for human input after two unsuccessful repair attempts. A passing review leads to a PR and target-repository CI. A human decides whether to merge.
- On the remote builder, one request naming a GitHub repository and ticket starts investigation and planning. The operator initiates work, approves plans, decides whether to merge, and resolves blockers. Verify first on OpenHands on Windows. The controller and MCP are shipped; bot adapters remain deferred.

## Features

### First milestone

- **Build item 15. Initiate target repository** - Install and verify missing prerequisites, record successful setup, and skip initiation for ready repositories on later missions.

1. **Investigator skill** - Produce a read-only brief with code references, verified findings, assumptions, and open questions.
   - **1a. Interactive investigation task sources** - Save the team’s task queue in Initiate and resolve explicit or queued assignments independently of the Git host.
2. **Planner skill and approval handoff** - Turn the mission and brief into a plan with acceptance criteria and tests for human approval.
3. **Harness setup and first pilot** - Document setup for all four harnesses, verify first-time initiation and repeat entry, and prove the handoff in two fresh Pi sessions on the OpenHands builder.

- **Build item 16. Initialize a project and plan a ticket on a remote builder** - Open or reuse the requested GitHub project, prepare it on first use, and return a pending plan. Reuse setup across tickets and recover the right plan after switching repositories.

### Manual MVP

4. **Implementation skill** - Implement the approved plan in a dedicated branch and worktree and record the candidate commit and test evidence.
5. **Independent review skill** - Assess the exact candidate commit in a fresh, read-only session.
6. **Review and repair loop** - Return blocking findings, review revised commits in fresh sessions, and escalate after two unsuccessful repair attempts.
7. **GitHub delivery and CI** - Open a PR after review passes, link the plan and evidence to the reviewed commit, and run target-repository CI.
   - **7a. Post-review delivery skills** — `workflow-pr` opens or reuses the PR, checks CI and OpenCodeReview, and routes repairs. `workflow-complete` merges the approved passing head.
8. **End-to-end workflow example** - Demonstrate approval, a requested fix, a passing review, and a PR with CI results in a test repository.

### After the MVP

9. **Versioned skill installer** - Install or update pinned skills while preserving local edits.
   - **9a. One-command setup** - Install Initiate, Investigator, and all six prerequisites in a target Git project with one pinned command. Reuse working installations and report repair needs.
   - **9b. Safe upgrades** - Update to another pinned pack revision while preserving local edits.
   - **9c. Private package release** - Publish the versioned pack to GitHub Packages and verify the short npm setup command in a fresh Git project.
   - **9d. Public npm distribution** - Install and update the published workflow pack through npm.
10. **Mission controller** - Track mission state and automate handoffs, approvals, bounded retries, and restart recovery.
11. **OpenHands execution adapter** - Start separate builder sessions with role-specific workspace access and capture stage outputs.
12. **MCP mission interface** - Accept mission submissions and status queries from external clients.
17. **Independent agent per workflow stage** - Isolate each role and each repair attempt; verify session identity and handoffs.
18. **Per-role model configuration** - Select available role models in Initiate and verify the actual model at dispatch.
19. **Execution mode** - Select human-in-the-loop or fully agentic operation with explicit authorization boundaries, exact-head review and CI.
20. **Delivery setup** - Confirm the remote and account independently of the task source. Configure CI and optional OpenCodeReview gates per project and provide a manual delivery handoff when needed.
21. **Clean-environment regression gate** - Verify the reviewed artifact in a disposable runtime with the project suite and critical-path smoke tests. Bind evidence to the PR head before merge and route failures through repair.
23. **Reliable remote OpenHands execution and MCP status** - Resume the same server job after disconnects, expose its current status and decisions through MCP, and carry verified role evidence through delivery.
13. **GrokBot and Hermes integration** - Submit missions, show plans awaiting approval, and report PRs.
14. **Trello and GitHub Issues intake** - Turn selected cards and issues into missions through the common workflow.
22. **Jira ticket connection setup** - Guide connection setup, verify ticket access and retain the connection reference per project.
24. **Mission timing and performance statistics** - Persist start, stage/attempt boundaries and completion; distinguish elapsed time, active role time and waiting; report live and terminal durations plus per-project/stage aggregates across restarts.

### Autonomous runner — Phase 1

25. **Direct Docker planning fixture** — Run one existing-issue fixture through the registered service to a plan decision without the named Canvas services. (Depends on: Baseline; evidence: W1/W5, AT-01 and the offline portion of AT-13.)
26. **Existing checkout registration** — Resolve verified checkout identity and runtime readiness under a dedicated registration. (Depends on: 25; evidence: W3, AT-02/04.)
27. **Isolated Pi planning on Windows** — Launch verified Investigation and Plan sessions through direct Docker, then retrieve the pending plan after disconnect. (Depends on: 26; evidence: W4/W5, AT-04/05/08, first live checkpoint.)
28. **Durable intake and client access** — Add durable admission, replay, mission lookup, artifacts and scoped decisions to the existing MCP service. (Depends on: 26; evidence: W6/W7, AT-06/07.)
29. **Project initialization** — Inspect knowledge, propose missing content and confirm runtime, permissions, models, delivery and regression settings. (Depends on: 26; evidence: W2/W3, AT-03/04/07.)
30. **Private implementation and review** — Grant scoped writes, preserve a recoverable candidate, revoke writes and run independent review. (Depends on: 27, 28; evidence: W4/W5, candidate and workspace tests.)
31. **Trusted delivery** — Publish a reviewed branch, reconcile the matching PR and provide fresh evidence to isolated roles. (Depends on: 29, 30; evidence: W5/W7, AT-08/09.)
32. **Regression and completion** — Verify a clean PR head, enforce merge decisions and reconcile post-merge verification. (Depends on: 31; evidence: W5/W6, AT-09.)
33. **Concurrent missions** — Scope store selection, dispatch, workspace ownership and status to each mission while retaining shared approval revocation. (Depends on: 28, 30; evidence: W4/W6, AT-10.)
34. **Automatic recovery** — Reconcile interrupted sessions and external operations with bounded retries and persisted ownership. (Depends on: 32, 33; evidence: W6, AT-11/14.)
35. **CI repair and re-verification** — Close the loop from a confirmed blocking finding through a new reviewed head on the same PR. (Depends on: 32, 34; evidence: W5/W6, AT-12.)
36. **Unattended builder acceptance** — Prove disconnect, reconnect, service restart, package compatibility and rollback on Windows. (Depends on: 25–35; evidence: W8, AT-01 through AT-14.)

## Data model

Manual missions travel as explicit handoff files. These fields describe the information each stage needs. The registered controller persists revisioned artifacts and durable request/job mappings; the runner extends these records.

| Record | Fields |
| --- | --- |
| Target repository setup marker | Repository-local record of completed prerequisite setup. Readiness also depends on prerequisite availability in the selected harness. |
| Mission | Target repository reference, goal text, acceptance criteria when available (list), optional source reference (bot, Trello, GitHub issue, or manual intake) |
| Target repository context | Project rules, base branch name, build and test commands, additional project constraints |
| Investigation brief | Mission reference, code references, verified findings, assumptions, open questions |
| Implementation plan | Repository and ticket for remote retrieval, mission and investigation brief references, planned changes, acceptance criteria, tests, human approval decision |
| Implementation handoff | Approved plan reference, branch and worktree, candidate Git commit SHA, test evidence (commands and results) |
| Independent review | Candidate SHA, verdict, and findings identifying a relevant acceptance criterion or file and the required change |
| GitHub delivery | PR URL linking the approved plan, reviewed commit, and test evidence, with target-repository CI results |
| Controller state | Mission reference, current workflow stage, retry history, and references to the handoff records |
| Mission timing | Mission identity, durable start and terminal timestamps, stage/attempt boundaries, wait classifications; derived elapsed, active and waiting durations |

The review verdict applies to its recorded SHA. Store reusable workflow definitions, role skills, templates, and sample missions with example outputs in this pack. Keep real mission outputs outside the pack and credentials in the runtime credential store.

### Standalone runner records and boundaries

- Registration: verified numeric repository ID, checkout and destination, version pins, settings and approval references.
- Request/job: project ID, request ID, payload fingerprint, durable mission ID and issue/legacy job ID association.
- Checkpoint: revision, stage, role/attempt/owner/session, times, workspace, base/branch/candidate, plan digest, settings revisions, failures and next action.
- Evidence: immutable artifact identifier, producer, subject, time, digest, verdict, PR/head/check/run/recipe references. Bind decisions to actor scope, revision and exact plan or candidate/evidence identity.
- The trusted supervisor owns dispatch, persistence, GitHub effects and recovery independent of client lifetime. Fresh roles get only verified handoffs and scoped tools; keep credentials, Docker socket and trusted state outside role tools. Preserve legacy readers and approved gates. Private Git store fallback, scoped concurrency, bounded recovery, immutable receipts and post-merge verification are later increments.
- Feature 25 uses a preconfigured disposable project, existing issue, scripted Docker roles and registered MCP disconnect/reconnect to exact pending plan. No implementation, live Pi, publication or merge. A skipped Docker run is pending integration evidence; Windows repeat required.
- Phase 1 release requires real disconnected Windows clients, two overlapping same-repository missions, repair, worker recovery, verified PR and one authorized verified merge. Separate test registration, pinned release and rollback; no self-promotion or live changes from candidate.

## Tech stack

- Versioned Markdown and Git for workflow documentation, templates, and examples.
- The Engineering Workflows pack lives under `engineering-workflows/`, with canonical role skills under its `.agents/skills/` and templates in each skill's `references/`. Its installer registers the shared skills in the target checkout for Pi, OpenCode, and Codex, and installs adapters under the target's `.claude/skills/`.
- Pi through OpenHands in Docker on the Windows builder for the first pilot.
- GitHub branches, PRs, and GitHub Actions in the target repository. The existing Node.js mission service and file-backed controller provide MCP access; add a direct Docker adapter alongside OpenHands.

## Monetization

Personal productivity is the MVP goal. Publishing the pack or offering a hosted controller can be considered after validating reuse across projects.

## UI/UX

Use the harness's existing interface and GitHub. The README guides the operator through selecting a harness, loading skills, and running a sample. Each stage shows its inputs and a representative result. Plans support human approval or clarification. Review findings and PRs trace decisions to acceptance criteria, evidence, and the reviewed commit. A future bot can show the current stage, next action, and plan or PR links.

## Deployment

Distribute the pack publicly on npm, through pinned GitHub source commits, and through authenticated private GitHub Packages releases. Each package retains its exact source revision. The skills pack is distinct from the supervised registered worker. The standalone runner requires Node.js 22+, Git, Docker and a trusted GitHub CLI connection on Windows, with persistent state outside containers. The pilot uses the existing Windows Docker builder. The target repository owns its build, CI, and deployment configuration.

## Open questions

> TODO Assign the canonical workflow document and reusable templates to build-plan items. The project plan names them as MVP deliverables and the build plan leaves their ownership implicit.
>
The [Initiate readiness reference](../../engineering-workflows/.agents/skills/workflow-initiate/references/readiness.md) documents the checkout marker and harness-specific checks.
>
> TODO Identify the test repository and sample mission for the pilot and end-to-end example.
