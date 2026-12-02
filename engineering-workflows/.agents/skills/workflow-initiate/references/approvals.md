# Project approval choices

During first interactive Initiate, and whenever the operator reopens Initiate
for a ready project, display the saved choices and ask independently:

- May a scoped, unambiguous plan with observable acceptance criteria and
  verification steps be approved without asking you again?
- May a passing, independently reviewed PR with current required CI and
  resolved delivery findings be merged without asking you again?

A missing choice is No. Never infer Yes from a ticket or a role handoff.
Before starting a mission, use the operator's trusted state directory outside
the target checkout and workflow pack:

```sh
node engineering-workflows/mission-controller.mjs --state STATE approvals-show OWNER/REPO ISSUE
node engineering-workflows/mission-controller.mjs --state STATE approvals-save OWNER/REPO ISSUE choices.json
```

For the remote builder use `builder-plan.mjs approvals-show OWNER/REPO ISSUE`
and `builder-plan.mjs approvals-save OWNER/REPO ISSUE choices.json`.
The JSON contains exactly two booleans, for example
`{"plan":false,"merge":false}`. Save only the operator's confirmed choices.
Do not store grants in candidate checkout files. In unattended readiness,
reuse existing settings; absent choices require human decisions.
A new grant applies only to subsequent missions. Revocation applies to
existing missions, even if the choice is subsequently turned back on.
Invalid settings require operator repair; they never authorize a gate.

Remote approval changes use the project approval lock, not the long-running mission lock. You may revoke a grant during a running role before its next gated action. A gate already executing under its approval lock must finish before a concurrent settings write can succeed.

Remote choices are stored by the resolved GitHub repository ID, not its reusable owner/name. The builder captures that ID when creating a mission and verifies it at automatic gates. Legacy or offline submissions without a verified ID cannot inherit remote advance permissions; the standalone local controller retains its own name-scoped settings.
