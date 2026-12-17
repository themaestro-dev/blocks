# Security

## Reporting a vulnerability

Report a vulnerability in a block through this repository's **private vulnerability reporting**:
the *Security* tab, then *Report a vulnerability*. Please do not open a public issue or pull request for
it, and do not include any secret or any third party's data in the report.

You will get an answer saying whether the report is accepted, and a fix is released as a new version of
the package with the advisory published once it is available.

## What is supported

The latest released version of each package. A fix is not backported unless the report says why a team
cannot move to the latest.

## How a release is made trustworthy

- A package is published only from a pushed tag, by a workflow on GitHub's own runner, with a provenance
  statement that names this repository, the commit and the workflow.
- Every action a workflow uses is pinned to a commit; a pull request's workflow never runs with a
  secret from a fork; `main` takes pull requests only, with its checks required.
- Every pull request is scanned for secrets, vulnerable and wrongly licensed dependencies, and for
  names or hosts that do not belong in a public repository.
