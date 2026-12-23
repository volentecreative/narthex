# Agent rules for Webflow sites

Two files that tell AI agents how to work on a Volente-built Webflow site. Webflow stores them with the site as agent instructions and gives them to any agent that edits the site through Webflow's connector (MCP).

| File | Install at | What it does |
| --- | --- | --- |
| `rules/site-conventions.md` | `rules/site-conventions.md` (a rule) | How work is done on the site: what needs the agency, how to build, what to leave alone. |
| `pre-publish-check/SKILL.md` | `pre-publish-check/SKILL.md` (a skill) | Checks before any publish: stray classes, added code, heavy images, structure, links. |

## Installing on a site

1. Copy both files and fill in every `{{…}}`: the site name, the agency, and the site's hand-built areas.
2. Add them with the Webflow MCP `data_agent_instructions_tool` > `create_instruction` (`kind: "rule"` for the first, `kind: "skill"` for the second), or in the site's agent instructions panel.
3. If the site has a component catalog skill, keep the name `component-catalog` so the rule's reference to it resolves; otherwise drop that line.

These guide agents that use Webflow's connector. They don't stop a person editing by hand; Webflow's site roles are the hard limit.
