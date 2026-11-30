import { getYearTickStep } from './year-tick-step';

describe('getYearTickStep', () => {
  it('labels every year while they fit', () => {
    expect(getYearTickStep({ spanYears: 5, innerWidth: 600 })).toBe(1);
  });

  it('thins the labels of a long loan on a chart too narrow for every year', () => {
    // 22 years in 860px (the chart in the report): 13 labels fit, so every 2nd year.
    expect(getYearTickStep({ spanYears: 22, innerWidth: 860 })).toBe(2);
    // 30 years in 330px: 5 labels fit, so every 10th year.
    expect(getYearTickStep({ spanYears: 30, innerWidth: 330 })).toBe(10);
  });

  it('never returns a step that leaves labels closer than the minimum', () => {
    for (const spanYears of [1, 3, 7, 15, 22, 30, 40]) {
      for (const innerWidth of [200, 330, 500, 860, 1200]) {
        const step = getYearTickStep({ spanYears, innerWidth });
        const labels = Math.floor(spanYears / step) + 1;
        const spacing = innerWidth / Math.max(labels - 1, 1);
        expect(labels === 1 || spacing >= 64).toBe(true);
      }
    }
  });

  it('handles a span shorter than a year and a zero width', () => {
    expect(getYearTickStep({ spanYears: 0, innerWidth: 400 })).toBe(1);
    expect(getYearTickStep({ spanYears: 10, innerWidth: 0 })).toBe(10);
  });
});
