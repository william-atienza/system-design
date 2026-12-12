// The notice of a lesson page that cannot re-run (P0-84; the page emits this script only there, in
// place of rerun.ts). The page names no module bundle, so a link that carries a run (`#v=`) cannot
// be shown: the notice says so, with the fixed sentence the page rendered (`data-msg-no-rerun`).
// The seed control and the deck are already disabled, with their reason, in the page itself.
const note = document.querySelector<HTMLElement>('[data-state="ready"] > [data-player-notice]');
const show = (): void => {
  const text = note?.dataset['msgNoRerun'] ?? '';
  if (note && text !== '' && location.hash.startsWith('#v=') && note.textContent !== text) {
    note.textContent = text;
  }
};
show();
addEventListener('hashchange', show);
