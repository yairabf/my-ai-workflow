# Feature: MCP mission interface

**From build-plan:** feature 12
**Build attempt:** 1
**Branch:** feature/mcp-mission-interface
**Status:** verified

## Goal

A trusted MCP client on the builder can submit a GitHub ticket with mission instructions and query its progress. The operator starts execution separately with the existing builder run command and approves plans through the existing workflow.

## In scope

- A client-launched Node stdio server configured at startup with the builder's private mission-state directory.
- Two discoverable tools, `submit_mission` and `mission_status`, backed by the controller's revision history.
- A documented launch configuration and a local client exercise using disposable state.

## Out of scope

Remote HTTP access, bot and issue-tracker integrations, role execution or approval through MCP, and general artifact browsing.

## Build loop

Review the whole feature after the ordered steps. Checkpoint commits are disabled. Run the focused checks as each step lands. Use `/complete` for the final feature commit.

## Build steps

- [x] Share the controller's submission and ticket lookup operations with an in-process caller. Keep validation, normalization, revision checks and atomic publication in one place. Done when the existing controller tests pass and a focused test shows that an inline submission and an equivalent CLI retry resolve to one saved revision.
- [x] Expose submission through a stdio MCP entry point. Bind the state location at launch and advertise the input schema. Done when a client can initialize, discover the tool, submit and retry after reconnecting, and the controller CLI observes exactly one mission at preparation. Exercise two competing writers and verify only one distinct request wins.
- [x] Expose status using one saved revision per lookup. Reuse the controller's next-action rules, including historical records and delivery outcomes. Done when a client can read current and ticket-specific status, see the matching pending plan and recorded PR when applicable, and receive the documented errors for empty state, unknown tickets and invalid selectors.
- [x] Document and exercise the client-to-builder handoff. Done when a client launched using the documented configuration can call both tools, the builder's separate run path can continue the submitted ticket with its original instructions, and repository Verify passes.

- [x] Repair F-01 by checking MCP method parameters before dispatch. Done when malformed cursor and tool argument types return JSON-RPC invalid params and invalid mission fields still produce tool errors.

## Files / areas

- Reuse ticket identity from `engineering-workflows/builder-project.mjs`, submission and lookup from `engineering-workflows/mission-controller.mjs`, and state, transitions and status under `engineering-workflows/mission/`.
- Place the server entry point under the packaged `engineering-workflows/` directory. Document its Node invocation and state argument in `engineering-workflows/mission/README.md`.
- Check builder preparation and resume in `engineering-workflows/builder/stage.mjs` and mission selection in `engineering-workflows/builder/mission-role.mjs`. Exercise compatibility with their existing state directory and ticket checks.

## Data / contracts

- `submit_mission({repository, issue, markdown, expectedRevision?})` returns `{revision}`, the original positive integer acceptance revision. Repository is an owner/repo string canonicalized by the existing validator. Issue is a positive safe integer. Markdown is a nonblank UTF-8 text string, normalized for CRLF like CLI input. Preserve the supplied content and canonical issue URL through the existing mission artifact format.
- An omitted expected revision means zero, matching initial CLI submission. For a subsequent mission, supply the latest delivered revision observed via current status. An identical normalized request against its original expected revision returns its acceptance revision even after later progress. A different stale request or a second active mission fails without advancing state. Reuse existing history across restarts and CLI/MCP callers.
- `mission_status({})` selects current state. `mission_status({repository, issue})` selects the latest saved revision for that ticket. Require both selector fields together. Return `{repository, issue, revision, stage, nextAction, pendingPlan, prUrl}`. Use the stored stage and the controller's current or historical next action. Return the saved pending Markdown as a string during approval and the latest recorded PR URL whenever available. Use JSON null for absent optional results.
- Publish JSON tool results with a text representation for text-only clients. Report domain errors as MCP tool errors with a stable code and readable message. Distinguish invalid input, missing mission, stale revision, active mission and internal failure. Follow MCP protocol error handling for malformed protocol requests. Reserve stdout for protocol traffic.
- The launching OS user grants access to one private store. Tool arguments accept mission data and ticket selectors only. Resolve the pending plan from the selected revision's own stored reference. Treat Markdown as text throughout. Omit local paths, credentials, stacks and unrelated handoffs from diagnostics and status metadata. Status reads must leave state untouched.

