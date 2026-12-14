# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to land while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-01 [P2] open - Delivery documentation retains a second older procedure

**File:** engineering-workflows/workflows/development.md:37-39, 280-327
**Found:** 2026-12-01 by /audit (scope: current; lens: quality)
**Why it matters:** The new canonical flow points to workflow-pr and workflow-complete, but the review-repair loop still sends operators to a separate manual delivery procedure, whose advisory run discovery assumes pull_request_target and omits the new installed gate. The repository itself uses a workflow_run advisory. These competing instructions can confuse a resumed operator and will drift independently.
**Suggested fix:** Delegate the legacy procedure to the two shared roles, preserving its detailed advisory troubleshooting as a shared reference where useful. Discover the advisory event from the target workflow rather than assuming one trigger. No current requirement would be lost.
**Resolution:**

### F-04 [P2] fixed - Standalone delivery role failures lose their operator diagnostic

**File:** engineering-workflows/builder-plan.mjs:125
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** A reader failure during an explicitly requested Regression or Complete exits the CLI and releases the lock, but the writer receives no failure record. A controlled reader failure for each role reached only the delivery-role packet request. The attempt is retryable, but an operator returning later loses the stage and reason required by the active spec.
**Suggested fix:** After dispatch obtains the revision, report a failed launch or invalid handoff through the existing failure writer using the requested role and that revision. Preserve the underlying error and cover both standalone commands.
**Resolution:** The writer records standalone packet, launch and handoff errors. The delivery test exercises a failed reader for Regression and Complete and checks both recorded revisions and reasons.

### F-11 [P2] open - Interactive repair instructions leave the settings checkout ambiguous

**File:** engineering-workflows/.agents/skills/workflow-initiate/references/models.md:60, engineering-workflows/.agents/skills/workflow-initiate/scripts/model-settings.mjs:10
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** An operator can start a repair session in the existing implementation worktree. Supplying that root to the guard reads a different settings path from the original target checkout. A disposable Git repository confirmed that saved Implement preferences were present in the original checkout and returned null from a linked worktree. The operator can pass the original checkout to the guard. The repair handoff should identify that path so the operator can reuse the confirmed choices.
**Suggested fix:** Specify the original configuration checkout in the interactive repair launch and guard instructions and preserve it in the handoff. Exercise a repair launched from a linked worktree using that checkout argument.
**Resolution:**

### F-16 [P2] open - A second page of PR activity permanently blocks delivery refresh

**File:** engineering-workflows/builder/advisory.mjs:18
**Found:** 2026-12-02 by /audit (scope: current; lenses: quality, performance, tests)
**Why it matters:** Each connection requests its first 100 nodes. When any connection has another page, refresh throws before saving a pending delivery or accepting a disposition. The suggested refresh repeats the same first page indefinitely. The unconditional call in publishCandidate also affects missions with both grants off.
**Suggested fix:** Read the remaining pages of each relevant connection and hash the complete snapshot. Keep missing or failed page reads pending. Exercise a finding on the second page.
**Resolution:**

### F-17 [P2] open - A squash-only request prevents an eligible merge in repositories that disable squash

**File:** engineering-workflows/builder/merge.mjs:104
**Found:** 2026-12-02 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** The Complete role requires the repository's approved merge method. The writer always passes --squash. In a controlled merge-commit-only repository with passing checks, the writer issued one disallowed squash request and recorded an attempt that then required manual recovery.
**Suggested fix:** Use a permitted repository merge method while preserving the head precondition and normal host protections. Exercise a repository that permits only merge commits.
**Resolution:**


### F-20 [P2] open - Delivery reads the complete advisory workflow history into one subprocess buffer

