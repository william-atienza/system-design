//! The compiled lesson of each cloud (ADR-017 rule 2): `lessons/<id>/<cloud>.json`.
//!
//! It is `lesson.json` with the service names on the boxes, the sentence of each claim at the
//! end of one card, and `cloud`: the state of the page and the table of the three clouds. The
//! General file is an input here and never changes.

use lesson_schema::{
    Behaviour, Claim, Cloud, CloudLesson, CloudOption, Clouds, Date, Lesson, OWN_CODE_JOB, Service,
    Slug, Source, Treatment,
};
use serde_json::{Map, Value as Json, json};

use crate::check::clouds::{fresh, step_of};

/// Line 2 of a box when the cloud has no service for its job.
pub const OWN_CODE: &str = "Your code";
/// The language of the sentences in `clouds.toml`.
const LANGUAGE: &str = "en";

/// The rows of one lesson that can be used on one day.
struct View<'a> {
    clouds: &'a Clouds,
    row: Option<&'a CloudLesson>,
    today: &'a str,
}

impl<'a> View<'a> {
    fn service(&self, job: &lesson_schema::Slug, cloud: Cloud) -> Option<&'a Service> {
        self.clouds
            .service(job, cloud)
            .filter(|s| fresh(&s.checked, self.today))
    }

    fn claim(&self, b: &'a Behaviour, cloud: Cloud) -> Option<&'a Claim> {
        b.claim(cloud).filter(|c| fresh(&c.checked, self.today))
    }

    /// Rule 9: the names of a cloud show only when each box has a verified service and each
    /// behaviour has a verified claim.
    fn verified(&self, row: &'a CloudLesson, cloud: Cloud) -> bool {
        !row.boxes.is_empty()
            && row
                .boxes
                .iter()
                .all(|b| self.service(&b.job, cloud).is_some())
            && row
                .behaviours
                .iter()
                .all(|b| self.claim(b, cloud).is_some())
    }

    fn state(&self, cloud: Cloud) -> &'static str {
        match self.row {
            Some(r) if r.treatment == Treatment::Same => "same",
            Some(r) if self.verified(r, cloud) => "named",
            _ => "general",
        }
    }
}

/// The compiled lesson for `cloud`, from the text of `lesson.json`.
#[must_use]
pub fn cloud_json(
    general: &str,
    lesson: &Lesson,
    clouds: &Clouds,
    cloud: Cloud,
    today: &str,
) -> String {
    let mut doc: Json = serde_json::from_str(general).unwrap_or_default();
    let view = View {
        clouds,
        row: clouds.lessons.iter().find(|l| l.id == lesson.id),
        today,
    };
    let state = view.state(cloud);
    let mut labels: Vec<&str> = Vec::new();
    if let (Some(row), "named") = (view.row, state) {
        name_boxes(&mut doc, &view, row, cloud, &mut labels);
        add_sentences(&mut doc, &view, row, lesson, cloud);
    }
    let table = view.row.map(|row| table(&view, row, lesson));
    let (jobs, behaviours, notes) = table.unwrap_or_default();
    let options = match (view.row, state) {
        (Some(row), "named" | "same") => options(&view, row, lesson, cloud),
        _ => Vec::new(),
    };
    if let Some(o) = doc.as_object_mut() {
        o.insert(
            "cloud".into(),
            json!({
                "id": cloud.as_str(),
                "state": state,
                "services": labels,
                "jobs": jobs,
                "behaviours": behaviours,
                "notes": notes,
                "options": options,
            }),
        );
    }
    let mut text = serde_json::to_string_pretty(&doc).unwrap_or_default();
    text.push('\n');
    text
}

/// Rule 6: the service on line 1 and the General name on line 2, in scene order.
fn name_boxes<'a>(
    doc: &mut Json,
    view: &View<'a>,
    row: &CloudLesson,
    cloud: Cloud,
    labels: &mut Vec<&'a str>,
) {
    let actors = doc
        .pointer_mut("/scene/actors")
        .and_then(Json::as_array_mut)
        .into_iter()
        .flatten()
        .filter_map(Json::as_object_mut);
    for actor in actors {
        let id = actor.get("id").and_then(Json::as_str).unwrap_or_default();
        let Some(b) = row.boxes.iter().find(|b| b.actor.as_str() == id) else {
            continue;
        };
        let Some(service) = view.service(&b.job, cloud) else {
            continue;
        };
        if let Some(label) = &service.label {
            let general = actor.insert("name".into(), label.as_str().into());
            actor.insert("job".into(), general.unwrap_or_default());
            if let Some(icon) = &service.icon {
                actor.insert("logo".into(), icon.as_str().into());
            }
            if !labels.contains(&label.as_str()) {
                labels.push(label.as_str());
            }
        } else {
            let mut job = OWN_CODE.to_owned();
            if let Some(near) = &service.nearest {
                job = format!("{job} + {}", near.label.as_str());
                if let Some(icon) = &near.icon {
                    actor.insert("nearest".into(), icon.as_str().into());
                }
            }
            actor.insert("job".into(), job.into());
        }
    }
}

/// Rule 8: the sentence of each claim that is not `same`, as the last paragraph of one card.
fn add_sentences(
    doc: &mut Json,
    view: &View<'_>,
    row: &CloudLesson,
    lesson: &Lesson,
    cloud: Cloud,
) {
    for b in &row.behaviours {
        let sentence = view.claim(b, cloud).and_then(|c| c.sentence.as_ref());
        let (Some(sentence), Some(step)) = (sentence, step_of(lesson, b)) else {
            continue;
        };
        let card = doc
            .pointer_mut(&format!("/prose/{LANGUAGE}/{}", step.id))
            .and_then(Json::as_array_mut);
        if let Some(card) = card {
            card.push(json!({
                "kind": "paragraph",
                "children": [{ "kind": "text", "text": sentence.as_str() }],
            }));
        }
    }
}

