import { cf, errorJson, json } from "@/lib/env";
import { deleteSubmission, getSubmission } from "@/lib/submissions";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** GET /api/submissions/:id — one submission; poll this for status changes. */
export async function GET(_req: Request, { params }: Params) {
	const { id } = await params;
	const { env } = cf();
	const submission = await getSubmission(env.DB, id);
	return submission ? json({ submission }) : errorJson(404, "Submission not found.");
}

/**
 * DELETE /api/submissions/:id — removes a processed (success or failed) submission.
 * Re-uploading the same file afterwards processes it again.
 */
export async function DELETE(_req: Request, { params }: Params) {
	const { id } = await params;
	const { env } = cf();
	switch (await deleteSubmission(env.DB, env.FILES, id)) {
		case "deleted":
			return new Response(null, { status: 204 });
		case "in_progress":
			return errorJson(409, "This statement is still being processed. Try again once it finishes.");
		case "not_found":
			return errorJson(404, "Submission not found.");
	}
}
