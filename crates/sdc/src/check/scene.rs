//! The scene lint (P0-19, #166 item 2): the layout rules of the design language that a
//! lesson's `[scene]` can break, checked against the same runs the lesson plays.
//!
//! | Code   | Rule              | What is checked                                                         |
//! | ------ | ----------------- | ----------------------------------------------------------------------- |
//! | SDC090 | ID-2, ST-4, ST-9  | every box keeps 24 px from the sides and the bottom and 32 px from the top |
//! | SDC091 | ID-10             | boxes of a later zone are 48 px or more below those of an earlier one    |
//! | SDC092 | ST-15, NEP-18     | a pair of edges, one each way, joins nodes whose centres line up; it may have one bend only where no straight place exists |
//! | SDC093 | NEP-4             | an actor name has 20 characters or fewer                                |
//! | SDC094 | NEP-19            | no edge route passes through a node box                                 |
//! | SDC095 | NEP-24, NEP-25    | two different `op` values never give the same packet label              |
//! | SDC096 | K-7               | a run gives a row of the table each field that `columns` names          |
//!
//! A store's height follows the run being played (NEP-11): 96 plus 24 for each row the store
//! holds at most, from 1 to 4. An actor of the trace kind `store` or `ledger` is a store with no
//! row too, as in the player. An actor that a run does not have keeps the box of a node: the
//! player does not draw it, and its place stays free (CMP-4). So SDC090, SDC091 and SDC094 are judged once for each scenario
//! the lesson runs, with the heights of that run. A scenario that cannot run is reported by
//! `sdc build` (SDC072 to SDC074); here it is skipped. Chips and zone labels have no place in
//! the scene data, so NEP-19 covers node boxes only: the renderer checks the rest.

use std::collections::{BTreeMap, BTreeSet};

use lesson_schema::{Actor, Lesson, Zone};
use serde_json::Value as Json;
use toml::Spanned;
use toml::de::DeTable;

use super::lesson::locate;
use crate::build::{emit, run};
use crate::diag::{Code, Diag, line_col};

/// Scene width and height, in scene px (ID-2).
const WIDTH: i32 = 1200;
const HEIGHT: i32 = 675;
/// Space between a box and the left, right and bottom edge (ST-4).
const SIDE_MARGIN: i32 = 24;
/// Space above the first zone's highest box (ST-9, #160).
const TOP_MARGIN: i32 = 32;
/// The least space between the boxes of two zones (ID-10).
const ZONE_GAP: i32 = 48;
/// A node box (NEP-1) and a store box (NEP-10).
const NODE: (i32, i32) = (272, 64);
const STORE_WIDTH: i32 = 352;
/// Longest actor name that fits a node (NEP-4).
const NAME_MAX: usize = 20;
/// Distance between two edges of one pair (NEP-18 rule 2), counted from the shared port.
const PAIR_SHIFT: i32 = 8;
/// Where the bends of a top-to-bottom route sit above the lower port (NEP-18 rule 3).
const BEND_ABOVE: i32 = 16;
/// NEP-18 rule 3a: how far a pair with one bend goes, along its middle, from the side of the upper
/// node (a slip comes to rest there) and down to the top of the lower one.
const BEND_ROOM: (i32, i32) = (96, 48);
/// NEP-18 rule 3b: a side entry is this far below the top of its store, and starts as far or more
/// past the side of it.
const ENTRY: i32 = 24;

/// What one scenario's run says about the scene.
struct Run {
    scenario: String,
    /// Rows each store holds at most, by actor id (NEP-11).
    rows: BTreeMap<String, usize>,
    /// The fields of each store's rows, by actor id and table (K-7).
    fields: BTreeMap<String, BTreeMap<String, BTreeSet<String>>>,
    /// Every `op` the run sends.
    ops: BTreeSet<String>,
    /// The actors and the edges of the run. The player draws no other box and no other rail.
    parts: BTreeSet<String>,
}

/// Whether the player draws the actor or the edge `id` in `run`. With no run, it is not known.
fn is_drawn(run: Option<&Run>, id: &lesson_schema::Slug) -> bool {
    run.is_none_or(|r| r.parts.contains(id.as_str()))
}

/// An axis-aligned box: left, top, right, bottom.
#[derive(Clone, Copy)]
struct Rect {
    l: i32,
    t: i32,
    r: i32,
    b: i32,
}

