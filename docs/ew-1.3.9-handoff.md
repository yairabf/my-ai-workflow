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

A temporary copy of the loader with only the three pin values changed loaded all six required functions. The host repository and its pin remain unchanged.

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

The historical host pin references `e1081dde38439c9174d3c1c69ba94f8f286088c0` with pack digest `a1da20410fcc7a3a4ae54c6326b91d108aa5d69d1f77203cc033e68853f7da96`. GitHub could not resolve that commit. Public npm 1.3.7 identifies source `aee46a15e79676894aa95f25a45ed794618cbcba`. EW-01 still needs the original operator pack verified against the historical digest before comparing mixed current and stale brief citations.
