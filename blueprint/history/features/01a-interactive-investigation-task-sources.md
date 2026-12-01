# Feature: Interactive investigation task sources

**From build-plan:** feature 1a
**Build attempt:** 1
**Branch:** feature/investigation-task-sources
**Status:** verified

## Goal

Allow interactive investigation from descriptions, questions, tracker links, keys or a project queue independently of Git hosting.

## In scope

- [x] Initiate saves and reuses a project-owned source, queue and selection preference on first or repeat setup.
- [x] Investigator honors explicit input and extra focus, supports a configured key, and chooses, lists or asks according to the queue result and operator preference.
- [x] Preserve task descriptions, references, criteria and operator focus in the brief for planning. Keep tracker access read-only and preserve the remote builder's existing issue-based assignments.
- [x] Package the shared instructions for each supported adapter. Inspect fresh install and previous-version upgrade with a project configuration present.

## Verification

Run repository Verify. Exercise normal installation, reinstall and upgrade in disposable Git checkouts and validate relative reference paths. Review representative interactive cases including explicit text, link with focus, key, queue matches, inaccessible source and an assigned builder task.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1273,"specSha256":"a61c07a6b42c9741726845bb3d6e64713a884003a914d80f886b40d09ef1f055","branch":"refs/heads/feature/investigation-task-sources","head":"ced335b42be564f261ed36b3ca88e4def45342e6","baseRef":"refs/heads/main","baseCommit":"502aecc2ccdb07e14fa939caaf0c08bd14055842","sourceTree":"d967ad134f9dfecf898c981b4a304d22f1bf919e","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** ced335b42be564f261ed36b3ca88e4def45342e6
**Base commit:** 502aecc2ccdb07e14fa939caaf0c08bd14055842
**Base ref:** main
**Spec hash:** a61c07a6b42c9741726845bb3d6e64713a884003a914d80f886b40d09ef1f055
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-sol
**Requested execution:** automatic
**Requested at:** 2026-12-01T19:42:33.416157+00:00
**Workflow:** regular
**Check required:** no

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-sol
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-01T19:43:57.679817+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `EW_VERIFY_BASE=$(git rev-parse main) bash .github/scripts/engineering-verify`: pass
- `node --test engineering-workflows/builder/drive.test.mjs`: pass (11/11)
- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --short`: pass, exact receipt target, merge base, spec and allowed evidence paths confirmed.
- Installed role-relative Markdown link and task-source byte comparisons: pass.

## Evidence

- Complete base-to-target delta: all 14 changed files, including packaging, readiness, shared skill definitions, templates, documentation and plan records. Followed the adapter wrappers, installer, builder handoff validator and downstream role contracts.
- Instructions prioritize explicit assignments, retain task data and focus, distinguish tracker identity from Git ownership, and constrain tracker interaction to read-only operations. Queue ordering, pagination, ambiguity and unavailable access have explicit handling; no new runtime-intensive mechanism was introduced.
- F-02 repair matches every interactive input and preserves the separate mission contract. The remote builder's handoff validator and tests remain compatible with the brief template.
- Inspected the staged public 1.2.0 manifest and installed disposable target evidence: config preference remained present, revision stamp equals the target SHA, task-source bytes match, and all installed relative links in affected roles resolve in both adapter layouts.

## Findings

- F-02 closed after independent re-review.
- F-01 remains open (P2, existing delivery documentation duplication; nonblocking).
- No new confirmed findings.

## Remaining risk

- Interactive tracker retrieval and selection were reviewed as skill contracts, not exercised against live authenticated tracker accounts or every independent agent harness.
- No mandatory lint, typecheck, browser, security scanner or performance-profiler command is configured; no results claimed for those signals.

## Handoff

Review the full feature delta and recheck the brief-only planner handoff.

## Findings

### 1a/F-02 [P1] closed - Planner brief-only exception omits descriptions and questions

**File:** engineering-workflows/.agents/skills/workflow-plan/SKILL.md:10-16
**Found:** 2026-12-01 by /audit (scope: current; lens: quality)
**Why it matters:** The Investigator explicitly supports a standalone description or open question and hands off the brief as the original task when no mission document exists (workflow-investigate/SKILL.md:12,55-57). The Planner permits using that brief as the original mission only for a queue, link or key, then requires both inputs and asks for a missing input. A plain-text invocation therefore has conflicting instructions at the handoff, although it is a primary supported input.
**Suggested fix:** Apply the brief-only exception to every interactive task with no separate original mission document, including descriptions and questions. Check completeness against the brief and apply two-input consistency checks only when a separate mission exists.
**Resolution:** Reviewed 2026-12-01 at ced335b: the Planner now explicitly accepts the brief as the original mission for every interactive input, including descriptions and open questions, while requiring a separate document only when supplied. The Investigator, brief template, and workflow handoff agree. Builder handoff tests passed.
