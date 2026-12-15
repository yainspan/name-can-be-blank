import { decodeDataPoints, type DataPointRow, type DataPoints } from "./data-points";

/** Submission statuses. The DB stores these as plain text; this is the source of truth. */
export const SubmissionStatus = {
	Submitted: "submitted",
	Processing: "processing",
	Success: "success",
	Failed: "failed",
} as const;
export type SubmissionStatus = (typeof SubmissionStatus)[keyof typeof SubmissionStatus];

const STATUS_VALUES = new Set<string>(Object.values(SubmissionStatus));

export function parseStatus(value: string): SubmissionStatus {
	if (!STATUS_VALUES.has(value)) throw new Error(`Unknown submission status "${value}".`);
	return value as SubmissionStatus;
}

/** R2 object key for an uploaded file. Files are content-addressed by hash. */
export function fileKey(hash: string) {
	return `uploads/${hash}`;
}

export type SubmissionRow = {
	id: string;
	file_hash: string;
	status: string;
	error_message: string | null;
	created_at: string;
	updated_at: string;
	processed_at: string | null;
};

/** API shape for a submission. Money in data points is integer cents. */
export type Submission = {
	id: string;
	status: SubmissionStatus;
	errorMessage: string | null;
	dataPoints: DataPoints;
	createdAt: string;
	processedAt: string | null;
};

export type MonthGroup = {
	/** YYYY-MM, from the statement period's end date. */
	month: string;
	incomeCents: number;
	expenseCents: number;
	/** Income minus expense. */
	cashFlowCents: number;
	statements: Submission[];
};

export type AccountGroup = {
	bankName: string;
	/** Last 4 digits; null when the statement didn't show an account number. */
	accountLast4: string | null;
	months: MonthGroup[];
};

export type SubmissionOverview = {
	/** Submitted or processing, newest first. */
	pending: Submission[];
	/** Successful reads by account (bank A–Z, then account number), then month (newest first). */
	accounts: AccountGroup[];
	/** Failed reads, newest first. */
	failed: Submission[];
};

export function toSubmission(row: SubmissionRow, points: DataPointRow[] = []): Submission {
	return {
		id: row.id,
		status: parseStatus(row.status),
		errorMessage: row.error_message,
		dataPoints: decodeDataPoints(points),
		createdAt: row.created_at,
		processedAt: row.processed_at,
	};
}

/** Submissions not finished within this window are assumed lost (e.g. the worker was evicted). */
const STALE_AFTER_MINUTES = 30;

function failStale(db: D1Database) {
	return db
		.prepare(
			`UPDATE submissions SET status = ?1,
			   error_message = 'Processing did not finish in time. Upload the file again to retry.',
			   processed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
			   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
			 WHERE status IN (?2, ?3)
			   AND updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?4)`,
		)
		.bind(SubmissionStatus.Failed, SubmissionStatus.Submitted, SubmissionStatus.Processing, `-${STALE_AFTER_MINUTES} minutes`);
}

export async function listSubmissions(db: D1Database): Promise<Submission[]> {
	const [, subs, points] = await db.batch([
		failStale(db),
		db.prepare("SELECT * FROM submissions ORDER BY created_at DESC"),
		db.prepare("SELECT submission_id, key, value FROM data_points"),
	]);
	const bySub = groupBy(points.results as DataPointRow[], (p) => p.submission_id);
	return (subs.results as SubmissionRow[]).map((r) => toSubmission(r, bySub.get(r.id)));
}

export async function getSubmission(db: D1Database, id: string): Promise<Submission | null> {
	const [, subs, points] = await db.batch([
		failStale(db),
		db.prepare("SELECT * FROM submissions WHERE id = ?").bind(id),
		db.prepare("SELECT submission_id, key, value FROM data_points WHERE submission_id = ?").bind(id),
	]);
	const row = subs.results[0] as SubmissionRow | undefined;
	return row ? toSubmission(row, points.results as DataPointRow[]) : null;
}

/** All submissions, arranged for the dashboard. */
export async function getOverview(db: D1Database): Promise<SubmissionOverview> {
	return groupSubmissions(await listSubmissions(db));
}

