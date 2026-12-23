# Visual testing

A screenshot baseline is an image of a page that a reviewer accepted. The `e2e` job in CI takes each screenshot again and compares it with its baseline (P0-43). If a pixel is different, the job fails.

## What the images show

| Page                        | Themes          | Images for each width and theme                                           |
| --------------------------- | --------------- | ------------------------------------------------------------------------- |
| Home page                   | Sheet and Vault | the full page                                                             |
| Toy lesson                  | Sheet and Vault | the first step (the full page), the failure step and the last step        |
| Each other published lesson | Sheet           | the first step, the failure step and the last step (the player and cards) |

- The widths are 1280, 768 and 375 px (RSP-10).
- The failure step is the last step with a `failure` card. A lesson with no such card uses its last step in the part `alternatives`.
- The player image does not contain the message list or the step text of a lesson. The full page of the toy lesson shows these parts.
- The images show reduced motion only. There is no image for simulated colour vision yet.

The list comes from the lesson files. A lesson is in the list when its status is not `draft`. When you publish a lesson, only its images are new. Do not edit a list.

## How the comparison works

- Each page has a fixed clock, a fixed window, loaded fonts and no animation that runs.
- The browser draws text with no hinting, whatever the font settings of the machine are. Three browser switches in the test file do this.
- No pixel may differ (`maxDiffPixels: 0`).
- The colour threshold is 0.01. It lets the browser round a blended colour by 1 or 2 levels of 255. A grey that changes by 3 levels fails.
- Playwright does not count a pixel that it finds to be only edge smoothing.
- A failed test does not run again.
- One test fails if an image is missing or is not in the list.
- Two tests prove the comparison. One moves the step list by one pixel. One changes a colour by 3 levels.

## Renew the baselines

Renew a baseline only when the change on the page is correct.

1. Merge `main` into your branch.
2. Use Ubuntu 24.04, the system of the CI job. Use the browser of the pinned Playwright version.
3. If you use a different installed browser, set `E2E_CHROMIUM` to its path. Its major version must be the same.
4. Run this command:

   ```sh
   tools/visual/renew.sh
   ```

5. Look at each image that Git shows as changed.
6. Commit the images. Write the reason for the change in the pull request.
7. Push. The `e2e` job in CI is the final check.

The command builds the site and writes only the images that changed. It makes the files smaller without loss. It deletes the images that are not in the list. Then it compares all the images again.

If the site is already in `packages/site/dist`, add `--no-build`.

## Find the cause of a failure

The CI log names each image that is different and gives the number of pixels. CI does not keep the images of a failed run. To see the difference, build the site and run the tests on your computer:

```sh
tools/preview/build-site.sh preview
pnpm e2e e2e/visual
```

Playwright writes the new image and an image of the difference in `packages/site/test-results/`.
