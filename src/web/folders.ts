// The folder in which the open and save dialogs start. Projects are work of the person and go in the working folder: the last one a project was opened
// from or saved in, also in earlier sessions, or their documents if there is none or it is no longer there (a USB drive, a network one). The
// collections of gauges, track parameters and overhead contact lines are part of the setup of the application and go in its `UserData` folder.
import type { Platform } from '../platform/platform';

/** The folder of a file, with its separator at the end only if it is the root of a drive. */
export function folderOf(filePath: string): string | null {
  const end = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  if (end < 0) return null;
  const folder = filePath.slice(0, end);
  return folder === '' || /^[A-Za-z]:$/.test(folder) ? filePath.slice(0, end + 1) : folder;
}

/** null if it is not known: Windows chooses then. */
const orNull = (folder: Promise<string | null>) => folder.catch(() => null);

export const collectionsFolder = (platform: Pick<Platform, 'userDataFolder'>): Promise<string | null> => orNull(platform.userDataFolder());

export class WorkingFolder {
  constructor(
    private readonly platform: Pick<Platform, 'exists' | 'documentsFolder'>,
    private readonly last: () => string | null,
    private readonly store: (folder: string) => void,
  ) {}

  async current(): Promise<string | null> {
    const last = this.last();
    if (last !== null && (await this.platform.exists(last).catch(() => false))) return last;
    return orNull(this.platform.documentsFolder());
  }

  /** A project has been opened from this file or saved in it. */
  remember(filePath: string): void {
    const folder = folderOf(filePath);
    if (folder !== null && folder !== this.last()) this.store(folder);
  }
}
