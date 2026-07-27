---
name: verification-loop
description: Use before reporting any task complete. Turns "it should work" into evidence, and stops the specific failure mode where a passing build is mistaken for a working feature.
---

# Verification loop

A build that compiles proves the syntax. It proves nothing about the behaviour the
user asked for. This skill exists because the most common way to be wrong is to
stop at the cheapest green signal available.

## Ladder, cheapest first

Each rung catches a class of failure the rung below it cannot see. Climb until the
class of bug you could plausibly have introduced is covered.

| Rung | Catches | Does not catch |
|---|---|---|
| Lint / typecheck | typos, bad imports, type errors | any logic error |
| Unit tests | wrong values in isolated functions | wiring, config, integration |
| Integration / route smoke | wiring, 500s, missing config | wrong data written |
| Write-path check | create → read back → update → delete | anything visual |
| Screenshot / render | layout, contrast, invisible content | correctness of data |

## The rule that matters

**A signal that has never failed is not evidence.** If your check passes on broken
code, it is decoration. Prove the check works by breaking something on purpose,
once, and watching it go red.

## Practice

- State what you verified and how, in one line each. "Ran the suite: 41/41" beats
  "tested and working".
- Verify the *thing that changed*, not the whole world. A three-line fix does not
  need a full regression tour; it needs the one case that was broken.
- Re-run after the last edit. The number of times a final cleanup breaks the fix
  it was cleaning up is not small.
- When a check cannot be run — no credentials, no device — say so explicitly.
  Unverifiable is a legitimate state; silently claiming success is not.

## Reporting

Report outcomes, not effort. If something failed, quote the failure. If you skipped
a rung, say which and why. If it is done and checked, say so plainly without
hedging.
