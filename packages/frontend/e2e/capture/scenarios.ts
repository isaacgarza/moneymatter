export type CaptureTheme = 'light' | 'dark';
export type CaptureSidebar = 'open' | 'collapsed';

export interface CaptureScenario {
  name: string;
  route: string;
  width: number;
  theme: CaptureTheme;
  sidebar: CaptureSidebar;
  /** Hold API responses so the loading skeletons are what gets captured. */
  holdApi: boolean;
}

export const DEFAULT_WIDTHS = [1440, 1280, 1024, 768];
export const EXTRA_ROUTE_WIDTH = 1280;
export const EXTRA_ROUTE_NARROW_WIDTH = 768;
export const DASHBOARD_ROUTE = '/dashboard';

const ROUTE_PATTERN = /^\/[a-z0-9/_-]*$/;
const MAX_WIDTH = 3840;
const MIN_WIDTH = 320;
const THEMES: CaptureTheme[] = ['light', 'dark'];

export const parseRoutes = ({ raw }: { raw: string | undefined }): string[] => {
  if (raw === undefined || raw.trim() === '') return [];

  return raw.split(',').map((entry) => {
    const route = entry.trim();
    if (!ROUTE_PATTERN.test(route)) {
      throw new Error(`Refused capture route "${route}": a route is a path such as /accounts (a-z, 0-9, / _ -)`);
    }
    return route;
  });
};

export const parseWidths = ({ raw }: { raw: string | undefined }): number[] => {
  if (raw === undefined || raw.trim() === '') return DEFAULT_WIDTHS;

  return raw.split(',').map((entry) => {
    const text = entry.trim();
    const width = Number(text);
    if (!/^\d+$/.test(text) || width < MIN_WIDTH || width > MAX_WIDTH) {
      throw new Error(`Refused capture width "${text}": a width is a whole number from ${MIN_WIDTH} to ${MAX_WIDTH}`);
    }
    return width;
  });
};

/** Turns `/accounts/list` into `accounts-list`; the dashboard keeps its own name. */
export const routeSlug = ({ route }: { route: string }): string => {
  const slug = route.replace(/^\/+|\/+$/g, '').replace(/\//g, '-');
  return slug === '' ? 'home' : slug;
};

export const buildScenarios = ({ routes, widths }: { routes: string[]; widths: number[] }): CaptureScenario[] => {
  const scenarios: CaptureScenario[] = [];

  for (const width of widths) {
    for (const theme of THEMES) {
      scenarios.push({
        name: `dashboard--${width}--${theme}--open`,
        route: DASHBOARD_ROUTE,
        width,
        theme,
        sidebar: 'open',
        holdApi: false,
      });
    }
  }

  for (const theme of THEMES) {
    scenarios.push({
      name: `dashboard--${EXTRA_ROUTE_WIDTH}--${theme}--collapsed`,
      route: DASHBOARD_ROUTE,
      width: EXTRA_ROUTE_WIDTH,
      theme,
      sidebar: 'collapsed',
      holdApi: false,
    });
  }

  scenarios.push({
    name: `dashboard-loading--${EXTRA_ROUTE_WIDTH}--light--open`,
    route: DASHBOARD_ROUTE,
    width: EXTRA_ROUTE_WIDTH,
    theme: 'light',
    sidebar: 'open',
    holdApi: true,
  });

  for (const route of routes) {
    const slug = routeSlug({ route });
    scenarios.push(
      ...THEMES.map((theme) => ({
        name: `${slug}--${EXTRA_ROUTE_WIDTH}--${theme}--open`,
        route,
        width: EXTRA_ROUTE_WIDTH,
        theme,
        sidebar: 'open' as const,
        holdApi: false,
      })),
      {
        name: `${slug}--${EXTRA_ROUTE_NARROW_WIDTH}--light--open`,
        route,
        width: EXTRA_ROUTE_NARROW_WIDTH,
        theme: 'light' as const,
        sidebar: 'open' as const,
        holdApi: false,
      },
    );
  }

  return scenarios;
};

export const scenariosFromEnv = ({ env }: { env: NodeJS.ProcessEnv }): CaptureScenario[] =>
  buildScenarios({
    routes: parseRoutes({ raw: env.CAPTURE_ROUTES }),
    widths: parseWidths({ raw: env.CAPTURE_WIDTHS }),
  });
