# Fix: Write concise pull request descriptions for human review

**Type:** Fix

**Status:** verified

**Branch:** fix/human-readable-pr-descriptions

## The problem

The GitHub publisher copies the approved plan, verification evidence and independent review into PR bodies. The three Feature 23 descriptions ranged from 19,234 to 24,857 characters. PR #14 reached 39,418 characters and retained a generic title.

## The fix

Link the originating issue, Jira ticket or Trello card. Explain briefly why the issue happens and how the change solves it. List the key changed files and coverage as a short checklist. Include a small diagram when it clarifies changed logic. Keep the full evidence in the mission store and publish each reviewed revision as a short PR comment.

## Build steps

- [x] Give new PRs a descriptive title, concise summary and coverage. Align automated and manual delivery and support existing handoffs.
- [x] Put repair details in one comment per published revision. Preserve the PR body and human edits on refresh or retry.

## Verify

Exercise initial publication, issue links, external tracker links, a diagram, an older handoff, repairs and retries. Verify that human notes survive and the full plan, review and test logs stay out of the body. Run the repository Verify command.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1304,"specSha256":"fa4acbbbfc0111d81cd30561c901b2ab57e50ec552e2ce2bba4b178abb44612c","branch":"refs/heads/fix/human-readable-pr-descriptions","head":"599c67f0e173991683261ea846422521d5c173ab","baseRef":"refs/heads/main","baseCommit":"219c9e007912c64bd57654ca82a859bbc5ba7263","sourceTree":"c2e925d714eada1babbdbd094ea1bc8799acd643","landing":"local-merge","absentOptional":[]} -->

## Findings

### F-38 [P2] closed - PR coverage items have no length limit

**File:** engineering-workflows/builder/pr-description.mjs:19-20
**Found:** 2026-12-06 by /audit independent current (lenses: quality, tests)
**Why it matters:** The formatter limits the number of coverage items, not their length. A direct formatter probe with one 10,000-character checkbox produced a 10,085-character PR body. Long model-generated coverage entries can recreate the unwieldy descriptions this fix is intended to prevent, even when all private handoff sections stay excluded.
**Suggested fix:** Cap or omit oversized coverage lines and test the bounded output. Keep the complete verification evidence in the mission store.
**Resolution:** Coverage items are bounded to 180 characters. A 10,000-character checkbox regression verifies the published description remains brief. Independent re-review 2026-12-06: code caps each of four coverage lines at 180 characters; the oversized regression and direct 10,000-character input probe passed (263-character output), preserving the checkbox and omitting internal sections. Closed.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 599c67f0e173991683261ea846422521d5c173ab
**Base commit:** 219c9e007912c64bd57654ca82a859bbc5ba7263
**Base ref:** main
**Spec hash:** fa4acbbbfc0111d81cd30561c901b2ab57e50ec552e2ce2bba4b178abb44612c
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-sol
**Requested execution:** automatic
**Requested at:** 2026-12-06T13:31:39.104903+00:00
**Workflow:** regular
**Check required:** yes

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-sol
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-06T13:33:52.618232+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** passed

## Handoff

Audit the entire checkpoint and its publication behavior. Verify the correction for F-38. Check the fixed F-30 and F-31 findings on their own stated criteria and record closure only if evidence supports each one.

## Commands

- `EW_VERIFY_BASE=219c9e007912c64bd57654ca82a859bbc5ba7263 bash .github/scripts/engineering-verify`: pass.
- `node --test engineering-workflows/builder/delivery.test.mjs engineering-workflows/builder/drive.test.mjs engineering-workflows/builder/handoff.test.mjs engineering-workflows/builder/planning-resume.test.mjs`: pass (27/27).
- `node --test --test-name-pattern='requires approval of the current revision' engineering-workflows/mission/mission-controller.test.mjs`: pass (1/1).
- `node --test --test-name-pattern='scratch preflight' engineering-workflows/builder/drive.test.mjs`: pass (1/1).
- `node --test --test-name-pattern='PR copy uses public' engineering-workflows/builder/delivery.test.mjs`: pass (1/1).
- Direct formatter probe with a 10,000-character checkbox: pass (263-character PR description).

## Evidence

- Confirmed exact HEAD, base merge base, spec hash, and permitted dirty paths. Reviewed the full checkpoint delta, delivery publisher, formatter, workflow instructions, role handoff, caller contracts, and related tests for quality, security, performance and tests.
- Check initial publication: real local Git bundle/remote and stubbed GitHub API exercise reviewed candidate publication and recovery. Formatter tests exercise Jira and Trello links, originating issue, concise title/summary, changed file, checked and unchecked coverage, optional diagram, legacy handoff fallback, and exclusion of private handoff sections.
- Check repair and retry: delivery test exercises moved head, existing PR recovery, preserved operator body, exactly one revision comment across retry, and unchanged CI/review gates. No external PR mutation performed during review.
- F-30: current approval test rejected stale and ambiguous approval references; code supplies exact original and approved plans plus the brief. Retained live Feature 23 acceptance records issue #7 and #9 approval-to-candidate transitions and fresh review.
- F-31: inspected actual role scratch preflight and isolation flags. Local preflight test passed both successful fixture and environment-vs-candidate failure classification. Retained server pack 03ecf707d6771022614d9969113b1c3c5ef8bf0d test log shows 67/67, including scratch preflight. Retained acceptance evidence shows both exact-head validated regressions, issue #9 delivered at revision 29 after diagnostic deployment.
- Existing Feature 23 acceptance evidence remains intact.

## Findings

- Closed F-30, F-31 and F-38 independently. No new blocking findings in the current delta. Existing unrelated ledger entries remain unchanged.

## Remaining risk

- Live GitHub mutation was not exercised for this PR-formatting checkpoint; publication behavior was observed through local Git and an existing GitHub API fixture. The real server evidence used for F-30/F-31 predates the formatter checkpoint and is not represented as a live formatter test.
- No declared lint, typecheck, build, or security scan command; review relied on repository Verify, targeted behavioral tests, and code inspection. The installed server noexec negative-path was not re-induced in the live service: the local classification test and retained earlier probe cover it.
