import {
  BANK_HISTORY_ACCOUNT_STATE,
  BANK_HISTORY_EVENT_KIND,
  BANK_HISTORY_STATE,
  type BankHistoryAccountStatus,
  type BankHistoryEvent,
  type BankHistoryStatus,
} from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import {
  HISTORY_ACCOUNT_OUTCOME,
  buildHistoryAccountRows,
  historyAccountDetailParts,
  historyAccountOutcome,
  historyEventMessage,
  historyProgressPercent,
  isHistoryLoading,
  isHistoryStripVisible,
} from './history-status-view';

const status = (overrides: Partial<BankHistoryStatus> = {}): BankHistoryStatus => ({
  startDate: '2025-01-01',
  state: BANK_HISTORY_STATE.running,
  windowsDone: 0,
  windowsTotal: 0,
  nextRunAt: null,
  lastError: null,
  accounts: [],
  events: [],
  ...overrides,
});

describe('buildHistoryAccountRows', () => {
  const accounts = [
    { id: 'a1', name: 'Checking' },
    { id: 'a2', name: 'Savings' },
  ];

  it('lists every account of the connection, in its order, even before the load has touched them', () => {
    const rows = buildHistoryAccountRows({ history: status(), accounts });

    expect(rows.map((row) => [row.name, row.state, row.started])).toEqual([
      ['Checking', BANK_HISTORY_ACCOUNT_STATE.pending, false],
      ['Savings', BANK_HISTORY_ACCOUNT_STATE.pending, false],
    ]);
  });

  it('joins the progress of each account by id, not by position', () => {
    const rows = buildHistoryAccountRows({
      history: status({
        accounts: [
          {
            accountId: 'a2',
            state: BANK_HISTORY_ACCOUNT_STATE.failed,
            loadedFrom: null,
            rowsLoaded: 0,
            rowsFetched: 0,
            oldestPosted: null,
            bridgeNotice: null,
            lastError: 'down',
          },
          {
            accountId: 'a1',
            state: BANK_HISTORY_ACCOUNT_STATE.loaded,
            loadedFrom: '2025-01-01',
            rowsLoaded: 12,
            rowsFetched: 12,
            oldestPosted: null,
            bridgeNotice: null,
            lastError: null,
          },
        ],
      }),
      accounts,
    });

    expect(rows).toMatchObject([
      { name: 'Checking', state: BANK_HISTORY_ACCOUNT_STATE.loaded, loadedFrom: '2025-01-01', rowsLoaded: 12 },
      { name: 'Savings', state: BANK_HISTORY_ACCOUNT_STATE.failed, lastError: 'down', started: true },
    ]);
  });

  it('ignores progress for an account the connection no longer has', () => {
    const rows = buildHistoryAccountRows({
      history: status({
        accounts: [
          {
            accountId: 'gone',
            state: BANK_HISTORY_ACCOUNT_STATE.loaded,
            loadedFrom: '2025-01-01',
            rowsLoaded: 1,
            rowsFetched: 1,
            oldestPosted: null,
            bridgeNotice: null,
            lastError: null,
          },
        ],
      }),
      accounts,
    });

    expect(rows.map((row) => row.accountId)).toEqual(['a1', 'a2']);
  });
});

describe('historyAccountOutcome', () => {
  const outcome = ({
    state,
    rowsLoaded = 0,
    rowsFetched = 0,
  }: {
    state: BANK_HISTORY_ACCOUNT_STATE;
    rowsLoaded?: number;
    rowsFetched?: number;
  }) => historyAccountOutcome({ row: { state, rowsLoaded, rowsFetched } });

  it('passes the states that are not loaded through', () => {
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.pending })).toBe(HISTORY_ACCOUNT_OUTCOME.pending);
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.loading })).toBe(HISTORY_ACCOUNT_OUTCOME.loading);
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.failed, rowsLoaded: 5, rowsFetched: 5 })).toBe(
      HISTORY_ACCOUNT_OUTCOME.failed,
    );
  });

  it('is imported when some of what the bank sent was new', () => {
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.loaded, rowsLoaded: 3, rowsFetched: 10 })).toBe(
      HISTORY_ACCOUNT_OUTCOME.imported,
    );
  });

  it('is already imported when the bank sent rows and none were new', () => {
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.loaded, rowsFetched: 4 })).toBe(
      HISTORY_ACCOUNT_OUTCOME.alreadyImported,
    );
  });

  it('is nothing received when the bank sent no rows', () => {
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.loaded })).toBe(HISTORY_ACCOUNT_OUTCOME.nothingReceived);
  });

  it('reads stored rows as imported when the sent count was not recorded', () => {
    expect(outcome({ state: BANK_HISTORY_ACCOUNT_STATE.loaded, rowsLoaded: 7 })).toBe(HISTORY_ACCOUNT_OUTCOME.imported);
  });
});

