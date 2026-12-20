# Mission controller

Run the controller from the pack root with Node 22 or later. Choose a dedicated
state directory on a local filesystem that supports hard links. Its parent
must exist and the directory must be outside the pack and the target checkout.
Each directory tracks one active mission and retains completed missions. A delivered
but unmerged mission remains active until its confirmed completion receipt is
saved. New submissions cannot replace it or create a new tracker issue, but
replays of accepted requests remain available. Keep
the directory private, since it contains the original handoffs. Leave
credentials in the role or GitHub runtime's credential store.

```bash
node engineering-workflows/mission-controller.mjs --help
node engineering-workflows/mission-controller.mjs --state "$mission_state" submit OWNER/REPO 7 mission.md
node engineering-workflows/mission-controller.mjs --state "$mission_state" status
```

Use the observed revision as `--at REVISION` when recording a handoff, approving
a plan, or submitting another ticket. Keep the revision that a role was given
with its result. If another invocation advances the mission, read status and
check whether the result still applies. Running the identical command with the
original revision and inputs reports the previously accepted revision. After an
interruption, run status and retry from the last published revision. Use
`status OWNER/REPO ISSUE` to look up a ticket without relying on the current
checkout. Leave the saved JSON and Markdown files as written by the controller.

## Connect a builder-local MCP client

Configure a trusted client to launch the following stdio server with Node 22 or
later. Replace both example paths with absolute paths on the machine launching
the process. The second path is the builder's existing project bind mount
followed by `ew-remote/mission-state`. Its parent must exist. The launching
account needs access to that private directory. The server negotiates MCP
revision `2025-06-18`.

```json
{
  "mcpServers": {
    "missions": {
      "command": "node",
      "args": ["/path/to/pack/engineering-workflows/mission-mcp.mjs", "--state", "/path/to/project-bind/ew-remote/mission-state"]
    }
  }
}
```

For a disposable exercise, use an empty temporary directory as the parent and
set the final argument to its `mission-state` child. In the client:

1. Call `submit_mission` with `{"repository":"example/demo","issue":7,"markdown":"Show the output option in CLI help."}`. Expect `{"revision":1}`. Reconnecting and repeating this call returns the same revision.
2. Call `mission_status` with `{}`, or with `{"repository":"example/demo","issue":7}`. Expect `stage` to be `preparation`, `revision` to be 1, a readiness instruction in `nextAction`, and null for `pendingPlan` and `prUrl`.
3. On a configured builder using a real ticket, the operator runs `node engineering-workflows/builder-plan.mjs run OWNER/REPO ISSUE` separately. When status reaches `approval`, display the returned pending plan as Markdown text. The operator approves the plan through the builder. Subsequent status calls include the latest recorded PR URL when available.

For the next ticket in the same store, read current status after delivery and
pass its revision as `expectedRevision` to submit. Repeat the same arguments,
including that revision, when retrying. The default expected revision is zero.
Each successful result includes structured JSON and its text equivalent.
Tool errors set `isError` and return `code` and `message` in both forms.

| Code | Client action |
| --- | --- |
| `invalid_input` | Correct the fields using the advertised schema. |
| `missing_mission` | Check the ticket, or submit the first mission. |
| `stale_revision` | Read current status before deciding whether to resubmit. |
| `active_mission` | Resume the active ticket and wait for delivery. |
| `internal_failure` | Ask the operator to check store access and integrity. |

## What to submit

The mission input is UTF-8 Markdown with the goal and any acceptance criteria,
source reference, and constraints you have. The controller adds the canonical
issue URL. Include that URL in every subsequent UTF-8 Markdown handoff. In
artifact references, include the full filename shown by status. The command
checks the revision, stage, and handoff identifiers. Use the existing
[development workflow](../workflows/development.md) to collect and verify the
facts supplied by each role.

| Handoff | Content and action |
| --- | --- |
| `record ready FILE` | Run Initiate or confirm readiness for a reused checkout. Record the absolute `**Checkout:**`, the `**Base branch:**`, and the result under `## Readiness`. |
| `record brief FILE` | Run Investigator in a fresh read-only session. Use the role template, including the Mission, Repository context, and Verified findings sections. |
| `record clarification FILE` | Save the planner's question or the operator's answer while planning. Pass the clarification and saved brief to Planner. |
| `record plan FILE` | Use the plan template, cite the saved brief filename in Mission and evidence, and include one `**Decision:** Pending` line under Human approval. Submit a revised pending plan if the approved plan changes before a candidate is recorded. |
| `record plan-feedback FILE` | Send clarification or requested changes back to Planner while a plan awaits approval. Status includes the saved draft to revise, the investigation brief, and feedback. |
| `approve PLAN_FILENAME` | Copy the exact pending filename from status. The controller creates an approved Markdown copy for the developer. |
| `record candidate FILE` | Use the implementation handoff. Give the saved approved filename in Approved plan, the full SHA in Candidate commit, and separate Target (`OWNER/REPO`), Branch, and Worktree fields. Use an absolute worktree path distinct from the readiness checkout. Put factual tests and observed results under Verification. |
| `record review FILE` | Use the independent review template. Name the exact SHA under Candidate and the saved approved filename under Mission and approved plan. Set Target and base to `OWNER/REPO` and add Base branch and full Base commit fields. Set Verdict to `Pass — reason`, `Changes requested — reason`, or `Blocked — reason`. A passing or changes-requested report includes Acceptance criteria and Thermo review and required changes. |
| `record evidence FILE` | To resume a blocked review, give the exact Candidate SHA and the missing evidence. Keep the blocked report as part of the review history. If the code changes, submit its new candidate or repair handoff for fresh review. |
| `record repair FILE` | Use the same branch and worktree, and link the review requesting changes and the reviewed SHA in Repair details. In the fresh review, cite the saved repair filename and the review that requested it under Repair review. |
| `record continue FILE` | After two unsuccessful repairs, record the operator's decision to authorize one more repair. Include the outstanding issues and how to proceed. For blocked Regression, instead record the resolved coverage gap in a `**Resolution:**` field to authorize one fresh attempt. |
| `record delivery FILE` | Record the same-repository PR URL under PR, its full current SHA under Head, CI as Pending, Failed, or Passed, and Advisory review as Pending or Resolved. Cite check results and the advisory outcome (including applicable skips) under Evidence. A new head requires a fresh review. |
| `record head-changed FILE` | Use the delivery fields after verifying that the actual PR head changed, including when it returns to a previously reviewed SHA. If an existing PR changes again while awaiting a candidate or its review or repair, record the latest observed head and retain the earlier history. Submit that head as a candidate and obtain fresh review and delivery evidence. |

