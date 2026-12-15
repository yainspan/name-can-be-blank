/**
 * Prompt, JSON schema and output validation for statement extraction.
 * The model returns header values plus every transaction; transactions are only
 * held in memory and reduced here to income, expense and the top merchant.
 */
import { DataPointKey, type DataPointId } from "./catalog";
import type { DataPoints } from "./data-points";

const SCHEMA = {
	type: "object",
	properties: {
		is_bank_statement: { type: "boolean" },
		failure_reason: { type: ["string", "null"], description: "Why the data could not be extracted; null on success." },
		bank_name: { type: ["string", "null"] },
		account_number: { type: ["string", "null"], description: "As printed, including any masking" },
		period_start: { type: ["string", "null"], description: "YYYY-MM-DD" },
		period_end: { type: ["string", "null"], description: "YYYY-MM-DD" },
		starting_balance: { type: ["number", "null"] },
		ending_balance: { type: ["number", "null"] },
		transactions: {
			type: "array",
			items: {
				type: "object",
				properties: {
					date: { type: "string", description: "YYYY-MM-DD" },
					merchant: { type: "string" },
					amount: { type: "number", description: "Absolute value, always positive" },
					direction: { type: "string", enum: ["debit", "credit"] },
				},
				required: ["date", "merchant", "amount", "direction"],
			},
		},
	},
	required: [
		"is_bank_statement",
		"failure_reason",
		"bank_name",
		"account_number",
		"period_start",
		"period_end",
		"starting_balance",
		"ending_balance",
		"transactions",
	],
};

export function buildSchema() {
	return SCHEMA;
}

export function buildMessages(document: string, truncated: boolean) {
	const system = [
		"You extract structured data from bank account statements. Reply with JSON only, matching the schema.",
		"Rules:",
		'- bank_name: the issuing bank\'s common name (e.g. "Chase", not "JPMorgan Chase Bank, N.A.").',
		'- account_number: the account number exactly as printed (it may be partly masked, e.g. "XXXX1234"); null if none is shown.',
		"- period_start / period_end: the statement period as YYYY-MM-DD.",
		"- starting_balance / ending_balance: the opening and closing balances as plain numbers (no currency symbols or commas; negative if overdrawn).",
		"- transactions: every transaction listed, including deposits, purchases, withdrawals, transfers and fees. " +
			'merchant is a clean, human-readable merchant or counterparty name (e.g. "Amazon" for "AMZN Mktp US*2K3"), consistent across rows for the same merchant. ' +
			"amount is always positive; direction is debit for money out and credit for money in.",
		"- Never invent values. If the document is not a bank statement, set is_bank_statement to false. If a required value cannot be found, set it to null and explain in failure_reason.",
	].join("\n");
	const user =
		(truncated ? "Note: the document was truncated to fit; extract what is present.\n\n" : "") +
		"Statement document (converted to Markdown):\n\n" +
		document;
	return [
		{ role: "system", content: system },
		{ role: "user", content: user },
	];
}

export class ExtractionError extends Error {}

type Transaction = { merchant: string; amountCents: number; direction: "debit" | "credit" };

/** Validates the model's reply and returns the requested data points. */
export function parseExtraction(raw: unknown, requested: DataPointId[]): DataPoints {
	const data = coerceObject(raw);

	if (data.is_bank_statement === false) {
		throw new ExtractionError(`The document does not look like a bank statement.${reason(data)}`);
	}

	const missing: string[] = [];
	const bankName = str(data.bank_name);
	const accountLast4 = lastFourDigits(data.account_number);
	const periodStart = date(data.period_start);
	const periodEnd = date(data.period_end);
	const starting = num(data.starting_balance);
	const ending = num(data.ending_balance);
	if (!bankName) missing.push("bank name");
	if (!periodStart) missing.push("period start");
	if (!periodEnd) missing.push("period end");
	if (starting === null) missing.push("starting balance");
	if (ending === null) missing.push("ending balance");
	if (!Array.isArray(data.transactions)) missing.push("transactions");
	if (missing.length) throw new ExtractionError(`Could not extract: ${missing.join(", ")}.${reason(data)}`);

	const transactions = parseTransactions(data.transactions as unknown[]);
	const income = sum(transactions.filter((t) => t.direction === "credit"));
	const expense = sum(transactions.filter((t) => t.direction === "debit"));
	const topMerchant = highestSpendMerchant(transactions);

	const all: DataPoints = {
		[DataPointKey.BankName]: bankName!,
		...(accountLast4 && { [DataPointKey.AccountNumber]: accountLast4 }),
		[DataPointKey.StatementPeriod]: { start: periodStart!, end: periodEnd! },
		[DataPointKey.StartingBalance]: toCents(starting!),
		[DataPointKey.EndingBalance]: toCents(ending!),
		[DataPointKey.Income]: income,
		[DataPointKey.Expense]: expense,
		...(topMerchant && { [DataPointKey.TopMerchant]: topMerchant }),
	};
	return Object.fromEntries(Object.entries(all).filter(([k]) => requested.includes(k as DataPointId))) as DataPoints;
}