fn rows_run(scenario: &str, trace: &Json) -> Run {
    let mut keys: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut legs: BTreeMap<String, usize> = BTreeMap::new();
    let mut fields: BTreeMap<String, BTreeMap<String, BTreeSet<String>>> = BTreeMap::new();
    let mut ops = BTreeSet::new();
    let events = trace.get("events").and_then(Json::as_array);
    for e in events.into_iter().flatten() {
        let kind = e.get("kind").and_then(Json::as_str).unwrap_or_default();
        let actor = e.get("actor").and_then(Json::as_str).unwrap_or_default();
        let payload = e.get("payload");
        let text = |k: &str| {
            payload
                .and_then(|p| p.get(k))
                .and_then(Json::as_str)
                .unwrap_or_default()
        };
        match kind {
            "row-insert" | "row-update" => {
                keys.entry(actor.to_owned()).or_default().insert(format!(
                    "{}/{}",
                    text("table"),
                    text("key")
                ));
                // An insert names its fields as the keys of `row`, an update in `changes`.
                let row = payload.and_then(|p| p.get("row")).and_then(Json::as_object);
                let list = payload
                    .and_then(|p| p.get("changes"))
                    .and_then(Json::as_array);
                let changed = list
                    .into_iter()
                    .flatten()
                    .filter_map(|c| c.get("field").and_then(Json::as_str));
                let tables = fields.entry(actor.to_owned()).or_default();
                tables.entry(text("table").to_owned()).or_default().extend(
                    row.into_iter()
                        .flat_map(|r| r.keys().map(String::as_str))
                        .chain(changed)
                        .map(str::to_owned),
                );
            }
            "post-entry" => {
                let n = legs.entry(actor.to_owned()).or_default();
                *n = n.saturating_add(1);
            }
            "send" => {
                if let Some(op) = payload.and_then(|p| p.get("op")).and_then(Json::as_str) {
                    ops.insert(op.to_owned());
                }
            }
            _ => {}
        }
    }
    let mut rows: BTreeMap<String, usize> = keys.into_iter().map(|(a, k)| (a, k.len())).collect();
    for (actor, n) in legs {
        let slot = rows.entry(actor).or_default();
        *slot = (*slot).max(n);
    }
    let actors = trace.get("actors").and_then(Json::as_array);
    for a in actors.into_iter().flatten() {
        let text = |k: &str| a.get(k).and_then(Json::as_str).unwrap_or_default();
        if matches!(text("kind"), "store" | "ledger") {
            rows.entry(text("id").to_owned()).or_default();
        }
    }
    let parts = ["actors", "edges"]
        .iter()
        .filter_map(|list| trace.get(*list).and_then(Json::as_array))
        .flatten()
        .filter_map(|part| part.get("id").and_then(Json::as_str))
        .map(str::to_owned)
        .collect();
    Run {
        scenario: scenario.to_owned(),
        rows,
        fields,
        ops,
        parts,
    }
}

/// NEP-24: the full word of each `op` that is itself a short form. The player has the same list
/// (`packages/player/src/scene/vocabulary.ts`), and `tests/packet-words.json` holds the two
/// together.
const OP_WORDS: [(&str, &str); 9] = [
    ("ack", "confirm"),
    ("acked", "confirm"),
    ("bal", "balance"),
    ("def", "schema"),
    ("del", "delete"),
    ("evt", "event"),
    ("msg", "message"),
    ("pend", "pending"),
    ("reg", "register"),
];

/// The packet label of an `op` (NEP-24): its full word in upper case, with hyphens as spaces.
pub(super) fn packet_label(op: &str) -> String {
    let word = OP_WORDS
        .iter()
        .find_map(|(short, word)| (*short == op).then_some(*word))
        .unwrap_or(op);
    word.replace('-', " ").to_uppercase()
}

fn zone_rank(z: Zone) -> u8 {
    match z {
        Zone::Customer => 0,
        Zone::Edge => 1,
        Zone::Services => 2,
        Zone::Data => 3,
        Zone::External => 4,
    }
}

fn int(v: u16) -> i32 {
    i32::from(v)
}

fn half(v: i32) -> i32 {
    v.saturating_div(2)
}

/// The box of `actor` in `run`: a node, or a store of 96 + 24 n px (NEP-10, NEP-11). A store whose
/// columns the scene names has one more line for each table after the first.
fn size(actor: &Actor, run: Option<&Run>) -> (i32, i32) {
    let rows = run.and_then(|r| r.rows.get(actor.id.as_str())).copied();
    match rows {
        Some(n) => {
            let tables = actor
                .columns
                .as_ref()
                .and_then(|_| run?.fields.get(actor.id.as_str()))
                .map_or(0, |t| t.len().saturating_sub(1));
            let n = i32::try_from(n.clamp(1, 4).saturating_add(tables)).unwrap_or(4);
            (STORE_WIDTH, 96_i32.saturating_add(24_i32.saturating_mul(n)))
        }
        None => NODE,
    }
}

fn rect(actor: &Actor, run: Option<&Run>) -> Rect {
    let (w, h) = size(actor, run);
    let (x, y) = (int(actor.x.get()), int(actor.y.get()));
    Rect {
        l: x.saturating_sub(half(w)),
        t: y.saturating_sub(half(h)),
        r: x.saturating_add(half(w)),
        b: y.saturating_add(half(h)),
    }
}

/// Diagnostics collected over every run, with the scenarios that share one message.
#[derive(Default)]
struct Findings(BTreeMap<(Code, String, String), Vec<String>>);

impl Findings {
    fn add(&mut self, code: Code, path: &str, message: String, scenario: &str) {
        let list = self.0.entry((code, path.to_owned(), message)).or_default();
        if !list.iter().any(|s| s == scenario) {
            list.push(scenario.to_owned());
        }
    }
}

