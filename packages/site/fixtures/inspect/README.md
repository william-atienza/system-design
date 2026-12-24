# The payload inspector fixture

A toy lesson with `inspect = true` on the steps that send a message (P1-280). The published lessons
get their marked steps in a later change, so the browser tests of the inspector use this page.
`tools/preview/build-site.sh` builds it to `/_fixtures/inspect/`. It is never part of the production
site.

- `src/`: the lesson source and its goldens.
- `lessons/` and `traces/`: the output of `sdc build`. `test/inspect.test.ts` fails when they do not
  agree with the source.

To make the compiled copy again, from the root of the repository:

```sh
cargo run -p sdc -- build --root packages/site/fixtures/inspect/src --out /tmp/inspect-fixture
rm -rf packages/site/fixtures/inspect/{lessons,traces}
cp -r /tmp/inspect-fixture/{lessons,traces} packages/site/fixtures/inspect/
pnpm exec prettier --write packages/site/fixtures/inspect
```
