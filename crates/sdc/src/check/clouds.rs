//! `lessons/clouds.toml` (ADR-017): the rules that need the lessons, and the age of each row.
//!
//! SDC117 a name that is not there, SDC118 a claim rule, SDC119 a second row for one key, SDC120 a
//! check date that is not a day up to today and SDC121 a rule for a group of options are problems. A row that is not there or is
//! too old is a warning: the page of that cloud then shows the General names (rule 9).

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use lesson_schema::{
    Behaviour, ClaimKind, Cloud, CloudLesson, CloudOption, Clouds, Date, Lesson, MAX_CLAIM_WORDS,
    OPTIONS_PER_GROUP, OWN_CODE_JOB, PartName, Service, Slug, Source, Treatment,
};
use toml::Spanned;
use toml::de::DeTable;

use super::{Warning, lesson, prose, read};
use crate::build::bind;
use crate::day;
use crate::diag::{Code, Diag, line_col};

/// The file, relative to the root.
pub const FILE: &str = "lessons/clouds.toml";
/// Most days from the last check of a row: a page does not use an older one (ADR-017 rule 9).
pub const MAX_AGE_DAYS: i64 = 180;
/// The days before that limit in which a row has a warning.
const WARN_DAYS: i64 = 30;

/// The documentation of `PostgreSQL`, one of the permitted hosts.
const POSTGRES_DOCS: &str = "www.postgresql.org";

/// Whether a row checked on `checked` can be used on `today`.
#[must_use]
pub fn fresh(checked: &Date, today: &str) -> bool {
    match (day::number(checked.as_str()), day::number(today)) {
        (Some(c), Some(t)) => (0..=MAX_AGE_DAYS).contains(&t.saturating_sub(c)),
        _ => false,
    }
}

/// The step whose card gets the sentences of `b`: the one that it names, else the first that
/// plays one of its runs.
#[must_use]
pub fn step_of<'a>(lesson: &'a Lesson, b: &Behaviour) -> Option<&'a lesson_schema::Step> {
    let plays = |s: &&lesson_schema::Step| match &b.step {
        Some(id) => s.id == *id,
        None => bind::played_scenario(lesson, s.part)
            .is_some_and(|run| b.runs.iter().any(|r| r.as_str() == run)),
    };
    lesson.steps.iter().find(plays)
}

/// What a check of the file writes to.
struct Out<'a> {
    src: &'a str,
    table: &'a Spanned<DeTable<'a>>,
    diags: &'a mut Vec<Diag>,
    warnings: &'a mut Vec<Warning>,
}

impl Out<'_> {
    fn at(&self, path: &str) -> (usize, usize) {
        lesson::locate(self.table, path).map_or((1, 1), |s| line_col(self.src, s.start))
    }

    fn problem(&mut self, path: &str, code: Code, what: &str) {
        let at = self.at(path);
        self.diags
            .push(Diag::at(FILE, at, code, format!("{path}: {what}")));
    }

    fn warn(&mut self, path: &str, what: &str) {
        self.warnings.push(Warning {
            file: FILE.to_owned(),
            line: self.at(path).0,
            message: format!("{path}: {what}"),
        });
    }

    /// Plain text only: an angle bracket is refused, as raw HTML is in a card (ADR-003 rule 4).
    fn plain(&mut self, path: &str, text: &str) {
        if text.contains(['<', '>']) {
            self.problem(
                path,
                Code::RawHtml,
                "text has no angle bracket: it is plain text",
            );
        }
    }

    fn words(&mut self, path: &str, text: &str) {
        self.plain(path, text);
        let n = prose::word_count(text);
        if n > MAX_CLAIM_WORDS {
            self.problem(
                path,
                Code::CloudClaim,
                &format!("the sentence has {n} words; the limit is {MAX_CLAIM_WORDS}"),
            );
        }
    }

    /// The documentation of `PostgreSQL` is a source only for a service that runs it (ADR-017 rule 9).
    fn engine(&mut self, path: &str, source: &Source, runs_postgres: bool) {
        if source.host() == POSTGRES_DOCS && !runs_postgres {
            self.problem(
                path,
                Code::CloudClaim,
                "the PostgreSQL documentation is a source only for a service with PostgreSQL in its official name",
            );
        }
    }

    /// The check date: a day of the calendar that is not after today, and its age.
    fn checked(&mut self, path: &str, date: &Date, today: &str, then: &str) {
        let Some(now) = day::number(today) else {
            return;
        };
        let age = day::number(date.as_str()).map(|d| now.saturating_sub(d));
        match age {
            None => self.problem(
                path,
                Code::CloudDate,
                &format!("`{}` is not a day of the calendar", date.as_str()),
            ),
            Some(n) if n < 0 => self.problem(
                path,
                Code::CloudDate,
                &format!("`{}` is after today, {today}", date.as_str()),
            ),
            Some(n) if n > MAX_AGE_DAYS => self.warn(
                path,
                &format!("the last check was {n} days ago; the limit is {MAX_AGE_DAYS}. {then}"),
            ),
            Some(n) if n > MAX_AGE_DAYS.saturating_sub(WARN_DAYS) => self.warn(
                path,
                &format!(
                    "check this row again: it is too old in {} days",
                    MAX_AGE_DAYS.saturating_sub(n).saturating_add(1)
                ),
            ),
            Some(_) => {}
        }
    }
}