Use fields such as `**Candidate:** VALUE` or `- **Candidate** — VALUE`. Keep
role text and fixture evidence separate from the commands you execute. The
controller records supplied evidence locally. Use the existing GitHub
workflow to verify the PR head, publish changes, and make the merge decision.

### Retry blocked Regression

After resolving the coverage gap, create `resolution.md` containing the mission
issue URL and a `**Resolution:**` field describing what changed. Use the revision
shown by status:

```bash
node engineering-workflows/mission-controller.mjs --state "$state" record continue resolution.md --at "$revision"
```

Resume the normal builder run for this mission. The retry uses a fresh independent
Regression session; prior evidence remains in history. If it blocks again, another
operator decision is required. Ordinary resume and same-head delivery refresh do
not authorize a retry.

## Run a disposable local example

From the pack root, paste this block into Bash. It uses fixture handoffs and
does not contact GitHub.

```bash
example_dir=$(mktemp -d)
example_state="$example_dir/state"
example_issue=https://github.com/example/demo/issues/7
example_sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
example_base=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
mkdir "$example_dir/checkout" "$example_dir/worktree"

mission() {
  node engineering-workflows/mission-controller.mjs --state "$example_state" "$@"
}
handoff() {
  { printf '%s\n\n' "$example_issue"; cat; } > "$example_dir/handoff.md"
}
saved_name() {
  mission status | sed -n "s|^$1: .*/||p"
}

handoff <<'MD'
Goal: Show the output option in CLI help.
Acceptance criterion: Help lists the output option.
MD
mission submit example/demo 7 "$example_dir/handoff.md"
mission status

handoff <<MD
**Checkout:** $example_dir/checkout
**Base branch:** main

## Readiness

Fixture readiness is verified.
MD
mission --at 1 record ready "$example_dir/handoff.md"

handoff <<'MD'
## Mission

Show the output option in CLI help.

## Repository context

The fixture uses main.

## Verified findings

Help omits an existing option.
MD
mission --at 2 record brief "$example_dir/handoff.md"
example_brief=$(saved_name 'Investigation brief')

handoff <<MD
## Mission and evidence

See $example_brief.

## Planned changes

Update CLI help.

## Acceptance criteria

Help lists the output option.

## Verification

Run the CLI with --help.

## Human approval

**Decision:** Pending
MD
mission --at 3 record plan "$example_dir/handoff.md"
mission --at 4 approve "$(saved_name 'Pending plan')"
example_plan=$(saved_name 'Approved plan')

handoff <<MD
**Approved plan:** $example_plan
**Target:** example/demo
**Branch:** feature/help
**Worktree:** $example_dir/worktree
**Candidate commit:** $example_sha

## Verification

The fixture help check passed.
MD
mission --at 5 record candidate "$example_dir/handoff.md"

handoff <<MD
**Mission and approved plan:** $example_plan
**Target and base:** example/demo
**Base branch:** main
**Base commit:** $example_base
**Candidate:** $example_sha
**Verdict:** Pass — the exact candidate met the acceptance criterion.

## Acceptance criteria

Help lists the output option.

## Thermo review and required changes

The fixture has no required changes.
MD
mission --at 6 record review "$example_dir/handoff.md"

handoff <<MD
**PR:** https://github.com/example/demo/pull/8
**Head:** $example_sha
**CI:** Passed
**Advisory review:** Resolved

## Evidence

The fixture CI passed and the advisory review reported no findings.
MD
mission --at 7 record delivery "$example_dir/handoff.md"
mission status example/demo 7
```

The final status starts with `example/demo#7 · delivered · revision 8` and shows
the approved plan, passing SHA, PR URL, saved CI evidence, and human merge
decision. Run `node --test engineering-workflows/mission/mission-controller.test.mjs`
to exercise competing submissions, interrupted writes, approval invalidation,
blocked review, bounded repair, and stale delivery evidence.

## Run a ticket on the builder

An empty repository can go through investigation and planning. Before implementation,
initialize and publish the base branch from the builder checkout named in the status
message. Run the same ticket again. The builder records the initial commit, repeats
investigation and planning with the saved operator answers, and waits for approval
of the new plan.


Point the Docker CLI at the Windows builder and run
`node engineering-workflows/builder-plan.mjs run OWNER/REPO ISSUE` from the
repository root. Preparation checks the reader's Pi catalog and records the
checkout and base branch in the mission controller. Repeat the same command
to resume using the saved revision. A different active ticket is reported
before opening the requested checkout. Builder state is under
`ew-remote/mission-state`. If the client terminates while holding
`ew-remote/mission-run.lock`, verify that the original invocation has ended
and inspect controller status before removing the empty lock directory.

The adapter runs eligible roles until a human decision, a delivery result, or
a failure. Each fresh Pi session uses the reader's configured runtime. Its
workspace tool executes in a separate container with only the assigned project
copy mounted. Investigation uses a temporary writable clone. Planning and
review mount their workspace read-only. Implementation and repairs share the
dedicated issue branch and clone. A changed or dirty candidate after an
interruption needs reconciliation before another developer session.

