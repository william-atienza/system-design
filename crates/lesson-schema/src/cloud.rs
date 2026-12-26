//! `lessons/clouds.toml` (ADR-017): the service of each job on each cloud, and for each lesson
//! which boxes have which job and how each service behaves in the runs.
//!
//! One file holds every service name and every claim. A name on a box tells the reader that the
//! service behaves as the run shows, so each row has its source and the day of its last check.
//! These types are the shape; `sdc check` holds the rules that need the lessons (SDC117 to
//! SDC121), and `sdc build` writes one compiled lesson for each cloud from the two.

use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::{Date, LessonId, List, Slug, Text, checked_str};
use crate::limits::MAX_SCENARIOS;

/// Longest label of a service: what a box holds on one line (NEP-4).
pub const MAX_SERVICE_LABEL_LEN: usize = 20;
/// Longest official product name, in characters.
pub const MAX_OFFICIAL_LEN: usize = 60;
/// Longest setting, in characters.
pub const MAX_SETTING_LEN: usize = 120;
/// Longest label of the nearest service on a "Your code" box, in characters.
pub const MAX_NEAREST_LABEL_LEN: usize = 15;
/// Longest behaviour name, in characters.
pub const MAX_BEHAVIOUR_LEN: usize = 40;
/// Longest claim sentence or note, in characters: a backstop. The authoring limit is
/// [`MAX_CLAIM_WORDS`].
pub const MAX_CLAIM_LEN: usize = 160;
/// Most words in a claim sentence or a note (`sdc check`; ADR-017 rule 8).
pub const MAX_CLAIM_WORDS: usize = 20;
/// Longest source URL, in characters.
pub const MAX_SOURCE_LEN: usize = 300;
/// Most service rows in the file.
pub const MAX_SERVICES: usize = 96;
/// Most option rows in the file (ADR-019).
pub const MAX_OPTIONS: usize = 160;
/// Fewest and most options of one group: fewer give no choice, and more are hard to compare.
pub const OPTIONS_PER_GROUP: core::ops::RangeInclusive<usize> = 2..=3;
/// Most jobs that share one group of options.
pub const MAX_OPTION_JOBS: usize = 4;
/// The job of the group "Where your code runs". It is on no box and has no service row.
pub const OWN_CODE_JOB: &str = "own-code";
/// Most lessons in the file.
pub const MAX_CLOUD_LESSONS: usize = 96;
/// Most boxes with a job in one lesson: the most nodes of a scene.
pub const MAX_BOXES: usize = crate::limits::MAX_NODES;
/// The most groups of options in one view: one for each box, and one for `own-code`.
pub const MAX_OPTION_GROUPS: usize = MAX_BOXES + 1;
/// Most notes under one lesson's table.
pub const MAX_CLOUD_NOTES: usize = 3;

/// The sites a source may be on (ADR-017 rule 9): the documentation of the three providers, and
/// the documentation of `PostgreSQL`, the engine that two of the database services run.
pub const SOURCE_HOSTS: &[&str] = &[
    "aws.amazon.com",
    "docs.aws.amazon.com",
    "learn.microsoft.com",
    "cloud.google.com",
    "docs.cloud.google.com",
    "www.postgresql.org",
];

words! {
    /// A cloud. The list is closed (ADR-017 rule 1).
    Cloud {
        /// Amazon Web Services.
        Aws => "aws",
        /// Microsoft Azure.
        Azure => "azure",
        /// Google Cloud.
        Gcp => "gcp",
    }
}

words! {
    /// What the documentation of a service says about the runs of a behaviour.
    ClaimKind {
        /// The service behaves as the runs show.
        Same => "same",
        /// The same job with another behaviour.
        Differs => "differs",
        /// The service has no such behaviour.
        Absent => "absent",
    }
}

words! {
    /// How a lesson uses the clouds (ADR-017 rule 13).
    Treatment {
        /// The design is the same on each cloud: no box has a service.
        Same => "same",
        /// Service names only: every claim is `same`.
        NamesOnly => "names-only",
        /// A claim for each run that the lesson has.
        ExistingRuns => "existing-runs",
    }
}

macro_rules! read_words {
    ($($name:ident: $expecting:literal),+ $(,)?) => {$(
        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
                use serde::de::Error as _;
                let s = d.deserialize_str(crate::ident::StrVisitor($expecting))?;
                Self::parse(&s).ok_or_else(|| {
                    D::Error::custom(format!("`{s}` is not {}", $expecting))
                })
            }
        }
    )+};
}

read_words! {
    Cloud: "a cloud: aws, azure or gcp",
    ClaimKind: "a claim: same, differs or absent",
    Treatment: "a treatment: same, names-only or existing-runs",
}

/// The host of an `https` URL: the text before the first `/`, `?` or `#`.
fn https_host(s: &str) -> Option<&str> {
    s.strip_prefix("https://")?.split(['/', '?', '#']).next()
}

