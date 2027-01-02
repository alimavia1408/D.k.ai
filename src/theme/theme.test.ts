import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  isValidThemePreference,
  resolveTheme,
} from './ThemeContext.tsx';

test('THEME_STORAGE_KEY is a stable offline localStorage key', () => {
  assert.equal(THEME_STORAGE_KEY, 'dukaanai_theme_preference');
});

test('isValidThemePreference accepts only light, dark, or system', () => {
  assert.equal(isValidThemePreference('light'), true);
  assert.equal(isValidThemePreference('dark'), true);
  assert.equal(isValidThemePreference('system'), true);
  assert.equal(isValidThemePreference('auto'), false);
  assert.equal(isValidThemePreference(''), false);
  assert.equal(isValidThemePreference(null), false);
  assert.equal(isValidThemePreference(undefined), false);
});

test('resolveTheme maps explicit and system preferences accurately', () => {
  assert.equal(resolveTheme('light', 'dark'), 'light');
  assert.equal(resolveTheme('light', 'light'), 'light');
  assert.equal(resolveTheme('dark', 'light'), 'dark');
  assert.equal(resolveTheme('dark', 'dark'), 'dark');
  assert.equal(resolveTheme('system', 'dark'), 'dark');
  assert.equal(resolveTheme('system', 'light'), 'light');
});