Use the same builder CLI with `status OWNER/REPO ISSUE` to see the stage,
revision and saved filenames. Use `show OWNER/REPO ISSUE FILENAME` to read a
handoff. For an investigator question, create a UTF-8 Markdown answer with the
ticket URL, exact question filename and a populated `## Answer` section. Run
`investigation-answer OWNER/REPO ISSUE ANSWER.md REVISION`, then `run` again.
For a pending plan, inspect its contents and use
`approve OWNER/REPO ISSUE PLAN_FILENAME REVISION`, then `run`. The
`plan-feedback`, `evidence`, `continue`, and `delivery` commands accept a
Markdown file and observed revision as documented in the handoff table above.
Repeat `run` to refresh pending PR checks. Record the advisory disposition for
the observed head after reviewing the findings. For a Resolved builder disposition, include `**Verification checks:** ["verify"]` with the actual documented project verification check names (not unrelated checks), and copy the exact `**Advisory evidence:** <SHA-256 fingerprint>` reported by status/delivery into the disposition file; a stale or absent fingerprint cannot resolve the current evidence. The operator decides on merge unless an effective advance project grant authorizes the trusted builder to request it. The grant never resolves advisory findings or substitutes for current required CI. The merge gate requires every recorded project verification job to pass in addition to the host-required checks; absent names or skipped verification remain pending. The trusted writer binds a Resolved advisory disposition to a fingerprint of the current head, advisory job, configured advisory workflow runs (including detached runs), PR comments, reviews and review threads. A changed, incomplete or active advisory-run snapshot returns the decision to the operator; older dispositions without a fingerprint need refreshing before an advance merge.

If an implementation or repair has committed its work but the captured handoff
fails validation, inspect the reported workspace, commit, failed check and saved
output. Correct the Markdown using the actual commit and verification evidence.
Run `recover-handoff OWNER/REPO ISSUE CORRECTED.md REVISION`, then `run`.
The replacement is checked against the same workspace, SHA, branch, plan and
mission revision before it can reach review. Recovery preserves the original
captured artifact and does not invoke the developer again.

If the planner needs a decision, status shows `planning-waiting` and the saved
question filename. Read it with `show`. Write the ticket URL, that filename
and a populated `## Answer` section in a UTF-8 file, then run
`clarification OWNER/REPO ISSUE ANSWER.md REVISION` and resume with `run`.
The new planner session receives the original brief, question and answer.
Operator Markdown files may use Windows or Unix line endings.

### Remote stage sessions

The builder starts a fresh Pi process for each role attempt. The launcher
assigns its session ID. The mission store keeps the session ID, stage, revision
and captured artifact reference in a session receipt. A legacy handoff can be
resumed with unknown session identity. Preparation and plan-only runs keep
their reader receipts in the ticket run directory. An already verified checkout
reuses readiness. Manual skill use in any supported harness leaves session
selection to the operator.

The PR session summarizes the trusted publication result. After publication,
use `regression OWNER/REPO ISSUE` to request a separate regression handoff
for the reviewed PR head. It receives recorded checks and identifies remaining
verification. This command does not run the full regression suite. After a
human merges the passing PR into the intended base, or when a passing PR is eligible for an advance merge grant, use
`complete OWNER/REPO ISSUE` to request an eligible merge or verify the existing merge on GitHub and record the merge
commit in a fresh Complete session. Both commands use the same builder CLI as
`run`. Delivery agents receive explicit evidence without workspace tools or
GitHub credentials. Repeating a command with the same evidence returns its
saved handoff. Completion still checks the live merge identity. An eligible advance grant
lets `run` proceed from a passing delivery to Complete. A moved head returns
to review; a refusal or uncertain outcome pauses without retrying the merge
blindly. Resume to reconcile the live PR. A successful request followed by confirmation of the same host merge records a separate outcome; when a response was lost or refused, a later merged head is confirmed with uncertain attribution rather than credited to the attempted grant. The builder records the grant,
mission revision, repository, base, PR and head before issuing the exact-head
merge request. See [approval settings](../.agents/skills/workflow-initiate/references/approvals.md)
for operator setup and revocation.

### Repository-scoped remote status

For an operator-managed SSH connection, the trusted server can expose only
read-only mission status by fixing the command and its arguments on the server:

```sh
node engineering-workflows/mission-mcp.mjs --state /srv/ew-remote/mission-state --status-repository owner/repo
```

Use a dedicated SSH account or forced command with read access to the specified
store. The operator must configure SSH authentication and disable unrelated
shell access and forwarding separately; this stdio process does not authenticate
clients itself. Do not allow clients to choose the state directory or repository
scope. The scoped session advertises only `mission_status`, rejects other
repositories, and returns the recorded revision, plan and candidate identities,
review and delivery references, and latest recorded failure for that revision.
Reopening the stdio session reads the same persisted records. It does not start,
resume or approve execution. This is a status-only interface, not a durable job
service or live notification channel.

### Run a registered project on the OpenHands server

Keep the server controller and its trusted runner separate from the role
containers. Install the same verified workflow pack and registration file at
the same path on the controller and runner. Mount the registered state at the
same absolute Linux path as the existing writer and reader. The trusted
control processes need Docker access; role workspaces receive only their
assigned checkout. Install Node, Docker CLI and util-linux flock on the runner.

The operator-owned JSON registration contains `repository`, numeric GitHub
`projectId`, absolute `state`, `runner`, `writer`, `reader` and the verified
40-character `packRevision`. Use a separate `ew-<project>/mission-state`
under the shared builder mount for each registration. The runner remains up
independently of each SSH client and of the controller process. Start
`node engineering-workflows/mission-service.mjs serve /etc/ew/project.json`
under the server process supervisor. The controller requests a tick through
Docker; a kernel file lock serializes ticks. Each tick reads the saved mission
revision before dispatch, preserves failures and bounds retries at a revision.
Restarting the controller leaves an in-flight runner and its lock intact.

