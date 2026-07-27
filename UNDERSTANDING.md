# ECC — design notes

This is the reasoning behind ECC, written before the code. It is the spec the
implementation is built from: what problem the system solves, the domain model, the
decisions that actually matter, and the places where the obvious design is wrong.

## The problem

Coding agents are configured by files on disk. Each harness invented its own layout:

| Harness | Where config lives | What it accepts |
|---|---|---|
| Claude Code | `~/.claude/`, project `.claude/` | `skills/<name>/SKILL.md`, `agents/*.md`, `commands/*.md`, `hooks` in settings JSON |
| Codex | `AGENTS.md`, `.codex/` | one instruction file + TOML config + MCP servers |
| Cursor | `.cursor/rules/*.mdc` | rule files with their own frontmatter keys |
| OpenCode | `.opencode/` | commands, prompts, plugin manifest |
| Gemini / Zed / others | varies | subset of the above |

The content people actually want to reuse — "how to do TDD here", "review this like a
security engineer", "never push to main" — is harness-agnostic prose. The plumbing is not.
So the same knowledge gets hand-copied into five layouts and immediately drifts.

ECC is the layer in between: **author the knowledge once as packs, then install it into any
harness, reproducibly, with the ability to tell later what was installed, whether it still
matches, and how to put it back.**

That last clause is the whole reason this is a program and not a `cp -r`. An installer that
cannot answer *what did you put on my disk, and is it still there* is a liability the first
time it overwrites something a user wrote by hand.

## Domain model

Four nouns. Getting these boundaries right is most of the design.

**Pack** — one unit of authored content and the only thing a human writes. A directory
under `packs/` with a kind (`skill`, `agent`, `command`, `rule`, `hook`, `mcp`), an id, and
files. Packs know nothing about harnesses. A pack is portable prose plus optional scripts.

**Bundle** — a named, installable group of packs, plus the metadata the installer needs:
which harness targets can accept it, what it depends on, whether it is on by default, and
how expensive it is in context. Bundles are the unit of dependency resolution.

**Preset** — a named selection of bundles for a whole situation: `minimal`, `standard`,
`full`, or one tuned to a specific harness. Presets are what a first-time user picks.

**Target** — a harness, described by an adapter: where its root is (home-scoped vs
project-scoped), how a pack's path maps into its layout, what it cannot accept, and where
this tool is allowed to keep its bookkeeping.

Selection flows one way: `preset → bundles → packs → operations`, then the adapter turns
operations into writes. Nothing downstream reaches back up.

## Data flow

```
presets/*.json  ─┐
packs/**        ─┼─►  registry  ──►  resolve(request)  ──►  plan(target)  ──►  apply
user request    ─┘                        │                     │              │
                                    dependency DFS         adapter maps    write + record
                                    target filtering       paths per        install-state
                                    exclusion conflicts    harness              │
                                                                                ▼
                                                                      verify / repair / remove
```

`resolve` answers *which bundles*, `plan` answers *which files, written where*, `apply`
answers *what actually changed*. Keeping those three separate is what makes `--dry-run`
honest: the plan is computed by the same code path that installs, not a description of it.

## The decisions that matter

**1. Zero runtime dependencies.** The installer writes to a user's home directory and runs
inside their agent. A dependency tree there is a supply-chain surface for no benefit — the
whole job is filesystem and JSON, which the stdlib does. It also means the reviewed bytes
are the executed bytes. Cost: a hand-written validator instead of a schema library.
Worth it, with one condition — see weakness #1.

**2. Selection is data, not code.** Bundles and presets live in JSON, so adding a pack is a
content change, not a code change. The temptation is to hardcode the interesting groupings
in JavaScript because it is faster to write; that ends with the catalog and the installer
disagreeing.

**3. Unsupported combinations skip, they do not fail.** If a bundle cannot work on Cursor,
asking for it on Cursor should install everything else and *report* the skip. Users request
presets that span harnesses; hard-failing the whole install because one bundle does not
apply is punishing them for the tool's own heterogeneity. The exception is explicit: if a
bundle the user *named* is skipped, say so loudly, and if a dependency was deliberately
excluded, that is an error, not a silent hole.

