import type { WidgetSize } from '@/components/widgets/widget-registry';

/**
 * Minimum measured width of the dashboard container for two and three columns. Each column stays
 * near 300px or wider; below the first threshold widgets stack in a single column.
 */
export const TWO_COLUMNS_MIN_WIDTH_PX = 620;
export const THREE_COLUMNS_MIN_WIDTH_PX = 960;

/**
 * Column count for the measured width of the dashboard container. The container sits next to a
 * resizable sidebar, so the browser width says nothing about the room the widgets have.
 */
export const getColumnCount = ({ width }: { width: number }): 1 | 2 | 3 => {
  if (width >= THREE_COLUMNS_MIN_WIDTH_PX) return 3;
  if (width >= TWO_COLUMNS_MIN_WIDTH_PX) return 2;
  return 1;
};

/** A widget never spans more columns than the grid has; the stored span is left untouched. */
export const clampColSpan = ({ colSpan, columns }: { colSpan: number; columns: number }): number =>
  Math.min(Math.max(colSpan, 1), columns);

/** Size presets that fit the current column count, so a wide preset reappears when there is room. */
export const getFittingSizes = ({ sizes, columns }: { sizes: WidgetSize[]; columns: number }): WidgetSize[] =>
  sizes.filter((size) => size.colSpan <= columns);
