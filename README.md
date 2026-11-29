# Skills Sidebar

A right-sidebar panel that lists every agent skill installed on this machine — Orca's shared
`~/.agents/skills`, then OpenCode, Claude Code, Codex, Gemini, Cursor, Kiro and Hermes — plus the
skills folders of the workspace you have focused. Search by name, tag or description, filter by
agent, open a skill to see what it is, and copy its name, folder or `SKILL.md` path with one press.

Skills are split into two containers: **Global skills**, which every workspace sees, and
**Workspace skills**, which belong only to the focused workspace. Each container has a
collapse/expand button in its header, and the choice is remembered. Turning on *Break sections
down by folder* splits each container into one collapsible per skills folder instead.

Built as an Orca `worker-panel`: `src/panel.tsx` draws the panel, `src/worker.ts` walks the
folders and owns the clipboard, and `src/protocol.ts` types both sides. No build step — Orca
transpiles both files when it loads them.

## What it reads

- `src/worker.ts` — the folders it scans and how a `SKILL.md` becomes a row
- `src/parse.ts` — the frontmatter reader (name, description, tags, version, author), with no
  Orca dependency so it is unit-tested on its own
- `src/panel.tsx` — the panel: search, agent filter, display options, the detail card and copying

A skill is any folder with a `SKILL.md` in it, up to four folders deep. Skills reached through a
symlink are listed once, and copies with identical content (Hermes ships the same skills in two
folders) collapse into one row that names both agents. Skills that ship but are not installed —
Hermes's `optional-skills` — are hidden until **Show optional skills** is turned on.

## Copying

Panels have no clipboard API, so a press asks the worker to run the platform's own tool:
`pbcopy` on macOS, `clip` on Windows, and `wl-copy`, `xclip` or `xsel` on Linux, in that order.

## Develop

```sh
orca plugin validate .
orca plugin test .        # parser, panel and worker tests in Node
orca plugin check .       # renders each src/panel.check.ts scenario
orca plugin dev watch .   # loads this folder into Orca, prints logs and reloads; Ctrl-C unloads
npx tsc -p .              # type-check against .orca/types (install devDependencies first)
```

With the folder loaded, `orca plugin dev request . skills.scan` calls the worker the way the panel
does, and `orca plugin shot local.skills-sidebar --panel skills-sidebar` saves a PNG of the panel.

`node_modules/` is git-ignored, but `orca plugin inspect` counts every file in the folder, so move
it aside before running `inspect` or `release-entry`.

Orca names the publisher after where the plugin is installed from: the GitHub or GitLab owner of
its repository, or `local` for a folder. See
https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md.
