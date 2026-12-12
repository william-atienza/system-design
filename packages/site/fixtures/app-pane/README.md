# Fixture: the customer-app pane (P1-144)

No published lesson uses lesson schema 1.2 yet, so the pane's e2e spec (`e2e/a11y/app-pane.spec.ts`) runs on this lesson, `pane`. It is the toy lesson as schema 1.2 with an `app` view on seven of its nine steps (every screen of the closed set), a step that carries a view (`compare`) and a step with no view yet (`stakes`).

- `src/lessons/pane-app-pane/` is the source: `lesson.toml`, `steps.en.md`, and the goldens of the toy lesson that `sdc build` needs to prove the run value (`payment-ref` is the `ref` of the first send, `tr-1`).
- `lessons/pane/lesson.json` and `traces/pane/` are the compiled copy that the site builds a page from. `test/app-pane.test.ts` fails when they differ from `sdc build`.
- `tools/preview/build-site.sh preview` builds every `fixtures/<name>/lessons` folder as a site of its own into `dist/_fixtures/<name>/` (base path `<base>_fixtures/<name>/`). The Pages deployment never carries them.

`payment-ref` stands in for an amount. A run value holds letters, digits, hyphens and underscores only, so it cannot hold `120.00 EUR` (issue #267).

To refresh the compiled copy after changing the source:

```sh
cargo run -p sdc -- build --root packages/site/fixtures/app-pane/src --out /tmp/pane
cp -r /tmp/pane/lessons /tmp/pane/traces packages/site/fixtures/app-pane/
pnpm prettier --write packages/site/fixtures/app-pane
```
