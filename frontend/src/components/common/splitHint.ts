// The pink hint on a chart row whose bar has several parts: the count of each part, such as
// "77 techniques + 220 sub-techniques".

import { plural } from './plural';

export function splitHint(parts: [count: number, one: string, many: string][]): string {
  return parts.map(([count, one, many]) => plural(count, one, many)).join(' + ');
}
