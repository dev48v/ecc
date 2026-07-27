---
name: plan
description: Turn a request into an ordered implementation plan with checkable slices, before any code is written.
argument-hint: <what you want built>
---

# /plan

Produce a plan for: **$ARGUMENTS**

Work in this order and keep the output short enough to act on.

## 1. Restate the goal

One sentence, in the requester's terms, describing the end state. If two readings
are possible and they lead to different work, say so and pick one — with the
assumption stated.

## 2. Read before deciding

Find the data model and the entry point. List the files that will change. If the
list is longer than five files, the task needs splitting, not a longer plan.

## 3. Slice it

Each slice must be independently verifiable and land in working order:

| # | Slice | Touches | Verified by |
|---|---|---|---|

Order so that nothing is broken between slices. A slice that only compiles once the
next one lands is not a slice.

## 4. Name the risks

The parts likely to be wrong: unclear requirements, unknown third-party behaviour,
data migrations, anything irreversible. For each, the cheapest way to find out early.

## 5. Stop

Do not start implementing. The plan is the deliverable; the confirmation to build is
the requester's to give.
