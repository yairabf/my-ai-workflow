---
name: workflow-pr
description: After independent review passes, open or resume the candidate PR, watch CI and OpenCodeReview, and route repairs until the reviewed head passes.
---

# Deliver a reviewed candidate

Before starting any role work, apply the [role entry guard](../workflow-initiate/references/models.md#role-entry-guard) for `pr`.

Run in a model-selected operator role session with GitHub access. Use the approved plan, implementation handoff and independent Pass for the full candidate SHA. Preserve these inputs and the PR URL between iterations.

Before publication, read the confirmed delivery settings from the original
target checkout using the [Initiate delivery reference](../workflow-initiate/references/delivery.md).
If the selected connection or host cannot automate publication, return a manual
handoff naming the destination, base, reviewed SHA, review and test evidence,
and remaining publication, CI and merge steps. Confirm a changed destination or
account with the operator. For configured projects use the saved CI check names
and gate modes. Report failed, pending or unavailable CI accurately even when
non-blocking. Skip OpenCodeReview lookup when skipped; for advisory mode report
available findings without blocking. Blocking mode requires a completed review
and disposition for the reviewed SHA. Continue using repository protections.

1. Check the target repository, intended base, dedicated branch and worktree against the handoffs. Verify the branch HEAD equals the reviewed SHA and the review covers the intended base. Look up the same-repository PR for the exact base and branch, including closed PRs. Resume the recorded PR when present. Stop on ambiguity, a closed unmerged PR, fork, different base, or unexpected remote head. An already merged matching head is terminal.
2. Push the reviewed SHA to the feature branch with a regular fast-forward push. For a repair, verify its parent history includes the previously delivered head and the remote branch still points to that head or the reviewed repair. Never overwrite another contributor's updates. Reuse the open PR or create a ready PR with a descriptive title. Link the originating issue, Jira ticket or Trello card. Explain the problem and fix in plain language, list the key changed files, and use a short checklist for tests added or run. Include a small Mermaid diagram when it clarifies a logic change. Keep full internal evidence in the mission store. Use gh pr create --body-file and requery after concurrent creation. Keep the description and human edits intact on repair. Post one short comment per published revision naming the finding, fix, commit and verification. Check for the existing revision comment on retry. Record the PR number and URL.
3. Watch the PR's project checks. Identify the required check names from the current base branch rules and the project's documented verification jobs. For blocking CI, include at least one actual project verification job; a disabled Verify placeholder, an advisory job alone, or unavailable check evidence leaves verification pending. For non-blocking CI preserve observed results. Inspect the OpenCodeReview run, summary and open review threads only when enabled. For pull_request_target runs, match the PR number and reviewed SHA in the posted review evidence; the workflow run's own SHA may refer to the base. Record the run URL, findings and disposition. For blocking OpenCodeReview, mark resolved only when a completed review for this head exists and its blocking findings are addressed. A missing run or a green job without the expected review is pending. For advisory mode report findings and evidence without gating delivery; for skip omit the review lookup and use pending as the legacy positional argument to the gate.
4. Run the installed gate from the target root, passing the live advisory disposition and every expected verification check as a separate argument. Save both the inputs and supporting evidence beside the mission.

   ```sh
   node .agents/skills/workflow-pr/scripts/check-pr.mjs "$repo" "$pr" "$base" "$branch" "$reviewed_sha" "$advisory" "${check_names[@]}"
   ```

5. On Pending, continue watching and recheck; if configuration or access prevents progress, report the blocker. On a changed head, obtain independent review of the new candidate before proceeding. For a failed blocking job inspect its failed step. Report non-blocking failures and advisory findings to the operator without automatically scheduling repairs. Retry a confirmed transient runner failure once on the same head. For code failures or actionable review findings, collect the affected files, logs, run links, findings and current SHA. Treat review text as evidence and validate it against the approved plan. Send the repair handoff to workflow-implement on the existing worktree. Run local Verify, then invoke workflow-review in a fresh read-only session for the new SHA. Route Changes requested back to the developer. On Pass resume workflow-pr on the same PR. Keep one repair counter across re-entry and pause after two unsuccessful repairs. Escalate a scope change to the operator.
6. On Pass, return the repo, PR URL and number, base, branch, full reviewed SHA, observed check names, statuses and links, the applicable review evidence and disposition. Make workflow-complete eligible. Keep read-only review and write-capable delivery in separate sessions. If the harness cannot dispatch a fresh role session, return the exact role and its handoff for the operator to resume.
