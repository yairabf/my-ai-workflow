# Milestone C · Delivery handoff for Features 47–50

Use the registered private supervisor for automated diagnosis and deployment-aware completion. The offline fixtures use synthetic GitHub responses and disposable Git repositories. They never deploy or merge a live PR.

## Configure the project

Keep the existing delivery settings. To cap automatic CI corrections, add `repairLimit` inside `ci`. The value is a nonnegative integer. Zero requires a human decision. Omitting the field leaves the existing shared two-repair limit in effect. A higher cap cannot increase that limit.

By default, completion verifies the squash tree and reruns regression. Projects can specify `"completion": {"mode":"merge-only"}` for the same behavior. To require a deployed service, add this top-level field to the delivery settings, replacing the illustrative values with the project's actual environment, health check name and trusted GitHub App ID.

```json
{
  "completion": {
    "mode": "deployment-required",
    "environment": "production",
    "healthCheck": "Probe /ready",
    "appId": 12345
  }
}
```

The trusted app must set the check run `external_id` to `deployment:<deployment ID>:status:<successful status ID>` using GitHub numeric IDs. Create the check in response to the successful status. Equal timestamps are accepted at GitHub’s one-second precision because the external ID binds the exact status. Earlier timestamps are rejected. A deployment retry reuses validated passing regression evidence for the same merge receipt, recipe and execution settings.

Save the full settings through Initiate and confirm delivery again before resuming. The registered GitHub account needs read access to deployments and check runs. The legacy builder refuses deployment-required merges. The supervisor observes evidence and never launches a deployment.

The merge intent records the policy. After tree verification and regression, the latest deployment for the environment must target the squash SHA and have a successful latest status. The configured app must report a single successful check on that SHA that started after deployment succeeded. The supervisor rechecks the deployment before recording the check and deployment IDs. An unavailable GitHub service follows normal external-read recovery. Missing or unhealthy evidence leaves the mission merged with completion pending. Resolve the failed deployment or check and retry verification with the current failure ID. Keep the original merge receipt.

## Offline cases

Run from the repository root.

```sh
node --test --test-name-pattern 'EW-1[1-4]' engineering-workflows/mission/{review-policy,concurrent-missions,private-delivery}.test.mjs
```

| Feature | Input and identity | Expected result and next action | Repeated or changed evidence |
| --- | --- | --- | --- |
| EW-11 | Failed Verify on the candidate SHA, failure ID and run digest | Product requires a reviewed source location. Infrastructure returns to delivery. Ambiguous waits for evidence. | A stale run cannot authorize edits. |
| EW-12 | One reserved run at a cap of one | Inspect repair.ciRepairRounds and repair.remainingCiAttempts. Exhaustion pauses for an operator. | A refresh reuses the reservation and checks the latest ceiling. Review counters stay unchanged. |
| EW-13 | Reviewed green heads on synthetic revisions 1 and 2 | Refresh the destination under the merge guard. Use an active project grant or approve the exact revision, SHA and evidence ID. | A head change or a revoked grant stops the write. |
| EW-14 | Confirmed merge receipt and a failing health check on the merged SHA | Report merged_deployment_blocked. Retry verification using the current revision and failure ID. | A successful retry completes with one merge request total. A changed deployment invalidates the observation. |

The service returns the current mission revision. Use that revision for decisions and refresh it after every transition. Live host and Windows qualification remain separate.
