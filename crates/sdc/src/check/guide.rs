//! Guide checks: `guides/<guide-id>-<slug>/` with `guide.toml` and `guide.<lang>.md` (P0-70).
//!
//! A guide has four parts and no simulation. `guide.toml` is read into the `lesson-schema`
//! guide type; each `guide.<lang>.md` has exactly one `## <part>` section per part, in order,
//! and goes through the same Markdown checks as lessons and notes, with the same parser. The
//! prose is also read into the compiler's typed nodes ([`crate::tree`]), so `sdc check`
//! refuses here whatever `sdc build` could not emit.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use lesson_schema::{Guide, GuideId, GuidePart, SIMULATION_FIELDS};
use toml::Spanned;
use toml::de::DeTable;

use super::lesson::{locate, path_at, shape_code};
use super::{list_dir, prose, read};
use crate::diag::{Code, Diag, line_col};
use crate::tree::{self, Block, Section};

/// Most raw bytes of `guide.toml` and its prose files together.
pub const MAX_GUIDE_BYTES: usize = 64 * 1024;

/// A guide that has the right shape: what `sdc build` compiles.
pub struct Loaded {
    /// The guide's metadata and part tables.
    pub guide: Guide,
    /// The prose of each language (`en`), as the four part sections in order.
    pub prose: BTreeMap<String, Vec<Section>>,
}

/// Checks every folder under `guides/`. Plain files there (the README) are skipped. Returns
/// the guides whose `guide.toml` has the right shape, in folder order.
pub(super) fn check_all(root: &Path, budget: &mut usize, out: &mut Vec<Diag>) -> Vec<Loaded> {
    let mut loaded = Vec::new();
    if !super::top_dir(root, "guides", out) {
        return loaded;
    }
    let mut ids: BTreeMap<String, String> = BTreeMap::new();
    for entry in list_dir(root, "guides", budget, out) {
        if !entry.is_dir {
            continue;
        }
        let dir = format!("guides/{}", entry.name);
        if let Some(guide) = check_guide(root, &dir, &entry.name, budget, out) {
            let id = guide.guide.id.to_string();
            if let Some(first) = ids.get(&id) {
                out.push(Diag::file(
                    &format!("{dir}/guide.toml"),
                    Code::DuplicateGuide,
                    format!("guide id `{id}` is already used by {first}"),
                ));
            } else {
                ids.insert(id, dir);
                loaded.push(guide);
            }
        }
    }
    loaded
}

/// Whether a folder name has the form `<guide-id>-<slug>`.
fn folder_shape_ok(name: &str) -> bool {
    let Some((id, slug)) = name.split_once('-') else {
        return false;
    };
    let slug_ok = slug.chars().next().is_some_and(|c| c.is_ascii_lowercase())
        && slug
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !slug.contains("--")
        && !slug.ends_with('-');
    GuideId::parse(id).is_ok() && slug_ok
}

/// The language of a prose file name: `en` for `guide.en.md`.
fn prose_lang(name: &str) -> Option<&str> {
    let lang = name.strip_prefix("guide.")?.strip_suffix(".md")?;
    (lang.len() == 2 && lang.bytes().all(|b| b.is_ascii_lowercase())).then_some(lang)
}

/// The diagnostic for a `guide.toml` that does not fit the guide type.
fn shape_diag(file: &str, src: &str, table: &Spanned<DeTable<'_>>, e: &toml::de::Error) -> Diag {
    let pos = e.span().map_or((1, 1), |s| line_col(src, s.start));
    let msg = e.message();
    let field = |prefix: &str| {
        msg.strip_prefix(prefix)
            .and_then(|rest| rest.split('`').next())
    };
    if let Some(name) = field("unknown field `")
        && SIMULATION_FIELDS.contains(&name)
    {
        return Diag::at(
            file,
            pos,
            Code::GuideSimulation,
            format!(
                "`{name}`: a guide has no simulation, so it takes no scene, scenario, step, invariant, fault or marker"
            ),
        );
    }
    if let Some(name) = field("missing field `")
        && (name == "parts" || GuidePart::parse(name).is_some())
    {
        let what = if name == "parts" {
            "the guide has no [parts.<name>] tables".to_owned()
        } else {
            format!("the guide has no [parts.{name}] table")
        };
        return Diag::at(
            file,
            pos,
            Code::GuideMissingPart,
            format!(
                "{what}; a guide has all four parts: stakes, worked-example, template, checklist"
            ),
        );
    }
    let code = match shape_code(msg) {
        Code::MoneyFormat => Code::MoneyFormat,
        _ => Code::GuideShape,
    };
    let message = match e.span().and_then(|s| path_at(table, s.start)) {
        Some(path) => format!("{path}: {msg}"),
        None => msg.to_owned(),
    };
    Diag::at(file, pos, code, message)
}