/// Checks the scene of `lesson`, reporting at the positions in `lesson.toml`.
pub(super) fn check(
    toml_rel: &str,
    src: &str,
    table: &Spanned<DeTable<'_>>,
    lesson: &Lesson,
    out: &mut Vec<Diag>,
) {
    let at = |path: &str| locate(table, path).map_or((1, 1), |s| line_col(src, s.start));
    let actors = lesson.scene.actors.as_slice();
    let edges = lesson.scene.edges.as_slice();

    let mut runs = Vec::new();
    for (n, s) in lesson.scenarios.iter().enumerate() {
        if let Ok(r) = run::scenario(s) {
            let place = at(&format!("scenarios[{n}].id"));
            super::content::check(toml_rel, place, s.id.as_str(), &r.trace, out);
            let trace: Json =
                serde_json::from_str(&emit::trace_json(&r.trace)).unwrap_or(Json::Null);
            runs.push(rows_run(s.id.as_str(), &trace));
        }
    }

    // A box or a rail that no run has is a mistake of the author. So each run checks it.
    let ids = actors.iter().map(|a| a.id.as_str());
    let unused: Vec<String> = ids
        .chain(edges.iter().map(|e| e.id.as_str()))
        .filter(|id| !runs.iter().any(|r| r.parts.contains(*id)))
        .map(str::to_owned)
        .collect();
    for run in &mut runs {
        run.parts.extend(unused.iter().cloned());
    }

    names(toml_rel, &at, actors, out);
    // The rows of a scenario that cannot run are not known, and `sdc build` reports the scenario.
    if runs.len() == lesson.scenarios.as_slice().len() {
        columns(toml_rel, &at, actors, &runs, out);
    }
    pairs(toml_rel, &at, actors, edges, out);

    // Boxes, zones and routes, once for each run (or once with node boxes when none ran).
    let mut found = Findings::default();
    let statics = [None];
    let views: Vec<Option<&Run>> = if runs.is_empty() {
        statics.to_vec()
    } else {
        runs.iter().map(Some).collect()
    };
    for view in views {
        let name = view.map_or("(no run)", |r| r.scenario.as_str());
        let boxes: Vec<Rect> = actors.iter().map(|a| rect(a, view)).collect();
        margins(actors, &boxes, view, name, &mut found);
        zone_gaps(actors, &boxes, view, name, &mut found);
        routes(actors, edges, &boxes, view, name, &mut found);
    }
    for ((code, path, message), scenarios) in found.0 {
        let who = match scenarios.as_slice() {
            [one] => format!("scenario `{one}`"),
            [first, rest @ ..] => format!("scenario `{first}` and {} more", rest.len()),
            [] => String::new(),
        };
        out.push(Diag::at(
            toml_rel,
            at(&path),
            code,
            format!("{path}: {message} ({who})"),
        ));
    }

    // Packet labels (NEP-25).
    for (label, ops, first) in label_clashes(&runs) {
        let n = lesson
            .scenarios
            .iter()
            .position(|s| s.id.as_str() == first)
            .unwrap_or_default();
        let names: Vec<String> = ops.iter().map(|o| format!("`{o}`")).collect();
        out.push(Diag::at(
            toml_rel,
            at(&format!("scenarios[{n}].id")),
            Code::PacketLabelClash,
            format!(
                "the ops {} all give the packet label `{label}`: rename one so that no two differ only in the label [NEP-25]",
                names.join(", ")
            ),
        ));
    }
}

/// The labels that two or more different `op` values give over all runs: the label, the ops, and
/// the first scenario (by id) that sends one of them.
fn label_clashes(runs: &[Run]) -> Vec<(String, Vec<String>, String)> {
    let mut labels: BTreeMap<String, BTreeMap<&str, &str>> = BTreeMap::new();
    for r in runs {
        for op in &r.ops {
            labels
                .entry(packet_label(op))
                .or_default()
                .entry(op.as_str())
                .or_insert(r.scenario.as_str());
        }
    }
    labels
        .into_iter()
        .filter(|(_, o)| o.len() > 1)
        .map(|(label, ops)| {
            let first = ops.values().min().copied().unwrap_or_default().to_owned();
            (label, ops.keys().map(|o| (*o).to_owned()).collect(), first)
        })
        .collect()
}

/// K-7: each field of a named column is a field that some run gives to a row of that table.
fn columns(
    toml_rel: &str,
    at: &dyn Fn(&str) -> (usize, usize),
    actors: &[Actor],
    runs: &[Run],
    out: &mut Vec<Diag>,
) {
    for (n, a) in actors.iter().enumerate() {
        for (t, own) in a.columns.iter().flatten().enumerate() {
            let known = |field: &str| {
                runs.iter().any(|r| {
                    r.fields
                        .get(a.id.as_str())
                        .and_then(|f| f.get(own.table.as_str()))
                        .is_some_and(|f| f.contains(field))
                })
            };
            for (c, column) in own.fields.iter().enumerate() {
                for field in column.fields().filter(|f| !known(f)) {
                    let path = format!("scene.actors[{n}].columns[{t}].fields[{c}]");
                    out.push(Diag::at(
                        toml_rel,
                        at(&path),
                        Code::SceneColumn,
                        format!(
                            "{path}: no run gives a row of the table `{}` of `{}` the field `{field}` [K-7]",
                            own.table, a.id
                        ),
                    ));
                }
            }
        }
    }
}

/// NEP-4: a name fits one line in the node.
fn names(
    toml_rel: &str,
    at: &dyn Fn(&str) -> (usize, usize),
    actors: &[Actor],
    out: &mut Vec<Diag>,
) {
    for (n, a) in actors.iter().enumerate() {
        let len = a.name.as_str().chars().count();
        if len > NAME_MAX {
            out.push(Diag::at(
                toml_rel,
                at(&format!("scene.actors[{n}].name")),
                Code::SceneName,
                format!(
                    "scene.actors[{n}].name: `{}` has {len} characters; a name must fit one line in the node, {NAME_MAX} or fewer [NEP-4]",
                    a.name.as_str()
                ),
            ));
        }
    }
}

/// The centre of an actor.
fn centre(a: &Actor) -> (i32, i32) {
    (int(a.x.get()), int(a.y.get()))
}

/// Whether a route between two centres uses the top and bottom ports (NEP-18 rule 1).
const fn by_top(a: (i32, i32), b: (i32, i32)) -> bool {
    b.1.saturating_sub(a.1).saturating_abs() >= ZONE_GAP
}

