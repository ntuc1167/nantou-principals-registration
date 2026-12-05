import { createServerFn } from "@tanstack/react-start";

export type PublicActivity = {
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

export type PublicRegistration = {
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

type Identity = { category: string; town: string; unit: string; name: string };

const identityOf = (d: Partial<Identity>): Identity => ({
  category: String(d.category ?? "").trim().slice(0, 120),
  town: String(d.town ?? "").trim().slice(0, 120),
  unit: String(d.unit ?? "").trim().slice(0, 120),
  name: String(d.name ?? "").trim().slice(0, 120),
});

/* ---------------------------------- 公開讀取 ---------------------------------- */

export const listActivities = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("activities")
    .select(
      "id, code, name, quota, sort_order, description, needs_bike_info, needs_water_declaration, is_active",
    )
    .eq("is_active", true)
    .order("sort_order");
  return (data ?? []) as PublicActivity[];
});

export const listCounts = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("registrations").select("activity_code");
  const out: Record<string, number> = {};
  for (const r of data ?? []) out[r.activity_code] = (out[r.activity_code] ?? 0) + 1;
  return out;
});

/** 四層連動下拉選項；只回傳畫面所需欄位，不外流統一編號 */
export const listDirectoryOptions = createServerFn({ method: "POST" })
  .inputValidator((d: { category?: string; town?: string; unit?: string }) => ({
    category: String(d.category ?? "").trim().slice(0, 120),
    town: String(d.town ?? "").trim().slice(0, 120),
    unit: String(d.unit ?? "").trim().slice(0, 120),
  }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sorted = (v: (string | null)[]) =>
      Array.from(new Set(v.filter((x): x is string => !!x))).sort((a, b) =>
        a.localeCompare(b, "zh-Hant"),
      );

    if (!data.category) {
      const { data: rows } = await supabaseAdmin.from("directory_members").select("category");
      return { kind: "categories" as const, values: sorted((rows ?? []).map((r) => r.category)), members: [], taxIds: {} as Record<string, string> };
    }
    if (!data.town) {
      const { data: rows } = await supabaseAdmin
        .from("directory_members")
        .select("town")
        .eq("category", data.category);
      return { kind: "towns" as const, values: sorted((rows ?? []).map((r) => r.town)), members: [], taxIds: {} as Record<string, string> };
    }
    if (!data.unit) {
      const { data: rows } = await supabaseAdmin
        .from("directory_members")
        .select("unit")
        .eq("category", data.category)
        .eq("town", data.town);
      return { kind: "units" as const, values: sorted((rows ?? []).map((r) => r.unit)), members: [], taxIds: {} as Record<string, string> };
    }
    const { data: rows } = await supabaseAdmin
      .from("directory_members")
      .select("name, tax_id")
      .eq("category", data.category)
      .eq("town", data.town)
      .eq("unit", data.unit)
      .order("name");
    const names = (rows ?? []).map((r) => r.name);
    const taxIds: Record<string, string> = {};
    for (const r of rows ?? []) taxIds[r.name] = r.tax_id ?? "";
    let registered: string[] = [];
    if (names.length > 0) {
      const { data: regs } = await supabaseAdmin
        .from("registrations")
        .select("person_key")
        .eq("category", data.category)
        .eq("town", data.town)
        .eq("unit", data.unit);
      const keys = new Set((regs ?? []).map((r) => r.person_key));
      registered = names.filter((n) =>
        keys.has(`${data.category}|${data.town}|${data.unit}|${n}`),
      );
    }
    return { kind: "members" as const, values: names, members: registered, taxIds };
  });


/* --------------------------------- 報名／查詢 --------------------------------- */

export const getMyRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: Partial<Identity>) => identityOf(d))
  .handler(async ({ data }) => {
    if (!data.category || !data.unit || !data.name) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { personKeyOf } = await import("./registry.server");
    const { data: row } = await supabaseAdmin
      .from("registrations")
      .select("*")
      .eq("person_key", personKeyOf(data.category, data.town, data.unit, data.name))
      .maybeSingle();
    return (row as PublicRegistration) ?? null;
  });