/// The source and the check date of a cell or a note, with its setting.
fn cell(setting: Option<&str>, source: &Source, checked: &Date) -> Map<String, Json> {
    let mut o = Map::new();
    if let Some(s) = setting {
        o.insert("setting".into(), s.into());
    }
    o.insert("source".into(), source.as_str().into());
    o.insert("checked".into(), checked.as_str().into());
    o
}

/// Each job of the lesson with the General names of its boxes, in scene order.
fn jobs_of<'a>(row: &'a CloudLesson, lesson: &'a Lesson) -> Vec<(&'a Slug, Vec<&'a str>)> {
    let mut jobs: Vec<(&Slug, Vec<&str>)> = Vec::new();
    for a in &lesson.scene.actors {
        let Some(b) = row.boxes.iter().find(|b| b.actor == a.id) else {
            continue;
        };
        match jobs.iter_mut().find(|(job, _)| **job == b.job) {
            Some((_, names)) => names.push(a.name.as_str()),
            None => jobs.push((&b.job, vec![a.name.as_str()])),
        }
    }
    jobs
}

/// The groups of options of one cloud page (ADR-019): one for each job of the lesson that has
/// options, in scene order, then the group for the code of the team. A group with a row that is
/// too old is out.
fn options(view: &View<'_>, row: &CloudLesson, lesson: &Lesson, cloud: Cloud) -> Vec<Json> {
    let group = |names: &[&str], ours: &dyn Fn(&CloudOption) -> bool| {
        let rows: Vec<&CloudOption> = view
            .clouds
            .options
            .iter()
            .filter(|o| o.cloud == cloud && ours(o))
            .collect();
        if rows.is_empty() || !rows.iter().all(|o| fresh(&o.checked, view.today)) {
            return None;
        }
        let rows: Vec<Json> = rows.into_iter().map(option).collect();
        Some(json!({ "names": names, "rows": rows }))
    };
    let mut groups: Vec<(&CloudOption, Vec<&str>)> = Vec::new();
    for (job, names) in jobs_of(row, lesson) {
        let shared = view
            .clouds
            .options
            .iter()
            .find(|o| o.cloud == cloud && o.jobs.iter().any(|j| j == job));
        let Some(shared) = shared else { continue };
        match groups.iter_mut().find(|(o, _)| o.jobs == shared.jobs) {
            Some((_, all)) => all.extend(names),
            None => groups.push((shared, names)),
        }
    }
    groups
        .iter()
        .filter_map(|(first, names)| group(names, &|o| o.jobs == first.jobs))
        .chain(group(&[], &|o| {
            o.jobs.iter().any(|j| j.as_str() == OWN_CODE_JOB)
        }))
        .collect()
}

fn option(o: &CloudOption) -> Json {
    let mut row = cell(None, &o.source, &o.checked);
    row.insert("official".into(), o.official.as_str().into());
    if o.lesson {
        row.insert("lesson".into(), true.into());
    }
    row.insert("pro".into(), o.pro.as_str().into());
    row.insert("con".into(), o.con.as_str().into());
    row.insert("when".into(), o.when.as_str().into());
    Json::Object(row)
}

/// The rows of the table (rule 12). They are the same on each cloud page; a cloud with no
/// verified row has no cell.
fn table(view: &View<'_>, row: &CloudLesson, lesson: &Lesson) -> (Vec<Json>, Vec<Json>, Vec<Json>) {
    let jobs = jobs_of(row, lesson)
        .into_iter()
        .map(|(job, names)| {
            let mut cells = Map::new();
            for c in Cloud::ALL {
                let Some(s) = view.service(job, *c) else {
                    continue;
                };
                let mut o = cell(
                    s.setting.as_ref().map(lesson_schema::Text::as_str),
                    &s.source,
                    &s.checked,
                );
                match &s.official {
                    Some(name) => o.insert("official".into(), name.as_str().into()),
                    None => o.insert("own_code".into(), true.into()),
                };
                if let Some(near) = &s.nearest {
                    o.insert("nearest".into(), near.official.as_str().into());
                }
                cells.insert(c.as_str().into(), Json::Object(o));
            }
            json!({ "names": names, "cells": cells })
        })
        .collect();
    let behaviours = row
        .behaviours
        .iter()
        .map(|b| {
            let mut cells = Map::new();
            for c in Cloud::ALL {
                let Some(claim) = view.claim(b, *c) else {
                    continue;
                };
                let setting = claim.setting.as_ref().map(lesson_schema::Text::as_str);
                let mut o = cell(setting, &claim.source, &claim.checked);
                o.insert("claim".into(), claim.claim.as_str().into());
                if let Some(s) = &claim.sentence {
                    o.insert("sentence".into(), s.as_str().into());
                }
                cells.insert(c.as_str().into(), Json::Object(o));
            }
            json!({ "name": b.name.as_str(), "cells": cells })
        })
        .collect();
    let notes = row
        .notes
        .iter()
        .filter(|n| fresh(&n.checked, view.today))
        .map(|n| {
            let mut o = cell(None, &n.source, &n.checked);
            o.insert("cloud".into(), n.cloud.as_str().into());
            o.insert("text".into(), n.text.as_str().into());
            Json::Object(o)
        })
        .collect();
    (jobs, behaviours, notes)
}
