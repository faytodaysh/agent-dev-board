<p align="center">
  <img src="assets/logo.png" alt="agent-dev-board logo" width="120">
</p>

# agent-dev-board

English | [中文](README.zh-CN.md)

[![CI](https://github.com/faytodaysh/agent-dev-board/actions/workflows/ci.yml/badge.svg)](https://github.com/faytodaysh/agent-dev-board/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/faytodaysh/agent-dev-board)](https://github.com/faytodaysh/agent-dev-board/releases/latest)
[![License: MIT](https://img.shields.io/github/license/faytodaysh/agent-dev-board)](LICENSE)

A local-first OpenAI Codex Skill that turns scattered project evidence into a clear, glanceable development timeline and current-status board.

Know what is done, what is current, and what is next—without searching old Codex tasks or letting the Skill leave the project directory.

> **On demand, not in the background.** The Skill does not monitor the project continuously. Whenever you want to see the current board, ask Codex to generate or update it. Each request reads the project evidence available at that moment and produces a fresh local HTML page.

It answers three questions at a glance:

- What has been completed?
- Which version is currently adopted, and what is in progress?
- Which ideas appeared during development but have not been committed?

The page is designed for quick scanning, with summaries, evidence, and dates available on demand. Its interface supports Chinese and English and includes a temporary inspiration input stored only in browser `localStorage`.

## Quick start

1. Open the target project in Codex and install the Skill:

```text
Install the agent-dev-board Skill from https://github.com/faytodaysh/agent-dev-board into this project's .agents/skills/ directory.
```

2. Whenever you want to view the current state, ask Codex to generate the board:

```text
Use $agent-dev-board to generate a project timeline board from trusted documents and source structure in this project.
```

## Demo

![agent-dev-board Demo](assets/demo-en.jpg)

- [Example JSON](examples/project-board.en.json)
- [Example HTML](examples/project-board.en.html) — download and open it directly
- [中文 Demo](examples/project-board.html)

## Features

- JSON remains the single source of truth; HTML is reproducible
- Generated on demand from the project state at request time; no background monitoring
- Milestones require evidence from the project
- History, current version, current goal, and real rollbacks stay distinct
- Chinese or English project content is detected automatically
- Capture requirement ideas temporarily: add or delete them on the board as temporary notes
- Inputs, outputs, and evidence are confined to the owning project directory
- Symlinks that resolve outside the project are rejected
- No database, server, account, or network request is required
- Generator tests are included

## Installation

Requires Codex and Node.js 18 or later.

Copy the Skill folder into the root of the target project:

```text
your-project/
└── .agents/
    └── skills/
        └── agent-dev-board/
```

The source folder in this repository is:

```text
.agents/skills/agent-dev-board/
```

This is a project-scoped Skill. It derives the project root from its own location and can only read evidence or generate boards within that directory. It does not follow parent directories, sibling projects, or other Codex tasks.

## Usage

To update a board, you can also specify the output location:

```text
Use $agent-dev-board to update the existing board. Write the JSON and HTML to .project-timeline/ and do not read anything outside this project.
```

The Skill will:

1. Read the existing board, if present, and the minimum necessary project evidence.
2. Keep only milestones and states that can be verified.
3. Write `project-board.json`.
4. Generate `project-board.html` with the bundled generator.
5. Run static validation on the result.

It is not a background process and does not continuously watch or refresh files. Ask Codex each time you want the board to reflect the latest project state.

### View the generated board

After generation, the Skill reports the full local path to `project-board.html`. Select that path in Codex to open the board, or ask:

```text
Show me the generated HTML address and open the board.
```

The HTML is a local standalone file. Viewing it does not require a server, account, or network connection.

## Temporary inspiration notes

Open the generated HTML and enter an idea in the Inspiration area. Press Enter or select Add to save it, and delete it whenever it is no longer useful.

Notes are stored only in the current browser and isolated by board pathname. They are never written to `project-board.json` or promoted automatically into committed later requirements.

## Generate HTML manually

When the JSON is ready, run:

```bash
node .agents/skills/agent-dev-board/scripts/generate-project-board.mjs \
  .project-timeline/project-board.json \
  .project-timeline/project-board.html
```

Both paths must stay inside the project root, they must be different, and the output directory must already exist.

Minimal JSON example:

```json
{
  "schemaVersion": 1,
  "project": {
    "name": "Example project",
    "description": "Evidence-backed development timeline",
    "language": "en"
  },
  "timeline": [
    {
      "id": "first-release",
      "title": "Complete the first release",
      "outcome": "completed",
      "role": "current_version",
      "evidence": "README.md"
    }
  ],
  "laterRequirements": []
}
```

See [schema.md](.agents/skills/agent-dev-board/references/schema.md) for the complete field and state contract.

## Safety boundary

By default, the Skill does not:

- Read `.env` files, credentials, databases, backups, or production data
- Use other projects, other tasks, or global boards as evidence
- Run network, service, deployment, database, or cleanup commands
- Write temporary browser inspiration notes back to JSON

Explicit permission can expand the evidence read within the owning project, but it cannot move the Skill beyond that project root.

## Tests

```bash
node --test tests/project-board.test.mjs
node --check .agents/skills/agent-dev-board/scripts/generate-project-board.mjs
```

The tests cover JSON validation, HTML escaping, language detection, deterministic generation, status rendering, and project-boundary enforcement.

## Project structure

```text
.agents/skills/agent-dev-board/
├── SKILL.md
├── agents/openai.yaml
├── references/schema.md
└── scripts/
tests/
tools/
```

## License

[MIT](LICENSE)