/// What a page does when a service, a claim or a note is too old.
const GENERAL: &str = "The page of this cloud shows the General names";

/// Reads and checks the file. `None` when there is none, or it does not have the right shape.
pub(super) fn check(
    root: &Path,
    lessons: &[lesson::Loaded],
    today: &str,
    diags: &mut Vec<Diag>,
    warnings: &mut Vec<Warning>,
) -> Option<Clouds> {
    if std::fs::symlink_metadata(root.join(FILE)).is_err() {
        return None;
    }
    let src = read(root, FILE, diags)?;
    prose::check_hidden(FILE, &src, diags);
    let table = match DeTable::parse(&src) {
        Ok(t) => t,
        Err(e) => {
            let at = e.span().map_or((1, 1), |s| line_col(&src, s.start));
            diags.push(Diag::at(FILE, at, Code::TomlSyntax, e.message()));
            return None;
        }
    };
    let clouds: Clouds = match toml::from_str(&src) {
        Ok(c) => c,
        Err(e) => {
            let at = e.span().map_or((1, 1), |s| line_col(&src, s.start));
            let path = e.span().and_then(|s| lesson::path_at(&table, s.start));
            let message = path.map_or_else(
                || e.message().to_owned(),
                |p| format!("{p}: {}", e.message()),
            );
            diags.push(Diag::at(FILE, at, lesson::shape_code(e.message()), message));
            return None;
        }
    };
    let mut out = Out {
        src: &src,
        table: &table,
        diags,
        warnings,
    };
    let mut keys = BTreeSet::new();
    for (n, s) in clouds.services.iter().enumerate() {
        let path = format!("services[{n}]");
        if !keys.insert((s.job.as_str(), s.cloud)) {
            out.problem(
                &format!("{path}.job"),
                Code::CloudDuplicate,
                &format!("job `{}` has two rows for `{}`", s.job, s.cloud),
            );
        }
        service(&mut out, &path, s, today);
    }
    options(&mut out, &clouds, today);
    let mut ids = BTreeSet::new();
    for (n, l) in clouds.lessons.iter().enumerate() {
        let path = format!("lessons[{n}]");
        if !ids.insert(l.id.as_str()) {
            out.problem(
                &format!("{path}.id"),
                Code::CloudDuplicate,
                &format!("lesson `{}` has two rows", l.id),
            );
        }
        match lessons.iter().find(|x| x.lesson.id == l.id) {
            Some(found) => one_lesson(&mut out, &path, l, &found.lesson, &clouds, today),
            None => out.problem(
                &format!("{path}.id"),
                Code::CloudReference,
                &format!("there is no lesson `{}`", l.id),
            ),
        }
    }
    Some(clouds)
}

