# Standalone Software Factory

## Architecture

A Mac MCP client connects over SSH to a registered Node.js service on the Windows Docker Desktop builder. The supervised worker keeps mission records and approval evidence outside the development checkout. It reads a verified Git base and runs Pi roles in separate sessions. Implementation requires a human-approved plan. A fresh reviewer checks the restored candidate after writer access ends. Version 1.3.3 stops at the delivery handoff. Merge authority remains with the operator.

## Roadmap

The Phase 1 sequence follows [the build plan](build-plan.md). Features 25–30 cover Docker planning, checkout registration, Pi sessions, durable intake, project initialization and independent review. Feature 31 is next in this sequence.

- 31. **Trusted delivery** — Publish a reviewed branch, reconcile the matching PR and provide fresh evidence to isolated roles. (Depends on: 29, 30; evidence: W5/W7, AT-08/09.)
- 32. **Regression and completion** — Verify a clean PR head, enforce merge decisions and reconcile post-merge verification. (Depends on: 31; evidence: W5/W6, AT-09.)
- 33. **Concurrent missions** — Scope store selection, dispatch, workspace ownership and status to each mission while retaining shared approval revocation. (Depends on: 28, 30; evidence: W4/W6, AT-10.)
- 34. **Automatic recovery** — Reconcile interrupted sessions and external operations with bounded retries and persisted ownership. (Depends on: 32, 33; evidence: W6, AT-11/14.)
- 35. **CI repair and re-verification** — Close the loop from a confirmed blocking finding through a new reviewed head on the same PR. (Depends on: 32, 34; evidence: W5/W6, AT-12.)
- 36. **Unattended builder acceptance** — Prove disconnect, reconnect, service restart, package compatibility and rollback on Windows. (Depends on: 25–35; evidence: W8, AT-01 through AT-14.)
