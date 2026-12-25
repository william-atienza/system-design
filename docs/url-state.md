# URL state of a shared run

Owner: P1-23 (Senior Front-End Developer). Code: `packages/player/src/url-state/` (`fragment.ts`, `rerun.ts`), exported from `@sda/player/core`; the page side is `packages/site/src/player/seed.ts` and `rerun.ts` (the re-run script, emitted only on a page whose lesson names a module; a page that cannot re-run gets `no-rerun.ts`, which shows the one "cannot be re-run" notice for any `#v=` link). Related: [player architecture](player-architecture.md), "Simulation loader" and "Site mount"; the [fragment as hostile input](#the-fragment-is-hostile-input) below answers "S7. Threat model of the product" in the plan.

A lesson page can show its run at another seed. The learner changes the seed in the seed control and shares the page's address: whoever opens it sees the same run, byte for byte. The state lives in the URL **fragment**, the part after `#`. It is never the query string: a fragment is not sent to any server, and the page reads `location.hash` only.

## Format, version 1

```
#v=1&seed=43&s=naive-reply-lost&f=lose-reply
```

| Key    | Value                                                                        | Meaning                                                                                                                          |
| ------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `v`    | `1`. It comes first.                                                         | The version of this grammar. A fragment of another version is refused whole.                                                     |
| `seed` | An unsigned 64-bit decimal: `0` to `18446744073709551615`, no leading zeros. | The seed of the page: every scenario the lesson's steps use runs at it (see "What a re-run does").                               |
| `s`    | A scenario slug, at most 64 characters.                                      | The one scenario that `f` applies to. It must be a scenario the steps use.                                                       |
| `f`    | Fault ids separated by commas, at most 16, no repeats. May be empty.         | The faults of `s` that are **on**. Absent: the scenario's authored faults. Present and empty (`f=`): every fault off. Needs `s`. |

Every key is optional except `v`, each key may appear once, and the keys may come in any order. The page writes them in one order (`v`, `seed`, `s`, `f`), so one state has one spelling. `formatFragment` and `parseFragment` are inverses on every state the parser accepts.

A slug is lower-case letters and digits in words joined by single hyphens, starting with a letter (`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`). A fault id must be one that the named scenario declares in `lesson.toml`; an id the lesson does not declare is refused, never ignored.

A fragment that does not start with `v=` is not a run fragment. It is a step anchor such as `#step-reply-lost`, a step to open (below), or something else. The page shows no notice and does no re-run.

## The step to open, and the stored cloud

The cloud control (ADR-017) uses two more pieces of state. The code is in `packages/site/src/player/reading-list.ts` and `cloud-home.ts`.

- **`#at-step-<id>`.** The links of the control on a lesson page get this fragment, so another cloud opens at the same step. At load, the page compares the id with the ids of its own steps. A match goes to that step, paused. No match does nothing. The page never shows the fragment. The name is not `#step-<id>`, because a browser scrolls to that anchor and the scene goes out of view.
- **`sda-cloud`.** The control stores the selected view in `localStorage` under this key: `general`, `aws`, `azure` or `gcp`. Only the General home page reads it. It opens the matching cloud home page through the link that is already on the page. Any other value does nothing. No URL comes from the stored text. With no storage, the control works, and the page forgets the selection.

## The fragment is hostile input

Anyone can hand a learner a link. The parser (`parseFragment`) and the page therefore keep these rules, each tested in `packages/player/test/url-state/` (a fuzz-style run of 30,000 generated and mutated strings), `packages/site/test/seed.test.ts` and `packages/site/e2e/security/seed.spec.ts`:

- **Strict grammar, no partial acceptance.** Any problem refuses the whole fragment. There is no decoding step: a `%`, a space, a capital letter, a non-ASCII character or any character outside `a-z 0-9 - , = &` is refused, so no escape trick can reach a value. Unknown keys, repeated keys and a missing value are refused.
- **Bounded.** At most 512 characters after the `#` (a full state is under 200); the length is checked before anything else, so a megabyte fragment costs nothing. At most 20 digits of seed, checked against 2^64 - 1 with a `bigint`. At most 16 fault ids.
- **Never throws.** Any string, and any value that is not a string, gives a result. The parser builds arrays and strings only: no object is keyed by input, so `__proto__` and `constructor` have nothing to pollute (and the test checks `Object.prototype` after the fuzz run).
- **Never echoed.** A refusal is one word from a fixed list (`FragmentProblem`), and the learner reads a fixed sentence (`NOTICE_OF`). No part of the fragment is shown, not even escaped. The seed shown in the seed field is a value that passed the 64-bit check, set with `.value`.
- **Nothing reaches the DOM except through `textContent`.** The page has no HTML sink, no `style` write and no URL construction on this path (`test/seed.test.ts` scans the sources); the notice and the status line are set with `textContent`, and `csp:check` and the page's Trusted Types policy stay as they are.
- **Never a request.** The fragment chooses numbers and names that are checked against the lesson; the module address and digest come only from the build (#145), so a fragment cannot name a bundle.
- **A refused fragment plays the default run.** The authored traces play, exactly as built, and one polite line says why (see below). The learner's next re-run replaces the fragment.

| Problem                                                                                                                 | Sentence                                                                   |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Too long, bad characters, bad syntax, unknown or repeated key, bad scenario, too many faults, faults without a scenario | This link does not work. You see the default run.                          |
| Another version                                                                                                         | This link is for another version of the player. You see the default run.   |
| Seed not an unsigned 64-bit decimal                                                                                     | The seed in this link is not valid. You see the default run.               |
| A fault the scenario does not declare                                                                                   | This lesson does not have the fault in this link. You see the default run. |
| A scenario the steps do not use                                                                                         | This lesson does not have the run in this link. You see the default run.   |
| A lesson that cannot re-run                                                                                             | You cannot change the runs of this lesson yet. You see the default run.    |

The sentences are in `url-state/fragment.ts` (`NOTICE_OF`).

## What a re-run does

- **The seed belongs to the page** (batch 10 ruling 3). A seed change re-runs **every scenario the lesson's steps use** (`usedScenarios`: the default scenario, then each scenario a step plays) at that seed, and replaces all of their traces together. The lesson keeps one story on one seed: the naive part and the fix part never show two seeds. The default trace and the extra traces are loaded with one `player.load`, so each part keeps its own scenario (#167, #173).
- **A fault change belongs to one scenario.** The fragment names it with `s`, and `f` lists the faults that are on. The other scenarios keep their authored faults.
- **It goes through the verified loader.** Every run is `WasmLoader.run` on the module the build named, whose bytes were checked against the build's SHA-384 digest (#145). If any one run fails, **none** replaces anything: the authored traces play again, with the loader's notice (`NOTICES`), and the fragment is not rewritten.
- **A step whose marker is missing** (batch 10 ruling 4). A re-run can lack a marker that a lesson step binds to; a fault switched off removes the `retry` that a step names. Such a step is not bound to a nearby event, because that would make the card say something the trace does not show. It holds no events, so the scene holds, and its card, its line in the live region and its transcript entry say **"This did not happen in this run."** in place of the authored text (`card/missing.ts`).
- **The key on a B1 card follows the seed.** A random key is the right model (#173): the card text that quotes one comes from the run, which lane E of batch 10 carries as run values. A literal in prose would be wrong after a seed change.
- **Time.** The whole page re-run (the runs, the checks, the timelines of all scenarios and the first frame) is measured in `pnpm budget:perf`, row "toy/page re-run", against the 50 ms limit of the plan.

## Which lessons

Only a lesson in `RERUN_LESSONS` (`packages/site/src/player/wasm.ts`) carries a module reference, and only its page can re-run. Today that is the toy lesson. On every other lesson page, B1 included, there is no seed control (FLT-9), the fault deck's entry is **disabled with its reason** ("You cannot switch faults in this lesson yet."), a run fragment shows the sixth sentence above, and the authored traces play. A lesson joins the set only by a reviewed change (batch 9 ruling 4).

## Without WebAssembly

A browser with no `WebAssembly` gets the same disabled control with the reason "This browser cannot run the simulation. You cannot change the seed." The authored traces play, and the first frame never waits for any of this. If WebAssembly exists but the module cannot load (blocked, tampered with, offline), the control stays enabled, the re-run falls back, and the loader's notice shows in the polite live region.

## The seed control

A labelled text field "Seed" (a whole number, `inputmode="numeric"`), a "Re-run at this seed" button and a "Copy link to this run" button, in one form in the "More" menu of the deck (LSN-12). Each target is at least 44 by 44 px. They are native controls, so Tab, Enter and Space are the whole keyboard path; there is no pointer-only action. A seed that is not an unsigned 64-bit whole number is refused in words in a polite status line, the field gets `aria-invalid`, and nothing runs. A re-run that succeeds sets the fragment with `history.replaceState` (no new history entry per seed) and says "Every run of this lesson now uses seed N." in the status line. Copy puts the page's address on the clipboard; if the browser will not, the status line says to copy it from the address bar.

The control reads the fragment once at load and again on `hashchange`, so a link pasted into the same tab works the same way as a reload.

## The fault deck

Code: `packages/player/src/fault-deck/` (`faults.ts` is the DOM-free model, exported from `@sda/player/core`; `deck.ts` fills the section), wired in `packages/site/src/player/rerun.ts` (`wireDeck`). The page renders a "Fault deck" disclosure button, which is an entry of the "More" menu, and a panel under the stage card that holds a Close button and one toggle button per fault (FLT-2, FLT-3).

- **Only declared faults.** The list is the faults that `lesson.toml` declares for the scenario of the step in view, in file order, built from the compiled lesson and set with `textContent`. Nothing from the fragment is listed.
- **Each toggle is labelled and 44 px.** The label is the fault kind in words ("Drop", "Crash before commit", FLT-4), with "on target" added only when two faults of the scenario share a kind. A toggle is a button with `aria-pressed` and an ink fill when on, at least 44 px high and wide; it is `aria-disabled` (and keeps focus) while a re-run runs. Items are updated in place when the step changes, so focus stays on the toggle; the list is rebuilt only when the scenario in view changes while the deck is open, and focus returns to the same fault only while the scenario is unchanged; otherwise it goes to the panel's Close button, because a fault id can recur in another scenario with another pressed state (after a re-run the player returns to the first step). The fieldset keeps its legend. Below 640 px the panel is a bottom sheet (FLT-11). Close and Escape close it, and so does focus that moves on to the page behind it.
- **A toggle re-runs one scenario at the page's seed.** It calls the same `rerun` as the seed control with `{ scenario, faults }` (`faults` = the ids that are on after the toggle), goes through the seed control, which keeps the latest request only, returns the player to the first step, paused (FLT-7), announces the re-run once in the deck's status ("New run with Drop on service to client. 14 events. charged once: violated.", FLT-8), and writes `s` and `f` (`#v=1&s=naive-reply-lost&f=`). `seed` appears in the fragment only if the learner set one. The fragment names one scenario, so a toggle in a step of another scenario returns the earlier scenario to its authored faults.
- **Key `F`.** The player element hears the key, so it works only while the player has focus (and the single-key shortcuts setting is on). It opens the deck and moves focus to the first toggle; pressed again it closes the deck and returns focus to "More". Never in a text field.
- **Disabled with the reason.** On a lesson outside `RERUN_LESSONS` (B1 included) the button is disabled and the page says "You cannot switch faults in this lesson yet."; without WebAssembly, "This browser cannot run the simulation. You cannot switch faults." `F` then does nothing.

## Changing the format

A change that a version 1 reader would misread is version 2: `parseFragment` refuses an unknown version with its own sentence, so an old link never plays as something it was not. Add the new grammar here first, bump `FRAGMENT_VERSION`, and keep a reader for version 1 for as long as links of it may exist. The fault deck (P1-23 slice 2) writes `s` and `f` in exactly the format above; it changes no grammar, so the version stays 1.