export const createRegistration = createServerFn({ method: "POST" })
  .inputValidator(
    (d: Identity & {
      phone: string;
      activity_code: string;
      plate: string;
      height_cm: number | null;
      need_ebike: boolean;
      water_declared: boolean;
    }) => ({
      ...identityOf(d),
      phone: String(d.phone ?? "").trim().slice(0, 20),
      activity_code: String(d.activity_code ?? "").trim().slice(0, 40),
      plate: String(d.plate ?? "").trim().slice(0, 40),
      height_cm: d.height_cm == null ? null : Number(d.height_cm),
      need_ebike: !!d.need_ebike,
      water_declared: !!d.water_declared,
    }),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const helpers = await import("./registry.server");

    const state = await helpers.isRegistrationOpen();
    if (!state.open) return { ok: false as const, message: state.reason };

    const member = await helpers.lookupMember(data.category, data.town, data.unit, data.name);
    if (!member) return { ok: false as const, message: "查無此人員資料，請重新選擇類別、鄉鎮、單位與姓名。" };
    if (!helpers.validPhone(data.phone)) {
      return { ok: false as const, message: "手機格式錯誤，請輸入 09 開頭共 10 碼數字。" };
    }
    const plate = helpers.cleanPlate(data.plate);
    if (!plate) return { ok: false as const, message: "請填寫車牌號碼；未開車請填「無」。" };

    const act = await helpers.activityByCode(data.activity_code);
    if (!act || !act.is_active) return { ok: false as const, message: "請選擇有效的分組活動。" };
    if (act.needs_bike_info) {
      const h = Number(data.height_cm);
      if (!Number.isFinite(h) || h < 100 || h > 220) {
        return { ok: false as const, message: "身高請填 100～220 之間的數字（公分）。" };
      }
    }
    if (act.needs_water_declaration && !data.water_declared) {
      return { ok: false as const, message: "此組別涉及水域活動，請先勾選安全聲明才能送出。" };
    }

    const key = helpers.personKeyOf(data.category, data.town, data.unit, data.name);
    const { data: exists } = await supabaseAdmin
      .from("registrations")
      .select("activity_name")
      .eq("person_key", key)
      .maybeSingle();
    if (exists) {
      return {
        ok: false as const,
        message: `${data.name} 已於系統中完成報名（${exists.activity_name}），如需異動請至「查詢‧修改」頁面。`,
      };
    }

    if (act.quota != null && (await helpers.countForCode(act.code)) >= act.quota) {
      return { ok: false as const, message: `「${act.name}」已額滿，請改選其他組別。` };
    }

    const { data: inserted, error } = await supabaseAdmin
      .from("registrations")
      .insert({
        person_key: key,
        category: data.category,
        town: data.town || null,
        unit: data.unit,
        tax_id: member.tax_id,
        name: data.name,
        phone: data.phone.trim(),
        activity_code: act.code,
        activity_name: act.name,
        plate,
        height_cm: act.needs_bike_info ? Number(data.height_cm) : null,
        need_ebike: act.needs_bike_info ? data.need_ebike : false,
        water_declared: act.needs_water_declaration ? data.water_declared : false,
        source: "self",
      } as never)
      .select("id")
      .single();

    if (error) {
      return {
        ok: false as const,
        message:
          error.code === "23505"
            ? "此姓名已完成報名，請至「查詢‧修改」頁面調整。"
            : "送出失敗，請稍後再試。",
      };
    }

    // 併發防超額：若超出名額且自己是最後一筆則回滾
    if (act.quota != null) {
      const { data: rows } = await supabaseAdmin
        .from("registrations")
        .select("id")
        .eq("activity_code", act.code)
        .order("created_at", { ascending: true });
      const list = rows ?? [];
      if (list.length > act.quota && list[list.length - 1]?.id === inserted!.id) {
        await supabaseAdmin.from("registrations").delete().eq("id", inserted!.id);
        return { ok: false as const, message: "名額剛好被其他人取走，請改選其他組別。" };
      }
    }

    return { ok: true as const, message: "報名成功", activity_name: act.name, plate };
  });

