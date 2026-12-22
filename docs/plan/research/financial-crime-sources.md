# Fraud module: research notes (2026-12-21)

Status key: **read** = the page was opened through a summarising fetch; **abstract** = only the abstract or summary page; **to verify** = known background or search listing, not opened. No SME has checked anything here. Lesson authors must open the primary source again.

## Loss figures
| Fact | Source | Status |
|---|---|---|
| UK 2025: 1.28bn GBP payment fraud (+4%). Unauthorised 703.4m (-5%); authorised push payment (APP) 576.4m (+19%), 248,070 cases; purchase scams 71% of APP cases; 1.68bn unauthorised fraud prevented; one-time passcodes socially engineered to register wallets | https://www.ukfinance.org.uk/news-and-insight/press-release/fraud-report-2026-press-release | read |
| EEA 2024: 4.2bn EUR, about 0.002% of value. Credit transfer losses 2.2bn (+16%); users bore about 85% of them, mainly from scams. SCA works where it was designed to, chiefly cards; card fraud 17x higher when the recipient is outside the EEA | https://www.ecb.europa.eu/press/pr/date/2025/html/ecb.pr251215~e133d9d683.en.html | read |
| UK reimbursement policy: independent review estimates APP losses 73m GBP a year lower than they would have been; 97% of in-scope claims reimbursed. This is a counterfactual estimate, so it does not contradict UK Finance's +19% (different scope and method). Good teaching case on reading fraud numbers | https://www.psr.org.uk/news-and-updates/latest-news/news/payment-fraud-falls-by-73m-following-psr-reimbursement-scheme/ | read |

## Rules and regulation
| Fact | Source | Status |
|---|---|---|
| UK: reimbursement cap 85,000 GBP per claim from 7 Oct 2024 | https://www.psr.org.uk/ps24-7-app-scams-reimbursement-confirming-max-level/ | read |
| UK: cost split 50:50 between sending and receiving provider | PSR PS23/3 | to verify |
| EU: Parliament approved PSD3 and the PSR on 15 Dec 2026; not yet in the Official Journal. PSR applies 21 months after entry into force. Mandatory transaction monitoring and fraud-data sharing; payee name check on all credit transfers (27 months); refund duty when the fraudster impersonates the customer's own provider | https://www.stibbe.com/publications-and-insights/what-changes-now-that-the-european-parliament-has-adopted-psd3-and-the | read |
| Philippines: BSP Circular 1213 under AFASA (RA 12010). Real-time fraud management system for larger providers with velocity, device and account change, geolocation, blacklist and behavioural checks. Limits SMS and email OTP (it does not ban every OTP). Transition ended June 2026 | https://sumsub.com/blog/jurisdictions/afasa/ ; https://www.corbado.com/blog/philippines-compliance | read, vendor pages; check the circular itself |
| Philippines: Circular 1215, disputed funds held up to 5 days, extendable by up to 25, then a court order; coordinated verification between institutions | same Sumsub page | read, vendor page |
| US: Nacha risk-based fraud monitoring for ACH, phase 1 on 20 Mar 2026, phase 2 June 2026; now includes receiving banks | https://www.nacha.org/news/new-nacha-risk-management-rules-now-effect | read |
| US: revised interagency model risk guidance (OCC Bulletin 2026-13, 17 Apr 2026) replaces the 2011 guidance. Generative and agentic AI are out of its scope. Simple deterministic rules are not "models" | https://www.occ.gov/news-issuances/bulletins/2026/bulletin-2026-13.html | read |
| EU AI Act: recital 58 says AI provided for by Union law to detect financial-services fraud should not be considered high-risk. Annex III duties now start 2 Dec 2027 | https://artificialintelligenceact.eu/recital/58/ ; https://www.orrick.com/en/Insights/2026/07/EU-AI-Act-Update-Digital-Omnibus-Finalizes-8-Compliance-Changes | read |

## Threat vocabulary
MITRE Fight Fraud Framework (F3), April 2026: extends ATT&CK with seven tactics: Reconnaissance, Resource Development, Initial Access, Defense Evasion, Positioning, Execution, Monetization. Techniques numbered F1XXX. https://ctid.mitre.org/blog/2026/04/09/fraud-fighters-unite-with-mitre-f3/ (read). Its page says "All rights reserved": check terms before reusing any text. Use tactic names as tags, as F7 does with ATT&CK.
FinCEN's Nov 2024 alert covers deepfake media in fraud against banks (to verify; the PDF did not load).