Registered delivery, regression and merge decisions require saved project delivery settings with a CLI connection matching the mission repository and base. Confirmed completion stays available even if those settings later become unreadable. If status reports
missing, unreadable or incompatible settings, confirm the connection, CI verification policy
and review policy through Initiate ([delivery setup](../.agents/skills/workflow-initiate/SKILL.md)).
Keep existing valid settings and resume the same job; no new mission or candidate
is required. If the trusted writer cannot confirm its live connection, registered delivery
records a worker failure instead of returning manual publication instructions. After
three failed attempts, restore the connection in Initiate and use `retry_mission`
with the current failure identifier. Incidental successful CI jobs do not establish a verification policy.

Configure the MCP client's stdio command to use the existing authenticated
SSH host and run `docker exec -i CONTROL node /opt/ew/engineering-workflows/mission-mcp.mjs --service /etc/ew/project.json`.
The SSH identity and trusted project registration establish scope. Submit the
ticket's repository, issue, stable requestId and Markdown using `submit_mission`. Retrieve the
exact pending plan with `mission_status`, then send its filename and observed
revision to `approve_plan`. Reconnecting to the same registration returns the
same job identifier. Read status for the active stage, failure revision and identifier, and
pending decision. Manual merge remains an operator decision for the reviewed PR
head. Reuse server-owned settings for verification and delivery.

For a partial implementation, the Developer returns a `**Partial commit:**`
field with the exact clean branch head. The next session checks the starting
ancestry, branch, worktree cleanliness and head before continuing. Incomplete
work cannot enter Review as a candidate. For a packaged CLI installation set
`EW_PACK_REVISION` to its verified Git release pin. A source checkout can
derive the commit from its repository. Upgrade an existing installation using
the normal conflict-preserving upgrade before selecting a different pack pin.

Run both trusted service containers as the mission-state owner with access to the Docker socket group. Mount the same state directory and registration in both. Role containers receive neither the registration nor the socket.

After three failures at one revision, use the failure ID and revision from status to locate the raw diagnostic in the operator-owned job checkpoint. Once the cause is addressed, call `retry_mission` with the repository, issue, expected revision and the worker’s failureId. An old grant cannot authorize another retry.

All registered submissions require a stable `requestId` and can optionally include
`conversationId`. Keep the same identifiers, ticket and Markdown when retrying
an interrupted request; changing the task or conversation under the same
request identifier is rejected. The server retains the original expected
revision, so replay does not resubmit against a newer mission revision. Use a
new identifier for an intentionally new start. A request that cannot proceed
at its original revision reports a conflict rather than silently starting a
new mission.

Conversation association is persisted but does not establish visible chat
notification delivery. MCP resource updates alone do not demonstrate that an
idle Codex conversation receives a message. That requires separate host
integration and live acceptance evidence.

Status includes `conversationIds` for identified submissions whose saved
submission digest matches the original mission revision, and a structured
`pendingDecision` for the current plan approval. These fields support host-side
routing and reconnect recovery; they do not send a chat message. Older request
records without the submission digest do not provide routing information.

For a plain-language start, omit `issue` and supply a stable `requestId`,
`repository` and task `markdown` to the registered `submit_mission` tool.
Plan eligibility checks in the controller and runner use the registered writer's GitHub CLI to verify repository identity. Neither needs local GitHub authentication. An unavailable lookup or changed identity blocks automatic advancement and is reported as an operational blocker, not a plan-scope decision. The writer revalidates authority and identity at advancement.

The trusted controller uses the registered writer's GitHub CLI to create the
issue. It publishes a creation intent before sending the request and stores the
returned issue number. On interruption it looks for the exact request marker
in the registered repository's issues, including closed issues. If no unique
match can be established, the tool reports `issue_creation_uncertain`; it does
not send a second creation request. Preserve the original identifier and marker
while the operator reconciles the tracker outcome. A new request identifier is
for a deliberately different start, not recovery of an uncertain creation.
The submission module owns the request lifecycle. Existing record names are
retained for restart compatibility. The project-scoped request digest binds
both submission modes. An immutable `admission-<revision>.json` reserves the
project admission slot for one request until its mission revision is published.
Other starts (including existing issues) receive `admission_pending` while
that slot is occupied. Retry the original request; its saved admission revision
is authoritative. `request-*.json` reserves the input fingerprint before
any external side effect. `create-*.json` is the exclusive POST intent and
its `.issue` receipt records the tracker outcome independently of mission
revision publication. `start-<id>-<revision>.json` records a revision-specific submission attempt
and conversation. Legacy `start-<id>.json` records remain readable. Only a
matching committed mission revision establishes acceptance; a rejected attempt
can be retried with the same identifier and refreshed revision. The mission
revision is the authoritative job outcome.
The intent and receipt must remain independently publishable because a crash
between POST and receipt must never authorize another POST. Keeping the
original record layout avoids rewriting existing immutable request evidence.

The writer must have issue creation and listing permissions. This integration
requires live verification on the registered deployment.

Registered status includes the candidate verification summary and saved decision
references. CI is omitted when its delivery evidence belongs to another head.
Regression freshness includes the configured recipe revision. A saved merge
summary is not live merge authorization: the writer must still revalidate the
host and authority. Resource notifications report changes in these summaries;
they do not establish visible delivery in an idle Codex conversation.

Registered status includes `completion` when a builder Complete receipt confirms
the merged candidate. The receipt identifies the original mission, delivered
head and observed merge commit, and includes the saved completion Markdown.
Older receipts without these identity fields require Complete to reconcile the
host again. Reading status does not request a merge or send a chat message.

