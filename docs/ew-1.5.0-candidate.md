# EW 1.5.0 candidate · EW-11.2

This private candidate descends directly from reviewed EW 1.4.0 commit `667afa7e941299ac75a70694d23816407b4a1856`. The base archive was byte-identical to the supplied source pack. Its content digest was `6411e40a6074cfa0f998f26e929a9df3ac1242570bcfa847edad132fd1600eb8`.

## Scope

The [supervisor contract](../engineering-workflows/mission/external-ci.md#ew-112-rejected-diagnosis-recovery-ew-150) adds signed rejection and explicitly granted replacement for one settled, uncorroborated diagnosis. The original grant, observation, result, session and fence reference remain available. Changed handoffs block further processing. Only a fresh independent reviewer may complete the replacement.

The operator grants one replacement for a specific rejected checkpoint and signed observation. The host must independently reproduce the failed command, retain the source evidence, authenticate the reviewer and durably bind each runtime to its own launch fence. EW validates signatures and provenance and applies its existing diagnosis and repair accounting policy. It does not launch a reviewer or a repair.

## Qualification boundary

The offline tests use separate signing authorities, a real Git candidate, disposable state and simulated external evidence. They exercise stale, conflicting and mismatched inputs, competing processes, crash recovery, late responses, all three classifications and native execution fences. Run from the source root with Node 22 or later and Git.

```bash
node --test engineering-workflows/mission/external-ci.test.mjs
node --test engineering-workflows/mission/*.test.mjs engineering-workflows/builder/*.test.mjs
EW_VERIFY_BASE=667afa7e941299ac75a70694d23816407b4a1856 bash .github/scripts/engineering-verify
```

Independent security review identified reviewer identity whitespace, array-valued classification and blank diagnostic labels. Regression tests cover each fix. The reviewer approved the corrected code under the trusted supervisor assumptions.

## Packaging and adoption

Archive only the committed `package.json` and `engineering-workflows/` tree using the [pack procedure](../engineering-workflows/mission/external-ci.md#offline-evidence-and-reproducing-the-source-pack). Keep the Git revision, archive SHA-256 and content digest together.

This candidate has no live host qualification. FlowRail needs separate integration and an explicit pin update. The existing revision 9 mission remains fenced. Before considering it for recovery, independently verify the original claim-to-runtime binding, actual settled result and durable fence. If these cannot be established, retain the checkpoint for inspection. No grant, migration, publication, live mission change or repair execution is part of this candidate.
