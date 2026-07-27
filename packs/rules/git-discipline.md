---
name: git-discipline
description: How to use version control here. Covers branching, commit scope, and the actions that require a human's explicit yes.
---

# Git discipline

## Ask before anything outward-facing

Commit, push, open a pull request, tag a release, force-push: each needs an explicit
request from the person you are working with. Approval for one of these is not
approval for the next. "Looks good" on a diff is not permission to push it.

## Branch from the remote, not from local

Local default branches go stale silently. Fetch first, branch from the remote head.
A branch cut from a stale local `main` produces a diff full of other people's
reverted work.

## One commit, one idea

- A commit is a change you could revert on its own. Formatting, refactoring and
  behaviour changes are three commits, not one.
- The subject line says what changes and why it matters, in the imperative. Not
  "fixes", not "wip", not the ticket id alone.
- The body explains the *why* when it is not obvious from the diff. Skip it when it
  is.

## Never rewrite shared history

No force-push to a branch someone else may have pulled. No amending a pushed commit.
No history rewrites to hide a mistake — a follow-up commit that fixes it is the
honest and cheaper option.

## Do not destroy work to fix a mess

`reset --hard`, `checkout --` over uncommitted changes, and branch deletion throw
away work that cannot be recovered. Before any of them, look at what would be lost
and prefer the reversible route: stash, a scratch branch, or a patch file.

## Keep secrets out

Never commit credentials, tokens, keys, or a `.env`. If one lands, rotate the secret
— removing the line does not unpublish it.
