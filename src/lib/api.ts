/** Typed client for the app's API routes. Safe to import from client components. */
import type { AiModelOption, DataPointId, DataPointOption } from "./catalog";
import type { Settings } from "./settings";
import type { AccountGroup, MonthGroup, Submission, SubmissionOverview } from "./submissions";

export type { AccountGroup, AiModelOption, DataPointId, DataPointOption, MonthGroup, Settings, Submission, SubmissionOverview };

export type SettingsResponse = { settings: Settings; models: AiModelOption[]; dataPoints: DataPointOption[] };
export type UploadResponse = { submission: Submission; deduplicated: boolean };

export class ApiError extends Error {}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, { cache: "no-store", ...init });
	const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
	if (!res.ok) throw new ApiError(body?.error ?? `Request failed (${res.status}).`);
	return body as T;
}

export const api = {
	getOverview: () => request<SubmissionOverview>("/api/submissions"),

	upload: (input: { file: File; model: string }) => {
		const form = new FormData();
		form.set("file", input.file);
		form.set("model", input.model);
		return request<UploadResponse>("/api/submissions", { method: "POST", body: form });
	},

	deleteSubmission: (id: string) =>
		request<null>(`/api/submissions/${encodeURIComponent(id)}`, { method: "DELETE" }),

	getSettings: () => request<SettingsResponse>("/api/settings"),

	saveSettings: (settings: Partial<Settings>) =>
		request<{ settings: Settings }>("/api/settings", {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(settings),
		}).then((r) => r.settings),
};
