# External CI failure admission, contract version 1

EW 1.4.0 introduces a local, diagnosis-only API for [EW-11.1](https://github.com/yairabf/my-ai-workflow/issues/52). It uses the native delivery-review and independent review transitions, including the existing repair reservation policy. FlowRail FR-12.1 requires qualification of this candidate. Repair execution and publication belong to FR-12.2.

## Trusted supervisor and registration

This API runs in an EW trusted supervisor process. The operator owns the executable pack, mission store, registration and confirmed EW delivery settings. The external host must have an authenticated observer supervisor and a separate independent reviewer supervisor, running outside the candidate and free-form agent output. Register their Ed25519 public keys and the operator grant public key, with distinct private keys. An agent, candidate, remote CI job or API client must have no access to the registration, mission-store writes, private keys, or the underlying EW transition functions. The supervisors sign only evidence they independently verified. Signing arbitrary agent-produced JSON violates this trust boundary.

Provision a **dedicated, quiescent mission store** for the external checkpoint. It contains an existing EW mission with a current EW-approved plan, measured candidate and passing independent review, plus the original review revision and immutable artifacts. The operator must confirm there are no running native workers or outstanding intake/remote operations before registration. Do not attach a native scheduler to this store. The operator installs `external-ci-<startedRevision>.json` in the protected store root, with these fields:

| Field | Value |
| --- | --- |
| `version`, `host` | `1`, `"FlowRail"` |
| `projectId`, `repository`, `issue`, `mission` | Numeric GitHub repository ID, canonical lower-case `owner/repo`, issue number, EW start revision |
| `diagnosisOnly` | `true` |
| `baseCommit`, `baseRef` | Full verified base SHA and branch recorded at readiness |
| `prNumber`, `headRef` | Existing open same-repository PR number and host-approved published branch |
| `operatorKey`, `observerKey`, `reviewerKey` | Distinct Ed25519 SPKI PEM public keys |

The confirmed delivery policy is resolved by EW from its registered readiness checkout; it must be a blocking GitHub CI policy for the same repository and base. Configure `ci.repairLimit` there only if the project requires a limit. Admission neither requires a CLI write connection nor invokes a GitHub client. The observer compares the private workspace and branch to the reviewed EW candidate. The published branch may have a different name, as configured by the operator. The checkout and policy must be protected against the external candidate and agent. The registration's presence disables native intake and dispatch even before admission. EW persists `externalCI.diagnosisOnly` in every admitted revision. A damaged, changed or missing registration blocks further external decisions. Never add a registration to a live native mission or remove one to resume dispatch. V1 admission rejects a mission with native delivery history because native and external run identifiers have different provenance. Existing native delivery missions remain on their original contract.

The supervisor imports `externalCIHost(store)` from `mission/external-ci.mjs` and opens the fixed operator-owned store with `openStore`. Bind that object to the trusted host transport. Expose only `inspect`, `admit`, `claim`, `resumeLaunch`, `beginLaunch`, `reject`, `terminate`, `replace`, `commit` and authorized read-only `status` to the external consumer. Never accept a store object, path, key, time, configuration or runtime callback from a transport request. The raw ES module exports are for trusted local supervisor code. This contract does not install a new network listener, scheduler or role runtime. FlowRail must implement this transport and its supervision in qualification. A host unable to enforce this isolation must remain blocked.

## Signed protocol

All signed inputs are `{payload, signature}` envelopes. `signature` is standard base64 Ed25519 over UTF-8 JSON of `payload` with recursive object-key sorting (array order preserved). Payloads contain `version: 1` and the `kind` below. The reference canonical digest is `externalDigest(value)`, SHA-256 of the same canonical JSON. Times are integer Unix milliseconds. EW allows evidence at most 120 seconds old and rejects future times. Transport requests must use ordinary JSON values. The signed envelope size is bounded to 100,000 characters. EW saves signed records in its private content-addressed artifact store. Status returns references and enumerated decisions, without raw observer documents or reviewer output.

### Observation (`kind: "observation"`, observer key)

The observer supervisor reads the local immutable candidate and the existing remote PR immediately before signing. It verifies clean candidate identity, revoked writer access, exact passing test and independent review provenance, same-repository PR head and base, active required-check rules and complete current required workflow results. This requires read-only remote access and no push rights. The signed observation itself is the authenticated PR handoff. Never sign an aggregate status, cached watch snapshot, partial pagination, missing check, pending/cancelled/skipped/timed-out result or a superseded run/attempt. Observation failures do not establish a product defect. If a check cannot be verified, return an inspection blocker and obtain fresh evidence; issue no admission grant.

Required fields:

- `host`, `projectId`, `repository`, `issue`, `mission`, `revision` (original admission revision), `plan` (approved artifact), `baseCommit`, `baseRef`, `head`, `review`, `reviewRevision` (original review), `candidate`, `testEvidence` (artifact names), `branch`, `workspace` (recorded private candidate identity), `policyDigest` (canonical EW confirmed policy digest).
- `observedAt`, `privateVerified`, `writerRevoked`, `independentReview`, `handoffVerified`, `complete`, `latest`, `diagnosisOnly` (all verification flags true), `remoteWrite: false`.
- `pr: {number, url, state: "OPEN", headRepository, baseRepository, headRepositoryId, baseRepositoryId, head, base, baseRef, headRef}`. Both repository IDs must match registration; ref and commit identities must match observed base and reviewed candidate.
- `hostPolicyDigest` is the fingerprint of current remote required-check rules and protection. `requiredChecks` lists unique names covering all configured and host-required checks. `checks` has exactly one record per name with `name`, positive numeric `workflow`, `run`, `attempt`, `job`, `head`, `latest: true`, and individual `conclusion` of `SUCCESS` or `FAILURE`. Multiple jobs with indistinguishable required names are unsupported; block for unambiguous evidence. At least one `FAILURE` is required. The trusted observer is responsible for verifying these IDs and their currentness from authoritative remote reads; EW validates their shape, completeness, identity and signed attestation and compares them again before commit. EW never interprets a timeout as a confirmed defect.

`inspect(observation)` validates the observation without changing state, returning the subject digest and admission revision for operator authorization. The private canonical subject binds the numeric project, repository, issue, mission, admission revision, approved plan, registered base, private candidate and test artifacts, original passing review and revision, PR, policy, and sorted workflow/run/attempt/job identities with conclusions. The host's observation timestamp is excluded so an independently refreshed identical subject is recognizable. The failed-run reservation fingerprint excludes unrelated successful jobs.

### Grants (`kind: "grant"`, operator key)

A grant carries `host`, `action` (`admit` or `diagnose`), `revision`, `subject`, `issuedAt`, `expiresAt`. Its lifetime is at most 120 seconds. An admission grant covers the revision returned by `inspect`. `admit({observation, authorization})` validates the grant and saves one mission revision with a real `delivery-review` request, preserved signed evidence, failure ID and failed-run reference. The same subject cannot create another request. `status()` returns the current revision and decision without effect.

A second operator grant with `action: "diagnose"` must cover the admitted revision and same subject. The observer makes a new local/remote observation, including `claimRevision` equal to the admitted revision. `claim({authorization, observation})` verifies that proof and atomically saves a stable random diagnosis session and claim revision before returning a launch ticket (`launch: true`) exactly once. The ticket must be consumed by `beginLaunch` before runtime entry. The typed request is `type: "delivery-review"`; it includes a bounded context of verified artifact references and sorted check identities/conclusions. It grants permission for one isolated read-only diagnosis only. Neither grant authorizes repair or delivery.

### Independent review and commit (`kind: "diagnosis"`, reviewer key)

Only the separate reviewer supervisor may sign the completion receipt after verifying the exact claimed session actually launched and completed. Use a fresh runtime session, read-only candidate snapshot, approved plan, measured candidate and test evidence, and bounded sanitized CI check evidence. No credentials, unrestricted logs, repository writes, remote write, CI rerun or delivery tools may be exposed. If evidence is insufficient, return Ambiguous. The supervisor must verify actual role isolation, measured candidate/test identity, concrete tracked source location and approved criterion/verification step before signing Product. It must distinguish an observed product defect from an inability to inspect CI.

Receipt fields are `subject`, `session`, `revision` (claim checkpoint), `failure`, `run`, `reviewer` (distinct actual runtime reviewer identity), `completedAt`, `readOnly: true`, `isolated: true`, `launched: true`, `completed: true`, `credentials: false`, `remoteWrite: false`, `classification` and matching `verdict`:

| Classification | Verdict | EW decision |
| --- | --- | --- |
| Product | Changes requested | `repair-ready` or `repair-paused` under EW run deduplication and existing CI budget |
| Infrastructure | Pass | `inspect-infrastructure`, with no repair reservation |
| Ambiguous | Blocked | `more-evidence`, with no repair reservation |

Product additionally requires `focus`, the native concrete repair-focus object or array of objects with positive criterion and step, reproduction (`inspection` or `approved-verification`), tracked path, positive line, distinct supported observed and expected behavior. EW validates the native focus schema and its review verdict rules. The signed supervisor is responsible for corroborating the actual defect and source location. Infrastructure and Ambiguous never consume review correction budget. EW owns CI accounting and uses its existing optional configured limit.

After reviewer completion the observer revalidates the local and remote subject, producing a fresh signed observation with `session` equal to the claim session and `observedAt` at or after `completedAt`. `commit({observation, receipt})` verifies the current claim revision and signed receipt, re-resolves the EW policy, compares the entire canonical subject to the original admission and records one native independent diagnosis. A changed PR, plan, candidate, original review, policy, or required run blocks the commit. The original review remains bound even when the native stage becomes review, repair, repair-paused, delivery or review-blocked.

## Crash reconciliation and diagnosis-only enforcement

Mission revisions use EW's immutable, atomic publication with a single winner at each revision. An interrupted request before publication can be retried with current evidence and grants. After admission publication, a lost reply is recovered via `status` or same-subject replay while evidence/grant remain fresh. After diagnosis claim publication, the single successful claim response includes a launch ticket (`launch: true`). Status and repeated claims return `launch: false`. The durable launch protocol below governs explicit recovery of a proven unlaunched claim and the separate one-shot permission to enter the runtime. Inspect a consumed or uncertain launch by its stable session ID and reconcile only its actual runtime output; if no trusted receipt can be recovered, preserve the checkpoint for operator inspection. There is no automatic relaunch or reset. A duplicate commit with the already recorded identical receipt returns the committed decision. Any conflicting receipt is rejected. A lost grant or expired proof can be inspected via status without granting effects. EW stores the admission, claim and final observation, grants, and receipt privately. No remote action occurs in these APIs.

The FlowRail consumer must persist the diagnosis-only restriction with the mission in its own durable state before admitting/claiming; check it in pilot advancement, queued dispatch eligibility, recovery/restart, report execution and each writer, CI-rerun, PR mutation, merge, deploy, intake and activation entry point. If either EW or host state is missing, corrupted, inconsistent, or the required supervisor separation cannot be demonstrated, block. Do not treat `repair-ready`, native `repair` or `delivery` stage, or a report as authorization. No watch observation may launch work. FR-12.2 will define an explicitly approved transition to repair execution. This version has no such transition.

Native EW retains its existing private publication and delivery contracts. External registration must not silently migrate a live store, synthesize native role sessions, or reinterpret publication receipts. Keep the 1.3.9 pin and old state together. Test 1.4.0 in an isolated copy with its own registration and signed fixtures, retain incompatible or uncertain state for inspection, and roll back only to compatible pre-registration state. FR-12.1 is blocked until this contract has been consumed and qualified on the host.

## EW-11.2 rejected diagnosis recovery (EW 1.5.0)

Only a **completed, uncorroborated** original review can enter this path. An unknown launch, missing acknowledgement, provider failure, valid signed diagnosis or expired proof alone does not qualify. Keep the original runtime output, reviewer database and launch fence intact. Never repurpose its session. The two new supervisor operations use the version 1 envelope and the existing three authorities.

### 1. Record rejection

The reviewer supervisor verifies the actual completed runtime, original output, isolation and durable binding of the runtime reviewer to the winning claim. If that binding is missing, stop for inspection. The operator cannot sign this evidence. Call `reject({rejection})` with a reviewer-signed envelope containing

- `kind: "rejection"`, original `subject`, `session`, claimed checkpoint `revision`, `failure`, `run`, actual `reviewer`, fresh `rejectedAt` and `reason: "corroboration-failed"`.
- `completed: true`, `unsigned: true` and `fenced: true`. These attest that the role completed, no diagnosis receipt was issued and the original launch remains fenced. Sign the rejection separately. Never change a prior result to Ambiguous.
- `outputDigest` of the retained raw role output and `fenceDigest` of the retained claim-to-runtime evidence, both lowercase SHA-256. Include the original validated `result` with `classification` Infrastructure, or Product with its unchanged `focus`. Ambiguous already has a native decision.

EW publishes `diagnosis-rejected`, retains the signed result and references to the original observation and grant, and returns the envelope digest as `rejection`. No role runs and no budget changes. The original receipt path is now closed. Identical rejection replay returns status. Conflicting rejection fails.

### 2. Obtain new evidence and operator authorization

After rejection the read-only observer must verify the entire original subject anew. Obtain the actual failed step and diagnostics and independently execute the same command on the measured head in a fresh read-only workspace. The negative-test harness exit alone cannot establish the raw CI outcome. Record differences honestly. If the command cannot be reproduced safely or the evidence cannot be verified, stop.

Add to the signed observation the rejected `session`, `rejection` digest, current rejected checkpoint as `claimRevision`, and `corroboration` with

- `verified: true`, exact failed `workflow`, `run`, `attempt`, `job`, positive step number `step`, nonzero `exit`, sanitized `diagnostic`, `commandDigest` and `logDigest`.
- `replay` with `independent: true`, `readOnly: true`, `head`, `at`, matching `commandDigest`, `exit`, `diagnostic` and `outputDigest`. Zero exit is valid for a divergent reproduction. Both evidence timestamps must follow rejection and remain fresh.

Use lowercase SHA-256 for all byte digests. The observer verifies the underlying records. Send only short, sanitized diagnostic labels (1–160 characters), never arbitrary log text, credentials or role instructions. Keep full evidence private. The operator examines both outcomes and signs a fresh grant with `action: "replace"`, the rejected checkpoint revision, original subject and host, `rejection` digest and `observation: externalDigest(observation)` over the complete signed envelope. Issue it after observation. A prior diagnose grant cannot substitute.

### 3. Claim and reconcile exactly once

Call `replace({authorization, observation})`. EW atomically publishes one new session and retains the old fence references. Only the winning response carries a launch ticket with `launch: true`. Consume it through the durable launch-start protocol before runtime entry. Pass its bounded `context.corroboration` and `context.evidence` digest to the fresh reviewer with the ordinary review context. Bind the launch, evidence and reviewer identity in a new durable host fence before starting the role. Replay of the identical request returns status only. A competing request, second replacement or late response from the first reviewer cannot launch or commit. After lost acknowledgement inspect the current session. Explicitly reconcile a proven unlaunched claim as below, or reconcile only the actual outcome of a consumed start. Never launch from status.

Use the usual `commit` with a fresh post-review observation. The signed replacement receipt also binds `evidence` to the delivered digest and requires `evidenceReviewed: true`. Product and Infrastructure require `corroborated: true` after the supervisor independently confirms the finding. An intentional test failure alone establishes neither an infrastructure fault nor a product defect. Use Ambiguous for insufficient evidence. The reviewer must differ from the original rejected reviewer and all candidate writers and reviewers. A second failed corroboration remains fenced for inspection.

EW keeps the same failure and run identities for accounting. Only a confirmed Product diagnosis can reserve a CI slot under existing limits. Neither recovery operation authorizes repair execution. Keep registration and diagnosis-only restrictions in place through all outcomes. Hosts must qualify these operations separately before use. Never infer a missing fence from a historical output, change an existing mission in place during qualification, or open replacement state with an older runtime.

## Offline evidence and reproducing the source pack

`node --test engineering-workflows/mission/external-ci.test.mjs` exercises the simulated external host with a real Git candidate, independent verification, signed evidence, rejection, separate grants, process-level claim race, replay, and EW policy accounting. `bash .github/scripts/engineering-verify` includes these fixtures and native acceptance/regression suites. Run the full mission test suite as well.

The additive supervisor API warrants minor version 1.4.0. Build the source pack from the reviewed local Git commit using `git archive <revision> package.json engineering-workflows`. Extract without newline conversion. Hash `package.json`, then traverse `engineering-workflows` recursively in sorted file-name order. For each regular file, update SHA-256 with UTF-8 `JSON.stringify([relativePath, byteLength])` followed by exact file bytes. Reject symbolic links and unsupported entries. This is the verified FlowRail source loader's digest convention. Record the immutable source revision and digest together; the public npm package uses a different manifest. No publication or host pin update is part of this candidate.

## EW-11.3 terminal runtime failure recovery (EW 1.6.0)

The diagnosis-only restrictions apply in every outcome. A terminal result is
separate from a completed classification. The trusted reviewer supervisor may
attest a failed, confirmed-terminated runtime only when it retains the original
claim-to-reviewer binding, durable provider termination evidence, a revoked
isolated workspace, and proof that no settled role result or receipt exists.
A missing acknowledgement, old status, absence of a running container, or
an expired grant alone cannot establish termination.

| Outcome | Supported action |
| --- | --- |
| Valid settled diagnosis and receipt | Commit the exact signed receipt under existing freshness and subject checks; reconcile identical committed receipts. |
| Settled output retained but supervisor interrupted | Reconcile through the original supervisor's durable role document and exact binding, then validate/sign the actual result. |
| Completed uncorroborated result | Signed rejection under EW-11.2. |
| Confirmed terminal runtime failure | Signed termination under EW-11.3. |
| Launch, stop, identity or outcome uncertain | Inspect retained evidence; no replacement. |
| Replacement has itself rejected or terminated | Record its actual outcome; the one-replacement authorization is exhausted. |

Call `terminate({termination})` with a reviewer-signed version 1 envelope
containing kind `termination`, current claim revision, subject, session,
failure, run, actual reviewer, `reason: "runtime-terminated"`,
`completed: false`, `unsigned: true`, `fenced: true`,
`providerStopped: true`, `workspaceRevoked: true`, sanitized stage/code,
original `terminatedAt`, fresh `attestedAt`, and SHA-256
`terminationDigest` and `fenceDigest` binding the retained host proof.
The terminal record preserves the original observation and grant. No budget
or repair counter is consumed. Replaying the identical envelope reconciles
the persisted decision; a conflicting envelope or late diagnosis fails.

Replacement follows the same full fresh observer procedure as EW-11.2, using
`termination` instead of `rejection` in the observation and separate signed
operator grant. The grant names the current termination revision and exact
signed observation digest. A replacement is never automatically launched.
Only one replacement across either recovery pathway is available. A valid
independent diagnosis is the only path to native CI repair accounting.


## Durable launch reconciliation (EW 1.6.0 promotion correction)

A claim and a launch start are separate immutable mission revisions. New
claims retain launch protocol 1 and a pending checkpoint revision. The
original signed grant, observation, session, subject, failure, and run remain
bound from claim publication. A launch ticket is an observer-signed version
1 envelope with `kind: "launch"`, subject, session and pending revision.
The consumer may return this ticket with `launch: true`, but it is not
permission to allocate a workspace or contact a provider.

- `status()` displays `launchState: "unlaunched"` while the positive
  protocol checkpoint exists without a consumed start, and
  `claimCheckpoint` identifies the current ticket revision. A legacy
  claim without the protocol is `legacy-uncertain`; missing historical
  evidence does not prove that it never launched.
- `resumeLaunch({authorization, observation})` requires a fresh
  `resume-launch` operator grant containing the exact current revision,
  subject and existing session, plus a fresh signed observer observation
  of the same complete subject with that session and `claimRevision`.
  It publishes a new pending revision with both signed inputs retained. All
  previous resumption records remain available for integrity validation.
  The original claim and corroboration are preserved. Any earlier launch
  ticket is stale. The observer signs the new ticket; no replacement
  session is created or counted.
- The trusted reviewer supervisor calls `beginLaunch({ticket,start})`.
  The separate reviewer key signs a version 1 envelope with
  `kind: "launch-start"`, exact subject, session, pending revision,
  `ticket` equal to the digest of the signed observer envelope, and
  fresh `at` at or after the pending authorization time. The pending
  authorization must still be fresh and unexpired. Only the winning immutable
  publication returns consumption permission (`launch: true`). The
  mission retains the signed ticket and start envelope and the new
  launch-start revision. No local fence, workspace allocation, process or
  provider call may occur before this publication succeeds. The trusted
  supervisor needs local mission-store publication access; the reviewer
  role itself remains read-only and isolated.
- A published start sets `launchState: "started-or-uncertain"`. A crash
  before publication leaves a provably unlaunched claim; a crash after
  publication, including a lost response before actual provider contact,
  leaves an uncertain launch. Neither absence of a local binding nor
  missing provider telemetry authorizes resumption from this state.
  Inspect the retained host binding, strict runtime evidence and actual
  outcome. Reconciliation of an existing result or confirmed terminal
  evidence uses the original consumed ticket revision; the current EW
  revision must be the matching launch-start checkpoint. Legacy receipts
  retain their original revision rules and legacy tickets cannot start
  with the new supervisor.

A competing resume and begin share the same immutable revision CAS, and
only one can win. All repeated begin requests and stale tickets are fenced.
The same rules apply to replacement claims without consuming another
replacement grant. No resume or start changes review counters or the CI
repair budget. Rejection, termination and valid diagnosis still require
the existing signed outcome proofs; any new-protocol outcome without a
consumed start is rejected. Repair execution remains disabled.
