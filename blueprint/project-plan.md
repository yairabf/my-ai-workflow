# Project Plan

## 1. Problem - What problem are we solving?

I want to use the same engineering workflow across my personal GitHub projects, whether the agent runs in Pi, OpenCode, Claude Code, or Codex. Today, changing the agent or the project can mean rewriting prompts, moving skills, and re-explaining what the next agent needs. That makes the handoffs inconsistent, especially when a reviewer needs to assess a change independently.

This repo will hold the canonical development workflow, reusable role skills, handoff templates, and harness setup instructions. A mission follows the same path whether it begins in a bot chat, a Trello card, a GitHub issue, or a manual request. The mission carries a target project, a goal, acceptance criteria when available, and an optional source reference.

On first use, Initiate prepares the target checkout with authorized write access. It installs or reuses the six prerequisites for the selected harness and records readiness after verification. Later missions check readiness and skip setup when ready. A marked checkout with missing prerequisites reports what needs repair.

After setup, the workflow starts each mission with investigation and planning. I approve the plan before coding begins. The coder works on a dedicated branch and worktree. A separate reviewer assesses the candidate commit against the original mission and approved plan. The reviewer receives the code and test evidence without the coder’s chat or self-assessment. Blocking findings return to the coder, and the next review evaluates the revised commit in a fresh session. A passing review leads to a GitHub PR and CI. A human decides whether to merge.

The first milestone starts with a single-repository pilot and extends it to one-request remote planning across projects. Implementation and independent review follow. The operator initiates tickets, approves plans, decides whether to merge, and resolves blockers. The mission controller tracks stage handoffs and bounded retries.

## 2. Users - Who is this for?

- **Primary user** — Me, managing multiple personal GitHub projects and choosing which coding harness to use.
- **Future users** — Individual developers or small teams who want a repeatable workflow across repos and agents.
- **Future clients** — GrokBot, Hermes, or other tools that submit missions and check progress through a common interface.

## 3. Features - What does the MVP need?

- A canonical development workflow that documents each stage, handoff, and approval.
- An Initiate skill and prerequisite checklist for first-time target-repository setup.
- Portable skills for investigation, planning, implementation, and independent review.
- Reusable templates for the mission, investigation brief, implementation plan, test evidence, and review findings.
- A manual quickstart that proves the investigation and planning handoff in two fresh sessions.
- Remote planning from one operator request naming a GitHub repository and ticket. Open or reuse the checkout, initialize it when needed, and return a pending plan from fresh, read-only investigation and planning sessions. Verify first on OpenHands on Windows. Reuse setup across tickets and retrieve plans by repository and ticket after switching projects.
- Setup instructions for Pi, OpenCode, Claude Code, and Codex.
- A test project that demonstrates both a passing review and a finding returned to the coder.
- A documented GitHub delivery process that links the approved plan, reviewed commit, and test evidence to the PR.

### Shipped and planned workflow configuration

Interactive Initiate saves the project’s task source, queue and selection rule. Investigator accepts a description, question, ticket URL with optional focus, tracker key or mission document. An empty invocation uses the configured queue. After independent review, workflow-pr opens or resumes the PR and routes CI failures and review findings through repair. Workflow-complete confirms a merge of the approved passing head.

The shipped remote workflow gives every workflow role its own agent session, including PR and Complete. Each session receives the mission artifacts and permissions it needs. Interactive Initiate will let the operator choose the runtime default or an available model for each role and select human-in-the-loop or fully agentic execution. Automatic dispatch and permission to merge are distinct decisions. Plan and merge authority are independent project-scoped decisions; the source repository retains human decisions. Both modes retain independent review, CI, repository protections and the repair limit.

Initiate will also confirm the delivery host and required checks separately from the task tracker. It will offer optional OpenCodeReview setup for supported hosts and record a skipped integration so delivery can follow the project's own CI policy. Initiate identifies the selected remote and account and offers guided setup or a manual handoff. The operator sets CI and OpenCodeReview blocking policy per project.

