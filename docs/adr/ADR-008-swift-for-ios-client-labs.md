# ADR-008: Swift for iOS mobile client labs

- **Status:** Proposed
- **Date:** 2026-12-01
- **Deciders:** Solution Architect (author), Product and Team Lead (architecture gate, as the README requires when the Solution Architect is the author), Principal Software Engineer (peer review), Application Security Engineer
- **Task:** none; owner request of 2026-12-01 on owner decision 16
- **Review date:** 2027-06-01
- **Supersedes / Superseded by:** none. Extends [ADR-006](ADR-006-technology-list-and-lab-languages.md) rule 3; reverses nothing in it.
- **Amendments:** none (dated lines only; see README)

## Context

The plan draws a "Mobile app" actor in every customer-facing lesson ("Iconography for fintech actors") and has a "Mobile banking app" row in the security matrices (S1 to S3). No lab language stands behind that actor. Owner decision 16 names Java, Kotlin, Rust, Go and TypeScript, and ADR-006 rule 3 keeps that list "until a new owner decision adds" to it. Kotlin is in the list as a service-side JVM language only.

On 2026-12-01 the owner asked for the language developers use for iPhone apps, noting that Kotlin can already serve Android. Asked which iOS language, the owner answered: "add whichever is more used and popular in modern days". Together the two requests are the new owner decision rule 3 waits for. This ADR reads the criterion as Swift: it is the language Apple develops and documents for new iOS code, with SwiftUI as its current view framework, and Objective-C is the older language it replaced. P2-03 records a public, dated source for Swift's share of iOS development in the `swift` note; if none supports the reading, the note author labels `needs:arch`.

Three forces shape the scope:

- **Teaching value.** Several money failures start on the phone: a retry that mints a new idempotency key (MF-01, MF-02), a stale balance that prompts a second payment (MF-30), an amount that passes through a binary float (MF-46, MF-55). The security lessons rest on the device too: F11 teaches SCA, dynamic linking and device binding.
- **ADR-006 rule 4.** Apple's and Google's platform SDKs are proprietary. Rule 4 names commercial products only under five conditions, and the fifth is that no lab or CI image uses them.
- **Size.** The plan has 315 tasks. The addition must not move a milestone gate.

## Decision

1. **Swift is the mobile client lab language for iOS.** Its id is `swift`, with a note at `kb/languages/swift.md` (P2-03). It joins owner decision 16 as a sixth language with a narrower use: mobile client labs only. "The five lab languages" in the plan and in every task spec still means Java, Kotlin, Rust, Go and TypeScript. Swift is not a service-side lab language and gets no cell in a service-side lab task.

2. **Kotlin gives Android parity; it gets no second id.** `kotlin` stays one language note. Fit notes for `swift` carry one "Kotlin on Android" line per cell, and P4-63 rebuilds the mobile labs in Kotlin from the same test vectors. Parity is proven by shared JSON vectors under `labs/_shared/mobile-vectors/`, which both platforms replay. The Swift labs own the vectors: P4-63 adds none, and a missing case is raised on the Swift task so both platforms gain it.

3. **Mobile labs test logic, behind protocols, on Linux.** Each lab is a Swift package built with the open-source toolchain (Apache-2.0 with Runtime Library Exception). Lab code imports no Apple-only framework. Keychain, Secure Enclave, App Attest, push and the network are protocols with fakes written in the lab; the README shows the real platform call beside each protocol and cites the vendor's documentation. The Kotlin parity labs follow the same rule for Android Keystore and Play Integrity, with no Android SDK or emulator in CI. No macOS runner, Xcode project, proprietary SDK or view code is part of a lab. This keeps ADR-006 rule 4, condition five.

4. **Platform services are cited capabilities, not list entries.** Keychain Services, Secure Enclave, App Attest, Android Keystore and Play Integrity appear by name in the `swift` fit notes and the mobile stack note. Each mention meets ADR-006 rule 4: version stated, vendor documentation cited, plain text, no benchmark figures, no lab or CI image. They get no id in `docs/fit/technology-list.md`, so the gate, the categories and the count of 28 are unchanged.

5. **The client focus is fixed at eight topics.** Client labs (P4-61): idempotent submit that survives an app restart; retry with an unknown outcome shown as pending; an offline queue that keeps order and keys, expires entries and defers to server truth; decimal input and display. Security lab (P4-62): secure storage; public-key pinning with a backup pin and a tested rotation; step-up signing over amount and payee (dynamic linking); app attestation bound to a server nonce and judged by the server; push as a hint that carries no secret. Jailbreak detection, obfuscation and app shielding are out: they are named in the stack note and not built.

