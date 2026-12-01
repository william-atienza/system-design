# Lesson fixtures

`sdc build` (P0-20) will write compiled lessons to `target/sdc/lessons/<id>/lesson.json`. Until it lands, the site build reads this folder instead (`astro.config.mjs`, `SDA_LESSONS_DIR`).

`toy/lesson.json` is the toy lesson (`lessons/toy-request-response/` in P0-20): a lesson record of the lesson schema (P0-18) plus the `prose` object the site reads (`src/lib/lessons.ts`). It is not part of the curriculum, so the catalogue shows it as the sample lesson and never counts it.
