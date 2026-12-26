# ADR-018: Provider icons in cloud views

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** the owner (request of 2026-12-25), Product and Team Lead (author), Solution Architect (architecture gate), Principal Software Engineer (peer review), Application Security Engineer (second key on `docs/adr/`)
- **Task:** P1-330
- **Review date:** 2027-06-25 (new icon releases of the three providers; a new reading of the terms)
- **Supersedes / Superseded by:** none. It amends [ADR-017](ADR-017-cloud-services-in-lessons.md) rule 14 (the logo part) and rule 18 (one new token). It amends [ADR-006](ADR-006-technology-list-and-lab-languages.md) rule 4 only for the icon of a cloud service on a box of a cloud view.
- **Amendments:** dated lines only (see README). 2026-12-25, after the first review:
  - **No Google icons for now.** The brand page of Google has "Product icons" under the words "Ask first". The owner chose, verbatim: "Drop the Google icons for now". So the six Google files, their record and their `icon` rows are out, by rule 14. A Google Cloud box shows the service name and the neutral icon. The icons can come back when Google gives its permission. Where this record names Google icons below, it describes that later case.
  - **Credit.** The credit of rule 13 is on the AWS and Azure pages, and names the two owners. A Google Cloud page has no provider icon and no credit.
  - **Azure names.** The FAQ of the Azure icons asks for the full name of the service near its icon. The box shows a short label, for example "Blob Storage". The table of the page has the full name.
  - **Gradients.** Some provider icons have a gradient. This is an exception to **ID-1** and to rule 4 of ADR-009, only for the pixels of a provider icon. A redrawn icon would break rule 6.
  - **Field name.** `logo` is only the name of the compiled field. It holds the icon of a service, never a company logo.
  - **The nearest service (rules 2 and 11).** The owner asked, verbatim: "How about the forwarder and failover controller? I thought there's an AWS/Azure/GCP counterpart? Why it has no icons?" Then the owner said "ok" to this offer: keep "Your code" and add the nearest service with its icon. A row with `own_code = true` can have `nearest` with a label, an official name and an optional icon. Line 2 of the box is then "Your code + Route 53", with the icon of 16 px at its end (**CLD-29**). The box keeps the neutral icon in its tile. The compiled actor has the optional field `nearest` for the icon. Google Cloud gets the name only.
  - **The boxes with a nearest service.** The forwarder of G3 and G4: Amazon Route 53, Azure Traffic Manager, Cloud Load Balancing. The failover controller of G3 on AWS: Amazon Application Recovery Controller. On Azure and Google Cloud, the controller calls the failover function of the database. The database is already on two boxes, so the controller names no second service. The relay of D1 has no nearest service.

## Context

On 2026-12-25 the owner wrote, verbatim: "also, since we have AWS, Azure, GCP, maybe we use the logo/icon of their cloud services in the lesson."

ADR-017 rule 14 and ADR-006 rule 4 say that a product name is plain text with no logo. The design language says the same (**CLD-23**, **ICO-4**). So the request needs a decision that amends them.

The details below are a ruling of the Product and Team Lead. The owner can change each one.

Four forces set the limits:

