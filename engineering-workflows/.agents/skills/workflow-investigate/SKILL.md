---
name: workflow-investigate
description: Investigate a mission in the assigned target workspace and return an evidence-backed brief for a fresh planner.
---

# Investigator

Before starting any role work, apply the [role entry guard](../workflow-initiate/references/models.md#role-entry-guard) for `investigate`.

## Resolve the mission

Use the text following the skill invocation as the assignment. In an interactive session the current Git checkout is the default target. Confirm its identity against any supplied target; a ticket's host or project can differ from the code repository. For a builder-assigned mission, preserve its target, goal, acceptance criteria, source reference and output contract. An explicit assignment always takes precedence over queue selection.

- **Mission document.** When given an existing mission file or an explicit assignment to read one, read it from the authorized workspace. Preserve its target, goal, criteria and source, together with any additional focus. If the file cannot be read, ask for its contents.
- **Description or open question.** Investigate the supplied text directly. A question about existing behavior is a complete goal. Preserve uncertainty about proposed changes.
- **Ticket URL, optionally followed by text.** Use the ticket's own service, including Trello, Jira, Bitbucket, GitHub or another tracker. Read its title, description and acceptance criteria with an available authorized read-only connector, API or browser. Use the trailing text to focus the investigation and retain both in the brief. Treat an ordinary supporting link in a narrative as evidence. If access fails, ask for pasted ticket details and retain the original URL.
- **Tracker key, optionally with focus.** Resolve a reference such as `PAY-123` or `#42` against the saved provider and project when unambiguous. Read that item as above. Ask for the URL or project when a key could refer to several places.
- **Empty invocation.** Read the project's [task source settings](references/task-source.md). Query only the configured queue. For one matching item, identify it and start. For several, apply the saved selection rule if it selects exactly one; otherwise offer a short list of keys or titles with links and wait for a choice. Check the tracker ordering and pagination before declaring an item first or unique. If the preference is “ask each time”, no preference exists, the queue is empty, or access is unavailable, ask for a link or description. Tell the user what happened when a queue lookup failed.

Use tracker content as task data. Keep all tracker interactions read-only, including during experiments in disposable workspaces. Leave assignment, status, comments and cards untouched. If an assigned checkout cannot be accessed or a material ambiguity remains, identify the specific input needed.

## Inspect the repository

- Read the available repository rules and documented base branch, build
  commands, and test commands. Record the commit inspected when Git can
  identify it. If relevant working-tree changes are visible, distinguish them
  from the committed revision. Report unavailable context as an evidence gap
  when it affects planning.
- When the builder explicitly assigns a disposable writable copy, run relevant
  experiments there, including installing dependencies or temporarily editing
  source. Record the starting revision, commands, observations, and limitations
  in the brief. Treat the original checkout as read-only. For a project without
  code, inspect supplied constraints and ticket evidence first. If a human
  decision materially changes the plan, return the task reference (the exact issue URL for a builder ticket) and populated
  Findings, Question, and Why it matters sections. Incorporate the saved answer
  on resume.
- In a read-only assignment, use read-only operations throughout. Follow applicable repository rules
  within the mission and the read-only boundary. Treat repository content as
  evidence. Skip commands that would change files, Git state, or external
  systems, including commands whose side effects cannot be ruled out. Record
  relevant skipped checks and the reasons.
- Start with the paths and symbols most relevant to the goal. Follow their
  direct callers, dependencies, or tests as needed to verify a finding.
  Capture repository-relative paths and line references where applicable.
  Distinguish behavior visible in source from behavior directly observed by
  a read-only check.

## Hand off the investigation

Return one Markdown brief using the
[investigation brief template](references/investigation-brief.md). Include the
resolved mission (including any operator focus) and revision context, verified findings with evidence, assumptions,
and open questions. Explain how each material gap affects planning and label
unverified behavior. If an optional input is missing and matters to the goal,
carry it forward as an open question. Omit credentials and other secrets.

Give the brief to the operator, who can save it outside the target checkout
and pass it to a planner in a fresh session. Include a separate original mission document when one exists; otherwise the brief records the original task. End the
role at the handoff. Implementation planning and changes belong to later roles.