A later Jira setup feature will verify ticket access through an existing connection or guided token setup and retain a project-specific connection reference.

### Pre-merge regression testing (planned)

During Initiate, inspect the repository’s build and start commands, runtime, dependent services, test fixtures, and existing CI or preview deployments. Agree on the critical user journeys and record a repeatable test recipe. Prefer the project’s established disposable environment, such as Docker Compose for a service and database, a PR preview for a hosted application, or a clean install of the packaged artifact for a CLI. Use isolated test data and scope cleanup to resources created for this run.

After independent review opens the way to a PR, an independent Regression role verifies the reviewed PR head before Complete can merge. Build the candidate from a clean checkout, start the artifact with its test dependencies, wait for readiness, and exercise the running product. Run the existing regression suite plus smoke scenarios with observable outcomes. An existing CI job or preview can supply the evidence when it covers the same artifact, environment and scenarios for this head.

Record the commit, build or artifact identity, environment, commands, scenarios and results. Send reproducible product failures through the existing implement–review–PR repair loop. Missing coverage, an unavailable environment or an incomplete run blocks unattended completion until the gap is resolved. A new commit needs fresh evidence in either approval mode.

### Mission timing and performance statistics (planned)

Record when each durable mission starts, moves between stages and finishes. Report total wall-clock elapsed time, separately identifying active role execution and time waiting for approvals, CI, blockers or scheduled retries. Include repeated role attempts without double counting across reconnects and controller restarts. Surface elapsed time for running missions and a concise timing summary when a mission reaches a terminal outcome. Over completed missions, show counts and typical durations (such as median and average) by project and stage; keep incomplete or unavailable historical timing explicit rather than guessing. Reuse the mission store and existing status/reporting interfaces; a separate dashboard is not required for this feature.

### Autonomous AI Workflow Runner — Phase 1

The [runner PRD](../docs/ai_workflow_autonomous_runner_prd.md) defines the standalone evolution of the existing service. An external MCP client submits a mission, disconnects, and reconnects to inspect the same durable job and exact evidence. The supervised Windows builder owns dispatch and recovery; independent role sessions use direct Docker, not Canvas. Qualify Pi first; preserve the manual skills and legacy OpenHands path. Start with a scripted existing-issue planning fixture that stops before implementation; qualify live Pi separately.

Register and reuse verified checkouts without changing unrelated files; inspect knowledge, runtime and delivery readiness independently. Pin the pack, launcher, adapter, image and role settings. Extend the registered MCP contract for durable admission, idempotent replay, scoped project/mission lookup, artifact access and revision-bound decisions. Preserve legacy tool names and status readers. Keep state and trusted receipts outside disposable role environments. Require fresh role sessions and scoped read/write workspaces; use private Git stores when linked worktree isolation is not proven. Preserve the existing exact-plan, exact-head review, bounded repair, CI and formal regression gates. Trusted delivery reconciles uncertain external effects and verifies the actual merged commit before completion. Two same-repository missions must overlap independently; restart recovery rejects stale ownership and reuses completed effects.

| Runner data | Durable content |
| --- | --- |
| Registration | Repository numeric ID, authorized checkout/destination, version pins, settings and approval references |
| Request/job | Project ID, request ID, payload fingerprint, durable mission ID, issue and legacy job ID |
| Checkpoint | Revision, stage, attempt/owner/session, timestamps, base/branch/candidate, plan digest, settings revisions, failure and next action |
| Evidence | Immutable artifact ID, subject, producer, timestamp, digest, role/verdict, PR/head/check/run/recipe references where applicable |
| Decision | Authorized actor and scope, revision, exact plan or candidate/evidence identity, disposition; revocation invalidates affected authority |

Use authenticated private clients (read, submit, decision and operator permissions); role tools never receive publishing credentials, provider credential store, Docker socket or trusted state. Preserve one operator's private-network rollout, no hosted multi-tenancy, dashboard, general scheduler, billing or bot-specific adapters. The release criterion is real detached-client Windows acceptance with two overlapping missions, repair, worker recovery, a verified PR and one authorized verified merge. Use a separate test registration and disposable resources; promote only between missions with a verified rollback path. The candidate cannot replace its own supervisor or publish its own release.