/// Checks one guide folder. Returns the guide when `guide.toml` has the right shape.
fn check_guide(
    root: &Path,
    dir: &str,
    name: &str,
    budget: &mut usize,
    out: &mut Vec<Diag>,
) -> Option<Loaded> {
    let toml_rel = format!("{dir}/guide.toml");
    if !folder_shape_ok(name) {
        out.push(Diag::file(
            &toml_rel,
            Code::GuideFolder,
            format!("folder `{name}` is not named <guide-id>-<slug> in lower case, such as nm1-peak-traffic"),
        ));
    }
    let entries = list_dir(root, dir, budget, out);
    let names: BTreeSet<&str> = entries
        .iter()
        .filter(|e| !e.is_dir)
        .map(|e| e.name.as_str())
        .collect();
    if !names.contains("guide.en.md") {
        out.push(Diag::file(
            &format!("{dir}/guide.en.md"),
            Code::GuideMissingFile,
            "the guide has no guide.en.md",
        ));
    }
    if !names.contains("guide.toml") {
        out.push(Diag::file(
            &toml_rel,
            Code::GuideMissingFile,
            "the guide folder has no guide.toml",
        ));
        return None;
    }
    let src = read(root, &toml_rel, out)?;
    let mut total = src.len();
    let mut prose_files = Vec::new();
    // Stop reading once the running total passes the cap, as for lessons.
    for (lang, file) in names
        .iter()
        .filter_map(|n| prose_lang(n).map(|l| (l, format!("{dir}/{n}"))))
    {
        if total > MAX_GUIDE_BYTES {
            break;
        }
        if let Some(text) = read(root, &file, out) {
            total = total.saturating_add(text.len());
            prose::check_markup(&file, &text, 1, out);
            prose_files.push((lang.to_owned(), file, text));
        }
    }
    if total > MAX_GUIDE_BYTES {
        out.push(Diag::file(
            &toml_rel,
            Code::GuideDataSize,
            format!("guide.toml and its prose files have more than {MAX_GUIDE_BYTES} bytes (read so far: {total}); the limit is {MAX_GUIDE_BYTES}"),
        ));
    }

    let table = match DeTable::parse(&src) {
        Ok(t) => t,
        Err(e) => {
            let pos = e.span().map_or((1, 1), |s| line_col(&src, s.start));
            out.push(Diag::at(&toml_rel, pos, Code::TomlSyntax, e.message()));
            return None;
        }
    };
    let guide: Guide = match toml::from_str(&src) {
        Ok(g) => g,
        Err(e) => {
            out.push(shape_diag(&toml_rel, &src, &table, &e));
            return None;
        }
    };
    if let Err(violations) = guide.validate() {
        for v in violations {
            let at = locate(&table, &v.path).map_or((1, 1), |s| line_col(&src, s.start));
            out.push(Diag::at(
                &toml_rel,
                at,
                Code::GuideRule,
                format!("{}: {} [{}]", v.path, v.message, v.rule.code()),
            ));
        }
    }
    let expected = guide.folder_name();
    if folder_shape_ok(name) && name != expected {
        let at = locate(&table, "id").map_or((1, 1), |s| line_col(&src, s.start));
        out.push(Diag::at(
            &toml_rel,
            at,
            Code::GuideFolder,
            format!(
                "folder `{name}` does not match this guide's id and slug: expected `{expected}`"
            ),
        ));
    }
    let mut prose = BTreeMap::new();
    for (lang, file, text) in prose_files {
        prose.insert(lang, check_prose(&file, &text, out));
    }
    Some(Loaded { guide, prose })
}

