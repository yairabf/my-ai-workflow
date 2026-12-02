# Regression handoff

Include the exact issue URL and these fields, each on its own line.

**PR:** confirmed URL
**Head:** full SHA
**Recipe:** current recipe revision
**Session:** dispatched session ID
**Outcome:** Pass, Product failure or Blocked

## Evidence

Return a raw JSON object (no Markdown code fence) with head, environment, artifact,
cleanCheckout (verified checkout SHA for local tests), cleanup (object with status
and actions), and results (array). Each result must contain id, command, expected
(from the recipe), observed, head, artifact, environment, exit (integer), status
(Passed or Failed), and source (Local or CI). For CI include URL (field `url`),
equivalence assessment and conclusion SUCCESS. For a reproduced local failure
include reproduction details and repeatExit. For Blocked include reason and
report all attempted cleanup. Do not fabricate missing observations.