## 4. Data - What are we storing?

- **In this repo** — Workflow definitions, skill instructions, handoff templates, harness setup notes, and sample missions with example outputs.
- **In each target repo** — Project rules, base branch, build and test commands, any additional constraints, and a marker recording completed workflow setup.
- **For each real mission** — The source reference, investigation brief, approved plan, candidate commit, test results, review verdict, and PR link. During the manual pilot, these travel as explicit handoff files. The existing file-backed controller persists them with workflow revisions, job IDs, request mappings and retry history.
- **For mission timing** — Persist mission start and terminal timestamps, stage and attempt boundaries, and wait classifications in the existing mission store. Derive elapsed time and aggregates from those records.
- **In the runtime’s credential store** — Model provider and integration credentials. Keep credentials and real mission outputs outside the shared skills repo.

## 5. Tech - What stack are we using?

- **Workflow and templates** — Versioned Markdown in Git.
- **Skills** — One canonical `SKILL.md` per role under `.agents/skills/`, with supporting templates in each skill’s `references/` directory.
- **Harness setup** — Shared skills for Pi, OpenCode, and Codex, with generated or installed copies under `.claude/skills/` for Claude Code.
- **First runtime** — Pi through OpenHands on the Windows Docker builder. Each role starts in its own session.
- **Delivery and CI** — GitHub branches, PRs, and GitHub Actions in the target repo.
- **Registered runtime** — Existing Node.js mission controller, file-backed store and MCP service. Extend these with a direct Docker adapter on Windows; preserve the existing OpenHands and manual paths. Trello and GitHub Issues can supply missions through adapters.

## 6. Monetize - How will this make money?

The initial goal is personal productivity. There is no revenue target for the MVP. If the workflow proves useful across my projects, I can decide later whether to publish the skills pack or offer a hosted controller.

## 7. UI/UX - How should this look and feel?

The README should help me pick a harness, load the skills, and run a sample mission without reading the entire repo. Each stage should show what to give the next agent and what a good result looks like.

The plan should be easy to approve or send back for clarification. Review findings should identify the relevant acceptance criterion or file and explain what needs to change. The PR should make it easy to see what was requested, what was tested, and which commit passed review.

The MVP uses the harness’s existing interface and GitHub. A future bot can surface the current stage, next action, and links to the plan or PR.

## 8. Deployment - Where and how will this ship?

Projects can install the public workflow pack with `npx @yairabf/engineering-workflows@latest setup` and upgrade it with the same command ending in `upgrade`. Projects can also install from a pinned GitHub commit. A versioned release on GitHub Packages provides the short npm setup command for authenticated users. Publish that package with private visibility and preserve its exact source revision.

The installable skills pack remains separate from the supervised registered worker. The standalone runner uses Node.js 22+, Git, Docker and the trusted GitHub CLI on Windows; persistent registration and mission state remain outside disposable containers. The first pilot runs on the existing Windows machine with OpenHands in Docker and Pi configured in that runtime. The target repo supplies its own build commands, CI, and deployment configuration.

## 9. Usage model and constraints

- Start with one operator and trusted clients on a private network; Phase 1 qualifies at least two overlapping missions in one repository.
- Keep the builder on a local or private network for the pilot.
- Run Initiate with authorized write access to the target repository before starting read-only investigation. Record completion only after verifying the required skills for the selected harness.
- Give each role a fresh session and pass context through explicit handoffs. Enforce read-only access for investigation and review and grant the coder write access to its worktree.
- Pause before implementation if a missing decision would change scope or acceptance criteria. Pause for human input after two unsuccessful repair attempts.
- Bind a passing review to the exact candidate commit. A revised commit requires a fresh review.
- Use the existing pinned setup command for project initialization. Automate the handoffs through a pending plan on the remote builder. Preserve the existing pack upgrades, controller and MCP service; bot and board adapters and a dashboard are deferred.
