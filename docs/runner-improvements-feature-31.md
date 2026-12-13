# Runner follow-ups from Feature 31

These follow-ups came from the blocked Windows run for [issue #25](https://github.com/yairabf/my-ai-workflow/issues/25). The local Feature 31 handoff uses the approved plan from that mission.

- Expose read-only Git metadata to planning roles so they can verify the checkout commit, ancestry and diff without write access or credentials.
- Provision trusted ref evidence for upstream and pull request refs. Record the source, observed SHA and time so planning can distinguish a verified ref from a supplied claim.
- Retain redacted developer outcomes and failure diagnostics. Identify the failed operation, actionable reason and relevant evidence without leaking credentials or private transcripts.
- Preserve recoverable partial implementation checkpoints. Bind each snapshot to the mission, approved plan, owner and base, and distinguish unfinished edits from a verified candidate.
- Verify progress for individual plan steps using recorded checks or artifacts so a restarted attempt can establish which acceptance conditions are already satisfied.
