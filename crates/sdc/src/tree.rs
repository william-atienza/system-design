//! The compiler's prose structure: Markdown read once into typed nodes (ADR-003 rule 4 and its
//! P0-19 amendment; issue #51).
//!
//! `sdc check` and `sdc build` both call [`parse`], which uses the one parser and the one
//! [`options`](crate::check::prose_options) of the Markdown checks. `sdc build` emits the nodes
//! as JSON ([`Block::to_json`]); the site renders them with its own elements and never parses
//! Markdown, so what the checker accepted is exactly what a reader sees.
//!
//! Only the subset of rule 4 becomes a node: headings, paragraphs, emphasis, lists, code,
//! links and tables. Anything else is a [`Problem`], which `sdc check` reports, so nothing is
//! dropped silently. Raw HTML never becomes a node either; the Markdown checks report it
//! (SDC034), as they report a link with a refused scheme (SDC035).

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, LinkType, Parser, Tag};
use serde_json::{Value, json};

use crate::check::prose_options;
use crate::diag::line_col;

/// Most lists inside one another. A deeper list is a [`Problem`], and its content is not read,
/// so the depth of the tree, and with it the size of the output and the depth of every
/// recursive walk over it, has a fixed bound whatever the input.
pub const MAX_LIST_DEPTH: usize = 8;

/// Most emphasis, strong and link nodes inside one another, for the same reason.
pub const MAX_INLINE_DEPTH: usize = 8;

/// One inline node.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Inline {
    /// Plain text.
    Text(String),
    /// Emphasis.
    Emphasis(Vec<Inline>),
    /// Strong emphasis.
    Strong(Vec<Inline>),
    /// Inline code, shown as text.
    Code(String),
    /// A link.
    Link {
        /// The destination, already checked by the Markdown checks.
        href: String,
        /// The link text.
        children: Vec<Inline>,
    },
}

/// One block node.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    /// A paragraph.
    Paragraph(Vec<Inline>),
    /// A heading of level 3 to 6.
    Heading {
        /// The level.
        level: u8,
        /// The heading text.
        children: Vec<Inline>,
    },
    /// A list; each item is a list of blocks.
    List {
        /// Whether the list is numbered.
        ordered: bool,
        /// The first number of a numbered list, when it is not 1.
        start: Option<u64>,
        /// The items.
        items: Vec<Vec<Block>>,
    },
    /// A code block, shown as text.
    Fenced {
        /// The first word of the fence's info string, if any.
        language: Option<String>,
        /// The code.
        text: String,
    },
    /// A table.
    Table {
        /// The header cells.
        head: Vec<Vec<Inline>>,
        /// The body rows.
        rows: Vec<Vec<Vec<Inline>>>,
    },
}

fn inlines_json(children: &[Inline]) -> Value {
    Value::Array(children.iter().map(Inline::to_json).collect())
}

impl Inline {
    /// The node as JSON: an object with a `kind`.
    #[must_use]
    pub fn to_json(&self) -> Value {
        match self {
            Self::Text(text) => json!({ "kind": "text", "text": text }),
            Self::Emphasis(c) => json!({ "kind": "emphasis", "children": inlines_json(c) }),
            Self::Strong(c) => json!({ "kind": "strong", "children": inlines_json(c) }),
            Self::Code(text) => json!({ "kind": "code", "text": text }),
            Self::Link { href, children } => {
                json!({ "kind": "link", "href": href, "children": inlines_json(children) })
            }
        }
    }

    /// The text of the node, without markup.
    fn plain(&self, out: &mut String) {
        match self {
            Self::Text(t) | Self::Code(t) => out.push_str(t),
            Self::Emphasis(c) | Self::Strong(c) | Self::Link { children: c, .. } => {
                for i in c {
                    i.plain(out);
                }
            }
        }
    }
}

/// A list of blocks as a JSON array.
#[must_use]
pub fn blocks_json(blocks: &[Block]) -> Value {
    Value::Array(blocks.iter().map(Block::to_json).collect())
}

