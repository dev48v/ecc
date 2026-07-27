# ECC

Author your agent knowledge once. Install it into any coding-agent harness. Prove later
what is on disk.

Coding agents are configured by files, and every harness invented its own layout —
`.claude/skills/`, `AGENTS.md`, `.cursor/rules/*.mdc`, `.opencode/command/`. The content
worth reusing (how to run a TDD loop, what a review must check, which shell commands are
never worth the risk) is harness-agnostic prose. Only the plumbing differs. ECC is the
layer in between.

```bash
npx ecc catalog                                  # what is available
npx ecc plan claude --preset standard            # what would be written, nothing touched
npx ecc install claude --preset standard         # write it
npx ecc verify claude                            # is it still what we wrote?
```

## Why not just copy the files

Because a `cp -r` cannot answer the questions you have three weeks later:

- **What did you put on my disk?** `ecc status`, and a state file per target listing every
  file with a content hash.
- **Is it still what you wrote?** `ecc verify` separates *missing*, *stale* (the pack moved
  on) and *modified by hand* (yours — left alone).
- **Put it back.** `ecc repair` restores missing and stale files, and refuses to touch your
  edits without `--force`.
- **Undo it.** `ecc remove` deletes what the state file claims and nothing else.

Installing twice changes nothing the second time. A failure halfway through rolls back
every write, and the state file is written last — so it never records something that did
not happen.

## The model

Four nouns:

| | |
|---|---|
| **Pack** | one unit of authored content — a skill, agent, command, rule, hook or MCP definition. Knows nothing about harnesses. |
| **Bundle** | a named group of packs plus the metadata the installer needs: which targets can accept it, what it depends on, how heavy it is. |
| **Preset** | a named selection of bundles for a whole situation: `minimal`, `standard`, `review`, `full`. |
| **Target** | a harness, described by an adapter that knows where its root is and how a pack maps into its layout. |

Selection flows one way: `preset → bundles → packs → operations → disk`.

## Targets

| Target | Scope | Accepts |
|---|---|---|
| `claude` | `~/.claude` | skills, agents, commands, rules, hooks, MCP |
| `claude-project` | `<project>/.claude` | skills, agents, commands, rules, hooks, MCP |
| `codex` | `~/.codex` | skills, commands, rules, MCP |
| `cursor` | `<project>/.cursor` | rules (converted to `.mdc`), commands |
| `opencode` | `<project>/.opencode` | commands, agents, rules, MCP |
| `gemini` | `<project>/.gemini` | commands, rules, MCP |
| `zed` | `<project>/.zed` | commands, rules |

A bundle a target cannot accept is **skipped with a reason**, not fatal — you can ask for
one preset across every harness and get what applies in each. If a bundle you named by
hand gets skipped, it is reported loudly. If you exclude something another selection
depends on, that is an error rather than a silent hole.

## Commands

```
ecc install <target> [--preset id] [--bundle id]... [--exclude id]... [--force]
ecc plan <target> [same options]      what install would do; writes nothing
ecc verify <target>                   drift report; exit 1 when drifted
ecc repair <target> [--force]         restore missing and stale files
ecc remove <target> [--force]         undo an install
ecc catalog [--all]                   targets, presets, bundles, packs
ecc status                            every target, installed or not
```

`--project <path>` and `--home <path>` override where a target resolves. `--json` on
everything, because this gets parsed more often than read.

Pack ids work anywhere a bundle id does: `ecc install claude --bundle skill/tdd-loop`.

## What ships

Rules for engineering baseline, git discipline and untrusted input. Skills for a TDD loop,
a verification ladder, threat-class security review and context budgeting. A reviewer and
a test-writer agent. `/plan` and `/review` commands. A pre-execution hook that blocks
irreversible shell commands and names the reversible alternative. A narrowly scoped
filesystem MCP definition.

Add your own: drop a directory under `packs/`, list it in `presets/bundles.json`. Every
pack also gets a synthetic single-pack bundle for free, so nothing needs registering in
three places.

## Requirements

Node 18 or newer. No runtime dependencies, no build step — the reviewed bytes are the
executed bytes, which matters for something that writes into your home directory.

## Development

```bash
npm test              # node:test, no framework
npm run schema        # regenerate schemas/ from the validator
npm run schema:check  # fail if the checked-in schema is stale
```

The design reasoning, including the traps and how each is mitigated, is in
[UNDERSTANDING.md](UNDERSTANDING.md).

## Licence

MIT © 2026 Devanshu Biswas
