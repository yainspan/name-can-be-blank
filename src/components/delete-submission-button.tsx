"use client";

import { Loader2Icon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** Trash button that confirms, then deletes a processed submission. */
export function DeleteSubmissionButton({
	submissionId,
	label,
	onDeleted,
}: {
	submissionId: string;
	/** What's being deleted, e.g. "the November 2026 statement". */
	label: string;
	onDeleted: () => void;
}) {
	const [open, setOpen] = useState(false);
	const [deleting, setDeleting] = useState(false);

	async function handleDelete() {
		setDeleting(true);
		try {
			await api.deleteSubmission(submissionId);
			setOpen(false);
			toast.success("Statement removed.");
			onDeleted();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Could not remove the statement.");
		} finally {
			setDeleting(false);
		}
	}

	return (
		<AlertDialog open={open} onOpenChange={(next) => !deleting && setOpen(next)}>
			<AlertDialogTrigger
				render={<Button variant="ghost" size="icon-sm" aria-label={`Remove ${label}`} title="Remove" />}
			>
				<Trash2Icon />
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Remove this statement?</AlertDialogTitle>
					<AlertDialogDescription>
						This permanently deletes {label} and its extracted data. Uploading the same file again will
						process it from scratch.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={handleDelete} disabled={deleting}>
						{deleting && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
						Remove
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
