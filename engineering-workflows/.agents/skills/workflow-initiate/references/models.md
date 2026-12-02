# Project role models

Use the selected harness's normal provider and authentication interface. Never
read, copy or print credential files. The model settings helper is
`scripts/model-settings.mjs`, relative to this skill.

1. Read `node <helper> show <checkout>`. If choices exist, show all eight and
   offer to keep them or edit individual roles. For invalid saved choices,
   explain the affected role and offer a corrected complete mapping.
2. Select the provider with the operator. Discover exact available IDs from
   the signed-in runtime: Pi and OpenCode: run `node <helper> discover <checkout> <harness> <provider>` (their native model-list commands); Codex app-server `model/list`; Claude Code's interactive model picker. Confirm authentication independently where possible.
   If authentication is needed, use the normal runtime sign-in (Pi `/login`,
   OpenCode `opencode auth login`, Codex `codex login`, Claude Code `/login`)
   and retry discovery. The helper returns authentication-required, unsupported, empty-eligible or available; unexpected discovery failures are errors, not login prompts. For OpenCode, separately verify that the provider is signed in with its native auth UI: a listed provider alone is not authentication evidence.
3. Run `node <helper> propose <checkout> <provider> <exact-available-IDs...>`.
   If enumeration is unsupported, identify that limitation; use
   `node <helper> eligible <checkout> <provider>` and ask the operator to
   explicitly name known eligible models whose availability can be established
   in that runtime. Unknown or premium identifiers are not eligible. A
   successful empty eligible list blocks role dispatch; do not substitute a
   default. Show all eight proposed choices at once. Accept or edit any role
   using only known eligible IDs from that provider.
4. Only after confirmation, pass the complete JSON mapping on standard input to
   `node <helper> save <checkout>`. Cancellation leaves settings unchanged.
   These checkout-local Git metadata settings contain no credentials.

## Before every interactive role launch

For a new or legacy checkout, configure models using the helper above from a
terminal before starting the first billable Initiate role. The setup command
does not require an agent session. On repeat entry, retain the saved settings
or reopen them from the terminal; the Initiate role can also revisit them after
its launch has passed the guard.

Read the saved choice for the next role, including Initiate itself, PR,
Regression, Complete and Implement repairs. Discover availability in the
actual harness and run:

```sh
node <helper> resolve <checkout> <role> <exact-available-model-IDs...>
```

The result provides the requested model and ordered eligible same-provider
candidates. When enumeration is unsupported, omit the available IDs and
explicitly try candidates in that order; a candidate must be confirmed by
the native runtime before role work. Do not retry a role after its work begins
merely because it failed.

Start a fresh role session with the first available candidate explicitly
selected. Use Pi `--provider <provider> --model <model>`; OpenCode
`--model <provider>/<model>`; Codex `--model <model>`; Claude Code
`--model <model>`. Verify the runtime provider and exact selected ID using
its model picker, session metadata or native selector. A flag alone is not
confirmation. If selection cannot be enforced or verified, stop before role
work; do not start on a default or infer an unknown model's eligibility.
Supply the launch identity and session ID to the role along with its handoff.
A fresh repair uses the Implement preference again.

### Role entry guard

Every role must check this procedure before mission work, even on a directly
invoked skill or a reused operator session. Accept the builder's trusted
launcher-reported selection evidence for automated dispatch. Otherwise read
the target checkout's settings and confirm the current harness's exact
provider/model against the resolved candidate and recorded launch identity using
`node <helper> guard <checkout> <role> <current-provider> <current-model> <exact-available-model-IDs...>`.
Omit the available IDs only after establishing that enumeration is unsupported
and the selected candidate was explicitly confirmed. If native selection of
one or more earlier candidates failed before the role started, append
`--failed <exact-failed-ID>...` to the guard command, in the attempted order.
For example, if the catalog lists Sol then Terra and native Sol selection was
rejected, pass both available IDs followed by `--failed gpt-6.2-sol` when
checking the confirmed Terra session. Record the native selection diagnostic
with the handoff; never mark a candidate failed simply to skip it, and never
use this option for failures after role work began. The guard requires the
failed IDs to be the exact ordered prefix of the resolved candidates.
If preferences are missing/invalid, current identity cannot be confirmed, or
the current model is not the verified selected candidate, stop and tell the
operator to configure or relaunch. Do not perform the role in that session.

At handoff, record requested and selected identities, fallback status,
runtime-reported actual model or explicit unavailable status, and session ID.
Never infer actual model identity from a command flag. If no role was started,
report the selection blocker instead of a completed handoff.
