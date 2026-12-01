import type { Variant } from '@/components/lib/ui/status-badge';
import {
  BANK_HISTORY_ACCOUNT_STATE,
  BANK_HISTORY_STATE,
  BANK_HISTORY_EVENT_KIND,
  type BankHistoryAccountStatus,
  type BankHistoryEvent,
  type BankHistoryStatus,
} from '@bt/shared/types';

export const HISTORY_BADGE_VARIANT: Record<BANK_HISTORY_STATE, Variant> = {
  [BANK_HISTORY_STATE.pending]: 'neutral',
  [BANK_HISTORY_STATE.running]: 'info',
  [BANK_HISTORY_STATE.cooldown]: 'warning',
  [BANK_HISTORY_STATE.attention]: 'destructive',
  [BANK_HISTORY_STATE.complete]: 'success',
};

/**
 * What a row tells the user. A loaded account splits three ways on what the bank sent, so "loaded"
 * never reads as success when the bank answered with nothing. The values are the i18n key suffixes.
 */
export enum HISTORY_ACCOUNT_OUTCOME {
  pending = 'pending',
  loading = 'loading',
  failed = 'failed',
  /** The bank sent transactions and some were new. */
  imported = 'imported',
  /** The bank sent transactions and every one was stored already. */
  alreadyImported = 'alreadyImported',
  /** The requests succeeded and the bank sent no posted transactions. */
  nothingReceived = 'nothingReceived',
}

export const HISTORY_ACCOUNT_BADGE_VARIANT: Record<HISTORY_ACCOUNT_OUTCOME, Variant> = {
  [HISTORY_ACCOUNT_OUTCOME.pending]: 'neutral',
  [HISTORY_ACCOUNT_OUTCOME.loading]: 'info',
  [HISTORY_ACCOUNT_OUTCOME.failed]: 'destructive',
  [HISTORY_ACCOUNT_OUTCOME.imported]: 'success',
  [HISTORY_ACCOUNT_OUTCOME.alreadyImported]: 'success',
  [HISTORY_ACCOUNT_OUTCOME.nothingReceived]: 'warning',
};

export const historyAccountOutcome = ({
  row,
}: {
  row: Pick<BankHistoryAccountStatus, 'state' | 'rowsLoaded' | 'rowsFetched'>;
}): HISTORY_ACCOUNT_OUTCOME => {
  switch (row.state) {
    case BANK_HISTORY_ACCOUNT_STATE.pending:
      return HISTORY_ACCOUNT_OUTCOME.pending;
    case BANK_HISTORY_ACCOUNT_STATE.loading:
      return HISTORY_ACCOUNT_OUTCOME.loading;
    case BANK_HISTORY_ACCOUNT_STATE.failed:
      return HISTORY_ACCOUNT_OUTCOME.failed;
    case BANK_HISTORY_ACCOUNT_STATE.loaded:
      // Stored rows prove the bank sent something even when the sent count was not recorded.
      if (row.rowsLoaded > 0) return HISTORY_ACCOUNT_OUTCOME.imported;
      return row.rowsFetched === 0 ? HISTORY_ACCOUNT_OUTCOME.nothingReceived : HISTORY_ACCOUNT_OUTCOME.alreadyImported;
  }
};

export interface HistoryAccountRow extends BankHistoryAccountStatus {
  name: string;
  outcome: HISTORY_ACCOUNT_OUTCOME;
  /** False for an account the load has not requested a window for yet. */
  started: boolean;
}

/**
 * One row per account of the connection, in the connection's order. An account the load has not
 * touched yet is pending, so a half-started load never shows fewer accounts than the connection has.
 */
export const buildHistoryAccountRows = ({
  history,
  accounts,
}: {
  history: BankHistoryStatus;
  accounts: { id: string; name: string }[];
}): HistoryAccountRow[] => {
  const progressById = new Map(history.accounts.map((progress) => [progress.accountId, progress]));
  return accounts.map(({ id, name }) => {
    const progress = progressById.get(id);
    const row = {
      accountId: id,
      name,
      started: !!progress,
      state: progress?.state ?? BANK_HISTORY_ACCOUNT_STATE.pending,
      loadedFrom: progress?.loadedFrom ?? null,
      rowsLoaded: progress?.rowsLoaded ?? 0,
      rowsFetched: progress?.rowsFetched ?? 0,
      oldestPosted: progress?.oldestPosted ?? null,
      bridgeNotice: progress?.bridgeNotice ?? null,
      lastError: progress?.lastError ?? null,
    };
    return { ...row, outcome: historyAccountOutcome({ row }) };
  });
};