**File:** engineering-workflows/builder/advisory.mjs:25
**Found:** 2026-12-02 by /audit (scope: current; lenses: performance, quality, tests)
**Why it matters:** Each delivery refresh and merge collects all pages of all runs for each configured advisory workflow before filtering them. Both production gh wrappers use the default execFileSync output limit. A controlled paginated response with 3,000 compact workflow-run records produced 1,174,957 bytes and failed with ENOBUFS. Every retry reads the same history, including for a newly opened PR. This is independent of the PR discussion pagination in F-16.
**Suggested fix:** Process one bounded page at a time and retain only the fields needed for the fingerprint and active-run decision. Apply safe scoping where host evidence permits it while retaining ambiguous detached runs. Cover a total history larger than one command output buffer.
**Resolution:**

### F-21 [P2] open - Initial publication can report passing CI before identifying project verification

**File:** engineering-workflows/builder/delivery.mjs:167
**Found:** 2026-12-02 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** On first publication, a local host fixture returned a successful triage-labels job and skipped verify. The delivery document recorded CI Passed, advisory Pending, and no verification check names. The autonomous merge gate still stops. The operator and PR role receive a passing CI summary even though project verification did not run.
**Suggested fix:** Keep CI Pending until the named project verification jobs have passed. Show the observed job results in Evidence as today. Exercise the missing-names case on the first published delivery.
**Resolution:**

### F-24 [P2] fixed - PR role summaries can retain stale advisory evidence after refresh

**File:** engineering-workflows/builder/delivery-role.mjs:42-48, 59-66
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** The PR role receipt is keyed by the independent review artifact, although its input includes the latest delivery artifact. A new review finding or unavailable lookup on the same candidate can produce a new delivery artifact while the PR role returns its previously cached handoff. The latest evidence remains accessible in the delivery artifact but the PR summary does not reflect it. Complete may also receive the stale PR summary alongside the new evidence.
**Suggested fix:** Bind the PR role receipt and subsequent lookup to the current delivery artifact. Exercise a same-head refresh that adds an advisory finding.
**Resolution:** Receipts use the delivery artifact identity. The same-head delivery test replaces advisory evidence and verifies a fresh PR summary.

### F-25 [P2] fixed - Mission status recommends blocking action for non-blocking CI

**File:** engineering-workflows/mission/status.mjs:50, 122-126
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** With non-blocking CI and a pending blocking review, the mission remains in delivery. If CI failed or has no configured names, status tells the operator to investigate failed CI or wait for required checks instead of completing the blocking review. It also reports missing verification check names as a merge obstacle irrespective of policy. This does not alter the actual configured merge gate, but gives misleading next actions.
**Suggested fix:** Distinguish policy from observed status in status guidance, using current project policy for the next action and preserving the actual CI result. Cover non-blocking red CI with pending blocking review.
**Resolution:** Status uses the recorded CI policy. A regression fixture switches the same pending delivery between blocking and non-blocking policies, including failed CI and pending advisory review.

### F-26 [P2] open - Unprotected branches cannot be distinguished from inaccessible classic protection

**File:** engineering-workflows/.agents/skills/workflow-initiate/scripts/delivery-settings.mjs:52-57
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** Discovery maps any failed classic branch-protection lookup to unavailable, even for an accessible branch without classic protection (an absent protection resource). Even when the accessible ruleset response is empty, the helper cannot establish that there are no configured required checks on this branch. The operator can still supply known check names or select non-blocking CI.
**Suggested fix:** Use read-only branch metadata and distinguish confirmed absence of protection from inaccessible protection; preserve unavailable for ambiguity. Add an accessible unprotected branch fixture.
**Resolution:**

### F-27 [P2] fixed - Remote launcher pins an obsolete workflow pack revision

**File:** engineering-workflows/builder/stage.mjs:39
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, Feature 21)
**Why it matters:** The shipped launcher expects b8730d0845328e88ea34b83a487b735cf54c9253 while the target checkout and installed pack are at b6cea5fbe6b0069152860476d3dcd5c6472e2bec. The readiness stamp check rejects a current installation. The operator had to use a temporary launcher copy with the verified current pin.
**Suggested fix:** Resolve and record an explicit usable pack revision for each project/runner, and exercise first setup, upgrade, and reuse against a current pack on OpenHands.
**Resolution:** The registered pack supplies the release pin. OpenHands installed 661e3af, upgraded the disposable preparation checkout through 5bc1b5c, 377a3fa and 25e6ea6, and verified reuse at each release.