/// Whether the centres of a pair line up on the axis of its ports (ST-15).
const fn in_line(a: (i32, i32), b: (i32, i32)) -> bool {
    if by_top(a, b) { a.0 == b.0 } else { a.1 == b.1 }
}

/// Whether the pair of two nodes that are not in line may have one bend, because no straight place
/// exists. Either both nodes also have a straight pair with one more node (NEP-18 rule 3a), or the
/// lower node has a straight pair with another node above it (rule 3c).
fn may_bend(actors: &[Actor], edges: &[lesson_schema::Edge], a: &Actor, b: &Actor) -> bool {
    let joined = |p: &Actor, q: &Actor| edges.iter().any(|e| e.from == p.id && e.to == q.id);
    let straight =
        |p: &Actor, q: &Actor| in_line(centre(p), centre(q)) && joined(p, q) && joined(q, p);
    joined(a, b)
        && joined(b, a)
        && by_top(centre(a), centre(b))
        && !in_line(centre(a), centre(b))
        && actors.iter().any(|c| {
            let low = if centre(a).1 > centre(b).1 { a } else { b };
            let above = by_top(centre(c), centre(low)) && centre(c).1 < centre(low).1;
            c.id != a.id
                && c.id != b.id
                && straight(low, c)
                && (above || (straight(a, c) && straight(b, c)))
        })
}

/// ST-15: a pair of edges, one each way, joins nodes whose centres line up. Three nodes with a pair
/// between each two have no such place: in one line, the outer pair goes through the middle node.
/// So one of the three pairs may have one bend, when the two others are straight (NEP-18 rule 3a).
/// Two nodes above one node have no such place either: only one can be in line with it (rule 3c).
fn pairs(
    toml_rel: &str,
    at: &dyn Fn(&str) -> (usize, usize),
    actors: &[Actor],
    edges: &[lesson_schema::Edge],
    out: &mut Vec<Diag>,
) {
    for (j, e) in edges.iter().enumerate() {
        let Some(earlier) = edges
            .iter()
            .take(j)
            .find(|o| o.from == e.to && o.to == e.from)
        else {
            continue;
        };
        let find = |id: &lesson_schema::Slug| actors.iter().find(|a| a.id == *id);
        let (Some(a), Some(b)) = (find(&e.from), find(&e.to)) else {
            continue;
        };
        let (ac, bc) = (centre(a), centre(b));
        let vertical = by_top(ac, bc);
        if in_line(ac, bc) || may_bend(actors, edges, a, b) {
            continue;
        }
        let (axis, kind, off) = if vertical {
            ("x", "top and bottom", bc.0.saturating_sub(ac.0))
        } else {
            ("y", "side", bc.1.saturating_sub(ac.1))
        };
        out.push(Diag::at(
            toml_rel,
            at(&format!("scene.edges[{j}].id")),
            Code::SceneEdgePair,
            format!(
                "scene.edges[{j}]: `{}` and `{}` join `{}` and `{}` both ways with {kind} ports, but the centres are {} px apart in {axis}: give both nodes the same {axis}. A pair may have one bend only when both nodes also have a straight pair with one more node, or when the lower node has a straight pair with another node above it, and the two are {ZONE_GAP} px or more apart in y [ST-15, NEP-18]",
                e.id,
                earlier.id,
                a.id,
                b.id,
                off.saturating_abs()
            ),
        ));
    }
}

/// ID-2, ST-4, ST-9: the box stays inside the margins; stated as the centre range.
fn margins(actors: &[Actor], boxes: &[Rect], view: Option<&Run>, name: &str, found: &mut Findings) {
    let all = actors.iter().zip(boxes).enumerate();
    for (n, (a, b)) in all.filter(|(_, (a, _))| is_drawn(view, &a.id)) {
        let (wide, high) = size(a, view);
        let (cx, cy) = (int(a.x.get()), int(a.y.get()));
        let kind = if wide == STORE_WIDTH {
            "a store"
        } else {
            "a node"
        };
        let xr = (
            SIDE_MARGIN.saturating_add(half(wide)),
            WIDTH.saturating_sub(SIDE_MARGIN).saturating_sub(half(wide)),
        );
        let yr = (
            TOP_MARGIN.saturating_add(half(high)),
            HEIGHT
                .saturating_sub(SIDE_MARGIN)
                .saturating_sub(half(high)),
        );
        for (axis, value, (lo, hi), ok) in [
            (
                "x",
                cx,
                xr,
                b.l >= SIDE_MARGIN && b.r <= WIDTH.saturating_sub(SIDE_MARGIN),
            ),
            (
                "y",
                cy,
                yr,
                b.t >= TOP_MARGIN && b.b <= HEIGHT.saturating_sub(SIDE_MARGIN),
            ),
        ] {
            if !ok {
                let shape = if axis == "x" {
                    format!("{wide} px wide")
                } else {
                    format!("{wide} by {high} px")
                };
                found.add(
                    Code::SceneMargin,
                    &format!("scene.actors[{n}].{axis}"),
                    format!(
                        "`{}` is {kind} {shape}, so its centre {axis} runs from {lo} to {hi}, not {value}: the box keeps {SIDE_MARGIN} px from the sides and the bottom and {TOP_MARGIN} px from the top [ID-2, ST-4, ST-9]",
                        a.id
                    ),
                    name,
                );
            }
        }
    }
}

