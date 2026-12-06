// The hold marker (MON-12): the amount in square brackets, in the data role.
import { formatAmount, type Money } from '../money.ts';
import { dataText } from '../render/svg/glyphs.ts';
import type { VNode } from '../render/svg/vtree.ts';

/** MON-12 and R11: a hold marker, `[120.00 EUR]`. */
export function holdMarker(money: Money, x: number, y: number): VNode {
  return dataText({ class: 'ls-hold ls-amount', x, y }, `[${formatAmount(money)}]`);
}