/**
 * Whether the balances reconcile with the transactions (start + income − expense = end).
 * A mismatch usually means the model missed or misread transactions.
 */
export function reconciles(points: DataPoints): boolean {
	const { starting_balance: s, ending_balance: e, income: i, expense: x } = points;
	if (s === undefined || e === undefined || i === undefined || x === undefined) return true;
	return Math.abs(s + i - x - e) <= 1;
}

/** Merchant with the most money out across all debits (purchases, withdrawals, transfers alike). */
export function highestSpendMerchant(transactions: Transaction[]) {
	const totals = new Map<string, { merchant: string; totalSpendCents: number }>();
	for (const t of transactions) {
		if (t.direction !== "debit") continue;
		const key = t.merchant.toLowerCase().replace(/[^a-z0-9]/g, "");
		if (!key) continue;
		const entry = totals.get(key) ?? { merchant: t.merchant, totalSpendCents: 0 };
		entry.totalSpendCents += t.amountCents;
		totals.set(key, entry);
	}
	let top: { merchant: string; totalSpendCents: number } | null = null;
	for (const e of totals.values()) if (e.totalSpendCents > 0 && (!top || e.totalSpendCents > top.totalSpendCents)) top = e;
	return top;
}

function parseTransactions(items: unknown[]): Transaction[] {
	const out: Transaction[] = [];
	for (const t of items) {
		if (!t || typeof t !== "object") continue;
		const tx = t as Record<string, unknown>;
		const amount = num(tx.amount);
		if (amount === null || (tx.direction !== "debit" && tx.direction !== "credit")) continue;
		out.push({ merchant: str(tx.merchant) ?? "", amountCents: toCents(Math.abs(amount)), direction: tx.direction });
	}
	return out;
}

/** Keeps only the last 4 digits of an account number; null if fewer than 4 digits are visible. */
export function lastFourDigits(v: unknown): string | null {
	const digits = typeof v === "string" ? v.replace(/\D/g, "") : typeof v === "number" ? String(Math.trunc(v)) : "";
	return digits.length >= 4 ? digits.slice(-4) : null;
}

const sum = (txs: Transaction[]) => txs.reduce((total, t) => total + t.amountCents, 0);

function coerceObject(raw: unknown): Record<string, unknown> {
	let v = raw;
	if (typeof v === "string") {
		const text = v.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
		try {
			v = JSON.parse(text);
		} catch {
			throw new ExtractionError("The model did not return valid JSON.");
		}
	}
	if (!v || typeof v !== "object" || Array.isArray(v)) throw new ExtractionError("The model returned an unexpected shape.");
	return v as Record<string, unknown>;
}

function reason(data: Record<string, unknown>) {
	const r = str(data.failure_reason);
	return r ? ` Model said: ${r}` : "";
}

function str(v: unknown): string | null {
	return typeof v === "string" && v.trim() ? v.trim() : null;
}

function num(v: unknown): number | null {
	if (typeof v === "number" && Number.isFinite(v)) return v;
	if (typeof v === "string" && v.trim() !== "") {
		const n = Number(v.replace(/[$,\s]/g, ""));
		return Number.isFinite(n) ? n : null;
	}
	return null;
}

function date(v: unknown): string | null {
	const s = str(v);
	if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
	return Number.isNaN(Date.parse(s)) ? null : s;
}

function toCents(n: number) {
	return Math.round(n * 100);
}
