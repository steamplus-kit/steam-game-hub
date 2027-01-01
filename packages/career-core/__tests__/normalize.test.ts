/**
 * 金额归一化回归测试
 * 重点覆盖负号位于货币符号之后（退款变消费）的场景
 */

import { describe, it, expect } from 'vitest';
import { normalizeAmount } from '../src/normalize.js';

describe('normalizeAmount', () => {
  it('解析普通金额与千分位', () => {
    expect(normalizeAmount('¥32.80')).toBe(32.8);
    expect(normalizeAmount('1,234.56')).toBe(1234.56);
    expect(normalizeAmount(42)).toBe(42);
    expect(normalizeAmount('')).toBe(0);
  });

  it('识别前导负号', () => {
    expect(normalizeAmount('-32.80')).toBe(-32.8);
    expect(normalizeAmount('-¥32.80')).toBe(-32.8);
  });

  it('识别货币符号后的负号（¥-32.80 必须为负数）', () => {
    expect(normalizeAmount('¥-32.80')).toBe(-32.8);
    expect(normalizeAmount('$ -12.00')).toBe(-12);
    expect(normalizeAmount('€−7.50')).toBe(-7.5);
  });

  it('无法解析时返回 0', () => {
    expect(normalizeAmount('暂无')).toBe(0);
    expect(normalizeAmount(null)).toBe(0);
  });
});