/// ID-10: every box of a later zone is 48 px or more below every box of an earlier zone.
fn zone_gaps(actors: &[Actor], boxes: &[Rect], view: Option<&Run>, name: &str, f: &mut Findings) {
    let all = actors.iter().zip(boxes).enumerate();
    for (n, (a, bb)) in all.filter(|(_, (a, _))| is_drawn(view, &a.id)) {
        let worst = actors
            .iter()
            .zip(boxes)
            .filter(|(o, _)| is_drawn(view, &o.id) && zone_rank(o.zone) < zone_rank(a.zone))
            .map(|(o, ob)| (bb.t.saturating_sub(ob.b), o, ob))
            .min_by_key(|(gap, _, _)| *gap);
        if let Some((gap, o, ob)) = worst
            && gap < ZONE_GAP
        {
            f.add(
                Code::ZoneGap,
                &format!("scene.actors[{n}].y"),
                format!(
                    "`{}` (box {} to {}) is {gap} px below `{}` (box {} to {}) of an earlier zone; zones need {ZONE_GAP} px or more between their boxes, with the store heights of this run [ID-10]",
                    a.id, bb.t, bb.b, o.id, ob.t, ob.b
                ),
                name,
            );
        }
    }
}

/// One straight piece of a route.
type Segment = ((i32, i32), (i32, i32));

/// Whether another pair, from above, uses the top port of the lower node of `e` (NEP-18 rules 3b
/// and 3c).
fn is_busy(actors: &[Actor], edges: &[lesson_schema::Edge], e: &lesson_schema::Edge) -> bool {
    let y = |id: &lesson_schema::Slug| actors.iter().find(|a| a.id == *id).map(|a| centre(a).1);
    let (upper, lower) = if y(&e.to) > y(&e.from) {
        (&e.from, &e.to)
    } else {
        (&e.to, &e.from)
    };
    edges.iter().enumerate().any(|(k, o)| {
        o.to == *lower
            && o.from != *upper
            && shift_of(edges, k, o) != 0
            && y(&o.to)
                .zip(y(&o.from))
                .is_some_and(|(to, from)| to.saturating_sub(from) >= ZONE_GAP)
    })
}

/// The route of `edge` (NEP-18), as its segments. `shift` is the pair offset of this edge, and `busy`
/// is [`is_busy`]. The player computes the same (`route` in `edge-router.ts`): `tests/routes.json`
/// is the table of both.
fn route(
    from: &Rect,
    to: &Rect,
    fc: (i32, i32),
    tc: (i32, i32),
    shift: i32,
    busy: bool,
) -> Vec<Segment> {
    let vertical = tc.1.saturating_sub(fc.1).saturating_abs() >= ZONE_GAP;
    if vertical {
        let down = tc.1 > fc.1;
        let p = (
            fc.0.saturating_add(shift),
            if down { from.b } else { from.t },
        );
        let q = (tc.0.saturating_add(shift), if down { to.t } else { to.b });
        if p.0 == q.0 {
            return vec![(p, q)];
        }
        // A single edge to a store whose top port has a pair (rule 3b): down, then into the side.
        let near = if tc.0 > fc.0 { to.l } else { to.r };
        if busy
            && shift == 0
            && to.r.saturating_sub(to.l) == STORE_WIDTH
            && to.t.saturating_sub(from.b) >= ZONE_GAP
            && tc.0.saturating_sub(fc.0).saturating_abs() >= half(STORE_WIDTH).saturating_add(ENTRY)
        {
            let corner = (p.0, to.t.saturating_add(ENTRY));
            return vec![(p, corner), (corner, (near, corner.1))];
        }
        // A pair that is not in line (rule 3a): from the side of the upper node to the top of the
        // lower one. The first edge goes around the second.
        let (upper, uc, lc, top) = if down {
            (from, fc, tc, to.t)
        } else {
            (to, tc, fc, from.t)
        };
        let right = lc.0 > uc.0;
        // Another pair is on the top port of the lower node (rule 3c): from the bottom of the upper
        // node to the middle of the facing side of the lower one.
        let lower = if down { to } else { from };
        let facing = if right { lower.l } else { lower.r };
        let room = if right {
            facing.saturating_sub(uc.0)
        } else {
            uc.0.saturating_sub(facing)
        };
        if busy && shift != 0 && room >= BEND_ROOM.0 {
            let away = if right { shift.saturating_neg() } else { shift };
            let corner = (uc.0.saturating_add(shift), lc.1.saturating_add(away));
            let (start, end) = ((corner.0, upper.b), (facing, corner.1));
            return if down {
                vec![(start, corner), (corner, end)]
            } else {
                vec![(end, corner), (corner, start)]
            };
        }
        let side = if right { upper.r } else { upper.l };
        let beside = if right {
            lc.0.saturating_sub(side)
        } else {
            side.saturating_sub(lc.0)
        };
        if shift != 0 && beside >= BEND_ROOM.0 {
            let away = if right { shift.saturating_neg() } else { shift };
            let corner = (lc.0.saturating_add(away), uc.1.saturating_add(shift));
            let (start, end) = ((side, corner.1), (corner.0, top));
            return if down {
                vec![(start, corner), (corner, end)]
            } else {
                vec![(end, corner), (corner, start)]
            };
        }
        let bend = p.1.max(q.1).saturating_sub(BEND_ABOVE);
        vec![
            (p, (p.0, bend)),
            ((p.0, bend), (q.0, bend)),
            ((q.0, bend), q),
        ]
    } else {
        let right = tc.0 > fc.0;
        let p = (
            if right { from.r } else { from.l },
            fc.1.saturating_add(shift),
        );
        let q = (if right { to.l } else { to.r }, tc.1.saturating_add(shift));
        if p.1 == q.1 {
            return vec![(p, q)];
        }
        let mid = half(p.0.saturating_add(q.0));
        let bend = mid.saturating_sub(mid.rem_euclid(8));
        vec![
            (p, (bend, p.1)),
            ((bend, p.1), (bend, q.1)),
            ((bend, q.1), q),
        ]
    }
}

