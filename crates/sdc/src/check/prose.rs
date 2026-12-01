//! Markdown checks shared by lessons and notes: step sections, word counts, raw HTML and
//! script links (ADR-003 rule 4; S7). A line scanner, not a full Markdown parser: it knows
//! fenced code blocks and inline code spans, which is what the rules need.

use crate::diag::{Code, Diag};

/// One `## <step-id>` section of a `steps.<lang>.md` file.
pub(crate) struct Section {
    /// The heading text: the step id.
    pub id: String,
    /// The heading's line, from 1.
    pub line: usize,
    /// Words in the section body.
    pub words: usize,
}

/// Whether `line` opens or closes a fenced code block.
fn is_fence(line: &str) -> bool {
    let t = line.trim_start_matches(' ');
    line.len().saturating_sub(t.len()) <= 3 && (t.starts_with("```") || t.starts_with("~~~"))
}

/// Lines outside fenced code blocks, with their line numbers from `first_line`.
fn prose_lines(src: &str, first_line: usize) -> impl Iterator<Item = (usize, &str)> {
    let mut in_fence = false;
    src.lines().enumerate().filter_map(move |(n, line)| {
        if is_fence(line) {
            in_fence = !in_fence;
            return None;
        }
        if in_fence {
            None
        } else {
            Some((n.saturating_add(first_line), line))
        }
    })
}

/// Words in `text`: whitespace-separated tokens with at least one letter or digit, so list
/// bullets, table pipes and emphasis markers do not count.
pub(crate) fn word_count(text: &str) -> usize {
    text.split_whitespace()
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .count()
}

/// The `## ` sections of a steps file, in order. Text before the first section (a title) and
/// deeper headings inside a section belong to no section and to that section, respectively.
pub(crate) fn sections(src: &str) -> Vec<Section> {
    let mut out: Vec<Section> = Vec::new();
    let mut in_section = false;
    for (n, line) in prose_lines(src, 1) {
        if let Some(id) = line.strip_prefix("## ") {
            out.push(Section {
                id: id.trim().to_owned(),
                line: n,
                words: 0,
            });
            in_section = true;
        } else if line.starts_with("# ") {
            in_section = false;
        } else if in_section && let Some(s) = out.last_mut() {
            s.words = s.words.saturating_add(word_count(line));
        }
    }
    out
}

/// Link schemes that run code or smuggle content: never allowed.
const BLOCKED_SCHEMES: [&str; 3] = ["javascript:", "vbscript:", "data:"];

/// Whether a link target uses a blocked scheme, ignoring case, whitespace and control
/// characters (`java\tscript:` is still a script link to a browser).
fn blocked_target(target: &str) -> bool {
    let t: String = target
        .chars()
        .filter(|c| !c.is_whitespace() && !c.is_control())
        .flat_map(char::to_lowercase)
        .collect();
    let t = t.trim_start_matches('<');
    BLOCKED_SCHEMES.iter().any(|s| t.starts_with(s))
}

/// The scheme of an autolink body such as `https://example.org`, if it is one.
fn autolink_scheme(body: &str) -> Option<&str> {
    let (scheme, _) = body.split_once(':')?;
    let mut chars = scheme.chars();
    let ok = chars.next().is_some_and(|c| c.is_ascii_alphabetic())
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '.' | '-'))
        && !body.contains(char::is_whitespace);
    ok.then_some(scheme)
}

/// Reports raw HTML and script links in `src`, whose first line is line `first_line` of `file`.
pub(crate) fn check_markup(file: &str, src: &str, first_line: usize, out: &mut Vec<Diag>) {
    for (n, line) in prose_lines(src, first_line) {
        // A reference definition: `[label]: target`.
        if let Some(rest) = line.trim_start().strip_prefix('[')
            && let Some((_, target)) = rest.split_once("]:")
            && blocked_target(target)
        {
            out.push(Diag::at(
                file,
                (n, 1),
                Code::UnsafeLink,
                "a link definition uses a script or data scheme",
            ));
        }
        let chars: Vec<char> = line.chars().collect();
        let mut in_code = false;
        let mut i = 0usize;
        while let Some(&c) = chars.get(i) {
            let col = i.saturating_add(1);
            // The text from here, capped: enough for any tag name or link target we inspect.
            let rest = || -> String {
                chars
                    .get(i..)
                    .unwrap_or_default()
                    .iter()
                    .take(512)
                    .collect()
            };
            match c {
                '`' => in_code = !in_code,
                '<' if !in_code => {
                    let next = chars.get(i.saturating_add(1)).copied();
                    if next.is_some_and(|x| x.is_ascii_alphabetic() || matches!(x, '/' | '!' | '?'))
                    {
                        let rest = rest();
                        let body = rest.get(1..).unwrap_or_default();
                        let body = body.split('>').next().unwrap_or_default();
                        match autolink_scheme(body) {
                            Some(s)
                                if matches!(
                                    s.to_ascii_lowercase().as_str(),
                                    "http" | "https" | "mailto"
                                ) => {}
                            Some(_) => out.push(Diag::at(
                                file,
                                (n, col),
                                Code::UnsafeLink,
                                format!(
                                    "autolink `<{body}>` uses a scheme other than https or mailto"
                                ),
                            )),
                            None => {
                                let tag: String = body.chars().take(24).collect();
                                out.push(Diag::at(
                                    file,
                                    (n, col),
                                    Code::RawHtml,
                                    format!("raw HTML `<{tag}`"),
                                ));
                            }
                        }
                    }
                }
                ']' if !in_code && chars.get(i.saturating_add(1)) == Some(&'(') => {
                    let rest = rest();
                    let target = rest.get(2..).unwrap_or_default();
                    let target = target.split(')').next().unwrap_or_default();
                    if blocked_target(target) {
                        out.push(Diag::at(
                            file,
                            (n, col),
                            Code::UnsafeLink,
                            "a link uses a script or data scheme",
                        ));
                    }
                }
                _ => {}
            }
            i = i.saturating_add(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn codes(src: &str) -> Vec<(usize, usize, &'static str)> {
        let mut out = Vec::new();
        check_markup("f.md", src, 1, &mut out);
        out.iter()
            .map(|d| (d.line, d.column, d.code.as_str()))
            .collect()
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
        assert_eq!(codes("[x](javascript:alert(1))\n"), vec![(1, 3, "SDC035")]);
        assert_eq!(
            codes("[x]( JaVa\tScript:alert(1))\n"),
            vec![(1, 3, "SDC035")]
        );
        assert_eq!(codes("[x](https://example.org)\n"), vec![]);
        assert_eq!(codes("[x]: data:text/html,hi\n"), vec![(1, 1, "SDC035")]);
        assert_eq!(codes("<javascript:alert(1)>\n"), vec![(1, 1, "SDC035")]);
    }

    #[test]
    fn steps_sections() {
        let s = sections(
            "# Title\n\nintro words here\n\n## first\n\nOne two three.\n\n- four\n\n```\nnot counted\n```\n## second\n",
        );
        let got: Vec<_> = s.iter().map(|s| (s.id.as_str(), s.line, s.words)).collect();
        assert_eq!(got, vec![("first", 5, 4), ("second", 14, 0)]);
    }
}
