// Comparison of two groups of track parameters by what they are worth, not by how they are written: a merged cell and two separate cells with the
// same value are the same, and so are two consecutive speed segments with the same value and a single one. Neither the name nor the description
// count. The differences say where each one is, to show them.
import { CRITERIA, TRACK_PARAMETER_CATALOG } from './catalog';
import { K_DIRECTIONS, K_POINTS, type KDirection, type KPoint, type TrackParameterGroup } from './model';
import { prepareQuery, type TrackParameterQuery } from './query';

/** A range of speeds; `null` in an end if it has none on that side. */
export interface SpeedRange {
  from: number | null;
  fromIncluded: boolean;
  to: number | null;
  toIncluded: boolean;
}

/** A value in each group; null if that group gives none. */
interface Values {
  first: number | null;
  second: number | null;
}

export type GroupDifference = Values &
  (
    | {
        kind: 'parameter';
        parameter: string;
        /** The track types it affects; null if all of them. */
        trackTypes: string[] | null;
        /** null if both sides. */
        side: string | null;
        /** null if any speed. */
        speed: SpeedRange | null;
      }
    | { kind: 'K'; direction: KDirection; point: KPoint }
    | { kind: 'pantograph_k' }
  );

const valuesOf = (criterion: string): readonly string[] => CRITERIA.flatMap((c) => (c.id === criterion && c.type === 'list' ? c.values : []));
const TRACK_TYPES = valuesOf('track_type');
const SIDES = valuesOf('side');

/** A stretch of speeds in which no group changes segment: a cut itself (`from` = `to`) or the open interval between two cuts. */
interface Stretch extends SpeedRange {
  /** A speed inside it. */
  sample: number;
}

/** The stretches given by the cuts of both groups in a parameter. */
function stretches(parameter: string, groups: readonly TrackParameterGroup[]): Stretch[] {
  const limits = groups.flatMap((g) => g.parameters.filter((p) => p.id === parameter)).flatMap((p) => p.branchings.flatMap((b) => b.segments));
  const cuts = [...new Set(limits.flatMap((s) => (s.up_to === null ? [] : [s.up_to])))].sort((a, b) => a - b);
  const between = (from: number | null, to: number | null): Stretch => ({
    from, fromIncluded: false, to, toIncluded: false,
    sample: to === null ? (from ?? 0) + 1 : ((from ?? 0) + to) / 2,
  });
  return [
    ...cuts.flatMap((c, i) => [between(cuts[i - 1] ?? null, c), { from: c, fromIncluded: true, to: c, toIncluded: true, sample: c }]),
    between(cuts.at(-1) ?? null, null),
  ];
}

type SpeedDifference = Values & { speed: SpeedRange | null };

/** The differences along the speed, for a track type and a side; the consecutive stretches with the same values are joined. */
function speedDifferences(valueAt: (V: number) => Values, all: readonly Stretch[]): SpeedDifference[] {
  const joined: (Values & { speed: SpeedRange })[] = [];
  for (const { sample, ...speed } of all) {
    const values = valueAt(sample);
    const last = joined.at(-1);
    if (last && last.first === values.first && last.second === values.second) last.speed = { ...last.speed, to: speed.to, toIncluded: speed.toIncluded };
    else joined.push({ ...values, speed });
  }
  return joined
    .filter((x) => x.first !== x.second)
    .map((x) => ({ ...x, speed: x.speed.from === null && x.speed.to === null ? null : x.speed }));
}

/** Joins the keys that have the same content, in order. */
function joinEqual<T>(entries: readonly { key: string; content: T }[]): { keys: string[]; content: T }[] {
  const groups = new Map<string, { keys: string[]; content: T }>();
  for (const { key, content } of entries) {
    const text = JSON.stringify(content);
    const group = groups.get(text);
    if (group) group.keys.push(key);
    else groups.set(text, { keys: [key], content });
  }
  return [...groups.values()];
}

function parameterDifferences(parameter: string, first: TrackParameterGroup, second: TrackParameterGroup, queries: readonly [TrackParameterQuery, TrackParameterQuery]): GroupDifference[] {
  const all = stretches(parameter, [first, second]);
  const valueOf = (query: TrackParameterQuery, scenario: { track_type: string; side: string; V: number }) => {
    const r = query.resolver(parameter, scenario);
    return r.ok ? r.value : null;
  };
  const byTrackType = TRACK_TYPES.map((track_type) => {
    const bySide = SIDES.map((side) => ({
      key: side,
      content: speedDifferences((V) => ({ first: valueOf(queries[0], { track_type, side, V }), second: valueOf(queries[1], { track_type, side, V }) }), all),
    }));
    const content = joinEqual(bySide).flatMap(({ keys, content: found }) => found.map((d) => ({ ...d, side: keys.length === SIDES.length ? null : keys[0]! })));
    return { key: track_type, content };
  });
  return joinEqual(byTrackType).flatMap(({ keys, content }) =>
    content.map((d): GroupDifference => ({ kind: 'parameter', parameter, trackTypes: keys.length === TRACK_TYPES.length ? null : keys, ...d })));
}

function safetyDifferences(first: TrackParameterGroup, second: TrackParameterGroup): GroupDifference[] {
  const k = K_DIRECTIONS.flatMap((direction) => K_POINTS.map((point): GroupDifference => ({
    kind: 'K', direction, point, first: first.safety.K[direction][point], second: second.safety.K[direction][point],
  })));
  return [...k, { kind: 'pantograph_k' as const, first: first.safety.pantograph_k, second: second.safety.pantograph_k }].filter((d) => d.first !== d.second);
}

/** What distinguishes the values of two groups, in the order of the catalogue; empty if they are worth the same. */
export function groupDifferences(first: TrackParameterGroup, second: TrackParameterGroup): GroupDifference[] {
  if (first === second) return [];
  const queries = [prepareQuery(first), prepareQuery(second)] as const;
  return [...TRACK_PARAMETER_CATALOG.flatMap(({ id }) => parameterDifferences(id, first, second, queries)), ...safetyDifferences(first, second)];
}
