//! Diagnostics: file, line, column, a stable code, a message and a one-line fix hint.
//! Every code is documented in `docs/sdc-errors.md`; keep the two in step.

use std::fmt::Write as _;

/// A stable diagnostic code. The numbers never change meaning; retired codes are not reused.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Code {
    /// A file could not be read, or is not UTF-8.
    Unreadable,
    /// A file is larger than the per-file limit.
    TooLarge,
    /// A symbolic link, a path that is too deep, or too many files.
    UnsafePath,
    /// A lesson folder is not named `<lesson-id>-<slug>` from its `lesson.toml`.
    FolderName,
    /// A required lesson file is missing.
    MissingFile,
    /// Two lesson folders declare the same lesson id.
    DuplicateLesson,
    /// The lesson's files together exceed the raw lesson data limit.
    LessonDataSize,
    /// `lesson.toml` is not valid TOML.
    TomlSyntax,
    /// Money written as a number, or malformed money.
    MoneyFormat,
    /// A field the schema does not define.
    UnknownField,
    /// A list or value outside its limit (scene limits, list lengths, ranges, the grid).
    Limit,
    /// Any other shape error: wrong type, missing field, bad identifier.
    Shape,
    /// The kind requires a part that is missing.
    MissingPart,
    /// Part 2 has the wrong form for the kind.
    NaiveForm,
    /// `verified_on` does not match the review state.
    VerifiedDate,
    /// An id is declared twice.
    DuplicateId,
    /// An id names something the lesson does not declare.
    UnknownReference,
    /// An edge starts and ends at the same actor.
    SelfEdge,
    /// A scenario uses a fault the lesson does not support.
    UnsupportedFault,
    /// A present part has no step.
    EmptyPart,
    /// Steps are not in anatomy order.
    StepOrder,
    /// A lesson rule this version of `sdc` has no dedicated code for.
    OtherRule,
    /// A schema 1.1 addition (outcomes, a card title, outcome texts) in a 1.0 lesson, or a schema
    /// 1.2 addition (a step's stage, predict, app or lens; predict or lens texts) in a 1.0 or 1.1
    /// lesson.
    SchemaVersion,
    /// An outcome names a step the lesson does not declare.
    OutcomeStep,
    /// Two outcomes share an id.
    DuplicateOutcome,
    /// An outcome has no text in a steps file.
    OutcomeWithoutText,
    /// A steps file has text for an outcome the lesson does not declare.
    TextWithoutOutcome,
    /// A card title that is too long, empty, or not plain text.
    StepTitle,
    /// An outcome text that is too long, empty or not plain text, or a malformed Outcomes section.
    OutcomeText,
    /// A control, bidirectional or other invisible character in lesson prose (#113).
    HiddenCharacter,
    /// A step in `lesson.toml` has no section in a `steps.<lang>.md` file.
    StepWithoutProse,
    /// A section in a `steps.<lang>.md` file matches no step.
    ProseWithoutStep,
    /// Two sections in one `steps.<lang>.md` file share a step id.
    DuplicateSection,
    /// A step card body is longer than the word limit.
    StepTooLong,
    /// Raw HTML in Markdown.
    RawHtml,
    /// A link with a script or data scheme.
    UnsafeLink,
    /// A note without a closed YAML frontmatter block.
    Frontmatter,
    /// Money written as a number in note frontmatter.
    FrontmatterMoney,
    /// A note `type` no registered note type handles.
    UnknownNoteType,
    /// Note frontmatter outside the supported YAML subset.
    FrontmatterSyntax,
    /// A property or relation name the vocabulary does not define for the note type.
    UnknownProperty,
    /// A required note property is missing or empty.
    MissingProperty,
    /// A note property with the wrong form or value.
    PropertyValue,
    /// A note filename that is not a valid id for its type.
    NoteId,
    /// A note outside its type's folder.
    NoteFolder,
    /// A relation or fit link that points at something it may not.
    RelationTarget,
    /// `reviewed_by` and `reviewed_on` do not match the review state.
    ReviewFields,
    /// Two notes share an id.
    DuplicateNoteId,
    /// A guide folder is not named `<guide-id>-<slug>` from its `guide.toml`.
    GuideFolder,
    /// A required guide file is missing.
    GuideMissingFile,
    /// Two guide folders declare the same guide id.
    DuplicateGuide,
    /// A guide carries a simulation field: a scene, scenario, step, invariant, fault or marker.
    GuideSimulation,
    /// Any other `guide.toml` shape error: unknown field, wrong type, bad id, a limit.
    GuideShape,
    /// One of the four parts is missing, in `guide.toml` or in a prose file.
    GuideMissingPart,
    /// A prose section that is not a part, is repeated, or is out of order.
    GuideSection,
    /// A guide rule across fields.
    GuideRule,
    /// Markdown in a guide that the compiled prose has no node for.
    GuideMarkdown,
    /// A part with no text, or a checklist with no list.
    GuideEmptyPart,
    /// The guide's files together exceed the raw guide data limit.
    GuideDataSize,
    /// A step names a marker that a scenario's trace does not contain.
    UnboundMarker,
    /// A scenario names a model that is not built in.
    UnknownModel,
    /// A scenario's run was refused or failed.
    RunFailed,
    /// A fault of a scenario never took effect.
    FaultNoEffect,
    /// A lesson's data is over the gzipped size budget.
    LessonBudget,
    /// Markdown in a lesson that the compiled prose has no node for.
    LessonMarkdown,
    /// `clouds.toml` names a lesson, an actor, a run or a step that is not there.
    CloudReference,
    /// A row of `clouds.toml` breaks a rule for services or claims.
    CloudClaim,
    /// `clouds.toml` has two rows for one key.
    CloudDuplicate,
    /// A check date of `clouds.toml` is not a day up to today.
    CloudDate,
    /// A group of options of `clouds.toml` gives no choice, or does not start with the service of the box.
    CloudOptions,
    /// A run value's literal or money is not what the default golden carries, or the golden cannot say.
    RunValueLiteral,
    /// A card cites a declared run value in a spelling other than its literal.
    RunValueSpelling,
    /// More than three steps carry a predict question (schema 1.2).
    PredictCount,
    /// A predict question's reveal step is not a later playing step of the same scenario.
    PredictReveal,
    /// A predict step sits before the reveal step of an earlier question, or is that step.
    PredictOverlap,
    /// Some playing steps have a stage and others do not (schema 1.2).
    StageCoverage,
    /// A scope or audit lens note names no control, or a control with no note in
    /// `kb/controls/`, or an attacker note names one.
    LensControl,
    /// An app view names more or fewer amounts than its screen shows, or marks one pending off a
    /// statement (schema 1.2).
    AppAmounts,
    /// The run cannot give the age of a balance on an app screen (`as_of`, schema 1.2).
    AppAge,
    /// A step has two lens notes of one kind, or notes out of the order attacker, scope, audit
    /// (schema 1.2).
    LensOrder,
    /// A predict question, option or reason has no text, a text names no predict question or
    /// option, or the text is malformed, too long or not plain (schema 1.2).
    PredictText,
    /// A lens note has no text, a text names no lens note, or the text is malformed, too long
    /// or not plain (schema 1.2).
    LensText,
    /// A step has `inspect = true`, but the step sends no message in the run it plays (schema 1.3).
    InspectNoMessage,
    /// A design name names no scenario, or the name is malformed, too long or not plain.
    DesignName,
    /// A value in message content looks like a real card number, token or secret (trace 1.3).
    ContentSecret,
    /// A field note is malformed, too long, not plain or listed twice (schema 1.4).
    FieldNote,
    /// A field note names a field that no message of the lesson carries (schema 1.4).
    FieldNoteUnknown,
    /// A step has `inspect = true`, but no message that it sends has content (schema 1.4).
    InspectNoContent,
    /// `sdc graph`: a link in note frontmatter names no note.
    GraphUnresolved,
    /// `sdc graph`: a link points at a note type the relation does not allow.
    GraphTargetType,
    /// `sdc graph`: a symmetric relation is written on one side only.
    GraphOneWay,
    /// `sdc graph`: a published note has no typed edge in or out.
    GraphOrphan,
    /// `sdc graph`: a fit note has no evidence.
    GraphFitEvidence,
    /// A box outside the scene margins: a centre out of range (ID-2, ST-4, ST-9).
    SceneMargin,
    /// Boxes of two zones less than 48 scene px apart in one run (ID-10).
    ZoneGap,
    /// A pair of edges between two nodes whose centres do not line up (ST-15).
    SceneEdgePair,
    /// An actor name of more than 20 characters (NEP-4).
    SceneName,
    /// An edge route that passes through a node box (NEP-19).
    EdgeThroughNode,
    /// Two different `op` values that give one packet label (NEP-25).
    PacketLabelClash,
    /// A table column that no row of the table has (K-7).
    SceneColumn,
}

