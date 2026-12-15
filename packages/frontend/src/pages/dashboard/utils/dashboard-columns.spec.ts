import type { WidgetSize } from '@/components/widgets/widget-registry';
import { describe, expect, it } from 'vitest';

import { clampColSpan, getColumnCount, getFittingSizes } from './dashboard-columns';

describe('getColumnCount', () => {
  it.each([
    [0, 1],
    [419, 1],
    [619, 1],
    [620, 2],
    [676, 2],
    [932, 2],
    [959, 2],
    [960, 3],
    [1168, 3],
  ])('measured width %ipx gives %i column(s)', (width, expected) => {
    expect(getColumnCount({ width })).toBe(expected);
  });
});

describe('clampColSpan', () => {
  it('clamps a 3-column widget to a 2-column grid', () => {
    expect(clampColSpan({ colSpan: 3, columns: 2 })).toBe(2);
  });

  it('clamps a 2-column widget to a 1-column grid', () => {
    expect(clampColSpan({ colSpan: 2, columns: 1 })).toBe(1);
  });

  it('keeps a span that fits', () => {
    expect(clampColSpan({ colSpan: 2, columns: 3 })).toBe(2);
  });
});

describe('getFittingSizes', () => {
  const sizes: WidgetSize[] = [
    { colSpan: 1, rowSpan: 1, label: '1×1' },
    { colSpan: 2, rowSpan: 1, label: '2×1' },
    { colSpan: 3, rowSpan: 1, label: '3×1' },
  ];

  it('hides presets wider than the grid', () => {
    expect(getFittingSizes({ sizes, columns: 2 }).map((s) => s.label)).toEqual(['1×1', '2×1']);
  });

  it('brings wide presets back when the grid widens', () => {
    expect(getFittingSizes({ sizes, columns: 3 }).map((s) => s.label)).toEqual(['1×1', '2×1', '3×1']);
  });

  it('keeps only single-column presets in a one-column grid', () => {
    expect(getFittingSizes({ sizes, columns: 1 }).map((s) => s.label)).toEqual(['1×1']);
  });
});
