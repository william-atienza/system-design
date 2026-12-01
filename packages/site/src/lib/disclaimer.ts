// The "not legal or compliance advice" disclaimer (owner decision 8, P0-02). docs/disclaimer.md is
// the only source: pages use the text between its markers exactly, without edits.

const START = '<!-- disclaimer:start -->';
const END = '<!-- disclaimer:end -->';

/** The disclaimer text between the markers of docs/disclaimer.md, as one line of plain text. */
export function extractDisclaimer(markdown: string): string {
  const start = markdown.indexOf(START);
  const end = markdown.indexOf(END);
  if (start < 0 || end < start) throw new Error('docs/disclaimer.md: disclaimer markers not found');
  const body = markdown
    .slice(start + START.length, end)
    .replace(/\s+/g, ' ')
    .trim();
  if (body === '') throw new Error('docs/disclaimer.md: the disclaimer is empty');
  if (/[<>*_`[\]#]/.test(body))
    throw new Error('docs/disclaimer.md: the disclaimer must be plain text');
  return body;
}
