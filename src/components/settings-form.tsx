"use client";

import { Loader2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DataPointFields } from "@/components/data-point-fields";
import { ModelSelect } from "@/components/model-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type DataPointId, type SettingsResponse } from "@/lib/api";

export function SettingsForm() {
	const [options, setOptions] = useState<SettingsResponse | null>(null);
	const [model, setModel] = useState("");
	const [dataPoints, setDataPoints] = useState<DataPointId[]>([]);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		api
			.getSettings()
			.then((res) => {
				setOptions(res);
				setModel(res.settings.defaultModel);
				setDataPoints(res.settings.defaultDataPoints);
			})
			.catch((err) => setError(err instanceof Error ? err.message : "Could not load settings."));
	}, []);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(null);
		try {
			const saved = await api.saveSettings({ defaultModel: model, defaultDataPoints: dataPoints });
			setModel(saved.defaultModel);
			setDataPoints(saved.defaultDataPoints);
			toast.success("Settings saved.");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not save settings.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="flex flex-col gap-6">
			<h1 className="text-2xl font-semibold">Settings</h1>
			<Card className="max-w-xl">
				<form onSubmit={handleSubmit} className="flex flex-col gap-6">
					<CardHeader>
						<CardTitle>Statement processing</CardTitle>
						<CardDescription>Data points apply to every upload. The model is a default that can be changed per upload.</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-4">
						{!options ? (
							!error && (
								<div className="flex flex-col gap-3">
									<Skeleton className="h-8 w-full" />
									<Skeleton className="h-24 w-full" />
								</div>
							)
						) : (
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="default-model">Model</FieldLabel>
									<ModelSelect id="default-model" models={options.models} value={model} onChange={setModel} />
									<FieldDescription>The Workers AI model used to read statements.</FieldDescription>
								</Field>
								<Field>
									<FieldLabel>Data to extract</FieldLabel>
									<DataPointFields options={options.dataPoints} value={dataPoints} onChange={setDataPoints} />
								</Field>
							</FieldGroup>
						)}
						{error && (
							<Alert variant="destructive">
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
					</CardContent>
					<CardFooter>
						<Button type="submit" disabled={!options || saving}>
							{saving && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
							Save
						</Button>
					</CardFooter>
				</form>
			</Card>
		</div>
	);
}
