# architecture

The model of this repository's shared building blocks: their declared layer of the architecture map, written in [LikeC4](https://likec4.dev), for the product `blocks`. Like everything here it holds nothing of any tenant's.

| File | Holds |
|---|---|
| [`likec4.config.json`](likec4.config.json) | the project, named after the product: `blocks` |
| [`specification.c4`](specification.c4) | the element kinds, the tags, the relationship kinds and the metadata keys: the same definitions every product's model holds. A copy, changed in the method's repository first. |
| [`model.c4`](model.c4) | the product `blocks` and the blocks in it |
| [`views.c4`](views.c4) | the landscape (`index`) and the blocks inside `blocks` |

## Marking a block

A package another product may build on is an element inside `blocks`, named after its directory under `packages/`, tagged `#block`, with:

- `gives`: what a product gets by using it, a sentence;
- `contract`: the package and its version range, such as `@themaestro/mcp-connector ^0.2.0`. Change it when a release falls outside the range;
- `adopt`: the path of its `ADOPT.md`, from the repository's root;
- `topic`: the topic it answers, where it answers one. Optional; the three above are not.

Its id is `blocks/<name>`: what another product's stub names in `stub_of`, and what a choice names.

## The check

[`architecture.yml`](../.github/workflows/architecture.yml) runs on every pull request and every push to `main`, on GitHub's own runner, with no secret. It fails a model that does not parse, uses a kind, a tag or a relationship kind the specification does not define, or has a warning, and it fails a `#block` that lacks `gives`, `contract` or `adopt`, naming the element and what is missing ([`check-architecture.mjs`](../scripts/check-architecture.mjs)).

To run it here (Node 22.23.3 or later):

```sh
npx likec4@1.61.0 validate --max-warnings 0 architecture
npx likec4@1.61.0 export json --no-use-dot --project blocks -o /tmp/blocks.json architecture
node scripts/check-architecture.mjs /tmp/blocks.json
npx likec4@1.61.0 start architecture      # the views in a browser
```

The check loads nothing. This repository is public and cannot call a private repository's workflow, so the load of this model is run from the repository that deploys the map, which reads a commit of `main` here.
