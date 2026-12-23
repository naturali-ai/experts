# Agent notes

- The documentation of `@naturali/experts-ui` lives in `docs/`: guides in `docs/guides/`, every route, component and hook in `docs/reference/`. A PR that changes the package's public API (handler options or routes, components, hooks, catalogs, CSS variables) updates `docs/` in the same PR.
- Each fact lives in one place. naturali itself (projects, Experts, playbooks, policies, the API) is documented at https://naturali.ai/experts/docs/: link to it, never restate it here.
- The `experts-ui` skill, in [naturali-ai/skills](https://github.com/naturali-ai/skills/blob/main/plugins/experts/skills/experts-ui/SKILL.md), tells agents how to use the package. A PR that changes the public API, or moves a guide the skill links, comes with a PR there when it makes the skill wrong.
