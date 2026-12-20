# EW 1.6.0 diagnosis-only qualification

20 December 2026 · EW-11.1–11.3 and FR-12.1 promotion evidence

## Qualified source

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
