export function toRocDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear() - 1911;
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}/${m}/${day}`;
}

export function toRocDateTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${toRocDate(d)} ${hh}:${mm}`;
}

/** datetime-local 值（YYYY-MM-DDTHH:mm） */
export function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const NO_PLATE = ["none", "no", "沒有", "無車", "無", "n/a", "na", "x"];

export function normalizePlate(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  if (NO_PLATE.includes(t.toLowerCase())) return "無";
  return t.replace(/\s+/g, "").toUpperCase();
}

export function personKey(category: string, town: string, unit: string, name: string): string {
  return `${category}|${town ?? ""}|${unit}|${name}`;
}

export function isValidPhone(v: string): boolean {
  return /^09\d{8}$/.test(v.trim());
}

export function uniq(values: (string | null)[]): string[] {
  return Array.from(new Set(values.filter((v): v is string => !!v))).sort((a, b) =>
    a.localeCompare(b, "zh-Hant"),
  );
}