## Detection techniques
| Technique | What the evidence says | Source | Status |
|---|---|---|---|
| Rules | Rules can be changed without redeploying: a rules stream is broadcast to every worker and stored by rule ID | https://flink.apache.org/2020/03/24/advanced-flink-application-patterns-vol.2-dynamic-updates-of-application-logic | read |
| Streaming features, velocity | Point-in-time correctness: training must only see values that existed at the label's time, or future data leaks in | https://docs.databricks.com/aws/en/machine-learning/feature-store/time-series.html | read |
| Supervised scoring | Stripe Radar: under 100 ms, over 1,000 characteristics, about 0.1% of legitimate payments wrongly blocked (self-reported); moved from logistic regression to XGBoost plus DNN to DNN only | https://stripe.dev/blog/how-we-built-it-stripe-radar | read |
| Trees against deep learning | Tree models still strong on medium-sized tabular data; not fraud-specific | https://arxiv.org/abs/2207.08815 | to verify |
| Labels, imbalance, drift | Fraud about 0.2% of transactions in the study. Labels arrive days or weeks late. Investigator feedback is a small, biased sample; training on it separately from delayed labels works better. Measure precision in the top k that investigators can review, not AUC | https://re.public.polimi.it/bitstream/11311/1044896/1/08038008.pdf | read |
| Graph | NatWest research, offline: account embeddings improved mule precision@20 by 57% and PR-AUC by only 4.3%, relative to a tabular baseline. A good lesson in metric choice | https://arxiv.org/html/2509.12255v1 | read |
| Network-level analytics | BIS and Bank of England, Project Hertha, synthetic data (1.8m accounts, 308m transactions): 12% more illicit accounts found, 26% better on unseen patterns; a supplement, not a replacement | https://www.bis.org/project/hertha | read |
| Cross-bank learning | Swift-led federated experiments | https://www.swift.com/insights/news/swift-led-experiments-reveal-blueprint-collaborative-fraud-defence-using-ai | to verify |
| LLM investigation help | A UK bank's complaint-investigation agent (not fraud): 16 typed tools, cited evidence, human review; experts rated it equal or better in 90% of 187 cases; 30 minutes down to 23 seconds | https://aclanthology.org/2026.emnlp-industry.227/ | abstract |

Gaps: no neutral head-to-head of rules, trees, graph and LLM on one bank's live data was found. Vendor claims dominate. The module must therefore show pros and cons on our own labelled "simulated" stream, and never present those scores as real-world performance.

# Addendum: sanctions screening, anti-money laundering and Python (2026-12-21)

Added after the owner asked: "add Python in AI lessons only. Add anti-money laundering and sanctions is there's a design to show to the audience". Same status key as above.

## Sanctions screening
| Fact | Source | Status |
|---|---|---|
| Two controls: customer screening (onboarding, periodic, on trigger) and transaction screening (before funds move). An alert is a possible match, not a decision. Fuzzy matching cannot catch every variation, so the match threshold is set by risk. Firms manage which lists apply, exact or fuzzy, refresh interval, and suppression ("good guys") lists with a recorded reason. Vendor lists can lag the regulator. Dates of birth and addresses separate true from false matches; amounts and references do not help. Four-eye review is an option | https://www.europeansanctions.com/wp-content/uploads/2022/07/Wolfsberg-Guidance-on-Sanctions-Screening.pdf (2019 guidance) | read |
| Weak aliases are broad names that cause many false hits. OFAC does not expect firms to screen for them, but they can help confirm a hit found another way | https://ofac.treasury.gov/faqs/topic/1646/print | read |
| EU Instant Payments Regulation: check customers against targeted financial restrictive measures at least daily | https://www.ecb.europa.eu/paym/integration/retail/instant_payments/html/instant_payments_regulation.en.html | read |
| Under the same rules, re-check at once when EU lists change; non-EU lists still need per-transaction screening; per-transaction screening against EU lists generally not permitted for instant payments, with open points | https://www.sas.com/content/dam/sasdam/documents/20250124/sanction-screening-changes-due-to-the-instant-payment-regulation-en.pdf | read, vendor paper; check the Regulation and EBA/GL/2024/24 |
| FCA review, May 2026: about two-thirds of firms in its proactive work applied list updates within one day. Weak points: vendor list errors, limited testing, variant and non-Latin names missed, failure to act on alerts before assets moved | https://www.regulationtomorrow.com/2026/05/fca-publishes-findings-from-a-review-of-sanctions-systems-and-controls-in-firms/ | read, law-firm summary; open the FCA page |

