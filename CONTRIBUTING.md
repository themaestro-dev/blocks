# Contributing

## What belongs here

A shared block: a package that does one job for any team, with nothing of one team's in it. If it only
makes sense for one tenant, it does not belong here.

**Nothing of any tenant's goes in this repository, ever**: no name, host, account id, person, client or
employer, in a file, a test, an example, a commit message, a branch name, an author field or a workflow.
Use invented names (`acme`, `example.test`). A check refuses a name or a host of its deny list, which is
a secret: do not try to learn it and do not write it down. If the check fails, it names the place; remove
the text from the file *and* from the commit that added it.

## Make a change

1. Branch from `main`; one change to one package where you can.
2. Change the package, its tests, its `CHANGELOG.md` and, if how to adopt it moves, its `ADOPT.md`.
3. Run `npm run typecheck && npm test && npm run lint` before you push. `npm run licenses` and
   `npm run audit` are the dependency checks.
4. Open a pull request. Its checks must pass, and a person merges it; there is no auto-merge.

A new package is a directory `packages/<name>/` of its own (copy `packages/example/`), with a `name` in
the registry's scope, a version, a `CHANGELOG.md` and an `ADOPT.md`, and a `repository` field with this
repository's `url` and the package's own `directory`, as `packages/example/package.json` has: without it
`npm publish --provenance` refuses the package, and the release workflow refuses it first. A dependency has to pass the licence
check; add a licence to `.licenses-allowed` only with a reason in the pull request.

## Release

Bump the package's `version` and `CHANGELOG.md` in a pull request. After it is merged, a person pushes the
tag `<package>@<version>` on the merge commit. See the README's *Release*.

## Commits

Say what changed and why, in the present tense. A commit written with an assistant ends with its
`Co-Authored-By:` line. Do not put a name, an email or a host that is not a public noreply address in a
commit.
