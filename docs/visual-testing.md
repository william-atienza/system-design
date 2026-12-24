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
- Lesson B1 also has an image of compare mode, at 1280 and 375 px. It shows the failure step.
- The images show reduced motion only. There is no image for simulated colour vision yet.

The list comes from the lesson files. A lesson is in the list when its status is not `draft`. When you publish a lesson, only its images are new. Do not edit a list.

## How the comparison works

- Each page has a fixed clock, a fixed window, loaded fonts and no animation that runs.
- Each page sees a network connection, also on a machine with no network. So the offline banner does not open.
- The browser draws text with no hinting, whatever the font settings of the machine are. Three browser switches in the test file do this.
- The browser draws each tile of the page in full (`--disable-partial-raster`). Without this switch, the curve of a border changes from run to run.
- No pixel may differ (`maxDiffPixels: 0`).
- The colour threshold is 0.01. It is a small margin for a different processor. The table shows its limits.
- Playwright does not count a pixel that it finds to be only edge smoothing.
- A failed test does not run again.
- One test fails if an image is missing or is not in the list.
- Two tests prove the comparison. One moves the step list by one pixel. One changes a colour by 3 levels.

Each colour channel has 256 levels. The eye sees blue the least, so the threshold lets blue change the most.

| Change                    | Passes up to | Fails from |
| ------------------------- | ------------ | ---------- |
| All three channels (grey) | 2 levels     | 3 levels   |
| Green only                | 3 levels     | 4 levels   |
| Red only                  | 4 levels     | 5 levels   |
| Blue only                 | 7 levels     | 8 levels   |

The comparison does not find a smaller change. If you change a colour token by fewer levels, renew the images by hand: delete the images that show the colour, then run the command below.

## Renew the baselines

Renew a baseline only when the change on the page is correct.

1. Merge `main` into your branch.
2. Use Ubuntu 24.04, the system of the CI job.
3. Use the browser of the pinned Playwright version. If you use a different installed browser, set `E2E_CHROMIUM` to its path. Its major version must be the same.
4. Run this command:

   ```sh
   tools/visual/renew.sh
   ```

5. Look at each image that Git shows as changed.
6. Commit the images. Write the reason for the change in the pull request.
7. Push. The `e2e` job in CI is the final check.

The command first prints the versions of the system and the browser, and the versions in CI. It stops if the system or the major version of the browser is different. Then it builds the site and writes only the images that changed. It makes the files smaller without loss. It deletes the images that are not in the list. Then it compares all the images again.

If the site is already in `packages/site/dist`, add `--no-build`.

### The order of two pull requests

Each pull request can pass, and the images on `main` can still be old after both merge. CI compares a pull request with the `main` of that time. Obey these rules:

- Merge `main` into your branch first. Then renew the images. Then push. Do not renew before the merge.
- If a different pull request that changes a page merges before yours, do the three steps again.
- If Git shows a conflict in an image, take the image from `main`. Then renew.
- If your pull request fails on a page that it does not change, the images on `main` are old. Renew them in your pull request, and write this in its text.

## Find the cause of a failure

The CI log names each image that is different and gives the number of pixels. CI does not keep the images of a failed run. To see the difference, build the site and run the tests on your computer:

```sh
tools/preview/build-site.sh preview
pnpm e2e e2e/visual
```

Playwright writes the new image and an image of the difference in `packages/site/test-results/`.
