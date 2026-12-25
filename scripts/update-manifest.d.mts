export const REPOSITORY: string;
export function updateManifest(version: string, installer: string, signature: string, date: Date): {
  version: string;
  pub_date: string;
  platforms: Record<string, { signature: string; url: string }>;
};
