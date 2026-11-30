/**
 * Frozen seed of `settings.netWorth` from the dashboard widgets' own toggles, for migration
 * `20261129000000-seed-net-worth-filter`. Do not edit, and do not import live code here.
 *
 * The net-worth widget stored `includeVentures`, `includeVehicles` and `includeLoans`; the
 * balance-trend widget stored the same three as `include*InTotal`. When both widgets carry a value
 * for a component the net-worth widget's wins, because it is the widget named for the number.
 */
const NET_WORTH_WIDGET_ID = 'net-worth';
const BALANCE_TREND_WIDGET_ID = 'balance-trend';

const COMPONENTS = [
  { target: 'includeVentures', netWorthKey: 'includeVentures', balanceTrendKey: 'includeVenturesInTotal' },
  { target: 'includeVehicles', netWorthKey: 'includeVehicles', balanceTrendKey: 'includeVehiclesInTotal' },
  { target: 'includeLoans', netWorthKey: 'includeLoans', balanceTrendKey: 'includeLoansInTotal' },
] as const;

type WidgetConfig = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const configOf = ({ settings, widgetId }: { settings: unknown; widgetId: string }): WidgetConfig | undefined => {
  if (!isRecord(settings) || !isRecord(settings.dashboard)) return undefined;
  const widgets = settings.dashboard.widgets;
  if (!Array.isArray(widgets)) return undefined;
  const widget = widgets.find((entry) => isRecord(entry) && entry.widgetId === widgetId);
  return isRecord(widget) && isRecord(widget.config) ? widget.config : undefined;
};

/**
 * The `netWorth` filter a user's saved widget toggles amount to, or `null` when they saved none
 * (or already have a `netWorth` key), in which case the row is left alone.
 */
export const seedNetWorthFilter = ({ settings }: { settings: unknown }): Record<string, boolean> | null => {
  if (isRecord(settings) && 'netWorth' in settings) return null;

  const netWorthConfig = configOf({ settings, widgetId: NET_WORTH_WIDGET_ID });
  const balanceTrendConfig = configOf({ settings, widgetId: BALANCE_TREND_WIDGET_ID });

  const filter: Record<string, boolean> = {};
  for (const { target, netWorthKey, balanceTrendKey } of COMPONENTS) {
    const fromNetWorth = netWorthConfig?.[netWorthKey];
    const fromBalanceTrend = balanceTrendConfig?.[balanceTrendKey];
    const value = typeof fromNetWorth === 'boolean' ? fromNetWorth : fromBalanceTrend;
    if (typeof value === 'boolean') filter[target] = value;
  }

  return Object.keys(filter).length ? filter : null;
};