Why there is a design to show: the same payment can be screened per transaction or the customer base can be re-screened when the list changes, and the two have different latency, coverage and race conditions (a list update landing between the check and the release; a hit found after funds moved; a vendor feed that is a version behind).

## Anti-money laundering
| Fact | Source | Status |
|---|---|---|
| Wolfsberg second statement on monitoring for suspicious activity, 27 Aug 2025: move responsibly from transaction-monitoring rules to newer methods. Three pillars: transition and validation; model risk balanced against financial crime risk; explainability | https://wolfsberg-group.org/news/the-wolfsberg-group-publishes-its-second-statement-on-effective-monitoring-for-suspicious-activity | read |
| EU AMLR applies from 10 July 2027 and harmonises suspicious transaction reporting; AMLA directly supervises 40 entities from 2028 | https://www.aoshearman.com/en/insights/aml-playbook-eu-edition-1-the-new-eu-aml-ctf-package | read, law-firm summary |
| FATF Recommendation 16 (June 2025, effective by end 2030): the first institution in the chain puts the required information in the message and it stays unchanged; name, address and date of birth for peer-to-peer cross-border payments above USD/EUR 1,000 | https://www.fatf-gafi.org/en/publications/Fatfrecommendations/update-Recommendation-16-payment-transparency-june-2025.html | read |
| Philippines: covered transaction report above PHP 500,000 in cash in one banking day; records kept five years | https://sumsub.com/blog/aml-kyc-in-the-philippines/ | read, vendor page; check AMLC rules |
| Philippine reporting deadlines and the ban on tipping off a customer | none opened | to verify |

Why there is a design to show: monitoring is an after-the-path pipeline over weeks of history (scenario, alert, case, report) with its own failures: a missing feed nobody notices, duplicate alerts, a changed scenario that silently lowers coverage, a report filed late, a customer-facing channel that reveals an investigation.

## Python and models
| Fact | Source | Status |
|---|---|---|
| skl2onnx converts scikit-learn models to ONNX for a separate runtime | https://onnx.ai/sklearn-onnx | search listing, to verify |
| OpenSanctions publishes an open-source matcher and articles on explainable name matching; its data licence was not checked | https://www.opensanctions.org/articles/2025-09-11-logic-v2 | search listing, to verify |

# Addendum: face matching and document verification (2026-12-22)

Added after the owner asked: "In fraud detection plan, add lessons for face matching and document verification". Same status key as above. "Read" here means read through a page extraction, not line by line.