fn service(out: &mut Out<'_>, path: &str, s: &Service, today: &str) {
    let named = s.label.is_some() && s.official.is_some();
    let unnamed = s.label.is_none() && s.official.is_none();
    if (s.own_code && !unnamed) || (!s.own_code && !named) {
        out.problem(
            &format!("{path}.job"),
            Code::CloudClaim,
            "a row has a label and an official name, or only own_code = true",
        );
    }
    let ours = |icon: &lesson_schema::Slug| {
        icon.as_str()
            .strip_prefix(s.cloud.as_str())
            .is_some_and(|rest| rest.starts_with('-'))
    };
    if s.icon.as_ref().is_some_and(|i| s.own_code || !ours(i)) {
        out.problem(
            &format!("{path}.icon"),
            Code::CloudClaim,
            "an icon starts with the id of its cloud, and a row with own_code = true has no icon",
        );
    }
    if let Some(near) = &s.nearest {
        if !s.own_code || near.icon.as_ref().is_some_and(|i| !ours(i)) {
            out.problem(
                &format!("{path}.nearest"),
                Code::CloudClaim,
                "only a row with own_code = true has a nearest service, and its icon starts with the id of its cloud",
            );
        }
        out.plain(&format!("{path}.nearest.label"), near.label.as_str());
        out.plain(&format!("{path}.nearest.official"), near.official.as_str());
    }
    for (field, text) in [
        ("label", s.label.as_ref().map(lesson_schema::Text::as_str)),
        (
            "official",
            s.official.as_ref().map(lesson_schema::Text::as_str),
        ),
        (
            "setting",
            s.setting.as_ref().map(lesson_schema::Text::as_str),
        ),
    ] {
        if let Some(text) = text {
            out.plain(&format!("{path}.{field}"), text);
        }
    }
    out.engine(&format!("{path}.source"), &s.source, is_postgres(s));
    out.checked(&format!("{path}.checked"), &s.checked, today, GENERAL);
}

/// The rows of one group, with their places in the file.
type Group<'a> = Vec<(usize, &'a CloudOption)>;

/// The options (ADR-019): each row, then each group of rows with the same jobs and cloud.
fn options(out: &mut Out<'_>, clouds: &Clouds, today: &str) {
    let mut groups: BTreeMap<(Cloud, &[Slug]), Group<'_>> = BTreeMap::new();
    for (n, o) in clouds.options.iter().enumerate() {
        let path = format!("options[{n}]");
        out.plain(&format!("{path}.official"), o.official.as_str());
        for (field, text) in [("pro", &o.pro), ("con", &o.con), ("when", &o.when)] {
            out.words(&format!("{path}.{field}"), text.as_str());
        }
        if !["When ", "For "]
            .iter()
            .any(|w| o.when.as_str().starts_with(w))
        {
            out.problem(
                &format!("{path}.when"),
                Code::CloudClaim,
                "the text starts with \"When\" or \"For\"",
            );
        }
        out.engine(
            &format!("{path}.source"),
            &o.source,
            o.official.as_str().contains("PostgreSQL"),
        );
        out.checked(
            &format!("{path}.checked"),
            &o.checked,
            today,
            "The pages do not show this group of options",
        );
        groups
            .entry((o.cloud, o.jobs.as_slice()))
            .or_default()
            .push((n, o));
    }
    let mut grouped = BTreeSet::new();
    for ((cloud, jobs), rows) in &groups {
        for job in *jobs {
            if !grouped.insert((*cloud, job.as_str())) {
                let first = rows.first().map_or(0, |(n, _)| *n);
                out.problem(
                    &format!("options[{first}].jobs"),
                    Code::CloudDuplicate,
                    &format!("job `{job}` is in two groups for `{cloud}`"),
                );
            }
        }
        group(out, clouds, *cloud, jobs, rows);
    }
}