Status also exposes `blocker` for an exhausted worker or a stage requiring
missing evidence or a decision to resume. A successful completion has no
blocker. Resource subscribers receive updates when the saved completion or
worker status changes even if the mission revision stays unchanged. This is
transport-level evidence only; the chat host remains responsible for routing
and presenting a visible message to the originating conversation.

The controller resumes saved approval stages when the captured plan grant is
still effective, and refreshes delivered but unmerged missions regardless of
merge authority. Dispatch is not
approval: the builder still evaluates plan readiness, live repository identity,
current verification, and merge authorization. A revoked grant stops automatic decisions, not verification refreshes. A confirmed completion receipt stops further automatic dispatch.

For a manual merge, use the `pendingDecision` returned by `mission_status`.
Call `approve_merge` with the repository, issue, `expectedRevision`, `head`
and `evidenceId` from that decision. The server preserves the decision across
reconnects and revalidates the saved evidence and live merge gates before any
merge request. Before the next supervisor tick, status reports the exact approval
in `mergeApproval` with its `approvedAt` time and clears `pendingDecision`.
The approval counts toward `updatedAt` in status and filtered mission lists.
A new mission revision or changed evidence identity requires a new
decision, even when the candidate head stays the same. Decisions are immutable
and stored by evidence identity; older revision-only records authorize only
matching evidence. Resource updates
are not proof of visible idle-chat delivery.

### Published candidate repairs

The supervised runner sends blocking CI observations and current blocking PR
findings to an independent read-only reviewer. A confirmed product defect
reserves a repair. Ambiguous evidence pauses with the information still needed.
Infrastructure failures use the bounded recovery schedule. Advisory findings
follow the installed advisory policy.

The mission shares two automatic repair attempts across independent review, CI
and formal regression. It saves the reservation before launching the developer,
so repeated observations and worker restarts reuse the same round. If checks
or blocking findings change before launch, the supervisor revokes any interrupted
writer and refreshes the same PR and reservation before dispatch. The fresh
developer session receives the approved plan, exact candidate, failure evidence
and previous outcomes. For review findings, the supervisor verifies tracked
source locations on that candidate and passes the observed and expected behavior
for each correction. Full reviewer narratives remain in the saved review.
Every private repair explains its effect on verification. The reviewer inspects
both the complete candidate and the repair delta, including changes to scripts
and configuration reached by retained verification commands. A passing review
records explicit approval of verification and preserved coverage.

CI diagnoses apply to the failing runs observed in the trusted receipt.
Repeated polls of the same run reuse the diagnosis. A fresh failing run gets
independent classification while keeping the logical repair and any reservation.
Changes to blocking findings or their review evidence can also require a new
diagnosis. Ordinary PR discussion leaves recovery and repair dispatch in place.
Delivery and merge checks still reconcile the full PR snapshot.
An infrastructure verdict requires a failed CI check. A resolved verdict
requires corroborated blocking findings and no failing CI. If both kinds of
evidence are present, a passing diagnosis must account for each of them.

The publisher checks the existing PR and leases the update against the expected
remote SHA. It reconciles an already published repair using the same PR. The
new candidate needs its own independent review, configured CI, formal regression
and merge decision. Earlier evidence remains in the mission history.

Read the `repair` object from `mission_status` to see the current round, remaining
automatic attempts, failed check names, classification and candidate history.
The top-level `nextAction` describes the current gate or operator decision.
After two unsuccessful product repairs, use the pending `continue_repair`
decision to authorize one additional round. A developer blocker on a reserved
round can resume that same round after the missing prerequisite is supplied.

Run the offline acceptance test from the repository root:

```sh
node --test engineering-workflows/mission/local-acceptance.test.mjs
```

The fixture runs the scheduler, controller and Git delivery code with a local bare repository. Scripted role outputs and a local tracker/PR adapter make the test repeatable without credentials. The plan and merge decisions in the test apply only to the disposable repository.

Use `continue_repair` after reviewing the diagnosis and outstanding evidence. Each decision leaves the automatic budget as recorded. Supply repository, issue, expectedRevision, head, blockerFile (from the pending decision in status), and a nonempty resolution. The private writer receives the resolution for that candidate, evidence and repair round with recognizable credentials and absolute paths redacted. Keep instructions actionable with repository-relative paths and avoid pasting logs or secrets. To retry an exhausted worker failure, use the worker recovery decision instead.

For blocking advisory policy, a genuine unresolved disposition blocker
pauses automatic delivery and exposes `resolve_advisory` as an owner decision.
Supply repository, issue, expectedRevision, head, pr, fingerprint and resolution
from the current status with supporting evidence. The trusted delivery writer
rechecks the live head and fingerprint. If evidence has changed, use the same
operation with `refresh: true` to collect a fresh observation, then inspect the
new decision. Incomplete review execution remains eligible for automatic refresh.
For blocking review, open threads (including outdated threads) must be closed
on GitHub before a disposition can authorize merge. A repeated thread snapshot
cannot establish uninterrupted lifecycle continuity. Reviewed code corrections
remain recorded; closing a thread does not require another code commit. Refresh
using `refresh-delivery REVISION` after closure.
Historical finding resolution is retained separately from current corroboration;
independent review must explicitly confirm corrections on each revised head.

Completed OpenCodeReview summaries are saved as raw evidence with their finding
hashes. Under blocking review policy, a new summary observation sends the exact published head to independent
Reviewer for classification before delivery can advance. Confirmed in-scope
defects route to Developer on the same PR; ambiguous or out-of-scope findings
block review with the needed decision. A clean summary requires explicit
corroboration, not a repair. Classification is bound to the saved observation
and its advisory fingerprint; a changed observation requires fresh review.
Passing classification permits automatic disposition only when current evidence
is complete and no open threads remain. A changed observation requires fresh
classification. Uncertain thread mutations retain a journal that blocks merge
and owner disposition. Delivery refresh on the same head observes the current
thread, including already resolved comments, and routes it to independent review.
Only a passing review corroborating every finding in the unchanged current
observation clears the journal. A changed head or missing thread requires
explicit reconciliation rather than another mutation.