**4. Every write is owned and recorded.** An operation carries its bundle id, its source
path, its destination, and an ownership marker. Only tool-owned paths are ever overwritten
or removed. Anything else is left alone and reported as a conflict. Uninstall reverses only
what the state file claims.

**5. Bookkeeping lives with the target, not centrally.** Each installed target gets its own
state file inside its own root. Two projects and a home install are three independent
states, and deleting a project deletes its record with it. A central registry would go
stale the first time someone `rm -rf`s a project.

**6. Idempotence over cleverness.** Reinstalling the same selection changes nothing and
says so. This is the property that makes the tool safe to run from a hook, in CI, or on
every shell start.

## Where the obvious design is wrong

These are the traps. Each one has a mitigation in the build.

**1. A hand-rolled validator and a published JSON Schema will drift.** Two encodings of one
truth, kept in sync by discipline. *Mitigation:* the schema file is generated from the
validator's rule table, and a test fails if the checked-in schema does not match. One
source, two artifacts.

**2. Recording absolute destination paths makes state non-portable.** A state file full of
`C:\Users\me\.claude\...` is wrong the moment the home directory moves, the repo is cloned
by a colleague, or a container mounts elsewhere. *Mitigation:* store paths relative to the
target root and resolve at read time. The root is recorded once.

**3. Tracking operations without content hashes cannot detect drift.** Knowing a file was
written tells you nothing about whether it is still the file you wrote. Existence checks
pass on a file the user edited by hand — exactly the case where clobbering it hurts.
*Mitigation:* record a content hash per written file. `verify` distinguishes *missing*,
*modified-by-tool* (stale), and *modified-by-user* (do not touch), and `repair` refuses the
third without an explicit flag.

**4. Overlapping manifests duplicate the same grouping three times.** Selectable ids,
installable bundles, and named presets are three views of one graph. Maintaining three
hand-written files means a new pack must be registered in all three or it silently cannot be
selected. *Mitigation:* derive per-pack selectors from the filesystem, and keep hand-written
data only where a human judgement is genuinely encoded — which bundles a preset contains.

**5. Configuring hooks by embedding a bootstrap program inside a JSON string.** A hook entry
whose command is a long one-liner of inlined resolution logic is unreadable, unbreakpointable,
and a quoting hazard on Windows. *Mitigation:* hooks point at a small dispatcher script in
this package; path resolution happens in a real file with real tests.

**6. Apply that fails halfway leaves an unrunnable harness.** Copying N files with no journal
means a permissions error at file 40 leaves 39 files and no record. *Mitigation:* apply
writes to a staging path, journals each commit, and rolls back the journal on failure. The
state file is written last, so it is never half true.

**7. Hand-maintained translations of documentation.** Duplicating docs per language multiplies
every edit by the number of locales and guarantees stale copies. *Mitigation:* ship one
language, keep locale packs opt-in content rather than a parallel doc tree.

## Non-goals

Not a package registry, not a marketplace, not a daemon. It does not run agents, proxy
model calls, or watch the filesystem. It puts files in the right place and can prove what it
did.

## Shape of the build

```
bin/ecc.js          CLI entry: parse, dispatch, format
src/registry.js     load packs from disk + bundles/presets from JSON
src/resolve.js      request -> selected bundles (deps, target filter, exclusions)
src/plan.js         selected bundles + target -> operations
src/apply.js        operations -> disk, journaled, idempotent
src/verify.js       state + disk -> drift report; repair
src/state.js        install-state read/write/validate (relative paths, hashes)
src/schema.js       validator rule table; generates the published schema
src/targets/        one adapter per harness, all built from one factory
packs/              our own authored content
presets/            bundles.json, presets.json
test/               node:test, no framework
```

Commands: `install`, `plan`, `catalog`, `verify`, `repair`, `remove`, `status`.

## Success criteria

1. `install --dry-run` prints exactly what `install` would write.
2. Installing twice reports zero changes the second time.
3. Editing an installed file makes `verify` report it as user-modified, and `repair` refuses
   to overwrite it without `--force`.
4. `remove` leaves the target root as it was, minus nothing the tool did not create.
5. A harness adapter is under 60 lines, because everything shared lives in the factory.
6. No runtime dependencies. Node 18+, no build step.