impl Block {
    /// The node as JSON: an object with a `kind`.
    #[must_use]
    pub fn to_json(&self) -> Value {
        match self {
            Self::Paragraph(c) => json!({ "kind": "paragraph", "children": inlines_json(c) }),
            Self::Heading { level, children } => {
                json!({ "kind": "heading", "level": level, "children": inlines_json(children) })
            }
            Self::List {
                ordered,
                start,
                items,
            } => {
                let mut v = json!({
                    "kind": "list",
                    "ordered": ordered,
                    "items": items.iter().map(|i| blocks_json(i)).collect::<Vec<_>>(),
                });
                if let (Some(start), Some(o)) = (start, v.as_object_mut()) {
                    o.insert("start".into(), json!(start));
                }
                v
            }
            Self::Fenced { language, text } => {
                let mut v = json!({ "kind": "code-block", "text": text });
                if let (Some(lang), Some(o)) = (language, v.as_object_mut()) {
                    o.insert("language".into(), json!(lang));
                }
                v
            }
            Self::Table { head, rows } => json!({
                "kind": "table",
                "head": head.iter().map(|c| inlines_json(c)).collect::<Vec<_>>(),
                "rows": rows
                    .iter()
                    .map(|r| r.iter().map(|c| inlines_json(c)).collect::<Vec<_>>())
                    .collect::<Vec<_>>(),
            }),
        }
    }
}

/// The heading of the section of `steps.<lang>.md` that holds a lesson's outcome texts
/// (schema 1.1, ruling on #103). No step id can take it: a step id is lower case.
pub const OUTCOMES_HEADING: &str = "Outcomes";

/// The heading of the section that holds a lesson's predict question texts (schema 1.2, P0-83).
pub const PREDICT_HEADING: &str = "Predict";

/// The heading of the section that holds a lesson's lens note texts (schema 1.2, P0-83).
pub const LENS_HEADING: &str = "Lens";

/// The heading of the section that holds the names of a lesson's designs (P1-105). A lesson of
/// any schema version may have it.
pub const DESIGNS_HEADING: &str = "Designs";

/// The heading of the section that holds a lesson's field notes (schema 1.4, P1-279).
pub const FIELDS_HEADING: &str = "Fields";

/// Whether a section's id (the heading before any colon) is one of the sections that belong to
/// no step: the outcome, predict and lens texts, the names of the designs and the field notes.
#[must_use]
pub fn is_text_section(id: &str) -> bool {
    [
        OUTCOMES_HEADING,
        PREDICT_HEADING,
        LENS_HEADING,
        DESIGNS_HEADING,
        FIELDS_HEADING,
    ]
    .contains(&id)
}

/// A lesson section heading, `<step-id>` or `<step-id>: <card title>` (schema 1.1): the step
/// id, and the title when there is a colon. A step id never holds a colon.
#[must_use]
pub fn split_heading(text: &str) -> (&str, Option<&str>) {
    match text.split_once(':') {
        Some((id, title)) => (id.trim(), Some(title.trim())),
        None => (text.trim(), None),
    }
}

/// The text of inline nodes, without markup.
#[must_use]
pub fn plain_text(children: &[Inline]) -> String {
    let mut out = String::new();
    for i in children {
        i.plain(&mut out);
    }
    out
}

/// Whether inline nodes are plain text only: no emphasis, code or link.
#[must_use]
pub fn is_plain(children: &[Inline]) -> bool {
    children.iter().all(|i| matches!(i, Inline::Text(_)))
}

/// One `## <id>` section: the heading text and the blocks up to the next section.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    /// The heading text.
    pub id: String,
    /// The heading as inline nodes, so a caller can tell plain text from markup.
    pub heading: Vec<Inline>,
    /// The heading's line, from 1.
    pub line: usize,
    /// The blocks of the section.
    pub blocks: Vec<Block>,
    /// The line, from 1, of each list item in the section, in document order: an item comes
    /// before the items of its nested lists. Diagnostics about one item point here.
    pub item_lines: Vec<usize>,
}

/// Markdown that has no node: where it is, and what it is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Problem {
    /// The line, from 1.
    pub line: usize,
    /// The column in characters, from 1.
    pub column: usize,
    /// What was found, such as "an image".
    pub what: String,
}

/// A Markdown file as sections of typed nodes.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Doc {
    /// The level-2 sections, in file order.
    pub sections: Vec<Section>,
    /// Everything that has no node.
    pub problems: Vec<Problem>,
}

