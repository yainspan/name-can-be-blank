"use client";

import { AlertCircleIcon, FileTextIcon, Loader2Icon, UploadIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DeleteSubmissionButton } from "@/components/delete-submission-button";
import { StatementSummary } from "@/components/statement-summary";
import { UploadDialog } from "@/components/upload-dialog";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type SubmissionOverview } from "@/lib/api";
import { formatDateTime, formatMonth, formatSignedCents } from "@/lib/format";

const POLL_INTERVAL_MS = 3000;

export function SubmissionsDashboard() {
	const [overview, setOverview] = useState<SubmissionOverview | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [uploadOpen, setUploadOpen] = useState(false);

	const load = useCallback(async () => {
		try {
			setOverview(await api.getOverview());
			setLoadError(null);
		} catch (err) {
			setLoadError(err instanceof Error ? err.message : "Could not load statements.");
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	const hasPending = (overview?.pending.length ?? 0) > 0;

	// Poll while anything is still being processed.
	useEffect(() => {
		if (!hasPending) return;
		const timer = setInterval(load, POLL_INTERVAL_MS);
		return () => clearInterval(timer);
	}, [hasPending, load]);

	function handleUploaded(deduplicated: boolean) {
		if (deduplicated) toast.info("This statement was already uploaded, so its existing results are shown.");
		else toast.success("Statement uploaded. Processing has started.");
		load();
	}

	const uploadDialog = <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} onUploaded={handleUploaded} />;

	if (overview === null) {
		return loadError ? (
			<LoadError message={loadError} onRetry={load} />
		) : (
			<div className="flex flex-col gap-4">
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-48 w-full" />
			</div>
		);
	}

	const grouped = overview;
	if (grouped.pending.length + grouped.accounts.length + grouped.failed.length === 0) {
		return (
			<>
				<Card className="items-center py-16 text-center">
					<CardHeader className="w-full items-center">
						<FileTextIcon className="mx-auto size-8 text-muted-foreground" />
						<CardTitle>No statements yet</CardTitle>
						<CardDescription>Upload a bank statement to extract its balances and top spending.</CardDescription>
					</CardHeader>
					<CardContent>
						<Button onClick={() => setUploadOpen(true)}>
							<UploadIcon data-icon="inline-start" />
							Upload a statement
						</Button>
					</CardContent>
				</Card>
				{uploadDialog}
			</>
		);
	}

	return (
		<div className="flex flex-col gap-6">
			<div className="flex items-center justify-between gap-4">
				<h1 className="text-2xl font-semibold">Statements</h1>
				<Button onClick={() => setUploadOpen(true)}>
					<UploadIcon data-icon="inline-start" />
					Upload a statement
				</Button>
			</div>

			{loadError && <LoadError message={loadError} onRetry={load} />}

			{grouped.pending.length > 0 && (
				<Card>
					<CardHeader>
						<CardTitle>In progress</CardTitle>
						<CardDescription>These update automatically when processing finishes.</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						{grouped.pending.map((s) => (
							<div key={s.id} className="flex items-center justify-between gap-4 text-sm">
								<span className="flex items-center gap-2">
									<Loader2Icon className="size-4 animate-spin text-muted-foreground" />
									Uploaded {formatDateTime(s.createdAt)}
								</span>
								<Badge variant="secondary">{s.status === "submitted" ? "Queued" : "Processing"}</Badge>
							</div>
						))}
					</CardContent>
				</Card>
			)}

			{grouped.accounts.map((account) => (
				<Card key={`${account.bankName}|${account.accountLast4 ?? ""}`}>
					<CardHeader>
						<CardTitle>
							{account.bankName}
							{account.accountLast4 && (
								<span className="font-normal text-muted-foreground"> ••{account.accountLast4}</span>
							)}
						</CardTitle>
						<CardDescription>
							{account.months.length} {account.months.length === 1 ? "month" : "months"}
						</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-6">
						{account.months.map((m, i) => (
							<section key={m.month} className="flex flex-col gap-3">
								{i > 0 && <Separator />}
								<div className="flex items-baseline justify-between gap-4">
									<h3 className="font-medium">{formatMonth(m.month)}</h3>
									<span className="text-sm">
										<span className="text-muted-foreground">Cash flow</span>{" "}
										<span className="font-medium tabular-nums">{formatSignedCents(m.cashFlowCents)}</span>
									</span>
								</div>
								{m.statements.map((s) => (
									<StatementSummary key={s.id} statement={s} onDeleted={load} />
								))}
							</section>
						))}
					</CardContent>
				</Card>
			))}

			{grouped.failed.length > 0 && (
				<div className="flex flex-col gap-3">
					<h2 className="text-lg font-semibold">Couldn&apos;t read</h2>
					{grouped.failed.map((s) => (
						<Alert key={s.id} variant="destructive">
							<AlertCircleIcon />
							<AlertTitle>Upload from {formatDateTime(s.createdAt)}</AlertTitle>
							<AlertDescription>{s.errorMessage ?? "Processing failed."}</AlertDescription>
							<AlertAction>
								<DeleteSubmissionButton
									submissionId={s.id}
									label={`the upload from ${formatDateTime(s.createdAt)}`}
									onDeleted={load}
								/>
							</AlertAction>
						</Alert>
					))}
				</div>
			)}

			{uploadDialog}
		</div>
	);
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
	return (
		<Alert variant="destructive">
			<AlertCircleIcon />
			<AlertTitle>Could not load statements</AlertTitle>
			<AlertDescription className="flex items-center gap-3">
				{message}
				<Button variant="outline" size="sm" onClick={onRetry}>
					Retry
				</Button>
			</AlertDescription>
		</Alert>
	);
}
