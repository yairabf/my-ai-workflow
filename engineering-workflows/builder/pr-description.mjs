// Only the reader-facing sections of an implementation handoff belong on GitHub.
function section(text, heading) {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex(line => line.trim().toLowerCase() === '## ' + heading)
  if (start < 0) return ''
  const remaining = lines.slice(start + 1)
  const end = remaining.findIndex(line => /^#{1,2} /.test(line))
  return remaining.slice(0, end < 0 ? undefined : end).join('\n').trim()
}

function firstParagraph(value) {
  return value.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim().slice(0, 500)
}

export function prDescription(mission, handoff, subject, files) {
  const issue = 'https://github.com/' + mission.repository + '/issues/' + mission.number
  const title = firstParagraph(section(handoff, 'pr title') || subject).slice(0, 100)
  const summary = firstParagraph(section(handoff, 'pr summary') || subject)
  const coverage = section(handoff, 'pr coverage').split('\n')
    .filter(line => /^- \[[ xX]\] .+/.test(line)).slice(0, 4).map(line => line.length > 180 ? line.slice(0, 179) + '…' : line)
  const diagram = section(handoff, 'pr diagram')
  const ticket = section(handoff, 'pr ticket')
  const source = ticket.length <= 500 && /^https?:\/\/[^\s<>]+$/.test(ticket) && ticket !== issue ? ' · ' + ticket : ''
  const body = ['Related issue: ' + issue + source, summary]
  if (coverage.length) body.push('## Coverage\n\n' + coverage.join('\n'))
  if (files.length) body.push('Changed files: ' + files.slice(0, 4).map(path => '`' + (path.length > 120 ? '…' + path.slice(-119) : path) + '`').join(', ') +
    (files.length > 4 ? ' and ' + (files.length - 4) + ' more.' : ''))
  if (/^```mermaid\n[\s\S]+\n```$/.test(diagram) && diagram.length <= 600 && diagram.split('\n').length <= 10)
    body.push(diagram)
  return { title, body: body.join('\n\n') }
}

export function revisionComment(handoff, sha) {
  const change = firstParagraph(section(handoff, 'pr revision') ||
    section(handoff, 'pr summary') || 'Published the independently reviewed repair.')
  return 'Revision `' + sha.slice(0, 7) + '`\n\n' + change + '\n\n<!-- workflow-revision:' + sha + ' -->'
}
