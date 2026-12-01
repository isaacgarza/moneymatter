import { differenceInCalendarDays, parseISO } from 'date-fns';

/** A log-valued asset is stale once its figure is older than this: values drift, and a year is the usual review cycle. */
export const VALUATION_STALE_AFTER_DAYS = 365;

/** Whether the value last stated on `lastValuedOn` (yyyy-MM-dd) is older than the staleness window as of `today`. */
export const isValuationStale = ({
  lastValuedOn,
  today = new Date(),
}: {
  lastValuedOn: string;
  today?: Date;
}): boolean => differenceInCalendarDays(today, parseISO(lastValuedOn)) > VALUATION_STALE_AFTER_DAYS;
