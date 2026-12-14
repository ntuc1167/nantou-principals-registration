import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toCSV, downloadCSV, parseCSV } from "@/lib/csv";
import { sortCategories, sortTownships } from "@/lib/townships";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "管理後台｜南投縣校長會議報名系統" },
      { name: "description", content: "南投縣校長會議報名系統管理後台。" },
      { property: "og:title", content: "管理後台｜南投縣校長會議報名系統" },
      { property: "og:description", content: "南投縣校長會議報名系統管理後台。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminPage,
});

type Reg = {
  id: string;
  member_id: string;
  gender: string;
  meal: string;
  stay_mode: string;
  phone: string | null;
  created_at: string;
  member: {
    id: string;
    township: string;
      directory_town: string | null;
    organization: string;
    name: string;
    title: string;
    email: string | null;
    phone: string | null;
    category: string;
    level: string;
  } | null;
};

type Invitation = {
  id: string;
  inviter_member_id: string;
  target_member_id: string;
  status: string;
  cross_gender: boolean;
  inviter_cross_note: string | null;
  accept_cross_note: string | null;
  created_at: string;
  responded_at: string | null;
  target_registered_at_create: boolean;
};

type Member = {
  id: string; township: string; directory_town: string | null; organization: string; name: string;
  title: string; gender: string | null; phone: string | null; email: string | null;
  category: string; level: string; source: string;
};