/// Whether `seg` enters the inside of `b`; touching its border does not count.
fn crosses(seg: &Segment, b: &Rect) -> bool {
    let ((x1, y1), (x2, y2)) = *seg;
    let (xl, xh) = (x1.min(x2), x1.max(x2));
    let (yl, yh) = (y1.min(y2), y1.max(y2));
    xh > b.l && xl < b.r && yh > b.t && yl < b.b
}

/// Whether two pieces of routes lie on one line and share more than a point.
fn on_each_other(a: &Segment, b: &Segment) -> bool {
    let share = |a: (i32, i32), b: (i32, i32)| {
        a.0.max(a.1).min(b.0.max(b.1)) > a.0.min(a.1).max(b.0.min(b.1))
    };
    let ((ax, ay), (ax2, ay2)) = *a;
    let ((bx, by), (bx2, by2)) = *b;
    (ax == ax2 && bx == bx2 && ax == bx && share((ay, ay2), (by, by2)))
        || (ay == ay2 && by == by2 && ay == by && share((ax, ax2), (bx, bx2)))
}

/// The pair offset of the edge at `j` (NEP-18 rule 2).
fn shift_of(edges: &[lesson_schema::Edge], j: usize, e: &lesson_schema::Edge) -> i32 {
    let mut pair = edges
        .iter()
        .enumerate()
        .filter(|(_, o)| (o.from == e.from && o.to == e.to) || (o.from == e.to && o.to == e.from))
        .map(|(k, _)| k);
    let first = pair.next();
    if pair.next().is_none() {
        0
    } else if first == Some(j) {
        -PAIR_SHIFT
    } else {
        PAIR_SHIFT
    }
}

/// NEP-18 rules 3a and 3c: each part of a pair with one bend has room, and lies on no other rail.
fn bend(
    j: usize,
    e: &lesson_schema::Edge,
    segs: &[Segment],
    others: &[(usize, Vec<Segment>)],
    edges: &[lesson_schema::Edge],
) -> Option<String> {
    let down = |((x1, y1), (x2, y2)): &Segment| {
        if x1 == x2 {
            y2.saturating_sub(*y1).saturating_abs()
        } else {
            i32::MAX
        }
    };
    // The inner rail of the pair is one shift shorter than the middle.
    let least = BEND_ROOM.1.saturating_sub(PAIR_SHIFT);
    if segs.len() != 2 || segs.iter().any(|s| down(s) < least) {
        return Some(format!(
            "the bend of edge `{}` from `{}` to `{}` has no room: the centre of the lower node must be {} px or more past the side of the upper one, and its top {} px or more below the centre of the upper one. When another pair is on the top of the lower node, the centre of the upper node must be {} px or more past the side of the lower one [NEP-18]",
            e.id, e.from, e.to, BEND_ROOM.0, BEND_ROOM.1, BEND_ROOM.0
        ));
    }
    others
        .iter()
        .filter(|(k, _)| *k != j)
        .find(|(_, o)| o.iter().any(|a| segs.iter().any(|b| on_each_other(a, b))))
        .and_then(|(k, _)| edges.get(*k))
        .map(|o| {
            format!(
                "the route of edge `{}` has one bend and lies on the route of `{}`: move the nodes, so that no other rail uses the same side of the box [NEP-18]",
                e.id, o.id
            )
        })
}