### F-28 [P2] fixed - Initiate fails to receive the selected harness

**File:** engineering-workflows/builder/stage.mjs:445-451
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4)
**Why it matters:** Actual Pi readiness succeeded, but the Initiate agent returned BLOCKED because its prompt omitted the selected harness. Retrying with an explicit Pi selection produced a completed readiness handoff.
**Suggested fix:** Pass the verified selected harness and saved configuration through the normal Initiate handoff and test a fresh remote project.
**Resolution:** The Initiate prompt identifies Pi and saved choices. The live issue 7 readiness artifact records successful catalog discovery, the pin and session 7cc24b5c-6774-4ec8-8629-81a64ce8313b. Issue 9 reused the upgraded checkout.

### F-29 [P2] fixed - A substantively complete investigation can fail handoff formatting

**File:** engineering-workflows/builder/handoff.mjs:23-30; engineering-workflows/builder/mission-role.mjs:133-137
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, revision 24)
**Why it matters:** A remote Investigator supplied findings and evidence but included a subsection heading before the first finding bullet. The validator rejected the brief and stopped the run. A fresh session with an explicit literal formatting instruction passed.
**Suggested fix:** Align the role prompt and parser contract, retain semantic evidence, and automatically retry a recoverable handoff-format failure within a bounded budget. Test the actual reported shape and a truly missing evidence case.
**Resolution:** Investigation accepts heading-only introductions to findings, with missing findings and missing evidence rejected by focused tests. On issue 9 a duplicated Mission heading was rejected, its artifact retained, and a fresh investigation passed. The worker bounds retries by revision.

### F-32 [P2] fixed - Approved missions require repeated operator-driven execution and recovery

**File:** engineering-workflows/builder-plan.mjs:120-164; engineering-workflows/builder/drive.mjs:137-205; engineering-workflows/mission/README.md:248-271
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, revision 27)
**Why it matters:** Approve records the human decision but does not schedule execution. The separate run invocation failed on a transient SSH Docker staging timeout, and later ended on the recoverable handoff and test-environment failures above. The operator had to diagnose, alter temporary launcher prompts and restart the same mission. Pending PR checks also require repeat run invocations under the documented interface.
**Suggested fix:** After plan approval, keep execution scheduled on the configured server until a merge-ready PR or a genuine human decision. Persist progress, retry bounded transient infrastructure and handoff failures, refresh CI automatically, and surface status or notification without repeated manual invocations. Demonstrate the actual remote path from one explicit plan approval to merge readiness.
**Agreed operator experience (2026-12-02):** In human-in-the-loop mode, task submission starts the workflow; the operator approves the plan and later the merge. The server owns intervening implementation, verification, independent review, bounded repairs, PR publication and readiness monitoring. Interrupt the operator earlier only for a genuine decision or an unrecoverable blocker. Preserve the existing separately authorized autonomous mode.
**Connection-loss requirement (2026-12-02):** A mission must have a durable server-side execution identity independent of the SSH or MCP connection that submitted it. Disconnecting the client must not terminate an accepted job. Reconnect and retrieve the current stage, role, evidence, progress and decision state without creating a duplicate job. Distinguish transport timeouts from configured role/job deadlines; reconcile actual server state before retrying an interrupted request. Verify with a forced client disconnect during execution followed by reconnection and completion, including controller restart recovery.
**Resolution:** The project worker serializes dispatch independently of its SSH client. See the live disconnect, restart and job identity evidence below.

### F-33 [P2] fixed - MCP interface does not yet expose remote execution or approval

