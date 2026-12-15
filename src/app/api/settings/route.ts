import { AI_MODELS, DATA_POINTS, isKnownModel } from "@/lib/catalog";
import { cf, errorJson, json } from "@/lib/env";
import { getSettings, saveSettings, type Settings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** GET /api/settings — current global defaults plus the selectable options. */
export async function GET() {
	const { env } = cf();
	return json({ settings: await getSettings(env.DB), models: AI_MODELS, dataPoints: DATA_POINTS });
}

/** PUT /api/settings — JSON body `{ defaultModel?, defaultDataPoints? }`. */
export async function PUT(request: Request) {
	const { env } = cf();
	let body: Partial<Settings>;
	try {
		body = await request.json();
	} catch {
		return errorJson(400, "Expected a JSON body.");
	}
	if (body.defaultModel !== undefined && !isKnownModel(body.defaultModel)) {
		return errorJson(400, `Unknown model "${String(body.defaultModel)}".`);
	}
	if (body.defaultDataPoints !== undefined && !Array.isArray(body.defaultDataPoints)) {
		return errorJson(400, "`defaultDataPoints` must be an array.");
	}
	const settings = await saveSettings(env.DB, {
		defaultModel: body.defaultModel,
		defaultDataPoints: body.defaultDataPoints,
	});
	return json({ settings });
}
