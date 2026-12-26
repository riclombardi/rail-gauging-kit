// Adding a group from outside (that of a project) to the collection that is open. The default collection never changes: with it open, a new file is
// created with its groups and the added one, and becomes the open collection. A collection of the person's own gets the group as one more change,
// which is still to be saved.
import { withCollectionExtension, COLLECTION_EXTENSION, serializeCollection } from '../../core/trackParameters/file';
import { addGroup } from '../../core/trackParameters/groups';
import type { TrackParameterGroup } from '../../core/trackParameters/model';
import { isPlatformError, type Platform } from '../../platform/platform';
import { writeFile } from '../files';
import { collectionsFolder } from '../folders';
import { t } from '../i18n/i18n';
import type { EditorState } from './editor';

/** `filePath` is that of the new collection, or null if the group was added to the one that was open. `message` is empty if the user cancelled. */
export type AddResult = { ok: true; filePath: string | null } | { ok: false; message: string };

const isDefault = (e: EditorState) => e.filePath === null && e.defaultName !== null;

export async function addToCollection(e: EditorState, platform: Platform, group: TrackParameterGroup): Promise<AddResult> {
  const collection = addGroup(e.history.value, group);
  if (!isDefault(e)) {
    e.history.commit(collection);
    return { ok: true, filePath: null };
  }
  try {
    const filters = [{ name: t('file.filter'), extensions: [COLLECTION_EXTENSION] }];
    const chosen = await platform.chooseToSave(t('file.newCollectionTitle'), await collectionsFolder(platform), withCollectionExtension(t('file.suggestedCollection')), filters);
    if (!chosen) return { ok: false, message: '' };
    const filePath = withCollectionExtension(chosen);
    // it would lose the groups of that collection
    if (await platform.exists(filePath)) return { ok: false, message: t('file.collectionExists', { filePath }) };
    const content = serializeCollection(collection);
    await writeFile(platform, filePath, content);
    e.history.reset(collection);
    e.filePath = filePath;
    e.defaultName = null;
    e.saved = content;
    return { ok: true, filePath };
  } catch (error) {
    if (isPlatformError(error) && error.code === 'no_files') return { ok: false, message: t('file.withoutFiles') };
    return { ok: false, message: t('file.couldNotSave', { detail: isPlatformError(error) ? error.detail : String(error) }) };
  }
}
