// Problems of a collection of overhead contact line data: codes with their location, which the interface translates. All of them belong to a cell.
import { CLEARANCE_SITUATIONS, VALUE_IDS, valueOf, type ClearanceSituation, type CountryData, type Metres, type OverheadCollection, type ValueId } from './model';

export type ProblemCode = 'line_without_name' | 'line_repeated' | 'width_repeated' | 'system_repeated' | 'value_unwritten' | 'negative_value' | 'non_positive_value';

/** The identifier of each cell of a country: of a line, of a width or of an electrical clearance, by its position in its list. */
export const lineCell = (i: number, which: 'name' | ValueId) => `line:${i}:${which}`;
export const widthCell = (i: number) => `width:${i}`;
export const clearanceCell = (i: number, which: 'system' | ClearanceSituation) => `clearance:${i}:${which}`;

export interface Problem {
  code: ProblemCode;
  country: string;
  cell: string;
}

type Found = Omit<Problem, 'country'>;

const isRepeated = <T>(list: readonly T[], i: number) => list.some((x, k) => k !== i && x === list[i]);

function valueProblem(value: Metres, cell: string): Found[] {
  if (value === null) return [{ code: 'value_unwritten', cell }];
  return value < 0 ? [{ code: 'negative_value', cell }] : [];
}

function lineProblems({ overhead_lines: lines }: CountryData): Found[] {
  const names = lines.map((line) => line.name.trim());
  return lines.flatMap((line, i): Found[] => [
    ...(names[i] === '' ? [{ code: 'line_without_name' as const, cell: lineCell(i, 'name') }] : isRepeated(names, i) ? [{ code: 'line_repeated' as const, cell: lineCell(i, 'name') }] : []),
    ...VALUE_IDS.flatMap((id) => valueProblem(valueOf(line, id), lineCell(i, id))),
  ]);
}

function widthProblems({ pantograph_head_widths: widths }: CountryData): Found[] {
  return widths.flatMap((width, i): Found[] => {
    const cell = widthCell(i);
    if (width === null) return [{ code: 'value_unwritten', cell }];
    if (width <= 0) return [{ code: 'non_positive_value', cell }];
    return isRepeated(widths, i) ? [{ code: 'width_repeated', cell }] : [];
  });
}

function clearanceProblems({ electrical_clearances: clearances }: CountryData): Found[] {
  const systems = clearances.map((x) => x.system);
  return clearances.flatMap((x, i): Found[] => [
    ...(isRepeated(systems, i) ? [{ code: 'system_repeated' as const, cell: clearanceCell(i, 'system') }] : []),
    ...CLEARANCE_SITUATIONS.flatMap((situation) => valueProblem(x[situation], clearanceCell(i, situation))),
  ]);
}

export function collectionProblems(c: OverheadCollection): Problem[] {
  return c.countries.flatMap((d) => [...lineProblems(d), ...widthProblems(d), ...clearanceProblems(d)].map((p) => ({ ...p, country: d.country })));
}
