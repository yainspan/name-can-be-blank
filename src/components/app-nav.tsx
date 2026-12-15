"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

const LINKS = [
	{ href: "/", label: "Statements" },
	{ href: "/settings", label: "Settings" },
];

export function AppNav() {
	const pathname = usePathname();
	return (
		<header className="border-b">
			<nav className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-4">
				<Link href="/" className="font-semibold">
					Statement Parser
				</Link>
				<div className="flex gap-1">
					{LINKS.map((l) => (
						<Link
							key={l.href}
							href={l.href}
							className={buttonVariants({ variant: pathname === l.href ? "secondary" : "ghost", size: "sm" })}
						>
							{l.label}
						</Link>
					))}
				</div>
			</nav>
		</header>
	);
}
