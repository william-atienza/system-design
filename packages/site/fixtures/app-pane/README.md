# Fixture: the customer-app pane (P1-144)

No published lesson uses lesson schema 1.2 yet, so the pane's e2e spec (`e2e/a11y/app-pane.spec.ts`) runs on this lesson, `pane`. It is the toy lesson as schema 1.2 with an `app` view on ten of its twelve steps (each screen of the closed set but `done-both`, and the three forms of `balance`), a step that carries a view (`compare`) and a step with no view yet (`stakes`).

- `src/lessons/pane-app-pane/` is the source: `lesson.toml`, `steps.en.md`, and the goldens of the toy lesson that `sdc build` needs to prove the run value (`payment` is the `amount` of the first send, 120.00 EUR).
- `lessons/pane/lesson.json` and `traces/pane/` are the compiled copy that the site builds a page from. `test/app-pane.test.ts` fails when they differ from `sdc build`.
- `tools/preview/build-site.sh preview` builds every `fixtures/<name>/lessons` folder as a site of its own into `dist/_fixtures/<name>/` (base path `<base>_fixtures/<name>/`). The Pages deployment never carries them.

The statement of `reply-lost` shows the amount twice: once as taken and once as `pending` (a hold and a posting, PANE-5; issue #267). The model has no balance, so the `balance` screens show the amount of the payment in its place.

To refresh the compiled copy after changing the source:

```sh
cargo run -p sdc -- build --root packages/site/fixtures/app-pane/src --out /tmp/pane
cp -r /tmp/pane/lessons /tmp/pane/traces packages/site/fixtures/app-pane/
pnpm prettier --write packages/site/fixtures/app-pane
```
