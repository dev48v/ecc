---
name: engineering-baseline
description: Non-negotiable defaults for writing code in this repository. Applies to every change, regardless of language.
---

# Engineering baseline

## Match the code you are in

Read the surrounding file before adding to it. Naming, error handling, comment
density, module layout and test style come from the code that is already there — not
from personal preference and not from a different project's conventions. A change
that reads as foreign costs every future reader.

## Change the minimum

Do the task asked. Do not reformat untouched lines, rename unrelated symbols, bump
dependencies, or "tidy while I'm here" — each of those hides the real change in the
diff and makes a revert impossible to scope.

## Errors are not decoration

- Handle the failure or let it propagate. Never swallow an exception into a log line
  and continue with invalid state.
- Error messages name the thing that failed and the value that caused it.
- Fail closed on the security-relevant path, fail loud everywhere else.

## No silent magic

- No global mutable state added to make a signature shorter.
- No behaviour that depends on file ordering, environment sniffing, or an undocumented
  env var.
- Configuration is explicit and lives in one place. Constants are named where they
  are defined, not repeated at three call sites.

## Comments

Comment the *why*, never the *what*. If a line needs a comment to explain what it
does, rewrite the line. A comment that has drifted from the code is worse than no
comment: delete it when you change the code it describes.

## Before you say it is done

The change runs, the relevant tests pass, and you can describe what it does in one
sentence. If a step was skipped, say which. Reporting completion for work that was
not verified is the only unrecoverable mistake in this list.
