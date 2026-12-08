# Engineering Workflows

## Public npm installation

To install the public npm package, run
`npx @yairabf/engineering-workflows setup` from the root of any local Git
checkout, including a private project. Installation uses public sources and
requires Git, Node.js 22+, npm, and Python 3. Have Graphify on PATH or supply
uv or pipx so setup can install it. Open a fresh agent session after setup.

The public release version lives in the root `package.json`. Increase it in PRs
that change packaged contents. The **Public package version** PR check enforces
this rule. Configure it as a required check on main to block merges on failure.

After a push to main, **Public npm release** compares the version with npm's
`latest`. For a newer version it runs Verify, checks the tarball and publishes
it as `latest`. The workflow can also be dispatched on main to retry a release.
In the npm package settings, authorize GitHub Actions for owner `yairabf`,
repository `my-ai-workflow`, workflow `public-package-release.yml` and allow
direct publishing. The release job authenticates through OIDC.

The existing upgrade
command requires Git access to the workflow source repository.

## Private package release

GitHub confirmed private visibility for `@yairabf/ew-private@1.0.0`. The owner
verified an authenticated install in a fresh Git project from source commit
`25c83dd01350d4cc644d6a7471217c23225a7681`. Codex and OpenCode reported ready.

With npm authenticated to GitHub Packages for the `@yairabf` scope, run
`npx @yairabf/ew-private@1.0.0 setup` in the target Git project.
The original `@yairabf/ew` package is public.

### Publish as the package owner

Use Git, a current GitHub CLI, Node.js 22 or newer, and npm 12 or newer.
Start from a clean checkout of the reviewed `main` at
`yairabf/my-ai-workflow`. Supply `GH_TOKEN` in the environment with a
classic personal access token owned by `yairabf` with `read:packages`
and `write:packages`. The release uses the personal namespace and an
unlinked manifest so GitHub applies its private default on creation.

[GitHub npm registry authentication and visibility](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)

Run the read-only check first from the repository root.

```sh
node engineering-workflows/check-package-visibility.mjs before
```

Proceed only if GitHub confirms the package is private or confirms it
is absent from the authenticated owner's package list. On any other
visibility, access failure, or unclear response, stop. If GitHub rejects
the intended version, stop for an owner decision on package recovery or
versioning. If resuming verification of an already published private
version, skip publishing and check the pinned version and source SHA
below.

To publish the reviewed revision, run this block in Bash from the
repository root. It stages and inspects a tarball from committed files,
then repeats the visibility check immediately before upload.

```bash
(
  set -euo pipefail
  test "$(git branch --show-current)" = main
  test -z "$(git status --porcelain)"
  source_sha=$(git rev-parse HEAD)
  test "$(git ls-remote https://github.com/yairabf/my-ai-workflow.git refs/heads/main)" = "$(printf '%s\trefs/heads/main' "$source_sha")"
  repo_root=$(pwd)
  release_dir=$(mktemp -d)
  trap 'rm -rf -- "$release_dir"' EXIT
  archive=$(bash .github/scripts/pack-engineering-workflows "$release_dir")
  cd "$release_dir"
  cat > npmrc <<'EOF'
@yairabf:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GH_TOKEN}
EOF
  export NPM_CONFIG_USERCONFIG="$release_dir/npmrc"
  node "$repo_root/engineering-workflows/check-package-visibility.mjs" before
  npm publish "$archive" --ignore-scripts --access restricted --registry https://npm.pkg.github.com
  node "$repo_root/engineering-workflows/check-package-visibility.mjs" after
)
```

### Verify the private release

Set `GH_TOKEN` to an owner classic token with `read:packages`. The publishing token also works.
Run the block from the checkout of the published source commit. Set
`version` to the exact version under verification. The smoke check uses
a fresh npm cache and a fresh Git project. npm fetches the pinned
package with the token, then setup runs from that cache with the token
and npm authentication removed.

