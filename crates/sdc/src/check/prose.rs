//! Markdown checks shared by lessons and notes: step sections, word counts, raw HTML and
//! link targets (ADR-003 rule 4; S7).
//!
//! The Markdown is parsed with `pulldown-cmark` and [`options`]. Markdown is parsed only in
//! `sdc`: `sdc build` (P0-20) reuses [`options`] and emits a safe structure that the step card
//! (P0-26) and site (P0-30) render without parsing (ADR-003 amendment, docs/sdc-errors.md).
//! So the checks see exactly the HTML, links and destinations a reader would get: entities and
//! backslash escapes are decoded, code spans and fences follow `CommonMark`, and definitions
//! inside block quotes and lists are found. There is no hand-written markup scanning here.

use pulldown_cmark::{Event, HeadingLevel, LinkType, Options, Parser, Tag, TagEnd};

use crate::diag::{Code, Diag, line_col};

/// The parser options for every content Markdown file: `CommonMark` plus GFM tables, nothing
/// else (ADR-003 rule 4's subset).
pub(crate) fn options() -> Options {
    Options::ENABLE_TABLES
}

/// One `## <step-id>` section of a `steps.<lang>.md` file.
pub(crate) struct Section {
    /// The step id: the heading text before any `:` and card title (schema 1.1).
    pub id: String,
    /// The heading's line, from 1.
    pub line: usize,
    /// Words in the section body.
    pub words: usize,
}

/// Words in `text`: whitespace-separated tokens with at least one letter or digit, so list
/// bullets, table pipes and emphasis markers do not count.
pub(crate) fn word_count(text: &str) -> usize {
    text.split_whitespace()
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .count()
}

/// Whether an end tag closes a block, so the text on either side is separate words.
fn ends_block(end: TagEnd) -> bool {
    !matches!(
        end,
        TagEnd::Emphasis | TagEnd::Strong | TagEnd::Strikethrough | TagEnd::Link | TagEnd::Image
    )
}

/// The level-2 headings of a steps file that are not inside a block quote or list, in order,
/// with the words of the prose up to the next level-1 or level-2 heading. Text before the first
/// section (a title) belongs to no section; deeper headings and their text belong to the
/// section they are in. Code blocks and raw HTML are not counted; inline code is.
pub(crate) fn sections(src: &str) -> Vec<Section> {
    let mut out: Vec<Section> = Vec::new();
    // Container depth: block quotes, lists and footnote definitions.
    let mut nested = 0usize;
    let mut in_code_block = false;
    let mut in_section = false;
    // The open top-level heading: (level, start offset, text).
    let mut heading: Option<(HeadingLevel, usize, String)> = None;
    let mut body = String::new();
    let flush = |out: &mut Vec<Section>, body: &mut String| {
        if let Some(s) = out.last_mut() {
            s.words = s.words.saturating_add(word_count(body));
        }
        body.clear();
    };
    for (event, range) in Parser::new_ext(src, options()).into_offset_iter() {
        match event {
            Event::Start(Tag::BlockQuote(_) | Tag::List(_) | Tag::FootnoteDefinition(_)) => {
                nested = nested.saturating_add(1);
            }
            Event::End(TagEnd::BlockQuote(_) | TagEnd::List(_) | TagEnd::FootnoteDefinition) => {
                nested = nested.saturating_sub(1);
                body.push(' ');
            }
            Event::Start(Tag::CodeBlock(_)) => in_code_block = true,
            Event::End(TagEnd::CodeBlock) => in_code_block = false,
            Event::Start(Tag::Heading { level, .. })
                if nested == 0 && matches!(level, HeadingLevel::H1 | HeadingLevel::H2) =>
            {
                if in_section {
                    flush(&mut out, &mut body);
                }
                // Text outside any step (a title, the outcome texts) counts for none.
                body.clear();
                in_section = false;
                heading = Some((level, range.start, String::new()));
            }
            Event::End(TagEnd::Heading(_)) if heading.is_some() => {
                if let Some((level, start, text)) = heading.take()
                    && level == HeadingLevel::H2
                {
                    // The sections of outcome (schema 1.1), predict and lens texts (schema 1.2)
                    // belong to no step.
                    let (id, _) = crate::tree::split_heading(&text);
                    if crate::tree::is_text_section(id) {
                        continue;
                    }
                    in_section = true;
                    out.push(Section {
                        id: id.to_owned(),
                        line: line_col(src, start).0,
                        words: 0,
                    });
                }
            }
            Event::Text(t) | Event::Code(t) if !in_code_block => {
                if let Some((_, _, text)) = heading.as_mut() {
                    text.push_str(&t);
                } else if in_section {
                    body.push_str(&t);
                }
            }
            Event::SoftBreak | Event::HardBreak => {
                if let Some((_, _, text)) = heading.as_mut() {
                    text.push(' ');
                } else {
                    body.push(' ');
                }
            }
            Event::End(end) if ends_block(end) => body.push(' '),
            _ => {}
        }
    }
    if in_section {
        flush(&mut out, &mut body);
    }
    out
}

