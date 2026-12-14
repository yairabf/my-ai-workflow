# Feature 34 recovery evidence

The test runs used disposable state, local provider fixtures and the installed
`node:22.23.5-bookworm` Docker image. The Docker-in-container recovery run
disabled network access. No live GitHub writes were part of acceptance.

| Scenario | Observed result |
| --- | --- |
| Lost wait checkpoint | A child exited by SIGKILL after its second GitHub operation journaled a wait or blocker. This included a readiness wait before the role claimed ownership. The supervisor restored that outcome before allocating a slot or repeating earlier work. |
| Expired Pi login | The synthetic provider returned an expiry. The mission stayed blocked after a failed login check and resumed only after a fresh authenticated check passed. |
| Disposable teardown failure | The next authorized turn retained the producer needed to validate a planning session and reused the saved PR summary without another launch. |
| Execution inspection | An initialized checkout used the injected registration lookup. The separate throttled delivery command received no requests. |
| Recovery through MCP | Fresh clients distinguished two failed reads in one stage and retained failure history after successful recovery. Intake identified readiness and issue verification separately. |
| Worker termination and service restart | A replacement took over the exited worker's turn. The stale claim could neither advance nor release it. A sibling mission advanced next in queue order. |
| Queue lock owner termination | A live process kept its lock. After termination the next process acquired it and released it normally. |
| Overlapping Docker workspaces | Two same-repository writers retained separate branches and files. Releasing a slot admitted the third queued mission. |
| Interrupted implementation | The controller process was killed while a Docker writer held tracked and untracked edits. The replacement recovered both files, produced a verified candidate and handed the same commit to a fresh reviewer. |
| Interrupted candidate checks | Two successive controller processes were killed while the Docker verification command was running. Cleanup removed each disposable container and volume. The original writer output still produced the expected candidate. |
| Completed read-only review | A transient guard failure after workspace revocation resumed from the saved verdict without launching another session. |
| Git and GitHub CLI transport failures | Local child processes returned DNS, connection and timeout diagnostics. A restarted reader respected the 10-second deadline and recovered on the next attempt. A matching HTTP 403 stayed blocked. |
| Interrupted delivery summaries | An outage after each PR and Complete summary preserved one session per unchanged subject. Live checks still stopped an unauthorized merge. Reopening after a teardown failure recovered the handoff and rejected altered output. |
| Regression cleanup followed by an outage | PR and post-merge fixtures each published a sanitized, validated session before the provider check. Both survived a second failed check on replay and returned the original session after authorization succeeded. |
| Mission status after polling | A separate process read six files across two operations after 100 successful polls each. A recovered failure remained visible with a valid, damaged or missing cursor. |
| Changed and lagging retry cursors | Editing the indexed deadline from 11000 to 2000 blocked dispatch in a new supervisor process with zero provider calls. A valid append beyond a lagging cursor recovered at the saved deadline. Corrupting the indexed prefix blocked replay. |
| Paginated GitHub reads | HTTP 403 and 429 on the first or second page honored the failing page’s delay and reset time. A new process one millisecond before the deadline made no call. Against a local HTTPS fixture, gh 2.105.0 preserved two successful pages and both throttled second pages scheduled a 60-second wait. |
| Provider delay and access classification | Signed, fractional, overflowing and non-HTTP date hints left 403 denials blocked. HTTP 429 kept local backoff. Valid unsigned seconds, all three HTTP date forms and an independent rate-limit reset used the latest applicable deadline. |
| Authorized retry during throttling | A changed indexed event blocked the grant. With the original evidence restored, MCP showed a scheduled wait, the queue stayed empty through 59999 ms and the second provider call ran at 60000 ms. |
| Submission replay | Initial submission, replay during readiness backoff and replay after exhaustion made zero additional provider calls. Only the scheduled attempts and authorized retry reached the fixture. |
| Polling across processes | After 100 polls, each of two fresh tick processes read two files per operation. A restarted supervisor rejected a damaged earlier event. |
| Existing issue intake and simulated GitHub outage | Two temporary failures recovered at the default deadlines. The rate-limit fixture extended the deadline. The exhausted admission required an authorized, one-use retry and preserved the earlier failure after success. |
| Lost issue creation response | The provider fixture observed one issue creation. Reconciliation reused the marker and returned the original mission and job. |
| Lost branch and PR responses | Four disconnected supervisor ticks exercised the 10, 30 and 10 second waits. The publisher retried after the first push failed before changing the provider, then reused the branch and PR after their responses were lost. The initial publication made two push calls and one PR creation. A later authorized repair updated the same branch and PR. |
| Lost merge response and failed post-merge check | The provider fixture observed one authorized merge request. The runner preserved the merge receipt and retried verification against the merged commit. |
| Review comments | The registered private flow reads review comments. The write path for advisory disposition resolves an existing thread through its own persisted reconciliation journal. |

## Commands

The combined host and Docker test run passed 179 tests with all selected tests
enabled. It included the controlled restart of the registered supervisor and
the Docker delivery fixture.

```sh
image=$(docker image inspect --format '{{.Id}}' node:22.23.5-bookworm)
EW_AT10=1 EW_PRIVATE_TEST_IMAGE="$image" node --test \
  engineering-workflows/mission/{recovery-state,process-lock,approval-settings,concurrent-missions,service,project-registration,mission-mcp,private-workspace,private-delivery,private-regression}.test.mjs
```

Inside a disposable Node 22 container, twelve selected recovery cases passed,
including actual worker termination and the lost-response fixtures. The
nested Docker delivery variant was skipped in that run and passed in the
combined host and Docker run.

```sh
docker run --rm --network none \
  --mount "type=bind,source=$PWD,target=/repo,readonly" -w /repo \
  node:22.23.5-bookworm node --test \
  --test-name-pattern 'killed worker|killed lock|exhausted intake|backoff honors|two failures|losing its creation receipt|reconciles lost responses|orphan restores|failed disposable teardown|Pi expiry' \
  engineering-workflows/mission/{concurrent-missions,process-lock,recovery-state,service,private-delivery}.test.mjs
```

`bash .github/scripts/engineering-verify` also passed. Live Windows restart,
deployment and rollback qualification belong to Feature 36.
