// Shared ESLint flat config. Rules follow docs/standards.md (TypeScript row).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Names that hold money (P0-50): amount and balance as a word in a camelCase or snake_case name
// (amount, amountDue, totalAmount, available_balance), and minor or minorUnits on their own.
// minorVersion or isMinor do not match.
const MONEY =
  '/^(amount|balance)([A-Z_].*)?$|^minor(Units)?$|(Amount|Balance|MinorUnits)([A-Z_].*)?$|_(amount|balance|minor_units)(_.*)?$/';
// A money-named identifier or property.
const M = [`Identifier[name=${MONEY}]`, `MemberExpression[property.name=${MONEY}]`];
const NUM = 'Literal[raw=/^[0-9.]/]';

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
          // Arithmetic, sign changes, ++/-- and compound assignment.
          ...M.map((m) => `BinaryExpression[operator=/^[-+*\\/%]$/] > ${m}`),
          ...M.map((m) => `AssignmentExpression[operator=/^[-+*\\/%]=$/] > ${m}.left`),
          ...M.map((m) => `UnaryExpression[operator=/^[-+~]$/] > ${m}`),
          ...M.map((m) => `UpdateExpression > ${m}`),
          // Conversion to a JS number.
          ...M.map(
            (m) =>
              `CallExpression:matches([callee.name=/^(Number|parseFloat|parseInt)$/], [callee.object.name='Number'], [callee.object.name='Math']) > ${m}`,
          ),
          // Numeric literals as money.
          `VariableDeclarator[id.name=${MONEY}] > ${NUM}`,
          `VariableDeclarator[id.name=${MONEY}] > UnaryExpression > ${NUM}`,
          `Property[key.name=${MONEY}] > ${NUM}`,
        ].map((selector) => ({
          selector,
          message: 'Money arithmetic: use the Money helpers in money.ts, not number maths.',
        })),
        ...M.map((m) => ({
          selector: `BinaryExpression[operator=/^[<>]=?$/] > ${m}`,
          message: 'Money comparison: < and > compare strings lexically; use compareMinorUnits.',
        })),
        ...[
          `Identifier[name=${MONEY}] > TSTypeAnnotation TSNumberKeyword`,
          `:matches(TSPropertySignature, PropertyDefinition)[key.name=${MONEY}] > TSTypeAnnotation TSNumberKeyword`,
        ].map((selector) => ({
          selector,
          message: 'Money typed as number: use the MinorUnits branded string from money.ts.',
        })),
        {
          selector:
            ":matches(TSAsExpression, TSTypeAssertion) > TSTypeReference[typeName.name='MinorUnits']",
          message:
            'Only parseMinorUnits in money.ts may create MinorUnits; a cast skips validation.',
        },
      ],
    },
  },
  { files: ['**/*.js', '**/*.mjs'], ...tseslint.configs.disableTypeChecked },
);
