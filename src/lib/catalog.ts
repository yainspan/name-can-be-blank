/**
 * Static catalogs shared by the API and (later) the frontend:
 * which Workers AI models can be picked, and which data points can be extracted.
 */

export type AiModelOption = {
	id: string;
	label: string;
	description: string;
};

/** Text-generation models on Workers AI that support JSON-schema output. */
export const AI_MODELS: AiModelOption[] = [
	{
		id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
		label: "Llama 3.3 70B (fast)",
		description: "Most accurate general-purpose option. Recommended.",
	},
	{
		id: "@cf/meta/llama-4-scout-17b-16e-instruct",
		label: "Llama 4 Scout 17B",
		description: "Large context window; good for long statements.",
	},
	{
		id: "@cf/mistralai/mistral-small-3.1-24b-instruct",
		label: "Mistral Small 3.1 24B",
		description: "Balanced speed and accuracy.",
	},
	{
		id: "@cf/meta/llama-3.1-8b-instruct-fp8",
		label: "Llama 3.1 8B",
		description: "Fastest and cheapest; less reliable on complex layouts.",
	},
];

export const DEFAULT_MODEL = AI_MODELS[0].id;

export function isKnownModel(id: unknown): id is string {
	return typeof id === "string" && AI_MODELS.some((m) => m.id === id);
}

/** Every data point that can be extracted and stored. Also the `data_points.key` values. */
export const DataPointKey = {
	BankName: "bank_name",
	AccountNumber: "account_number",
	StatementPeriod: "statement_period",
	StartingBalance: "starting_balance",
	EndingBalance: "ending_balance",
	Income: "income",
	Expense: "expense",
	TopMerchant: "top_merchant",
} as const;
export type DataPointId = (typeof DataPointKey)[keyof typeof DataPointKey];

export type DataPointOption = {
	id: DataPointId;
	label: string;
	/** Required data points are always extracted and cannot be deselected. */
	required: boolean;
};

export const DATA_POINTS: DataPointOption[] = [
	{ id: DataPointKey.BankName, label: "Bank name", required: true },
	{ id: DataPointKey.AccountNumber, label: "Account number (last 4 digits)", required: true },
	{ id: DataPointKey.StatementPeriod, label: "Statement period", required: true },
	{ id: DataPointKey.StartingBalance, label: "Starting balance", required: true },
	{ id: DataPointKey.EndingBalance, label: "Ending balance", required: true },
	{ id: DataPointKey.Income, label: "Income (total deposits)", required: true },
	{ id: DataPointKey.Expense, label: "Expense (total withdrawals)", required: true },
	{ id: DataPointKey.TopMerchant, label: "Highest-spend merchant", required: false },
];

export const REQUIRED_DATA_POINTS = DATA_POINTS.filter((d) => d.required).map((d) => d.id);
export const DEFAULT_DATA_POINTS: DataPointId[] = DATA_POINTS.map((d) => d.id);

export function isDataPointId(value: unknown): value is DataPointId {
	return typeof value === "string" && DATA_POINTS.some((d) => d.id === value);
}

/**
 * Normalizes user input into a valid data point list: drops unknown ids,
 * de-duplicates, and always includes the required ones.
 */
export function normalizeDataPoints(input: unknown): DataPointId[] {
	const requested = Array.isArray(input) ? input : [];
	const out = new Set<DataPointId>(REQUIRED_DATA_POINTS);
	for (const id of requested) if (isDataPointId(id)) out.add(id);
	// Keep catalog order.
	return DATA_POINTS.map((d) => d.id).filter((id) => out.has(id));
}

export const ACCEPTED_FILE_TYPES: Record<string, string> = {
	"application/pdf": "pdf",
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
};

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
