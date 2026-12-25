# ADR-017: Cloud services in lessons

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** the owner (request and approval of 2026-12-24), Product and Team Lead (author), Solution Architect (architecture gate), Principal Software Engineer (peer review), Application Security Engineer (second key on `docs/adr/`)
- **Task:** P1-302 to P1-320
- **Review date:** 2027-06-24
- **Supersedes / Superseded by:** none. It amends no accepted decision. It uses [ADR-006](ADR-006-technology-list-and-lab-languages.md) rule 4, [ADR-014](ADR-014-two-row-script-budget.md) and [ADR-015](ADR-015-cloud-code-for-infrastructure-parts.md) as they are.
- **Amendments:** dated lines only (see README). 2026-12-24, from the pilot build:
  - Open point "version number" (P1-304): the compiled lesson keeps its version. The new fields `cloud` and `scene.actors[].job` are optional, and a General lesson does not have them. The Solution Architect confirms this in the review of the pilot.
  - Open point "room in row 1" (P1-305): the room is there. A1, A2 and B1 have 341 B free. The link keeps the step, with the fragment `#at-step-<id>`.
  - Rule 9: the documentation of PostgreSQL (`www.postgresql.org`) is a provider source for a service that runs this engine.
  - Rules 5 and 9: a lesson with no row in the data file shows the General names and the sentence "This lesson does not have verified cloud names yet. It shows the General names."
  - Rule 9: one missing or old row gives the General names on the whole lesson page of that cloud.
  - Rule 13: a part that plays another declared run is not in the pilot. The first rollout task that needs it adds it.
  - 2026-12-25, rule 14: [ADR-018](ADR-018-provider-icons-in-cloud-views.md) puts the icon of the provider on a service box of a cloud view. The owner asked for it on 2026-12-25. It supersedes only the words "with no logo" for that icon. Names stay plain text, and the trademark line applies.
  - 2026-12-25, rule 6: a "Your code" box can name the nearest service on line 2, for example "Your code + Route 53" (ADR-018, **CLD-29**). The box still says that the team writes the code.
  - 2026-12-25, rule 18: ADR-018 adds one token, `--ls-color-logo-tile`. The plan gets no new actor icon and no new lesson.
  - 2026-12-25, rule 6: a box can name a part of a service that a second box shows. In E2, "Client limits" is "Usage plans" on AWS, because the gateway holds the limits ([ADR-019](ADR-019-service-options-in-cloud-views.md)).
  - 2026-12-25, rule 12: the part "Options on" the cloud of the page follows the table (ADR-019). The table stays the form for print.

## Context

On 2026-12-24 the owner wrote, verbatim:

1. "I was thinking how we can present all lessons using AWS, Azure and GCP using their own technologies/services instead of general services/termonologies and to show the audience of distinctions of each cloud provider in relation to payment"
2. "So instead of the lesson showing forwarder, the lesson will be showing the counterpart tecchnology for AWS, Azure and GCP. Instead of Gateway, it should show which gateway counterpart of those cloud provider"
3. "so maybe in the main page https://william-atienza.github.io/system-design/en/#lessons, beside the A Payment Path, there's an option to select AWS, Azure, GCP. Then appropriate lessons will be shown base on what user selected"

The owner then chose this option on a decision card: "Add it, and build the pilot: I add the tasks to the plan. The control and lessons A1, B3 and E2 are built after batch 25. Then work stops for your review."

The owner asked for the three clouds, the service names on the boxes and the control. The details below are a ruling of the Product and Team Lead. The owner can change each one.

Four forces set the limits:

- **Honesty.** A service name on a box tells the reader that the service behaves as the run shows. The documentation of a service often says otherwise. Examples are in the [design record](../plan/research/cloud-provider-view.md).
- **Script budget.** On `c7f20f6`, the pages of A1, A2 and B1 have 172 B free in row 1 of ADR-014. A cloud from the URL applies at load, so its code cannot be a feature script of row 2.
- **One actor name.** The scene, the transcript and the timeline use one name for a box on a page. A name cannot change from step to step without a schema change.
- **Names go out of date.** Providers change names, defaults and limits.

## Decision

