// Relation between the track parameters a project carries, with which it always calculates, and the collection that is open, which is only the
// catalogue they are taken from.
import { groupDifferences, type GroupDifference } from '../trackParameters/compare';
import type { TrackParameterCollection, TrackParameterGroup } from '../trackParameters/model';

export type GroupLink =
  /** The group is in the collection, with the same name and values. */
  | { kind: 'same'; group: TrackParameterGroup }
  /** The same values are in the collection with another name. */
  | { kind: 'other_name'; group: TrackParameterGroup }
  /** The collection has another group with the same name and other values: `first` is that of the project and `second` that of the collection. */
  | { kind: 'conflict'; group: TrackParameterGroup; differences: GroupDifference[] }
  /** The collection has neither the name nor the values. */
  | { kind: 'missing' };

export function linkWithCollection(own: TrackParameterGroup, collection: TrackParameterCollection): GroupLink {
  const name = own.name.trim();
  const namesake = collection.groups.find((g) => g.name.trim() === name);
  const differences = namesake ? groupDifferences(own, namesake) : [];
  if (namesake && differences.length === 0) return { kind: 'same', group: namesake };
  // identical values prevail over the name: there is no conflict to solve
  const identical = collection.groups.find((g) => g !== namesake && groupDifferences(own, g).length === 0);
  if (identical) return { kind: 'other_name', group: identical };
  return namesake ? { kind: 'conflict', group: namesake, differences } : { kind: 'missing' };
}
