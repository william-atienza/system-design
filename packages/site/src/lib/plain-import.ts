// The build plugin of the feature scripts (P1-280, ADR-014). Vite wraps each `import()` of a page
// in its preload helper. The helper adds 829 B to the first load, and it calls `new URL()` with a
// variable, which `pnpm csp:check` refuses. A feature script does not need it: the page links the
// style sheet of the feature, and the page has loaded the shared chunk already.
//
// So the helper of this build only calls the import, and it gets no list of files. The built page
// has a plain `import("./name.js")` with a literal path, which the size check and the CSP check can
// read. test/split.test.ts fails when a new version of Vite does not take this helper.

const HELPER = '\0vite/preload-helper.js';

export function plainImport(): {
  name: string;
  enforce: 'pre';
  config: () => object;
  load: (id: string) => string | undefined;
} {
  return {
    name: 'sda-plain-import',
    enforce: 'pre',
    config: () => ({
      build: { modulePreload: { polyfill: false, resolveDependencies: () => [] } },
    }),
    load: (id) => (id === HELPER ? 'export const __vitePreload = (load) => load();' : undefined),
  };
}
