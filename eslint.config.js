// Shared ESLint flat config. Rules follow docs/standards.md (TypeScript row).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'target/**', 'docs/plan/**'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message: 'Use DOM APIs or textContent; innerHTML is banned (CSP and XSS).',
        },
        { property: 'outerHTML', message: 'Banned for the same reason as innerHTML.' },
        { property: 'insertAdjacentHTML', message: 'HTML sink; build nodes with DOM APIs.' },
        { object: 'document', property: 'write', message: 'HTML sink; build nodes with DOM APIs.' },
        {
          object: 'document',
          property: 'writeln',
          message: 'HTML sink; build nodes with DOM APIs.',
        },
        { property: 'srcdoc', message: 'HTML sink; the lab runner (P4) owns iframe content.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='style'] > Identifier",
          message: 'No inline styles.',
        },
      ],
    },
  },
  { files: ['**/*.js', '**/*.mjs'], ...tseslint.configs.disableTypeChecked },
);