/// Link schemes allowed in content. Anything else, including every future or vendor scheme,
/// is refused. Destinations with no scheme (relative paths and fragments) are allowed.
const ALLOWED_SCHEMES: [&str; 3] = ["https", "http", "mailto"];

/// Leading C0 controls and spaces stripped, tabs and newlines removed (WHATWG URL parsing).
fn whatwg_clean(dest: &str) -> String {
    dest.trim_start_matches(|c: char| c <= ' ')
        .chars()
        .filter(|c| !matches!(c, '\t' | '\n' | '\r'))
        .collect()
}

/// The URL scheme of a decoded link destination, taken the WHATWG way and lower-cased.
/// `None` when the destination has no scheme (a relative reference).
fn scheme(dest: &str) -> Option<String> {
    let cleaned = whatwg_clean(dest);
    let (head, _) = cleaned.split_once(':')?;
    let mut chars = head.chars();
    let ok = chars.next().is_some_and(|c| c.is_ascii_alphabetic())
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
    ok.then(|| head.to_ascii_lowercase())
}

/// Why a decoded destination is refused, or `None` when it is allowed.
fn refused(dest: &str) -> Option<String> {
    match scheme(dest) {
        Some(s) if ALLOWED_SCHEMES.contains(&s.as_str()) => None,
        Some(s) => {
            let shown: String = s.chars().take(24).collect();
            Some(format!(
                "uses the `{shown}:` scheme; only https, http, mailto and relative paths are allowed"
            ))
        }
        // `//host` and `\\host` reach another site with the page's scheme: write it out.
        None => {
            let cleaned = whatwg_clean(dest);
            let mut lead = cleaned.chars();
            let slash = |c: Option<char>| matches!(c, Some('/' | '\\'));
            (slash(lead.next()) && slash(lead.next())).then(|| {
                "is protocol-relative (`//host`); write the full https:// address".to_owned()
            })
        }
    }
}

/// Reports every control, bidirectional or other invisible format character in `src` (the
/// list of #113, shared with the plain text of `lesson.toml`): one diagnostic per line.
pub(crate) fn check_hidden(file: &str, src: &str, out: &mut Vec<Diag>) {
    let mut last_line = 0;
    for (offset, c) in src.char_indices() {
        // Line feeds end lines; tabs are ordinary Markdown whitespace.
        if c == '\n' || c == '\t' || !lesson_schema::is_forbidden_text_char(c) {
            continue;
        }
        let (line, col) = line_col(src, offset);
        if line != last_line {
            last_line = line;
            out.push(Diag::at(
                file,
                (line, col),
                Code::HiddenCharacter,
                format!("hidden character U+{:04X}", u32::from(c)),
            ));
        }
    }
}

