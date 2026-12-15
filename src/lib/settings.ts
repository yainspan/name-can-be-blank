import {
	DEFAULT_DATA_POINTS,
	DEFAULT_MODEL,
	isKnownModel,
	normalizeDataPoints,
	type DataPointId,
} from "./catalog";

export type Settings = {
	defaultModel: string;
	defaultDataPoints: DataPointId[];
};

const KEYS = { model: "default_model", dataPoints: "default_data_points" } as const;

export async function getSettings(db: D1Database): Promise<Settings> {
	const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
	const map = new Map(results.map((r) => [r.key, safeParse(r.value)]));
	const model = map.get(KEYS.model);
	return {
		defaultModel: isKnownModel(model) ? model : DEFAULT_MODEL,
		defaultDataPoints: map.has(KEYS.dataPoints)
			? normalizeDataPoints(map.get(KEYS.dataPoints))
			: DEFAULT_DATA_POINTS,
	};
}

export async function saveSettings(db: D1Database, patch: Partial<Settings>): Promise<Settings> {
	const upsert = db.prepare(
		`INSERT INTO settings (key, value) VALUES (?1, ?2)
		 ON CONFLICT (key) DO UPDATE SET value = excluded.value,
		   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
	);
	const stmts: D1PreparedStatement[] = [];
	if (patch.defaultModel !== undefined) stmts.push(upsert.bind(KEYS.model, JSON.stringify(patch.defaultModel)));
	if (patch.defaultDataPoints !== undefined)
		stmts.push(upsert.bind(KEYS.dataPoints, JSON.stringify(normalizeDataPoints(patch.defaultDataPoints))));
	if (stmts.length) await db.batch(stmts);
	return getSettings(db);
}

function safeParse(v: string): unknown {
	try {
		return JSON.parse(v);
	} catch {
		return undefined;
	}
}
