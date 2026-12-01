# Fix: Use a new private package identity

**Type:** Fix
**Status:** verified
**Branch:** fix/use-a-new-private-package-identity

## The problem

The owner's authenticated check confirmed that `@yairabf/ew` is public. The release tooling and install instructions target that identity. The owner selected `@yairabf/ew-private` for feature 9c's private release.

## The fix

Use the new scoped name throughout staging, tarball inspection, installer validation, the visibility check and the release runbook. Keep the `ew` executable, current version, pinned Git setup, source-commit validation, restricted registry settings and owner-only publication procedure. Leave the existing public package and historical records intact.

## Build steps

- [x] Update the package name in the release helpers, installer and runbook. Done when a tarball built from a disposable checkout containing the candidate changes has the new name, expected filename, existing executable and exact source revision, and setup accepts its release metadata in a fresh Git project.
- [x] Exercise the visibility check with fixture owner package lists containing the public old name and an absent, private or public new name. Done when only the selected name controls the outcome, public visibility blocks release, and lack of authenticated evidence still fails closed.

## Verify

Run `bash .github/scripts/engineering-verify` and the pack inspection helper. Exercise the documented setup using the candidate tarball. Registry release acceptance remains a separate operation from this code fix. Before upload, check the new name with the owner's credential. After upload, require GitHub-confirmed private visibility and a fresh authenticated install of the exact version with the reviewed source SHA before marking 9c complete.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1797,"specSha256":"66046788ea0bf36e51b334d90b0add8fb96c3ac8c801f3bab4f2703ec1a8e402","branch":"refs/heads/fix/use-a-new-private-package-identity","head":"90ffafe427acced02b0d285481fb3964c995658f","baseRef":"refs/heads/main","baseCommit":"17d18292409cb712fb0eeb77880e954cbb7aa7c8","sourceTree":"5236d51e7cd0b3c08f0af3469fb45633f3f8e28e","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** 90ffafe427acced02b0d285481fb3964c995658f
**Base commit:** 17d18292409cb712fb0eeb77880e954cbb7aa7c8
**Base ref:** main
**Spec hash:** 66046788ea0bf36e51b334d90b0add8fb96c3ac8c801f3bab4f2703ec1a8e402
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-01T14:48:01.206472+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-01T14:49:09.968162+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, and Git status matched the checkpoint.
- `EW_VERIFY_BASE=17d18292409cb712fb0eeb77880e954cbb7aa7c8 bash .github/scripts/engineering-verify` passed.
- `node --input-type=module` with a local GitHub CLI fixture passed five visibility assertions. Invoking the visibility helper without GH_TOKEN rejected the request.

## Evidence

- Reviewed all six changed files, the staged manifest and its executable mapping, pack assertions, installer metadata validation, owner checks and both runbook commands. The source revision and restricted registry settings remain enforced.
- With the old public name present, the new name alone controlled the result. Absence passed before upload and failed afterward. Private passed afterward. Public and internal failed.
- No changed tests, skipped tests, or additional runtime work were introduced.

## Findings

- None

## Remaining risk

- The repository has no configured test command. The reviewer did not generate tarballs or install files under the evidence-only write restriction. An authenticated registry install and owner-confirmed private visibility remain release acceptance steps.

## Try it now

With the owner’s read-only GH_TOKEN set, run `node engineering-workflows/check-package-visibility.mjs before`. The check passes for an absent or private @yairabf/ew-private package and stops on public, internal, or unconfirmed visibility.