- **Terms of the providers.** Each provider publishes icons of its services for architecture diagrams. Each one forbids a change of an icon. The terms are in [Terms](#terms-read-on-2026-12-25).
- **The dimming rule.** A dimmed box takes one quiet colour (**PAL-12**, **ICO-3**). An icon of a provider must keep its colours.
- **Script budget.** On A1, A2 and B1, row 1 of ADR-014 had 341 B free before this change.
- **The dist check.** `check-dist` permits no `<img>` on a page. It refuses the SVG files of the providers, because they have `style`, gradients and `url()`.

This is not legal advice. No lawyer read the terms or this record.

## Decision

1. **Where.** In a cloud view, a box of form 1 (service, **CLD-5**) shows the icon of its service. The icon is in the place of the neutral actor icon.
2. **Where not, on a box.** A "Your code" box and a box with a kept name keep the neutral icon. A General page does not change.
3. **Where not, on a page.** No provider icon is in the timeline, the transcript, the hop list or a home card. The table of the three clouds has none. The cloud control keeps its four text links, with no company logo (**CLD-2**).
4. **Size.** The tile keeps its size: 30 px in a node and 24 px in a store. An AWS icon has its own square and fills the tile. An Azure or Google icon takes 20/24 of the tile, in the centre.
5. **White tile.** The tile of a provider icon is white in each theme. The token is `--ls-color-logo-tile`, `#ffffff`. It is the one new token.
6. **No change of an icon.** The site does not recolour, crop, turn, round or fade an icon. It only draws the icon at the size of rule 4.
7. **A dimmed box.** A dimmed box keeps its icon in full colour on the white tile. Its name, its job and its outline dim. Forced colours give the same result. This is an exception to **PAL-12** and **ICO-3**.
8. **The name stays.** The service name is always beside the icon. The icon is decorative and has `aria-hidden`. The accessible name of the box does not change (**CLD-11**).
9. **The files are PNG.** An AWS or Google file is the official PNG, byte for byte. Azure publishes SVG only. Each Azure PNG is that SVG drawn at 144 × 144 px, with no other change.
10. **One record.** `packages/site/src/cloud-icons/icons.json` records each file: the source archive, its SHA-256, the download date, the terms and the digest of the file. `check-dist` accepts only a recorded file with its digest. A changed or unknown icon stops the build.
11. **Data.** A service row of `lessons/clouds.toml` can have `icon`. The compiled actor then has the optional field `logo`. `sdc check` refuses an icon that does not start with its cloud id. It refuses an icon on a row with `own_code`. A row with no icon shows the neutral icon.
12. **An icon shows its service.** Where a service has no own icon in the set of the provider, the row uses the nearest official icon. The record says so, and the credit text gives the rule. The list is in [Icons that are not the icon of the service](#icons-that-are-not-the-icon-of-the-service).
13. **Credit.** Each cloud page with a table names the three owners of the icons under the table. It says that the companies do not endorse the site. The `NOTICE` file names the icons, their owners and their terms. The icons are not under the licences of this project.
14. **Fallback.** To remove the icons of a provider, delete its `icon` rows and its files. Each box then shows the neutral icon. No other change is necessary.
15. **Nothing else changes.** Names stay plain text, with the trademark line. `check-dist` keeps each rule that it has. The technology list, the notes in `kb/` and the cloud code labs get no logo.

## Terms read on 2026-12-25

The Product and Team Lead read these pages on 2026-12-25. Some pages were read from stored copies.

| Provider     | Source                                                                                                    | What it says                                                                                                                                                                                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Azure        | <https://learn.microsoft.com/en-us/azure/architecture/icons/> and the PDF in the icon archive             | "Microsoft permits the use of these icons in architectural diagrams, training materials, or documentation. You may copy, distribute, and display the icons only for the permitted use unless granted explicit permission by Microsoft." Do not crop, flip, rotate or distort an icon. |
| AWS          | <https://aws.amazon.com/architecture/icons>                                                               | "We allow customers and partners to use these toolkits and assets to create architecture diagrams." The icons can go in whitepapers, presentations, data sheets and posters.                                                                                                          |
| AWS          | The AWS trademark guidelines                                                                              | A logo needs written permission. Fair use is plain text. AWS does not object to limited fair use for educational or non-profit purposes.                                                                                                                                              |
| AWS          | The README of the AWS Labs project `aws-icons-for-plantuml`, read through a copy at `awesome.ecosyste.ms` | That project gives its icons the licence CC BY-ND 2.0.                                                                                                                                                                                                                                |
| Google Cloud | <https://about.google/brand-resource-center/guidance/>                                                    | Unaltered product icons are permitted for educational purposes in textbooks or other standard teaching materials.                                                                                                                                                                     |
| Google Cloud | <https://about.google/brand-resource-center/guidance/>                                                    | The same page lists "Product icons" under "Ask first", with a link to the icon usage guidelines.                                                                                                                                                                                      |
| Google Cloud | <https://cloud.google.com/icons>                                                                          | Google offers the icons for diagrams and technical documentation.                                                                                                                                                                                                                     |

Three limits of this reading:

- **AWS licence.** Our files come from the icon archive of AWS, not from `aws-icons-for-plantuml`. The archive names no licence. That CC BY-ND 2.0 applies to our files is an inference, not a statement of AWS.
- **Google Cloud.** No page speaks of a public repository or of a free website. This is the weakest permission of the three, so no Google icon is in use (see the amendments).
- **Each provider can change its terms.** The review date is 2027-06-25.

## Icons that are not the icon of the service

| Box                     | Icon in use                               | Reason                                               |
| ----------------------- | ----------------------------------------- | ---------------------------------------------------- |
| Pub/Sub, Pub/Sub schema | Google category icon Data Analytics       | The current Google set has no own icon for Pub/Sub   |
| Workflows               | Google category icon Integration Services | The current Google set has no own icon for Workflows |
| Aurora DSQL             | Amazon Aurora                             | The AWS package has no own icon for Aurora DSQL      |
| Durable Functions       | Azure Functions                           | Durable Functions is a part of Azure Functions       |
| Schema Registry (Azure) | Azure Event Hubs                          | The registry is a part of Event Hubs                 |
| Glue Schema Registry    | AWS Glue                                  | The registry is a part of AWS Glue                   |
| EventBridge             | Amazon EventBridge                        | EventBridge Scheduler is a part of EventBridge       |
| Blob Storage            | Azure block blob                          | The icon in use from the Azure set is the block blob |

## Options considered

| Option                                                     | For                                                     | Against                                                                 | Verdict    |
| ---------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------- | ---------- |
| The official icon on the box, not changed, on a white tile | Answers the request; a reader knows the service at once | An exception to the dimming rule; three sets of terms to follow         | **Chosen** |
| Keep plain text only                                       | No terms to follow; no exception                        | Does not answer the request                                             | Rejected   |
| Icons in one colour, drawn by us from the official shapes  | Obeys **PAL-12** and **ICO-3**                          | Each provider forbids a change of an icon                               | Rejected   |
| The SVG files of the providers                             | Sharp at each scale; small files                        | `check-dist` refuses them; a change of an SVG is a change of the icon   | Rejected   |
| Icons also in the table and on the home cards              | The same sign in each place                             | `check-dist` permits no `<img>` on a page, and we do not weaken it      | Rejected   |
| Company logos in the cloud control                         | A fast sign of the cloud                                | A company logo needs written permission; **CLD-2** keeps text links     | Rejected   |
| Dim the icon with the box                                  | Obeys the dimming rule                                  | Opacity or a new colour changes the icon; **PAL-14** permits no opacity | Rejected   |

## Consequences

- Easier: a reader who knows a cloud finds its services by their icons. A box of own code looks different from a service.
- Harder: a dimmed box has one part in full colour. The white tile is bright in Vault. The scene is less quiet there.
- Cost: the player change takes 71 B gzip of row 1. The pages with the least room (A1, A2 and B1) are at 59,967 B of 60,000 B, with the full screen view of P1-152 and the nearest service.
- Cost: each icon is one more request for a PNG file on a cloud page.
- Limit: the Google Cloud view has no provider icons until Google gives its permission.
- Risk: the licence of the AWS files is an inference. If AWS objects, rule 14 applies.
- Limit: seven names show an icon that is not the own icon of the service (rule 12).
- Follow-up: P1-330 builds it. The check of 2027-06-25 reads the terms again and looks for new icon releases.

## Compatibility

A General page does not change by one pixel. The compiled lesson gains the optional field `logo` on an actor, and the cloud file gains the optional field `icon`. A file with no `icon` is valid and shows the neutral icons. No id gets a new name. ADR-014 keeps its two limits. ADR-017 keeps its other rules. ADR-006 keeps its gate, its count of 28 and its rule 4 for each other place.

## Open points

- A new service row needs an icon of the record. The author adds the file and its row in `icons.json` in the same pull request (authoring guide).
- A page that the browser stored keeps its icons with no network. The service worker stores each icon on first use, and the build id covers its bytes. If an icon does not load, the browser can show its sign of a broken image in the tile. The name stays.
- Pub/Sub and Workflows get their own icons when Google publishes them: the check of 2027-06-25.
