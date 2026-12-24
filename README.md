# blocks

Shared building blocks of the maestro method, published at [themaestro.dev](https://themaestro.dev).

**A shared block** is a small, versioned npm package that does one job for any team that takes it: it
has its own version, its own `CHANGELOG.md` and an `ADOPT.md` that says how to take it in, try it and
leave it. A team adopts a block by installing a version; it never copies the source in, and it never
needs anything of anyone else's to do so.

**This repository is public and holds nothing of any tenant's.** No tenant's name, host, account,
person, client or employer is in a file, a commit message, an author field or a workflow here, and
a check refuses one (see [CONTRIBUTING.md](CONTRIBUTING.md)). Examples use invented names.

## Layout

```
packages/<package>/       one block: package.json, src/, test/, CHANGELOG.md, ADOPT.md
packages/dashboards/      a dashboard as a stored definition, its validation, resolving, and the tools to compose one
packages/charts/          React components that draw a resolved dashboard with ECharts, in a product's own colours
architecture/             the model of the shared blocks, for the architecture map: see its README.md
examples/dashboards/      a static page that draws an invented dashboard with every kind; private, `npm run example`
packages/example/         an empty block that proves the layout; private, never published
scripts/                  the deny-list check, the release tag check and the architecture model's check
tests/                    tests of those scripts and of the workflow files
.github/workflows/        checks.yml and architecture.yml (every pull request) and release.yml (a pushed tag)
```

It is an npm workspace: TypeScript, ESM, Node 22 and later.

```
npm ci
npm run typecheck && npm test && npm run lint
npm run example        # builds the example page into its dist/
```

## Checks

Every pull request, and every push to `main`, runs these on `ubuntu-latest`, each a job of its own,
and `main` is protected: pull requests only, these checks required, a person merges.

| Check | What it does |
|---|---|
| `typecheck` | `tsc` over the repository and every package |
| `test` | builds every package, then runs the tests, which include a test over the workflow files: none may name a self-hosted runner, every action is pinned to a commit, only `release.yml` publishes |
| `lint` | ESLint |
| `gitleaks` | scans the whole history for secrets, with a pinned release checked against its digest |
| `audit` | `npm audit`, failing at high severity |
| `licenses` | refuses a dependency whose licence is not in `.licenses-allowed` |
| `deny-list` | refuses any name or host of the deny list, held as the repository secret `TENANT_DENY_LIST`, in a file, a path, a commit message or an author; it prints a place and an entry's number, never the entry |

Beside them, [`architecture.yml`](.github/workflows/architecture.yml) checks the [model of the shared
blocks](architecture/README.md) on the same events, with no secret: it fails a model that does not parse,
and a building block that does not say what it gives, its contract and how to take it into use.

A pull request **from a fork** gets no secret and cannot publish. Its `deny-list` job is skipped with a
notice, and the check runs again on the merge to `main`. On `main` and on a pull request from this
repository, the check fails if the secret is missing.

## Release

A release is a tag `<package>@<version>` pushed by a person, where `<package>` is the directory under
`packages/` (for example `connector@1.2.0`). `release.yml` then runs on GitHub's own runner:

- it checks that the tag is on `main`, that the package exists, is not private, has exactly that version in
  its `package.json` and names this repository in its `repository` field, and that its name is an npm
  package name;
- it builds and tests that package, and publishes that version with `npm publish --provenance`. The
  provenance statement names this repository, the commit and the workflow.

No other event publishes, and the workflow refuses a tag whose version differs from the package's.

Who may publish is held by GitHub, not by the workflow file alone, because a tag runs the workflow as it is
at the tagged commit:

- **The publishing job runs in the environment `npm`.** It admits only a tag matching `*@*.*.*`, and waits
  for its reviewer, the organisation owner, to approve each release. `NPM_TOKEN` is **that environment's
  secret, never a repository secret**: a repository secret is readable by a workflow on any branch.
- **A tag ruleset** restricts creating, updating and deleting any tag matching `*@*` to repository admins.

The registry scope is `@themaestro`, named in each package's `name` and nowhere else in the code. **The
scope and the secret `NPM_TOKEN` of the environment `npm` are the organisation owner's to create**: until
both exist, a release fails at its publish step and nothing is published. The secret is held by name only,
and no workflow prints it.

## Licence

MIT, in [LICENSE](LICENSE). Report a vulnerability as [SECURITY.md](SECURITY.md) says.
