# Fix: Write concise pull request descriptions for human review

**Type:** Fix

**Status:** implemented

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
