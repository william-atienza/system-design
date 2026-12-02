# Lesson fixtures

`sdc build` (P0-20) writes compiled lessons to `target/sdc/lessons/<id>/lesson.json`. When that folder does not exist, the site build reads this folder instead (`astro.config.mjs`, `SDA_LESSONS_DIR`).

`toy/lesson.json` is the compiled toy lesson (`lessons/toy-request-response/`), the data `sdc build` writes (the formatter may wrap it): lesson schema 1.1, the shape of `$defs/lessonJson` that `src/lib/lessons.ts` reads (P0-82). `test/sdc-build.test.ts` builds the toy lesson and fails when this copy holds other data, so it cannot drift from the compiler. To refresh it after changing the toy lesson:

```sh
cargo run -p sdc -- build
cp target/sdc/lessons/toy/lesson.json packages/site/fixtures/lessons/toy/lesson.json
```

The toy lesson is not part of the curriculum, so the catalogue shows it as the sample lesson and never counts it.
