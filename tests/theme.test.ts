import { describe, expect, it } from 'vitest';
import { isTheme, windowTheme } from '../src/web/theme';

describe('colour theme', () => {
  it('the window follows the chosen theme, or that of Windows with «system»', () => {
    expect(windowTheme('light')).toBe('light');
    expect(windowTheme('dark')).toBe('dark');
    expect(windowTheme('system')).toBeNull();
  });

  it('only known themes are accepted when reading the stored choice', () => {
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('sepia')).toBe(false);
  });
});
