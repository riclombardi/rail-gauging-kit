// Title of the window, which Windows also shows in the taskbar: the open file, or the section if it has none, and the name of the application.
import type { Platform } from '../platform/platform';
import { t } from './i18n/i18n';

export function showWindowTitle(platform: Pick<Platform, 'setWindowTitle'>, name: string): void {
  platform.setWindowTitle(`${name} - ${t('app.name')}`);
}
