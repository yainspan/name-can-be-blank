import { DeleteSubmissionButton } from "@/components/delete-submission-button";
import { Separator } from "@/components/ui/separator";
import type { Submission } from "@/lib/api";
import { formatCents, formatDay, formatMonth } from "@/lib/format";

/** One successfully parsed statement's data points. */
export function StatementSummary({ statement, onDeleted }: { statement: Submission; onDeleted: () => void }) {
	const d = statement.dataPoints;
	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-center justify-between gap-4">
				<p className="text-sm text-muted-foreground">
					{d.statement_period &&
						`${formatDay(d.statement_period.start)} – ${formatDay(d.statement_period.end)}`}
				</p>
				<DeleteSubmissionButton
					submissionId={statement.id}
					label={
						d.statement_period
							? `the ${formatMonth(d.statement_period.end.slice(0, 7))} statement`
							: "this statement"
					}
					onDeleted={onDeleted}
				/>
			</div>
			<dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
				<Stat label="Starting balance" value={d.starting_balance} />
				<Stat label="Ending balance" value={d.ending_balance} />
				<Stat label="Income" value={d.income} />
				<Stat label="Expense" value={d.expense} />
			</dl>
			{d.top_merchant && (
				<>
					<Separator />
					<div className="flex justify-between gap-4 text-sm">
						<span>
							<span className="text-muted-foreground">Highest spend:</span> {d.top_merchant.merchant}
						</span>
						<span className="tabular-nums">{formatCents(d.top_merchant.totalSpendCents)}</span>
					</div>
				</>
			)}
		</div>
	);
}

function Stat({ label, value }: { label: string; value: number | undefined }) {
	return (
		<div className="flex flex-col gap-0.5">
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className="font-medium tabular-nums">{value === undefined ? "—" : formatCents(value)}</dd>
		</div>
	);
}