fn check_source(s: &str) -> Result<(), String> {
    let why = |what: &str| {
        Err(format!(
            "source `{}`: {what}",
            s.chars().take(80).collect::<String>()
        ))
    };
    if s.len() > MAX_SOURCE_LEN {
        return why("the URL is too long");
    }
    // Printable ASCII with nothing that can end an attribute or a tag.
    if !s
        .bytes()
        .all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'\'' | b'<' | b'>' | b'\\' | b'`'))
    {
        return why("a URL has printable ASCII only, with no quote, angle bracket or backslash");
    }
    let Some(host) = https_host(s) else {
        return why("a source is an https URL");
    };
    if SOURCE_HOSTS.contains(&host) {
        Ok(())
    } else {
        why(&format!(
            "a source is on the documentation of a provider: {}",
            SOURCE_HOSTS.join(", ")
        ))
    }
}

/// The page of the provider that supports a row: an `https` URL on one of [`SOURCE_HOSTS`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct Source(String);

impl Source {
    /// The URL as text.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The host of the URL: one of [`SOURCE_HOSTS`].
    #[must_use]
    pub fn host(&self) -> &str {
        https_host(&self.0).unwrap_or_default()
    }
}

impl<'de> Deserialize<'de> for Source {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(d, "a URL string", check_source).map(Self)
    }
}

/// The service nearest to a job that the team must write.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Nearest {
    /// The short name on line 2 of the box.
    pub label: Text<MAX_NEAREST_LABEL_LEN>,
    /// The full product name.
    pub official: Text<MAX_OFFICIAL_LEN>,
    /// The icon of the provider, if the provider permits it.
    pub icon: Option<Slug>,
}

/// The service that does a job on a cloud, or the statement that the cloud has none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Service {
    /// The job, such as `gateway`.
    pub job: Slug,
    /// The cloud.
    pub cloud: Cloud,
    /// The name on the box. Absent only with `own_code`.
    pub label: Option<Text<MAX_SERVICE_LABEL_LEN>>,
    /// The full product name. Absent only with `own_code`.
    pub official: Option<Text<MAX_OFFICIAL_LEN>>,
    /// The icon of the provider: a name of `packages/site/src/cloud-icons/icons.json`, which starts
    /// with the cloud (ADR-018). Never with `own_code`.
    pub icon: Option<Slug>,
    /// The edition or the setting that the row needs.
    pub setting: Option<Text<MAX_SETTING_LEN>>,
    /// The cloud has no service for the job: the team writes it.
    #[serde(default)]
    pub own_code: bool,
    /// The service of the cloud that does a part of the job. Only with `own_code` (ADR-018).
    pub nearest: Option<Nearest>,
    /// The page that supports the row.
    pub source: Source,
    /// The day of the last check.
    pub checked: Date,
}

/// A service that can do a job, with one pro and one con (ADR-019). The rows with the same `jobs`
/// and `cloud` are one group. An option makes no claim about a run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CloudOption {
    /// The jobs that the group is for, or only [`OWN_CODE_JOB`].
    pub jobs: List<Slug, 1, MAX_OPTION_JOBS>,
    /// The cloud.
    pub cloud: Cloud,
    /// This is the service on the box: the first row of its group.
    #[serde(default)]
    pub lesson: bool,
    /// The full product name, with its edition or form if the choice needs it.
    pub official: Text<MAX_OFFICIAL_LEN>,
    /// What is good about it for this job.
    pub pro: Text<MAX_CLAIM_LEN>,
    /// What it costs or does not do.
    pub con: Text<MAX_CLAIM_LEN>,
    /// The situation in which to select it.
    pub when: Text<MAX_CLAIM_LEN>,
    /// The page that supports the row.
    pub source: Source,
    /// The day of the last check.
    pub checked: Date,
}

/// A box of a lesson and its job.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CloudBox {
    /// The actor of the lesson.
    pub actor: Slug,
    /// Its job, which `services` names for each cloud.
    pub job: Slug,
}

/// What one service does in the runs of a behaviour.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Claim {
    /// The kind of claim.
    pub claim: ClaimKind,
    /// How the service differs. Absent only when the claim is `same`.
    pub sentence: Option<Text<MAX_CLAIM_LEN>>,
    /// The setting that gives the behaviour.
    pub setting: Option<Text<MAX_SETTING_LEN>>,
    /// The page that supports the claim.
    pub source: Source,
    /// The day of the last check.
    pub checked: Date,
}

/// A behaviour that one or more runs of a lesson show, and a claim for each cloud. A claim that
/// is absent is not known: the page of that cloud then shows the General names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Behaviour {
    /// Its name in the table.
    pub name: Text<MAX_BEHAVIOUR_LEN>,
    /// The scenarios that show it.
    pub runs: List<Slug, 1, MAX_SCENARIOS>,
    /// The step whose card gets the sentence. Without it, the first step that plays a run.
    pub step: Option<Slug>,
    /// The claim for AWS.
    pub aws: Option<Claim>,
    /// The claim for Azure.
    pub azure: Option<Claim>,
    /// The claim for Google Cloud.
    pub gcp: Option<Claim>,
}