export const updateMyRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: Identity & { activity_code: string; plate: string; phone: string }) => ({
    ...identityOf(d),
    activity_code: String(d.activity_code ?? "").trim().slice(0, 40),
    plate: String(d.plate ?? "").trim().slice(0, 40),
    phone: String(d.phone ?? "").trim().slice(0, 20),
  }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const helpers = await import("./registry.server");

    const state = await helpers.isRegistrationOpen();
    if (!state.open) return { ok: false as const, message: state.reason };
    if (!helpers.validPhone(data.phone)) {
      return { ok: false as const, message: "手機格式錯誤，請輸入 09 開頭共 10 碼數字。" };
    }
    const plate = helpers.cleanPlate(data.plate);
    if (!plate) return { ok: false as const, message: "請填寫車牌號碼；未開車請填「無」。" };

    const key = helpers.personKeyOf(data.category, data.town, data.unit, data.name);
    const { data: reg } = await supabaseAdmin
      .from("registrations")
      .select("*")
      .eq("person_key", key)
      .maybeSingle();
    if (!reg) return { ok: false as const, message: "查無報名資料。" };

    const act = await helpers.activityByCode(data.activity_code);
    if (!act || !act.is_active) return { ok: false as const, message: "請選擇有效的分組活動。" };
    if (act.code !== reg.activity_code && act.quota != null) {
      if ((await helpers.countForCode(act.code)) >= act.quota) {
        return { ok: false as const, message: `「${act.name}」已額滿，請改選其他組別。` };
      }
    }

    const { error } = await supabaseAdmin
      .from("registrations")
      .update({
        activity_code: act.code,
        activity_name: act.name,
        plate,
        phone: data.phone,
        height_cm: act.needs_bike_info ? reg.height_cm : null,
        need_ebike: act.needs_bike_info ? reg.need_ebike : false,
        water_declared: act.needs_water_declaration,
      })
      .eq("id", reg.id);
    if (error) return { ok: false as const, message: "儲存失敗，請稍後再試。" };
    return { ok: true as const, message: "已更新您的報名資料。" };
  });

export const cancelMyRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: Partial<Identity>) => identityOf(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const helpers = await import("./registry.server");
    const state = await helpers.isRegistrationOpen();
    if (!state.open) return { ok: false as const, message: state.reason };
    const key = helpers.personKeyOf(data.category, data.town, data.unit, data.name);
    const { error } = await supabaseAdmin.from("registrations").delete().eq("person_key", key);
    if (error) return { ok: false as const, message: "取消失敗，請稍後再試。" };
    return { ok: true as const, message: "已取消報名，名額已即時釋出。" };
  });

/* ----------------------------------- 後台 ----------------------------------- */

export type AdminSnapshot = {
  activities: PublicActivity[];
  registrations: PublicRegistration[];
  directory: { category: string; town: string | null; unit: string; tax_id: string | null; name: string }[];
};

export const adminSnapshot = createServerFn({ method: "POST" })
  .inputValidator((d: { password: string }) => ({ password: String(d.password ?? "") }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertAdmin } = await import("./registry.server");
    if (!(await assertAdmin(data.password))) {
      return { ok: false as const, message: "未授權，請重新登入後台。" };
    }
    const [acts, regs, dir] = await Promise.all([
      supabaseAdmin
        .from("activities")
        .select(
          "id, code, name, quota, sort_order, description, needs_bike_info, needs_water_declaration, is_active",
        )
        .order("sort_order"),
      supabaseAdmin.from("registrations").select("*").order("created_at", { ascending: true }),
      supabaseAdmin
        .from("directory_members")
        .select("category, town, unit, tax_id, name")
        .order("category"),
    ]);
    return {
      ok: true as const,
      data: {
        activities: (acts.data ?? []) as PublicActivity[],
        registrations: (regs.data ?? []) as PublicRegistration[],
        directory: (dir.data ?? []) as AdminSnapshot["directory"],
      },
    };
  });

export const adminUpdateRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: { password: string; id: string; activity_code: string; plate: string }) => ({
    password: String(d.password ?? ""),
    id: String(d.id ?? ""),
    activity_code: String(d.activity_code ?? "").trim().slice(0, 40),
    plate: String(d.plate ?? "").trim().slice(0, 40),
  }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const helpers = await import("./registry.server");
    if (!(await helpers.assertAdmin(data.password))) {
      return { ok: false as const, message: "未授權，請重新登入後台。" };
    }
    const { data: reg } = await supabaseAdmin
      .from("registrations")
      .select("id, activity_code")
      .eq("id", data.id)
      .maybeSingle();
    if (!reg) return { ok: false as const, message: "查無此報名紀錄。" };
    const act = await helpers.activityByCode(data.activity_code);
    if (!act) return { ok: false as const, message: "請選擇有效的分組活動。" };
    if (act.code !== reg.activity_code && act.quota != null) {
      if ((await helpers.countForCode(act.code)) >= act.quota) {
        return { ok: false as const, message: `「${act.name}」已額滿，無法轉入。` };
      }
    }
    const { error } = await supabaseAdmin
      .from("registrations")
      .update({
        activity_code: act.code,
        activity_name: act.name,
        plate: helpers.cleanPlate(data.plate),
      })
      .eq("id", data.id);
    if (error) return { ok: false as const, message: "儲存失敗，請稍後再試。" };
    return { ok: true as const, message: "已更新。" };
  });