fn group(out: &mut Out<'_>, clouds: &Clouds, cloud: Cloud, jobs: &[Slug], rows: &Group<'_>) {
    let Some((first, top)) = rows.first() else {
        return;
    };
    let path = format!("options[{first}]");
    if !OPTIONS_PER_GROUP.contains(&rows.len()) {
        out.problem(
            &format!("{path}.jobs"),
            Code::CloudOptions,
            &format!(
                "the group has {} rows; a group has {} to {}",
                rows.len(),
                OPTIONS_PER_GROUP.start(),
                OPTIONS_PER_GROUP.end()
            ),
        );
    }
    let mut names = BTreeSet::new();
    for (n, o) in rows {
        if !names.insert(o.official.as_str()) {
            out.problem(
                &format!("options[{n}].official"),
                Code::CloudDuplicate,
                &format!("the group has `{}` two times", o.official.as_str()),
            );
        }
    }
    let own = jobs.iter().any(|j| j.as_str() == OWN_CODE_JOB);
    if own && jobs.len() > 1 {
        out.problem(
            &format!("{path}.jobs"),
            Code::CloudOptions,
            "`own-code` is alone in its group",
        );
    }
    let marked: Vec<usize> = rows
        .iter()
        .filter(|(_, o)| o.lesson)
        .map(|(n, _)| *n)
        .collect();
    let expected: &[usize] = if own { &[] } else { &[*first] };
    if marked != expected {
        out.problem(
                &format!("{path}.lesson"),
                Code::CloudOptions,
                "the first row of a group has lesson = true, and no other row. A group of `own-code` has none",
            );
    }
    if own {
        return;
    }
    for job in jobs {
        // The row of the lesson is the service on the box, perhaps with its edition or its form.
        match clouds.service(job, cloud).map(|s| s.official.as_ref()) {
            None => out.problem(
                &format!("{path}.jobs"),
                Code::CloudReference,
                &format!("job `{job}` has no service row for `{cloud}`"),
            ),
            Some(Some(name)) if top.official.as_str().starts_with(name.as_str()) => {}
            Some(_) => out.problem(
                &format!("{path}.official"),
                Code::CloudOptions,
                &format!(
                    "the first row starts with the official name of the service of job `{job}`"
                ),
            ),
        }
    }
}

fn is_postgres(s: &Service) -> bool {
    s.official
        .as_ref()
        .is_some_and(|o| o.as_str().contains("PostgreSQL"))
}

/// Does a service of this lesson on this cloud run `PostgreSQL`?
fn lesson_runs_postgres(row: &CloudLesson, clouds: &Clouds, cloud: Cloud) -> bool {
    row.boxes
        .iter()
        .filter_map(|b| clouds.service(&b.job, cloud))
        .any(is_postgres)
}

fn one_lesson(
    out: &mut Out<'_>,
    path: &str,
    row: &CloudLesson,
    lesson: &Lesson,
    clouds: &Clouds,
    today: &str,
) {
    let empty = row.boxes.is_empty() && row.behaviours.is_empty() && row.notes.is_empty();
    if row.treatment == Treatment::Same {
        if !empty {
            out.problem(
                &format!("{path}.treatment"),
                Code::CloudClaim,
                "a lesson that is the same on each cloud has no box, behaviour or note",
            );
        }
        return;
    }
    if row.boxes.is_empty() {
        out.problem(
            &format!("{path}.id"),
            Code::CloudClaim,
            "the lesson names no box",
        );
    }
    let mut actors = BTreeSet::new();
    for (n, b) in row.boxes.iter().enumerate() {
        let at = format!("{path}.boxes[{n}]");
        if !lesson.scene.actors.iter().any(|a| a.id == b.actor) {
            out.problem(
                &format!("{at}.actor"),
                Code::CloudReference,
                &format!("lesson `{}` has no actor `{}`", lesson.id, b.actor),
            );
        }
        if !actors.insert(b.actor.as_str()) {
            out.problem(
                &format!("{at}.actor"),
                Code::CloudDuplicate,
                &format!("actor `{}` has two jobs", b.actor),
            );
        }
        for cloud in Cloud::ALL {
            if clouds.service(&b.job, *cloud).is_none() {
                out.warn(
                    &format!("{at}.job"),
                    &format!(
                        "job `{}` has no service row for `{cloud}`. The page of this cloud shows the General names",
                        b.job
                    ),
                );
            }
        }
    }
    runs(out, path, row, lesson);
    for (n, b) in row.behaviours.iter().enumerate() {
        behaviour(
            out,
            &format!("{path}.behaviours[{n}]"),
            b,
            row,
            lesson,
            clouds,
            today,
        );
    }
    for (n, note) in row.notes.iter().enumerate() {
        let at = format!("{path}.notes[{n}]");
        out.words(&format!("{at}.text"), note.text.as_str());
        out.engine(
            &format!("{at}.source"),
            &note.source,
            lesson_runs_postgres(row, clouds, note.cloud),
        );
        out.checked(&format!("{at}.checked"), &note.checked, today, GENERAL);
    }
}