## Face matching, liveness and capture integrity
| Fact | Source | Status |
|---|---|---|
| NIST SP 800-63A-4: for 1:1 comparison, false match rate 1:10,000 or better and false non-match rate 1:100 or better. Attack-presentation accept rate (IAPAR) below 0.07 for remote collection, tested to ISO/IEC 30107-3:2023. No demographic group more than 25% worse than the overall population. Explicit informed consent. Support deletion on request (SHOULD) | https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63A-4.pdf (sections 3.11, 3.13, 3.14) | read |
| Same document, 3.14, all remote proofing: confirm that media comes from a genuine sensor, analyse all media for modification, use authenticated protected channels, supplement automated decisions with manual review. Device attestation is a SHOULD | same | read |
| Non-biometric and digital-evidence pathways exist at IAL2, so a face match is not the only route | https://pages.nist.gov/800-63-4/sp800-63a/ial/ | read |
| Two attack classes. Presentation: something false is shown to the camera (ISO/IEC 30107 series). Injection: the sample is replaced after capture and before feature extraction (CEN/TS 18099:2024). A liveness check at the camera does not cover the second class | https://standards.iteh.ai/catalog/standards/cen/43336798-87a4-49d1-9a0b-4e74c73345a7/cen-ts-18099-2024 and https://www.iso.org/standard/79520.html | read; the last sentence is our inference from the two scopes |
| False non-matches depend strongly on image quality (light, angle). False matches occur even with good images, and rise for people who are alike or for groups with little training data | https://pages.nist.gov/frvt/html/frvt_demographics.html | read |
| DHS RIVTD selfie to ID: 9 of 16 systems had a false non-match rate below 1%; document portrait extraction caused 55% of errors; impostors with the same demographics succeeded about 10 times more often than random impostors | https://www.biometricupdate.com/202503/understanding-the-results-of-dhs-sts-rivtd-biometrics-assessment | read, trade press |
| DHS RIVTD liveness: genuine users passed active systems 41 to 94% of the time (median 85%); passive systems were faster and more consistent; the phone model changed results | same | read, trade press |
| EU AI Act Annex III point 1(a) excludes biometric verification (sole purpose: confirm that a person is who they claim to be) from the remote biometric identification entry. A 1:N search is a different case | https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3 | read |
| GDPR Article 9 and RA 10173 treatment of face templates | none opened | to verify with SME |

## Document verification
| Fact | Source | Status |
|---|---|---|
| Automated document validation: false acceptance and false rejection rates each 0.1 or less (NIST 3.13). Live capture and document presence checks are required. MRZ or barcode data must be compared with the printed data | NIST SP 800-63A-4, as above | read |
| DHS RIVTD: 12 systems, 1,000 real and 1,000 fake IDs; results varied by issuer and phone; detailed results are not public | biometricupdate page above | read, trade press |
| Chip documents. Passive authentication (mandatory) proves that the data is authentic and unchanged. It does NOT prevent an exact copy of the chip content or chip substitution. Active or chip authentication (optional) proves that the chip is genuine; passive authentication must also be done | https://icao.int/sites/default/files/publications/DocSeries/9303_p11_cons_en.pdf | read |
| Trust chain: country signing key signs the document signer certificate, which signs the chip data. One changed character makes verification fail | https://www.icao.int/icao-pkd/epassport-validation-roadmap-tool-basics | read |
| EBA/GL/2022/15 para 33: check security features, tampering with data or photo, MRZ integrity, quality, and a photo or scan shown again on a screen. Para 39 to 41: strong matching, stop and restart or go face to face when quality is poor, liveness detection for unattended use. Para 43: random actions where possible. Para 18 to 20: monitor and repair | https://prod.finanssivalvonta.fi/contentassets/8c34ef1c85d44d0b9c9cb6d18aaad682/2022_15_en_final-report.pdf | read |
| Philippines, BSP Memorandum M-2025-012: accept the Digital National ID and check it with National ID Check or eVerify (a check with the issuer) | https://rssocaraga.psa.gov.ph/system/files/attachment-dir/BSP_Memorandum_No.2025-012.pdf | read |
| BSP DRAFT (August 2026): mandatory integration with the National ID Authentication Services in two phases. Final text not found | https://mb.com.ph/2026/08/06/big-banks-digital-lenders-face-first-wave-of-mandatory-national-id-integration | read, press; draft only |
| FinCEN FIN-2024-Alert004 (13 Nov 2024): more reports of deepfake media, especially fraudulent identity documents used to pass identity checks | https://fincen.gov/news/news-releases/fincen-issues-alert-fraud-schemes-involving-deepfake-media-targeting-financial | read (release only) |
| Mobile credentials (ISO/IEC 18013-7, EU wallet) let a customer present issuer-verified attributes; adoption by banks and EU dates | https://www.corbado.com/blog/iso-18013-7-mdl-bank-kyc-onboarding | read, vendor blog with unclear dates; to verify |

Why there is a design to show: (a) a face score is a probability and needs a threshold bound to a model version, a retry limit and another route; (b) a match, a liveness result and a document result can come from different sessions unless the server binds them; (c) a camera-side liveness check does not see a sample replaced after capture; (d) image checks give a probability, issuer signatures give proof of data, and only a chip check gives proof of the chip; (e) signer certificates and revocation data are versioned and can be stale; (f) templates and images outlive their purpose.