### Direct Docker planning fixture

Run `node --test engineering-workflows/mission/direct-docker-planning.test.mjs` for the offline identity check. For integration, set `EW_DIRECT_DOCKER_TEST=1`, `DOCKER_HOST` to the local Docker endpoint, and `EW_FIXTURE_IMAGE` to the verified local sha256 image ID of a Linux Node bookworm image. The test uses a temporary HOME and isolated Git project. It records the disconnected submission, Docker role identities, and completed supervision ticks at the pending plan. Repeat on the Windows builder with disposable registration and Linux-compatible test environment before claiming Windows acceptance.

### Register an existing checkout

For a dedicated installation, set `projectRoot` in its operator-owned service configuration to the absolute path of its existing projects directory. Keep the parent directory operator-owned. The registry lives in the sibling `.workflow-registrations` directory, keyed by GitHub numeric repository ID. For the existing ticket builder, use its `<builder-directory>/projects` as the root. The existing service pin is `packRevision`. Set `packRelease` when the operator also selected a package version. Inspection checks the manifest at the pinned commit. The local service process needs Git, GitHub CLI access to the configured repository, and read access to its trusted pinned workflow source.

Start an operator-only stdio endpoint with `node engineering-workflows/mission-mcp.mjs --operator-service CONFIG`. Call `register_project` with an absolute `checkout` path to adopt a Git root. Omit the path to reuse the existing mapping or clone at the numeric ID destination. A competing explicit path requires operator resolution. After an interrupted clone, inspect the destination and any reported lock before retrying. Keep operator launch access restricted to the trusted builder operator.

The ordinary `--service CONFIG` endpoint exposes `inspect_project` with empty arguments when a project root is configured. Check the independent knowledge, execution and delivery results for missing inputs and recovery actions. Model discovery describes the local Pi catalog. An authenticated role smoke test belongs to runtime qualification. Existing service configurations continue to use their existing entry points.

### Reconnecting to a registered mission

Keep the `missionId` and `requestId` returned by `submit_mission`. A response with
`stage: admitted` and a null job ID confirms the durable project reservation.
The supervisor verifies an existing issue or reconciles creation of a new issue
before assigning the job ID. A tracker outage is recoverable on the same mission.
A rejected issue remains visible and releases admission for a corrected request.
Disconnecting the client does not cancel intake. Replay the same request ID
and normalized task to recover its identity after a lost acknowledgement.
A different task needs its own request ID.

Call `list_missions` with optional `stage` and `updatedSince` filters.
Pass a returned mission ID to `mission_status`, or read
`ew://mission/<missionId>/status`. Poll after reconnecting to a subscription.
Status lists artifact IDs. Pass the mission ID, artifact ID and optional
revision to `get_mission_artifact` to retrieve verified Markdown and SHA-256.
Decision tools accept a mission ID or repository and issue together with
the revision and evidence required by the decision.

A trusted registration can restrict its connection with `clientPermissions`
containing any subset of `read`, `submit` and `decide`. Existing registrations
default to all three. The server reloads the registration on each operation.
Operator registration and adapter-specific decisions retain their own gates.

### Initialize a registered project

On the operator endpoint, call `initialize_project` with `{}`. It reports the repository ID, template provenance, current revision and unresolved knowledge areas. Supply one public project decision as `{area, answer, expectedRevision}`. Each accepted answer survives a disconnect. Answers are intended for the project's documentation. Use the runtime's sign-in flow for credentials.

Inspect the complete diff, base commit, destination and proposed branch. To open the initialization PR, send `{approveDigest, expectedRevision}` for that exact preview. Refresh the preview after a changed answer or base. For an empty upstream, first authorize an operator to create an empty initial commit on the named default branch. Fetch the verified base and preview again. Branch and PR retries reconcile their identities. Review and merge the PR using the project's existing policy.

The generic source is the packaged template directory from `create-ai-blueprint@1.17.0`, upstream revision `4815081ef113aaebae829446c4ac526eebefb129`. Preparation uses its project and build worksheets, overview fingerprint and agent instructions. The local Blueprint manifest at implementation time was 1.16.1. The overview and onboarding conventions compared byte-for-byte with 1.17.0. The newer adoption convention removes placeholder commands and the onboarding marker and replaces the sample project title when preparing new instructions. Existing project settings and authored documents take precedence.

Call `initialize_project` with `{"runtimeAction":"inspect"}` to see the configured models, delivery settings, regression recipe, permissions, settings digest and independent readiness results. To explicitly change one setting, use `save-models`, `save-delivery`, `save-recipe` or `save-permissions` with the reviewed `value` and current digest. These actions use the existing Initiate and approval helpers. Supply the current `settingsDigest` with each explicit runtime action. `install` invokes the pinned workflow installer and stages missing Pi prerequisites outside the target. This action can fetch prerequisite packages and provision the Graphify CLI. `confirm-execution` makes authenticated Pi smoke calls in the configured role environment. `confirm-delivery` confirms the destination, recipe and permissions. Changed settings invalidate their matching confirmation. The direct Pi planning registration can prepare a read-only plan while delivery confirmation is pending. A waiting submission retains its request and mission IDs.

### Private implementation and review on Windows

Use a dedicated test registration with `adapter` set to `direct-docker-pi-private`, a separate state directory, checkout, process and registration root, and the verified image, Pi image and approved authentication volume. Keep trusted delivery confirmation disabled for this private-workspace qualification. Record the source revision and artifact digest. Confirm manual plan approval, the registered checkout, selected role models and authenticated execution via Initiate. The planning adapter retains its original permissions.

