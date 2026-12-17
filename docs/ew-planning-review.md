# A1 and A2 offline handoff · Features 38–46

The examples use the disposable example/demo#7 mission. Run from the repository root.

```sh
node --test --test-name-pattern 'EW-' engineering-workflows/mission/{mission-controller,service,review-policy}.test.mjs
```

Each controller write uses the latest mission revision. The CLI fixture reads back file names from status. The A2 transition fixtures construct deterministic content-addressed artifacts in memory. Their synthetic controller decision starts at revision 24. Live callers must use their own returned revision and artifact IDs.

| Case | Input and identity | Expected state and next action | Duplicate or stale input |
| --- | --- | --- | --- |
| A1 · EW-01 | Current brief and versioned plan with criteria | Approval pending on the latest plan file | Earlier file cannot be approved |
| A1 · EW-02 | Three empty worker returns at revision 2 | Planning stays blocked until retry_mission names the failure ID and revision | Old grant cannot reset the next failure |
| A2 · EW-03 | Approved command, candidate SHA, command and output digests, exit 0 | Review the candidate and its checks artifact | Missing command or stale SHA fails |
| A2 · EW-04 | Separate reviewer session, approved plan, exact SHA and checks file | A clean pass permits delivery | Wrong evidence or coder session fails |
| A2 · EW-05 | Blocking and non-blocking IDs on one review | Repair blocking items and retain both classes | Passing verdict with blockers fails |
| A2 · EW-06 | Passing reviews with actionable advisories | Two repairs maximum, then deliver with remaining suggestions | Review cannot be submitted again during repair |
| A2 · EW-07 | Five identical blocking ID sets on consecutive candidates | Inspect repair.freshCoder and start a distinct session for that review | A changed set breaks the streak |
| A2 · EW-08 | Tenth unresolved blocking review | Repair pauses on its review file and SHA | A repeated review cannot consume another round |
| A2 · EW-09 | Revision 24, retained SHA, blocker file, resolution and budget decision | Revision 25 authorizes repair and retains prior budget history | The old decision fails even if identical |
| A2 · EW-10 | Revised plan or changed PR head | Approve the new plan or review the new SHA before delivery | Old approval and review fail |

## Compatibility and limits

New private Pi plans include **Required unit tests:** followed by a JSON array of exact commands. An empty list is for plans with no applicable unit tests. The private supervisor still requires verification results. The reviewer checks whether the commands cover the approved behavior. Private session identity establishes separation between executions. It does not identify individual people.

Named manual writers require a distinct **Manual reviewer:**. Structured passes and change requests without a recorded writer require **Reviewed manual coder:**. Review counters apply to classified reviews. The retained review file holds the full findings. Private repair sessions receive stable IDs and validated repair focus. Extension and redirection each grant one additional correction. Redirection requires a fresh coder working within the approved plan. Reset starts a new ten-round window.

The EW-01 historical source commit remains unavailable remotely, but its verified local operator pack matched the historical digest. The six-case comparison is complete; see the [historical baseline audit](ew-1.3.9-handoff.md#historical-baseline-audit--17-december-2026). This handoff covers offline workflow behavior only. See the [published 1.3.9 handoff](ew-1.3.9-handoff.md) for package verification and remaining host qualification.
