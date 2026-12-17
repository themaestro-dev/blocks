# Working in this repository

This is the public repository of the maestro method's shared building blocks (`packages/<name>/`), part
of the method published at themaestro.dev. Read `README.md`, then `CONTRIBUTING.md`.

## Rules

- **Nothing of any tenant's.** No tenant's name, host, account id, person, client or employer in a file,
  a commit message, a branch name, an author field or a workflow. Examples use invented names (`acme`,
  `example.test`). The deny list is the secret `TENANT_DENY_LIST`: never write it, print it or ask for it.
  A commit's author is the contributor's GitHub noreply address.
- **Secrets by name only.** `NPM_TOKEN` and `TENANT_DENY_LIST` are repository secrets. A workflow names
  them; none prints them or writes them to a file. A job for a fork's pull request gets none.
- **Every job runs on `ubuntu-latest`.** No self-hosted runner, anywhere; `tests/workflows.test.ts` fails if
  one is named.
- **Every action is pinned to a commit** (a SHA, with its version in a comment). Dependabot moves them.
- **Only `release.yml` publishes**, on a pushed tag `<package>@<version>` that is on `main`, with
  `id-token: write` and `npm publish --provenance`, and for exactly the package's own version. Never
  publish by hand and never add another path to the registry.
- **`main` takes pull requests only**, with the seven checks required. A person merges; never enable
  auto-merge, and never merge your own work without their word.
- **One package, one job.** A package has a `package.json` with its version, a `CHANGELOG.md` and an
  `ADOPT.md`. The registry scope is named only in each package's `name`.
- **TypeScript, ESM, Node 22 and later.** Dependencies are few, pinned and pass `npm run licenses` and
  `npm run audit`.

## Before you push

`npm ci && npm run typecheck && npm run build && npm test && npm run lint && npm run licenses && npm run audit`,
and gitleaks if you have it.