/** Whole percent of windows loaded, 0 until the first step has counted them. */
export const historyProgressPercent = ({ history }: { history: BankHistoryStatus }): number => {
  if (history.windowsTotal <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((history.windowsDone / history.windowsTotal) * 100)));
};

/**
 * Whether the page-top strip is shown: while the load is in flight or stuck. A finished or
 * switched-off load shows nothing there, only the state in the Manage menu.
 */
export const isHistoryStripVisible = ({ history }: { history: BankHistoryStatus | null | undefined }): boolean =>
  isHistoryLoading({ history }) || history?.state === BANK_HISTORY_STATE.attention;

/** Whether more loading is expected, so the page keeps refreshing the progress. */
export const isHistoryLoading = ({ history }: { history: BankHistoryStatus | null | undefined }): boolean =>
  !!history &&
  (history.state === BANK_HISTORY_STATE.pending ||
    history.state === BANK_HISTORY_STATE.running ||
    history.state === BANK_HISTORY_STATE.cooldown);

export interface HistoryMessage {
  /** Key under `pages.integrations.details.history`. */
  key: string;
  params: Record<string, string | number>;
}

const ACCOUNT_COUNTS_KEY: Partial<Record<HISTORY_ACCOUNT_OUTCOME, string>> = {
  [HISTORY_ACCOUNT_OUTCOME.imported]: 'accountCounts.imported',
  [HISTORY_ACCOUNT_OUTCOME.alreadyImported]: 'accountCounts.alreadyImported',
  [HISTORY_ACCOUNT_OUTCOME.nothingReceived]: 'accountCounts.nothingReceived',
};

/**
 * The pieces of an account's detail line, joined by the caller. The sent count is only shown when it
 * covers the stored rows: a count below them was not recorded for every window (progress stored
 * before the sent count existed, or a window retried for another account), so only the new rows show.
 */
export const historyAccountDetailParts = ({
  row,
  formatDay,
}: {
  row: HistoryAccountRow;
  formatDay: (day: string) => string;
}): HistoryMessage[] => {
  if (!row.started || !row.loadedFrom) return [{ key: 'accountNotStarted', params: {} }];

  const parts: HistoryMessage[] = [{ key: 'accountReach', params: { date: formatDay(row.loadedFrom) } }];
  const countsKey = ACCOUNT_COUNTS_KEY[row.outcome];
  if (countsKey) {
    const sentCountKnown = row.rowsFetched >= row.rowsLoaded;
    parts.push({
      key: sentCountKnown ? countsKey : 'accountCounts.importedWithoutSent',
      params: { rowsLoaded: row.rowsLoaded, rowsFetched: row.rowsFetched },
    });
  }
  if (row.oldestPosted) parts.push({ key: 'accountOldest', params: { date: formatDay(row.oldestPosted) } });
  return parts;
};

/**
 * What a history event says. A loaded window recorded before the sent count existed has `fetched`
 * null and keeps the count-only wording.
 */
export const historyEventMessage = ({
  event,
  formatDay,
}: {
  event: BankHistoryEvent;
  formatDay: (day: string) => string;
}): HistoryMessage => {
  const params = {
    from: event.windowFrom ? formatDay(event.windowFrom) : '',
    to: event.windowTo ? formatDay(event.windowTo) : '',
    count: event.rows ?? 0,
    fetched: event.fetched ?? 0,
    message: event.message ?? '',
  };
  if (event.kind !== BANK_HISTORY_EVENT_KIND.windowLoaded || event.fetched === null) {
    return { key: `event.${event.kind}`, params };
  }
  return { key: event.message ? 'event.windowLoadedWithNotice' : 'event.windowLoadedFetched', params };
};
