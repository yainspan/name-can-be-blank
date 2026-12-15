import { ACCEPTED_FILE_TYPES, MAX_FILE_BYTES, isKnownModel } from "@/lib/catalog";
import { cf, errorJson, json } from "@/lib/env";
import { enqueueProcessing } from "@/lib/queue";
import { getSettings } from "@/lib/settings";
import {
	fileKey,
	findReusableByHash,
	getOverview,
	getSubmission,
	insertSubmission,
	markFailed,
	sha256Hex,
	toSubmission,
} from "@/lib/submissions";

export const dynamic = "force-dynamic";

/**
 * GET /api/submissions — every submission with its data points, arranged for the
 * dashboard: pending, successful reads grouped by bank then month (with monthly
 * income, expense and cash flow), and failed reads.
 */
export async function GET() {
	const { env } = cf();
	return json(await getOverview(env.DB));
}

/**
 * POST /api/submissions — multipart form:
 *   file        (required) PDF or image of a bank statement
 *   model       (optional) Workers AI model id; defaults to the global setting
 *
 * Which data points are stored comes from the global settings.
 *
 * If the same file (by SHA-256) was already submitted and didn't fail, the
 * existing submission is returned with `deduplicated: true` and no AI call is made.
 */
export async function POST(request: Request) {
	const { env, ctx } = cf();

	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return errorJson(400, "Expected a multipart/form-data body.");
	}

	const file = form.get("file");
	if (!(file instanceof File) || file.size === 0) return errorJson(400, "A non-empty `file` is required.");
	if (!ACCEPTED_FILE_TYPES[file.type]) {
		return errorJson(415, `Unsupported file type "${file.type || "unknown"}".`, {
			accepted: Object.keys(ACCEPTED_FILE_TYPES),
		});
	}
	if (file.size > MAX_FILE_BYTES) return errorJson(413, `File exceeds ${MAX_FILE_BYTES / 1024 / 1024} MB.`);

	const settings = await getSettings(env.DB);

	const modelInput = form.get("model");
	const model = modelInput ? String(modelInput) : settings.defaultModel;
	if (!isKnownModel(model)) return errorJson(400, `Unknown model "${model}".`);

	const bytes = await file.arrayBuffer();
	const hash = await sha256Hex(bytes);

	const existing = await findReusableByHash(env.DB, hash);
	if (existing) {
		const submission = await getSubmission(env.DB, existing.id);
		return json({ submission: submission ?? toSubmission(existing), deduplicated: true }, 200);
	}

	const id = crypto.randomUUID();
	await env.FILES.put(fileKey(hash), bytes, { httpMetadata: { contentType: file.type } });
	await insertSubmission(env.DB, { id, fileHash: hash });

	// Processing happens on the queue consumer; the client polls for status.
	try {
		await enqueueProcessing(env, ctx, { submissionId: id, model, dataPoints: settings.defaultDataPoints });
	} catch (err) {
		console.error(`could not enqueue submission ${id}`, err);
		await markFailed(env.DB, id, "Could not start processing. Upload the file again to retry.");
		return errorJson(503, "Could not start processing. Please try again.");
	}

	const submission = await getSubmission(env.DB, id);
	return json({ submission, deduplicated: false }, 201);
}
