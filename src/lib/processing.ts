import { ACCEPTED_FILE_TYPES, normalizeDataPoints, type DataPointId } from "./catalog";
import { encodeDataPoints } from "./data-points";
import { buildMessages, buildSchema, ExtractionError, parseExtraction, reconciles } from "./extraction";
import { fileKey, markFailed, SubmissionStatus, type SubmissionRow } from "./submissions";

/** Rough cap so the prompt fits smaller context windows (~4 chars per token). */
const MAX_DOCUMENT_CHARS = 60_000;
const MAX_ERROR_CHARS = 1_000;
const CONVERT_TIMEOUT_MS = 60_000;
const MODEL_TIMEOUT_MS = 120_000;

/** A failure worth retrying: infrastructure errors and timeouts, not bad documents. */
class TransientError extends Error {}

export type ProcessOutcome = "done" | "retry";

/**
 * Runs one submission through the pipeline:
 *   submitted → processing → (R2 file → Markdown → LLM JSON → validate) → success | failed
 *
 * Document problems (not a statement, missing fields) fail immediately.
 * Transient problems return "retry" unless this is the final attempt, in which
 * case they're recorded as a failure too.
 */
export type ProcessingJob = {
	submissionId: string;
	model: string;
	/** Data points to store, from the global settings at upload time. */
	dataPoints: DataPointId[];
};

export async function processSubmission(
	env: CloudflareEnv,
	job: ProcessingJob,
	{ isFinalAttempt }: { isFinalAttempt: boolean },
): Promise<ProcessOutcome> {
	const id = job.submissionId;
	// `processing` is claimable too: a redelivered message means the previous attempt didn't finish.
	const claimed = await env.DB.prepare(
		`UPDATE submissions SET status = ?1, error_message = NULL,
		   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
		 WHERE id = ?2 AND status IN (?3, ?1)
		 RETURNING *`,
	)
		.bind(SubmissionStatus.Processing, id, SubmissionStatus.Submitted)
		.first<SubmissionRow>();
	if (!claimed) return "done"; // Unknown, or already finished.

	try {
		const requested = normalizeDataPoints(job.dataPoints);
		const markdown = await toMarkdown(env, claimed);
		const truncated = markdown.length > MAX_DOCUMENT_CHARS;
		const document = truncated ? markdown.slice(0, MAX_DOCUMENT_CHARS) : markdown;

		const result = await runModel(env, job.model, {
			messages: buildMessages(document, truncated),
			response_format: { type: "json_schema", json_schema: buildSchema() },
			temperature: 0,
			max_tokens: 8192,
		});
		const points = parseExtraction(result, requested);
		if (!reconciles(points)) {
			console.warn(`submission ${id}: balances don't reconcile with extracted transactions`, points);
		}

		const insert = env.DB.prepare("INSERT INTO data_points (submission_id, key, value) VALUES (?, ?, ?)");
		await env.DB.batch([
			env.DB.prepare("DELETE FROM data_points WHERE submission_id = ?").bind(id),
			...encodeDataPoints(points).map(([key, value]) => insert.bind(id, key, value)),
			env.DB.prepare(
				`UPDATE submissions SET status = ?, error_message = NULL,
				   processed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
				   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
				 WHERE id = ?`,
			).bind(SubmissionStatus.Success, id),
		]);
		return "done";
	} catch (err) {
		const permanent = err instanceof ExtractionError;
		if (!permanent && !isFinalAttempt) {
			console.warn(`submission ${id}: transient failure, will retry`, err);
			return "retry";
		}
		const message =
			err instanceof ExtractionError || err instanceof TransientError
				? err.message
				: `Processing error: ${err instanceof Error ? err.message : String(err)}`;
		console.error(`submission ${id} failed`, err);
		await markFailed(env.DB, id, message.slice(0, MAX_ERROR_CHARS)).catch((e) =>
			console.error(`could not record failure for ${id}`, e),
		);
		return "done";
	}
}

async function toMarkdown(env: CloudflareEnv, row: SubmissionRow): Promise<string> {
	const obj = await env.FILES.get(fileKey(row.file_hash));
	if (!obj) throw new ExtractionError("The uploaded file could not be found in storage.");
	const type = obj.httpMetadata?.contentType ?? "application/pdf";
	const blob = new Blob([await obj.arrayBuffer()], { type });
	// toMarkdown picks its converter from the file extension.
	const name = `${row.file_hash}.${ACCEPTED_FILE_TYPES[type] ?? "pdf"}`;
	const converted = await withTimeout(
		env.AI.toMarkdown({ name, blob }),
		CONVERT_TIMEOUT_MS,
		"Converting the document",
	);
	if (converted.format === "error") throw new ExtractionError(`Could not read the document: ${converted.error}`);
	if (!converted.data.trim()) throw new ExtractionError("No text could be read from the document.");
	return converted.data;
}

async function runModel(env: CloudflareEnv, model: string, input: Record<string, unknown>): Promise<unknown> {
	// Models are chosen at runtime from our catalog, so bypass the per-model input typing.
	const out = (await withTimeout(
		env.AI.run(model as keyof AiModels, input as never),
		MODEL_TIMEOUT_MS,
		"The AI model",
	)) as unknown;
	if (out && typeof out === "object" && "response" in out) return (out as { response: unknown }).response;
	throw new TransientError("The model returned no response.");
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new TransientError(`${what} timed out after ${ms / 1000}s.`)), ms);
	});
	return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
