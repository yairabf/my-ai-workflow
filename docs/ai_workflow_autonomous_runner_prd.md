# Autonomous AI Workflow Runner

**Phase 1 product requirements · Final for implementation · 11 December 2026**
**Target repository** [yairabf/my-ai-workflow](https://github.com/yairabf/my-ai-workflow) · **Reference pilot** [SF-001, pull request #8](https://github.com/yairabf/engineering-workflows-pilot/pull/8)

**Start here.** Read [the rollout plan](#3-how-to-build-the-runner-with-the-current-setup), then use the [Codex kickoff](#11-codex-kickoff) to prepare the first feature. The [backlog](#9-implementation-backlog) maps to the [acceptance tests](#8-acceptance-tests).

## 1. Product decision

A developer should be able to send a feature from an MCP client, close the laptop and come back to a reviewed GitHub pull request or a precise decision that needs their attention. The Windows builder owns the work after it acknowledges the request. An authorized person can reconnect from another client, inspect the exact plan or candidate, decide and disconnect again.

Build the runner in the existing Engineering Workflows repository. Extend the registered mission service, durable controller, Pi launcher, skills and delivery gates. Use Docker directly on the Windows builder. Keep the working OpenHands pilot available for comparison and recovery. The Phase 1 acceptance run must work with OpenHands absent from the execution path.

**First users.** One operator with several GitHub repositories and trusted clients on a private network. The initial client is Codex on the Mac. Hermes, GrokBot and ChatGPT can use the same contract when they have a compatible, authenticated route. A hosted client needs its own connectivity proof. A board integration can map a card to a mission ID and poll status without knowing Docker paths, models or stage commands.

**Release criterion.** From a real external MCP client, submit two missions for the same repository. Close the client. Observe overlapping work in separate workspaces, approve only the configured decisions, interrupt and recover a worker, and retrieve the correct evidence for each mission. Across the acceptance runs, at least one mission reaches a verified PR after a repair. One authorized merge is confirmed and tested. The operator never has to start the next role, copy a receipt, change a mount, poll GitHub on the worker’s behalf or reconstruct progress.

### Scope

| Phase 1 includes | Deferred |
| --- | --- |
| Project registration and preparation, direct Docker execution with Pi, independent role sessions, durable status, decisions, GitHub delivery, repair, recovery and two concurrent missions | Dashboard, general scheduler, billing, fleet management, hosted multi-tenancy, notification infrastructure, bot-specific and board-specific adapters |
| Existing manual skills for Pi, Claude Code, Codex and OpenCode. Advertise each automated harness only after its own qualification | Additional automated harnesses, automatic migration of historical workers, removal of OpenHands and unattended upgrades of the runner itself |

## 2. Starting point and evidence

The source baseline is [Engineering Workflows 1.3.1 at d34cad8](https://github.com/yairabf/my-ai-workflow/tree/d34cad8ad10cddd1541113c621fea681f7d20037). Recheck the branch and open work during implementation. The reference pilot used a different repository and an operator coordinating native Canvas conversations.

| Evidence | Consequence for the design |
| --- | --- |
| SF-001 delivered `--json` through independent investigation, planning, implementation, review, formal regression and completion. GitHub confirms reviewed head `2cb873d664bbdfaacfc32e6bd215be3753e2182d` and squash commit [30aade2](https://github.com/yairabf/engineering-workflows-pilot/commit/30aade2f142d93acfed4247ce94ee56435e49f90). | Preserve both identities. The changed files matched the candidate and an intervening README change survived. Confirm integration against the actual merge parent. |
| The operator reported 11 passing tests on Node 24.22.3 during regression and 11 on Node 26.7.0 after merge. Local tests passed before a PR existed. Formal regression required the confirmed PR head and a saved recipe. | Record the actual runtime at every gate. Require a current recipe for formal regression. Keep local verification distinct from that verdict. |
| Native Canvas reported `finished` even when the workflow verdict was Blocked. Its pilot MCP exposed only `list_projects`, `list_tasks` and `get_task_status`. | Use the registered mission service for submission and workflow status. Track session execution separately from role verdict and mission outcome. |
| Pi authenticated while isolated tools worked. The pilot needed a restricted guest environment, removal of ACP host-side file reads, explicit Git availability and scoped Git trust. A private Git store worked. | Qualify the direct Docker launcher independently. A linked worktree with a shared writable parent store has yet to pass isolation testing. |
| A completion session lacked skill references and current evidence. A fresh read-only receipt resolved the handoff. SSH interruption and GitHub timeouts required operator recovery. | Verify inputs from inside each role environment. Persist versioned handoffs, recover automatically and reconcile external effects. SF-001 demonstrates assisted recovery. |

### Existing components to extend

Paths below are relative to `engineering-workflows/`. Keep the existing manual entry points and historical readers functional.

| Component | Useful capability today | Phase 1 change |
| --- | --- | --- |
| `setup.mjs`, `install.mjs`, `builder-project.mjs`, `.agents/skills/workflow-initiate/` | Installation, checkout identity, prerequisites, models, approvals, delivery and regression helpers | Register in place, inspect knowledge, verify settings and deliver pinned resources into each mission |
| `mission-mcp.mjs --service`, `mission/service.mjs`, `mission/start-issue.mjs` | Registered submission, GitHub ticket creation or reuse, request deduplication, decisions and checkpoints | Durable acknowledgement before remote work, job-specific queries and authorization, multiple active missions |
| `mission-controller.mjs`, `mission/store.mjs`, `mission/transitions.mjs`, `mission/lifecycle.mjs` | Revisioned handoffs, repair and separate completion receipt | Scope the active record to a mission. Preserve older delivered records with completion receipts |
| `mission-service.mjs`, `builder-plan.mjs`, `builder/drive.mjs` | Supervised ticks, locking, role containers and named reader/writer dependencies | Replace fixed OpenHands dependencies with a direct Docker adapter. Narrow locks to the resources they protect |
| `builder/role-session.mjs`, `builder/pi-session.mjs`, `builder/workspace-tool.mjs` | Pi session identity, explicit tool routing and command observation | Reuse the restricted tool interface and make the selected role’s verified instructions and references available explicitly |
| `mission/merge-decision.mjs` and the PR, Regression and Complete skills | Live gates and approvals tied to evidence | Automate refresh, evidence exchange, reconciliation and post-merge verification |

## 3. How to build the runner with the current setup

**Start on the Mac, validate on Windows and delegate in stages.** The SF-001 pilot registered only `yairabf/engineering-workflows-pilot`. The intended source, `yairabf/my-ai-workflow`, is a separate project. The existing read-only pilot MCP cannot dispatch the source project. The source also defines its own AI Blueprint development process.

1. **Mac, first work item.** Work in an isolated source branch or worktree. Read `AGENTS.md` and the active Blueprint state. Run the offline baseline in section 10. Keep Codex responsible for coordination and record any operator work that the runner should take over.
2. **Windows, isolated test installation.** Build the candidate from the source branch with a recorded commit and artifact digest. Use a separate registration, state root, workspaces, process names and test destination. Keep the SF-001 pilot and legacy registrations available. Use local fixtures first, followed by an authorized pilot feature on the current remote base.
3. **First handoff to the builder.** Submit an existing pilot issue through the service and disconnect. Require the builder to run fresh Investigate and Plan sessions and pause at the exact plan decision. Reconnect and read the plan by ID. This is the first working slice. Finish one supervised feature through delivery before delegating source changes.
4. **First source-repository mission.** Register the source independently after verifying its Blueprint instructions, local skills, tests, publication policy and isolation. Use a previously verified runner release to develop a small, separately reviewed change. Start with read-only planning, then a bounded branch change. Retain human plan and merge decisions for the source. Test the proposed replacement in a disposable environment.
5. **Promotion.** An authorized operator promotes a verified build between missions. Pin active work to its original engine, pack and settings. A candidate cannot replace the process supervising it, edit trusted policy or publish its own release. Keep a tested rollback path to the previous build and its compatible state reader.

### Source repository integration

- Place this specification at `docs/ai_workflow_autonomous_runner_prd.md`. Reconcile `blueprint/project-plan.md` with the standalone service, existing MCP/controller and concurrency target. Append the work items in section 9 to `blueprint/build-plan.md` and regenerate the overview with the installed Blueprint workflow. Preserve existing history, numbering and concurrent work.
- The inspected build plan has items through 24. Outstanding items 13, 14, 22 and 24 have their own scope. Choose the first newly assigned ID explicitly. Follow one active spec per checkout, using a separate branch and checkout for parallel work. Verify the local Blueprint skills before use. Root `.agents/` and `.claude/` are ignored by Git. The packaged roles live under `engineering-workflows/.agents/`. Keep these two sets of instructions distinct.
- Follow the source feature lifecycle. In Codex use `$feature <id>`, obtain spec approval, then `$implement`, `$check`, `$audit current` and `$complete` as applicable. A registered source mission must reconcile the approved Blueprint spec with the mission plan and follow the repository’s landing policy. Report any policy conflict before publication.
- Check [open PR #17](https://github.com/yairabf/my-ai-workflow/pull/17) for overlap in GitHub check discovery and OpenCodeReview receipts. Reuse landed work or coordinate the overlap. The source snapshot used here excludes that open PR.
- Changes to public package inputs require a stable version increase under the current release check. A push to `main` can publish `@yairabf/engineering-workflows` as npm `latest`. Test a local archive first. Review release impact before landing a package change. A pilot approval grants no authority over this repository.

## 4. Runtime and ownership

`MCP client → registered service → mission controller → trusted Docker launcher → isolated role tools`

The same controller sends validated delivery requests to a trusted GitHub adapter. It owns the transition from one role to the next. The external client submits a goal, reads status and supplies decisions.

| Owner | Responsibilities and limits |
| --- | --- |
| Repository | Product knowledge, development rules, acceptance criteria, build commands, tests and CI. Change through reviewed project work. |
| Trusted service | Resolve the registered project, authorize the caller, own request records, mission revisions, approvals, locks, evidence and recovery. Retain the existing file-backed store on persistent storage. |
| Launcher and Pi runtime | Select a verified pack and model, establish a fresh session, authenticate to the provider, launch restricted tools and measure the result. |
| Role environment | Use only the mission inputs, approved tools, scoped working files and scratch space. Return a structured handoff. |
| Trusted GitHub adapter | Confirm account and destination, create or reuse issues and PRs, publish reviewed commits, retrieve checks and enforce authorized merges. |

Use one logical registry and a supervised worker for each registered project as the initial deployment. Retain one registration per service process where practical. Share the existing MCP protocol across projects. A verified router or separate project endpoints may select workers. The server must derive the route from authorized registration data. The launcher alone manages Docker resources on the builder. Each mission has a private writable workspace, with fresh role containers or equivalent mounts appropriate to the stage.

## 5. Functional requirements

All requirements in this section are P0 for Phase 1. The work packages in section 9 introduce them incrementally.

### FR-01 — Register an existing or new project

- Resolve the GitHub owner, repository, immutable numeric ID, default branch and authorized destination. Store the trusted registration outside the checkout. Validate Git root, origin and ID before adopting a directory. Only an operator can choose an existing path under a configured project root.
- Reuse a verified checkout, including its untracked installation and checkout-local settings. Clone once when needed. Concurrent registrations must converge on one canonical checkout. Report conflicting paths, origin changes, dirty files or an ID mismatch with a recovery action. Never reset or relocate an existing checkout automatically.
- Read-only inspection reports knowledge readiness, execution readiness and delivery readiness independently. Each result includes evidence, missing inputs and the smallest corrective action. Repeated inspection has no side effects. After a merge, resolve the next mission’s base from a fresh verified remote ref even when the reference checkout still points to an older commit.

### FR-02 — Prepare project knowledge

- Discover equivalent documentation by content and record supporting paths for purpose, users, scope, stack, data model, architecture, conventions, constraints, roadmap, build, tests and CI. Mark each area `ready`, `incomplete`, `missing` or `conflicting`. Ask only for decisions the available material cannot settle.
- For a new project, use existing Blueprint templates for the overview, identified features with acceptance criteria, rules, architecture, verification and `AGENTS.md`. For a mature project propose only the missing material. Restore an interrupted questionnaire from its last saved answer.
- Show a proposed diff before publication. Use an explicitly authorized initialization branch and reviewed PR. Repeated initialization reuses an existing proposal. A truly empty repository needs an approved initial base before it can receive a PR. Report that bootstrap action explicitly.
- A repository with complete knowledge can proceed directly to runtime setup. Knowledge that materially affects the requested scope or verification must be settled before implementation. Keep manual invocation available outside the factory.

### FR-03 — Prepare and verify the project runtime

- Pin an operator-selected package release and verified source revision. Compare the installed files with the pin and preserve conflicts for operator resolution. Record service, launcher, adapter, pack, guest image and tool versions or digests. Detect incompatible combinations before dispatch. Resume under the recorded version or require an explicit compatible migration.
- Use Pi first. Allow a project default and a validated per-mission override drawn from installed, qualified adapters. Report unsupported selections explicitly. Preserve the existing role-model preferences and approved fallback order. Record requested and actual provider/model, selection evidence and launch/session IDs.
- Run Initiate for first-time preparation. Verify all required role definitions, referenced files, prerequisite skills, binaries, provider access, Git identity and baseline commands. Distinguish offline model discovery from an authenticated smoke test. Check the effective role environment before making a model call.
- Use the existing helpers for models, readiness, delivery settings, regression recipe and project approvals. Load the trusted project’s settings even when a mission uses private Git metadata. Supply a minimal verified snapshot to the role. Keep Git metadata and secrets out of commits and receipts.
- Confirm the delivery account, repository, base, supported connection, permitted publication operations, CI names and modes, OpenCodeReview policy and merge method. Confirm a versioned regression recipe with runtime, dependencies, build, environment, readiness, fixtures, cleanup, CI equivalence and uniquely identified checks with commands and expected outcomes. Explicitly describe inapplicable steps.
- A delivery mission requires a valid destination, model mapping, recipe and permissions before implementation. Surface gaps at admission. Permit explicit read-only investigation or planning while delivery setup is pending. A waiting mission resumes under its original ID after preparation. For the first implementation, use a preconfigured test project. The interactive setup path follows in feature 29.

### FR-04 — Admit a mission and run independent stages

- Validate the caller and project, save an immutable request and return a durable mission ID before slow GitHub or model operations. Acknowledgement means the service accepted responsibility. Persist the issue and legacy job ID association when available. A crash after acknowledgement must leave recoverable work.
- Accept an existing issue or a plain-language task. Verify an existing issue belongs to the registered project. If issue creation is authorized, create it once and reconcile uncertain results using a stable correlation record. Prevent two active starts for the same ticket. Independent tickets can run concurrently.
- Bind the idempotency key to project ID and `requestId`. Retain the normalized payload fingerprint including issue, Markdown, optional `conversationId` and execution overrides. Identical retries return the original identifiers. Conflicting reuse returns a conflict. A different authorized client can query status without replaying the submission.
- The supervised service dispatches the next eligible stage while the client is disconnected. Start a fresh session for every role and repair attempt. Only explicit handoffs cross sessions. The reviewer receives requirements, approved plan, candidate diff, tests and evidence, with access to inspect the actual candidate. Exclude the developer’s private conversation.

| Stage | Access and required output | Transition |
| --- | --- | --- |
| Initiate / readiness | Trusted setup with approved changes, then verified settings and input manifest | Ready or precise preparation blocker |
| Investigate | Read-only base snapshot, repository findings with file references | Investigation brief |
| Plan | Fresh context, original criteria and investigation brief | Versioned plan, verification steps, regression criteria and approval decision |
| Implement / repair | Temporary write access to just the mission workspace | Local tests and clean candidate commit, or explicit partial work checkpoint |
| Review | Fresh read-only candidate inspection | Pass for exact commit, actionable changes or missing evidence |
| PR / delivery | Trusted publication after independent review and local verification | One PR with confirmed head, required CI and review evidence |
| Regression | Independent clean environment for the verified PR head and current recipe | Pass, reproducible product failure or Blocked, with cleanup evidence |
| Complete | Fresh session reads current evidence, trusted adapter refreshes the gate and checks authority | Verified PR awaiting merge, confirmed merge or explicit blocker |
| Post-merge | Clean checkout of the actual resulting commit | Verification result and final receipt |

Local regression may run before publication. Formal Regression requires a confirmed PR head. Track CI as it arrives and honor the installed stage prerequisites. A ready PR is a valid delivery outcome. Keep it addressable for an authorized later merge.

### FR-05 — Persist the plan, evidence and checkpoints

- Assign stable IDs to the original acceptance criteria. Link each plan step to the criteria it covers, its verification method, status and evidence. Record revisions and reasons. Preserve the original request. Material scope or criterion changes require an authorized decision and a new plan binding.
- At each transition persist project and mission IDs, workflow revision, expected prior state, active attempt and owner, role/session, timestamps, workspace reference, base, branch, candidate, approved plan digest, settings revisions, outstanding work, failure classification and next action. Write artifacts durably before publishing the checkpoint that references them.
- Use atomic updates and revision checks. Store append-only evidence with producer, time, digest and subject. Preserve earlier failures, superseded verdicts and recovery attempts. Validate structured handoffs before advancing. A session ending, missing output or a partial commit cannot qualify as a passing candidate.
- Retain a recoverable Git bundle or equivalent verified commit snapshot for each candidate. Preserve partial work separately. Restore into a clean directory, verify ancestry, integrity and expected commit before reuse. Never discard uncommitted changes to force progress.

### FR-06 — Enforce decisions, bounded repair and recovery

Maintain three project choices. Continue reading valid legacy `plan` and `merge` grants using their existing meanings. Update strict readers and writers together or use a compatible extension for the third choice.

| Choice | Default | Authorized behavior |
| --- | --- | --- |
| Allow automatic plan approval | Off | Only a scoped, unambiguous plan with observable acceptance criteria qualifies |
| Ask the operator when blocked | On | When off, try a bounded, authorized resolution within the approved scope. Preserve required human decisions |
| Allow automatic merge | Off | Only a currently eligible PR with passing required evidence and matching project authority qualifies |

- Store decisions in trusted project state. Record actor, time, authority, project, mission, expected revision and exact subject. Bind a plan decision to its file and digest. Bind a merge decision to repository, PR, base, head SHA and current evidence ID. Match the head in the GitHub operation. A changed head invalidates prior approval for that head.
- A new advance grant affects subsequent missions. Revocation affects running missions before their next gated action and cannot be undone for that mission by re-enabling the grant. Serialize permission checks with their action while allowing revocation during long-running roles. A request, agent output or repository file cannot grant permission.
- Use one repair counter across review and delivery re-entry. After two unsuccessful product repairs, preserve the current diagnosis and continuation rules. A fresh repair uses the same mission branch, a new session and a focused handoff. Require fresh independent review, current checks and formal regression for every revised candidate.
- Track transient service failures separately. Persist attempts, next retry time and reason. Use bounded backoff for temporary reads such as GitHub 504s. Preserve the existing worker default of three failed attempts per revision and one-use retry with the current failure ID. A restart must not reset the budget. Avoid nested unbounded retries.
- On ambiguity, missing authority, stale evidence, failed isolation or exhausted recovery, stop chargeable calls and expose the minimum required decision. For expired provider credentials, identify the trusted credential owner, renew through the supported owner flow and verify the new session before resuming. Refresh replaced read-only mounts when necessary.
- On startup and reconnection, reconcile live role sessions, Git state, saved outputs, CI and remote operations. Adopt the existing result if valid. If an operation may have succeeded, determine its outcome before repeating it. An uncertain result that cannot be resolved safely becomes a visible blocker.

### FR-07 — Isolate concurrent work

- Run at least two independent missions in the same repository with overlapping execution. Give each its own branch, working files, session, scratch, task state, evidence, locks and disposable test resources. A mission waiting on a decision or CI must release its execution slot.
- Prefer a linked worktree where the trusted host can manage Git administration without exposing shared writable metadata. Validate the `.git` pointer, common directory and paths as seen inside Docker on Windows. When this cannot be guaranteed, provision a self-contained Git store per mission from the verified base. Record the selected mode and reason. Test the fallback as a supported execution path.
- Serialize shared Git administration, registry changes and conflicting ref updates only for their duration. Narrow the existing store-wide active selection, scheduler tick lock and project run lock. Ensure a single live owner per mission attempt. A recovered worker must reject late writes or delivery requests from a superseded attempt. Preserve repository-wide approval revocation.
- Detect a moving base before publication and merge. Re-evaluate affected checks and repository rules. Preserve unrelated intervening changes. When integration requires a changed candidate, re-enter review and verification. Report unresolved conflicts. Clean up only mission-owned resources after verifying work and evidence are retained.

### FR-08 — Expose mission status and decisions over MCP

Extend `mission-mcp.mjs --service`. Preserve existing tool names, request shapes and the local `--state` workflow. Advertise new fields and lookup modes through the service schema. The names below describe the target contract.

| Operation | Required behavior |
| --- | --- |
| `register_project`, `inspect_project`, `initialize_project` | Operator registration and initialization, an authorized read-only readiness report and resumable setup decisions |
| `submit_mission` | Return the durable mission ID, request ID, current state and known job/ticket association. Return the same mission on a valid retry |
| `mission_status`, `list_missions` | Look up by mission ID, retain repository/issue lookup, list authorized projects’ missions by stage and update time. When several missions match a legacy singleton request, require an explicit selector |
| `approve_plan`, `approve_merge` | Retain the installed expected-revision, plan and merge evidence inputs. Return the updated decision or a stale-decision error with the current revision |
| `retry_mission`, `continue_repair`, `resolve_advisory` | Require the applicable permission and current failure, revision or evidence identity. Preserve the prior disposition |
| `get_mission_artifact` | Return the authorized plan, brief, handoff, test, review or delivery receipt by mission and artifact ID, with revision and digest |

The client displays current stage, observed activity, role verdict, pending decision, next action, blocker and verification status separately. Include branch, candidate SHA, PR, CI, review, regression, delivery, merge commit, most recent heartbeat and update time when known. Report unavailable or stale workers honestly. Provide mission-scoped resource updates where supported and a reconnectable polling path. A connected chat is never required for progress.

**Example of a plan awaiting a decision.** The identifiers and fields illustrate the target response. Existing clients retain their established fields.

```json
{
  "missionId": "m-102",
  "repository": "example/widgets",
  "issue": 42,
  "revision": 6,
  "stage": "approval",
  "execution": "waiting_for_decision",
  "activeRole": null,
  "lastRole": { "name": "plan", "sessionStatus": "finished", "verdict": "submitted" },
  "pendingDecision": { "kind": "plan", "plan": "plan-2.md", "revision": 6 },
  "nextAction": "Review plan-2.md and approve it or explain the required change.",
  "candidateSha": null,
  "pr": null
}
```

### FR-09 — Exchange trusted evidence and deliver to GitHub

- The trusted launcher provides pinned instructions and referenced files, validated handoffs and model-selection evidence. The authenticated GitHub adapter retrieves live facts. Export a fresh, immutable, read-only receipt for each refresh. Verify its digest and availability from the role environment before dispatch. Keep the trusted original outside the workspace.
- Include the mission, role, session, plan digest, repository ID, base, branch, PR, reviewed SHA, policy and recipe revisions, observed times, checks and run IDs, review disposition, unresolved threads, gate result and source references as applicable. Validate that each receipt belongs to the current attempt or is an explicitly reusable prior result for the same inputs.
- Record publication intent durably. Push only the verified candidate to the authorized branch and create or reuse the matching PR. Re-read its head. Publication permission is independent of merge permission and belongs to the trusted connection and mission scope. A changed destination or account requires resolution.
- Read live required checks, branch rules and configured verification names. Require actual project verification under blocking CI. Respect configured blocking, advisory and skipped review modes. For base-triggered review runs, bind the posted review to the PR and candidate. An unavailable policy lookup must remain distinguishable from a confirmed empty result. Record the attempted sources and follow the installed gate.
- Triage blocking failures. Route reproducible code defects to Implement with affected criteria, SHA, failing step and evidence. Return to the same PR after renewed review. Report advisory findings under their configured policy. Use the installed continuation and diagnosis rules for missing coverage or infrastructure failures.
- Formal Regression runs in a clean disposable checkout or installation. Record artifact identity, command results, smoke coverage, observed output and cleanup. Reuse only equivalent CI evidence verified against the confirmed workflow, run attempt, current commit and recipe. A changed recipe requires a new regression verdict. A cleanup or verification gap is Blocked.
- Complete requires a current independent review, delivery Pass and formal Regression Pass. Recheck the current permission, GitHub policy, PR identity, findings and installed gate immediately before an authorized merge. Use the approved method and enforce the expected head atomically. If evidence changed materially, invalidate affected decisions. Refreshing a timestamp alone must not manufacture authority.
- Support the installed manual handoff for an operator-driven run. Mark it visibly as assisted. Registered execution follows its configured trusted connection and recovery rules. Record any missing connection and pause after the retry limit. A manual handoff cannot count as autonomous acceptance.
- For blocking OpenCodeReview, send each new review observation to an independent reviewer for classification. Verify coverage of current findings and thread dispositions against the current head. A newer observation supersedes the earlier classification. Reconcile ambiguous thread updates before attempting a second change.
- Confirm the remote merge and resulting commit, then verify that commit in a new clean environment. Preserve the merge receipt even if testing fails. Expose `merged_pending_verification` or `merged_verification_failed` until resolved. Recovery at that point retries verification alone. Record completion when the configured verification succeeds.

## 6. Runtime boundaries and operations

### Access and isolation

- Authenticate the caller on the private connection and authorize every read, artifact lookup and mutation against the registered project. Distinguish a read-only client, a submitter, an authorized decision-maker and operator administration. The same operator may hold several permissions. A submit-only client cannot grant itself permission through task text. Prevent cross-project and cross-mission evidence access outside the caller’s scope.
- Use sibling Linux containers on Windows Docker Desktop. Keep the canonical checkout read-only to role tools. Restrict writable source access to active implementation or repair. Revoke the previous writer before reading the candidate for review. Give tests disposable scratch space. Verify paths, mount modes, Git trust and actual process access. Reject path traversal, links outside permitted roots and broad host mounts.
- Keep the Docker socket, GitHub publishing credentials, provider credential store, Canvas keys, registration and trusted state outside untrusted tools. Pi’s authenticated process can use the approved provider. Its shell and file tools receive only approved inputs. Use a minimal tool environment, restricted network access and explicit tool/extension registration. Keep secrets out of diagnostics, prompt attachments, logs, bundles and status.
- Recheck every enabled path, including command hooks and any host-side file previews. The pilot’s Pi 1.6.0, Gondolin 0.14.0 and pi-acp 0.0.33 patches provide comparison tests. Direct Docker may use the existing restricted Pi workspace tool. Require equivalent observed isolation for the chosen path. Record any required patch or guest-image pin with its rebuild instructions.
- Prevent target code from supplying trusted launcher scripts, gate implementations or runtime extensions. Test self-hosted changes with test credentials or local adapters. Only the installed, verified control version can make real publication decisions.

### Persistence, recovery and upgrades

Persist registrations, configuration references, per-project approvals, request mappings, mission state, receipts and candidate recovery data independently of disposable containers. Keep the current file-backed design while it meets the tests. Use atomic writes, revision checks and durable operation IDs. Protect sensitive evidence with project access controls. Delete temporary environments after verified teardown or record a cleanup blocker.

Run the worker under builder supervision independent of SSH. Document prerequisites for Docker Desktop availability, host power and sleep settings, restart behavior, storage locations, backup, restore, credential renewal and log inspection. Measure readiness after a Windows restart and with the client disconnected. Report any operator sign-in dependency. Expose a worker heartbeat and the last completed tick so an idle worker can be distinguished from an unavailable one.

Introduce the direct adapter alongside existing registrations. Test compatibility using copies of earlier mission histories and approval files, including incomplete jobs. Retain historical revisions, artifacts and completion receipts. Quarantine incompatible registrations on their existing version and surface a migration report. Never rewrite history to make a reader accept it. For a deployment change, drain active work, verify backups and restore only compatible state without discarding decisions written since the snapshot.

### Deployment contract

Use Node.js 22 or newer, Git, a running Docker engine and the existing trusted GitHub CLI connection for the first adapter. Include required test runtimes in pinned images. Prefer persistent Linux storage for Git and locks where available. Verify the chosen Windows mounts with real commits, replacement containers and restarts. Capture resource limits and queue excess work if the host lacks capacity for another role.

Keep the current registered entry points as compatibility targets. From the verified service root, the supervisor runs the first command and each authorized stdio client connects through the second. The service registration supplies project paths and the adapter selection. These commands by themselves start the legacy path on 1.3.1. The direct adapter must be selected and verified before the standalone pilot.

```bash
node engineering-workflows/mission-service.mjs serve /etc/ew/project.json
node engineering-workflows/mission-mcp.mjs --service /etc/ew/project.json
```

## 7. Mission state and evidence rules

Keep the existing internal stages. Add a public execution state alongside them so a board can show progress without guessing from a conversation. The following rules take precedence over UI labels.

| Event | Durable state and next action |
| --- | --- |
| Client exits during investigation | Continue on the builder. A reconnect returns the same mission and latest checkpoint |
| Plan ready, human decision required | Release the worker slot, expose the exact plan, digest and revision, resume only on a valid decision |
| Review requests changes | Persist actionable findings, start one eligible repair on the same branch and preserve the shared repair count |
| GitHub read times out | Report `waiting_for_external_service` with next attempt time. Recheck the gate when service recovers |
| Provider login expires | Report a credential-renewal blocker without revealing credentials. After owner renewal, verify authentication and resume |
| A role ended before the controller recorded its handoff | Reconcile its session ID, output digest and actual workspace. Accept a matching complete result once, otherwise resume from a verified checkpoint |
| Issue, PR or merge request has an unknown outcome | Reconcile with the provider. Reuse the confirmed result or stop on ambiguity. Recover the missing receipt before continuing |
| PR head changes | Invalidate candidate-specific passes and merge authority, then review and verify the new head |
| Two workers claim one mission | Only the current owner can advance the revision or perform a trusted operation. A late result is retained as diagnostic evidence |
| Delivery is complete and merge is deferred | Report the reviewed PR and remaining decision. Retain branch and evidence. A later merge starts with live revalidation |
| Merge verified | Link the approved candidate, resulting commit, post-merge test outcome and completion receipt. Remove temporary execution resources |

## 8. Acceptance tests

All rows require repeatable evidence. Use disposable fixtures for failure injection. Record the tested source revision, project and mission IDs, session identities, decisions, hashes, command outcomes, timestamps, external links and cleanup. A UI screenshot alone cannot establish a transition.

| ID | Exercise | Pass condition |
| --- | --- | --- |
| AT-01 | Run baseline and existing manual role entry points | Existing checks pass. Manual projects work without registration. Legacy status, retries and receipts remain readable |
| AT-02 | Register an existing checkout twice and race two registrations | One verified registration and canonical checkout. Existing settings and untracked resources survive. A mismatched origin is rejected |
| AT-03 | Inspect clean, partial, complete, conflicting and already-initialized projects | Only missing knowledge is proposed. Conflicts are identified. A retry produces no duplicate initialization PR |
| AT-04 | Omit a skill reference, alter a pin, remove Git, select an unavailable model, omit recipe or delivery settings | Appropriate readiness check identifies the exact gap before the affected work. Restoring configuration resumes the same mission |
| AT-05 | Exercise the direct Pi adapter with synthetic credential markers and an authenticated provider smoke test | Every enabled tool obeys scope. The provider succeeds, synthetic secrets stay outside the tools, and owner renewal recovers an interrupted session |
| AT-06 | Replay an identical submission during disconnect and after restart, then reuse the key with altered content | One durable ID, one job and at most one created issue. Altered content conflicts. Existing-issue intake creates no issue |
| AT-07 | Run human and advance-grant policies, revoke a grant mid-run, replay a stale decision and attempt access from another project | Valid decisions advance once. Wrong scope, revoked authority, stale revision, plan or head fail closed. Unapproved work stays paused |
| AT-08 | Compare session completion with a blocked verdict, then supply a fresh receipt | The client displays Blocked and the actual reason. A new immutable receipt resolves the gap while prior attempts stay readable |
| AT-09 | Deliver a pilot feature with one intervening change on main | Reviewed candidate, live PR, required CI, formal regression and authorized completion match. Both changes survive and post-merge tests pass |
| AT-10 | SF-002 and SF-003 run from the same base, with two distinct features and an overlap in execution | Workspaces, branches, sessions, permissions, locks and evidence are independent. One waits for approval while the other progresses. Verify linked mode if safe and force the private-store fallback |
| AT-11 | SF-004 interrupts a role, restarts the service and simulates a lost GitHub response after issue creation, PR creation and merge in separate runs | A single worker resumes the correct checkpoint. Exactly one of each authorized effect exists. Completed work is reused. A failed post-merge test triggers no second merge |
| AT-12 | SF-005 produces one controlled CI failure and a changed candidate, then exhausts repair attempts in a separate fixture | The coder repairs the same PR. Fresh review, CI and formal regression bind to the new head. The exhausted case pauses with evidence |
| AT-13 | SF-006 closes the real submitting client after acknowledgement, reconnects from another authorized client, supplies configured decisions and disconnects again | Builder progresses between decisions and returns a verified PR or authorized merge. No manual role starts, handoff copying, permission edits or polling by the operator |
| AT-14 | Simulate two transient GitHub failures and a persistent outage, test recovery after builder restart, restore a candidate and release archive | Bounded retries survive restart. The persistent outage exposes a retryable blocker. Restored artifacts verify and the last compatible runner can resume safely |

SF-001 is the reference case. SF-002 through SF-006 are planned acceptance exercises. Each live publication or merge uses that exercise’s own authorization.

## 9. Implementation backlog

These are proposed Blueprint IDs at the reviewed source revision. Check the current highest ID and use the next free contiguous range if necessary. Append entries and preserve all earlier IDs. Each row is one reviewable feature. Split a row during specification if the repository calls for a smaller change. The original work packages W1–W8 are retained as traceability labels.

| ID | Feature for the build plan | Depends on | Evidence |
| --- | --- | --- | --- |
| 25 | **Direct Docker planning fixture** — Run one existing-issue fixture through the registered service to a plan decision without the named Canvas services. | Baseline | W1/W5, AT-01 and the offline portion of AT-13 |
| 26 | **Existing checkout registration** — Resolve verified checkout identity and runtime readiness under a dedicated registration. | 25 | W3, AT-02/04 |
| 27 | **Isolated Pi planning on Windows** — Launch verified Investigation and Plan sessions through direct Docker, then retrieve the pending plan after disconnect. | 26 | W4/W5, AT-04/05/08, first live checkpoint |
| 28 | **Durable intake and client access** — Add durable admission, replay, mission lookup, artifacts and scoped decisions to the existing MCP service. | 26 | W6/W7, AT-06/07 |
| 29 | **Project initialization** — Inspect knowledge, propose missing content and confirm runtime, permissions, models, delivery and regression settings. | 26 | W2/W3, AT-03/04/07 |
| 30 | **Private implementation and review** — Grant scoped writes, preserve a recoverable candidate, revoke writes and run independent review. | 27, 28 | W4/W5, candidate and workspace tests |
| 31 | **Trusted delivery** — Publish a reviewed branch, reconcile the matching PR and provide fresh evidence to isolated roles. | 29, 30 | W5/W7, AT-08/09 |
| 32 | **Regression and completion** — Verify a clean PR head, enforce merge decisions and reconcile post-merge verification. | 31 | W5/W6, AT-09 |
| 33 | **Concurrent missions** — Scope store selection, dispatch, workspace ownership and status to each mission while retaining shared approval revocation. | 28, 30 | W4/W6, AT-10 |
| 34 | **Automatic recovery** — Reconcile interrupted sessions and external operations with bounded retries and persisted ownership. | 32, 33 | W6, AT-11/14 |
| 35 | **CI repair and re-verification** — Close the loop from a confirmed blocking finding through a new reviewed head on the same PR. | 32, 34 | W5/W6, AT-12 |
| 36 | **Unattended builder acceptance** — Prove disconnect, reconnect, service restart, package compatibility and rollback on Windows. | 25–35 | W8, AT-01 through AT-14 |

**Work package key.** W1 covers the baseline, W2 project knowledge, W3 registration and settings, W4 workspaces, W5 role execution, W6 state and recovery, W7 MCP, and W8 end-to-end acceptance.

Every increment must keep existing gates, idempotency and recovery safeguards working. The later recovery and repair items expand coverage across integrations. Finish one supervised mission before proposing the source repository as the next work target.

### First feature specification boundary

**Goal for 25.** Prove that an external caller can leave after submission and the existing worker can reach a pending plan through an execution adapter independent of the named Canvas containers. Use scripted roles and a local test repository. The live Pi test follows in 27.

- Given a disposable project, a known issue and plan approval required, submit once through the registered MCP service, capture its identifier and terminate the client. Keep server supervision independent of the client. Use the repository’s offline fixtures for provider and GitHub behavior.
- Drive the existing investigation and planning contracts through a test adapter in isolated Docker execution. Make the same test fail if the direct path tries to use the configured OpenHands reader or writer. Implement the smallest adapter change the baseline proves necessary.
- Reconnect with a fresh client, read the same job and exact plan, and verify one valid handoff for each role. Retrying the same submission returns the same job. Implementation waits for a decision. Record any unplanned manual step.
- Keep ordinary offline tests runnable without Docker. A skipped Docker test leaves the integration result pending. Execute the Docker fixture on Windows or a local Docker host and repeat on the Windows builder for acceptance. Use disposable resources only. Defer live publication, merge, second-project administration and concurrency to their dedicated features.

## 10. Verification and release

Run the repository’s required verification from the source checkout. The second command provides the offline acceptance detail when needed. Set `EW_VERIFY_BASE` to the actual comparison commit for committed changes.

```bash
bash .github/scripts/engineering-verify
node --test engineering-workflows/mission/local-acceptance.test.mjs
```

For changed behavior, run the affected mission, builder and Initiate helper tests and the corresponding acceptance rows. Review the actual diff against the approved spec. Include the passing and failing cases, exact runtime, observable side effects and any unexecuted checks in the handoff. Keep production credentials out of fixtures.

For a clean committed package candidate, use the repository’s existing public packaging path with a fresh, existing output directory outside the source tree. Set the example variables to the PR base SHA and that directory.

```bash
python3 .github/scripts/public-release-version.py check "$BASE_SHA"
bash .github/scripts/pack-engineering-workflows "$OUTPUT_DIR" public
```

Verify the archive manifest, installed revision and manual installation in a disposable target. Exercise upgrade from 1.3.1 with intact, locally modified and conflicting files. Check that older registrations and valid approved settings survive. Verify service payload and installed skills independently. Maintain operator instructions for startup, status, credentials, backup, restore, safe upgrade and recovery.

**Done for Phase 1** means all acceptance rows have evidence, including a real Windows run with a disconnected client and no operator acting as scheduler. Record external service failures and all required human decisions. Retain a reproducible package and a verified recovery path. Treat deployment, npm release and retirement of the prior pilot as separate operator actions.

## 11. Codex kickoff

Copy this instruction into Codex on the Mac with the source repo open and this PRD attached or saved in `docs/`.

```text
Prepare the first Autonomous AI Workflow Runner feature in yairabf/my-ai-workflow.
Use this PRD, AGENTS.md and the current AI Blueprint workflow.

Check the current base, outstanding branch changes, active spec, installed
Blueprint skills, existing service tests and overlap with PR #17. Use an
isolated development checkout. Preserve other work and earlier feature IDs.

Run the repository baseline. If it fails, identify and report the pre-existing
failure separately. Reconcile the project plan with this PRD, append the
section 9 items to the build plan using available IDs, then use the installed
overview workflow to refresh generated context. Inspect the resulting diff.

Select the first new item explicitly with $feature and its assigned ID.
Draft only the Direct Docker planning fixture spec. Identify what the existing
offline acceptance test already proves and what still depends on Canvas.
Include the disconnect test, exact files involved, available Docker test host,
release impact and how the test will prove implementation stayed blocked.

Return the baseline results, planning diff and proposed spec for approval.
Stop before implementation, publication, deployment or changing live services.
```

### Source references

- [Source repository instructions](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/AGENTS.md) · [Blueprint build plan](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/blueprint/build-plan.md)
- [Mission contracts and registered service](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/engineering-workflows/mission/README.md) · [Registered service implementation](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/engineering-workflows/mission/service.mjs)
- [Pi session launcher](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/engineering-workflows/builder/pi-session.mjs) · [Approval choices](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/engineering-workflows/.agents/skills/workflow-initiate/references/approvals.md)
- [Formal regression](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/engineering-workflows/.agents/skills/workflow-regression/SKILL.md) · [Completion](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/engineering-workflows/.agents/skills/workflow-complete/SKILL.md)
- [Public release workflow](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/.github/workflows/public-package-release.yml) · [Version policy](https://github.com/yairabf/my-ai-workflow/blob/d34cad8ad10cddd1541113c621fea681f7d20037/.github/scripts/public-release-version.py)