/// Checks one prose file against the four parts and returns its part sections, in part order.
fn check_prose(file: &str, text: &str, out: &mut Vec<Diag>) -> Vec<Section> {
    let doc = tree::parse(text);
    for p in &doc.problems {
        out.push(Diag::at(
            file,
            (p.line, p.column),
            Code::GuideMarkdown,
            format!("{} has no place in a guide", p.what),
        ));
    }
    let mut parts: BTreeMap<GuidePart, Section> = BTreeMap::new();
    let mut last: Option<GuidePart> = None;
    for section in doc.sections {
        let at = (section.line, 1);
        let Some(part) = GuidePart::parse(&section.id) else {
            out.push(Diag::at(
                file,
                at,
                Code::GuideSection,
                format!(
                    "section `{}` is not a part of a guide; the parts are stakes, worked-example, template, checklist",
                    section.id
                ),
            ));
            continue;
        };
        if parts.contains_key(&part) {
            out.push(Diag::at(
                file,
                at,
                Code::GuideSection,
                format!("section `{}` appears twice", section.id),
            ));
            continue;
        }
        if last.is_some_and(|l| l > part) {
            out.push(Diag::at(
                file,
                at,
                Code::GuideSection,
                format!(
                    "section `{}` is out of order; the order is stakes, worked-example, template, checklist",
                    section.id
                ),
            ));
        }
        last = Some(last.map_or(part, |l| l.max(part)));
        if section.blocks.is_empty() {
            out.push(Diag::at(
                file,
                at,
                Code::GuideEmptyPart,
                format!("part `{}` has no text", section.id),
            ));
        } else if part == GuidePart::Checklist
            && !section
                .blocks
                .iter()
                .any(|b| matches!(b, Block::List { .. }))
        {
            out.push(Diag::at(
                file,
                at,
                Code::GuideEmptyPart,
                "the checklist has no list: write each check as a list item",
            ));
        }
        parts.insert(part, section);
    }
    let lang = file.rsplit('/').next().unwrap_or(file);
    for part in GuidePart::ALL {
        if !parts.contains_key(part) {
            out.push(Diag::file(
                file,
                Code::GuideMissingPart,
                format!("{lang} has no \"## {part}\" section; a guide has all four parts"),
            ));
        }
    }
    parts.into_values().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folder_names() {
        for ok in ["nm1-peak-traffic", "tk6-review-your-own-system", "nm4-x"] {
            assert!(folder_shape_ok(ok), "{ok}");
        }
        for bad in [
            "nm1", "nm5-x", "b1-keys", "NM1-x", "nm1_x", "nm1--x", "tk1-x-",
        ] {
            assert!(!folder_shape_ok(bad), "{bad}");
        }
    }

    #[test]
    fn prose_file_names() {
        assert_eq!(prose_lang("guide.en.md"), Some("en"));
        assert_eq!(prose_lang("guide.fil.md"), None);
        assert_eq!(prose_lang("guide.EN.md"), None);
        assert_eq!(prose_lang("steps.en.md"), None);
        assert_eq!(prose_lang("guide.toml"), None);
    }

    #[test]
    fn parts_in_order_once_each() {
        let mut out = Vec::new();
        let ok = "# T\n\n## stakes\n\na\n\n## worked-example\n\nb\n\n## template\n\nc\n\n## checklist\n\n- d\n";
        let sections = check_prose("guides/nm1-x/guide.en.md", ok, &mut out);
        assert_eq!(out, vec![]);
        assert_eq!(sections.len(), 4);
        let codes = |src: &str| {
            let mut out = Vec::new();
            check_prose("g.md", src, &mut out);
            out.sort();
            out.iter()
                .map(|d| (d.code.as_str(), d.line))
                .collect::<Vec<_>>()
        };
        // Out of order, a duplicate, an unknown section, an empty part, a checklist with no list.
        assert_eq!(
            codes(
                "## worked-example\n\nb\n\n## stakes\n\na\n\n## stakes\n\na\n\n## summary\n\nx\n\n## template\n\n## checklist\n\nd\n"
            ),
            [
                ("SDC066", 5),
                ("SDC066", 9),
                ("SDC066", 13),
                ("SDC069", 17),
                ("SDC069", 19)
            ]
        );
        assert_eq!(
            codes("## stakes\n\na\n"),
            [("SDC065", 1), ("SDC065", 1), ("SDC065", 1)]
        );
    }
}
