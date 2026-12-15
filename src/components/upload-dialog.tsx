"use client";

import { Loader2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { ModelSelect } from "@/components/model-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type SettingsResponse } from "@/lib/api";

const ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";

export function UploadDialog({
	open,
	onOpenChange,
	onUploaded,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUploaded: (deduplicated: boolean) => void;
}) {
	const [options, setOptions] = useState<SettingsResponse | null>(null);
	const [file, setFile] = useState<File | null>(null);
	const [model, setModel] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Reset the form with the current global defaults every time the dialog opens.
	useEffect(() => {
		if (!open) return;
		setFile(null);
		setError(null);
		setSubmitting(false);
		let cancelled = false;
		api
			.getSettings()
			.then((res) => {
				if (cancelled) return;
				setOptions(res);
				setModel(res.settings.defaultModel);
			})
			.catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Could not load settings."));
		return () => {
			cancelled = true;
		};
	}, [open]);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!file) return;
		setSubmitting(true);
		setError(null);
		try {
			const { deduplicated } = await api.upload({ file, model });
			onUploaded(deduplicated);
			onOpenChange(false);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Upload failed.");
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
			<DialogContent className="sm:max-w-md">
				<form onSubmit={handleSubmit} className="flex flex-col gap-4">
					<DialogHeader>
						<DialogTitle>Upload a statement</DialogTitle>
						<DialogDescription>A PDF or image of a monthly bank statement.</DialogDescription>
					</DialogHeader>

					{!options && !error ? (
						<div className="flex flex-col gap-3">
							<Skeleton className="h-8 w-full" />
							<Skeleton className="h-8 w-full" />
						</div>
					) : (
						options && (
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="statement-file">Document</FieldLabel>
									<Input
										id="statement-file"
										type="file"
										accept={ACCEPT}
										required
										onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
									/>
									<FieldDescription>PDF, PNG, JPEG or WebP, up to 10 MB.</FieldDescription>
								</Field>

								<Field>
									<FieldLabel htmlFor="statement-model">Model</FieldLabel>
									<ModelSelect id="statement-model" models={options.models} value={model} onChange={setModel} />
								</Field>

							</FieldGroup>
						)
					)}

					{error && (
						<Alert variant="destructive">
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}

					<DialogFooter>
						<DialogClose render={<Button type="button" variant="outline" disabled={submitting} />}>
							Cancel
						</DialogClose>
						<Button type="submit" disabled={!file || !options || submitting}>
							{submitting && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
							Submit
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