## Testing

Run `node --test engineering-workflows/mission/mission-controller.test.mjs`, focused Node tests for the two tools, and `bash .github/scripts/engineering-verify`. Exercise the actual stdio process with a compatible MCP client. Cover restart, concurrent submission, invalid Markdown, partial selectors, missing state, access or read failure, plan replacement and approval, delivery, and lookup of an older ticket after another starts. Check that submission alone leaves the mission at preparation. Use disposable builder state and fixture handoffs for the separate run check.

## Notes for the AI

The builder reads `mission-state` under its configured root. Point the server there for the run check. Preserve existing CLI output and persisted history. Read status directly from the store and shared status logic. The builder packet path can perform recovery and is unsuitable for a read-only query.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":6297,"specSha256":"0e79a4643da596500bbc8c056c9fc32166f77edca9fc4f8bc75044672eacad5a","branch":"refs/heads/feature/mcp-mission-interface","head":"98398426af25256269e4e037d38693cf87990357","baseRef":"refs/heads/main","baseCommit":"ee0bbe9e07b2a5059c53d760eb439b937570e167","sourceTree":"899e2a0e28df6db04586cceb6fa959d157c47221","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12/F-01 [P1] closed - Malformed MCP method parameters receive successful JSON-RPC responses

**File:** engineering-workflows/mission-mcp.mjs:41
**Found:** 2026-12-01 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The spec requires protocol errors for malformed protocol requests. A freshly initialized stdio client sent a numeric tools/list cursor and received the complete tool list. A tools/call request with an array as its arguments received a JSON-RPC result containing a domain error. Both violate the MCP method parameter types before tool-domain validation begins. The current test also expects a null arguments value to reach the tool.
**Suggested fix:** Validate the supported methods' MCP parameter shapes at dispatch. Return JSON-RPC invalid params for malformed envelopes, and retain tool errors for invalid mission fields inside an arguments object. Add stdio assertions for both cases.
**Resolution:** Validated cursor, tool name and argument types at dispatch. All 11 focused tests passed, including the new malformed-request assertions. Independent review confirmed both malformed shapes are rejected before tool dispatch and invalid mission fields still receive tool errors.

## Independent review

**Status:** passed
**Target commit:** 98398426af25256269e4e037d38693cf87990357
**Base commit:** ee0bbe9e07b2a5059c53d760eb439b937570e167
**Base ref:** main
**Spec hash:** 0e79a4643da596500bbc8c056c9fc32166f77edca9fc4f8bc75044672eacad5a
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-01T09:59:50.847184+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-01T10:05:58.115361+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `EW_VERIFY_BASE=ee0bbe9e07b2a5059c53d760eb439b937570e167 bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/mission/mission-controller.test.mjs engineering-workflows/mission/mission-mcp.test.mjs` passed all 11 tests.

## Evidence

- Verified target, merge base, active spec digest and working tree. Reviewed the complete delta, including CLI compatibility, state publication, stdio dispatch, documented configuration, and tests.
- Separate processes exercised concurrent submissions and restart replay. The builder fixture consumed the original instructions. Controller tests checked revised plans, approval, historical status, and delivery.

## Findings

- F-01 closed. Protocol-level argument failures and domain validation have distinct responses in the passing stdio tests.

## Remaining risk

- Historical lookup validates revisions sequentially. No large-history performance measurements were taken for this single-operator pilot.

## Windows builder verification

The reviewed commit ran in the existing OpenHands writer container. A disposable store passed tool discovery, submission, current and ticket-specific lookup, and replay after restarting the stdio process. A read-only query of the live store returned delivered at revision 13.

## Try it now

Using the client configuration in `engineering-workflows/mission/README.md` and an empty disposable store, submit `{"repository":"example/demo","issue":7,"markdown":"Show the output option in CLI help."}` twice. Both calls return revision 1. Calling `mission_status` with `{}` shows preparation at revision 1.
