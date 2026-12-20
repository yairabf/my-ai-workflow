# EW 1.4.0 candidate acceptance record

[EW-11.1 / issue #52](https://github.com/yairabf/my-ai-workflow/issues/52) adds a versioned external supervisor contract for admission of a required CI failure against an externally reviewed private candidate and an existing same-repository PR. Version 1.4.0 is a minor version because this is an additive API. The prior package and verified 1.3.9 integration pin remain available. This is an unpublished local source candidate.

## Acceptance evidence

The [contract](../engineering-workflows/mission/external-ci.md) defines separate Ed25519 authorities, a fixed operator-owned store, fresh signed evidence, an admission grant, a diagnosis grant and a signed independent runtime receipt. The external consumer is a simulated FlowRail-shaped supervisor. The fixture creates and commits a real private Git candidate, executes its test and repeats verification from an independently materialized Git object. It uses an offline observed PR and no configured remote or push credentials for the external admission.

| Issue criterion | Offline fixture evidence |
| --- | --- |
| Authenticated read-only admission | A dedicated operator-owned registration, independent keys, native approved plan and passing review, exact PR and candidate identities, EW-confirmed policy and signed required-check observations. |
| Canonical subject and freshness | Rejected incorrect numeric project/repository/issue/mission/PR, revision, plan, base, head, review/review revision, policy, missing or incomplete checks, pending/cancelled/timed-out evidence, changed head/run before commit, forged observer and grant signatures. |
| Durable and fenced execution | Independent processes compete at admission, claim and commit. One launch and one reservation; before/after publication interruption preserves state and stable references, and lost acknowledgement never reauthorizes launch. |
| Independent diagnosis and policy | Product validates concrete focus; missing/invalid focus, invented session, forged reviewer, wrong failure/run/verdict and unsafe role attestations are rejected. Product reserves one run or pauses for configured exhaustion or duplicate run; unrelated successful reruns do not reset the failed-run identity. Infrastructure and Ambiguous do not reserve or consume review correction budget. |
| Diagnosis-only mode | Native transition/continuation, queue eligibility, intake, private role/regression/delivery dispatch, legacy delivery role, publication, merge and planning entry points reject or skip diagnosis-only missions. Observer inspection has no effects. |
| Compatibility | Existing verification-change approval on the exact original review is retained; native delivery histories are explicitly incompatible with external v1 admission. Old package and state are preserved. |

The implementation uses the existing EW delivery-review transition, delivery diagnosis rules, repair focus validator and repair reservations. The trusted-supervisor transport, real host observer and separate reviewer runtime are FlowRail qualification responsibilities. The contract remains blocked for host integration if those guarantees cannot be demonstrated. No product-delivery, Windows or production readiness is asserted.

## Independent review

A separate reviewer inspected the code, trust boundary, canonical evidence and policy handling, durable claims and native dispatch restrictions. Findings about original review/base binding, failed-run deduplication, stale launch observations, native intake, numeric PR IDs, native delivery history and verification-change approval were addressed. The final review of the tightened runtime identity, additional native entry points and process-level races identified no remaining blocking defect in the local supervisor contract. The final offline regression gate passed. Host qualification remains required.

## Final regression results

- Focused external CI fixtures: 10 passed, zero failures.
- Full mission and builder suite: 323 tests, 316 passed, zero failures, 7 environment-gated Docker/host tests skipped.
- Repository `bash .github/scripts/engineering-verify`: exit code 0, including whitespace and JavaScript syntax.
- The digest procedure reproduced the prior 1.3.9 content digest `7e14e1409c340e215728ff71c1de4ff38819e6031932eaa1aa6912357b805769` from its immutable source commit.

## Reproduction

Run these from the EW source root:

```bash
node --test engineering-workflows/mission/external-ci.test.mjs
node --test engineering-workflows/mission/*.test.mjs engineering-workflows/builder/*.test.mjs
bash .github/scripts/engineering-verify
```

The pack is exactly the immutable source commit's `package.json` and `engineering-workflows/` tree. The [contract](../engineering-workflows/mission/external-ci.md#offline-evidence-and-reproducing-the-source-pack) describes the content digest, compatible with the FlowRail loader. Extract with `git archive` to preserve byte identity. Keep the commit and content digest together; use an isolated host qualification checkout. FR-12.1 stays blocked until it consumes and qualifies that candidate. FR-12.2 is a separate authorization scope.