Before starting, record the authoritative checkout HEAD, refs, status and digests of changed files, and a path and digest manifest for the Feature 27 acceptance records. Use the service endpoint for the isolated registration to submit an existing benign pilot documentation issue. Save its mission ID. Retrieve the exact pending plan, revision and digest. Have the human approve that revision through `approve_plan`, then disconnect. The supervised service continues from the saved decision.

Reconnect to that mission and compare the approved artifact with the recorded decision. Check the private mission directory under the state root for attempt records and matching Git packs with SHA-256 receipts. Confirm the implementer and reviewer used separate sessions, writer removal preceded inspection, the restored SHA and verification results match, and the independent review passed for that commit. Verify the documented change and denied reviewer writes. Stop this qualification at the trusted delivery handoff after independent review. Use the separate delivery qualification below to exercise publication. Inspect retained failed volumes before authorizing a retry with the current revision and failure ID. Keep recovery data outside disposable containers.

Compare the original checkout and acceptance manifests, verify zero publication effects and retain redacted receipts. Remove only disposable test resources after verified teardown. A missing human decision, unavailable provider or incomplete receipt leaves acceptance pending.

For the separate Docker fixture set `DOCKER_HOST` to the test builder endpoint and `EW_PRIVATE_TEST_IMAGE` to the verified Linux image ID with Git and a shell. Run `node --test engineering-workflows/mission/private-workspace.test.mjs`. The fixture uses a temporary Git project and scripted roles. Live acceptance additionally requires the registered authenticated Pi run above.

### Trusted delivery qualification

Run `node --test engineering-workflows/mission/private-delivery.test.mjs` for controlled publication and evidence checks. Set `EW_PRIVATE_TEST_IMAGE` to the verified Linux image ID to add a disposable Docker workspace check. The fixture uses synthetic repository and account data. It measures lost push and PR creation responses, duplicate PRs, retargeting, changed check evidence, and independent changes on the base branch. Live GitHub acceptance uses a separately authorized pilot.

### Concurrent private missions

Set `maxConcurrentExecutions` in the trusted project registration to a positive
integer. It defaults to two. A lower limit takes effect as existing turns finish.
The registered supervisor starts independent ticks. The durable queue admits the
oldest eligible turn first. Approval, CI and human intervention release capacity.
A mission that becomes eligible again joins the tail. Send the supervisor
SIGTERM and let it drain for a normal restart. If a worker dies with a claim,
inspect its ownership before operator recovery.

Call `mission_status` without a selector for an overview when several missions
are active. Use `missionId` or the repository and issue to select one mission.
Use the selected mission's exact revision for decisions and its own artifact
references for evidence. Repository approval revocation applies across missions.

Run `node --test engineering-workflows/mission/concurrent-missions.test.mjs` for
offline scheduling and isolation checks. Set `EW_PRIVATE_TEST_IMAGE` to the
verified local Linux image ID with Git and a shell to include the two-container
overlap fixture. It checks both containers are running at one observation,
commits two versions of the same file and verifies the original checkout.

For AT-10, use a separate Windows Docker registration and candidate package.
Submit SF-002 and SF-003 through its registered client from the same base with
overlapping file edits. Queue additional work, disconnect and reconnect. Capture
the mission, container and session IDs, base, branches, mounts, candidate
contents and start and end timestamps. Observe both workers live at once.
Pause one for approval and prove its sibling progresses. Drain and restart
with waiting work and compare queue order before and after restart. Use the
fixture for merge contention unless the live merge has separate authorization.

### Recover a registered private mission

The trusted registration accepts `"externalRetry": {"version": 1, "delaysSeconds": [10, 30]}`.
The default gives a GitHub read one initial attempt and two retries. Each entry
sets the delay before a retry in seconds. An empty list permits one attempt.
Provider retry and rate-limit deadlines can extend the wait. The service
persists the deadline and releases the slot so other eligible missions can run.

Use `mission_status` with the durable mission ID to check the recovery state,
attempt history, next retry time and intervention. GitHub operations have safe
labels such as `read_branch` and `pr_view`. The operation ID distinguishes
different requests with the same label without exposing command arguments.
Intake identifies `readiness` and `verify_issue` separately.

A temporary outage can reach
an exhausted failure that an authorized operator can retry once per failure ID
with `retry_mission` and the current revision. When GitHub denies access, the
trusted credential owner must renew the credential or correct permissions.
Then authorize one recheck using the original mission ID, current revision and
failure ID. The supervisor revalidates access before continuing. Repeating the
same external grant returns `stale_revision` even before the worker starts.

If a Pi role reports an expired login, the mission pauses. Ask the trusted
credential owner to renew the registered Pi login. Use `retry_mission` for the
same failure. The service mounts the credentials in a new provider container
and verifies access for that role before granting the retry. A failed login
check leaves the blocker in place.

After process termination, the supervisor checks the recorded owner before
replaying a turn. If a writable workspace survives, recovery checks the exact
approval, base, branch and volume before reusing it. When ownership or cleanup
cannot be established, inspect the retained role receipt and volume. Preserve
the tracked and untracked files while resolving the blocker. Keep the saved
issue, publication and merge intents for reconciliation, especially when the
provider confirms a write but its response was lost. A confirmed merge advances
through verification of the actual merged commit.

### EW-02 · Bound missing plan retries

A planning worker that returns without advancing the revision counts as a failed attempt. The existing worker limit is three attempts per revision, with a ten-second delay. After exhaustion, inspect the diagnostics and use retry_mission with the current revision and failure ID. A retry authorizes another attempt at planning. Implementation still requires approval. Run the EW-02 service test for the A1 exhaustion case.

### EW-03 · Bind private test results to the candidate

The supervisor replays the submitted verification commands on a clean candidate and retains earlier commands on repair. Private handoffs identify the coder session and require a nonempty result array with the exact SHA, command digest, output digest and zero exit per command. Reviewers check command coverage against the plan. Existing manual Markdown handoffs remain supported.

### EW-04 · Verify independent private review

