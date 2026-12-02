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

### F-04 [P2] open - Standalone delivery role failures lose their operator diagnostic

**File:** engineering-workflows/builder-plan.mjs:125
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** A reader failure during an explicitly requested Regression or Complete exits the CLI and releases the lock, but the writer receives no failure record. A controlled reader failure for each role reached only the delivery-role packet request. The attempt is retryable, but an operator returning later loses the stage and reason required by the active spec.
**Suggested fix:** After dispatch obtains the revision, report a failed launch or invalid handoff through the existing failure writer using the requested role and that revision. Preserve the underlying error and cover both standalone commands.
**Resolution:**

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

### F-24 [P2] open - PR role summaries can retain stale advisory evidence after refresh

**File:** engineering-workflows/builder/delivery-role.mjs:42-48, 59-66
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** The PR role receipt is keyed by the independent review artifact, although its input includes the latest delivery artifact. A new review finding or unavailable lookup on the same candidate can produce a new delivery artifact while the PR role returns its previously cached handoff. The latest evidence remains accessible in the delivery artifact but the PR summary does not reflect it. Complete may also receive the stale PR summary alongside the new evidence.
**Suggested fix:** Bind the PR role receipt and subsequent lookup to the current delivery artifact. Exercise a same-head refresh that adds an advisory finding.
**Resolution:**

### F-25 [P2] open - Mission status recommends blocking action for non-blocking CI

**File:** engineering-workflows/mission/status.mjs:50, 122-126
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** With non-blocking CI and a pending blocking review, the mission remains in delivery. If CI failed or has no configured names, status tells the operator to investigate failed CI or wait for required checks instead of completing the blocking review. It also reports missing verification check names as a merge obstacle irrespective of policy. This does not alter the actual configured merge gate, but gives misleading next actions.
**Suggested fix:** Distinguish policy from observed status in status guidance, using current project policy for the next action and preserving the actual CI result. Cover non-blocking red CI with pending blocking review.
**Resolution:**

### F-26 [P2] open - Unprotected branches cannot be distinguished from inaccessible classic protection

**File:** engineering-workflows/.agents/skills/workflow-initiate/scripts/delivery-settings.mjs:52-57
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** Discovery maps any failed classic branch-protection lookup to unavailable, even for an accessible branch without classic protection (an absent protection resource). Even when the accessible ruleset response is empty, the helper cannot establish that there are no configured required checks on this branch. The operator can still supply known check names or select non-blocking CI.
**Suggested fix:** Use read-only branch metadata and distinguish confirmed absence of protection from inaccessible protection; preserve unavailable for ambiguity. Add an accessible unprotected branch fixture.
**Resolution:**