# Addendum: live face detection and AI selfie detection (2026-12-22)

Added after the owner asked: "also live face detection and AI selfie detection". Read as: liveness detection (a live person at the camera, not a photo, screen or replay) and detection of AI-generated or AI-changed selfies. Same status key. The two rows on liveness and the injection rows in the previous addendum also apply.

| Fact | Source | Status |
|---|---|---|
| NIST tested 82 passive, software-only presentation attack detection algorithms on 2D images (NIST IR 8491, September 2023). The number and types of attack instruments are not well known, so coverage is incomplete. Hardware methods were not tested | https://pages.nist.gov/frvt/html/frvt_pad.html | read |
| Detectors of synthetic images work better on images from the generator they were trained on than on others. False positives harm genuine people, so accuracy alone is not enough; some studies report the true positive rate at a very low false positive rate. People were near chance in some studies. Evaluation is most informative with generators that the detector never saw. Provenance data is a strong signal when present, but its absence is not conclusive | https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-4.pdf | read (part) |
| Deepfake-Eval-2024: on media found in real use, open-source detectors lost 45% (image), 50% (video) and 48% (audio) of AUC compared with earlier benchmarks. Commercial and fine-tuned models were better, but below forensic analysts | https://arxiv.org/abs/2503.02857 | abstract |
| Content Credentials (C2PA) make provenance data tamper-evident and name the signer. They do not say that content is true. Do not distrust media only because credentials are missing | https://spec.c2pa.org/specifications/specifications/1.4/explainer/Explainer.html | read, version 1.4; newer versions exist |
| NIST SP 800-63A-4, 3.14: analyse all submitted media for modification or forgery; test the algorithm against attack artefacts and genuine media; document the tested attack types and false negative rates; supplement with manual review; checking for known generative-AI signatures is a SHOULD | https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63A-4.pdf | read |

Why there is a design to show: (a) liveness is active, passive or hardware-assisted, with different friction, coverage and dependence on the phone; it answers "is a live person at the camera?" and not "is it the right person?" or "is the media genuine?"; (b) an AI-image detector gets old when a new generator appears, so it needs an evaluation on unseen generators, drift watch, a version-bound threshold and a safe fallback; (c) a detector score alone must not refuse a genuine person; (d) capture-origin evidence (attestation, a server challenge, provenance) and content analysis are different kinds of evidence.

# Addendum: deepfake detection and prevention, beyond selfies (2026-12-22)

Added after the owner asked: "also add deepfake detection and prevention designs". Same status key.

| Fact | Source | Status |
|---|---|---|
| NYDFS industry letter, 16 October 2024: use authentication factors that AI deepfakes cannot impersonate, such as digital certificates and physical security keys. Avoid authentication by SMS text, voice or video. For biometrics, consider liveness detection or more than one biometric type at the same time. Train people to verify the requester and the request for unexpected transfers by phone, video or email. Say when human review is necessary | https://www.dfs.ny.gov/industry-guidance/industry-letters/il20241016-cyber-risks-ai-and-strategies-combat-related-risks | read |
| NSA, FBI and CISA sheet, September 2023: identity checks that test liveness during live calls, with mandatory MFA, especially before financial transactions; provenance; a response plan with exercises; training and internal reports | https://media.defense.gov/2023/Sep/12/2003298925/-1/-1/0/CSI-DEEPFAKE-THREATS.PDF | read |
| Call the requester back on a number already on file, not a number from the request, and record the result before release. The authors estimate about three minutes more per payment (their estimate) and 15 to 20 minutes for high values. Test with exercises whether staff follow the rule when a senior person appears to ask | https://www.philadelphiafed.org/-/media/FRBP/Assets/Economy/Articles/ai-enabled-fraud-is-on-the-rise-article.pdf | read; author opinion; its figure for the 2024 Hong Kong case differs from the press, so do not use that figure |
| Hong Kong, 2024: a staff member of an engineering firm made transfers of about HKD 200 million (about USD 25 million) to five bank accounts after a deepfake video call. A follow-up with the head office found the fraud | https://www.cfodive.com/news/scammers-siphon-25m-engineering-firm-arup-via-ai-deepfake-cfo/716501/ | read, trade press |
| ASVspoof 5: the best audio detectors did well on the challenge data, but had equal error rates above 10% on most other data sets. Results changed with audio compression, so evaluate per channel. A low error rate does not make a score well calibrated. Most top systems kept the spoofing check and the speaker check as separate parts | https://arxiv.org/html/2601.03944v1 | read (part) |
| HKMA circular, 25 August 2025: banks review good practices and strengthen deepfake detection for identity verification | https://brdr.hkma.gov.hk/chi/doc-ldg/docId/getPdf/20250825-1-EN/20250825-1-EN.pdf | read (the annex was not opened; do not use its 95% figure, which has no method) |
| BSP DRAFT memorandum, March 2026: larger institutions move from OTPs for high-risk actions; server-side biometric checks with liveness and deepfake detection; encrypted templates and no raw images kept; systems that older people and persons with disabilities can use. Final text not found | https://mb.com.ph/2026/03/04/bsp-orders-banks-to-ditch-otps-for-fingerprints-facial-recognition | read, press; draft only |

