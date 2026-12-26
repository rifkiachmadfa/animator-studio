import { describe, expect, it } from 'vitest';
import { formatTime } from '../src/preview/format.js';

describe('formatTime', () => {
  it.each([[0, '0:00.00'], [149 / 30, '0:04.96'], [15, '0:15.00'], [61.5, '1:01.50']])('%s s', (seconds, text) => {
    expect(formatTime(seconds)).toBe(text);
  });
});