impl Code {
    /// The stable code, such as `SDC011`.
    #[must_use]
    #[expect(clippy::too_many_lines, reason = "one arm for each code")]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Unreadable => "SDC001",
            Self::TooLarge => "SDC002",
            Self::UnsafePath => "SDC003",
            Self::FolderName => "SDC004",
            Self::MissingFile => "SDC005",
            Self::DuplicateLesson => "SDC006",
            Self::LessonDataSize => "SDC007",
            Self::TomlSyntax => "SDC010",
            Self::MoneyFormat => "SDC011",
            Self::UnknownField => "SDC012",
            Self::Limit => "SDC013",
            Self::Shape => "SDC014",
            Self::MissingPart => "SDC020",
            Self::NaiveForm => "SDC021",
            Self::VerifiedDate => "SDC022",
            Self::DuplicateId => "SDC023",
            Self::UnknownReference => "SDC024",
            Self::SelfEdge => "SDC025",
            Self::UnsupportedFault => "SDC026",
            Self::EmptyPart => "SDC027",
            Self::StepOrder => "SDC028",
            Self::OtherRule => "SDC029",
            Self::StepWithoutProse => "SDC030",
            Self::ProseWithoutStep => "SDC031",
            Self::DuplicateSection => "SDC032",
            Self::StepTooLong => "SDC033",
            Self::RawHtml => "SDC034",
            Self::UnsafeLink => "SDC035",
            Self::Frontmatter => "SDC040",
            Self::FrontmatterMoney => "SDC041",
            Self::UnknownNoteType => "SDC042",
            Self::FrontmatterSyntax => "SDC043",
            Self::UnknownProperty => "SDC044",
            Self::MissingProperty => "SDC045",
            Self::PropertyValue => "SDC046",
            Self::NoteId => "SDC047",
            Self::NoteFolder => "SDC048",
            Self::RelationTarget => "SDC049",
            Self::ReviewFields => "SDC050",
            Self::DuplicateNoteId => "SDC051",
            Self::GuideFolder => "SDC060",
            Self::GuideMissingFile => "SDC061",
            Self::DuplicateGuide => "SDC062",
            Self::GuideSimulation => "SDC063",
            Self::GuideShape => "SDC064",
            Self::GuideMissingPart => "SDC065",
            Self::GuideSection => "SDC066",
            Self::GuideRule => "SDC067",
            Self::GuideMarkdown => "SDC068",
            Self::GuideEmptyPart => "SDC069",
            Self::GuideDataSize => "SDC070",
            Self::UnboundMarker => "SDC071",
            Self::UnknownModel => "SDC072",
            Self::RunFailed => "SDC073",
            Self::FaultNoEffect => "SDC074",
            Self::LessonBudget => "SDC075",
            Self::LessonMarkdown => "SDC076",
            Self::SchemaVersion => "SDC077",
            Self::OutcomeStep => "SDC078",
            Self::DuplicateOutcome => "SDC079",
            Self::OutcomeWithoutText => "SDC085",
            Self::TextWithoutOutcome => "SDC086",
            Self::StepTitle => "SDC087",
            Self::OutcomeText => "SDC088",
            Self::HiddenCharacter => "SDC089",
            Self::RunValueLiteral => "SDC100",
            Self::RunValueSpelling => "SDC101",
            Self::PredictCount => "SDC102",
            Self::PredictReveal => "SDC103",
            Self::StageCoverage => "SDC104",
            Self::LensControl => "SDC105",
            Self::PredictText => "SDC106",
            Self::LensText => "SDC107",
            Self::AppAmounts => "SDC108",
            Self::LensOrder => "SDC109",
            Self::PredictOverlap => "SDC110",
            Self::InspectNoMessage => "SDC111",
            Self::DesignName => "SDC112",
            Self::ContentSecret => "SDC113",
            Self::FieldNote => "SDC114",
            Self::FieldNoteUnknown => "SDC115",
            Self::InspectNoContent => "SDC116",
            Self::CloudReference => "SDC117",
            Self::CloudClaim => "SDC118",
            Self::CloudDuplicate => "SDC119",
            Self::CloudDate => "SDC120",
            Self::CloudOptions => "SDC121",
            Self::AppAge => "SDC122",
            Self::GraphUnresolved => "SDC080",
            Self::GraphTargetType => "SDC081",
            Self::GraphOneWay => "SDC082",
            Self::GraphOrphan => "SDC083",
            Self::GraphFitEvidence => "SDC084",
            Self::SceneMargin => "SDC090",
            Self::ZoneGap => "SDC091",
            Self::SceneEdgePair => "SDC092",
            Self::SceneName => "SDC093",
            Self::EdgeThroughNode => "SDC094",
            Self::PacketLabelClash => "SDC095",
            Self::SceneColumn => "SDC096",
        }
    }

    /// The one-line fix hint.
    #[must_use]
    pub fn hint(self) -> &'static str {
        match self {
            Self::Unreadable => "save the file as UTF-8 text",
            Self::TooLarge => "split the content; content files are capped at 256 KiB each",
            Self::UnsafePath => {
                "replace links with real files inside the repository and keep folders shallow"
            }
            Self::FolderName => {
                "rename the folder to <id>-<slug> using the id and slug in lesson.toml"
            }
            Self::MissingFile => "add the file: every lesson has lesson.toml and steps.en.md",
            Self::DuplicateLesson => "give each lesson its own id",
            Self::LessonDataSize => {
                "shorten the lesson: lesson.toml and its steps files are capped at 64 KiB together"
            }
            Self::TomlSyntax => "fix the TOML syntax at the position shown",
            Self::MoneyFormat => {
                "write money as { minor = \"12000\", currency = \"EUR\" }: minor units in a string"
            }
            Self::UnknownField => {
                "remove the field or fix its spelling; docs/lesson-format.md lists every field"
            }
            Self::Limit => {
                "stay within the limit for the field named in the message; docs/lesson-format.md lists every limit"
            }
            Self::Shape => "match the type shown; docs/lesson-format.md has the field reference",
            Self::MissingPart => {
                "add the [parts.<name>] table and its steps for every part the kind requires"
            }
            Self::NaiveForm => {
                "design and concept lessons use [parts.naive] scenario; application lessons use link"
            }
            Self::VerifiedDate => {
                "set verified_on = \"YYYY-MM-DD\" only when status = \"verified\""
            }
            Self::DuplicateId => "rename one of the two entries",
            Self::UnknownReference => "declare the id first, or fix its spelling",
            Self::SelfEdge => "connect two different actors",
            Self::UnsupportedFault => {
                "add the fault to supported_faults, or remove it from the scenario"
            }
            Self::EmptyPart => "add a [[steps]] entry for the part, or remove the part",
            Self::StepOrder => {
                "list [[steps]] in anatomy order: stakes, naive, break, fix, alternatives, ..."
            }
            Self::OtherRule => "see the message; docs/lesson-format.md lists the rules",
            Self::SchemaVersion => {
                "raise schema_version in lesson.toml to the version the message names, or remove the addition"
            }
            Self::OutcomeStep => "name a step id from [[steps]] in the outcome's step",
            Self::DuplicateOutcome => "give each outcome its own id",
            Self::OutcomeWithoutText => {
                "add \"- <outcome-id>: <text>\" to the \"## Outcomes\" section of the steps file"
            }
            Self::TextWithoutOutcome => {
                "add the outcome to [[outcomes]] in lesson.toml, or remove the item"
            }
            Self::StepTitle => {
                "write the title as plain text of 1 to 80 characters after `## <step-id>:`"
            }
            Self::OutcomeText => {
                "write one bulleted list of \"<outcome-id>: <text>\" items, plain text of 1 to 160 characters each"
            }
            Self::HiddenCharacter => {
                "delete the character: control, bidirectional and invisible format characters are not allowed"
            }
            Self::StepWithoutProse => "add a \"## <step-id>\" section with the step's card text",
            Self::ProseWithoutStep => {
                "rename the section to a step id from lesson.toml, or add that step"
            }
            Self::DuplicateSection => "keep one section per step id",
            Self::StepTooLong => "cut the card text to 60 words or fewer",
            Self::RawHtml => {
                "use Markdown instead of HTML; raw HTML is not allowed (ADR-003 rule 4)"
            }
            Self::UnsafeLink => {
                "link to an https://, http:// or mailto: address, or a relative path"
            }
            Self::Frontmatter => {
                "start the note with a --- line, the YAML properties, then a closing --- line"
            }
            Self::FrontmatterMoney => {
                "write money as { minor: \"12000\", currency: \"EUR\" }: minor units in a string"
            }
            other => other
                .companion_hint()
                .unwrap_or_else(|| other.note_or_guide_hint()),
        }
    }

    /// The hints for the schema 1.2 to 1.4 codes and the design names (SDC102 to SDC116), and the cloud codes
    /// (SDC117 to SDC121), and the age of a balance (SDC122).
    fn companion_hint(self) -> Option<&'static str> {
        Some(match self {
            Self::PredictCount => {
                "keep predict questions on three steps at most: the steps where the lesson turns"
            }
            Self::PredictReveal => {
                "set reveal to a later step that plays the same scenario and a marker no earlier step shows"
            }
            Self::PredictOverlap => {
                "ask it after the reveal step of the earlier question, or reveal that one sooner"
            }
            Self::StageCoverage => "give every playing step a stage, or remove the stages",
            Self::LensControl => {
                "give scope and audit notes control = \"<id of a note in kb/controls/>\"; attacker notes name none"
            }
            Self::LensOrder => {
                "keep at most one lens note of each kind on a step, in the order attacker, scope, audit"
            }
            Self::AppAmounts => {
                "name one to three amounts on a statement screen, one on a balance screen and at most one on any other screen; mark only a statement line pending; write as_of only on a balance screen"
            }
            Self::AppAge => {
                "set as_of to the marker of the event that reads or copies this balance in the run of its run value, or to the marker of the run value for a balance of this moment"
            }
            Self::PredictText => {
                "write \"- <step-id>: <question>\" with a nested \"- <option-id>: <text>\" per option and \"- Reason: <text>\" in \"## Predict\", plain text"
            }
            Self::LensText => {
                "write one \"- <note-id>: <text>\" item per lens note in \"## Lens\", plain text of 50 words at most"
            }
            Self::ContentSecret => {
                "in the model, write a made-up value, or a placeholder in round brackets such as `Bearer (token)`; put letters in a long reference"
            }
            Self::FieldNote => {
                "write one \"- <field name>: <text>\" item per note in \"## Fields\", plain text of 30 words at most"
            }
            Self::FieldNoteUnknown => "write the name as the trace spells it, or remove the note",
            Self::InspectNoContent => {
                "write the content of the message in the model, or remove inspect from the step"
            }
            Self::InspectNoMessage => {
                "remove inspect from the step, or put it on the step that sends the message"
            }
            Self::DesignName => {
                "write one \"- <scenario-id>: <name>\" item per named design in \"## Designs\", plain text of 40 characters at most"
            }
            Self::CloudReference => "use an id that lesson.toml has",
            Self::CloudClaim => {
                "docs/lesson-format.md, \"The cloud file\", has the rules for rows and claims"
            }
            Self::CloudDuplicate => "keep one row",
            Self::CloudDate => "write the day on which you read the source, as YYYY-MM-DD",
            Self::CloudOptions => {
                "docs/lesson-format.md, \"The cloud file\", has the rules for a group of options"
            }
            _ => return None,
        })
    }

    /// The hints for the note codes (SDC042 to SDC051) and the guide codes (SDC060 to SDC070).
    fn note_or_guide_hint(self) -> &'static str {
        match self {
            Self::UnknownNoteType => "set type to one of the note types in docs/knowledge-model.md",
            Self::FrontmatterSyntax => {
                "use only `key: value`, quoted strings and one-level lists; docs/knowledge-model.md shows the forms"
            }
            Self::UnknownProperty => {
                "remove it or fix its spelling; docs/knowledge-model.md lists every property and relation per note type"
            }
            Self::MissingProperty => {
                "add the property; docs/knowledge-model.md lists what each note type requires"
            }
            Self::PropertyValue => {
                "match the form in the message; docs/knowledge-model.md has the property reference"
            }
            Self::NoteId => {
                "rename the file: the filename is the note's stable id (docs/knowledge-model.md, Ids)"
            }
            Self::NoteFolder => "move the note to its type's folder under kb/",
            Self::RelationTarget => {
                "link only what the relation allows; docs/knowledge-model.md has the relation table"
            }
            Self::ReviewFields => {
                "write reviewed_by and reviewed_on together, once a reviewer has passed the note"
            }
            Self::DuplicateNoteId => {
                "rename one of the two notes: an id is unique across the whole vault"
            }
            Self::GuideFolder => {
                "rename the folder to <id>-<slug> using the id and slug in guide.toml"
            }
            Self::GuideMissingFile => "add the file: every guide has guide.toml and guide.en.md",
            Self::DuplicateGuide => "give each guide its own id",
            Self::GuideSimulation => {
                "remove the field: a guide has four parts of prose and no simulation; use a lesson for an animation"
            }
            Self::GuideShape => {
                "match the type shown; guides/README.md lists every field of guide.toml"
            }
            Self::GuideMissingPart => {
                "add the [parts.<name>] table and the \"## <name>\" section for all four parts"
            }
            Self::GuideSection => {
                "keep exactly four sections, in order: stakes, worked-example, template, checklist"
            }
            Self::GuideRule => "see the message; guides/README.md lists the rules",
            Self::GuideMarkdown | Self::LessonMarkdown => {
                "use headings (### and deeper), paragraphs, emphasis, lists, code, links and tables only"
            }
            Self::GuideEmptyPart => {
                "write the part's text; the checklist is a list with one item per check"
            }
            Self::GuideDataSize => {
                "shorten the guide: guide.toml and its prose files are capped at 64 KiB together"
            }
            Self::UnboundMarker => {
                "give the step a marker the scenario's run reaches, or change the scenario"
            }
            Self::UnknownModel => "use a model id that sim-models builds in",
            Self::RunFailed => "fix the scenario's parameters, seed or faults as the message says",
            Self::FaultNoEffect => {
                "aim the fault at a message the run sends, or remove it from the scenario"
            }
            Self::LessonBudget => {
                "shorten the lesson: its data is capped at 20 KB gzipped, traces excluded"
            }
            Self::RunValueLiteral => {
                "set the literal or money to the value the default golden carries, or fix the scenario, marker and field of the run value"
            }
            Self::RunValueSpelling => {
                "write the value exactly as the run value's literal; the player swaps the literal on a re-run"
            }
            Self::GraphUnresolved => {
                "fix the link to name a note by its filename without .md, or add the note"
            }
            Self::GraphTargetType => {
                "point the relation at a note type it allows; docs/knowledge-model.md lists them"
            }
            Self::GraphOneWay => "write the same relation on the other note too",
            Self::GraphOrphan => "link the note with a relation or a fit note, or leave it a draft",
            Self::GraphFitEvidence => "add at least one source to `evidence`",
            Self::SceneMargin => {
                "move the node inside the centre range in the message: 24 px from the sides and the bottom, 32 px from the top"
            }
            Self::ZoneGap => {
                "move the boxes of the later zone down, or move an actor to a neighbouring zone: zones need 48 px between their boxes"
            }
            Self::SceneEdgePair => {
                "give the two nodes the same x (top and bottom ports) or the same y (side ports)"
            }
            Self::SceneName => "shorten the name to 20 characters or fewer",
            Self::EdgeThroughNode => "move the nodes so that the route clears every box",
            Self::PacketLabelClash => "rename one op so that the two packet labels differ",
            Self::SceneColumn => "name a field of the rows that the model gives the table",
            _ => "see docs/sdc-errors.md",
        }
    }
}