describe('historyAccountDetailParts', () => {
  const formatDay = (day: string) => `day:${day}`;
  const detail = (progress: Partial<BankHistoryAccountStatus>) => {
    const [row] = buildHistoryAccountRows({
      history: status({
        accounts: [
          {
            accountId: 'a1',
            state: BANK_HISTORY_ACCOUNT_STATE.loaded,
            loadedFrom: '2025-06-08',
            rowsLoaded: 0,
            rowsFetched: 0,
            oldestPosted: null,
            bridgeNotice: null,
            lastError: null,
            ...progress,
          },
        ],
      }),
      accounts: [{ id: 'a1', name: 'Checking' }],
    });
    return historyAccountDetailParts({ row: row!, formatDay }).map(({ key }) => key);
  };

  it('says the account has not started before its first window', () => {
    const [row] = buildHistoryAccountRows({ history: status(), accounts: [{ id: 'a1', name: 'Checking' }] });
    expect(historyAccountDetailParts({ row: row!, formatDay })).toEqual([{ key: 'accountNotStarted', params: {} }]);
  });

  it('shows reach, new of sent, and the oldest day the bank sent', () => {
    expect(detail({ rowsLoaded: 3, rowsFetched: 10, oldestPosted: '2025-06-10' })).toEqual([
      'accountReach',
      'accountCounts.imported',
      'accountOldest',
    ]);
  });

  it('shows the count for each outcome without an oldest day when the bank sent none', () => {
    expect(detail({ rowsFetched: 4 })).toEqual(['accountReach', 'accountCounts.alreadyImported']);
    expect(detail({})).toEqual(['accountReach', 'accountCounts.nothingReceived']);
  });

  it('shows only the new rows when the sent count is below them', () => {
    expect(detail({ rowsLoaded: 7, rowsFetched: 2 })).toEqual(['accountReach', 'accountCounts.importedWithoutSent']);
  });
});

describe('historyEventMessage', () => {
  const formatDay = (day: string) => `day:${day}`;
  const event = (overrides: Partial<BankHistoryEvent> = {}): BankHistoryEvent => ({
    at: '2025-07-01T00:00:00.000Z',
    kind: BANK_HISTORY_EVENT_KIND.windowLoaded,
    windowFrom: '2025-06-01',
    windowTo: '2025-06-30',
    rows: 2,
    fetched: 5,
    failedAccountIds: [],
    message: null,
    ...overrides,
  });

  it('keeps the count-only wording for a loaded window recorded without a sent count', () => {
    expect(historyEventMessage({ event: event({ fetched: null }), formatDay }).key).toBe('event.windowLoaded');
  });

  it('reports the sent count, including zero', () => {
    const message = historyEventMessage({ event: event({ rows: 0, fetched: 0 }), formatDay });

    expect(message.key).toBe('event.windowLoadedFetched');
    expect(message.params).toMatchObject({ count: 0, fetched: 0, from: 'day:2025-06-01', to: 'day:2025-06-30' });
  });

  it('adds the bridge notice when the window carried one', () => {
    expect(historyEventMessage({ event: event({ message: 'act.missingdata: x' }), formatDay }).key).toBe(
      'event.windowLoadedWithNotice',
    );
  });

  it('leaves other event kinds on their own wording', () => {
    expect(
      historyEventMessage({ event: event({ kind: BANK_HISTORY_EVENT_KIND.windowFailed, message: 'down' }), formatDay })
        .key,
    ).toBe('event.windowFailed');
  });
});

describe('historyProgressPercent', () => {
  it('is zero before the windows have been counted', () => {
    expect(historyProgressPercent({ history: status() })).toBe(0);
  });

  it('rounds the share of windows loaded', () => {
    expect(historyProgressPercent({ history: status({ windowsDone: 1, windowsTotal: 3 }) })).toBe(33);
    expect(historyProgressPercent({ history: status({ windowsDone: 2, windowsTotal: 3 }) })).toBe(67);
    expect(historyProgressPercent({ history: status({ windowsDone: 3, windowsTotal: 3 }) })).toBe(100);
  });

  it('never leaves the 0 to 100 range', () => {
    expect(historyProgressPercent({ history: status({ windowsDone: 5, windowsTotal: 3 }) })).toBe(100);
    expect(historyProgressPercent({ history: status({ windowsDone: -1, windowsTotal: 3 }) })).toBe(0);
  });
});

describe('isHistoryStripVisible', () => {
  it('shows while loading is pending, running, paused or needs attention', () => {
    for (const state of [
      BANK_HISTORY_STATE.pending,
      BANK_HISTORY_STATE.running,
      BANK_HISTORY_STATE.cooldown,
      BANK_HISTORY_STATE.attention,
    ]) {
      expect(isHistoryStripVisible({ history: status({ state }) })).toBe(true);
    }
  });

  it('is hidden once complete or when no history is set up', () => {
    expect(isHistoryStripVisible({ history: status({ state: BANK_HISTORY_STATE.complete }) })).toBe(false);
    expect(isHistoryStripVisible({ history: null })).toBe(false);
    expect(isHistoryStripVisible({ history: undefined })).toBe(false);
  });
});

describe('isHistoryLoading', () => {
  it('keeps refreshing while loading is pending, running or paused', () => {
    for (const state of [BANK_HISTORY_STATE.pending, BANK_HISTORY_STATE.running, BANK_HISTORY_STATE.cooldown]) {
      expect(isHistoryLoading({ history: status({ state }) })).toBe(true);
    }
  });

  it('stops once complete, needing attention, or switched off', () => {
    expect(isHistoryLoading({ history: status({ state: BANK_HISTORY_STATE.complete }) })).toBe(false);
    expect(isHistoryLoading({ history: status({ state: BANK_HISTORY_STATE.attention }) })).toBe(false);
    expect(isHistoryLoading({ history: null })).toBe(false);
    expect(isHistoryLoading({ history: undefined })).toBe(false);
  });
});