impl Behaviour {
    /// The claim for `cloud`.
    #[must_use]
    pub const fn claim(&self, cloud: Cloud) -> Option<&Claim> {
        match cloud {
            Cloud::Aws => self.aws.as_ref(),
            Cloud::Azure => self.azure.as_ref(),
            Cloud::Gcp => self.gcp.as_ref(),
        }
    }
}

/// One more line under the table of a lesson.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CloudNote {
    /// The cloud it is about.
    pub cloud: Cloud,
    /// The text.
    pub text: Text<MAX_CLAIM_LEN>,
    /// The page that supports it.
    pub source: Source,
    /// The day of the last check.
    pub checked: Date,
}

/// The clouds of one lesson.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CloudLesson {
    /// The lesson.
    pub id: LessonId,
    /// How it uses the clouds.
    pub treatment: Treatment,
    /// Its boxes with a job.
    #[serde(default)]
    pub boxes: List<CloudBox, 0, MAX_BOXES>,
    /// The behaviours of its runs.
    #[serde(default)]
    pub behaviours: List<Behaviour, 0, MAX_SCENARIOS>,
    /// The lines under its table.
    #[serde(default)]
    pub notes: List<CloudNote, 0, MAX_CLOUD_NOTES>,
}

words! {
    /// The versions of the file that this reader accepts.
    CloudsVersion {
        /// The first version.
        V1 => "1.0",
    }
}

read_words! { CloudsVersion: "a version of clouds.toml: \"1.0\"" }

/// `lessons/clouds.toml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Clouds {
    /// The version of the file.
    pub schema_version: CloudsVersion,
    /// The service of each job on each cloud.
    #[serde(default)]
    pub services: List<Service, 0, MAX_SERVICES>,
    /// The services to compare for a job (ADR-019).
    #[serde(default)]
    pub options: List<CloudOption, 0, MAX_OPTIONS>,
    /// The lessons that use the clouds.
    #[serde(default)]
    pub lessons: List<CloudLesson, 0, MAX_CLOUD_LESSONS>,
}

impl Clouds {
    /// The service row of `job` on `cloud`.
    #[must_use]
    pub fn service(&self, job: &Slug, cloud: Cloud) -> Option<&Service> {
        self.services
            .iter()
            .find(|s| s.job == *job && s.cloud == cloud)
    }
}

#[cfg(test)]
#[allow(
    clippy::unwrap_used,
    reason = "test code: a failure should stop the test"
)]
mod tests {
    use super::*;

    #[test]
    fn a_source_is_on_a_documentation_site() {
        for ok in [
            "https://docs.aws.amazon.com/a/b.html",
            "https://learn.microsoft.com/en-us/x?view=azuresql",
            "https://docs.cloud.google.com/sql#flags",
            "https://www.postgresql.org/docs/current/transaction-iso.html",
        ] {
            assert_eq!(check_source(ok), Ok(()), "{ok}");
        }
        for bad in [
            "http://docs.aws.amazon.com/a",
            "https://example.com/a",
            "https://docs.aws.amazon.com.example.com/a",
            "https://docs.aws.amazon.com@example.com/a",
            "https://example.com/docs.aws.amazon.com",
            "https://docs.aws.amazon.com:444/a",
            "https://docs.aws.amazon.com/\"onclick",
            "https://docs.aws.amazon.com/a b",
            "https://docs.aws.amazon.com/\u{e9}",
            "javascript:alert(1)",
            "",
        ] {
            assert!(check_source(bad).is_err(), "{bad}");
        }
        assert!(check_source(&format!("https://aws.amazon.com/{}", "a".repeat(300))).is_err());
    }

    #[test]
    fn unknown_words_and_fields_are_refused() {
        let ok = "schema_version = \"1.0\"\n";
        assert!(toml::from_str::<Clouds>(ok).is_ok());
        assert!(toml::from_str::<Clouds>("schema_version = \"2.0\"\n").is_err());
        assert!(toml::from_str::<Clouds>(&format!("{ok}extra = 1\n")).is_err());
        let row = |cloud: &str, label: &str| {
            format!(
                "{ok}[[services]]\njob = \"gateway\"\ncloud = \"{cloud}\"\nlabel = \"{label}\"\nofficial = \"X\"\nsource = \"https://aws.amazon.com/x\"\nchecked = \"2026-12-24\"\n"
            )
        };
        assert!(toml::from_str::<Clouds>(&row("aws", "Payment Cryptography")).is_ok());
        assert!(toml::from_str::<Clouds>(&row("ibm", "X")).is_err());
        assert!(toml::from_str::<Clouds>(&row("aws", "Payment Cryptography2")).is_err());
    }
}