/// NEP-19: no route passes through a node or store box.
fn routes(
    actors: &[Actor],
    edges: &[lesson_schema::Edge],
    boxes: &[Rect],
    view: Option<&Run>,
    name: &str,
    f: &mut Findings,
) {
    let index = |id: &lesson_schema::Slug| actors.iter().position(|a| a.id == *id);
    // CMP-4: the player gives a rail its place among the rails of the run, so a rail of a different
    // run moves no rail here and takes no port.
    let (places, own): (Vec<usize>, Vec<lesson_schema::Edge>) = edges
        .iter()
        .enumerate()
        .filter(|(_, e)| [&e.id, &e.from, &e.to].iter().all(|id| is_drawn(view, id)))
        .map(|(j, e)| (j, e.clone()))
        .unzip();
    let drawn: Vec<(usize, Vec<Segment>)> = places
        .iter()
        .zip(&own)
        .enumerate()
        .filter_map(|(k, (j, e))| {
            let (fi, ti) = (index(&e.from)?, index(&e.to)?);
            if fi == ti {
                return None;
            }
            let (fc, tc) = (centre(actors.get(fi)?), centre(actors.get(ti)?));
            let shift = shift_of(&own, k, e);
            let busy = is_busy(actors, &own, e);
            Some((
                *j,
                route(boxes.get(fi)?, boxes.get(ti)?, fc, tc, shift, busy),
            ))
        })
        .collect();
    for (j, segs) in &drawn {
        let Some(e) = edges.get(*j) else { continue };
        let ends = index(&e.from).and_then(|k| actors.get(k));
        let ends = ends.zip(index(&e.to).and_then(|k| actors.get(k)));
        if ends.is_some_and(|(a, b)| may_bend(actors, edges, a, b))
            && let Some(message) = bend(*j, e, segs, &drawn, edges)
        {
            f.add(
                Code::SceneEdgePair,
                &format!("scene.edges[{j}].id"),
                message,
                name,
            );
        }
        for (k, (o, ob)) in actors.iter().zip(boxes).enumerate() {
            if is_drawn(view, &o.id) && segs.iter().any(|s| crosses(s, ob)) {
                f.add(
                    Code::EdgeThroughNode,
                    &format!("scene.edges[{j}].id"),
                    format!(
                        "the route of edge `{}` from `{}` to `{}` passes through `{}` (box {} to {} across, {} to {} down; scene.actors[{k}]): move the nodes, the renderer does not route around them [NEP-19]",
                        e.id, e.from, e.to, o.id, ob.l, ob.r, ob.t, ob.b
                    ),
                    name,
                );
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_follow_nep_24() {
        // packages/player/test/packet-words.test.ts reads the same table.
        let table: BTreeMap<String, BTreeMap<String, String>> =
            serde_json::from_str(include_str!("../../tests/packet-words.json")).unwrap();
        for (op, label) in table.values().flatten() {
            assert_eq!(&packet_label(op), label, "{op}");
        }
        let short: Vec<&str> = table["short"].keys().map(String::as_str).collect();
        let own: Vec<&str> = OP_WORDS.iter().map(|(op, _)| *op).collect();
        assert_eq!(own, short);
    }

    #[test]
    fn two_ops_with_one_label_clash() {
        let run = |scenario: &str, ops: &[&str]| Run {
            scenario: scenario.to_owned(),
            rows: BTreeMap::new(),
            fields: BTreeMap::new(),
            ops: ops.iter().map(|o| (*o).to_owned()).collect(),
            parts: BTreeSet::new(),
        };
        // `bal` and `balance` both give BALANCE; the second run adds `ok`.
        let runs = [run("b", &["bal", "ok"]), run("a", &["balance", "pay"])];
        assert_eq!(
            label_clashes(&runs),
            vec![(
                "BALANCE".to_owned(),
                vec!["bal".to_owned(), "balance".to_owned()],
                "a".to_owned()
            )]
        );
        let clear = run("a", &["debit", "debited", "ok"]);
        assert_eq!(label_clashes(&[clear]), vec![]);
    }

    #[test]
    fn a_store_kind_is_a_store_with_no_row_and_a_queue_is_a_node() {
        let run = rows_run(
            "a",
            &serde_json::json!({
                "actors": [
                    { "id": "outbox", "kind": "store" },
                    { "id": "books", "kind": "ledger" },
                    { "id": "broker", "kind": "queue" },
                    { "id": "worker", "kind": "service" },
                ],
                "events": [
                    { "kind": "row-update", "actor": "worker",
                      "payload": { "table": "t", "key": "k" } },
                ],
            }),
        );
        let rows: Vec<(&str, usize)> = run.rows.iter().map(|(a, n)| (a.as_str(), *n)).collect();
        assert_eq!(rows, [("books", 0), ("outbox", 0), ("worker", 1)]);
    }

    #[test]
    fn a_box_and_a_rail_that_a_run_does_not_have_are_not_checked() {
        let actor = |id: &str, x: u16, y: u16| -> Actor {
            serde_json::from_value(serde_json::json!({
                "id": id, "name": id, "icon": "database", "zone": "data", "x": x, "y": y,
            }))
            .unwrap()
        };
        // `middle` is on the rail from `top` to `low`.
        let actors = [
            actor("top", 200, 64),
            actor("middle", 200, 240),
            actor("low", 200, 480),
        ];
        let edges = [serde_json::from_value(serde_json::json!({
            "id": "top-to-low", "from": "top", "to": "low", "style": "sync",
        }))
        .unwrap()];
        let problems = |ids: &[&str], rails: &[&str]| {
            let list = |ids: &[&str]| -> Vec<Json> {
                ids.iter()
                    .map(|id| serde_json::json!({ "id": id }))
                    .collect()
            };
            let trace = serde_json::json!({ "actors": list(ids), "edges": list(rails) });
            let run = rows_run("a", &trace);
            let boxes: Vec<Rect> = actors.iter().map(|a| rect(a, Some(&run))).collect();
            let mut found = Findings::default();
            routes(&actors, &edges, &boxes, Some(&run), "a", &mut found);
            found.0.len()
        };
        assert_eq!(problems(&["top", "middle", "low"], &["top-to-low"]), 1);
        assert_eq!(problems(&["top", "low"], &["top-to-low"]), 0);
        assert_eq!(problems(&["top", "middle", "low"], &[]), 0);
    }

    /// The pair rail of a different run gives no pair offset.
    #[test]
    fn a_rail_of_a_different_run_moves_no_rail() {
        let actor = |id: &str, x: u16, y: u16| -> Actor {
            serde_json::from_value(serde_json::json!({
                "id": id, "name": id, "icon": "database", "zone": "data", "x": x, "y": y,
            }))
            .unwrap()
        };
        let edge = |id: &str, from: &str, to: &str| -> lesson_schema::Edge {
            serde_json::from_value(serde_json::json!({
                "id": id, "from": from, "to": to, "style": "sync",
            }))
            .unwrap()
        };
        // The right side of `beside` is at x 200, the centre of the rail. Only an offset enters it.
        let actors = [
            actor("top", 200, 64),
            actor("beside", 64, 240),
            actor("low", 200, 480),
        ];
        let edges = [edge("down", "top", "low"), edge("up", "low", "top")];
        let problems = |rails: &[&str]| {
            let list = |ids: &[&str]| -> Vec<Json> {
                ids.iter()
                    .map(|id| serde_json::json!({ "id": id }))
                    .collect()
            };
            let ids = list(&["top", "beside", "low"]);
            let trace = serde_json::json!({ "actors": ids, "edges": list(rails) });
            let run = rows_run("a", &trace);
            let boxes: Vec<Rect> = actors.iter().map(|a| rect(a, Some(&run))).collect();
            let mut found = Findings::default();
            routes(&actors, &edges, &boxes, Some(&run), "a", &mut found);
            found.0.len()
        };
        assert_eq!(problems(&["down", "up"]), 1);
        assert_eq!(problems(&["down"]), 0);
    }

    #[test]
    fn segments_cross_only_the_inside() {
        let b = Rect {
            l: 0,
            t: 0,
            r: 10,
            b: 10,
        };
        assert!(crosses(&((5, -5), (5, 15)), &b));
        assert!(!crosses(&((0, -5), (0, 15)), &b));
        assert!(!crosses(&((5, 10), (5, 20)), &b));
    }

    #[test]
    fn routes_are_those_of_the_player() {
        // packages/player/test/render/bent-pairs.test.ts reads the same table.
        let table: Json = serde_json::from_str(include_str!("../../tests/routes.json")).unwrap();
        let int = |v: &Json| i32::try_from(v.as_i64().unwrap()).unwrap();
        for case in table.as_array().unwrap() {
            let end = |name: &str| {
                let place = &case[name];
                let c = (int(&place[0]), int(&place[1]));
                let size = place[2]
                    .as_i64()
                    .map_or(NODE, |n| (STORE_WIDTH, 96 + 24 * i32::try_from(n).unwrap()));
                let rect = Rect {
                    l: c.0 - half(size.0),
                    t: c.1 - half(size.1),
                    r: c.0 + half(size.0),
                    b: c.1 + half(size.1),
                };
                (c, rect)
            };
            let ((fc, from), (tc, to)) = (end("from"), end("to"));
            let busy = case["busy"].as_bool().unwrap_or(false);
            let segs = route(&from, &to, fc, tc, int(&case["shift"]) * PAIR_SHIFT, busy);
            let mut points = vec![segs[0].0];
            points.extend(segs.iter().map(|s| s.1));
            let want: Vec<(i32, i32)> = case["points"]
                .as_array()
                .unwrap()
                .iter()
                .map(|p| (int(&p[0]), int(&p[1])))
                .collect();
            assert_eq!(points, want, "{}", case["name"]);
        }
    }

    #[test]
    fn rails_that_only_cross_or_touch_do_not_lie_on_each_other() {
        let a = ((0, 0), (100, 0));
        assert!(on_each_other(&a, &((150, 0), (50, 0))));
        assert!(!on_each_other(&a, &((50, -50), (50, 50))));
        assert!(!on_each_other(&a, &((100, 0), (200, 0))));
        assert!(!on_each_other(&a, &((0, 16), (100, 16))));
    }

    #[test]
    fn a_pair_may_bend_when_another_pair_is_above_the_same_node() {
        let actor = |id: &str, x: u16, y: u16| -> Actor {
            serde_json::from_value(serde_json::json!({
                "id": id, "name": id, "icon": "worker", "zone": "services", "x": x, "y": y
            }))
            .unwrap()
        };
        let edge = |from: &str, to: &str| -> lesson_schema::Edge {
            serde_json::from_value(serde_json::json!({
                "id": format!("{from}-to-{to}"), "from": from, "to": to, "style": "sync"
            }))
            .unwrap()
        };
        let edges = [
            edge("app", "service"),
            edge("service", "app"),
            edge("web", "service"),
            edge("service", "web"),
        ];
        let at = |x: u16| {
            [
                actor("app", x, 64),
                actor("web", 784, 64),
                actor("service", 200, 264),
            ]
        };
        let good = at(200);
        assert!(may_bend(&good, &edges, &good[1], &good[2]));
        assert!(may_bend(&good, &edges, &good[2], &good[1]));
        assert!(is_busy(&good, &edges, &edges[2]) && is_busy(&good, &edges, &edges[3]));
        // The straight pair is not above the node, or there is no other pair.
        let crooked = at(400);
        assert!(!may_bend(&crooked, &edges, &crooked[1], &crooked[2]));
        assert!(!may_bend(&good, &edges[2..], &good[1], &good[2]));
        assert!(!is_busy(&good, &edges[2..], &edges[2]));
    }

    #[test]
    fn a_bend_needs_room_and_its_own_place() {
        let edge = |id: &str, from: &str, to: &str| -> lesson_schema::Edge {
            serde_json::from_value(
                serde_json::json!({ "id": id, "from": from, "to": to, "style": "sync" }),
            )
            .unwrap()
        };
        let edges = [edge("a-to-b", "a", "b"), edge("c-to-b", "c", "b")];
        let bent = |y: i32| vec![((336, 176), (824, 176)), ((824, 176), (824, y))];
        let two_bends = vec![((0, 0), (0, 9)), ((0, 9), (9, 9)), ((9, 9), (9, 99))];
        let away = (1, vec![((40, 40), (40, 80))]);
        let problem = |segs: &[Segment], other: (usize, Vec<Segment>)| {
            bend(0, &edges[0], segs, &[(0, segs.to_vec()), other], &edges)
        };
        assert_eq!(problem(&bent(296), away.clone()), None);
        for close in [two_bends, bent(200)] {
            assert!(problem(&close, away.clone()).unwrap().contains("no room"));
        }
        // A rail from above that ends at the same port.
        let same = (1, vec![((824, 40), (824, 296))]);
        let text = problem(&bent(296), same).unwrap();
        assert!(text.contains("lies on the route of `c-to-b`"), "{text}");
    }
}