The supervisor stamps the reviewer session from the role receipt. The reviewer must cite the exact checks artifact for the candidate and compare coverage with the approved plan. A coder cannot review their own handoff in the same session. The controller retains the session on the review.

### EW-05 · Classify independent review findings

Use **Review findings:** with a JSON array of unique stable IDs and severities, for example `[{"id":"help-flag","severity":"blocking"}]`. Use `non-blocking` for advisories. Mixed findings require changes. Blocked means evidence is missing. When evidence arrives on the same SHA, repeat each outstanding blocking ID or provide **Resolved blockers:** with a JSON array of its verified SHA-256 references. Explain the resolution in the review. Historical reviews without this field keep their original verdict and repair behavior.

### EW-06 · Bound advisory corrections

A passing review with non-blocking suggestions requests at most two correction rounds. Only schedule an advisory correction when it has a concrete repair focus. Writers receive structured focus and SHA-256 references instead of raw IDs and free-form reviewer text. To retire prior advice, submit **Resolved advisories:** with a JSON array of verified reference hashes. The third passing review retains unresolved suggestions and advances to delivery. The review history remains available on earlier candidates. CI and worker retries have separate budgets.

### EW-07 · Request a fresh coder after repeated blocking findings

Five consecutive candidates with identical sets of blocking IDs trigger one freshCoder request in repair status and private handoff. The request includes the approved plan, candidate, review and hashed finding references. A changed blocking set starts a new streak. A fresh session must have a different owner from the previous coder. Manual writers supply **Manual coder:**. Their reviewers must supply a distinct **Manual reviewer:**. Use **Reviewed manual coder:** to identify a missing writer in a structured pass or change request, or **Previous manual coder:** during legacy stall recovery.

### EW-08 · Pause after ten blocking reviews

Structured private reviews count once per accepted blocking result. The tenth pauses before another repair. Status exposes blockingRounds, blockingLimit, advisoryRounds and the current review blocker. Existing CI, regression and worker attempts retain their own budgets. Legacy unclassified handoffs retain their existing limits.

### EW-09 · Validate review budget decisions

On review exhaustion use continue_repair with expectedRevision, head, blockerFile, resolution and budgetDecision. Extend grants one correction, reset starts another ten-round window, redirect grants one fresh session within approved scope. Supply lowercase extend, reset or redirect. CLI documents require Decision revision, Budget decision, Retained commit and Blocker fields and a Resolution section. Decisions retain the prior count and limit in notes. Refreshing the same blocking IDs preserves the reservation. Changed blockers require a new decision. A passing refresh retires the decision before any advisory work starts.

### EW-10 · Require fresh approval and review after revisions

A revised plan returns to approval. A replacement candidate needs a new review even when an earlier SHA returns. Replacing a correction before review preserves its original repair budget. Run the EW-10 controller and review-policy tests for the revised plan, changed head and replacement repair cases.

### EW-11 · Require a verified diagnosis before private CI repair

Private candidates reject direct delivery-repair handoffs. A Product diagnosis must match the current failure and run and identify the affected criterion, source location and behavior. Infrastructure stays in delivery and Ambiguous blocks for evidence. Existing manual handoffs retain their compatibility path.

### EW-12 · Track CI repair reservations separately

Private delivery captures the optional nonnegative integer ci.repairLimit from confirmed delivery settings. Zero requires a human decision before the first automatic CI repair. Omitting it adds no CI-specific ceiling. The existing shared safety limit still applies. Refreshing a reserved correction reuses its round. Status exposes ciRepairRounds and ciRepairLimit alongside the independent review counters.

### EW-13 · Validate merge authority against the complete reviewed summary

The merge guard compares the supplied summary with the current project policy, exact reviewed SHA, delivery, verification and regression evidence. A revoked grant requires a fresh exact-head human decision. A stale head or altered summary invalidates both paths.

### EW-14 · Gate completion on configured deployment health

Private completion always verifies the merged tree and post-merge regression. The optional completion policy defaults to merge-only. With deployment-required, the merged commit must match the latest successful deployment to the configured environment. A subsequent successful check must match the configured GitHub App, check name and merge SHA. Missing or failed health evidence leaves merged_deployment_blocked. Retry verification on the saved merge receipt without issuing a second merge.

### Recover a retained candidate

Use the controller's `record KIND FILE.md --at REVISION` command with the current revision. Include the exact issue URL, **Candidate:** with the retained SHA, **Review:** with its passing review filename, and a populated `## Resolution` section explaining the decision.

- `skip-advisory` also requires **Repair round:** with the current reservation number. Use it before a replacement candidate is accepted, including after a blocked optional repair. The original review remains available and delivery still runs its usual checks.
- `resume-delivery` also requires **Observation:** with the latest changed-head delivery filename and **PR:** with its URL. Preserve any external work before restoring the reviewed SHA. The controller checks the live GitHub PR, repository, branches and SHA before returning a private mission to delivery. A new external commit must go through supervised verification separately.

For private advisory corrections, include a short, nonsecret `suggestion` and a one-based `focus` index into the repair focus list for each actionable finding. A suggestion without actionable context stays in the review. The reviewer receives the original reports and the mapping from IDs to hashes. The private writer receives structured correction details and redacted suggestions.

Manual candidate handoffs with approved test commands must include **Passed unit tests:** under `## Verification` with a JSON array of exact passing commands. This records an operator attestation. Private handoffs still require the supervisor's commit-bound verification evidence.

When updating delivery settings, omitting completion preserves deployment-required verification. Explicitly select merge-only to disable it. If the existing settings file is unreadable, confirm a completion mode as part of repairing the file. Deployment verification also checks older deployments for newer activity that could indicate a rollback.

## External CI diagnosis

The [EW-11.1 external CI contract](external-ci.md) describes the version 1 local supervisor API, separate grants, signed evidence, and diagnosis-only restriction.
