# Accessibility checklist (manual)

Owner: P0-28 (Senior Front-End Developer). Target: WCAG 2.2 level AA, a release gate ([design language](design-language.md#reduced-motion-keyboard-and-screen-readers), A11Y-1 to A11Y-30). The automated checks (axe, screenshots) are P0-43; this list is what a person does with a keyboard and one screen reader before the Accessibility gate is signed. The player's behaviour is described in [player architecture](player-architecture.md).

How to use it: open the toy lesson and a lesson with a violation (the idempotency lesson). Do each section in the light theme and the dark theme. Write pass, fail or n/a against each item, with the date, the browser and the screen reader. A fail names the item and what happened.

## Setup

- [ ] Browser, version and operating system noted.
- [ ] Screen reader and version noted (NVDA with Firefox or Chrome, VoiceOver with Safari, or TalkBack).
- [ ] Single-key shortcuts setting is on; the page is at 100% zoom, then again at 200% and 400% (text reflows, nothing is clipped).

## Keyboard only

- [ ] Tab from the top of the page reaches the player. The order is: "Play the lesson" (before the first play), scene nodes (by zone, then left to right), the deck, step card, question, then the script (A11Y-11).
- [ ] The player takes no focus on load and binds no key on the host page (A11Y-22).
- [ ] Focus is visible on every control and node: a 2 px ring, offset 2 px, not hidden by a sticky bar (A11Y-25, A11Y-26).
- [ ] Right and Left step; Space plays and pauses; Home restarts; End goes to the last step; 1 to 9 jump; T opens the transcript; ? lists the keys (A11Y-20).
- [ ] With the cursor in a text field inside the page, none of those keys act (A11Y-21). With "single-key shortcuts" off, none of them act, and every control still works with Tab, Enter and Space.
- [ ] On the scrubber, the arrows move the playhead and do not step the player twice (A11Y-23).
- [ ] Every action that can be done by dragging can be done by a click and by the keyboard (A11Y-28).
- [ ] Where a page shows the timeline, its marks are one tab stop: Tab enters the track once, the arrows, Home and End move along the marks, and Enter or Space selects. Those keys do not also step the player.
- [ ] Where a page shows the timeline, Enter on a mark seeks to its step and moves focus to the related node (TL-11).
- [ ] Every control, node and timeline mark has a pointer target of at least 24 by 24 CSS px, or has 24 px clear around it (WCAG 2.5.8). Check the marks of a dense track (the idempotency lesson), at 100% and at 200% zoom.

## Reflow, spacing and contrast

- [ ] At a width of 320 CSS px (or 400% zoom of a 1280 px window) the page needs no sideways scrolling except the scene and the timeline track, which scroll inside their own box; the card, the transport and the transcript reflow, with nothing cut or hidden (WCAG 1.4.10).
- [ ] With text spacing raised (line height 1.5, paragraph spacing 2 times the size, letter spacing 0.12 em, word spacing 0.16 em, for example with a bookmarklet or extension), no text is cut off or overlaps (WCAG 1.4.12).
- [ ] Text has a contrast of 4.5 to 1 at least (3 to 1 for text of 24 px or more), and the parts of a control, a mark or a node that show its state have 3 to 1 against what is behind them, in both themes. A mark not yet reached is still readable (WCAG 1.4.3, 1.4.11).
- [ ] Anything that appears on hover or focus (a tooltip, an abbreviation's expansion) can be dismissed with Escape, can be hovered over without it vanishing, and stays until dismissed (WCAG 1.4.13).
- [ ] The visible text of each control is part of its accessible name: say "Transcript", "Next", "More" to a voice-control tool and the control answers (WCAG 2.5.3).

## Screen reader

- [ ] The scene is announced as a group named "Scene: <lesson title>" (A11Y-11).
- [ ] Each node is announced with its actor, icon, zone and state, for example "Payments API, payments service, Services zone, state: replaying" (A11Y-12).
- [ ] Edges and packets are not stops, and what they show is in the node names, the live region and the transcript (A11Y-13).
- [ ] Each control has a name, a role and its state (play or pause, pressed speed, expanded sheet, checked outcome) (A11Y-14).
- [ ] When a step begins, the polite region says "Step n of N. <Card type>. <Title>." and nothing else (A11Y-16). Packets, chips and rows are silent (A11Y-17).
- [ ] A violated invariant is announced once, assertively. Scrub back before it and forward again: it is announced once more (A11Y-18).
- [ ] While the scrubber is dragged or arrowed, nothing is announced, a violation included; when it rests (the pointer is released, or the key is), one announcement (A11Y-19).
- [ ] Amounts are read as the amount then the currency code (for example "120.00 EUR"), and Dr and Cr are read as "debit" and "credit" (K-23).

## Transcript

- [ ] T and the Transcript button open it; it is an ordered list of steps with the card text and a table of events (A11Y-8, A11Y-10).
- [ ] It marks the current step. Every event, state change, amount and violation the animation shows is in it, in full (A11Y-7, K-24).
- [ ] A learner who never sees the scene can answer each "Decide" question from the transcript and the step cards.
- [ ] Each row's Show button is at least 44 px and moves the scene to that event. Focus goes to the node of the event (or the first node when it has none), so it is never left on a closed dialog or the page (TL-11, WCAG 2.4.3).
- [ ] Escape closes it and focus returns to the control that opened it (A11Y-24). If that control is gone (a card button after the step changed), focus goes to the Transcript button.
- [ ] With the Transcript off (`a11y="off"`), no button, key or "in the transcript" link offers it.

## Message inspector

Use lesson B1, steps 6 and 9, and lesson A1, step 4.

- [ ] I opens the panel on a marked step, and the focus goes to its name. Escape closes it, and the focus goes back to the "Inspect message" button (INS-26, INS-28).
- [ ] With the keyboard only: reach each control, open a value detail, use Request and Reply, Changes only and Compare with. The arrow keys still step the lesson (INS-27).
- [ ] The mark is the first word of a marked row, for example "Removed, X-Customer-Id" (INS-24).
- [ ] An open detail reads the note first, then the type and "Set by". A field with no note has no empty stop.
- [ ] The status line speaks after a control of the panel only, with the totals of the marks (INS-30).

## Cloud control and cloud table

Use lesson E2 on Google Cloud, and the main page.

- [ ] The control is announced as a navigation named "Cloud", with four links. The link of this page is announced as the current page (CLD-1).
- [ ] A box gives its service name, its job, its zone and its state, for example "Apigee, Open banking API, Services zone". The transcript uses the same service name.
- [ ] In the table, a cell is announced with its job and its cloud. The column of this page has the words "This page".
- [ ] In forced colours, the selected cloud looks different from the 3 others.

## Reduced motion

- [ ] Turn on "reduce motion" in the operating system, reload; then use the player's own setting with the system setting off. Both give the same result (A11Y-1).
- [ ] No packet travels and nothing changes position. A message shows its lit route and an order badge, numbered from 1 in each step, with concurrent messages sharing a number (A11Y-3, A11Y-4).
- [ ] Changes are a crossfade of 120 ms at most (A11Y-2). The still frame holds every state, amount and order that full motion shows (A11Y-5).
- [ ] Continuous play advances one step at a time and holds each at least 2 seconds of playing time (A11Y-6).

## Full screen

- [ ] The Full screen button and the key `W` open the full screen view. Every control still works by keyboard.
- [ ] The view shows the scene, the step card, the question and the controls (FSV-2). The controls stay in view while the cards scroll (FSV-3).
- [ ] Tab goes only to controls of the view. Escape, `W` and the button leave it. The focus is then on the button (FSV-4, FSV-5, A11Y-24).
- [ ] The key list and the transcript open on top of the view.

## Colour and contrast

- [ ] In both themes, state is never colour alone: each state has a glyph, an outline style or a label (PAL-2).
- [ ] In forced-colours mode every node, mark and control is still visible, and the focus ring remains.

## Sign-off

| Date | Reviewer | Browser and screen reader | Result | Notes |
| ---- | -------- | ------------------------- | ------ | ----- |
|      |          |                           |        |       |
