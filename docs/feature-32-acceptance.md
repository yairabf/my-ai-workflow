# Feature 32 acceptance

Run `bash .github/scripts/engineering-verify` from the repository root. The offline AT-09 fixture uses disposable Git history, registered service ticks and simulated GitHub and role responses. It exercises the approval interface, an intervening main change, a lost squash response, a blocked post-merge run and a verification-only retry. No real GitHub write is required.

## Authorized pilot

1. Use a disposable registered private Pi project with a pinned runner on the Windows Docker builder. Confirm the target account, repository ID, base, blocking project CI, review policy, squash method and full recipe in Initiate. Obtain separate authorization for pilot publication and merge.
2. Submit an existing issue, disconnect the client and reconnect to the same job for the exact plan decision. Arrange an independent authorized change on main after the candidate base is fixed. Retain its SHA and an observable assertion for each change.
3. Inspect mission_status for the PR, reviewed candidate, required CI, delivery receipt and formal regression. For manual approval use approve_merge with the current repository, issue, expectedRevision, head and evidenceId. For automatic approval check the original project grant is still active. Disconnect while the worker proceeds.
4. Reconnect and inspect the merge receipt and completion evidence. Confirm the PR head matches the reviewed candidate, the squash parent contains the independent change and both assertions pass at the resulting commit. Record the recipe revision, measured runtime and environment, all results and cleanup.
5. If verification fails, retain the receipt and diagnose the failure. Use retry_mission with the same job's current revision and exact failureId. Verify only the recorded merge SHA runs again and no second merge request occurs.

Record skipped Docker, Windows and live GitHub exercises as pending. Mark operator-performed handoffs **assisted** and exclude them from autonomous acceptance.

## Private regression evidence

Confirm the recipe in Initiate before running it. Use a Node runtime such as `Node 22` or an exact version. The private runner compares it with the measured version in the isolated image. For each applicable phase, provide the exact command the role can run outside the read-only source tree. Use `none` or `inapplicable` for unused phases. The runner recognizes an isolated or offline checkout, clean checkout readiness and workspace removal directly.

Run environment setup, dependencies, build, readiness and fixtures before the requirement commands. Run any role cleanup command afterward. Each requirement must exit successfully and produce the expected line after trimming, or specify `exit 0` for a command that asserts its own outcome. Unverifiable instructions block a pass. The runner checks literal observations in memory and retains digests, requirement positions, exit statuses and cleanup results. The artifact is the tested source SHA. The pack digest identifies its transport.
