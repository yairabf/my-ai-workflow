# Engineering Workflows 1.3.9 integration handoff

Use the source archive for the [FlowRail loader at 50fac75](https://github.com/yairabf/FlowRail/blob/50fac75/src/workflow-pack.mjs). Its package name check expects `engineering-workflows`. The public npm archive has a different manifest and fails that check even if its digest is supplied.

## Candidate pin

| Field | Value |
| --- | --- |
| Version | `1.3.9` |
| Source revision | `435bf37cd24f0199708c2a32023785025fe6b184` |
| Source pack SHA-256 using the loader's packDigest | `7e14e1409c340e215728ff71c1de4ff38819e6031932eaa1aa6912357b805769` |
| Public npm package | `@yairabf/engineering-workflows@1.3.9` |
| npm archive integrity | `sha512-JGXcf3v9qDsYovPtTEA1ebEHRdyRoQvcvzJQoNua/NyyhY1IWOngkxXrW4ID/6tD+ExYSxb6yUdeVNYD2W2U0w==` |

From the source repository, use Git Bash or Bash to extract the original bytes. A checkout with Windows line-ending conversion can change the digest.

```bash
set -eo pipefail
pack=$(mktemp -d)
git archive 435bf37cd24f0199708c2a32023785025fe6b184 package.json engineering-workflows | tar -xf - -C "$pack"
echo "$pack"
```

In a separate host checkout with the proposed pin, pass that directory to the loader. Verify before starting a mission.

```bash
node --input-type=module -e 'import {loadPack} from "./src/workflow-pack.mjs"; console.log(Object.keys(await loadPack(process.argv[1])))' "$pack"
```

A temporary copy of the loader with only the three pin values changed loaded all six required functions. At the time of this handoff, the host repository and its pin remained unchanged. FlowRail subsequently added a separately tested 1.3.9 integration branch; host main retains 1.3.7.

## Evidence and replay

The source tree merged in [#49](https://github.com/yairabf/my-ai-workflow/pull/49) passed 313 builder and mission tests including Docker, with zero skips. [OpenCodeReview](https://github.com/yairabf/my-ai-workflow/actions/runs/50108751893) reported zero findings. The [release](https://github.com/yairabf/my-ai-workflow/actions/runs/50110600105) archive matched the registry integrity. The following selection passed on both extracted artifacts, 33 tests each under Node 24 on Linux.

```bash
node --test --test-name-pattern 'EW-|manual writer|legacy manual|advisory ID|Changed manual|admission leaves|Partial updates' engineering-workflows/mission/*.test.mjs
```

Use the [planning and review cases](ew-planning-review.md) and [delivery cases](ew-delivery.md) for the host replay. Read the current revision from mission status before each decision. Keep the artifact IDs returned by that mission. After a lost response, refresh status before resubmitting.

| Additional case at the current revision | Expected state and next action | Retry or changed evidence |
| --- | --- | --- |
| Candidate SHA A names manual writer W | A review by W fails. Supply a distinct Manual reviewer on A. | For a fetched head B, verify the actual writer with Reviewed manual coder before a structured pass. Review B afresh. |
| Repeat advisory ID X with no new details | Preserve the original suggestion and focus. Cite its hashed reference when resolving it. | A partial correction fails. Supply suggestion and focus together. |
| Damaged admission alongside a matching start receipt | Positive private evidence retains private controls. Ambiguous history stops the transition. | Restore trusted records and reload status. An unrelated admission without a matching start cannot establish private history. |
| Deployment status read interrupted after merge | Reconcile the merge receipt and retry the read through recovery. | Verify the same deployment and health identities. A newer rollback blocks completion. Never merge again. |

## Adoption and rollback

Keep the previous runtime and mission store together. Snapshot the store before testing a separate host pin. Start with disposable missions, exercise disconnect, duplicate delivery, stale decisions and service restart on Windows, then compare the resulting artifacts and revisions. Feature 36 stays open pending that evidence.

Keep active missions on their original compatible runtime. If compatibility is uncertain, stop dispatch and preserve the store and receipts. Reconcile external effects before restoring a snapshot. Restore the previous pin only with compatible state. Never replay a merge from an older snapshot.

The historical host pin references `e1081dde38439c9174d3c1c69ba94f8f286088c0` with pack digest `a1da20410fcc7a3a4ae54c6326b91d108aa5d69d1f77203cc033e68853f7da96`. GitHub could not resolve that commit. Public npm 1.3.7 identifies source `aee46a15e79676894aa95f25a45ed794618cbcba`. The remote historical source revision remains unavailable, but the exact historical pack is now verified locally.

## Historical baseline audit · 17 December 2026

The local historical source pack was independently verified against the exact FlowRail SHA-256 pin. The same six cases reproduced rejection of empty investigation findings, missing citations, stale-only citations and empty criteria on both versions; only 1.3.7 accepted mixed current/stale citations. 1.3.9 rejects the mixed case and accepts the valid current-brief plan. The candidate/current source code is identical (the later main commits changed documentation only).

| Artifact handoff | Historical 1.3.7 | Candidate 1.3.9 |
| --- | --- | --- |
| Empty investigation findings | Rejected | Rejected |
| Missing or stale-only brief | Rejected | Rejected |
| Current plus stale brief | Accepted | Rejected |
| Missing acceptance criteria | Rejected | Rejected |
| Current brief and populated criteria | Accepted | Accepted |

The pinned-source comparison ran against disposable EW stores, and the current EW-01 native regression verifies stale plan approval rejection. 33 selected EW tests passed, zero failed/skipped; the exact current `.github/scripts/engineering-verify` script also passed on an isolated Git snapshot of the verified source pack. The archive-based audit is not a live Windows, provider, or production acceptance run. EW-01 can be checked off; Feature 36 stays open. See the [FlowRail A1 comparison](https://github.com/yairabf/FlowRail/blob/04e0ed90fcf323755903d462906d6e76ad7c12a4/docs/ew-1.3.9-integration.md) and [A2 integration](https://github.com/yairabf/FlowRail/blob/04e0ed90fcf323755903d462906d6e76ad7c12a4/docs/ew-1.3.9-a2.md).
