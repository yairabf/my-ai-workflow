# Feature 21 — Clean-environment regression gate

Feature 21 was implemented on the OpenHands builder for [issue 4](https://github.com/yairabf/my-ai-workflow/issues/4) and squash-merged through [the reviewed pull request](https://github.com/yairabf/my-ai-workflow/pull/5).

| Record | Value |
| --- | --- |
| Reviewed PR head | `f52bd71b3b2107cd1557050d28788c3a844899aa` |
| Merge on main | `6e37ffb1c78e89cf7cb536308bcf646b4a2baed6` |
| Independent review | `review-26cbab05a35759a45dc43f86bb0c365ef04f1278dbdcf6e345a92b48d4016c7a.md` |
| Regression receipt | `regression-751e19d55d16b87b4e4a325175ac8fb34cc057d367d3d223c6cbbfadcd28f2ed.md` |
| Independent Regression session | `6fbe5bf7-3f2d-49b2-be84-8db7d55e1c69` |
| Confirmed project recipe | `4206aebd84dae0e76fb4c568bc02401b2286860b4b59c1b9b2a2386898b4e106` |

The exact candidate passed repository verification and all behavioral tests in an isolated OpenHands container. The builder also verified installation, upgrade from Feature 20, live Pi discovery and cleanup after an interrupted request.

In a disposable mission, actual Regression sessions accepted a passing head, routed a reproduced failure to repair, refused the earlier Pass for the repaired head and paused when a required service was unavailable. After the service returned, one explicit retry dispatched a fresh session for the same head and recipe. Both the blocked result and subsequent Pass remained in the mission history. The fixture controlled the PR and service responses. The feature PR separately passed GitHub Verify and its own exact-head Regression run before merge.

Operational follow-up for durable scheduling, reconnectable status, MCP access and handoff recovery is recorded in [findings](../../context/findings.md).
