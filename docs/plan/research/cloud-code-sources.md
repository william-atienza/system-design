# Cloud code for infrastructure parts: design record (2026-12-22)

This page supports [ADR-015](../../adr/ADR-015-cloud-code-for-infrastructure-parts.md). It holds the parts that stay out, the tools compared and the source of each fact. No SME has checked it. The task authors open each source again before use.

## Parts that stay out

| Part | Why it stays out |
|---|---|
| Compute: functions, container services and managed clusters | Statement 3 is false. P4-24 and P4-25 already show the container and the cluster rules. The fit notes cover `aws-lambda`. |
| Managed databases | Statement 2 is false for the cloud layer. The engine decides the isolation outcome, and the labs use PostgreSQL. |
| Managed Kafka and event hubs | Statement 3 is false. The labs' broker shows the same ordering and delivery behaviour. |
| Workflow services | Statement 3 is false. The saga lab shows the process manager. The fit notes cover `aws-step-functions`. |
| Networks, private endpoints and web application firewalls | Statement 4 is false at a useful size. A plan test cannot show a network path. The lab text names them as the next step. |
| Identity providers | Statement 3 is false. F12 teaches the flow with a generic authorisation server. |
| Hardware security modules | Statement 4 is false. No free emulator exists, and one module has a high standing cost. F4 teaches the concept. |
| Secrets managers | Statement 3 is false. The secure-coding lab (P4-18) already shows "Secrets from a vault" behind an interface. |
| Key service SDK calls | Statement 3 is false. P4-18 shows crypto through vetted libraries. The key service appears as configuration only. |
| Managed file transfer for bank files | The object store behind it carries the lesson (MF-06). |
| Content delivery, DNS and observability services | Statement 2 is false. They do not change a money outcome. |
| A third cloud | The owner request names AWS and Azure. A third cloud needs a new owner request. |
| AWS and Azure command-line scripts | Statement 4 is false. A script of commands needs an account to run. The lab text gives only the tear-down commands. |
| A new actor icon for the object store | No lesson changes, so no scene needs it. The icon family keeps 21 icons. |

## Tools compared for the infrastructure code

| Alternative | For | Against | Verdict |
|---|---|---|---|
| OpenTofu with two providers | One tool, open licence, plan tests with mocked providers | The licence is not on the project allow-list, so the tool needs an exception | **Chosen** |
| Terraform | The same language; many teams use it | The Business Source License 1.1 is not an open-source licence (verify in the dependency issue) | Rejected as the pinned tool. The lab files stay readable by its users. |
| CloudFormation for AWS and Bicep for Azure | The native tool of each cloud | Two languages and two toolchains. No offline plan for the AWS side. | Rejected |
| AWS CDK or Pulumi in a lab language | The code is in a lab language | A large dependency set for each language. The output is harder to review than a declaration. | Rejected |
| Command-line scripts | Short for one resource | Not declarative. No test with no account. | Rejected |

## Emulators

An emulator passes only if all five statements are true:

1. It needs no account and no token.
2. Its licence is on the project allow-list, or it has a recorded exception.
3. Its image has a digest pin.
4. It gives the correct answer for the one operation under test.
5. It is a prebuilt image. No lab build calls an interpreter to start it.

| Emulator | Licence | Account | Verdict |
|---|---|---|---|
| Azurite 3.38.0, for Azure Blob Storage | MIT | None | **Chosen** for the Azure adapter tests. |
| Floci, for Amazon S3 | MIT | None | First candidate for the AWS adapter tests. P4-79 checks statement 4. |
| Adobe S3Mock, for Amazon S3 | Apache-2.0 | None | Second candidate. It does not check a signed link. |
| LocalStack for AWS | Not open source for new releases | An account and a token since 2026-03-23. The free plan is for non-commercial use and includes no CI credits. | Rejected |
| Moto server, for AWS | Apache-2.0 | None | Not used. Its image runs Python in a lab job. This design reads ADR-011 rule 4 strictly. Escalate before use. |
| LocalStack for Azure | Preview; terms not final | Free preview | Rejected. It stores many settings and does not enforce them. |
| Azure Service Bus emulator | Proprietary terms | None | Not needed. The queue has configuration only. |

No emulator runs for the gateway, the key service or the queue. Only the plan tests cover them.

## Sources and facts

