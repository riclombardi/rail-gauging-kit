export interface Kind {
  extension: string;
  from: number;
  to: number;
}
export const KINDS: Record<'gauge' | 'track' | 'infrastructure', Kind>;
export function migrate(json: Record<string, unknown>, kind: keyof typeof KINDS): Record<string, unknown>;
export function kindOf(path: string): keyof typeof KINDS | undefined;
