# Project delivery settings

During interactive setup, display existing settings and run the installed helper from the original target checkout:

```sh
node .agents/skills/workflow-initiate/scripts/delivery-settings.mjs show "$PWD"
node .agents/skills/workflow-initiate/scripts/delivery-settings.mjs discover "$PWD"
node .agents/skills/workflow-initiate/scripts/delivery-settings.mjs inspect "$PWD" origin main
```

Substitute the confirmed remote and base branch. Choose the push destination independently of the ticket source. Show all candidates and ask when several exist. Never print raw remote URLs. An unknown or missing destination needs operator input; unsupported hosts use manual delivery.

For GitHub, show the detected login and repository access. Ask whether to reuse it, switch with `gh auth switch --hostname github.com`, sign in with `gh auth login --hostname github.com`, or skip. Let the operator authenticate directly with the CLI. Repeat read-only inspection before saving. For an existing MCP connection or skill, inspect its available capabilities and account identity with read-only calls; record the connection as `mcp` or `skill` with its nonsecret identifier or installed path in `connectionRef`. Use manual delivery if the installed automation cannot use that connection. Write access inferred from permissions does not guarantee a protected branch can merge.

Ask whether CI is blocking. If required check discovery is unavailable, offer repairing access, supplying confirmed check names, or explicitly choosing non-blocking CI. Review the project's documented verification jobs as well as branch rules. Preserve actual check results.

Ask whether to cap automatic CI repairs. Preserve any confirmed `ci.repairLimit` when resaving. Use a nonnegative integer, with zero requiring operator approval before any automatic CI repair. Omit it for no additional CI ceiling.

OpenCodeReview is an optional AI review of a PR diff, supplementing independent review. Ask whether to skip, report advisory findings, or require it to resolve before delivery. On GitHub, use the pinned Engineering Workflows Actions workflow. Inspect the repository workflow list and existing configuration first, using `gh workflow list --repo OWNER/REPO`, `gh secret list --repo OWNER/REPO` and `gh variable list --repo OWNER/REPO --json name`. Reuse a verified existing integration. Create a token in the chosen model provider's account using the provider's inference-only permissions where available. In GitHub repository Settings > Secrets and variables > Actions, add the provider endpoint and token as repository secrets `OCR_LLM_URL` and `OCR_LLM_AUTH_TOKEN`. Add variables `OCR_LLM_MODEL` and `OCR_LLM_PROTOCOL` (openai, openai-responses or anthropic as supported by the selected provider). Set `EW_OCR` to `enabled` to activate the optional job; set it to `disabled` to deactivate it. Use repository secret and variable name listings to verify configuration presence without reading values; a real run verifies the model connection. Explain provider costs and that the review sends PR changes to the selected provider before enabling. If the operator declines or later skips the integration, guide them to set `EW_OCR` to `disabled` if the shipped workflow is installed. Confirm that change only when authorized. For other installations follow their documented disable procedure. Skipping the workflow gate does not change required checks enforced by the host.

Ask whether completion requires deployment evidence. Preserve the current completion policy when updating other choices. For merge-only use `"completion":{"mode":"merge-only"}`. For deployment verification use the private supervisor and confirm the environment, exact check name and numeric GitHub App ID. Add this top-level field to the save payload:

```json
{"completion":{"mode":"deployment-required","environment":"production","healthCheck":"Probe","appId":12345}}
```

Confirm the trusted app consumes the successful deployment status for this environment, probes that deployed service and creates a check run on the deployment SHA with `external_id` equal to `deployment:<deployment.id>:status:<deployment_status.id>`. For example, deployment 8 and status 10 require `deployment:8:status:10`. A generic check cannot establish that binding. If the app cannot supply it, pause setup and ask the operator how to proceed. Never silently downgrade an existing policy.

Only save operator-confirmed choices. Pass JSON on stdin to `delivery-settings.mjs save "$PWD"`, for example:

```json
{"remote":"origin","host":"github.com","repository":"example/demo","account":"alice","connection":"cli","base":"main","ci":{"mode":"blocking","checks":["Verify"],"repairLimit":2},"review":"skip"}
```

Use `connection: "manual"` for skipped or unsupported automation and `account: null` when no account is confirmed. For remote builder projects, use `builder-plan.mjs delivery-show OWNER/REPO ISSUE` or `builder-plan.mjs delivery-save OWNER/REPO ISSUE choices.json` to inspect or save the confirmed settings in the trusted checkout. The settings live in checkout-local Git metadata. Do not store tokens or credentials. Reopen Initiate to change choices, and repeat inspection when the destination or account differs. Existing projects without saved choices retain their existing workflow until configured.

Blocking review requires the shipped workflow's head- and run-bound completion comment linking to the actual posted summary. Upgrade an older integration before choosing blocking review. Advisory mode collects available summaries and unresolved PR review comments; unavailable review evidence is reported without blocking.
