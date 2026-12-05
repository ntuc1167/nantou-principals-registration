import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** 後台密碼比對（伺服器端，密碼以雜湊儲存） */
export async function assertAdmin(password: string): Promise<boolean> {
  const pw = String(password ?? "").trim();
  if (!pw) return false;
  const { data } = await supabaseAdmin.rpc("verify_admin_password", { _password: pw });
  return data === true;
}

/** 報名是否開放（伺服器端再確認一次，前端狀態不可信） */
export async function isRegistrationOpen(): Promise<{ open: boolean; reason: string }> {
  const { data } = await supabaseAdmin
    .from("settings")
    .select("is_open, close_at")
    .eq("id", 1)
    .maybeSingle();
  if (!data) return { open: true, reason: "" };
  if (!data.is_open) return { open: false, reason: "目前報名已關閉，如需協助請洽承辦人。" };
  if (data.close_at && new Date(data.close_at).getTime() < Date.now()) {
    return { open: false, reason: "已超過報名截止時間，如需異動請洽承辦人。" };
  }
  return { open: true, reason: "" };
}

export function personKeyOf(category: string, town: string, unit: string, name: string): string {
  return `${category}|${town ?? ""}|${unit}|${name}`;
}

const NO_PLATE = ["none", "no", "沒有", "無車", "無", "n/a", "na", "x"];

export function cleanPlate(raw: string): string {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  if (NO_PLATE.includes(t.toLowerCase())) return "無";
  return t.replace(/\s+/g, "").toUpperCase();
}

export function validPhone(v: string): boolean {
  return /^09\d{8}$/.test(String(v ?? "").trim());
}

export function str(v: unknown, max = 120): string {
  return String(v ?? "").trim().slice(0, max);
}

/** 確認此人確實存在於通訊錄，並取回其統一編號 */
export async function lookupMember(
  category: string,
  town: string,
  unit: string,
  name: string,
): Promise<{ tax_id: string | null } | null> {
  let q = supabaseAdmin
    .from("directory_members")
    .select("tax_id")
    .eq("category", category)
    .eq("unit", unit)
    .eq("name", name);
  q = town ? q.eq("town", town) : q.is("town", null);
  const { data } = await q.maybeSingle();
  return data ? { tax_id: data.tax_id } : null;
}

export async function activityByCode(code: string) {
  const { data } = await supabaseAdmin
    .from("activities")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  return data;
}

export async function countForCode(code: string): Promise<number> {
  const { count } = await supabaseAdmin
    .from("registrations")
    .select("id", { count: "exact", head: true })
    .eq("activity_code", code);
  return count ?? 0;
}