**File:** engineering-workflows/mission/tools.mjs:14-22; engineering-workflows/mission/README.md:25-50
**Found:** 2026-12-02 during the self-hosting operator review
**Why it matters:** Feature 12 explicitly shipped a builder-local stdio server with submit_mission and mission_status. Execution and approval still require a separate builder CLI invocation; remote transport was out of scope. This conversation has no configured OpenHands mission MCP connection. Repeated SSH/Docker operations are therefore needed for the current operator workflow.
**Suggested fix:** Plan a separate remote operator-interface feature to connect once to the server, expose project configuration, exact-revision decisions, mission scheduling and status/notification through the existing controller, and verify reconnect/recovery without repeated remote shell access. Preserve human plan and merge decisions.
**Agreed operator experience (2026-12-02):** After one authenticated connection, a client can request the current status at any stage of a mission, including the active role or wait reason, latest revision, pending human decision, available evidence and PR link where applicable. Status queries are read-only and work while execution is running; they do not require starting or resuming a job. Manual mode preserves exact-revision plan approval and exact-head merge approval. Notify the operator when a human decision is needed or the PR becomes merge-ready.
**Resolution:** Authenticated MCP exposes project-scoped submission, status, plan approval, bounded retries and subscribed status notifications. Live resource subscription delivered notifications/resources/updated, and a fresh connection retrieved the saved job and decision.

### F-34 [P2] fixed - Developer partial commits cannot resume implementation normally

**File:** engineering-workflows/builder/drive.mjs:84-96, 175-193
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, revision 27)
**Why it matters:** The Developer committed only the Regression skill at 7540679cae57c889c61e7d2ea91cf4d3e8c87b87, then returned a factual incomplete handoff. The controller correctly rejected it as a finished candidate, but the ordinary starting-point guard expects the original base and cannot restart implementation from the preserved committed partial progress. A separate session can also end without a concrete blocker or complete work.
**Suggested fix:** Give the Developer a resumable incomplete-work outcome distinct from a final candidate, preserve committed progress and exact approval, and automatically continue in the same clean dedicated worktree within a bounded execution policy. Verify a partial commit followed by successful continuation and a full independent review without treating partial work as ready.
**Resolution:** The developer can report an exact partial commit. Continuation verifies clean branch, head and ancestry before a fresh role runs. Live job 1464359380-9-16 recorded the heading-only checkpoint 4c91fda10d65a3b614394143e6e394e4f81a30d8.

### F-35 [P2] fixed - Review verdict formatting and classification can stall confirmed repairs

**File:** engineering-workflows/builder/mission-role.mjs:141-156; engineering-workflows/mission/transitions.mjs:157-184
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, revision 30)
**Why it matters:** The independent Reviewer confirmed candidate defects and five failing tests, but returned a Markdown-decorated Blocked verdict. The controller rejected the literal value; even a normalized Blocked would require more operator evidence instead of dispatching the identified code repairs.
**Suggested fix:** Align the prompt, validator and retry policy to preserve an exact structured verdict. When confirmed candidate defects require code changes, automatically route Changes requested to repair; reserve Blocked for genuinely unavailable evidence. Verify malformed formatting and mixed missing-evidence/confirmed-defect cases without granting a false Pass.
**Resolution:** The validator recognizes bold verdict tokens while validating the existing reason and identity fields. A decorated Changes requested verdict with both a confirmed defect and missing evidence enters repair. A decorated Blocked verdict requests evidence. Malformed handoffs remain subject to the revision retry budget.

### F-36 [P2] fixed - Regression evidence mismatches hide the reason a completed check was rejected

**Found:** 2026-12-03 during the live Feature 21 demonstration and PR verification on OpenHands.

In the disposable mission, the role prefixed a confirmed command with `cd`. On PR #5, the independent role executed every confirmed command successfully, but quoted several test summary lines as one excerpt and omitted an intervening line. Both receipts correctly failed exact corroboration. The controller reported an unexpected failure without identifying the mismatched command or excerpt. The operator had to compare the saved handoff with the actual session observations. The failure handler preserves the receipt and clears the replay pointer for a fresh independent attempt.

