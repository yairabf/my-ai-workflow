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
