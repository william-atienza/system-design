// The stored cloud on the home page (ADR-017 rule 4, P1-306). A click on the control stores the view.
// The General home page then opens the home page of the stored cloud. No other page reads the value.
// The value is compared with the links of the control, and no part of it goes into the page or an
// address.

const links = [...document.querySelectorAll<HTMLAnchorElement>('a[data-cloud]')];
for (const a of links) {
  a.addEventListener('click', () => {
    try {
      localStorage.setItem('sda-cloud', a.dataset['cloud'] ?? '');
    } catch {
      // Storage can be blocked. The link works without it.
    }
  });
}
if (links[0]?.hasAttribute('aria-current')) {
  try {
    const stored = localStorage.getItem('sda-cloud');
    const to = links.slice(1).find((a) => a.dataset['cloud'] === stored);
    if (to) {
      const { hash } = location;
      if (hash === '') to.hash = '';
      location.replace(to.href);
    }
  } catch {
    // The General page shows.
  }
}