Read on 2026-12-22. P4-78 and P4-79 open each source again before use.

| Fact | Status | Source |
|---|---|---|
| LocalStack for AWS needs an account and a token for new releases since 2026-03-23. The free plan is for non-commercial use. | Verified | https://blog.localstack.cloud/localstack-single-image-next-steps/ |
| The LocalStack community edition was Apache-2.0 and gets no more updates. The free plan includes no CI credits. | Verified in a secondary source | https://www.infoq.com/news/2026/02/localstack-aws-community |
| LocalStack for Azure is a preview. It stores many settings and does not enforce them. | Verified in a secondary source | https://infoq.com/news/2026/10/localstack-azure-preview |
| Azurite 3.38.0 has an MIT licence and a public test key. It has opt-in blob versions. It has no immutability policy and no soft delete. | Verified | https://github.com/azure/azurite |
| OpenTofu 1.13.2 is of 2026-10-21. Later 1.13 patch releases exist. P4-79 selects the version. | Verified | https://github.com/opentofu/opentofu/releases |
| An OpenTofu test with a mocked provider and `command = plan` skips real provider calls. | Verified | https://opentofu.org/docs/cli/commands/test |
| A mocked provider still needs the provider plugin for its schema. | Not verified; from memory | P4-79 confirms |
| OpenTofu and the two providers have the MPL-2.0 licence. Terraform has the Business Source License 1.1. | Not verified; from memory | P4-79 confirms in the dependency issue |
| The AWS provider is at major version 6. | Verified by search title only | https://www.hashicorp.com/blog/terraform-aws-provider-6-0-now-generally-available |
| Floci has an MIT licence and needs no account or token. It lists S3 Object Lock, signed links, KMS and API Gateway. | Verified from its own text | https://raw.githubusercontent.com/floci-io/floci/main/README.md |
| Floci gives the correct answer for create-if-absent. | Not verified | P4-79 tests |
| Adobe S3Mock has an Apache-2.0 licence. It accepts a signed link and does not check it. | Verified | https://raw.githubusercontent.com/adobe/S3Mock/main/README.md |
| Amazon S3: a put with `If-None-Match: *` fails with 412 if the key exists. A concurrent delete can give 409. | Verified | https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html |
| Amazon S3 Object Lock: compliance mode stops each user, also the root user. Governance mode permits a bypass. Versions are necessary. | Verified | https://docs.aws.amazon.com/AmazonS3/latest/dev/object-lock-overview.html |
| Amazon API Gateway: usage-plan throttling and quotas are not hard limits. API keys are not for authentication. | Verified | https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html |
| Azure Blob Storage: no user can delete or shorten a locked retention policy. An unlocked policy is for tests. Version-level policies need versions. | Verified | https://learn.microsoft.com/azure/storage/blobs/immutable-storage-overview |
| The Azure SDK for Rust is stable since 2026-05-14, with `azure_storage_blob` 1.0. | Verified | https://devblogs.microsoft.com/azure-sdk/from-beta-to-stable-announcing-the-azure-sdk-for-rust-ga/ |
| The Azure SDK for Rust has no shared-key signer. It makes a signed link only with a user delegation key. It refuses a token credential on a URL that is not HTTPS. | Read in the crate source by the architecture reviewer | `azure_storage_blob` crate; P4-82 confirms |
| Moto has a server mode and a public image. | Verified | https://hub.docker.com/r/motoserver/moto |
| Azure API Management states accuracy limits for its rate limit across units. | From `docs/fit/technology-list.md`; not opened again | P4-78 confirms |
| The longest lifetime of a signed link, and the default gateway timeout, on each cloud. | Not verified | P4-78 cites the provider pages |
| The dedup window of an SQS FIFO queue, and the advice on dead-letter retention. | Not verified | P4-78 cites the provider pages |
| Key deletion waiting times, and the soft-delete and purge-protection behaviour of a key vault. | Not verified | P4-78 cites the provider pages |
| The licences of the AWS SDKs (Apache-2.0) and the Azure SDKs (MIT). | Not verified; from memory | P4-82 confirms in each dependency issue |

One reading in this design needs a second opinion. ADR-011 rule 4 says that no Python runs in "the lab builds of other languages". This design reads that rule strictly, so it uses no emulator image that runs Python. The leads can relax that reading for a prebuilt tool image.