```bash
(
  set -euo pipefail
  version=1.0.0
  source_sha=$(git rev-parse HEAD)
  node engineering-workflows/check-package-visibility.mjs after
  smoke_dir=$(mktemp -d)
  trap 'rm -rf -- "$smoke_dir"' EXIT
  cat > "$smoke_dir/npmrc" <<'EOF'
@yairabf:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GH_TOKEN}
EOF
  export NPM_CONFIG_USERCONFIG="$smoke_dir/npmrc"
  export NPM_CONFIG_CACHE="$smoke_dir/npm-cache"
  git init --quiet "$smoke_dir/target"
  cd "$smoke_dir/target"
  npm exec --yes --ignore-scripts --package="@yairabf/ew-private@$version" -- true
  unset GH_TOKEN
  printf '%s\n' '@yairabf:registry=https://npm.pkg.github.com' > "$NPM_CONFIG_USERCONFIG"
  npx --offline --yes "@yairabf/ew-private@$version" setup
  test "$(cat .engineering-workflows/revision.txt)" = "$source_sha"
  for role in workflow-initiate workflow-investigate workflow-plan workflow-implement workflow-review; do
    test -f ".agents/skills/$role/SKILL.md"
    test -f ".claude/skills/$role/SKILL.md"
  done
  test -f .agents/skills/workflow-investigate/references/investigation-brief.md
  for skill in graphify grill-me grilling thermo-nuclear-code-quality-review design-taste-frontend impeccable ui-ux-pro-max; do
    if [[ "$skill" == impeccable && ! -f ".agents/skills/$skill/SKILL.md" ]]; then
      # This per-harness skill can be reused from the Codex catalog. Fresh setup
      # records Codex only after checking every required definition and resource.
      node .agents/skills/workflow-initiate/scripts/marker.mjs show "$PWD" |
        node -e 'const m=JSON.parse(require("node:fs").readFileSync(0,"utf8")); process.exit(m.verifiedHarnesses?.includes("codex") ? 0 : 1)'
    else
      test -f ".agents/skills/$skill/SKILL.md"
    fi
  done
  test ! -e package.json
  test ! -e package-lock.json
  test -z "$(git ls-files)"
  printf 'Verified private @yairabf/ew-private@%s from %s\n' "$version" "$source_sha"
)
```

Record the version, source SHA, private visibility, and smoke check result for each release.

## Start an interactive investigation

