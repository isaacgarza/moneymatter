import { pickNetWorthSeriesGranularity } from '@bt/shared/types';
import { getBalanceHistoryReport } from '@services/stats/reports/balance-history.report';
import { getNetWorthHistoryReport } from '@services/stats/reports/net-worth-history.report';
import { z } from 'zod';

import { defineTool } from '../define-tool';

/** The `yyyy-MM-dd` part of an ISO 8601 timestamp: the net-worth report takes calendar days. */
const toCalendarDay = ({ iso }: { iso: string }) => iso.slice(0, 10);

export const getBalanceHistoryTool = defineTool({
  name: 'get_balance_history',
  toolset: 'core',
  access: 'read',
  description:
    'Get account balance over time. If accountId is provided, returns balance history for that specific account. Otherwise this is get_net_worth_history at the finest spacing the range allows (daily, then weekly, then monthly for long ranges): points with assets by kind, liabilities by kind and the net worth.',
  input: {
    startDate: z.string().optional().describe('Start date (ISO 8601). Default: 30 days ago'),
    endDate: z.string().optional().describe('End date (ISO 8601). Default: today'),
    accountId: z.uuid().optional().describe('Specific account ID. Omit for the net worth across all accounts.'),
  },
  run: async ({ userId, args }) => {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const from = args.startDate ?? thirtyDaysAgo.toISOString();
    const to = args.endDate ?? now.toISOString();

    if (args.accountId) {
      return getBalanceHistoryReport({ userId, accountId: args.accountId, from, to });
    }

    const fromDay = toCalendarDay({ iso: from });
    const toDay = toCalendarDay({ iso: to });

    return getNetWorthHistoryReport({
      userId,
      from: fromDay,
      to: toDay,
      granularity: pickNetWorthSeriesGranularity({ from: fromDay, to: toDay }),
    });
  },
});
