"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AiModelOption } from "@/lib/api";

export function ModelSelect({
	id,
	models,
	value,
	onChange,
}: {
	id?: string;
	models: AiModelOption[];
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<Select
			items={models.map((m) => ({ value: m.id, label: m.label }))}
			value={value}
			onValueChange={(v) => v && onChange(v as string)}
		>
			<SelectTrigger id={id} className="w-full">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{models.map((m) => (
					<SelectItem key={m.id} value={m.id}>
						<span className="flex flex-col">
							<span>{m.label}</span>
							<span className="text-xs text-muted-foreground">{m.description}</span>
						</span>
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