6. **Objective-C is legacy context only.** It is one line in the `swift` note and a row in the list's "Considered and left out". It has no id, no cells and no labs.

7. **SwiftUI is the named view layer, and it is not built in CI.** The `swift` note and each lab README name SwiftUI as the current iOS view framework and show how a SwiftUI view binds to the lab's view model. SwiftUI, UIKit and Jetpack Compose are not fit targets and no lab ships view code: a view layer does not change a money outcome, and SwiftUI is part of Apple's proprietary SDK, which rule 3 above and ADR-006 rule 4 keep out of lab and CI images.

8. **Six tasks carry the work.** P2-51 and P2-52 (fit and security fit notes) ship at M4 with the other fit notes. P4-60 to P4-63 (template and CI cell, client labs, security lab, Android parity) are "After M5" expansion work and gate no milestone. Three existing review tasks widen to cover the new fit notes: P2-06 audits the P2-51 cells and P2-07 reviews their extreme ratings, and P2-17 reviews the P2-52 notes. Their dates do not move. The labs name their reviews in their own definitions of done, by the methods of P4-26 and P4-31, because those tasks finish before the mobile labs start.

## Options considered

| Option                                                                 | For                                                                                         | Against                                                                                                                            | Verdict    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Swift packages on Linux, platform services behind protocols            | Honours ADR-006 rule 4; hermetic CI; the money and protocol logic is what the lessons teach | Real Keychain and attestation calls are shown in prose and not compiled; a learner wires them on a Mac                             | **Chosen** |
| Full iOS app with SwiftUI on a macOS runner                            | Closest to what a mobile team ships                                                         | Needs a proprietary SDK in CI against rule 4; slow, costly runner; most code would be views, which teach no money lesson           | Rejected   |
| Swift as a full sixth lab language, including service-side labs        | One rule for all languages                                                                  | Service-side Swift is rare in banks; every "five lab languages" task would grow by a fifth for little teaching value               | Rejected   |
| Fit notes only, no labs                                                | Smallest change                                                                             | Phase 4 exists because prose alone does not show the bug; the mobile actor would stay without sample code                          | Rejected   |
| Swift and Objective-C both                                             | Covers legacy iOS code bases                                                                | Objective-C adds no money lesson that Swift lacks; new banking app code is written in Swift                                        | Rejected   |
| A cross-platform toolkit (Flutter, React Native, Kotlin Multiplatform) | One code base for both platforms                                                            | Not what the owner asked for; adds a language or duplicates `react`; hardware-key and attestation calls still drop to the platform | Rejected   |
| A second id for Android Kotlin                                         | Separate fit cells per platform                                                             | Doubles the mobile cells for differences that fit in one line each; splits one language across two notes                           | Rejected   |

## Consequences

- Easier: the "Mobile app" actor has sample code behind it; F11 and the "mobile-first wallet" profile (P2-16) gain fit targets and a lab; Android teams get parity without a new language.
- Harder: one more toolchain to pin and one more ecosystem to scan (P4-60 adds the pin through a dependency issue, and a Swift job with advisory scan, SBOM, licence policy and secret scan to the lab security workflow of P4-19); mobile fit cells need Apple and Google documentation cited by OS version; the lab cannot prove a real device call compiles.
- Follow-up: P2-03 writes `kb/languages/swift.md`; P2-51, P2-52, P4-60, P4-61, P4-62 and P4-63 as specified in `docs/plan/tasks/`; P4-62 writes the Swift section of `docs/labs/secure-coding.md` (the P4-17 document); P2-06 and P2-17 now cover the Swift cells.

## Compatibility

Nothing existing changes meaning. No id is renamed or reused. Lab paths gain one `<language>` value, `swift`, used only under the `mobile-*` designs. The list's gate, categories, naming rule and count of 28 stay as ADR-006 sets them. Task counts rise from 315 to 321; M4 gains two tasks and no milestone gate moves.

## Open points

- ADR-006 is still Proposed, and its rule 3 now points here. If ADR-006 is accepted with different wording, the Solution Architect aligns the pointer.
- The public source for Swift's share of iOS development: P2-03, in the `swift` note.
- The exact Swift version and the toolchain image digest: P4-60, through a dependency issue.
- The banking-use source for the `swift` note: P2-03.
- Whether a cross-platform toolkit joins later: the Solution Architect, only if the audience asks, as decision 16 says for C# and Python.
