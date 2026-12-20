# EW 1.6.0 diagnosis-only qualification

20 December 2026 · EW-11.1–11.3 and FR-12.1 promotion evidence

## Historical live-qualified source

| Component | Exact source |
| --- | --- |
| Engineering Workflows 1.6.0 | `a42688113d3999e32d3c6c21134c5df1478d8f23` |
| EW pack content SHA-256 | `4c32af26045a9c2dd4f0cba313313c6b5d257b69516d3cfc36e75a839d00b9ff` |
| EW source archive SHA-256 | `d7a06ceb6819189b37d6f02326f2efa92da8c4d2886ba00d664763f001b9de26` |
| Compatible FlowRail | `a64a84d4a08b8a0bf3613f8300d9642ebecc181e` |

The content digest covers `package.json` and `engineering-workflows/`. The
promotion documentation is outside that source pack. The FlowRail consumer
validates the complete pack digest and version before loading its modules.
The exact [supervisor contract](../engineering-workflows/mission/external-ci.md)
retains the earlier admission and rejection operations and adds signed
terminal runtime evidence and one explicitly authorized replacement.

## Implemented and qualified

- EW-11.1 authenticates the reviewed candidate, same-repository PR, required
  CI run, attempt and job; admission, claim and commit are separate operations.
- EW-11.2 preserves completed unsupported findings and requires an explicit
  replacement grant bound to the original rejection and fresh replay.
- EW-11.3 accepts signed terminal runtime failure only with the bound
  reviewer, confirmed provider stop, revoked workspace and no settled result.
  Uncertain execution stays fenced. A lost acknowledgement reconciles an
  actual retained result; a concurrent signer cannot persist a second outcome.
- Replacement consumes no CI repair reservation. Existing EW policy accounts
  once for a valid Product diagnosis; Infrastructure and Ambiguous outcomes
  leave repair accounting unchanged. The diagnosis-only fence remains in force.

## Verification summary

| Gate | Result |
| --- | --- |
| EW full mission and builder regression, local | 336 passed, 7 gated |
| EW full regression on Windows Docker | 336 passed, 7 gated |
| EW seven opt-in Docker fixtures, local daemon | 7 passed |
| EW engineering-verify | passed |
| FlowRail full Windows Docker regression | 192 passed, 2 gated |
| FlowRail Windows Docker opt-in fixtures | 2 passed |
| Independent source review | passed after addressing signer races and terminal envelope validation |

Windows fixtures used Linux/amd64 Docker server 29.8.1 and Node 24.24.0
with an immutable worker image. The new provider test used a disposable fake
Pi process with synthetic profile data and no network. It verified
actual provider removal and an injected uncertain cleanup with no terminal
proof. The complete Windows regression passed on both components together.
The seven legacy EW opt-in tests passed on the local Docker daemon after
remote host bind-mount incompatibility and temporary SSH failures. Those
seven results represent local Docker coverage.

Before the live run, a real provider response matched the requested model
under strict identity. A controlled pre-prompt transport fault produced
durable provider-stop evidence on the Windows host. The operator then
approved a fresh isolated candidate, measured its raw CI and private gate,
verified eight negative controls, obtained an independent passing review and
separately authorized one disposable PR.