Report the requirement and mismatch from validation, include that diagnostic in a bounded retry, and have the role quote one literal output line for each command. Verify that a failed receipt remains available, the retry uses a fresh session and no uncorroborated result can pass.

**Resolution:** Diagnostics report requirement ID, command, output, exit or execution identity. The validator tests exercise each mismatch. Rejected read-only outputs stay in the artifact store while a fresh session can replace the failed handoff.

### F-37 [P2] fixed - Silent successful commands need an observable result in the regression recipe

**Found:** 2026-12-03 by the advisory reviewer on [Feature 21 PR #5](https://github.com/yairabf/my-ai-workflow/pull/5). The project configures this review as advisory.

The example recipe lists `bash .github/scripts/engineering-verify`, which prints nothing on success. Regression validation requires a nonempty output excerpt. The verified project recipe uses `&& echo repository-verification-passed` so a successful invocation has a corroborated output line. Align the documentation with a working recipe and support a genuinely silent command using its trusted exit status. Cover empty output, nonempty output and mismatched exit status.

**Resolution:** Regression accepts a genuinely silent command only with a matching successful trusted execution. Focused tests reject nonempty output, missing execution, nonzero exit, and changed identity.

### Feature 23 OpenHands acceptance evidence

Issue #7 exercised the server-side worker using pack 661e3afe0206134707df7cced4d0b9737ea70434. Two independent SSH-authenticated MCP submissions returned job 1464359380-7-1 and revision 1. The second response reported replay. The client retrieved the pending plan at revision 4. After approval, the client disconnected and the controller restarted during implementation. Reconnection returned the same job, revision 5 and approved plan. The surviving runner produced candidate bb40b796d1936864e8e184cef0fa89f165e4a667. This exercises F-32 and F-33 on the actual server.

For F-30 the first independent review of that candidate requested the original proposal. The operator verified the approval transformation byte for byte. A fresh review passed at revision 9. Review packets now include both content-addressed documents and describe how to check their relationship. The server installation also requires the state directory owner's UID and Docker socket group in both trusted containers.

The acceptance PR reached delivered at revision 15. Independent regression session de82aa38-2356-497a-885f-37c5efb2cb04 passed repository verification, the full behavioral suite, a disposable installer fixture, and the documentation check on bb40b796d1936864e8e184cef0fa89f165e4a667. An earlier regression correctly blocked because the initial acceptance recipe omitted the project suite. Using the original project recipe plus the issue-specific check resolved the gap. The restricted controller could not read a checkout-local recipe while formatting delivered status. MCP now reports the recorded validated exact-head regression and the pending merge decision.

The second live exercise submitted issue #9 twice and received job 1464359380-9-16 both times. The client observed revision 20 before and after restarting the controller during implementation. Developer session f492d50e-bbaa-4df6-b885-a227f291aeda committed only the heading at 4c91fda10d65a3b614394143e6e394e4f81a30d8. Fresh session 39276e2f-c015-4133-a884-a480f4d4902a continued on workflow/issue-9 and produced candidate 1ef6c01989de2103d5bee8aa7b14cca5462cee34. The server recorded both handoffs and their Git ancestry, then dispatched independent review at revision 21.

[Issue #15](https://github.com/yairabf/my-ai-workflow/issues/15) follows up Feature 23 acceptance (#6) after #14 with OpenHands job 1464359380-15-1, starting from main at 643808abbb349f5d94ad982b8091e862fa77a7c6. The supplied controller evidence records a pause for human plan approval at revision 4 and explicit human approval of `plan-1b2c5e5a0f9d7fd6e24929d7e9a6d6d8f8b2c88a8d756bfdfc79d592432ad084.md` before implementation at revision 5, recorded as `approved-plan-717298597957143fe7949d68d8ec97bfb0e1e9a4e561f6d9630e4faf9744442b.md`. Both automatic approval grants were disabled. Review, verification and merge outcomes remain to be recorded on the mission or PR against the exact head; merge requires a separate human decision.

#### Feature 23 verification by finding

The two retained OpenHands status responses identify the repository as `yairabf/my-ai-workflow`. Job `1464359380-7-1` reached revision 15 awaiting a merge decision for [PR #8](https://github.com/yairabf/my-ai-workflow/pull/8) at `bb40b796d1936864e8e184cef0fa89f165e4a667`. Job `1464359380-9-16` reached revision 29 awaiting a merge decision for [PR #10](https://github.com/yairabf/my-ai-workflow/pull/10) at `1ef6c01989de2103d5bee8aa7b14cca5462cee34`. Fresh registered MCP lookups for issues #7 and #9 returned no saved match. The live outcomes below come from the retained runs.

| Finding | Recorded OpenHands observation | Corroborating check or artifact |
| --- | --- | --- |
| F-27 | The preparation checkout installed pack `661e3af`, upgraded through the three revisions in F-27, and passed readiness on reuse at each release. | The F-27 resolution lists the release sequence. Issue #7's readiness artifact identifies the selected pin. |
| F-28 | Initiate recorded Pi, the pin and successful catalog discovery in session `7cc24b5c-6774-4ec8-8629-81a64ce8313b`. Issue #9 reused the upgraded checkout. | F-28 records the saved configuration in the Initiate handoff. |
| F-29 | Issue #9 retained the rejected investigation and produced a valid handoff in a fresh session. The two investigation session IDs begin with `351c549b` and `dda7b7b0`. | The builder handoff test accepts a subsection heading and rejects missing findings or supporting evidence. The service retry test binds recovery to the recorded failure and revision. |
| F-30 | Issue #7 produced candidate `bb40b796` after plan approval at revision 5. Re-review passed at revision 9. | The saved status identifies both plan files. The builder's `roleInputs` supplies both plus the brief for implementation and repair, and both plans for review. Controller tests exercise approval identity and stale decisions. |
| F-31 | The deployed pack `03ecf707` passed the 67-test remote suite with executable fixtures. The recorded on-host scratch probes returned 0 and 126 on executable and noexec scratch respectively. | The builder scratch preflight test checks infrastructure failure before dispatch and a candidate command returning 126 after successful preflight. See the isolation checks in F-31. |
| F-32 | Issue #7 returned the same job on duplicate submission, survived disconnect and controller restart during implementation, then passed blocking Verify and independent regression on the delivered head. | CI [recorded Verify success](https://github.com/yairabf/my-ai-workflow/actions/runs/47103741481/job/144243921020). Issue #9's before/after MCP observations both record implementation at revision 20 with the same approval receipt. |
| F-33 | The retained MCP records identify the running stage, decision, revision and evidence. The delivered responses above give the head and PR. F-33 records a subscription receiving `notifications/resources/updated`. | The scoped MCP test reads status and rejects another repository. Service tests check duplicate submission, stale retry identity, and revision-bound manual merge approval. |
| F-34 | Issue #9 recorded partial commit `4c91fda1`, resumed in Developer session `39276e2f`, then dispatched independent review at revision 21 on candidate `1ef6c019`. | Git ancestry connects the two commits. The builder checks the dedicated branch, clean worktree, head and ancestry before continuation. The delivered regression record identifies the descendant candidate. |
| F-35 | Issue #9 progressed from the resumed candidate through independent review to delivery. The recorded review sessions begin with `8c0e0b9c` and `ac0dc0fe`. | Controller fixtures exercise bold Changes requested with a confirmed defect and missing evidence, and bold Blocked for unavailable evidence. Malformed capture and retry bounds are checked in the builder and service suites. |
| F-36 | Issue #7 recorded independent regression sessions `7c4c7da0` and `de82aa38`. The latter passed the complete recipe on the delivered head. | The F-36 record describes the rejected literal command and excerpt. Regression tests check observation identity and mismatch diagnostics. The controller test follows failed capture, cleanup, fresh session and exact-head validation. |
| F-37 | The retained delivery receipt for issue #7 records a corroborated pass on the exact reviewed head. The example recipe emitted an explicit success line. | The silent-success regression test separately exercises a genuinely empty successful execution and rejects missing execution, nonempty output, wrong identity and nonzero exit. |

Local verification on base `7b5c5c6` passed all 73 tests in builder `handoff` and `drive`, and mission `regression`, `service`, `mission-mcp` and `mission-controller`. A separate Git ancestry check passed for issue #9's checkpoint and candidate. The prior independent re-review of F-30 and F-31 is preserved in `60920d5:blueprint/context/findings.md`. It records deployment of the scratch diagnostic and the passing 67-test server suite on pack `03ecf707`.

### F-42 [P2] open - Incompatible registration diagnostic omits the recorded version

**File:** engineering-workflows/mission/project-registry.mjs:21
**Found:** 2026-12-11 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Inspection of the version 999 fixture returns a generic migration message. An operator must open the registry file to determine the recorded version, despite the spec requiring it in the report when available.
**Suggested fix:** Include the numeric schema version when present and assert its presence in the existing fixture diagnostic.
**Resolution:**

### F-52 [P2] open - Post-merge status hides the delivery setting that prevents verification

**File:** engineering-workflows/mission/service.mjs:171-172,266,284-298,313-318
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** With a confirmed merge and a changed configured base, the worker correctly pauses for a delivery prerequisite. The merge status then overwrites the reason. In an offline AT-09 variant, both blocker and nextAction said to verify the commit, with no active role or failure ID. Restoring the original delivery setting allowed verification to resume. The receipt and single merge were preserved.
**Suggested fix:** Preserve the delivery prerequisite in the blocker and next action while showing the recorded merge and pending verification. Cover a changed base after confirmation, then restore the setting and assert verification resumes without another merge.
**Resolution:**

### F-61 [P2] open - Project status rereads every intake file for each overview row

**File:** engineering-workflows/mission/client-access.mjs:264,274,279
**Found:** 2026-12-14 by /audit independent current (scope: current, lens: performance)
**Why it matters:** Each overview row independently enumerates and parses the whole admission history twice. It also recomputes fallback queue positions for the entire backlog. Project status reads and subscription polls perform this work synchronously. A local registered status fixture with 20, 40, and 80 queued admissions took median times of 38, 114, and 474 milliseconds respectively over three reads at each size.
**Suggested fix:** Read admissions once per overview, index them by mission ID and compute fallback intake positions before mapping the rows. Preserve the existing eligibility and visible queue order. No current behavior needs to change.
**Resolution:**

### F-91 [P2] open - The project overview counts ineligible intake as queued

**File:** engineering-workflows/mission/client-access.mjs:318-332
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A journaled intake wait creates no intake error file. With two active missions, the fallback queue calculation includes this admission after the supervisor releases its turn. The overview reports queued with a position even while the stage says waiting_for_external_service. Exhausted requests can also occupy a displayed position. The scheduler itself skips those admissions.
**Suggested fix:** Use the eligibility list already computed by selectedStatus to filter fallback positions. Test a waiting intake and an eligible sibling in the project overview.
**Resolution:**

### F-92 [P2] open - One transient failure makes later status reads replay every successful poll

**File:** engineering-workflows/mission/recovery-state.mjs:395-409
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: performance, tests)
**Why it matters:** The clean cursor shortcut works until an operation records its first failure. The hasFailures flag then stays true. Even after recovery, every status read reopens all events for that operation and includes all later routine polling successes in its response. The bounded read test uses only clean histories. The recovered failure test checks correctness without a polling tail.
**Suggested fix:** Retain the failure sequence and its resolving success in the status index so clean subsequent polls need no full replay. Preserve the complete append-only journal. Extend the read-count fixture with a recovered failure followed by 100 successful polls.
**Resolution:**
