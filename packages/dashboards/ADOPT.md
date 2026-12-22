# Adopting @themaestro/dashboards

*Begun with the definition and its validation; the steps below are completed when the package is released.*

## 1. What it is for

A dashboard is a stored definition: which of a product's own queries each panel draws, as which kind, from which
columns, and where. This block holds that definition, its validation against the product's catalogue of queries, the
running of each panel's query, and the tools an assistant composes a dashboard with. It computes no figure, and a
definition never carries figures, code or markup.

It does not draw anything (that is `@themaestro/charts`), decide who may see a dashboard or a figure, or hold state.

## 2. What you need first

- **Node 22 or later**, ESM.
- **A catalogue of queries:** the figures your product offers, each with a name, a title, a description for a person
  and an assistant, the schema of its parameters, its columns and its `run`. A query reads only what the reader may see.
- Nothing secret. The block reads nothing from the environment.

## 3. How to take it in

1. Write your catalogue, or cite the decision that says which figures the product offers.
2. Add the package, pinned in your lock file: `npm install --save-exact @themaestro/dashboards`.
3. Make the catalogue with `defineCatalogue`, and read a definition with `validateDashboard(definition, catalogue)`.

## 4. How to try it

*To be written with the release.*

## 5. How to leave it

*To be written with the release.*
