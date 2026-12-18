import { describe, expect, it } from 'vitest';
import { checkEasyboxFit } from '../src/utils/easybox';

describe('Easybox 包装检测', () => {
  it.each([
    [100, 470, 440, 20, 'small'], [440, 100.1, 470, 20, 'medium'],
    [470, 190, 440, 20, 'medium'], [440, 470, 190.1, 20, 'large'],
    [390, 440, 470, 20, 'large'], [390.1, 440, 470, 20, 'oversize'],
    [440.1, 100, 470, 20, 'oversize'], [440, 100, 470.1, 20, 'oversize'],
    [300, 400, 100, 20.001, 'oversize'], [null, null, null, 21, 'oversize'],
    [null, 450, 470, null, 'oversize'], [null, 440, 470, 20, 'incomplete'],
    [100, 440, 470, null, 'incomplete'], [100, 440, 470, 0, 'incomplete'],
    [100, 440, NaN, 10, 'incomplete'], [0, 400, 100, 20, 'incomplete'],
  ] as const)('检测包装尺寸 %s × %s × %s mm、重量 %s kg', (length, width, height, weight, expected) => {
    expect(checkEasyboxFit(length, width, height, weight)).toBe(expected);
  });
});