export const adminDeleteRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: { password: string; id: string }) => ({
    password: String(d.password ?? ""),
    id: String(d.id ?? ""),
  }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertAdmin } = await import("./registry.server");
    if (!(await assertAdmin(data.password))) {
      return { ok: false as const, message: "未授權，請重新登入後台。" };
    }
    const { error } = await supabaseAdmin.from("registrations").delete().eq("id", data.id);
    if (error) return { ok: false as const, message: "刪除失敗，請稍後再試。" };
    return { ok: true as const, message: "已刪除。" };
  });

export const adminAddRegistration = createServerFn({ method: "POST" })
  .inputValidator(
    (d: Identity & { password: string; phone: string; activity_code: string; plate: string }) => ({
      ...identityOf(d),
      password: String(d.password ?? ""),
      phone: String(d.phone ?? "").trim().slice(0, 20),
      activity_code: String(d.activity_code ?? "").trim().slice(0, 40),
      plate: String(d.plate ?? "").trim().slice(0, 40),
    }),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const helpers = await import("./registry.server");
    if (!(await helpers.assertAdmin(data.password))) {
      return { ok: false as const, message: "未授權，請重新登入後台。" };
    }
    if (!helpers.validPhone(data.phone)) {
      return { ok: false as const, message: "手機格式錯誤，請輸入 09 開頭共 10 碼數字。" };
    }
    const plate = helpers.cleanPlate(data.plate);
    if (!plate) return { ok: false as const, message: "請填寫車牌號碼；未開車請填「無」。" };
    const member = await helpers.lookupMember(data.category, data.town, data.unit, data.name);
    if (!member) return { ok: false as const, message: "查無此人員資料。" };
    const act = await helpers.activityByCode(data.activity_code);
    if (!act) return { ok: false as const, message: "請選擇有效的分組活動。" };
    if (act.quota != null && (await helpers.countForCode(act.code)) >= act.quota) {
      return { ok: false as const, message: `「${act.name}」已額滿。` };
    }
    const { error } = await supabaseAdmin.from("registrations").insert({
      person_key: helpers.personKeyOf(data.category, data.town, data.unit, data.name),
      category: data.category,
      town: data.town || null,
      unit: data.unit,
      tax_id: member.tax_id,
      name: data.name,
      phone: data.phone,
      activity_code: act.code,
      activity_name: act.name,
      plate,
      source: "admin",
    } as never);
    if (error) {
      return {
        ok: false as const,
        message: error.code === "23505" ? "此人員已有報名紀錄，請於名單中修改。" : "新增失敗，請稍後再試。",
      };
    }
    return { ok: true as const, message: `已新增 ${data.name} 的報名。` };
  });

export const adminSaveActivity = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      password: string;
      id: string;
      name: string;
      quota: number | null;
      description: string;
      is_active: boolean;
      needs_bike_info: boolean;
      needs_water_declaration: boolean;
    }) => ({
      password: String(d.password ?? ""),
      id: String(d.id ?? ""),
      name: String(d.name ?? "").trim().slice(0, 120),
      quota: d.quota == null || Number.isNaN(Number(d.quota)) ? null : Math.max(0, Number(d.quota)),
      description: String(d.description ?? "").slice(0, 2000),
      is_active: !!d.is_active,
      needs_bike_info: !!d.needs_bike_info,
      needs_water_declaration: !!d.needs_water_declaration,
    }),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertAdmin } = await import("./registry.server");
    if (!(await assertAdmin(data.password))) {
      return { ok: false as const, message: "未授權，請重新登入後台。" };
    }
    if (!data.name) return { ok: false as const, message: "活動名稱不可空白。" };
    const { error } = await supabaseAdmin
      .from("activities")
      .update({
        name: data.name,
        quota: data.quota,
        description: data.description,
        is_active: data.is_active,
        needs_bike_info: data.needs_bike_info,
        needs_water_declaration: data.needs_water_declaration,
      })
      .eq("id", data.id);
    if (error) return { ok: false as const, message: "活動更新失敗，請稍後再試。" };
    return { ok: true as const, message: "已更新。" };
  });