The exact reviewed SHA was
`25053d09225d339c8f0f833b9d5ed3899ae33bfd`. Its
[disposable qualification PR](https://github.com/yairabf/flowrail-ci-qualification/pull/5)
and [Actions failed job](https://github.com/yairabf/flowrail-ci-qualification/actions/runs/50626261418/job/156214767949)
were verified by a read-only observer. An isolated replay matched the raw
intentional assertion failure (exit 1, two passes, one numeric strict-equality
failure). The private gate passed and rejected all eight controls.

A fresh independent diagnosis reviewer matched provider, request model and
reported model. Trusted corroboration against the accepted plan confirmed the
intentional failure and no observed product mismatch or infrastructure fault.
The reviewer returned Ambiguous and EW committed `more-evidence` at revision
10. Duplicate admission, claim, reviewer launch, receipt reconciliation and
decision replay were verified. CI repair reservations and writer launches
remained zero.

## Remaining qualification and adoption gates

- Live Product and Infrastructure diagnoses, live termination or rejection
  followed by a separately authorized replacement, and the broader range of
  hosted CI formats remain qualification gaps. Their supported outcomes
  and races passed synthetic fixtures. The successful live reviewer
  required no replacement.
- Historical interrupted claims with missing original binding or durable
  provider-stop proof remain preserved for inspection. Copy-based recovery
  eligibility checks refused to reconstruct missing evidence.
- FR-12.2 repair execution, repeated same-PR CI repair, FR-13 merge and
  deployment reconciliation, Feature 36 and production acceptance remain open.
- Promotion PRs require review. Release publication, the Windows installation
  upgrade, backup/restore and rollback rehearsal remain separate authorized
  operations. Retain earlier pins and state together.

Only sanitized results and public synthetic repository references are
retained here. Private runtime documents and logs remain in operator storage.

## Promotion review correction

| Revised component | Exact identity |
| --- | --- |
| EW 1.6.0 source | `8b0f220c5e772bdceca9ef63a9653d809c8dd35a` |
| EW pack content SHA-256 | `5d85a63a987dbe4301ba5e2f1529f6f04b61b235c7c8cd2cbebe80a50ccdcc88` |
| EW source archive SHA-256 | `33e0030ccf7114e1a44de0a3f8b354ea86d671db8a561d89db0d6987aca6ad9b` |
| FlowRail source | `82c9bad399e830b84a81447c836ecfbda60fd6cb` |

The standalone EW initial diagnosis now validates independence against every
retained candidate's writer and reviewer. A regression with two genuine
candidate/review histories failed before the correction and passed afterward.
All four previous sessions are rejected with the mission unchanged. A fresh
independent reviewer can record the decision and account for one repair slot.
FlowRail rejects the superseded 1.6.0 pack and the previous 1.5.0 pack.

The revised pair passed the exact-source Windows Docker regression suites
(337 EW and 193 FlowRail passed, zero failures; seven and two gated cases
respectively). Independent review covered both full promotion diffs, including
the mission controller, external CI, restrictions, service/status, builder
delivery role, private delivery and stage paths, planning, recovery journal,
store, tools and transitions omitted or partially reviewed by the hosted
advisory. No additional blocking findings were identified.

The separate live qualification above remains historical. The revised source
pair has synthetic diagnosis, recovery and compatibility evidence. Live
replacement and a new live classification on this exact corrected pair remain
open.


### Recovery journal performance

Reproduce with `node .github/scripts/recovery-journal-benchmark.mjs`.
The benchmark writes actual durable events in a disposable filesystem directory,
then measures 15 warm-cache samples per operation (p95 is the maximum of
15). Successful dispatch appends two events per sample. Failed histories
contain repeated waits followed by successful reads, ending in a wait;
blocked measurements add two events. Full replay checks the same persisted
records used in recovery; no network or model calls are involved.

Windows Docker on a disposable durable volume, Node 24.24.0, p95 milliseconds.

| Events | History | Full replay | Status | Success dispatch | Waiting dispatch | Blocked dispatch |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | successful | 2.85 | 0.49 | 34.70 | — | — |
| 102 | failed | 2.17 | 2.64 | — | 3.30 | 2.75 |
| 1000 | successful | 32.50 | 0.23 | 55.57 | — | — |
| 1002 | failed | 16.98 | 19.81 | — | 14.80 | 13.85 |
| 10000 | successful | 165.15 | 0.15 | 42.85 | — | — |
| 10002 | failed | 179.10 | 210.60 | — | 159.85 | 136.67 |


Every failed-history corruption probe rejected an invalid earlier event
before dispatch. At approximately 10,000 events the slowest failed-history
p95 was 211 ms, below the host's two-second polling cadence. The successful
status fast path remained sub-millisecond at that size. Full replay is
linear in retained events, and these measurements cover one history on
the tested storage with warm caches. No material performance problem was
demonstrated on the target Windows Docker host; preserve the integrity
guard and defer optimization. Cold-cache and multi-mission contention are
outside this benchmark.

Both FlowRail Windows Docker opt-ins passed. The initial termination
invocation encountered an SSH inventory timeout before starting its fixture;
the retry passed. The seven legacy EW opt-ins were verified in the earlier
qualification and remain gated in the revised Windows suite.


The supplementary Mac filesystem benchmark also completed. At 10,000
successful events, p95 status was 0.51 ms and successful dispatch was
151 ms; an explicit full replay took 2.57 s. At 10,002 failed events,
p95 full replay was 1.10 s, status 1.09 s, waiting dispatch 1.17 s,
and blocked dispatch 1.61 s. The corruption probe passed. This shows
storage sensitivity and a potential cold-replay latency concern for
local development on very long histories. The target Windows Docker
dispatch and status measurements do not demonstrate a material problem.
Retain the existing guard and revisit if representative operational
measurements exceed the polling cadence.

Final local regression passed 337 EW tests (seven gated) and 193 FlowRail
tests (two gated). The first Mac FlowRail invocations used a symlinked
system temporary directory and failed canonical checkout checks. The
corrected run used the canonical temporary directory and passed all
applicable tests. EW engineering-verify passed locally.


The revised promotion commit passed hosted Verify and package-version checks.
The subsequent hosted advisory exhausted its token budget and surfaced a new
[builder settings-lock finding](https://github.com/yairabf/my-ai-workflow/pull/53#discussion_r4993182114).
The public settings reads currently acquire the native mission lock before
reaching the read-only operation allowed by the diagnosis-only store.
The checkout helper can also clone a missing checkout. A correction should
preserve native dispatch and intake fencing while enabling existing-checkout
inspection. This additional finding remains an open promotion gate pending
authorization and renewed source qualification.


## Durable launch reconciliation promotion correction

The [high-severity advisory](https://github.com/yairabf/my-ai-workflow/pull/53#discussion_r4993339790)
identified the interruption between publishing the diagnosis claim and
launching a reviewer. The earlier corrected promotion pair remains
historical. The revised source identities are listed below.

| Component | Exact identity |
| --- | --- |
| EW 1.6.0 source | `28f4580aea0e12c3bddaea07d738b8f1c85ff196` |
| EW pack SHA-256 | `21bc35c366705bb32362b11e71560e43049ecf74c084f9e35cc6787198821dcf` |
| EW source archive SHA-256 | `3023fbae90974d0d1f1511cc870677d45ec83983b56c4aad9ab1c32f0134798a` |
| FlowRail source | `b55d349d4bdda293df656d7c3a657677e229fddf` |

New claims record a pending launch checkpoint. A fresh scoped operator
grant and observer verification can resume the same proven unlaunched
session, yielding a new pending ticket revision. The trusted reviewer
supervisor must consume the observer-signed ticket through a distinct
reviewer-signed immutable launch-start publication before creating any
local fence, workspace or provider process. Only the publication winner
can proceed. A lost start response leaves a consumed, uncertain session
even if runtime evidence is absent. No automatic duplicate launch,
replacement, fence reset or fabricated termination is permitted.
Legacy claims without the protocol remain uncertain and retain the
original receipt reconciliation path.

The crash-injection matrix exercised loss before and after claim, resume
and start publication, competing start/resume, expired or invalid grants,
stale tickets, a lost start response, fence insertion, workspace allocation
and restoration, provider entry, provider-ready interruption, settled
result signing and outcome replay. Concurrent resumed reviewers yielded
one runtime. The replacement path resumed the same unlaunched replacement
and preserved its sealed evidence, without consuming another replacement
or CI repair reservation. The original review-independence, terminal
termination, rejection, uncertainty, classification and run-accounting
cases also passed.

Exact-source Windows Docker regression passed 342 EW and 202 FlowRail
tests with zero failures. Seven legacy EW and two FlowRail Docker opt-ins
are separately gated in the full suites. The previous verified 1.5.0 and
both superseded 1.6.0 source packs are rejected by the new pin.
Independent source review approved both exact candidates and independently
verified the EW pack digest and loader.

The six original historical revision 11 evidence digests still match the
saved records. The historical claim lacks positive proof of an unlaunched
session and remains fenced. The earlier live qualification applies to
its original a426881/a64a84d pair; no new live mission or disposable PR
was created for this correction. Live classification and live authorized
launch reconciliation/replacement on the new exact pair remain open.

The [medium builder settings-lock finding](https://github.com/yairabf/my-ai-workflow/pull/53#discussion_r4993182114)
is deferred by the operator and remains an open promotion gate. The
integrity-preserving recovery journal benchmark and prior all-candidate
independence correction remain applicable. No repair writer, merge,
release, deployment or Windows installation upgrade is authorized.