/// Each run of the lesson is in one behaviour: a name on a box is a statement about every run.
fn runs(out: &mut Out<'_>, path: &str, row: &CloudLesson, lesson: &Lesson) {
    let mut seen = BTreeSet::new();
    for (n, b) in row.behaviours.iter().enumerate() {
        for (m, run) in b.runs.iter().enumerate() {
            let at = format!("{path}.behaviours[{n}].runs[{m}]");
            if !lesson.scenarios.iter().any(|s| s.id == *run) {
                out.problem(
                    &at,
                    Code::CloudReference,
                    &format!("lesson `{}` has no run `{run}`", lesson.id),
                );
            }
            if !seen.insert(run.as_str()) {
                out.problem(
                    &at,
                    Code::CloudDuplicate,
                    &format!("run `{run}` is in two behaviours"),
                );
            }
        }
    }
    for s in &lesson.scenarios {
        if !seen.contains(s.id.as_str()) {
            out.problem(
                &format!("{path}.id"),
                Code::CloudClaim,
                &format!("run `{}` is in no behaviour", s.id),
            );
        }
    }
}

fn behaviour(
    out: &mut Out<'_>,
    path: &str,
    b: &Behaviour,
    row: &CloudLesson,
    lesson: &Lesson,
    clouds: &Clouds,
    today: &str,
) {
    out.plain(&format!("{path}.name"), b.name.as_str());
    let step = step_of(lesson, b);
    if let (Some(id), None) = (&b.step, step) {
        out.problem(
            &format!("{path}.step"),
            Code::CloudReference,
            &format!("lesson `{}` has no step `{id}`", lesson.id),
        );
    }
    let mut speaks = false;
    for cloud in Cloud::ALL {
        let at = format!("{path}.{cloud}");
        let Some(c) = b.claim(*cloud) else {
            out.warn(
                &format!("{path}.name"),
                &format!("no claim for `{cloud}`. The page of this cloud shows the General names"),
            );
            continue;
        };
        if let Some(s) = &c.setting {
            out.plain(&format!("{at}.setting"), s.as_str());
        }
        out.engine(
            &format!("{at}.source"),
            &c.source,
            lesson_runs_postgres(row, clouds, *cloud),
        );
        out.checked(&format!("{at}.checked"), &c.checked, today, GENERAL);
        if c.claim != ClaimKind::Same && row.treatment == Treatment::NamesOnly {
            out.problem(
                &format!("{at}.claim"),
                Code::CloudClaim,
                "a names-only lesson has only claims that are `same`",
            );
        }
        match (&c.sentence, c.claim) {
            (None, ClaimKind::Same) => {}
            (Some(_), ClaimKind::Same) => out.problem(
                &format!("{at}.sentence"),
                Code::CloudClaim,
                "a claim that is `same` has no sentence",
            ),
            (None, _) => out.problem(
                &format!("{at}.claim"),
                Code::CloudClaim,
                "a claim that is not `same` has a sentence",
            ),
            (Some(s), _) => {
                speaks = true;
                let at = format!("{at}.sentence");
                out.words(&at, s.as_str());
                let label = row
                    .boxes
                    .iter()
                    .filter_map(|b| clouds.service(&b.job, *cloud)?.label.as_ref())
                    .any(|l| {
                        s.as_str()
                            .strip_prefix(l.as_str())
                            .is_some_and(|rest| rest.starts_with(": "))
                    });
                if !label {
                    out.problem(
                        &at,
                        Code::CloudClaim,
                        "the sentence starts with the label of a service of this lesson, then a colon",
                    );
                }
            }
        }
    }
    // The site shows the later parts in forms of their own, which hold no added paragraph.
    let free = step.is_some_and(|s| {
        !matches!(
            s.part,
            PartName::TradeOffs | PartName::WhenNot | PartName::Compliance | PartName::Decide
        )
    });
    if speaks && !free {
        out.problem(
            &format!("{path}.name"),
            Code::CloudClaim,
            "no card can show the sentences: name a step of the parts stakes to alternatives in `step`",
        );
    }
}
