import { describe, expect, it } from 'vitest';
import { showWindowTitle } from '../src/web/windowTitle';

describe('window title', () => {
  it('it is the open file or the section, a hyphen and the name of the application', () => {
    const titles: string[] = [];
    showWindowTitle({ setWindowTitle: (title) => titles.push(title) }, 'line 4.infra.json');
    expect(titles).toEqual(['line 4.infra.json - Rail Gauging Kit']);
  });
});
