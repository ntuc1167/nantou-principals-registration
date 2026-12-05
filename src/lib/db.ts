import {
  listActivities,
  listCounts,
  listDirectoryOptions,
  getMyRegistration,
} from "./registry.functions";

export type Activity = {
  id: string;
  code: string;
  name: string;
  quota: number | null;
  sort_order: number;
  description: string | null;
  needs_bike_info: boolean;
  needs_water_declaration: boolean;
  is_active: boolean;
};

export type Registration = {
  id: string;
  person_key: string;
  category: string;
  town: string | null;
  unit: string;
  tax_id: string | null;
  name: string;
  phone: string | null;
  activity_code: string;
  activity_name: string;
  plate: string | null;
  height_cm: number | null;
  need_ebike: boolean;
  water_declared: boolean;
  source: string;
  created_at: string;
  updated_at: string;
};

export const ACT_COLORS = ["var(--yellow)", "var(--teal)", "var(--purple)", "var(--peach)"];

export function actColor(index: number): string {
  return ACT_COLORS[index % ACT_COLORS.length] as string;
}

export async function fetchActivities(): Promise<Activity[]> {
  return (await listActivities()) as Activity[];
}

export async function fetchCounts(): Promise<Record<string, number>> {
  return await listCounts();
}

export async function fetchCategories(): Promise<string[]> {
  const r = await listDirectoryOptions({ data: {} });
  return r.values;
}

export async function fetchTowns(category: string): Promise<string[]> {
  const r = await listDirectoryOptions({ data: { category } });
  return r.values;
}

export async function fetchUnits(category: string, town: string): Promise<string[]> {
  const r = await listDirectoryOptions({ data: { category, town } });
  return r.values;
}

export type Member = { name: string; registered: boolean; tax_id: string };

export async function fetchMembers(
  category: string,
  town: string,
  unit: string,
): Promise<Member[]> {
  const r = await listDirectoryOptions({ data: { category, town, unit } });
  const reg = new Set(r.members);
  return r.values.map((name) => ({
    name,
    registered: reg.has(name),
    tax_id: r.taxIds?.[name] ?? "",
  }));
}


export async function fetchRegistration(person: {
  category: string;
  town: string;
  unit: string;
  name: string;
}): Promise<Registration | null> {
  return (await getMyRegistration({ data: person })) as Registration | null;
}

export function remaining(act: Activity, count: number): number | null {
  if (act.quota == null) return null;
  return Math.max(0, act.quota - count);
}

export function isFull(act: Activity, count: number): boolean {
  return act.quota != null && count >= act.quota;
}

/** 報名是否開放（含截止時間判斷） */
export function openState(settings: { is_open: boolean; close_at: string | null }): {
  open: boolean;
  reason: string;
} {
  if (!settings.is_open) return { open: false, reason: "目前報名已關閉，如需協助請洽承辦人。" };
  if (settings.close_at && new Date(settings.close_at).getTime() < Date.now()) {
    return { open: false, reason: "已超過報名截止時間，如需異動請洽承辦人。" };
  }
  return { open: true, reason: "" };
}
