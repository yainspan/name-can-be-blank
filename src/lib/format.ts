const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const signedCurrency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", signDisplay: "exceptZero" });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export const formatCents = (cents: number) => currency.format(cents / 100);
export const formatSignedCents = (cents: number) => signedCurrency.format(cents / 100);

/** "2026-11" → "November 2026" */
export const formatMonth = (yearMonth: string) => monthFormat.format(new Date(`${yearMonth}-01T00:00:00Z`));

/** "2026-11-01" → "Nov 1, 2026" (date-only values are treated as UTC to avoid off-by-one days). */
export const formatDay = (isoDate: string) => dayFormat.format(new Date(`${isoDate}T00:00:00Z`));

export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));