/// A node that is still being read.
enum Open {
    Paragraph(Vec<Inline>),
    Heading(u8, Vec<Inline>, usize),
    /// A list: its first number when it is numbered, and its items.
    List(Option<u64>, Vec<Vec<Block>>),
    /// A list item: its blocks, and the inlines of a tight item not yet in a paragraph.
    Item(Vec<Block>, Vec<Inline>),
    Code(Option<String>, String),
    Table(Vec<Vec<Inline>>, Vec<Vec<Vec<Inline>>>),
    Row(Vec<Vec<Inline>>, bool),
    Cell(Vec<Inline>),
    Emphasis(Vec<Inline>),
    Strong(Vec<Inline>),
    Link(String, Vec<Inline>),
}

struct Builder<'a> {
    src: &'a str,
    doc: Doc,
    stack: Vec<Open>,
    /// Depth inside a refused container, whose content is not read.
    skipping: usize,
    seen_title: bool,
    /// The last offset [`Builder::line_at`] resolved, and its line, so that resolving the
    /// line of each list item in order reads the source once.
    line_cache: (usize, usize),
}

impl Builder<'_> {
    /// The line, from 1, of `offset`. Offsets met in increasing order cost one pass in all.
    fn line_at(&mut self, offset: usize) -> usize {
        let (at, line) = self.line_cache;
        let line = match self.src.get(at..offset) {
            Some(between) if offset >= at => line.saturating_add(between.matches('\n').count()),
            _ => line_col(self.src, offset).0,
        };
        self.line_cache = (offset, line);
        line
    }

    fn problem(&mut self, offset: usize, what: impl Into<String>) {
        let (line, column) = line_col(self.src, offset);
        self.doc.problems.push(Problem {
            line,
            column,
            what: what.into(),
        });
    }

    fn inline(&mut self, node: Inline) {
        let Some(
            Open::Paragraph(target)
            | Open::Heading(_, target, _)
            | Open::Cell(target)
            | Open::Emphasis(target)
            | Open::Strong(target)
            | Open::Link(_, target)
            | Open::Item(_, target),
        ) = self.stack.last_mut()
        else {
            return;
        };
        // Adjacent text is one node, so the output does not depend on how the parser split it.
        if let (Inline::Text(new), Some(Inline::Text(last))) = (&node, target.last_mut()) {
            last.push_str(new);
        } else {
            target.push(node);
        }
    }

    fn block(&mut self, node: Block, offset: usize) {
        match self.stack.last_mut() {
            Some(Open::Item(blocks, loose)) => {
                if !loose.is_empty() {
                    blocks.push(Block::Paragraph(core::mem::take(loose)));
                }
                blocks.push(node);
            }
            Some(_) => {}
            None => match self.doc.sections.last_mut() {
                Some(section) => section.blocks.push(node),
                None => self.problem(offset, "text before the first `## <part>` section"),
            },
        }
    }

    /// Starts a container that has no node: its content is skipped.
    fn refuse(&mut self, offset: usize, what: &str) {
        self.problem(offset, what);
        self.skipping = 1;
    }

    fn start(&mut self, tag: Tag<'_>, offset: usize) {
        match tag {
            Tag::Paragraph => self.stack.push(Open::Paragraph(Vec::new())),
            Tag::Heading { level, .. } => self.heading(level, offset),
            Tag::CodeBlock(kind) => {
                let language = match kind {
                    CodeBlockKind::Fenced(info) => info
                        .split_whitespace()
                        .next()
                        .map(|w| w.chars().take(32).collect::<String>()),
                    CodeBlockKind::Indented => None,
                };
                self.stack.push(Open::Code(language, String::new()));
            }
            Tag::List(first) => {
                let depth = self
                    .stack
                    .iter()
                    .filter(|o| matches!(o, Open::List(..)))
                    .count();
                if depth >= MAX_LIST_DEPTH {
                    return self.refuse(
                        offset,
                        &format!("a list nested more than {MAX_LIST_DEPTH} levels deep"),
                    );
                }
                self.stack.push(Open::List(first, Vec::new()));
            }
            Tag::Item => {
                let line = self.line_at(offset);
                if let Some(section) = self.doc.sections.last_mut() {
                    section.item_lines.push(line);
                }
                self.stack.push(Open::Item(Vec::new(), Vec::new()));
            }
            Tag::Table(_) => self.stack.push(Open::Table(Vec::new(), Vec::new())),
            Tag::TableHead => self.stack.push(Open::Row(Vec::new(), true)),
            Tag::TableRow => self.stack.push(Open::Row(Vec::new(), false)),
            Tag::TableCell => self.stack.push(Open::Cell(Vec::new())),
            Tag::Emphasis | Tag::Strong | Tag::Link { .. } if self.inline_depth_reached() => {
                self.refuse(
                    offset,
                    &format!("emphasis or links nested more than {MAX_INLINE_DEPTH} levels deep"),
                );
            }
            Tag::Emphasis => self.stack.push(Open::Emphasis(Vec::new())),
            Tag::Strong => self.stack.push(Open::Strong(Vec::new())),
            Tag::Link {
                link_type,
                dest_url,
                ..
            } => {
                // An email autolink's destination is the bare address.
                let href = if link_type == LinkType::Email {
                    format!("mailto:{dest_url}")
                } else {
                    dest_url.into_string()
                };
                self.stack.push(Open::Link(href, Vec::new()));
            }
            // Raw HTML has no node; the Markdown checks report each piece (SDC034).
            Tag::HtmlBlock => self.skipping = 1,
            Tag::BlockQuote(_) => self.refuse(offset, "a block quote"),
            Tag::Image { .. } => self.refuse(offset, "an image"),
            _ => self.refuse(offset, "Markdown outside the supported subset"),
        }
    }

    fn inline_depth_reached(&self) -> bool {
        self.stack
            .iter()
            .filter(|o| matches!(o, Open::Emphasis(_) | Open::Strong(_) | Open::Link(..)))
            .count()
            >= MAX_INLINE_DEPTH
    }

    fn heading(&mut self, level: HeadingLevel, offset: usize) {
        let n = match level {
            HeadingLevel::H1 => 1,
            HeadingLevel::H2 => 2,
            HeadingLevel::H3 => 3,
            HeadingLevel::H4 => 4,
            HeadingLevel::H5 => 5,
            HeadingLevel::H6 => 6,
        };
        let top = self.stack.is_empty();
        if n == 1 && top && self.doc.sections.is_empty() && !self.seen_title {
            self.seen_title = true;
        } else if n == 1 {
            return self.refuse(offset, "a level-1 heading after the title");
        } else if n == 2 && !top {
            return self.refuse(offset, "a level-2 heading inside a list");
        }
        self.stack.push(Open::Heading(n, Vec::new(), offset));
    }

    fn end(&mut self, offset: usize) {
        let Some(open) = self.stack.pop() else {
            return;
        };
        match open {
            Open::Paragraph(c) => self.block(Block::Paragraph(c), offset),
            Open::Heading(1, _, _) => {}
            Open::Heading(2, c, start) => {
                self.doc.sections.push(Section {
                    id: plain_text(&c).trim().to_owned(),
                    heading: c,
                    line: line_col(self.src, start).0,
                    blocks: Vec::new(),
                    item_lines: Vec::new(),
                });
            }
            Open::Heading(level, children, _) => {
                self.block(Block::Heading { level, children }, offset);
            }
            Open::List(first, items) => self.block(
                Block::List {
                    ordered: first.is_some(),
                    // 1 is what a renderer assumes, so it is not written.
                    start: first.filter(|n| *n != 1),
                    items,
                },
                offset,
            ),
            Open::Item(mut blocks, loose) => {
                if !loose.is_empty() {
                    blocks.push(Block::Paragraph(loose));
                }
                if let Some(Open::List(_, items)) = self.stack.last_mut() {
                    items.push(blocks);
                }
            }
            Open::Code(language, text) => self.block(Block::Fenced { language, text }, offset),
            Open::Table(head, rows) => self.block(Block::Table { head, rows }, offset),
            Open::Row(cells, is_head) => {
                if let Some(Open::Table(head, rows)) = self.stack.last_mut() {
                    if is_head {
                        *head = cells;
                    } else {
                        rows.push(cells);
                    }
                }
            }
            Open::Cell(c) => {
                if let Some(Open::Row(cells, _)) = self.stack.last_mut() {
                    cells.push(c);
                }
            }
            Open::Emphasis(c) => self.inline(Inline::Emphasis(c)),
            Open::Strong(c) => self.inline(Inline::Strong(c)),
            Open::Link(href, children) => self.inline(Inline::Link { href, children }),
        }
    }

    fn event(&mut self, event: Event<'_>, offset: usize) {
        if self.skipping > 0 {
            match event {
                Event::Start(_) => self.skipping = self.skipping.saturating_add(1),
                Event::End(_) => self.skipping = self.skipping.saturating_sub(1),
                _ => {}
            }
            return;
        }
        match event {
            Event::Start(tag) => self.start(tag, offset),
            Event::End(_) => self.end(offset),
            Event::Text(t) => {
                if let Some(Open::Code(_, text)) = self.stack.last_mut() {
                    text.push_str(&t);
                } else {
                    self.inline(Inline::Text(t.into_string()));
                }
            }
            Event::Code(t) => self.inline(Inline::Code(t.into_string())),
            Event::SoftBreak => self.inline(Inline::Text(" ".to_owned())),
            Event::HardBreak => self.problem(offset, "a hard line break"),
            Event::Rule => self.problem(offset, "a thematic break (`---`)"),
            // Raw HTML is reported by the Markdown checks (SDC034); no node. The end of an HTML
            // block is consumed while skipping, so it never reaches here.
            Event::Html(_) | Event::InlineHtml(_) => {}
            _ => self.problem(offset, "Markdown outside the supported subset"),
        }
    }
}

