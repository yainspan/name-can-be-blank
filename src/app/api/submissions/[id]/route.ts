import { cf, errorJson, json } from "@/lib/env";
import { getSubmission } from "@/lib/submissions";

export const dynamic = "force-dynamic";

/** GET /api/submissions/:id — one submission; poll this for status changes. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	const { env } = cf();
	const submission = await getSubmission(env.DB, id);
	return submission ? json({ submission }) : errorJson(404, "Submission not found.");
}
