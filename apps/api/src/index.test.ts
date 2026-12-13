import { describe, expect, it } from 'vitest';
import { APP_NAME } from './index.js';

describe('api package', () => {
  it('exposes app name', () => {
    expect(APP_NAME).toBe('trello-copy-api');
  });
});
