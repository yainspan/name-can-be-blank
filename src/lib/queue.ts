import { processSubmission, type ProcessingJob } from "./processing";

export type ProcessingMessage = ProcessingJob;

/** Total delivery attempts: wrangler.jsonc `max_retries` + 1. */
export const MAX_ATTEMPTS = 4;
const RETRY_BASE_DELAY_SECONDS = 30;

/** Queue consumer: processes each submission, retrying transient failures with backoff. */
export async function handleProcessingBatch(batch: MessageBatch<ProcessingMessage>, env: CloudflareEnv) {
	await Promise.all(
		batch.messages.map(async (msg) => {
			const isFinalAttempt = msg.attempts >= MAX_ATTEMPTS;
			try {
				const outcome = await processSubmission(env, msg.body, { isFinalAttempt });
				if (outcome === "retry") msg.retry({ delaySeconds: RETRY_BASE_DELAY_SECONDS * msg.attempts });
				else msg.ack();
			} catch (err) {
				// processSubmission records its own failures; this only catches e.g. D1 being unreachable.
				console.error(`queue: unexpected error for ${msg.body.submissionId}`, err);
				msg.retry({ delaySeconds: RETRY_BASE_DELAY_SECONDS * msg.attempts });
			}
		}),
	);
}

/**
 * Hands a submission to the processing queue.
 * Under `next dev` there is no queue consumer running, so process inline instead.
 */
export async function enqueueProcessing(
	env: CloudflareEnv,
	ctx: { waitUntil(p: Promise<unknown>): void },
	job: ProcessingMessage,
) {
	if (process.env.NODE_ENV === "development") {
		ctx.waitUntil(processSubmission(env, job, { isFinalAttempt: true }));
		return;
	}
	await env.PROCESSING_QUEUE.send(job);
}
