import { createServerFn } from "@tanstack/react-start";

export type PublicSettings = {
  is_open: boolean;
  close_at: string | null;
  announcement: string;
  contact_info: string;
};

const DEFAULTS: PublicSettings = {
  is_open: true,
  close_at: null,
  announcement: "",
  contact_info: "學管科 李沁慧　049-2222106#3075　t05596@gmail.com",
};

/** 讀取系統設定（永不回傳管理密碼），必要時建立唯一設定列 */
export const getSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("settings")
    .select("is_open, close_at, announcement, contact_info")
    .eq("id", 1)
    .maybeSingle();

  if (!data) {
    await supabaseAdmin.from("settings").insert({ id: 1 } as never);
    return DEFAULTS;
  }
  return {
    is_open: data.is_open,
    close_at: data.close_at,
    announcement: data.announcement ?? "",
    contact_info: data.contact_info ?? DEFAULTS.contact_info,
  } satisfies PublicSettings;
});

/** 後台密碼比對，只回傳布林值 */
export const verifyAdminPassword = createServerFn({ method: "POST" })
  .inputValidator((data: { password: string }) => ({ password: String(data.password ?? "") }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const pw = data.password.trim();
    if (!pw) return { ok: false };
    const { data: ok } = await supabaseAdmin.rpc("verify_admin_password", { _password: pw });
    return { ok: ok === true };
  });

/** 更新設定（需通過密碼驗證） */
export const saveSettings = createServerFn({ method: "POST" })
  .inputValidator(
    (data: {
      password: string;
      is_open: boolean;
      close_at: string | null;
      announcement: string;
      contact_info: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: ok } = await supabaseAdmin.rpc("verify_admin_password", {
      _password: String(data.password ?? "").trim(),
    });
    if (ok !== true) {
      return { ok: false as const, message: "密碼錯誤，請重新登入後台。" };
    }
    const patch = {
      id: 1,
      is_open: data.is_open,
      close_at: data.close_at,
      announcement: data.announcement,
      contact_info: data.contact_info,
    };
    const { error } = await supabaseAdmin.from("settings").upsert(patch as never);
    if (error) return { ok: false as const, message: `儲存失敗：${error.message}` };
    return { ok: true as const, message: "設定已儲存。" };
  });
