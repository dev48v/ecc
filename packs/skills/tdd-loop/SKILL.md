---
name: tdd-loop
description: Use when adding a feature, fixing a bug, or refactoring. Drives a red-green-refactor loop where the failing test is written first and the diff stays small.
---

# TDD loop

The point of writing the test first is not coverage. It is that a test you wrote
before the code is the only cheap proof that the code does something you did not
already believe.

## The loop

1. **Name the behaviour** in one sentence, in the user's words. If you cannot, you
   do not yet know what to build — go read, not write.
2. **Write the failing test.** Run it. Watch it fail for the *right reason*: a
   wrong value, not an import error. A test that fails because the file does not
   exist has told you nothing.
3. **Make it pass** with the least code that could work. Ugly is fine here.
4. **Refactor** with the test green. Never change behaviour and structure in the
   same step.
5. **Repeat** until the behaviour from step 1 is fully covered, then stop.

## What to test

Test the contract, not the implementation. A test that breaks when you rename a
private helper is a maintenance tax with no safety return.

- One assertion per behaviour, named so a failure reads like a bug report.
- Cover the boundary and the empty case before the happy path; those are where
  the bugs actually live.
- For a bug fix, the regression test comes first and must fail on the current
  code. If it passes before your fix, you have not reproduced the bug.

## Rules that survive contact with reality

- **Never delete or weaken a failing test to go green.** Fix the code or fix your
  understanding of the requirement.
- **No `sleep` in tests.** Wait on a condition or inject the clock.
- **Tests do not talk to the network.** If the code must, the seam belongs in the
  design, not in the test's tolerance for flakes.
- If a test is flaky, it is a bug in the test or the code. Quarantine it with an
  issue, never with a retry.

## Done means

The failing test you started with is green, the whole suite is green, and you can
say in one line what the change does. If any of those three is missing, you are
still mid-loop.