/// One problem in one file.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Diag {
    /// The file, relative to the repository root, with `/` separators.
    pub file: String,
    /// The line, from 1.
    pub line: usize,
    /// The column in characters, from 1.
    pub column: usize,
    /// The stable code.
    pub code: Code,
    /// What is wrong, in one line.
    pub message: String,
}

impl Diag {
    /// A diagnostic at a line and column.
    pub fn at(
        file: &str,
        (line, column): (usize, usize),
        code: Code,
        message: impl Into<String>,
    ) -> Self {
        Self {
            file: file.to_owned(),
            line,
            column,
            code,
            message: one_line(&message.into()),
        }
    }

    /// A diagnostic about a whole file (line 1, column 1).
    pub fn file(file: &str, code: Code, message: impl Into<String>) -> Self {
        Self::at(file, (1, 1), code, message)
    }
}

/// Collapses a multi-line message into one line.
fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Line and column (both from 1, column in characters) of byte `offset` in `src`. An offset
/// past the end, or inside a character, maps to the nearest position before it.
#[must_use]
pub fn line_col(src: &str, offset: usize) -> (usize, usize) {
    let mut end = offset.min(src.len());
    while !src.is_char_boundary(end) {
        end = end.saturating_sub(1);
    }
    let before = src.get(..end).unwrap_or_default();
    let line = before.matches('\n').count().saturating_add(1);
    let line_start = before.rfind('\n').map_or(0, |i| i.saturating_add(1));
    let column = before
        .get(line_start..)
        .unwrap_or_default()
        .chars()
        .count()
        .saturating_add(1);
    (line, column)
}

