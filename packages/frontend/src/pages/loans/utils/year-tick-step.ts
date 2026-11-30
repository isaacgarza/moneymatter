// A "2049" label at chart font size is about 30px wide; this leaves a clear gap on each side.
const MIN_PX_PER_YEAR_LABEL = 64;
const NICE_STEPS = [1, 2, 5, 10, 20, 25, 50];

/**
 * Years between x-axis labels so labels never touch: the smallest round step whose labels each
 * get at least `MIN_PX_PER_YEAR_LABEL` of the plot width. A 30-year mortgage on a narrow chart
 * gets every 5th year; a 2-year loan on a wide one gets every year.
 */
export const getYearTickStep = ({ spanYears, innerWidth }: { spanYears: number; innerWidth: number }): number => {
  const maxLabels = Math.max(1, Math.floor(innerWidth / MIN_PX_PER_YEAR_LABEL));
  const neededStep = Math.ceil(Math.max(spanYears, 1) / maxLabels);
  return NICE_STEPS.find((step) => step >= neededStep) ?? NICE_STEPS.at(-1)!;
};
