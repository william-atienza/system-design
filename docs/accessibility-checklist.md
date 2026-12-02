# Accessibility checklist (manual)

Owner: P0-28 (Senior Front-End Developer). Target: WCAG 2.2 level AA, a release gate ([design language](design-language.md#reduced-motion-keyboard-and-screen-readers), A11Y-1 to A11Y-30). The automated checks (axe, screenshots) are P0-43; this list is what a person does with a keyboard and one screen reader before the Accessibility gate is signed. The player's behaviour is described in [player architecture](player-architecture.md).

How to use it: open the toy lesson and a lesson with a violation (the idempotency lesson). Do each section in the light theme and the dark theme. Write pass, fail or n/a against each item, with the date, the browser and the screen reader. A fail names the item and what happened.

## Setup

- [ ] Browser, version and operating system noted.
- [ ] Screen reader and version noted (NVDA with Firefox or Chrome, VoiceOver with Safari, or TalkBack).
- [ ] Single-key shortcuts setting is on; the page is at 100% zoom, then again at 200% and 400% (text reflows, nothing is clipped).

## Keyboard only

- [ ] Tab from the top of the page reaches the player. The order is: scene nodes (by zone, then left to right), step card, transport bar, timeline, then the rest of the page (A11Y-11).
- [ ] The player takes no focus on load and binds no key on the host page (A11Y-22).
- [ ] Focus is visible on every control and node: a 2 px ring, offset 2 px, not hidden by the bottom sheet or a sticky bar (A11Y-25, A11Y-26).
- [ ] Right and Left step; Space plays and pauses; Home restarts; End goes to the last step; 1 to 9 jump; T opens the transcript; ? lists the keys (A11Y-20).
- [ ] With the cursor in a text field inside the page, none of those keys act (A11Y-21). With "single-key shortcuts" off, none of them act, and every control still works with Tab, Enter and Space.
- [ ] On the scrubber, the arrows move the playhead and do not step the player twice (A11Y-23).
- [ ] Every action that can be done by dragging can be done by a click and by the keyboard (A11Y-28).
- [ ] Enter on a timeline mark seeks to its step and moves focus to the related node (TL-11).

## Screen reader

- [ ] The scene is announced as a group named "Scene: <lesson title>" (A11Y-11).
- [ ] Each node is announced with its actor, icon, zone and state, for example "Payments API, payments service, Services zone, state: replaying" (A11Y-12).
- [ ] Edges and packets are not stops, and what they show is in the node names, the live region and the transcript (A11Y-13).
- [ ] Each control has a name, a role and its state (play or pause, pressed speed, expanded sheet, checked outcome) (A11Y-14).
- [ ] When a step begins, the polite region says "Step n of N. <Card type>. <Title>." and nothing else (A11Y-16). Packets, chips and rows are silent (A11Y-17).
- [ ] A violated invariant is announced once, assertively. Scrub back before it and forward again: it is announced once more (A11Y-18).
- [ ] While the scrubber is dragged or arrowed, nothing is announced; when it rests, one announcement (A11Y-19).
- [ ] Amounts are read as the amount then the currency code (for example "120.00 EUR"), and Dr and Cr are read as "debit" and "credit" (K-23).

## Transcript

- [ ] T and the Transcript button open it; it is an ordered list of steps with the card text and a table of events (A11Y-8, A11Y-10).
- [ ] It marks the current step. Every event, state change, amount and violation the animation shows is in it, in full (A11Y-7, K-24).
- [ ] A learner who never sees the scene can answer each "Decide" question from the transcript and the step cards.
- [ ] Each row's Show button is at least 44 px and moves the scene and focus to that event (TL-11).
- [ ] Escape closes it and focus returns to the control that opened it (A11Y-24).

## Reduced motion

- [ ] Turn on "reduce motion" in the operating system, reload; then use the player's own setting with the system setting off. Both give the same result (A11Y-1).
- [ ] No packet travels and nothing changes position. A message shows its lit route and an order badge, numbered from 1 in each step, with concurrent messages sharing a number (A11Y-3, A11Y-4).
- [ ] Changes are a crossfade of 120 ms at most (A11Y-2). The still frame holds every state, amount and order that full motion shows (A11Y-5).
- [ ] Continuous play advances one step at a time and holds each at least 2 seconds of playing time (A11Y-6).

## Fullscreen

- [ ] The Full screen button enters fullscreen. Every control still works by keyboard.
- [ ] Tab moves through the player and out of it; Escape leaves fullscreen. There is no keyboard trap (A11Y-24).

## Colour and contrast

- [ ] In both themes, state is never colour alone: each state has a glyph, an outline style or a label (PAL-2).
- [ ] In forced-colours mode every node, mark and control is still visible, and the focus ring remains.

## Sign-off

| Date | Reviewer | Browser and screen reader | Result | Notes |
| ---- | -------- | ------------------------- | ------ | ----- |
|      |          |                           |        |       |