/// Reports raw HTML and refused link targets in `src`, whose first line is line `first_line`
/// of `file`.
pub(crate) fn check_markup(file: &str, src: &str, first_line: usize, out: &mut Vec<Diag>) {
    let at = |offset: usize| {
        let (line, col) = line_col(src, offset);
        (line.saturating_add(first_line).saturating_sub(1), col)
    };
    let parser = Parser::new_ext(src, options()).into_offset_iter();
    // Every definition, used or not, wherever it sits (block quotes and lists included).
    for (_, def) in parser.reference_definitions().iter() {
        if let Some(why) = refused(&def.dest) {
            out.push(Diag::at(
                file,
                at(def.span.start),
                Code::UnsafeLink,
                format!("a link definition {why}"),
            ));
        }
    }
    for (event, range) in parser {
        let (what, dest) = match event {
            Event::Html(html) | Event::InlineHtml(html) => {
                let shown: String = html.trim().chars().take(24).collect();
                out.push(Diag::at(
                    file,
                    at(range.start),
                    Code::RawHtml,
                    format!("raw HTML `{shown}`"),
                ));
                continue;
            }
            // An email autolink's destination is the bare address; the renderer adds `mailto:`.
            Event::Start(Tag::Link {
                link_type: LinkType::Email,
                ..
            }) => continue,
            Event::Start(Tag::Link {
                link_type: LinkType::Autolink,
                dest_url,
                ..
            }) => ("an autolink", dest_url),
            Event::Start(Tag::Link { dest_url, .. }) => ("a link", dest_url),
            Event::Start(Tag::Image { dest_url, .. }) => ("an image", dest_url),
            _ => continue,
        };
        if let Some(why) = refused(&dest) {
            out.push(Diag::at(
                file,
                at(range.start),
                Code::UnsafeLink,
                format!("{what} {why}"),
            ));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn codes(src: &str) -> Vec<(usize, usize, &'static str)> {
        let mut out = Vec::new();
        check_markup("f.md", src, 1, &mut out);
        out.sort();
        out.iter()
            .map(|d| (d.line, d.column, d.code.as_str()))
            .collect()
    }

    fn only(src: &str) -> Vec<&'static str> {
        codes(src).iter().map(|c| c.2).collect()
    }

    #[test]
    fn html_and_links() {
        assert_eq!(codes("Plain text, 120.00 EUR, a < b and a<3.\n"), vec![]);
        assert_eq!(
            codes("Hi <b>there</b>\n"),
            vec![(1, 4, "SDC034"), (1, 12, "SDC034")]
        );
        assert_eq!(codes("<!-- c -->\n"), vec![(1, 1, "SDC034")]);
        assert_eq!(codes("`<b>` is fine in code\n"), vec![]);
        assert_eq!(codes("```\n<script>\n```\n"), vec![]);
        assert_eq!(codes("See <https://example.org>.\n"), vec![]);
        assert_eq!(codes("See <http://example.org>.\n"), vec![]);
        assert_eq!(codes("Mail <a@example.org>.\n"), vec![]);
        assert_eq!(codes("[x](javascript:alert(1))\n"), vec![(1, 1, "SDC035")]);
        assert_eq!(
            codes("[x](<JaVa\tScript:alert(1)>)\n"),
            vec![(1, 1, "SDC035")]
        );
        assert_eq!(codes("[x](https://example.org)\n"), vec![]);
        assert_eq!(codes("[x](../kb/note.md#part) [y](#top)\n"), vec![]);
        assert_eq!(codes("[x]: data:text/html,hi\n"), vec![(1, 1, "SDC035")]);
        assert_eq!(codes("<javascript:alert(1)>\n"), vec![(1, 1, "SDC035")]);
        assert_eq!(codes("![i](file:///etc/passwd)\n"), vec![(1, 1, "SDC035")]);
        assert_eq!(codes("[x](//evil.example)\n"), vec![(1, 1, "SDC035")]);
        // Kept encoded by the parser; a browser never decodes a scheme.
        assert_eq!(codes("[x](javascript%3Aalert(1))\n"), vec![]);
        assert_eq!(codes("text\n\n[x](vbscript:x)\n"), vec![(3, 1, "SDC035")]);
    }

    #[test]
    fn message_names_the_scheme() {
        let mut out = Vec::new();
        check_markup("f.md", "[x](blob:x)\n", 1, &mut out);
        assert!(out.first().is_some_and(|d| d.message.contains("`blob:`")));
    }

    /// The bypasses from the PR #46 security and maintainer reviews (B1 and B2). Each one is a
    /// link or raw HTML to a `CommonMark` parser, so each one must be reported.
    #[test]
    fn review_payloads_are_caught() {
        for p in [
            "[x](javascript&#58;alert(1))\n",
            "[x](&#x6A;avascript:alert(1))\n",
            "[x](&#106;avascript:alert(1))\n",
            "[x](javascript&colon;alert(1))\n",
            "[x](javascript\\:alert(1))\n",
            "[x](\njavascript:alert(1))\n",
            "[x]:\njavascript:alert(1)\n",
            "[x]:\n  javascript:alert(1)\n",
            "> [x]: javascript:alert(1)\n",
            "- [x]: javascript:alert(1)\n",
            "a ` b [x](javascript:alert(1))\n",
            "``a ` b`` [x](javascript:alert(1))\n",
            "```x`\n[x](javascript:alert(1))\n",
        ] {
            assert_eq!(only(p), vec!["SDC035"], "{p:?}");
        }
        for p in [
            // An escaped backtick is text, not the start of a code span.
            "\\` <img src=x onerror=alert(1)>\n",
            // A run of two backticks closes only on another run of two.
            "``a`b`` <img src=x onerror=alert(1)>\n",
            "```x`\n<img src=x onerror=alert(1)>\n",
            "```a`b\n<img src=x onerror=alert(1)>\n",
        ] {
            assert_eq!(only(p), vec!["SDC034"], "{p:?}");
        }
        assert_eq!(
            only("a ` <script>alert(1)</script>\n"),
            vec!["SDC034", "SDC034"]
        );
    }

    #[test]
    fn whatwg_scheme() {
        assert_eq!(
            scheme(" \u{1}java\tscr\nipt:x").as_deref(),
            Some("javascript")
        );
        assert_eq!(scheme("HTTPS://x").as_deref(), Some("https"));
        assert_eq!(scheme("a/b:c"), None);
        assert_eq!(scheme("1x:y"), None);
        assert_eq!(scheme("note.md"), None);
    }

    #[test]
    fn titles_and_text_sections_count_for_no_step() {
        let s = sections(
            "# T\n\n## a: A short title\n\none two\n\n## Outcomes\n\n- x: three four five\n\n## b\n\nsix\n\n## Predict\n\n- b: seven?\n  - c: eight\n\n## Lens\n\n- d: nine ten\n",
        );
        let got: Vec<(&str, usize)> = s.iter().map(|x| (x.id.as_str(), x.words)).collect();
        assert_eq!(got, [("a", 2), ("b", 1)]);
    }

    #[test]
    fn steps_sections() {
        let s = sections(
            "# Title\n\nintro words here\n\n## first\n\nOne *two* three.\n\n- four\n\n```\nnot counted\n```\n## second\n",
        );
        let got: Vec<_> = s.iter().map(|s| (s.id.as_str(), s.line, s.words)).collect();
        assert_eq!(got, vec![("first", 5, 4), ("second", 14, 0)]);
        // A heading inside a list or a block quote is not a section; `\## d` is text.
        let s = sections("## a\n\n> ## b\n\n- ## c\n\n\\## d\n");
        let got: Vec<_> = s.iter().map(|s| (s.id.as_str(), s.words)).collect();
        assert_eq!(got, vec![("a", 3)]);
    }
}