1. **A lesson has four views.** They are General, AWS, Azure and Google Cloud, in this order. General is the default and is the content of today.
2. **Each cloud view is a static page.** `sdc build` writes one compiled lesson for each cloud. The site builds one page for each. No script changes the view of a page.
3. **The control is a set of four links.** It is on the home page beside the group name, and on the lesson page beside the title. The current view has `aria-current`.
4. **The URL names the view.** A lesson URL with no cloud is General. The control stores the selection. Only the home page reads the stored selection. A link from the control keeps the step.
5. **Each published lesson has each cloud page.** A lesson with no cloud box shows the General scene and the sentence "This design is the same on each cloud."
6. **A box has two lines in a cloud view.** Line 1 is the service name, 20 characters at most. Line 2 is the job. Own code, core banking, the card network, the processor and the mobile app keep their names. A job with no service on a cloud shows the job name, then "Your code".
7. **A service name makes two claims.** The service does this job. In each run of the page, it behaves as the run shows, unless a card sentence says how it differs.
8. **Each run has one claim for each cloud:** `same`, `differs` or `absent`. A claim that is not `same` has one sentence of 20 words or fewer. The sentence shows on the first step of the run.
9. **No verified claim, no service name.** If a row has no provider source, or its check is older than 180 days, the page shows the General name. The build does not fail.
10. **One data file holds the names and the claims.** It is `lessons/clouds.toml`. Each row has the label, the official name, the needed setting, the source URL and the check date. `sdc check` lints it. No `lesson.toml` gets a cloud field.
11. **The card text is one text for all views.** A cloud view adds only the sentences of rule 8.
12. **Each cloud page ends with a table of the three clouds.** The table is HTML. It is also the form for print and for a reader with no JavaScript.
13. **Three treatments.** Names only: each claim is `same`. Existing runs: a claim for each run, and a part can play another declared run. New runs: a model gets parameters for the cloud, and the runs get golden traces.
14. **Names follow ADR-006 rule 4.** They are plain text with no logo. Each statement cites the public documentation of the provider. The trademark line applies.
15. **Two gates.** The Technical Writer key applies to each name and sentence. The Fintech SME Reviewer reviews each `differs` and `absent` claim.
16. **The pilot comes first.** The pilot is the control and lessons A1, B3 and E2. It ends with a stop for the owner's review. No rollout task starts before the owner's word.
17. **A new lesson includes the three clouds from its first script.** The authoring guide gets this rule after the pilot (P1-320).
18. **Nothing else changes.** A box label is not a fit target, and the technology list keeps 28 entries. The cloud code labs of ADR-015 stay AWS and Azure. The plan gets no new lesson, no new actor icon and no new token.

## Options considered

| Option                                             | For                                                                                       | Against                                                                                              | Verdict    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- |
| A static page for each view, with data in one file | 0 B of script for the names; works with no JavaScript and in print; a link shows one view | 48 more lesson pages for each language; more captures                                                | **Chosen** |
| A switch in the page                               | One page for each lesson                                                                  | Its code does not fit row 1; ADR-014 does not permit it in row 2; all runs of all clouds in one page | Rejected   |
| Raise the limit of row 1                           | The switch fits                                                                           | ADR-014 rule 2 keeps the limit; the first load grows for each reader                                 | Rejected   |
| Cloud names in each `lesson.toml`                  | The names are near the scene                                                              | 16 copies of one name; one check date for each copy                                                  | Rejected   |
| A separate lesson for each cloud                   | Free text for each cloud                                                                  | Three more copies of each card; the copies drift                                                     | Rejected   |
| A table of services only, with no names on boxes   | Small; no claim on a box                                                                  | Does not answer request 2                                                                            | Rejected   |
| A service name on each box with no claim rule      | Fast                                                                                      | Tells the reader that a gateway is an exact limiter when its documentation says it is not            | Rejected   |

## Consequences

- Easier: a reader sees the design in the words of one cloud. The table shows where the three clouds differ for a payment.
- Harder: each name and claim needs a source and a new check each 180 days. The site has more pages to build and to test.
- Limit: no test runs a service in a cloud account. A claim rests on the documentation. The table says this.
- Limit: Google Cloud has service names in lessons, and no cloud code lab.
- Cost: the second box line takes script in row 1 on each lesson page. P1-305 sets the ceiling and frees the room.
- Follow-up: P1-302 to P1-311 (base and pilot), then P1-312 to P1-320 after the owner's word.

## Compatibility

A General page does not change: its URL, its scene, its text and its golden traces stay. No id gets a new name. The compiled lesson gains optional fields that a General lesson does not have. The fragment grammar of the URL state stays version 1. ADR-006 keeps its gate and its count of 28. ADR-014 keeps its two limits. ADR-015 keeps its 12 rules and its two clouds.

## Open points

- The version number of the compiled lesson with the new optional fields: P1-304, with a ruling of the Solution Architect.
- The room in row 1 for the box line and for the step in the link: P1-305. If the room is not there, the control opens the first step.
- A run for serializable with locks in B3: the SME gate P1-310 says if it is necessary.
- The name of the forwarder and of the lease store in G3 and G4: P1-316. The [design record](../plan/research/cloud-provider-view.md#words) says what each part does.
- The service for the schema registry in D7: P1-312.
- The Payment HSM row for lesson F4: the script task of F4. Google Cloud has no own service in the one source found, which is a third party.