/// Reads a Markdown file into sections of typed nodes.
///
/// A level-1 heading before the first section is the title and has no node. Each level-2
/// heading outside a list starts a section named by its text. Everything else must sit inside
/// a section.
#[must_use]
pub fn parse(src: &str) -> Doc {
    let mut b = Builder {
        src,
        doc: Doc::default(),
        stack: Vec::new(),
        skipping: 0,
        seen_title: false,
        line_cache: (0, 1),
    };
    for (event, range) in Parser::new_ext(src, prose_options()).into_offset_iter() {
        b.event(event, range.start);
    }
    b.doc
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(blocks: &[Block]) -> Vec<String> {
        blocks
            .iter()
            .map(|b| b.to_json()["kind"].as_str().unwrap().to_owned())
            .collect()
    }

    #[test]
    fn sections_and_nodes() {
        let doc = parse(
            "# Title\n\n## stakes\n\nOne *two* **three** `four` [five](https://example.org).\nSame paragraph.\n\n### Detail\n\n1. first\n2. second\n\n   more\n\n```toml\nx = 1\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## checklist\n\n- [x](a.md)\n",
        );
        assert_eq!(doc.problems, vec![]);
        let ids: Vec<_> = doc
            .sections
            .iter()
            .map(|s| (s.id.as_str(), s.line))
            .collect();
        assert_eq!(ids, [("stakes", 3), ("checklist", 23)]);
        assert_eq!(
            kinds(&doc.sections[0].blocks),
            ["paragraph", "heading", "list", "code-block", "table"]
        );
        let p = doc.sections[0].blocks[0].to_json();
        let inline: Vec<_> = p["children"]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| i["kind"].as_str().unwrap())
            .collect();
        assert_eq!(
            inline,
            [
                "text", "emphasis", "text", "strong", "text", "code", "text", "link", "text"
            ]
        );
        assert_eq!(p["children"][8]["text"], ". Same paragraph.");
        assert_eq!(p["children"][7]["href"], "https://example.org");
        let list = doc.sections[0].blocks[2].to_json();
        assert_eq!(list["ordered"], true);
        assert_eq!(list["items"][0][0]["children"][0]["text"], "first");
        assert_eq!(list["items"][1].as_array().unwrap().len(), 2);
        let code = doc.sections[0].blocks[3].to_json();
        assert_eq!(code["language"], "toml");
        assert_eq!(code["text"], "x = 1\n");
        let table = doc.sections[0].blocks[4].to_json();
        assert_eq!(table["head"][1][0]["text"], "b");
        assert_eq!(table["rows"][0][0][0]["text"], "1");
    }

    #[test]
    fn everything_outside_the_subset_is_a_problem() {
        for (src, what, line) in [
            ("## a\n\n> quote\n", "a block quote", 3),
            ("## a\n\n![alt](x.png)\n", "an image", 3),
            ("## a\n\ntext\n\n---\n", "a thematic break (`---`)", 5),
            ("## a\n\none  \ntwo\n", "a hard line break", 3),
            (
                "## a\n\n# Late title\n",
                "a level-1 heading after the title",
                3,
            ),
            (
                "# T\n\n# T2\n\n## a\n",
                "a level-1 heading after the title",
                3,
            ),
            ("## a\n\n- ## b\n", "a level-2 heading inside a list", 3),
            (
                "intro\n\n## a\n",
                "text before the first `## <part>` section",
                1,
            ),
        ] {
            let doc = parse(src);
            let got: Vec<_> = doc
                .problems
                .iter()
                .map(|p| (p.what.as_str(), p.line))
                .collect();
            assert_eq!(got, [(what, line)], "{src:?}");
        }
    }

    #[test]
    fn raw_html_has_no_node_and_no_problem_here() {
        // SDC034 reports it; the tree only makes sure none of it is emitted.
        let doc = parse("## a\n\n<div>x</div>\n\nHi <b>there</b>.\n");
        assert_eq!(doc.problems, vec![]);
        let text = serde_json::to_string(&blocks_json(&doc.sections[0].blocks)).unwrap();
        assert!(!text.contains('<'), "{text}");
        assert!(text.contains("there"), "{text}");
    }

    fn nested(depth: usize) -> String {
        format!("## a\n\n{}x\n", "- ".repeat(depth))
    }

    fn depth_of(blocks: &[Block]) -> usize {
        blocks
            .iter()
            .map(|b| match b {
                Block::List { items, .. } => items
                    .iter()
                    .map(|i| depth_of(i))
                    .max()
                    .unwrap_or(0)
                    .saturating_add(1),
                _ => 0,
            })
            .max()
            .unwrap_or(0)
    }

    #[test]
    fn lists_nest_to_the_limit_and_no_deeper() {
        let at = parse(&nested(MAX_LIST_DEPTH));
        assert_eq!(at.problems, vec![]);
        assert_eq!(depth_of(&at.sections[0].blocks), MAX_LIST_DEPTH);

        let past = parse(&nested(MAX_LIST_DEPTH + 1));
        let got: Vec<_> = past
            .problems
            .iter()
            .map(|p| (p.what.as_str(), p.line, p.column))
            .collect();
        // The ninth list starts after eight "- " markers.
        assert_eq!(
            got,
            [(
                "a list nested more than 8 levels deep",
                3,
                2 * MAX_LIST_DEPTH + 1
            )]
        );
        assert_eq!(depth_of(&past.sections[0].blocks), MAX_LIST_DEPTH);
    }

    #[test]
    fn twenty_thousand_levels_is_one_problem_not_a_crash() {
        // 40 KB of input, under the 64 KiB guide cap. Without the limit this built a tree
        // 20,000 deep, and every recursive walk over it overflowed the stack.
        let doc = parse(&nested(20_000));
        assert_eq!(doc.problems.len(), 1, "{:?}", doc.problems.first());
        assert_eq!(depth_of(&doc.sections[0].blocks), MAX_LIST_DEPTH);
        // The whole tree serialises, and stays small.
        let text = serde_json::to_string_pretty(&blocks_json(&doc.sections[0].blocks)).unwrap();
        assert!(text.len() < 16 * 1024, "{}", text.len());
    }

    fn inline_depth(i: &Inline) -> usize {
        match i {
            Inline::Emphasis(c) | Inline::Strong(c) | Inline::Link { children: c, .. } => c
                .iter()
                .map(inline_depth)
                .max()
                .unwrap_or(0)
                .saturating_add(1),
            _ => 0,
        }
    }

    #[test]
    fn inline_nesting_is_bounded_too() {
        let deep = format!("## a\n\n{}x{}\n", "*_".repeat(40), "_*".repeat(40));
        let doc = parse(&deep);
        assert!(
            doc.problems
                .iter()
                .all(|p| p.what.starts_with("emphasis or links nested more than 8")),
            "{:?}",
            doc.problems
        );
        let Block::Paragraph(children) = &doc.sections[0].blocks[0] else {
            panic!("not a paragraph");
        };
        assert!(children.iter().map(inline_depth).max().unwrap_or(0) <= MAX_INLINE_DEPTH);
    }

    #[test]
    fn numbered_lists_keep_a_start_other_than_one() {
        let doc = parse("## a\n\n4. four\n5. five\n\ntext\n\n1. one\n");
        let first = doc.sections[0].blocks[0].to_json();
        assert_eq!(first["start"], 4);
        assert_eq!(first["ordered"], true);
        let second = doc.sections[0].blocks[2].to_json();
        assert_eq!(second.get("start"), None);
    }

    #[test]
    fn email_autolinks_get_the_mailto_scheme() {
        let doc = parse("## a\n\nWrite to <team@example.org>.\n");
        let p = doc.sections[0].blocks[0].to_json();
        assert_eq!(p["children"][1]["href"], "mailto:team@example.org");
    }
}
