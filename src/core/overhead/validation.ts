// Problems of a collection of overhead contact line data: codes with their location, which the interface translates. All of them belong to a cell.
import { CLEARANCE_SITUATIONS, VALUE_IDS, valueOf, type ClearanceSituation, type CountryData, type Metres, type OverheadCollection, type ValueId } from './model';

export type ProblemCode = 'line_without_name' | 'line_repeated' | 'width_repeated' | 'system_repeated' | 'value_unwritten' | 'negative_value' | 'non_positive_value';

/** The identifier of each cell of a country: of a line, of a pantograph head or of an electrical clearance, by its position in its list. The `default` cells only choose the row. */
export const lineCell = (i: number, which: 'default' | 'name' | ValueId) => `line:${i}:${which}`;
export const headCell = (i: number, which: 'width' | 'horn') => `head:${i}:${which}`;
export const clearanceCell = (i: number, which: 'default' | 'system' | ClearanceSituation) => `clearance:${i}:${which}`;
/** The cell of the default height of the contact wire, one per country. */
export const WIRE_HEIGHT_CELL = 'wire_height';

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

/** A horn width that is not written is not a problem: the head may not have insulated horns. */
function headProblems({ pantograph_heads: heads }: CountryData): Found[] {
  const widths = heads.map((head) => head.width);
  const ofWidth = (i: number): ProblemCode | null => {
    const width = widths[i]!;
    if (width === null) return 'value_unwritten';
    if (width <= 0) return 'non_positive_value';
    return isRepeated(widths, i) ? 'width_repeated' : null;
  };
  return heads.flatMap(({ insulated_horn_width: horn }, i): Found[] => {
    const code = ofWidth(i);
    return [...(code ? [{ code, cell: headCell(i, 'width') }] : []), ...(horn !== null && horn < 0 ? [{ code: 'negative_value' as const, cell: headCell(i, 'horn') }] : [])];
  });
}

function clearanceProblems({ electrical_clearances: clearances }: CountryData): Found[] {
  const systems = clearances.map((x) => x.system);
  return clearances.flatMap((x, i): Found[] => [
    ...(isRepeated(systems, i) ? [{ code: 'system_repeated' as const, cell: clearanceCell(i, 'system') }] : []),
    ...CLEARANCE_SITUATIONS.flatMap((situation) => valueProblem(x[situation], clearanceCell(i, situation))),
  ]);
}

/** Without a default height, the sections start without it: it is not a problem. */
function wireHeightProblems({ default_contact_wire_height: height }: CountryData): Found[] {
  return height !== null && height <= 0 ? [{ code: 'non_positive_value', cell: WIRE_HEIGHT_CELL }] : [];
}

export function collectionProblems(c: OverheadCollection): Problem[] {
  return c.countries.flatMap((d) => [...lineProblems(d), ...headProblems(d), ...clearanceProblems(d), ...wireHeightProblems(d)].map((p) => ({ ...p, country: d.country })));
}