function AdminPage() {
  const [authed, setAuthed] = useState(false);
  const [adminToken, setAdminToken] = useState<string>("");
  const [pw, setPw] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"reg" | "invite" | "dir" | "unreg" | "auto" | "settings">("reg");
  const [autoStrategy, setAutoStrategy] = useState<"same_level" | "same_township" | "cross_township" | "random">("same_level");
  const [autoBusy, setAutoBusy] = useState(false);
  type AutoPair = { a_member_id: string; a_name: string; a_org: string; a_township: string; a_level: string; b_member_id: string; b_name: string; b_org: string; b_township: string; b_level: string; gender: string };
  type AutoUnpaired = { member_id: string; name: string; org: string; township: string; gender: string };
  const [autoPairs, setAutoPairs] = useState<AutoPair[]>([]);
  const [autoUnpaired, setAutoUnpaired] = useState<AutoUnpaired[]>([]);
  const [autoRemoved, setAutoRemoved] = useState<Set<string>>(new Set());
  const [regs, setRegs] = useState<Reg[]>([]);
  const [invs, setInvs] = useState<Invitation[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [assignments, setAssignments] = useState<Array<{ member_a_id: string; member_b_id: string; room_no: number | null; active: boolean }>>([]);
  const [event, setEvent] = useState<{ id: string; deadline: string | null; registration_open: boolean } | null>(null);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState<string>("");
  const [newInvA, setNewInvA] = useState("");
  const [newInvB, setNewInvB] = useState("");
  const [newInvCross, setNewInvCross] = useState(false);
  const [newInvNote, setNewInvNote] = useState("");


  useEffect(() => {
    const t = sessionStorage.getItem("nantou_admin_ok");
    if (t && t !== "1") {
      setAdminToken(t);
      setAuthed(true);
    } else if (t === "1") {
      sessionStorage.removeItem("nantou_admin_ok");
    }
  }, []);

  function handleSessionExpired() {
    sessionStorage.removeItem("nantou_admin_ok");
    setAdminToken("");
    setAuthed(false);
    setMsg("登入已過期，請重新登入");
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr("");
    const { data, error } = await supabase.rpc("admin_login", { pw });
    if (error) return setLoginErr("登入失敗：" + error.message);
    const res = data as { ok: boolean; token?: string; error?: string } | null;
    if (!res?.ok) {
      if (res?.error === "locked") return setLoginErr("已鎖定，請 10 分鐘後再試");
      return setLoginErr("密碼錯誤");
    }
    if (!res.token) return setLoginErr("登入失敗：未取得管理工作階段");
    sessionStorage.setItem("nantou_admin_ok", res.token);
    setAdminToken(res.token);
    setAuthed(true);
    setPw("");
  }

  function handleLogout() {
    sessionStorage.removeItem("nantou_admin_ok");
    setAdminToken("");
    setAuthed(false);
  }

  async function loadAll() {
    setLoading(true);
    const [r, i, m, e, a] = await Promise.all([
      supabase.from("registrations").select("*, member:directory_members(id,township,directory_town,organization,name,title,email,phone,category,level)").order("created_at", { ascending: false }),
      supabase.from("room_invitations").select("*").order("created_at", { ascending: false }),
      supabase.from("directory_members").select("id,township,directory_town,organization,name,title,gender,phone,email,category,level,source").order("category").order("township").order("organization").order("name"),
      supabase.from("event_settings").select("id,deadline,registration_open").limit(1).maybeSingle(),
      supabase.from("room_assignments").select("member_a_id,member_b_id,room_no,active").eq("active", true).order("room_no"),
    ]);
    if (r.data) setRegs(r.data as Reg[]);
    if (i.data) setInvs(i.data as Invitation[]);
    if (m.data) setMembers(m.data as Member[]);
    if (e.data) setEvent(e.data);
    if (a.data) setAssignments(a.data as Array<{ member_a_id: string; member_b_id: string; room_no: number | null; active: boolean }>);
    setLoading(false);
  }


  useEffect(() => { if (authed) void loadAll(); }, [authed]);

  const filteredRegs = useMemo(() => {
    const q = search.trim();
    if (!q) return regs;
    return regs.filter((r) => {
      const m = r.member;
      return [m?.name, m?.organization, m?.phone, r.phone, m?.email, r.stay_mode].some((v) => v && String(v).includes(q));
    });
  }, [regs, search]);

  const filteredMembers = useMemo(() => {
    const q = search.trim();
    if (!q) return members;
    return members.filter((m) => [m.name, m.organization, m.township, m.phone, m.email, m.title].some((v) => v && String(v).includes(q)));
  }, [members, search]);

  const stats = useMemo(() => {
    return {
      total: members.length,
      registered: regs.length,
      pending: invs.filter((i) => i.status === "pending").length,
      paired: regs.filter((r) => r.stay_mode === "paired").length / 2,
      pool: regs.filter((r) => r.stay_mode === "pool").length,
      cross: invs.filter((i) => i.cross_gender && i.status === "accepted").length,
    };
  }, [members, regs, invs]);

  const roomByMember = useMemo(() => {
    const map = new Map<string, { room_no: number | null; partner_id: string }>();
    for (const a of assignments) {
      map.set(a.member_a_id, { room_no: a.room_no, partner_id: a.member_b_id });
      map.set(a.member_b_id, { room_no: a.room_no, partner_id: a.member_a_id });
    }
    return map;
  }, [assignments]);


  type RpcRes = { ok: boolean; error?: string } | null;
  function handleRpcResult(res: RpcRes, errObj: { message: string } | null, okMsg?: string): boolean {
    if (errObj) { setMsg("操作失敗：" + errObj.message); return false; }
    if (!res?.ok) {
      if (res?.error === "unauthorized") { handleSessionExpired(); return false; }
      setMsg("操作失敗：" + (res?.error ?? "未知錯誤"));
      return false;
    }
    if (okMsg) setMsg(okMsg);
    return true;
  }

  async function deleteReg(r: Reg) {
    if (!confirm(`確定刪除 ${r.member?.name} 的報名？`)) return;
    setMsg("");
    const { data, error } = await supabase.rpc("admin_delete_registration", { admin_token: adminToken, p_reg_id: r.id, p_member_id: r.member_id });
    if (!handleRpcResult(data as RpcRes, error)) return;
    await loadAll();
  }

  async function cancelInvitation(iv: Invitation) {
    setMsg("");
    const { data, error } = await supabase.rpc("admin_cancel_invitation", { admin_token: adminToken, p_iv_id: iv.id });
    if (!handleRpcResult(data as RpcRes, error)) return;
    await loadAll();
  }

  async function deleteInvitation(iv: Invitation) {
    if (!confirm("確定永久刪除此邀請？若已配對，同時解除配對。")) return;
    setMsg("");
    const { data, error } = await supabase.rpc("admin_delete_invitation", { admin_token: adminToken, p_iv_id: iv.id });
    if (!handleRpcResult(data as RpcRes, error)) return;
    await loadAll();
  }

  async function createInvitation() {
    setMsg("");
    if (!newInvA || !newInvB) { setMsg("請選擇邀請人與被邀請人"); return; }
    if (newInvA === newInvB) { setMsg("邀請人與被邀請人不可相同"); return; }
    const a = members.find((m) => m.id === newInvA);
    const b = members.find((m) => m.id === newInvB);
    const cross = !!(a?.gender && b?.gender && a.gender !== b.gender);
    if (cross && !newInvCross) { setMsg("兩人性別不同，請勾選「異性合住」並確認說明"); return; }
    const { data, error } = await supabase.rpc("admin_create_invitation", {
      admin_token: adminToken,
      p_inviter_member_id: newInvA,
      p_target_member_id: newInvB,
      cross_gender: cross,
      cross_note: cross ? (newInvNote || "由管理員代建立") : "",
    });
    if (!handleRpcResult(data as RpcRes, error, "已建立邀請，待被邀請人於前台回覆")) return;
    setNewInvA(""); setNewInvB(""); setNewInvCross(false); setNewInvNote("");
    await loadAll();
  }


  async function saveDeadline(deadline: string) {
    if (!event) return;
    setMsg("");
    const { data, error } = await supabase.rpc("admin_save_deadline", { admin_token: adminToken, new_deadline: new Date(deadline).toISOString() });
    if (!handleRpcResult(data as RpcRes, error, "已儲存截止時間")) return;
    await loadAll();
  }
  async function toggleOpen() {
    if (!event) return;
    setMsg("");
    const { data, error } = await supabase.rpc("admin_toggle_registration_open", { admin_token: adminToken });
    if (!handleRpcResult(data as RpcRes, error)) return;
    await loadAll();
  }

  async function runAutoPreview() {
    setMsg("");
    setAutoBusy(true);
    try {
      const { data, error } = await supabase.rpc("admin_preview_auto_pairing", { admin_token: adminToken, strategy: autoStrategy });
      if (error) { setMsg("預覽失敗：" + error.message); return; }
      const res = data as { ok: boolean; error?: string; pairs?: AutoPair[]; unpaired?: AutoUnpaired[] } | null;
      if (!res?.ok) { setMsg("預覽失敗：" + (res?.error || "unknown")); return; }
      setAutoPairs(res.pairs || []);
      setAutoUnpaired(res.unpaired || []);
      setAutoRemoved(new Set());
    } finally {
      setAutoBusy(false);
    }
  }

  async function commitAutoPairing() {
    const pairs = autoPairs
      .filter((p) => !autoRemoved.has(p.a_member_id + "|" + p.b_member_id))
      .map((p) => ({ a: p.a_member_id, b: p.b_member_id }));
    if (pairs.length === 0) { setMsg("沒有可寫入的配對。"); return; }
    if (!confirm(`即將寫入 ${pairs.length} 組配對，確定？`)) return;
    setAutoBusy(true);
    try {
      const { data, error } = await supabase.rpc("admin_commit_auto_pairing", { admin_token: adminToken, pairs });
      if (error) { setMsg("寫入失敗：" + error.message); return; }
      const res = data as RpcRes & { created?: number };
      if (!handleRpcResult(res, null, `已成功寫入 ${res?.created ?? pairs.length} 組配對`)) return;
      setAutoPairs([]); setAutoUnpaired([]); setAutoRemoved(new Set());
      await loadAll();
    } finally {
      setAutoBusy(false);
    }
  }



  function exportRegistrations() {
    const rows = regs.map((r) => {
      const room = roomByMember.get(r.member_id);
      const partner = room ? members.find((mm) => mm.id === room.partner_id) : null;
      return [
        r.member?.township, r.member?.organization, r.member?.name, r.member?.title,
        r.gender === "M" ? "男" : "女", r.phone || r.member?.phone, r.member?.email,
        r.meal, r.stay_mode, partner?.name || "", room?.room_no ?? "",
        new Date(r.created_at).toLocaleString("zh-TW"),
      ];
    });
    downloadCSV(`報名資料_${new Date().toISOString().slice(0, 10)}.csv`,
      toCSV(["鄉鎮／類別", "單位／學校", "姓名", "職稱", "性別", "手機", "Email", "用餐", "住宿狀態", "室友", "房號", "報名時間"], rows));
  }

  function exportInvitations() {
    const nameOf = (id: string) => members.find((m) => m.id === id)?.name || id;
    const rows = invs.map((i) => [
      nameOf(i.inviter_member_id), nameOf(i.target_member_id),
      i.target_registered_at_create ? "是" : "否",
      i.status, i.cross_gender ? "是" : "否",
      i.inviter_cross_note, i.accept_cross_note,
      new Date(i.created_at).toLocaleString("zh-TW"),
      i.responded_at ? new Date(i.responded_at).toLocaleString("zh-TW") : "",
    ]);
    downloadCSV(`室友邀請_${new Date().toISOString().slice(0, 10)}.csv`,
      toCSV(["邀請人", "被邀請人", "被邀請人當時已報名", "狀態", "異性合住", "邀請方說明", "受邀方說明", "建立時間", "回覆時間"], rows));
  }
  function exportDirectory() {
    const rows = members.map((m) => [
      m.category, m.directory_town || m.township, m.organization, m.name, m.title,
      m.gender === "M" ? "男" : m.gender === "F" ? "女" : "",
      m.phone, m.email, m.level, m.source,
    ]);
    downloadCSV(`通訊錄_${new Date().toISOString().slice(0, 10)}.csv`,
      toCSV(["類別", "鄉鎮", "單位／學校", "姓名", "職稱", "性別", "完整手機", "Email", "校級", "來源"], rows));
  }

  const [replaceMode, setReplaceMode] = useState(false);
  type ImportPayloadRow = {
    category: string; township: string; directory_town: string; organization: string;
    name: string; title: string; gender: string; phone: string; email: string; level: string; source: string;
  };
  type PreviewResult = {
    would_insert: number; would_update: number; failed: number;
    errors: Array<{ row: number; error?: string; warning?: string }>;
    would_delete: Array<{ name: string; organization: string; township: string }>;
    protected_count: number; current_total: number;
  };
  const [pendingFileName, setPendingFileName] = useState<string>("");
  const [pendingPayload, setPendingPayload] = useState<ImportPayloadRow[] | null>(null);
  const [pendingReplaceMode, setPendingReplaceMode] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [confirmDelInput, setConfirmDelInput] = useState("");
  const [importing, setImporting] = useState(false);

  function clearPreview() {
    setPreview(null);
    setPendingPayload(null);
    setPendingFileName("");
    setConfirmDelInput("");
  }

  function parseCsvToPayload(text: string): ImportPayloadRow[] | null {
    const rows = parseCSV(text);
    if (rows.length < 2) { setMsg("CSV 無資料"); return null; }
    const [header, ...data] = rows;
    const headerText = header.join("|");
    const hasHeader = headerText.includes("姓名") && (headerText.includes("單位") || headerText.includes("學校"));
    const body = hasHeader ? data : rows;
    const isOriginalDirectory = hasHeader && header[0]?.includes("類別") && header[1]?.includes("鄉鎮") && header[2]?.includes("單位");
    return body.map((r) => {
      if (isOriginalDirectory) {
        const category = r[0] ?? "";
        const directoryTown = r[1] ?? "";
        return {
          category,
          township: category === "教育處" || category === "校外會" ? category : directoryTown,
          directory_town: directoryTown,
          organization: r[2] ?? "",
          name: r[3] ?? "",
          title: r[4] ?? "",
          gender: "",
          phone: r[5] ?? "",
          email: r[6] ?? "",
          level: "",
          source: r[9] ?? r[7] ?? "csv_import",
        };
      }
      return {
        category: r[0] ?? "",
        township: r[1] ?? r[0] ?? "",
        directory_town: r[1] ?? r[0] ?? "",
        organization: r[2] ?? "",
        name: r[3] ?? "",
        title: r[4] ?? "",
        gender: r[5] ?? "",
        phone: r[6] ?? "",
        email: r[7] ?? "",
        level: r[8] ?? "",
        source: r[9] ?? "",
      };
    });
  }

  async function handleSelectImportFile(file: File) {
    setMsg("");
    clearPreview();
    try {
      const text = await file.text();
      const payload = parseCsvToPayload(text);
      if (!payload) return;
      const { data: res, error } = await supabase.rpc("admin_import_directory", {
        admin_token: adminToken, rows: payload, replace_mode: replaceMode, p_dry_run: true,
      });
      if (error) { setMsg("預覽失敗：" + error.message); return; }
      const r = res as { ok: boolean; error?: string } & PreviewResult | null;
      if (!r?.ok) {
        if (r?.error === "unauthorized") { handleSessionExpired(); return; }
        setMsg("預覽失敗：" + (r?.error ?? "未知錯誤"));
        return;
      }
      setPendingPayload(payload);
      setPendingFileName(file.name);
      setPendingReplaceMode(replaceMode);
      setPreview({
        would_insert: r.would_insert ?? 0,
        would_update: r.would_update ?? 0,
        failed: r.failed ?? 0,
        errors: r.errors ?? [],
        would_delete: r.would_delete ?? [],
        protected_count: r.protected_count ?? 0,
        current_total: r.current_total ?? 0,
      });
      setConfirmDelInput("");
    } catch (e) {
      setMsg("讀取檔案失敗：" + (e instanceof Error ? e.message : String(e)));
    }
  }

  async function confirmImport() {
    if (!pendingPayload || !preview) return;
    setImporting(true);
    setMsg("");
    try {
      const { data: res, error } = await supabase.rpc("admin_import_directory", {
        admin_token: adminToken, rows: pendingPayload, replace_mode: pendingReplaceMode, p_dry_run: false,
      });
      if (error) { setMsg("匯入失敗：" + error.message); return; }
      const r = res as { ok: boolean; error?: string; inserted?: number; updated?: number; failed?: number; deleted?: number; protected?: number; errors?: Array<{ row: number; error?: string; warning?: string }> } | null;
      if (!r?.ok) {
        if (r?.error === "unauthorized") { handleSessionExpired(); return; }
        setMsg("匯入失敗：" + (r?.error ?? "未知錯誤"));
        return;
      }
      let m = `匯入完成：新增 ${r.inserted ?? 0} 筆、更新 ${r.updated ?? 0} 筆、失敗 ${r.failed ?? 0} 筆`;
      if (pendingReplaceMode) {
        m += `；刪除 ${r.deleted ?? 0} 筆、保留 ${r.protected ?? 0} 筆（因已報名或已有邀請／配對而跳過）`;
      }
      if (r.errors && r.errors.length > 0) {
        m += "\n" + r.errors.slice(0, 10).map((e) => `第 ${e.row} 列：${e.error ?? e.warning ?? ""}`).join("；");
      }
      setMsg(m);
      clearPreview();
      await loadAll();
    } finally {
      setImporting(false);
    }
  }


  if (!authed) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f5f4ef] p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm rounded-2xl border bg-white p-6 shadow-lg" style={{ borderColor: "#d9dfdb" }}>
          <h1 className="mb-3 text-xl font-black text-[#17362f]">管理後台登入</h1>
          <label className="block text-sm font-bold text-[#17362f]">管理密碼
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus className="mt-2 w-full rounded-xl border p-2.5" style={{ borderColor: "#cbd4cf" }} />
          </label>
          {loginErr && <p className="mt-2 text-sm text-[#ba4a4a]">{loginErr}</p>}
          <button className="mt-4 w-full rounded-xl bg-[#176b5b] px-4 py-2.5 font-black text-white">登入</button>
          <Link to="/" className="mt-3 block text-center text-xs text-[#5D5548] underline">← 回前台</Link>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f4ef] p-4 text-[#17362f]" style={{ fontFamily: '"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif' }}>
      <div className="mx-auto w-[min(1280px,100%)]">
        <header className="flex flex-wrap items-start justify-between gap-3 rounded-[22px] bg-[#17362f] p-5 text-white">
          <div>
            <h1 className="text-2xl font-black">管理後台</h1>
            <p className="mt-1 text-sm opacity-80">通訊錄、報名、邀請與配對管理</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-bold">← 回前台</Link>
            <button onClick={toggleOpen} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-bold">
              {event?.registration_open ? "關閉報名" : "重新開放報名"}
            </button>
            <button onClick={handleLogout} className="rounded-lg bg-[#ba4a4a] px-3 py-1.5 text-sm font-bold">登出</button>
          </div>
        </header>

        <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-6">
          {[
            ["通訊錄人員", stats.total],
            ["已報名", stats.registered],
            ["等待回覆", stats.pending],
            ["有效配對", Math.floor(stats.paired)],
            ["系統配對池", stats.pool],
            ["異性合住", stats.cross],
          ].map(([t, n]) => (
            <div key={t as string} className="rounded-2xl border bg-white p-3" style={{ borderColor: "#d9dfdb" }}>
              <div className="text-2xl font-[950]">{n}</div>
              <div className="text-xs text-[#5D5548]">{t}</div>
            </div>
          ))}
        </div>

        {msg && <div className="mt-3 rounded-xl bg-[#dff1eb] p-3 text-sm">{msg}</div>}

        <div className="mt-4 flex flex-wrap gap-2">
          {[["reg", "報名資料"], ["invite", "室友邀請"], ["dir", "通訊錄"], ["unreg", "未報名名單"], ["auto", "系統配房"], ["settings", "設定與匯出"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k as "reg" | "invite" | "dir" | "unreg" | "auto" | "settings")} className={`rounded-full border px-3 py-1.5 text-sm font-black ${tab === k ? "bg-[#176b5b] text-white border-[#176b5b]" : "bg-[#f2f5f2]"}`}>
              {l}
            </button>
          ))}
        </div>

        {loading && <div className="mt-4 text-sm text-[#5D5548]">載入中…</div>}

        {tab !== "settings" && tab !== "unreg" && (
          <div className="mt-3 flex gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜尋姓名／學校／手機…" className="flex-1 rounded-xl border p-2.5" style={{ borderColor: "#cbd4cf" }} />
          </div>
        )}

        {tab === "reg" && (
          <section className="mt-3 overflow-auto rounded-2xl border bg-white" style={{ borderColor: "#d9dfdb" }}>
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-[#edf3ef] text-[#36524a]">
                <tr>{["單位／學校", "人員", "性別", "手機", "Email", "用餐", "住宿", "房號", "報名時間", "操作"].map((h) => <th key={h} className="p-2.5 text-left">{h}</th>)}</tr>
              </thead>
              <tbody>
                {filteredRegs.map((r) => {
                  const room = roomByMember.get(r.member_id);
                  const partner = room ? members.find((mm) => mm.id === room.partner_id) : null;
                  return (
                  <tr key={r.id} className="border-t hover:bg-[#fafcfb]" style={{ borderColor: "#d9dfdb" }}>
                    <td className="p-2.5">{r.member?.township}｜{r.member?.organization}</td>
                    <td className="p-2.5">{r.member?.name}<div className="text-xs text-[#5D5548]">{r.member?.title}</div></td>
                    <td className="p-2.5">{r.gender === "M" ? "男" : "女"}</td>
                    <td className="p-2.5 font-mono">{r.phone || r.member?.phone}</td>
                    <td className="p-2.5">{r.member?.email}</td>
                    <td className="p-2.5">{r.meal}</td>
                    <td className="p-2.5">{r.stay_mode}</td>
                    <td className="p-2.5 font-mono font-bold text-[#176b5b]">{room?.room_no ?? ""}{partner && <div className="text-xs font-normal text-[#5D5548]">與 {partner.name}</div>}</td>
                    <td className="p-2.5 text-xs">{new Date(r.created_at).toLocaleString("zh-TW")}</td>
                    <td className="p-2.5"><button onClick={() => deleteReg(r)} className="rounded bg-[#ba4a4a] px-2 py-1 text-xs font-bold text-white">刪除</button></td>
                  </tr>
                  );
                })}
                {filteredRegs.length === 0 && <tr><td colSpan={10} className="p-8 text-center text-[#5D5548]">目前無資料</td></tr>}
              </tbody>
            </table>
          </section>

        )}

        {tab === "invite" && (
          <>
            <section className="mt-3 rounded-2xl border bg-white p-4" style={{ borderColor: "#d9dfdb" }}>
              <h3 className="mb-2 font-black text-[#17362f]">新增邀請（管理員代建立）</h3>
              <div className="grid gap-2 md:grid-cols-4">
                <select value={newInvA} onChange={(e) => setNewInvA(e.target.value)} className="rounded-xl border p-2" style={{ borderColor: "#cbd4cf" }}>
                  <option value="">邀請人（已報名）…</option>
                  {regs.map((r) => r.member && (
                    <option key={r.member_id} value={r.member_id}>{r.member.name}｜{r.member.organization}（{r.gender === "M" ? "男" : "女"}）</option>
                  ))}
                </select>
                <select value={newInvB} onChange={(e) => setNewInvB(e.target.value)} className="rounded-xl border p-2" style={{ borderColor: "#cbd4cf" }}>
                  <option value="">被邀請人（通訊錄）…</option>
                  {members.filter((m) => m.name).map((m) => (
                    <option key={m.id} value={m.id}>{m.name}｜{m.organization}（{m.gender === "M" ? "男" : m.gender === "F" ? "女" : "未填"}）</option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={newInvCross} onChange={(e) => setNewInvCross(e.target.checked)} />異性合住已知會
                </label>
                <input value={newInvNote} onChange={(e) => setNewInvNote(e.target.value)} placeholder="異性合住說明（選填）" className="rounded-xl border p-2" style={{ borderColor: "#cbd4cf" }} />
              </div>
              <button onClick={createInvitation} className="mt-3 rounded-xl bg-[#176b5b] px-4 py-2 text-sm font-black text-white">建立邀請</button>
            </section>

            <section className="mt-3 overflow-auto rounded-2xl border bg-white" style={{ borderColor: "#d9dfdb" }}>
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-[#edf3ef] text-[#36524a]">
                  <tr>{["房號", "邀請人", "被邀請人", "當時已報名", "狀態", "異性", "建立時間", "回覆時間", "操作"].map((h) => <th key={h} className="p-2.5 text-left">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {invs.map((i) => {
                    const a = members.find((m) => m.id === i.inviter_member_id);
                    const b = members.find((m) => m.id === i.target_member_id);
                    const room = i.status === "accepted" ? (roomByMember.get(i.inviter_member_id) || roomByMember.get(i.target_member_id)) : null;
                    return (
                      <tr key={i.id} className="border-t" style={{ borderColor: "#d9dfdb" }}>
                        <td className="p-2.5 font-mono font-bold text-[#176b5b]">{room?.room_no ?? ""}</td>
                        <td className="p-2.5">{a?.name}<div className="text-xs text-[#5D5548]">{a?.organization}</div></td>
                        <td className="p-2.5">{b?.name}<div className="text-xs text-[#5D5548]">{b?.organization}</div></td>
                        <td className="p-2.5">{i.target_registered_at_create ? "是" : "否"}</td>
                        <td className="p-2.5 font-bold">{i.status}</td>
                        <td className="p-2.5">{i.cross_gender ? "是" : ""}</td>
                        <td className="p-2.5 text-xs">{new Date(i.created_at).toLocaleString("zh-TW")}</td>
                        <td className="p-2.5 text-xs">{i.responded_at ? new Date(i.responded_at).toLocaleString("zh-TW") : ""}</td>
                        <td className="p-2.5">
                          <div className="flex gap-1">
                            {i.status === "pending" && (
                              <button onClick={() => cancelInvitation(i)} className="rounded bg-[#ef9d52] px-2 py-1 text-xs font-bold text-white">解除保留</button>
                            )}
                            <button onClick={() => deleteInvitation(i)} className="rounded bg-[#ba4a4a] px-2 py-1 text-xs font-bold text-white">刪除</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {invs.length === 0 && <tr><td colSpan={9} className="p-8 text-center text-[#5D5548]">目前無邀請</td></tr>}
                </tbody>
              </table>
            </section>
          </>
        )}


        {tab === "dir" && (
          <section className="mt-3 overflow-auto rounded-2xl border bg-white" style={{ borderColor: "#d9dfdb" }}>
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-[#edf3ef] text-[#36524a]">
                <tr>{["鄉鎮／類別", "單位／學校", "姓名", "職稱", "性別", "手機", "Email", "校級", "來源"].map((h) => <th key={h} className="p-2.5 text-left">{h}</th>)}</tr>
              </thead>
              <tbody>
                {filteredMembers.slice(0, 500).map((m) => (
                  <tr key={m.id} className="border-t" style={{ borderColor: "#d9dfdb" }}>
                    <td className="p-2.5">{m.township}</td>
                    <td className="p-2.5">{m.organization}</td>
                    <td className="p-2.5">{m.name || <span className="text-[#ba4a4a]">（未填）</span>}</td>
                    <td className="p-2.5">{m.title}</td>
                    <td className="p-2.5">{m.gender === "M" ? "男" : m.gender === "F" ? "女" : ""}</td>
                    <td className="p-2.5 font-mono">{m.phone}</td>
                    <td className="p-2.5">{m.email}</td>
                    <td className="p-2.5">{m.level}</td>
                    <td className="p-2.5 text-xs text-[#5D5548]">{m.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="p-2 text-xs text-[#5D5548]">顯示 {Math.min(filteredMembers.length, 500)} / {filteredMembers.length} 筆</div>
          </section>
        )}

        {tab === "unreg" && <UnregisteredTree members={members} regs={regs} />}

        {tab === "auto" && (
          <section className="mt-3 grid gap-4">
            <div className="rounded-2xl border bg-white p-5" style={{ borderColor: "#d9dfdb" }}>
              <h3 className="mb-2 font-black">系統配房（先預覽、確認後才寫入）</h3>
              <ul className="mb-3 list-disc pl-5 text-xs text-[#5D5548]">
                <li>只配「住宿方式＝系統配房（pool）」且尚未配對者。</li>
                <li>一律<b>同性別</b>配對；不會安排異性合住。</li>
                <li>單人房 / 不住宿 / 已配對者一律排除。</li>
                <li>奇數落單者會列於下方「未配對」清單，需由承辦人手動處理。</li>
                <li>預覽結果不會寫入資料庫；您可以逐組移除後再按「確認寫入」。</li>
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-sm font-bold">配對策略
                  <select value={autoStrategy} onChange={(e) => setAutoStrategy(e.target.value as typeof autoStrategy)} className="ml-2 rounded-xl border p-2 text-sm" style={{ borderColor: "#cbd4cf" }}>
                    <option value="same_level">同校級優先（國小配國小、國中配國中…）</option>
                    <option value="same_township">同鄉鎮優先</option>
                    <option value="cross_township">跨鄉鎮交錯（避免同鄉鎮全綁一起）</option>
                    <option value="random">隨機</option>
                  </select>
                </label>
                <button disabled={autoBusy} onClick={runAutoPreview} className="rounded-xl bg-[#2d678c] px-3 py-2 text-sm font-black text-white disabled:opacity-50">
                  {autoBusy ? "計算中…" : "產生預覽"}
                </button>
                {autoPairs.length > 0 && (
                  <button disabled={autoBusy} onClick={commitAutoPairing} className="rounded-xl bg-[#176b5b] px-3 py-2 text-sm font-black text-white disabled:opacity-50">
                    確認寫入 {autoPairs.filter((p) => !autoRemoved.has(p.a_member_id + "|" + p.b_member_id)).length} 組
                  </button>
                )}
              </div>
            </div>

            {autoPairs.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border bg-white p-3" style={{ borderColor: "#d9dfdb" }}>
                <div className="mb-2 text-sm font-black">預覽配對（{autoPairs.length} 組；男 {autoPairs.filter((p) => p.gender === "M").length}、女 {autoPairs.filter((p) => p.gender === "F").length}）</div>
                <table className="w-full min-w-[800px] text-sm">
                  <thead className="bg-[#f2f5f2] text-left">
                    <tr>
                      <th className="p-2">性別</th>
                      <th className="p-2">A（姓名 / 單位 / 鄉鎮 / 校級）</th>
                      <th className="p-2">B（姓名 / 單位 / 鄉鎮 / 校級）</th>
                      <th className="p-2">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {autoPairs.map((p) => {
                      const key = p.a_member_id + "|" + p.b_member_id;
                      const removed = autoRemoved.has(key);
                      return (
                        <tr key={key} className={`border-b ${removed ? "opacity-40" : ""}`} style={{ borderColor: "#eef1ee" }}>
                          <td className="p-2 font-black">{p.gender === "M" ? "男" : "女"}</td>
                          <td className="p-2"><b>{p.a_name}</b><div className="text-xs text-[#5D5548]">{p.a_org}｜{p.a_township}｜{p.a_level}</div></td>
                          <td className="p-2"><b>{p.b_name}</b><div className="text-xs text-[#5D5548]">{p.b_org}｜{p.b_township}｜{p.b_level}</div></td>
                          <td className="p-2">
                            <button onClick={() => setAutoRemoved((s) => { const ns = new Set(s); if (removed) ns.delete(key); else ns.add(key); return ns; })} className={`rounded-lg px-2 py-1 text-xs font-black ${removed ? "bg-[#cbd4cf] text-[#17362f]" : "bg-[#ba4a4a] text-white"}`}>
                              {removed ? "還原" : "移除"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {autoUnpaired.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border bg-white p-3" style={{ borderColor: "#d9dfdb" }}>
                <div className="mb-2 text-sm font-black text-[#ad461e]">未配對（{autoUnpaired.length} 人，需手動處理）</div>
                <table className="w-full min-w-[600px] text-sm">
                  <thead className="bg-[#f2f5f2] text-left"><tr><th className="p-2">性別</th><th className="p-2">姓名</th><th className="p-2">單位</th><th className="p-2">鄉鎮</th></tr></thead>
                  <tbody>
                    {autoUnpaired.map((u) => (
                      <tr key={u.member_id} className="border-b" style={{ borderColor: "#eef1ee" }}>
                        <td className="p-2 font-black">{u.gender === "M" ? "男" : "女"}</td>
                        <td className="p-2"><b>{u.name}</b></td>
                        <td className="p-2">{u.org}</td>
                        <td className="p-2">{u.township}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}


        {tab === "settings" && (
          <section className="mt-3 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border bg-white p-5" style={{ borderColor: "#d9dfdb" }}>
              <h3 className="mb-3 font-black">報名開關</h3>
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className="rounded-full px-3 py-1 text-sm font-black text-white"
                  style={{ background: event?.registration_open ? "#176b5b" : "#ba4a4a" }}
                >
                  {event?.registration_open ? "報名開放中" : "報名已關閉"}
                </span>
                <button
                  onClick={() => void toggleOpen()}
                  className="rounded-xl px-3 py-2 text-sm font-black text-white"
                  style={{ background: event?.registration_open ? "#ba4a4a" : "#176b5b" }}
                >
                  {event?.registration_open ? "關閉報名" : "重新開放報名"}
                </button>
              </div>
              <p className="mt-3 text-xs text-[#5D5548]">關閉後前台將無法送出新報名，已完成的報名不受影響。</p>
            </div>

            <div className="rounded-2xl border bg-white p-5" style={{ borderColor: "#d9dfdb" }}>
              <h3 className="mb-3 font-black">報名截止時間</h3>
              {event && (
                <div className="flex flex-wrap gap-2">
                  <input type="datetime-local" defaultValue={event.deadline ? new Date(event.deadline).toISOString().slice(0, 16) : ""} onChange={(e) => e.target.dataset.value = e.target.value} id="deadline_input" className="rounded-xl border p-2" style={{ borderColor: "#cbd4cf" }} />
                  <button onClick={() => {
                    const v = (document.getElementById("deadline_input") as HTMLInputElement).value;
                    if (v) void saveDeadline(v);
                  }} className="rounded-xl bg-[#176b5b] px-3 py-2 text-sm font-black text-white">儲存</button>
                </div>
              )}
              <p className="mt-3 text-xs text-[#5D5548]">目前狀態：{event?.registration_open ? "開放中" : "已關閉"}</p>
            </div>


            <div className="rounded-2xl border bg-white p-5" style={{ borderColor: "#d9dfdb" }}>
              <h3 className="mb-3 font-black">CSV 匯出</h3>
              <div className="grid gap-2">
                <button onClick={exportRegistrations} className="rounded-xl bg-[#176b5b] px-3 py-2 text-sm font-black text-white">匯出報名 CSV</button>
                <button onClick={exportInvitations} className="rounded-xl bg-[#2d678c] px-3 py-2 text-sm font-black text-white">匯出邀請 CSV</button>
                <button onClick={exportDirectory} className="rounded-xl bg-[#ef9d52] px-3 py-2 text-sm font-black text-white">匯出通訊錄 CSV</button>
              </div>
              <p className="mt-3 text-xs text-[#5D5548]">輸出 UTF-8 BOM，Excel 開啟不亂碼。</p>
            </div>

            <div className="rounded-2xl border bg-white p-5 md:col-span-2" style={{ borderColor: "#d9dfdb" }}>
              <h3 className="mb-3 font-black">通訊錄 CSV 匯入（新增／更新）</h3>
              <p className="mb-2 text-xs text-[#5D5548]">
                欄位順序可使用原始名單格式：類別、鄉鎮、單位／學校、姓名、職稱、手機、Email；或後台匯出格式。
                比對唯一鍵：(鄉鎮, 單位, 姓名)，對到即更新；CSV 該欄位為空則保留原值。
              </p>
              <label className="mb-2 flex items-center gap-2 text-sm text-[#17362f]">
                <input
                  type="checkbox"
                  checked={replaceMode}
                  onChange={(e) => { setReplaceMode(e.target.checked); clearPreview(); }}
                />
                本次為完整名單，清除不在名單中的舊資料（已報名者會保留，不會被刪除）
              </label>
              <input
                key={pendingFileName || "empty"}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSelectImportFile(f);
                  e.target.value = "";
                }}
                className="text-sm"
              />

              {preview && (() => {
                const delCount = preview.would_delete.length;
                const total = preview.current_total || 0;
                const ratio = total > 0 ? delCount / total : 0;
                const danger = ratio > 0.3;
                const needConfirmNumber = pendingReplaceMode && delCount > 0;
                const confirmOk = !needConfirmNumber || confirmDelInput.trim() === String(delCount);
                return (
                  <div className="mt-4 rounded-xl border-2 p-4" style={{ borderColor: "#ef9d52", background: "#fff8ef" }}>
                    <div className="mb-2 text-sm font-black text-[#17362f]">預覽：{pendingFileName}</div>
                    {danger && (
                      <div className="mb-3 rounded-lg border-2 border-red-500 bg-red-50 p-3 text-sm font-black text-red-700">
                        ⚠ 此次操作將刪除通訊錄中超過三成的資料（{delCount}／{total} 筆），請確認上傳的是完整名單而非部分名單。
                      </div>
                    )}
                    <ul className="mb-3 text-sm text-[#17362f]">
                      <li>將新增 <b>{preview.would_insert}</b> 筆</li>
                      <li>將更新 <b>{preview.would_update}</b> 筆</li>
                      <li>失敗 <b>{preview.failed}</b> 筆</li>
                      {pendingReplaceMode && (
                        <>
                          <li className="mt-1 text-red-700">將刪除 <b>{delCount}</b> 筆</li>
                          <li className="text-[#5D5548]">另有 {preview.protected_count} 筆因已報名或已有邀請／配對而保留</li>
                        </>
                      )}
                    </ul>
                    {pendingReplaceMode && delCount > 0 && (
                      <div className="mb-3 max-h-56 overflow-auto rounded-lg border bg-white p-2 text-xs" style={{ borderColor: "#d9dfdb" }}>
                        <div className="mb-1 font-black text-[#5D5548]">將被刪除的名單：</div>
                        <ul className="grid gap-0.5">
                          {preview.would_delete.map((d, i) => (
                            <li key={i}>{d.township}／{d.organization}／<b>{d.name}</b></li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {preview.failed > 0 && preview.errors.length > 0 && (
                      <div className="mb-3 rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-700">
                        <div className="mb-1 font-black">失敗原因（前 10 筆）：</div>
                        <ul>
                          {preview.errors.slice(0, 10).filter((e) => e.error).map((e, i) => (
                            <li key={i}>第 {e.row} 列：{e.error}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {needConfirmNumber && (
                      <label className="mb-3 block text-sm text-[#17362f]">
                        請在下方輸入將刪除的筆數「{delCount}」以確認：
                        <input
                          type="text"
                          value={confirmDelInput}
                          onChange={(e) => setConfirmDelInput(e.target.value.replace(/[^0-9]/g, ""))}
                          className="ml-2 w-24 rounded-lg border px-2 py-1"
                          style={{ borderColor: "#d9dfdb" }}
                          placeholder={String(delCount)}
                        />
                      </label>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!confirmOk || importing}
                        onClick={() => void confirmImport()}
                        className="rounded-xl px-4 py-2 text-sm font-black text-white disabled:opacity-40"
                        style={{ background: needConfirmNumber ? "#c0392b" : "#176b5b" }}
                      >
                        {importing ? "處理中…" : needConfirmNumber ? `確認刪除 ${delCount} 筆並匯入` : "確認匯入"}
                      </button>
                      <button
                        type="button"
                        onClick={clearPreview}
                        disabled={importing}
                        className="rounded-xl border px-4 py-2 text-sm font-black text-[#17362f] disabled:opacity-40"
                        style={{ borderColor: "#d9dfdb" }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                );
              })()}

            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function UnregisteredTree({ members, regs }: { members: Member[]; regs: Reg[] }) {
  const [openCat, setOpenCat] = useState<Set<string>>(new Set());
  const [openTown, setOpenTown] = useState<Set<string>>(new Set());
  const [openOrg, setOpenOrg] = useState<Set<string>>(new Set());

  const unregistered = useMemo(() => {
    const regIds = new Set(regs.map((r) => r.member_id));
    return members.filter((m) => !regIds.has(m.id));
  }, [members, regs]);

  const tree = useMemo(() => {
    // category -> township/directory town -> organization -> members[]
    const byCat = new Map<string, Map<string, Map<string, Member[]>>>();
    for (const m of unregistered) {
      const cat = m.category || m.township || "未分類";
      const town = m.directory_town || m.township || "未分類";
      const org = m.organization || "未分類";
      if (!byCat.has(cat)) byCat.set(cat, new Map());
      const tMap = byCat.get(cat);
      if (!tMap) continue;
      if (!tMap.has(town)) tMap.set(town, new Map());
      const oMap = tMap.get(town);
      if (!oMap) continue;
      if (!oMap.has(org)) oMap.set(org, []);
      const orgMembers = oMap.get(org);
      if (orgMembers) orgMembers.push(m);
    }
    return byCat;
  }, [unregistered]);

  const toggle = (s: Set<string>, setS: (v: Set<string>) => void, key: string) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key); else n.add(key);
    setS(n);
  };

  const cats = sortCategories([...tree.keys()]);
  const totalUnreg = unregistered.length;

  return (
    <section className="mt-3 rounded-2xl border bg-white p-4" style={{ borderColor: "#d9dfdb" }}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-black text-[#17362f]">未報名名單（{totalUnreg} 人）</h3>
        <div className="flex gap-2 text-xs">
          <button
            onClick={() => { setOpenCat(new Set(cats)); }}
            className="rounded-lg border px-2 py-1 font-bold"
            style={{ borderColor: "#cbd4cf" }}
          >展開全部類別</button>
          <button
            onClick={() => { setOpenCat(new Set()); setOpenTown(new Set()); setOpenOrg(new Set()); }}
            className="rounded-lg border px-2 py-1 font-bold"
            style={{ borderColor: "#cbd4cf" }}
          >全部收合</button>
        </div>
      </div>

      {totalUnreg === 0 && <div className="text-sm text-[#5D5548]">目前所有通訊錄成員都已完成報名。</div>}

      <ul className="space-y-1">
        {cats.map((cat) => {
          const townMap = tree.get(cat);
          if (!townMap) return null;
          const catCount = [...townMap.values()].reduce((s, om) => s + [...om.values()].reduce((a, arr) => a + arr.length, 0), 0);
          const catOpen = openCat.has(cat);
          const towns = sortTownships([...townMap.keys()]);
          return (
            <li key={cat} className="rounded-xl border" style={{ borderColor: "#e2e7e4" }}>
              <button
                onClick={() => toggle(openCat, setOpenCat, cat)}
                className="flex w-full items-center justify-between px-3 py-2 text-left font-black text-[#17362f]"
              >
                <span>{catOpen ? "▾" : "▸"} {cat}</span>
                <span className="text-sm text-[#ba4a4a]">{catCount} 人未報名</span>
              </button>
              {catOpen && (
                <ul className="border-t px-2 py-2" style={{ borderColor: "#eef1ef" }}>
                  {towns.map((town) => {
                    const orgMap = townMap.get(town);
                    if (!orgMap) return null;
                    const tKey = `${cat}|${town}`;
                    const tCount = [...orgMap.values()].reduce((a, arr) => a + arr.length, 0);
                    const tOpen = openTown.has(tKey);
                    const orgs = [...orgMap.keys()].sort((a, b) => a.localeCompare(b, "zh-Hant"));
                    return (
                      <li key={tKey} className="my-1 rounded-lg bg-[#f7faf8]">
                        <button
                          onClick={() => toggle(openTown, setOpenTown, tKey)}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm font-bold text-[#17362f]"
                        >
                          <span>{tOpen ? "▾" : "▸"} {town}</span>
                          <span className="text-xs text-[#ba4a4a]">{tCount} 人</span>
                        </button>
                        {tOpen && (
                          <ul className="px-3 pb-2">
                            {orgs.map((org) => {
                              const arr = orgMap.get(org) ?? [];
                              const oKey = `${cat}|${town}|${org}`;
                              const oOpen = openOrg.has(oKey);
                              return (
                                <li key={oKey} className="mt-1">
                                  <button
                                    onClick={() => toggle(openOrg, setOpenOrg, oKey)}
                                    className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-sm hover:bg-white"
                                  >
                                    <span className="text-[#2c4c43]">{oOpen ? "▾" : "▸"} {org}</span>
                                    <span className="text-xs text-[#5D5548]">{arr.length} 人</span>
                                  </button>
                                  {oOpen && (
                                    <ul className="ml-5 mt-1 space-y-0.5 text-sm text-[#17362f]">
                                      {arr.map((m) => (
                                        <li key={m.id} className="flex items-center gap-2">
                                          <span className="text-[#5D5548]">·</span>
                                          <span className="font-bold">{m.name}</span>
                                          {m.title && <span className="text-xs text-[#5D5548]">（{m.title}）</span>}
                                          {m.phone && <span className="text-xs text-[#5D5548]">{m.phone}</span>}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
