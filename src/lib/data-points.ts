/**
 * Value types for each data point, and how they're stored.
 * `data_points.value` is JSON; these codecs are the only place that reads or writes it.
 */
import { DataPointKey, isDataPointId, type DataPointId } from "./catalog";

/** Money is always integer cents. Dates are YYYY-MM-DD. */
export type DataPointValues = {
	[DataPointKey.BankName]: string;
	/** Last 4 digits only; the full number is never stored. */
	[DataPointKey.AccountNumber]: string;
	[DataPointKey.StatementPeriod]: { start: string; end: string };
	[DataPointKey.StartingBalance]: number;
	[DataPointKey.EndingBalance]: number;
	[DataPointKey.Income]: number;
	[DataPointKey.Expense]: number;
	[DataPointKey.TopMerchant]: { merchant: string; totalSpendCents: number };
};

export type DataPoints = Partial<DataPointValues>;

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isCents = (v: unknown): v is number => Number.isInteger(v);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Validators per key: a stored value that doesn't pass is ignored rather than trusted. */
const VALIDATORS: { [K in DataPointId]: (v: unknown) => v is DataPointValues[K] } = {
	bank_name: (v): v is string => typeof v === "string" && v.length > 0,
	account_number: (v): v is string => typeof v === "string" && /^\d{4}$/.test(v),
	statement_period: (v): v is DataPointValues["statement_period"] => isObject(v) && isDate(v.start) && isDate(v.end),
	starting_balance: isCents,
	ending_balance: isCents,
	income: isCents,
	expense: isCents,
	top_merchant: (v): v is DataPointValues["top_merchant"] =>
		isObject(v) && typeof v.merchant === "string" && isCents(v.totalSpendCents),
};

export type DataPointRow = { submission_id: string; key: string; value: string };

/** Rows → typed object. Unknown keys and malformed values are dropped. */
export function decodeDataPoints(rows: DataPointRow[]): DataPoints {
	const out: Record<string, unknown> = {};
	for (const row of rows) {
		if (!isDataPointId(row.key)) continue;
		let value: unknown;
		try {
			value = JSON.parse(row.value);
		} catch {
			continue;
		}
		if (VALIDATORS[row.key](value)) out[row.key] = value;
	}
	return out as DataPoints;
}

/** Typed object → [key, JSON value] pairs, ready to insert. */
export function encodeDataPoints(points: DataPoints): [DataPointId, string][] {
	return (Object.entries(points) as [DataPointId, unknown][])
		.filter(([, v]) => v !== undefined)
		.map(([k, v]) => [k, JSON.stringify(v)]);
}