export function groupSubmissions(submissions: Submission[]): SubmissionOverview {
	const byNewest = (a: Submission, b: Submission) => b.createdAt.localeCompare(a.createdAt);
	const pending = submissions
		.filter((s) => s.status === SubmissionStatus.Submitted || s.status === SubmissionStatus.Processing)
		.sort(byNewest);
	const failed = submissions.filter((s) => s.status === SubmissionStatus.Failed).sort(byNewest);

	// An account is bank + last 4 digits. Bank is case-insensitive so "Chase" and "CHASE" match.
	const accounts = new Map<
		string,
		{ bankName: string; accountLast4: string | null; months: Map<string, Submission[]> }
	>();
	const bankNames = displayBankNames(submissions);
	for (const s of submissions) {
		const bankName = bankNames.get(s.dataPoints.bank_name?.trim().toLowerCase() ?? "");
		const accountLast4 = s.dataPoints.account_number ?? null;
		const month = s.dataPoints.statement_period?.end.slice(0, 7);
		if (s.status !== SubmissionStatus.Success || !bankName || !month) continue;
		const key = `${bankName.toLowerCase()}|${accountLast4 ?? ""}`;
		const account = accounts.get(key) ?? { bankName, accountLast4, months: new Map() };
		account.months.set(month, [...(account.months.get(month) ?? []), s]);
		accounts.set(key, account);
	}

	return {
		pending,
		failed,
		accounts: [...accounts.values()]
			.sort(
				(a, b) =>
					a.bankName.localeCompare(b.bankName) || (a.accountLast4 ?? "").localeCompare(b.accountLast4 ?? ""),
			)
			.map((a) => ({
				bankName: a.bankName,
				accountLast4: a.accountLast4,
				months: [...a.months.entries()]
					.sort(([a], [b]) => b.localeCompare(a))
					.map(([month, statements]) => {
						const incomeCents = statements.reduce((t, s) => t + (s.dataPoints.income ?? 0), 0);
						const expenseCents = statements.reduce((t, s) => t + (s.dataPoints.expense ?? 0), 0);
						return {
							month,
							incomeCents,
							expenseCents,
							cashFlowCents: incomeCents - expenseCents,
							statements: statements.sort(byNewest),
						};
					}),
			})),
	};
}

/** One display spelling per bank (the most common one), shared by all its accounts. */
function displayBankNames(submissions: Submission[]): Map<string, string> {
	const counts = new Map<string, Map<string, number>>();
	for (const s of submissions) {
		const name = s.dataPoints.bank_name?.trim();
		if (!name) continue;
		const spellings = counts.get(name.toLowerCase()) ?? new Map<string, number>();
		spellings.set(name, (spellings.get(name) ?? 0) + 1);
		counts.set(name.toLowerCase(), spellings);
	}
	return new Map(
		[...counts].map(([key, spellings]) => [key, [...spellings].sort((a, b) => b[1] - a[1])[0][0]]),
	);
}

/**
 * Finds an earlier submission of the same file that we can reuse instead of
 * calling the AI again. Failed submissions are ignored so a re-upload retries.
 */
export async function findReusableByHash(db: D1Database, hash: string): Promise<SubmissionRow | null> {
	await failStale(db).run();
	return db
		.prepare(
			`SELECT * FROM submissions
			 WHERE file_hash = ?1 AND status != ?2
			 ORDER BY status = ?3 DESC, created_at DESC
			 LIMIT 1`,
		)
		.bind(hash, SubmissionStatus.Failed, SubmissionStatus.Success)
		.first<SubmissionRow>();
}

export async function insertSubmission(db: D1Database, s: { id: string; fileHash: string }): Promise<void> {
	await db
		.prepare("INSERT INTO submissions (id, file_hash, status) VALUES (?, ?, ?)")
		.bind(s.id, s.fileHash, SubmissionStatus.Submitted)
		.run();
}

export async function markFailed(db: D1Database, id: string, message: string) {
	await db
		.prepare(
			`UPDATE submissions SET status = ?, error_message = ?,
			   processed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
			   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
			 WHERE id = ?`,
		)
		.bind(SubmissionStatus.Failed, message, id)
		.run();
}

export type DeleteResult = "deleted" | "not_found" | "in_progress";

/**
 * Deletes a finished (success or failed) submission and its data points.
 * The stored file is removed too, unless another submission still uses it.
 * Pending submissions can't be deleted, so this never races the queue consumer.
 */
export async function deleteSubmission(
	db: D1Database,
	files: R2Bucket,
	id: string,
): Promise<DeleteResult> {
	const [, deleted] = await db.batch([
		db
			.prepare(
				`DELETE FROM data_points WHERE submission_id = ?1
				   AND EXISTS (SELECT 1 FROM submissions WHERE id = ?1 AND status IN (?2, ?3))`,
			)
			.bind(id, SubmissionStatus.Success, SubmissionStatus.Failed),
		db
			.prepare("DELETE FROM submissions WHERE id = ? AND status IN (?, ?) RETURNING file_hash")
			.bind(id, SubmissionStatus.Success, SubmissionStatus.Failed),
	]);
	const row = deleted.results[0] as { file_hash: string } | undefined;
	if (!row) {
		const exists = await db.prepare("SELECT 1 FROM submissions WHERE id = ?").bind(id).first();
		return exists ? "in_progress" : "not_found";
	}

	const stillUsed = await db
		.prepare("SELECT 1 FROM submissions WHERE file_hash = ? LIMIT 1")
		.bind(row.file_hash)
		.first();
	if (!stillUsed) await files.delete(fileKey(row.file_hash));
	return "deleted";
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", data);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function groupBy<T, K>(items: T[], key: (t: T) => K): Map<K, T[]> {
	const m = new Map<K, T[]>();
	for (const it of items) {
		const k = key(it);
		const arr = m.get(k);
		if (arr) arr.push(it);
		else m.set(k, [it]);
	}
	return m;
}
