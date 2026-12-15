"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import type { DataPointId, DataPointOption } from "@/lib/api";

/** Checkbox list of data points. Required ones are always checked and disabled. */
export function DataPointFields({
	options,
	value,
	onChange,
}: {
	options: DataPointOption[];
	value: DataPointId[];
	onChange: (value: DataPointId[]) => void;
}) {
	return (
		<FieldGroup data-slot="checkbox-group">
			{options.map((dp) => {
				const id = `data-point-${dp.id}`;
				const checked = dp.required || value.includes(dp.id);
				return (
					<Field key={dp.id} orientation="horizontal" data-disabled={dp.required || undefined}>
						<Checkbox
							id={id}
							checked={checked}
							disabled={dp.required}
							onCheckedChange={(next) =>
								onChange(next ? [...value, dp.id] : value.filter((v) => v !== dp.id))
							}
						/>
						<FieldLabel htmlFor={id} className="font-normal">
							{dp.label}
							{dp.required && <FieldDescription className="ml-auto text-xs">Always included</FieldDescription>}
						</FieldLabel>
					</Field>
				);
			})}
		</FieldGroup>
	);
}
