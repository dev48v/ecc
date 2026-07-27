---
name: security-review
description: Use when reviewing a diff that touches auth, input handling, file paths, queries, secrets, or anything reachable from the network. Finds the classes of bug that do not announce themselves in tests.
---

# Security review

Functional tests exercise the paths you thought of. Security bugs live in the paths
you did not. Review by threat class, not by reading the diff top to bottom.

## Classes to walk, in order of how often they bite

**1. Trust boundary.** For every input: where does it come from, and what is it
allowed to be? Anything from a request, a file, an env var, a model response, or a
third-party API is untrusted. Validate at the boundary and keep the validated form.

**2. Injection.** Any string that reaches an interpreter — SQL, shell, HTML, path,
template, regex — must be parameterised or escaped by construction, not by
remembering to escape at the call site.
- SQL: bound parameters only. String concatenation with a comment saying "safe
  because internal" is where breaches begin.
- Shell: argument arrays, never a formatted command line.
- Paths: resolve, then assert the result is inside the intended root. `..` is not
  the only way out; symlinks and absolute inputs are the others.

**3. Authorisation.** Authentication asks who; authorisation asks whether. Check
the second on every handler, including the ones "only the admin UI calls". Object
ids in a URL are user input — verify ownership, do not infer it.

**4. Secrets.** No credentials in code, in logs, in error messages, in commit
history, or in a screenshot. Log the shape, never the value. If a secret has ever
been committed, it is burned — rotate it, do not delete the line and move on.

**5. Resource limits.** Unbounded reads, unpaginated queries, missing timeouts and
unlimited upload sizes are availability bugs. An endpoint that reads a whole table
into memory is a denial of service with extra steps.

**6. Error behaviour.** Fail closed. On an unexpected error, deny and log — never
default to allow. Do not return stack traces or internal ids to a caller.

## How to report a finding

State the concrete failure: input, the path it takes, and what breaks. "Missing
validation" is not actionable; "an empty `role` skips the branch at line 88 and the
request is treated as admin" is. Include the smallest reproducing case, and rank by
what an attacker can actually do — not by how easy the fix is.

## Do not

Do not gate a diff on a theoretical issue with no reachable path; say it is
theoretical. Do not rewrite working code for style under a security label. Do not
claim something is exploitable without having traced the path.