/// Output format.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    /// `file:line:column: error[CODE]: message` and an indented hint line.
    Human,
    /// One JSON array of objects, for CI annotations.
    Json,
}

fn json_str(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if u32::from(c) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", u32::from(c));
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// Renders sorted diagnostics. The text is deterministic: same input, same bytes.
#[must_use]
pub fn render(diags: &[Diag], format: Format) -> String {
    let mut out = String::new();
    match format {
        Format::Human => {
            for d in diags {
                let _ = writeln!(
                    out,
                    "{}:{}:{}: error[{}]: {}\n  hint: {}",
                    d.file,
                    d.line,
                    d.column,
                    d.code.as_str(),
                    d.message,
                    d.code.hint()
                );
            }
        }
        Format::Json => {
            out.push('[');
            for (n, d) in diags.iter().enumerate() {
                out.push_str(if n == 0 { "\n  " } else { ",\n  " });
                out.push_str("{\"file\": ");
                json_str(&mut out, &d.file);
                let _ = write!(
                    out,
                    ", \"line\": {}, \"column\": {}, \"code\": ",
                    d.line, d.column
                );
                json_str(&mut out, d.code.as_str());
                out.push_str(", \"message\": ");
                json_str(&mut out, &d.message);
                out.push_str(", \"hint\": ");
                json_str(&mut out, d.code.hint());
                out.push('}');
            }
            out.push_str(if diags.is_empty() { "]\n" } else { "\n]\n" });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn positions() {
        let src = "a = 1\nbé = 2\n";
        assert_eq!(line_col(src, 0), (1, 1));
        assert_eq!(line_col(src, 6), (2, 1));
        assert_eq!(line_col(src, 10), (2, 4));
        assert_eq!(line_col(src, 8), (2, 2)); // inside 'é': moved back to its start
        assert_eq!(line_col(src, 999), (3, 1));
    }

    #[test]
    fn json_escapes() {
        let d = Diag::file("a\"b.toml", Code::Shape, "x\ty");
        let out = render(&[d], Format::Json);
        assert!(out.contains("\"file\": \"a\\\"b.toml\""), "{out}");
        assert!(out.contains("\"message\": \"x y\""), "{out}");
        assert_eq!(render(&[], Format::Json), "[]\n");
    }
}