In a prepared checkout, follow the [role pre-launch model procedure](.agents/skills/workflow-initiate/references/models.md#before-every-interactive-role-launch) before invoking `$workflow-investigate Why do imports take 30 seconds?`, give it a ticket URL with optional focus, or use a tracker key such as `$workflow-investigate PAY-123`. To choose a default for an empty invocation, run `$workflow-initiate` and identify the tracker queue or choose “ask each time”. A GitHub-hosted checkout can use a Trello or Jira queue. Initiate saves the choice in `engineering-workflows.config.md` at the project root. Task lookup uses the operator's available read access. The remote builder CLI continues to take a GitHub repository and issue number.

## GitHub CI

The setup command installs `.github/workflows/engineering-workflows.yml`
alongside the skills. Commit and push it to the target repository's default
branch if authorized. Configure OpenCodeReview through Initiate, then set
`EW_OCR` to `enabled` for automatic review of eligible ready PRs. Draft, fork,
and Dependabot PRs skip OpenCodeReview. Existing installations with the
model variable configured remain active unless explicitly disabled.

In the target repository's GitHub Actions settings, add the
`OCR_LLM_URL` and `OCR_LLM_AUTH_TOKEN` secrets for the approved model
endpoint. Set the `OCR_LLM_MODEL` variable and set `OCR_LLM_PROTOCOL` to
`openai`, `openai-responses`, or `anthropic` as appropriate for the endpoint.
The provider receives code as review context. An eligible run with missing
settings fails with a configuration message. Find completed reviews on the PR
and in the review job summary.

If the project already runs its verification checks for PRs, use that check.
To enable the installed workflow's Verify job, create
`.github/scripts/engineering-verify` in the target repository. Put any
runner setup and the project's normal Verify command in that Bash recipe,
document the local invocation from the project root, and set the Actions
variable `EW_VERIFY` to `enabled`. CI supplies the PR base commit as
`EW_VERIFY_BASE` for recipes that check the change range. With the variable
unset, the job is skipped and labeled as needing setup or project-owned CI.
When enabling merge protection, select the actual Verify check under GitHub's
required status checks after the job has reported its first result.

## GitHub commit-pinned setup

Run setup from the root of the Git project you want to prepare. Replace
`<commit>` with the full commit SHA of a published revision that includes this
installer. Use Git, Node.js 22 or newer, npm 12 or newer, Python 3, and your
existing SSH access to the GitHub repository. If Graphify is missing, setup can
install its CLI with `uv` or `pipx`.

```sh
npx --yes --allow-git=root --package='git+ssh://git@github.com/yairabf/my-ai-workflow.git#<commit>' -- engineering-workflows setup
```

Setup registers `workflow-initiate`, `workflow-investigate`, `workflow-plan`, `workflow-implement`, `workflow-review`, `workflow-pr`, and `workflow-complete` and prepares
Graphify, Grill Me, thermonuclear code quality review, Taste, Impeccable, and UI UX
Pro Max for Pi, OpenCode, Claude Code, and Codex. It stores the source commit
in `.engineering-workflows/revision.txt`. The npm Git flag applies only to
this invocation.

- **Ready.** The harness passed discovery and runtime checks. Start the
  Investigator in a fresh read-only session.
- **Pending.** Setup prepared registrations, but the harness is unavailable or
  a check needs its first interactive session. Use `workflow-initiate` to confirm
  discovery and any reported runtime check when the harness is available.
- **Repair needed.** Address the reported skill, runtime, or path. Rerun the
  same pinned command if installation failed, or repeat the readiness check
  if a previously ready harness failed its quick check.

Repeating installation from the same revision reuses matching files. If an
installed path differs, the installer names that path and exits. Resolve the
conflict before rerunning. The installer leaves existing project instructions,
agent configuration, and the Git index in place.

The original role-only installer is available from a clean workflow-pack
checkout with `node engineering-workflows/install.mjs /absolute/path/to/target-repository`.

## Upgrade to another pinned revision

From the target project's Git root, run the command with the full commit SHA
of the desired revision. Git access to the pack source is needed to read the
currently installed revision for comparison.

```sh
npx --yes --allow-git=root --package='git+ssh://git@github.com/yairabf/my-ai-workflow.git#<new-commit>' -- engineering-workflows upgrade
```

Upgrade updates the roles under `.agents/skills/` and `.claude/skills/`, the
bundled sources under `.engineering-workflows/prerequisites/`, and the
Engineering Workflows CI file if present. It preserves edits to files
unchanged upstream and leaves separately installed prerequisites alone.

If the upgrade reports conflicting paths, it has made no changes. Save any
local edits you want to carry forward, resolve the listed files against the
old or new revision, and retry with the same pin. After success, reapply any
saved edits you still need. The recorded pin changes only after the upgrade
has applied the file updates. Running upgrade with the installed pin again
reports that it is already installed.

If the process was forcibly interrupted and left an empty
`.engineering-workflows/.upgrade-lock` directory, confirm the previous
upgrade process has exited, remove that empty directory, and retry with the
same pin.

## Load the skills in your harness

Open the prepared target checkout in the harness that will run the mission.

| Harness | Find and load project skills |
| --- | --- |
| Pi | In a fresh Pi terminal session, use `/skill:` completion and check the startup resources. Invoke a role by name, for example `/skill:workflow-initiate`. The shared roles live under `.agents/skills/`. For Agent Canvas, follow the pilot discovery steps below. |
| OpenCode | Run `opencode debug skill` from the target root. Check that the mission agent can load the definitions under `.agents/skills/`, then name the role in the session and ask the agent to load it. |
| Claude Code | In a fresh session, use slash-command completion to find the roles registered under `.claude/skills/`. Invoke the role, for example `/workflow-initiate`. |
| Codex | In a fresh session, use `/skills` to check that the roles under `.agents/skills/` are enabled. Invoke a role by name, for example `$workflow-initiate`. |

Use the [preparation checklist](.agents/skills/workflow-initiate/references/preparation.md)
for prerequisite locations, including harness-specific Impeccable builds, and
the [readiness reference](.agents/skills/workflow-initiate/references/readiness.md)
for discovery, loading, and runtime checks. If the harness is unavailable,
leave its readiness pending until you can run those checks in that harness.
If a recorded harness fails its quick check, repair the reported prerequisite
before starting the Investigator.

Once the selected harness is ready, start `workflow-investigate` in a fresh
read-only session. Then start `workflow-plan` in another fresh session with
the mission and the returned brief. Follow the [sample mission and Pi pilot](workflows/development.md#first-pi-pilot)
for the inputs, expected outputs, and approval handoff. Once approved, give the
saved plan or its task attachment to `workflow-implement` in a fresh session
with access to create a dedicated branch and worktree. Save the returned
implementation handoff beside the plan. Start `workflow-review` in a fresh
read-only session for the exact candidate and save its Markdown verdict beside
the mission. Use the [review and repair loop](workflows/development.md#review-and-repair-loop) to record each revised commit, route a pass to delivery, or escalate two unsuccessful repairs. For the pilot, follow the [review walkthrough](workflows/development.md#review-the-pilot-candidate).

For a completed example of a reviewer finding a missing requirement, follow the [end-to-end pilot run](workflows/development.md#end-to-end-pilot-run) from manual intake through GitHub CI.

## Choose per-role models

Before the first role session in Pi, OpenCode, Claude Code or Codex, configure role models from the terminal using the shared helper below; then launch Initiate with the saved eligible choice. Before every later role or repair, follow the [pre-launch model procedure](.agents/skills/workflow-initiate/references/models.md#before-every-interactive-role-launch). Use the selected runtime's
normal sign-in and model discovery, then review the eight proposed model choices
together. You can change a role or reopen the saved selection by invoking
Initiate again. Only classified non-premium exact model IDs are eligible.
The checkout-local Git metadata stores the confirmed choices, not credentials.
See the [role model settings](.agents/skills/workflow-initiate/references/models.md)
for the exact helper and runtime selection instructions.

For a remote builder, model discovery must happen on the actual signed-in Pi
reader (for example, `docker exec -it ew-pilot-reader pi --list-models`). Confirm
the provider and use the local settings helper to generate and edit a complete
choices JSON. Save it to the builder project with:

```sh
node engineering-workflows/builder-plan.mjs models-show OWNER/REPO ISSUE_NUMBER
node engineering-workflows/builder-plan.mjs models-save OWNER/REPO ISSUE_NUMBER choices.json
```

This opens or reuses the remote project checkout; choices are shared by its
tickets. Configure models before the first plan/run; an existing checkout with
no choices requires this setup too. A fallback never overwrites the saved
choice. A blocked dispatch can resume after correcting choices or sign-in.
The builder writes requested, selected, fallback and runtime-reported actual
model evidence (or unavailable) alongside session IDs in its handoff receipts.

## Choose plan and merge permissions

During Initiate, choose independently whether a scoped and unambiguous plan
can proceed without another human approval, and whether a passing reviewed
PR can be merged without another human merge decision. Both default to No.
See the [approval settings reference](.agents/skills/workflow-initiate/references/approvals.md)
for local mission-controller and remote builder commands. Reopen Initiate
to inspect or change these settings. A new grant applies only to new
missions; turning a grant off invalidates it for existing missions, even if
turned on again. Ticket and role content cannot authorize a gate.

The four combinations leave both gates human-controlled, automate plan only,
automate merge only, or automate both. All retain independent review, exact
head and CI checks, normal host protections and the repair budget. The
standalone `plan` preview has no mission approval transition; use `run`
for a bound mission and advance plan approval.

## Plan a GitHub ticket on the builder

The pack CLI exposes `engineering-workflows plan OWNER/REPO ISSUE_NUMBER` and
`engineering-workflows get OWNER/REPO ISSUE_NUMBER` in revisions that include
the builder commands. From this pack checkout, use the equivalent commands below.
Use Node.js 22 or later and point the Docker CLI at the configured Windows builder
using its active context or `DOCKER_HOST=ssh://user@builder`.

```sh
node engineering-workflows/builder-plan.mjs plan OWNER/REPO ISSUE_NUMBER
node engineering-workflows/builder-plan.mjs get OWNER/REPO ISSUE_NUMBER
```

`plan` opens or reuses the checkout, checks readiness, and prints the pending Markdown
plan. The operator can invoke it directly or from a harness with shell access.
`get` retrieves the last completed plan for that repository and issue. A failed
rerun leaves the previous plan available. See the [builder pilot](workflows/development.md#remote-ticket-planning)
for first-use requirements and the project-switching check.

## Track a mission locally

Use the [mission controller](mission/README.md) to save a GitHub ticket, see the
next role and its input files, and record handoffs through plan approval,
independent review, repair, and GitHub delivery. Run each role in the appropriate
session and submit its output from the local CLI. Use the same state directory
to resume after a restart or look up a previous ticket.

For a full implementation ticket on the Windows builder, use the
[mission execution adapter](mission/README.md#run-a-ticket-on-the-builder).

### Configure delivery for a project

Interactive Initiate confirms the delivery host, remote, account and CI policy
separately from ticket intake. Reopen Initiate to change those choices. Use
the [delivery settings instructions](.agents/skills/workflow-initiate/references/delivery.md)
for guided account setup and optional OpenCodeReview. The settings live in the
original checkout's Git metadata and contain only connection identifiers.
When an automated operation is unavailable, deliver the reviewed commit using
the reported manual handoff. A non-blocking CI policy still reports the
observed check status, and all host merge protections remain in force.

### Regression recipe for this repository

Use Node.js 22 or newer in a clean detached candidate checkout. No application
build, dependency installation, database or server is required. Record the
candidate SHA as the source artifact and record the actual runtime. Run these
requirements verbatim from the checkout:

- `bash .github/scripts/engineering-verify` (exit zero, no diagnostics).
- `node --test engineering-workflows/builder/*.test.mjs engineering-workflows/mission/*.test.mjs engineering-workflows/.agents/skills/workflow-initiate/scripts/*.test.mjs` (all tests pass, including mission progression and regression role installation).

The controller demonstration installs the pack into a disposable Git fixture
and checks both `.agents/skills/workflow-regression/SKILL.md` and
`.claude/skills/workflow-regression/SKILL.md`. For live Pi discovery, run normal
Initiate preparation on a disposable target with the candidate pack installed;
its catalog check must include `workflow-regression`. Keep fixtures outside
the source checkout. Remove only run-owned fixtures; the builder measures
outer workspace cleanup after the role returns. No CI reuse is assumed.