Why there is a design to show. Prevention and detection are two designs. Prevention: a voice or a face on a call is never the authority for money; the request goes into a system with a signed-in requester, a call-back to a contact stored before the request, a cooling period after a contact change, a second approver (F10) and a hold. This works also when the media is perfect. Detection: a streaming media check gives a score while the call runs, on compressed audio, with a delay, and it must add friction, not decide alone; a score that arrives after the action is useless; a detector that is down must be visible. The two have clear pros and cons to compare. System faults that the engine can show: the call-back uses contact details changed an hour before; the approval came from the same call; the score arrives late; the voice match is used as the only factor.

# Addendum: deepfakes at sign-up for a wallet or bank account (2026-12-22)

Added after the owner wrote: "deepfakes has fake face and screenshots also when scammers are new signing up for a digital wallet/bank account". Same status key.

| Fact | Source | Status |
|---|---|---|
| FinCEN FIN-2024-Alert004: generative AI is used to open accounts that then receive money from other fraud. Defenders look for photos and documents that disagree with each other or with other data, device or location data that does not agree with the documents, and quick high activity on a new account. Good practice includes phishing-resistant MFA and live verification | https://www.consumerfinancemonitor.com/2024/11/20/fincen-alert-fraud-schemes-using-generative-artificial-intelligence-to-circumvent-financial-institutions-identity-verification-authentication-and-due-diligence-controls/ | read, law-firm summary; open the alert |
| EBA/GL/2022/15 para 33 names a photo or scan shown again on a screen; NIST SP 800-63A-4 section 3.13 requires live capture and document presence checks (both in the addendum on document verification) | see that addendum | read |
| Controls at three stages of digital account opening. Before: device used in many applications, location that does not agree, behaviour. During: document, liveness, device and attribute checks. After: lower limits, delayed funds, more friction and more monitoring for accounts with high risk. Some accounts stay quiet for months before misuse | https://fedpaymentsimprovement.org/news/blog/digital-account-onboarding-the-first-defense-against-fraud/ | read |
| Validation of the data of an applicant does not confirm that the applicant is that person. Layers: document, face match, liveness, device, behaviour, transaction monitoring | https://www.biometricupdate.com/202612/identity-fraud-exposes-limits-of-one-time-verification-in-banking | read, trade press that quotes analysts and vendors |
| The security officer of a Philippine wallet provider names fraudulent payment screenshots as a tactic | https://www.philstar.com/business/2026/05/15/2527945/gcash-blocks-over-7000-accts | read, press |

Gap in the design before this addendum: no lesson joins the checks into one sign-up decision, and a screenshot (an image that did not come from a live capture of a physical document or a face) is not a named fault. Design to show: (a) a sign-up accepts only captures made in the session, never an image from the gallery without a policy for it; (b) many sign-ups that each look correct share a device, face, document or payout account; (c) a passed check does not give full trust: a new account starts with low limits and a waiting time for cash-out, and limits rise with evidence; (d) a screenshot of a payment is not proof of payment; the ledger is.
