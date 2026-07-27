---
name: context-budget
description: Use when a task spans many files, a long session, or a large codebase. Keeps the working set small enough to reason about instead of reading everything and remembering none of it.
---

# Context budget

Context is a budget, not a buffer. Filling it with everything that might be
relevant produces worse answers than reading three files properly, because the
signal you needed is now one paragraph in fifty.

## Spend it on

- The file you are changing, in full.
- Its direct callers and its tests — the contract you must not break.
- The data model. Schema first: it is the shortest honest description of a domain.

## Do not spend it on

- Generated code, lockfiles, vendored dependencies, build output.
- Every file that matched a grep. Read the two that look right, not the twelve.
- Whole directory dumps when a targeted search answers the question.
- Re-reading a file you just edited to confirm the edit landed.

## Techniques

**Search before reading.** Find the symbol, then read around it. Opening files to
discover what is in them is the most expensive way to learn a codebase.

**Summarise as you go.** When a thread of investigation concludes, write the
conclusion down in one line and stop carrying the evidence. "Auth is resolved in
middleware, not per-route" replaces four files.

**Delegate breadth.** A wide sweep — "which of these forty files mention X" — is
work whose output you want but whose input you do not. Hand it off and keep the
conclusion.

**Checkpoint to disk.** For work that spans sessions, durable notes beat a long
conversation: what is done, what is next, what surprised you. A file survives
compaction; a scrollback does not.

## Signals you are over budget

You are re-deriving facts you already established. You are unsure whether you
checked something. You are summarising your own summaries. Any of these means:
write the state down, drop the transcript, continue from the notes.
