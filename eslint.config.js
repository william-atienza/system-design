// Shared ESLint flat config. Rules follow docs/standards.md (TypeScript row).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Names that hold money (P0-50): amount, minor, balance, in any case and position.
const MONEY = '/(amount|minor|balance)/i';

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
        // Money (docs/standards.md, Money; P0-50): amounts are MinorUnits branded strings
        // from packages/player/src/money.ts. Never type them as number or do arithmetic on them.
        ...[
          `BinaryExpression[operator=/^[-+*\\/%]$/] > Identifier[name=${MONEY}]`,
          `BinaryExpression[operator=/^[-+*\\/%]$/] > MemberExpression[property.name=${MONEY}]`,
          `AssignmentExpression[operator=/^[-+*\\/%]=$/] > Identifier.left[name=${MONEY}]`,
          `AssignmentExpression[operator=/^[-+*\\/%]=$/] > MemberExpression.left[property.name=${MONEY}]`,
          `UpdateExpression > Identifier[name=${MONEY}]`,
        ].map((selector) => ({
          selector,
          message: 'Money arithmetic: use the MinorUnits helpers in money.ts, not number maths.',
        })),
        ...[
          `Identifier[name=${MONEY}] > TSTypeAnnotation > TSNumberKeyword`,
          `:matches(TSPropertySignature, PropertyDefinition)[key.name=${MONEY}] > TSTypeAnnotation > TSNumberKeyword`,
        ].map((selector) => ({
          selector,
          message: 'Money typed as number: use the MinorUnits branded string from money.ts.',
        })),
      ],
    },
  },
  { files: ['**/*.js', '**/*.mjs'], ...tseslint.configs.disableTypeChecked },
);
