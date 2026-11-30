// Regression test for the money lint rules in eslint.config.js (P0-50). Each fixture line must
// raise exactly the expected number of no-restricted-syntax findings, so a rule that is
// weakened or broken fails this test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const root = fileURLToPath(new URL('../../../', import.meta.url));
// Linted as if it were this existing file, so the type-aware config applies.
const filePath = fileURLToPath(new URL('./money.ts', import.meta.url));

// [code, expected no-restricted-syntax findings]
const cases: readonly (readonly [string, number])[] = [
  ['export const a = (amount: string) => amount + 1;', 1],
  ['export const a = (t: { amountDue: string }) => t.amountDue * 2;', 1],
  ['export function a(balance: string) { balance += "1"; return balance; }', 1],
  ['export function a(minorUnits: string) { return -minorUnits; }', 1],
  ['export const a = (amount: string) => Number(amount) * 100;', 1],
  ['export const a = (amountText: string) => parseFloat(amountText);', 1],
  ['export const a = (t: { balance: string }) => Number.parseInt(t.balance, 10);', 1],
  ['export const a = (amount: string, b: string) => amount < b;', 1],
  ['export const a = (amount: number) => amount;', 1],
  ['export const a = (amount: number | null) => amount;', 1],
  ['export interface R { balance: number }', 1],
  ['export const r = { totalAmount: 5 };', 1],
  ['export const balance = 0;', 1],
  ["import type { MinorUnits } from './money.ts'; export const m = 'abc' as MinorUnits;", 1],
  // Names that are not money, and safe use of money names.
  [
    'export const a = (minorVersion: number, isMinor: boolean) => (isMinor ? minorVersion + 1 : 0);',
    0,
  ],
  ['export const a = (amount: string) => amount.length;', 0],
];

void test('money lint rules fire on every fixture', async () => {
  const eslint = new ESLint({ cwd: root });
  for (const [code, expected] of cases) {
    const [result] = await eslint.lintText(code, { filePath });
    assert.ok(result, code);
    const found = result.messages.filter((m) => m.ruleId === 'no-restricted-syntax').length;
    assert.equal(found, expected, code);
  }
});
