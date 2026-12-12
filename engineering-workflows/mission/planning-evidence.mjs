// Verify each finding's evidence against the exact Git blob or an actual tool response.
export function checkPlanningEvidence(document, readBlob, observations) {
  const findings = document.split('\n## Verified findings\n')[1].split('\n## ')[0]
  for (const [, citation] of findings.matchAll(/^\s*[-*] \*\*Evidence:\*\*\s*([^\n]+)/gm)) {
    const reference = /^file `([^`]+)` lines? (\d+)(?:-(\d+))?$/i.exec(citation.trim())
    if (reference) {
      const [,path,first,last=first] = reference
      let blob
      try { blob = readBlob(path) } catch { throw new Error('Evidence file is unavailable at the pinned base: '+path) }
      const count = blob.replace(/\n$/,'').split('\n').length
      if (!blob || Number(first)<1 || Number(last)<Number(first) || Number(last)>count)
        throw new Error('Evidence range is outside the pinned file: '+citation)
      continue
    }
    const command = /^observation (\d+), exit (-?\d+), output (".*")$/i.exec(citation.trim())
    if (command) {
      const observation = observations[Number(command[1])-1]
      let excerpt
      try { excerpt = JSON.parse(command[3]) } catch { /* Reject malformed quotations below. */ }
      if (observation && observation.exit === Number(command[2]) && typeof excerpt === 'string' &&
          (excerpt ? observation.output.includes(excerpt) : !observation.output.trim())) continue
    }
    throw new Error('Expected a verified file range or observed command result for each finding.')
  }
}
