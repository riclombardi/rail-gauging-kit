export const REPOSITORY: string;
export function updateManifest(version: string, installer: string, signature: string, formats: Record<string, number>, date: Date): {
  version: string;
  pub_date: string;
  formats: Record<string, number>;
  platforms: Record<string, { signature: string; url: string }>;
};
