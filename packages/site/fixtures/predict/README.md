# Fixture: the predict card (P1-143)

No published lesson uses lesson schema 1.2 yet, so the predict card's e2e spec (`e2e/a11y/predict.spec.ts`) runs on this lesson, `pred`. It is the toy lesson as schema 1.2 with two predict questions and an `app` view on five steps, so the companion row holds the pane and the card together.

- `first-attempt` asks what the app does after a lost reply; its reveal step is `retry-sent`, with `reply-lost` and `timeout-fires` between (a reveal three steps on).
- `key-found` asks what the service does with a repeated key; its reveal step is the next one, `replayed-reply`.
- `src/lessons/pred-predict-card/` is the source: `lesson.toml`, `steps.en.md`, and the goldens of the toy lesson that `sdc build` needs.
- `lessons/pred/lesson.json` and `traces/pred/` are the compiled copy that the site builds a page from. `test/predict.test.ts` fails when they differ from `sdc build`.
- `tools/preview/build-site.sh preview` builds every `fixtures/<name>/lessons` folder as a site of its own into `dist/_fixtures/<name>/`. The Pages deployment never carries them.

To refresh the compiled copy after changing the source:

```sh
cargo run -p sdc -- build --root packages/site/fixtures/predict/src --out /tmp/pred
cp -r /tmp/pred/lessons /tmp/pred/traces packages/site/fixtures/predict/
pnpm prettier --write packages/site/fixtures/predict
```
