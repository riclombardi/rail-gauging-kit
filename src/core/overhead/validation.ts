// Problems of a collection of overhead contact lines: codes with their location, which the interface translates. All of them belong to a cell.
import { isCountry } from './countries';
import { VALUE_IDS, valueOf, type OverheadCollection, type OverheadLine, type ValueId } from './model';

export type ProblemCode = 'line_without_name' | 'line_repeated' | 'unknown_country' | 'value_unwritten' | 'negative_value';

export interface Problem {
  code: ProblemCode;
  /** Position of the line in the collection. */
  line: number;
  cell: 'country' | 'name' | ValueId;
}

const identity = (line: OverheadLine) => `${line.country}\u0000${line.name.trim()}`;

function identityProblems(lines: readonly OverheadLine[], i: number): Problem[] {
  const line = lines[i]!;
  const country: Problem[] = isCountry(line.country) ? [] : [{ code: 'unknown_country', line: i, cell: 'country' }];
  if (line.name.trim() === '') return [...country, { code: 'line_without_name', line: i, cell: 'name' }];
  const repeated = lines.some((other, k) => k !== i && identity(other) === identity(line));
  return repeated ? [...country, { code: 'line_repeated', line: i, cell: 'name' }] : country;
}

function valueProblems(line: OverheadLine, i: number): Problem[] {
  return VALUE_IDS.flatMap((cell): Problem[] => {
    const value = valueOf(line, cell);
    if (value === null) return [{ code: 'value_unwritten', line: i, cell }];
    return value < 0 ? [{ code: 'negative_value', line: i, cell }] : [];
  });
}

export function collectionProblems(c: OverheadCollection): Problem[] {
  return c.overhead_lines.flatMap((line, i) => [...identityProblems(c.overhead_lines, i), ...valueProblems(line, i)]);
}
