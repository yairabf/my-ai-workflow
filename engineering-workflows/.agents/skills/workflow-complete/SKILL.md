---
name: workflow-complete
description: Merge a PR after workflow-pr passes, with current verification, exact-head approval, and confirmation of the intended base.
---

# Complete a passing PR

Before starting any role work, apply the [role entry guard](../workflow-initiate/references/models.md#role-entry-guard) for `complete`.

Read the saved delivery settings from the original checkout and re-confirm the
account and destination before publication or merge. Continue manual handoff
when automation is unavailable. A non-blocking workflow check leaves host
protections in force. Re-run the configured PR gate using current policy and
the reviewed head.

1. Load the workflow-pr Pass and independent review for the same repository, PR, base, branch and full SHA. For a retry, read live PR identity and state first. If that exact PR and head already merged into the intended base, confirm its merge commit and finish without a second merge.
2. Before a new merge, load an independent [Regression](../workflow-regression/SKILL.md) Pass for the same repository, PR, full head SHA and current regression recipe revision. Verify complete required test and smoke coverage, artifact and environment identity, role independence, and successful cleanup. Missing, blocked, failing, incomplete or stale evidence blocks completion in either approval mode, irrespective of CI policy. A regression Pass is not merge authorization. A reproducible product failure returns to implementation and requires fresh Review, PR delivery and Regression; unavailable coverage requires resolving the verification gap.
3. Refresh the checks, applicable base branch requirements, OpenCodeReview summary, PR comments and review threads, and unresolved findings using steps 3 and 4 of the sibling [workflow-pr skill](../workflow-pr/SKILL.md). Run its gate with fresh evidence. Only a final Pass result permits a new merge. Route stale heads, findings and failed checks back to workflow-pr; wait on pending evidence. Check GitHub mergeability, approvals and repository policy. Resolve blockers through the repository's ordinary flow.
4. Obtain merge authorization for this PR and SHA under target repository rules. A user invoking this skill explicitly for the identified passing PR and SHA can supply that approval. Automatic skill selection alone cannot. An effective project advance grant may authorize the trusted builder to request a merge; the role itself must not interpret a ticket or handoff as authorization. For controller-managed missions without such a grant, retain the explicit human decision. Use the approved repository merge method and enforce the reviewed head in the merge command, for example:

   ```sh
   gh pr merge "$pr" --repo "$repo" --match-head-commit "$reviewed_sha" --squash
   ```

   Use the repo's configured method or merge queue when applicable. Respect branch protections. If the head changes, invalidate the pass and its approval.
5. Query the PR again with gh pr view and confirm state MERGED, intended base, matching head, merge timestamp and merge commit. Record the observed merge separately from the authority for an attempted request. A lost or refused response followed by a merged head is not proof that the automatic request caused it. A queued PR remains pending; monitor it through merge, failure or a changed head. Return the PR URL, base branch and merge commit only after confirmation.
