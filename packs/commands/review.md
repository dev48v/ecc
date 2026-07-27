---
name: review
description: Review the current working diff for correctness first, then maintainability, reporting findings with concrete failure cases.
argument-hint: [path or "staged"]
---

# /review

Review scope: **$ARGUMENTS** (default: the uncommitted working diff).

## Gather

1. Get the diff — `git diff` for working changes, `git diff --cached` for staged, or
   read the given path.
2. For each changed file, read enough surrounding code to know the contract. A diff
   read without its context produces confident nonsense.

## Review

Walk the classes in order and stop at the first that applies to each hunk:

1. **Correctness** — boundaries, empty input, error paths, comparison operators,
   integer/float mixing, mutation of shared state.
2. **Contract breakage** — changed signatures, removed fields, altered defaults,
   serialized formats, migration order.
3. **Failure behaviour** — timeouts, retries, partial writes, fail-open branches.
4. **Security** — untrusted input reaching an interpreter, path handling,
   authorisation checks, secrets in logs.
5. **Maintainability** — duplication, dead code, misleading names, comments that no
   longer match the code.

## Report

For each finding: location, the defect in one sentence, and a concrete failure
scenario (inputs → wrong result). Rank by consequence. Mark each as **confirmed**
(traced) or **plausible** (suspected).

End with a one-line verdict. If the diff is sound, say that and stop — do not pad
the review to look thorough.
