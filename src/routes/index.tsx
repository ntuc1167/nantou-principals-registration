import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import poster from "@/assets/poster.png.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "南投縣 115 學年度第一學期校長會議報名頁" },
      { name: "description", content: "南投縣 115 學年度第一學期校長會議 — 健康友善．熱忱共學。" },
      { property: "og:title", content: "南投縣 115 學年度第一學期校長會議報名頁" },
      { property: "og:description", content: "南投縣 115 學年度第一學期校長會議 — 健康友善．熱忱共學。" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: poster.url },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: poster.url },
    ],
  }),
  component: RegistrationPage,
});

type Member = {
  id: string;
  township: string;
  category: string;
  organization: string;
  name: string;
  title: string;
  gender: string | null;
  email: string | null;
  level: string;
};

type EventSettings = {
  event_title: string;
  academic_term: string | null;
  event_date_text: string | null;
  venue: string | null;
  address: string | null;
  registration_open: boolean;
  deadline: string | null;
  organizer: string | null;
  executor: string | null;
  coorganizer: string | null;
  contact_unit: string | null;
  contact_name: string | null;
  contact_mobile: string | null;
  contact_tel: string | null;
  contact_email: string | null;
};

type Registration = {
  id: string;
  member_id: string;
  gender: string;
  meal: string;
  stay_mode: string;
  created_at: string;
};

type Invitation = {
  id: string;
  inviter_member_id: string;
  target_member_id: string;
  status: string;
  cross_gender: boolean;
  inviter_cross_note?: string | null;
  created_at: string;
  responded_at?: string | null;
  cancel_reason?: string | null;
  my_role?: "inviter" | "target";
  other_name?: string | null;
  other_organization?: string | null;
  other_title?: string | null;
  other_township?: string | null;
  other_gender?: string | null;
};

type PendingNotice = {
  id: string;
  inviter_member_id: string;
  cross_gender: boolean;
  created_at: string;
  inviter_name: string | null;
  inviter_organization: string | null;
  inviter_title: string | null;
  inviter_township: string | null;
  inviter_gender: string | null;
};

const INVITE_ERR_MAP: Record<string, string> = {
  must_register_first: "請先完成報名，才能回應合住邀請。",
  inviter_not_registered: "邀請人尚未完成報名，請等對方完成報名後，您回到此頁再同意即可。",
  phone_mismatch: "手機號碼與您報名時填寫的不符，無法回應此邀請。",
  cross_gender_requires_consent: "異性合住需勾選同意並填寫關係說明。",
  already_paired: "此邀請已被其他配對取代。",
  already_responded: "此邀請已被回應或已被取代。",
  not_found: "查無邀請資料。",
  accept_invitation_invalid: "所選同意的邀請不屬於此身分或已失效。",
  target_not_registered: "被邀請人尚未完成報名。",
};

import { TOWNSHIP_ORDER } from "@/lib/townships";

function fmtDeadline(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function maskPhone(p: string | null | undefined): string {
  if (!p) return "";
  if (p.length !== 10) return p;
  return p.slice(0, 4) + "***" + p.slice(7);
}

function RegistrationPage() {
  const [event, setEvent] = useState<EventSettings | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [regs, setRegs] = useState<Array<Registration & { member: Member }>>([]);
  const [pairedIds, setPairedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);


  const [selTownship, setSelTownship] = useState("");
  const [selOrg, setSelOrg] = useState("");
  const [selMemberId, setSelMemberId] = useState("");
  const [gender, setGender] = useState<"M" | "F" | "">("");
  const [title, setTitle] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [meal, setMeal] = useState<"葷" | "素" | "">("");
  const [stayMode, setStayMode] = useState<"pool" | "invite" | "single" | "none" | "">("");
  const [inviteTargetId, setInviteTargetId] = useState("");
  const [inviteSearch, setInviteSearch] = useState("");
  const [inviteTownship, setInviteTownship] = useState("");
  const [inviteOrg, setInviteOrg] = useState("");
  const [crossConsent, setCrossConsent] = useState(false);
  const [crossNote, setCrossNote] = useState("");
  const [declaredCross, setDeclaredCross] = useState<"" | "same" | "cross">("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error" | "info"; text: string; hint?: string } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Custom-add flow
  const [customOpen, setCustomOpen] = useState(false);
  const [cAddName, setCAddName] = useState("");
  const [cAddTitle, setCAddTitle] = useState("");
  const [cAddTown, setCAddTown] = useState("");
  const [cAddOrg, setCAddOrg] = useState("");
  const [cAddGender, setCAddGender] = useState<"M" | "F" | "">("");
  const [cAddBusy, setCAddBusy] = useState(false);

  const [queryPhone, setQueryPhone] = useState("");
  const [queryName, setQueryName] = useState("");
  const [myReg, setMyReg] = useState<(Registration & { member: Member }) | null>(null);
  const [myMemberId, setMyMemberId] = useState<string>("");
  const [myInvitations, setMyInvitations] = useState<Invitation[]>([]);
  const [invBusy, setInvBusy] = useState<string>("");
  // Per-invitation cross-note draft (for target-accept flow)
  const [invNotes, setInvNotes] = useState<Record<string, string>>({});
  const [invConsent, setInvConsent] = useState<Record<string, boolean>>({});
  // Pending invitations targeting the currently-selected identity (pre-registration disclosure)
  const [pendingNotices, setPendingNotices] = useState<PendingNotice[]>([]);
  // Client-side decisions before submit: accept one id, reject a set of ids
  const [preAcceptId, setPreAcceptId] = useState<string>("");
  const [preRejectIds, setPreRejectIds] = useState<Set<string>>(new Set());
  // Cross-note & consent for the accepted invitation (only used if it turns out to be cross-gender)
  const [preAcceptNote, setPreAcceptNote] = useState<string>("");
  const [preAcceptConsent, setPreAcceptConsent] = useState<boolean>(false);

  async function loadAll() {
    setLoading(true);
    const [ev, mem, rg, ra] = await Promise.all([
      supabase.from("event_settings").select("*").limit(1).maybeSingle(),
      supabase.from("directory_members").select("id,township,category,organization,name,title,gender,email,level").eq("active", true).order("township").order("organization").order("name"),
      supabase.from("registrations").select("*, member:directory_members(id,township,category,organization,name,title,gender,email,level)").order("created_at", { ascending: false }),
      supabase.from("room_assignments").select("member_a_id,member_b_id").eq("active", true),
    ]);
    if (ev.data) setEvent(ev.data as EventSettings);
    if (mem.data) setMembers(mem.data as Member[]);
    if (rg.data) setRegs(rg.data as Array<Registration & { member: Member }>);
    if (ra.data) {
      const s = new Set<string>();
      for (const row of ra.data as Array<{ member_a_id: string; member_b_id: string }>) {
        s.add(row.member_a_id); s.add(row.member_b_id);
      }
      setPairedIds(s);
    }
    setLoading(false);
  }

  useEffect(() => { void loadAll(); }, []);

  const townships = useMemo(() => {
    const set = new Set(members.map((m) => m.township));
    return TOWNSHIP_ORDER.filter((t) => set.has(t)).concat([...set].filter((t) => !TOWNSHIP_ORDER.includes(t)));
  }, [members]);

  const orgs = useMemo(() => {
    if (!selTownship) return [];
    const set = new Set(members.filter((m) => m.township === selTownship).map((m) => m.organization));
    return [...set].sort();
  }, [members, selTownship]);

  const namesInOrg = useMemo(() => {
    if (!selTownship || !selOrg) return [];
    return members.filter((m) => m.township === selTownship && m.organization === selOrg);
  }, [members, selTownship, selOrg]);

  const selectedMember = useMemo(() => members.find((m) => m.id === selMemberId) || null, [members, selMemberId]);

  useEffect(() => {
    if (selectedMember) {
      setName(selectedMember.name);
      setTitle(selectedMember.title);
      setEmail(selectedMember.email || "");
      if (selectedMember.gender === "M" || selectedMember.gender === "F") setGender(selectedMember.gender);
    }
  }, [selectedMember]);

  // Load pending invitations targeting this identity (full details of inviter for display)
  useEffect(() => {
    let cancelled = false;
    if (!selMemberId) {
      setPendingNotices([]); setPreAcceptId(""); setPreRejectIds(new Set());
      setPreAcceptNote(""); setPreAcceptConsent(false);
      return;
    }
    (async () => {
      const { data } = await supabase.rpc("get_pending_invitations_for_member", { p_member_id: selMemberId });
      if (cancelled) return;
      const res = data as { ok: boolean; invitations?: PendingNotice[] } | null;
      setPendingNotices(res?.ok ? (res.invitations || []) : []);
      // Reset any prior decisions for the new identity
      setPreAcceptId(""); setPreRejectIds(new Set());
      setPreAcceptNote(""); setPreAcceptConsent(false);
    })();
    return () => { cancelled = true; };
  }, [selMemberId]);

  const registeredIds = useMemo(() => new Set(regs.map((r) => r.member_id)), [regs]);
  const alreadyRegistered = !!selMemberId && registeredIds.has(selMemberId);

  const inviteTownships = useMemo(() => {
    const set = new Set(members.filter((m) => m.id !== selMemberId && !pairedIds.has(m.id)).map((m) => m.township));
    return TOWNSHIP_ORDER.filter((t) => set.has(t)).concat([...set].filter((t) => !TOWNSHIP_ORDER.includes(t)));
  }, [members, selMemberId, pairedIds]);

  const inviteOrgs = useMemo(() => {
    if (!inviteTownship) return [];
    const set = new Set(members.filter((m) => m.township === inviteTownship && m.id !== selMemberId && !pairedIds.has(m.id)).map((m) => m.organization));
    return [...set].sort();
  }, [members, inviteTownship, selMemberId, pairedIds]);


  const roommateCandidates = useMemo(() => {
    if (stayMode !== "invite") return [];
    const q = inviteSearch.trim();
    let list = members.filter((m) => m.id !== selMemberId && !pairedIds.has(m.id));
    if (q) {
      list = list.filter((m) => m.name.includes(q) || m.organization.includes(q) || m.township.includes(q) || m.title.includes(q));
    } else {
      if (inviteTownship) list = list.filter((m) => m.township === inviteTownship);
      if (inviteOrg) list = list.filter((m) => m.organization === inviteOrg);
    }
    return list.sort((a, b) => (registeredIds.has(b.id) ? 1 : 0) - (registeredIds.has(a.id) ? 1 : 0));
  }, [members, stayMode, inviteSearch, inviteTownship, inviteOrg, selMemberId, registeredIds, pairedIds]);


  const inviteTarget = useMemo(() => members.find((m) => m.id === inviteTargetId) || null, [members, inviteTargetId]);
  // Cross-gender detection:
  //  - both genders known → compare
  //  - target gender unknown → use user-declared value ("cross" = cross-gender)
  const targetGenderKnown = !!(inviteTarget && inviteTarget.gender);
  const isCrossGender = !!inviteTarget && (
    targetGenderKnown
      ? (!!gender && inviteTarget!.gender !== gender)
      : declaredCross === "cross"
  );

  // --- Pre-registration invitation decision helpers ---
  const acceptedNotice = useMemo(
    () => pendingNotices.find((n) => n.id === preAcceptId) || null,
    [pendingNotices, preAcceptId]
  );
  // Cross-gender for the invitation the user chose to accept.
  // Both parties may still be filling out gender; treat unknown-vs-known as not-cross until known.
  const acceptedInviterCross = !!acceptedNotice && !!acceptedNotice.inviter_gender && !!gender && acceptedNotice.inviter_gender !== gender;
  const undecidedCount = pendingNotices.filter((n) => n.id !== preAcceptId && !preRejectIds.has(n.id)).length;
  const hasPending = pendingNotices.length > 0;
  const hasAcceptedPending = !!preAcceptId;


  const phoneValid = /^09\d{8}$/.test(phone);
  const emailValid = email === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const deadlinePassed = event?.deadline ? new Date(event.deadline).getTime() < Date.now() : false;
  const registrationOpen = event?.registration_open && !deadlinePassed;

  function jumpToTop() {
    setTimeout(() => document.getElementById("form-message")?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  }
  function setErr(text: string, hint?: string) {
    setMessage({ type: "error", text, hint });
    jumpToTop();
  }

  function validate(): string | null {
    if (!selMemberId) return "尚未選擇身分：請先選「鄉鎮 → 單位 → 姓名」，或使用「＋ 找不到？新增身分」建立。";
    if (alreadyRegistered) return "此身分已完成報名。若要修改或刪除，請至下方「我的報名（查詢／修改／查看邀請）」以姓名＋手機查詢。";
    if (!name.trim()) return "姓名為必填。";
    if (gender !== "M" && gender !== "F") return "請選擇性別（男／女）。";
    if (email && !emailValid) return "Email 格式不正確，例如：name@example.com。";
    if (!phoneValid) return "手機格式錯誤，請輸入 09 開頭共 10 碼。";
    if (meal !== "葷" && meal !== "素") return "請選擇用餐（葷／素）。";
    if (hasPending && undecidedCount > 0) return `您有 ${undecidedCount} 筆合住邀請尚未決定，請於上方「有人邀請您合住」逐筆選擇同意或不同意。`;
    if (hasAcceptedPending) {
      if (acceptedInviterCross && (!preAcceptConsent || preAcceptNote.trim().length < 2)) {
        return "所選同意的邀請為異性合住：需勾選同意合住並填寫關係說明（例：夫妻／家人／已徵得雙方同意）。";
      }
    } else {
      if (!stayMode) return "請選擇住宿方式。";
      if (stayMode === "invite" && !inviteTargetId) return "已選擇「發送合住邀請」，請於候選清單中挑選對象。";
      if (stayMode === "invite" && isCrossGender && (!crossConsent || crossNote.trim().length < 2)) {
        return "所選室友為異性：需勾選同意合住，並填寫關係說明（例：夫妻／家人／已徵得雙方同意）。";
      }
    }
    return null;
  }

  function openConfirm(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const err = validate();
    if (err) return setErr(err);
    setConfirmOpen(true);
  }

  async function loadMyInvitations(name_: string, phone_: string): Promise<Invitation[]> {
    const { data } = await supabase.rpc("get_my_invitations", { p_name: name_, p_phone: phone_ });
    const res = data as { ok: boolean; member_id?: string; invitations?: Invitation[]; error?: string } | null;
    if (!res?.ok) return [];
    setMyMemberId(res.member_id || "");
    const list = res.invitations || [];
    setMyInvitations(list);
    return list;
  }

  async function doSubmit() {
    setConfirmOpen(false);
    setSubmitting(true);
    try {
      const effectiveStayMode = hasAcceptedPending ? "invite" : stayMode;
      const rejectIds = Array.from(preRejectIds);
      const { data: rd, error } = await supabase.rpc("submit_registration", {
        p_member_id: selMemberId,
        phone,
        name,
        title,
        gender,
        email: email || "",
        meal,
        stay_mode: effectiveStayMode,
        p_invite_target_id: !hasAcceptedPending && stayMode === "invite" && inviteTargetId ? inviteTargetId : undefined,
        cross_consent: hasAcceptedPending ? preAcceptConsent : crossConsent,
        cross_note: hasAcceptedPending
          ? (acceptedInviterCross ? preAcceptNote.trim() : undefined)
          : (isCrossGender ? crossNote.trim() : undefined),
        p_declared_cross: !hasAcceptedPending && stayMode === "invite" && !targetGenderKnown && declaredCross === "cross",
        p_accept_invitation_id: preAcceptId || undefined,
        p_reject_invitation_ids: rejectIds.length ? rejectIds : undefined,
      });
      if (error) throw new Error(error.message);
      const res = rd as { ok: boolean; error?: string; registration_id?: string; invitation_id?: string } | null;
      if (!res?.ok) {
        const code = res?.error || "unknown";
        const map: Record<string, string> = {
          already_registered_phone_mismatch: "此身分已被其他手機號碼登記過報名，如有疑問請聯繫承辦人。",
          invalid_phone: "手機格式錯誤，請輸入 09 開頭共 10 碼。",
          invalid_gender: "請選擇性別（男／女）。",
          invalid_meal: "請選擇用餐（葷／素）。",
          invalid_stay_mode: "請選擇住宿方式。",
          cross_gender_requires_consent: "所選室友為異性：需勾選同意合住並填寫關係說明。",
          accept_invitation_invalid: "所選同意的邀請已失效或不屬於此身分，請重新查詢。",
          inviter_not_registered: "邀請人尚未完成報名，暫時無法完成配對。您已完成報名，請待對方報名後至下方「我的報名」再同意。",
          missing_member: "尚未選擇身分。",
        };
        throw new Error(map[code] || `送出失敗（${code}）`);
      }

      // Save query keys so 我的報名 section shows this registration and any pending invitations
      const submittedName = name;
      const submittedPhone = phone;
      setQueryName(submittedName);
      setQueryPhone(submittedPhone);

      // Fetch pending invitations for this newly-registered user (uses phone binding)
      const invList = await loadMyInvitations(submittedName, submittedPhone);
      const pendingForMe = invList.filter((iv) => iv.my_role === "target" && iv.status === "pending");

      let extra = "";
      if (stayMode === "invite" && !pendingForMe.length) extra = "系統已建立合住邀請，待對方登入報名時同意即完成配對。";
      if (pendingForMe.length) extra = `您有 ${pendingForMe.length} 筆待回覆的合住邀請，請至下方「我的報名」逐筆同意或拒絕。`;
      setMessage({ type: "ok", text: "報名成功！" + (extra ? " " + extra : "") });

      jumpToTop();
      setSelTownship(""); setSelOrg(""); setSelMemberId("");
      setName(""); setTitle(""); setGender(""); setEmail(""); setPhone("");
      setMeal(""); setStayMode(""); setInviteTargetId(""); setInviteSearch("");
      setInviteTownship(""); setInviteOrg("");
      setCrossConsent(false); setCrossNote(""); setDeclaredCross("");
      // set myReg after loadAll so it's fresh
      await loadAll();
      setTimeout(() => document.getElementById("mine")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      setErr("送出失敗", m);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitCustomAdd() {
    if (!cAddName.trim() || !cAddTown.trim() || !cAddOrg.trim()) {
      return setErr("新增身分：鄉鎮、單位、姓名為必填。");
    }
    setCAddBusy(true);
    try {
      const { data, error } = await supabase.from("directory_members").insert({
        township: cAddTown.trim(),
        category: cAddTown.trim(),
        organization: cAddOrg.trim(),
        name: cAddName.trim(),
        title: cAddTitle.trim(),
        gender: cAddGender || null,
        level: "other",
        source: "self_add",
        active: true,
      }).select().single();
      if (error) throw error;
      await loadAll();
      setSelTownship(data.township);
      setSelOrg(data.organization);
      setSelMemberId(data.id);
      setCustomOpen(false);
      setCAddName(""); setCAddTitle(""); setCAddTown(""); setCAddOrg(""); setCAddGender("");
      setMessage({ type: "ok", text: `已新增「${data.name}」，請繼續完成下方報名資料。新增者亦會出現在其他人的室友候選清單中。` });
      jumpToTop();
    } catch (err) {
      const e = err as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown } | null;
      const parts: string[] = [];
      if (e && typeof e === "object") {
        if (e.message) parts.push(String(e.message));
        if (e.code) parts.push(`代碼：${String(e.code)}`);
        if (e.details) parts.push(`欄位：${String(e.details)}`);
        if (e.hint) parts.push(`提示：${String(e.hint)}`);
      }
      const msg = parts.length ? parts.join("｜") : (err instanceof Error ? err.message : (() => { try { return JSON.stringify(err); } catch { return String(err); } })());
      setErr("新增失敗", msg);
    } finally {
      setCAddBusy(false);
    }
  }

  async function handleQuery(e: React.FormEvent) {
    e.preventDefault();
    setMyReg(null); setMyInvitations([]); setMyMemberId("");
    if (!/^09\d{8}$/.test(queryPhone) || !queryName.trim()) {
      return setErr("請輸入姓名與 09 開頭共 10 碼手機。");
    }
    const { data } = await supabase.rpc("get_my_invitations", { p_name: queryName.trim(), p_phone: queryPhone });
    const res = data as { ok: boolean; member_id?: string; invitations?: Invitation[]; error?: string } | null;
    if (!res?.ok || !res.member_id) return setErr("查無資料", "請確認姓名與手機是否與報名時輸入一致（僅可查詢已完成報名者）。");
    setMyMemberId(res.member_id);
    setMyInvitations(res.invitations || []);
    const match = regs.find((r) => r.member_id === res.member_id);
    if (match) setMyReg(match);
    if (!match && (!res.invitations || res.invitations.length === 0)) {
      setMessage({ type: "info", text: "此人尚未報名，也沒有邀請紀錄。" });
    }
  }

  async function handleDeleteMy() {
    if (!myReg) return;
    if (!confirm("確定要刪除您的報名嗎？相關邀請與配對將一併移除。")) return;
    const { data, error } = await supabase.rpc("delete_own_registration", { p_member_id: myReg.member_id, phone: queryPhone });
    if (error) return setErr("刪除失敗", error.message);
    const res = data as { ok: boolean; error?: string } | null;
    if (!res?.ok) {
      const map: Record<string, string> = {
        phone_mismatch: "手機號碼與報名資料不符，無法刪除。",
        not_found: "查無此報名紀錄。",
      };
      return setErr("刪除失敗", map[res?.error || ""] || res?.error || "未知錯誤");
    }
    setMyReg(null); setMyInvitations([]);
    setMessage({ type: "ok", text: "已刪除您的報名。" });
    await loadAll();
  }


  async function respondInvitation(ivId: string, action: "accept" | "reject") {
    const iv = myInvitations.find((x) => x.id === ivId);
    if (!iv) return;
    const note = invNotes[ivId]?.trim() || "";
    setInvBusy(ivId);
    try {
      const { data, error } = await supabase.rpc("respond_room_invitation", {
        p_iv_id: ivId, caller_phone: queryPhone, action,
        cross_note: action === "accept" && note ? note : undefined,
      });
      if (error) throw new Error(error.message);
      const res = data as { ok: boolean; status?: string; error?: string };
      if (!res.ok) {
        const zh = INVITE_ERR_MAP[res.error || ""] || res.error || "未知錯誤";
        throw new Error(zh);
      }
      const msg = res.status === "paired" ? "已同意並完成配對！" : res.status === "rejected" ? "已拒絕邀請。" : "已更新。";
      setMessage({ type: "ok", text: msg });
      await loadAll();
      if (queryName && queryPhone) await loadMyInvitations(queryName.trim(), queryPhone);
    } catch (err) {
      setErr("操作失敗", err instanceof Error ? err.message : String(err));
    } finally {
      setInvBusy("");
    }
  }

  async function cancelMyInvitation(ivId: string) {
    if (!confirm("確定取消這個邀請？")) return;
    const { data, error } = await supabase.rpc("cancel_room_invitation", { p_iv_id: ivId, caller_phone: queryPhone });
    if (error) return setErr("取消失敗", error.message);
    const res = data as { ok: boolean; error?: string };
    if (!res.ok) return setErr("取消失敗", res.error);
    setMessage({ type: "ok", text: "已取消邀請。" });
    await loadAll();
    if (queryName && queryPhone) await loadMyInvitations(queryName.trim(), queryPhone);
  }

  const stayLabel = (s: string) => ({
    pool: "系統配房", invite: "邀請保留", paired: "已配對", single: "單人房", none: "不住宿",
  }[s] || s);

  const pairedCount = regs.filter((r) => r.stay_mode === "paired").length / 2;

  return (
    <div className="min-h-screen" style={{ background: "linear-gradient(180deg,#f7f5ef 0,#f3f1ea 100%)", color: "#17362f", fontFamily: '"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif' }}>
      <div className="mx-auto w-[min(1200px,calc(100%-28px))] pb-16">
        {/* Poster color chips */}
        <div className="mt-4 flex items-center gap-2">
          {[
            { c: "#b8e0e6", face: "^ ^" },
            { c: "#f4cf64", face: "· ·" },
            { c: "#b7a4d4", face: "> <" },
            { c: "#f4a89b", face: "◕‿◕" },
          ].map((b, i) => (
            <div key={i} className="grid h-9 w-9 place-items-center rounded-[10px] text-xs font-black text-[#25221e]" style={{ background: b.c, transform: `rotate(${i % 2 ? -2 : 2}deg)`, boxShadow: "0 2px 6px rgba(69,48,35,.12)" }}>{b.face}</div>
          ))}
          <div className="ml-2 hidden text-xs font-bold sm:block" style={{ color: "#5D5548" }}>健康 · 友善 · 熱忱 · 共學</div>
        </div>
        {/* Hero */}
        <header className="relative mt-5 grid gap-6 overflow-hidden rounded-[20px] p-8 md:grid-cols-[minmax(0,1fr)_286px] md:items-center" style={{ background: "#efeeeb", border: "2px solid #ff7540", boxShadow: "0 18px 42px rgba(83,57,42,.14)", minHeight: 236 }}>
          <div className="relative z-[2]">
            <div className="text-[13px] font-black tracking-[.08em]" style={{ color: "#ad461e" }}>南投縣　115學年度　第一學期</div>
            <h1 className="my-2 text-[clamp(28px,5vw,46px)] font-black" style={{ color: "#25221e" }}>校長會議</h1>
            <div className="mb-2 text-[clamp(22px,3vw,35px)] font-[950] leading-[1.2] tracking-[.03em]" style={{ color: "#ff7139" }}>健康友善．熱忱共學</div>
            <p className="max-w-[590px] text-sm" style={{ color: "#5a534c" }}>完整通訊錄自動帶入 × 雙方確認室友配對 × 後台集中管理</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-black text-white" style={{ background: registrationOpen ? "#ff7540" : "#f4cf64", color: registrationOpen ? "#fff" : "#38281e" }}>
                ● {registrationOpen ? "報名開放中" : "報名已截止"}
              </span>
              {event?.deadline && <span className="text-sm font-bold" style={{ color: "#5a534c" }}>報名截止：{fmtDeadline(event.deadline)}</span>}
            </div>
          </div>
          <div className="justify-self-end overflow-hidden rounded-[22px] border-4 border-white/90" style={{ width: 276, height: 184, boxShadow: "0 16px 32px rgba(69,48,35,.20)" }}>
            <img src={poster.url} alt="校長會議主視覺" className="h-full w-full object-cover" style={{ objectPosition: "center 26%" }} />
          </div>
        </header>

        {/* Event strip */}
        <section className="my-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-[14px] border bg-white p-4" style={{ borderColor: "#d9dfdb" }}>
            <small className="block text-xs" style={{ color: "#5D5548" }}>會議日期</small>
            <b>{event?.event_date_text || "—"}</b>
          </div>
          <div className="rounded-[14px] border bg-white p-4" style={{ borderColor: "#d9dfdb" }}>
            <small className="block text-xs" style={{ color: "#5D5548" }}>地點</small>
            <b>{event?.venue || "—"}</b>
            <div className="text-xs" style={{ color: "#5D5548" }}>{event?.address}</div>
          </div>
          <div className="rounded-[14px] border bg-white p-4" style={{ borderColor: "#d9dfdb" }}>
            <small className="block text-xs" style={{ color: "#5D5548" }}>目前進度</small>
            <b>已報名 {regs.length} 人｜通訊錄 {members.length} 筆｜已配對 {Math.floor(pairedCount)} 組</b>
          </div>
        </section>

        {message && (
          <div id="form-message" className={`mb-3 rounded-[14px] border-2 p-4 text-sm font-bold shadow-sm ${
            message.type === "ok" ? "border-[#afd9cc] bg-[#dff1eb] text-[#176b5b]"
            : message.type === "info" ? "border-[#cbd4cf] bg-white text-[#17362f]"
            : "border-[#efb6b0] bg-[#fde9e7] text-[#ba4a4a]"
          }`}>
            <div className="flex items-start gap-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white text-xs" style={{ background: message.type === "ok" ? "#176b5b" : message.type === "info" ? "#2d678c" : "#ba4a4a" }}>
                {message.type === "ok" ? "✓" : message.type === "info" ? "i" : "!"}
              </span>
              <div className="flex-1">
                <div>{message.text}</div>
                {message.hint && <div className="mt-1 text-xs font-normal opacity-80">{message.hint}</div>}
              </div>
              <button type="button" onClick={() => setMessage(null)} className="text-xs opacity-60 hover:opacity-100">✕</button>
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-[minmax(0,1.55fr)_minmax(330px,.78fr)]">
          {/* Left: form */}
          <main className="grid gap-4">
            <section id="registration" className="rounded-[20px] border bg-white p-6" style={{ borderColor: "#d9dfdb", boxShadow: "0 4px 14px rgba(30,62,53,.08)" }}>
              <h2 className="mb-3 flex items-center gap-2 text-[19px] font-black">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#176b5b" }} />立即報名
              </h2>
              {!registrationOpen && (
                <div className="mb-3 rounded-[12px] border p-3 text-sm" style={{ background: "#fff6d7", borderColor: "#efd67f" }}>
                  報名已截止，如需異動請聯繫承辦人。
                </div>
              )}
              <form onSubmit={openConfirm} className={registrationOpen ? "" : "opacity-60 pointer-events-none"}>
                {/* Step 1 */}
                <div className="my-3 rounded-[14px] border p-4" style={{ borderColor: "#d9dfdb" }}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-full text-sm font-black text-white" style={{ background: "#176b5b" }}>1</span><b>選擇通訊錄身分</b></div>
                    <button type="button" onClick={() => setCustomOpen((v) => !v)} className="rounded-full border border-dashed border-[#ff7540] px-3 py-1 text-xs font-black text-[#ad461e] hover:bg-[#fff2e2]">
                      {customOpen ? "取消新增" : "＋ 找不到？新增身分"}
                    </button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="text-sm font-bold">鄉鎮／類別 <span className="text-[#ba4a4a]">*</span>
                      <select value={selTownship} onChange={(e) => { setSelTownship(e.target.value); setSelOrg(""); setSelMemberId(""); }} className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }}>
                        <option value="">請選擇</option>
                        {townships.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </label>
                    <label className="text-sm font-bold">單位／學校 <span className="text-[#ba4a4a]">*</span>
                      <select value={selOrg} onChange={(e) => { setSelOrg(e.target.value); setSelMemberId(""); }} disabled={!selTownship} className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }}>
                        <option value="">{selTownship ? "請選擇" : "請先選鄉鎮"}</option>
                        {orgs.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </label>
                    <label className="text-sm font-bold">姓名 <span className="text-[#ba4a4a]">*</span>
                      <select value={selMemberId} onChange={(e) => setSelMemberId(e.target.value)} disabled={!selOrg} className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }}>
                        <option value="">{selOrg ? "請選擇" : "請先選單位"}</option>
                        {namesInOrg.map((m) => <option key={m.id} value={m.id}>{m.name || "（未填姓名）"}｜{m.title || ""}</option>)}
                      </select>
                    </label>
                  </div>

                  {customOpen && (
                    <div className="mt-3 rounded-[12px] border-2 border-dashed border-[#ff7540] bg-[#fff9f2] p-3">
                      <div className="mb-2 text-xs font-black text-[#ad461e]">新增身分（送出報名後，亦會出現在其他人的室友候選清單中）</div>
                      <div className="grid gap-2 md:grid-cols-2">
                        <label className="text-xs font-bold">鄉鎮／類別 *
                          {(() => {
                            const opts = townships;
                            const isOther = cAddTown !== "" && !opts.includes(cAddTown);
                            const selectVal = cAddTown === "" ? "" : isOther ? "__other__" : cAddTown;
                            return (
                              <>
                                <select
                                  value={selectVal}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    if (v === "__other__") setCAddTown(" ");
                                    else setCAddTown(v);
                                    setCAddOrg("");
                                  }}
                                  className="mt-1 w-full rounded-[10px] border p-2 text-sm"
                                  style={{ borderColor: "#cbd4cf" }}
                                >
                                  <option value="">請選擇…</option>
                                  {opts.map((t) => <option key={t} value={t}>{t}</option>)}
                                  <option value="__other__">其他（自行輸入）</option>
                                </select>
                                {isOther && (
                                  <input
                                    autoFocus
                                    value={cAddTown.trim() === "" ? "" : cAddTown}
                                    onChange={(e) => setCAddTown(e.target.value)}
                                    placeholder="請輸入鄉鎮／類別"
                                    className="mt-1 w-full rounded-[10px] border p-2 text-sm"
                                    style={{ borderColor: "#cbd4cf" }}
                                  />
                                )}
                              </>
                            );
                          })()}
                        </label>
                        <label className="text-xs font-bold">單位／學校 *
                          {(() => {
                            const orgOpts = cAddTown.trim()
                              ? [...new Set(members.filter((m) => m.township === cAddTown.trim()).map((m) => m.organization))].sort()
                              : [];
                            const isOther = cAddOrg !== "" && !orgOpts.includes(cAddOrg);
                            const selectVal = cAddOrg === "" ? "" : isOther ? "__other__" : cAddOrg;
                            return (
                              <>
                                <select
                                  value={selectVal}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    if (v === "__other__") setCAddOrg(" ");
                                    else setCAddOrg(v);
                                  }}
                                  disabled={!cAddTown.trim()}
                                  className="mt-1 w-full rounded-[10px] border p-2 text-sm disabled:bg-gray-100"
                                  style={{ borderColor: "#cbd4cf" }}
                                >
                                  <option value="">{cAddTown.trim() ? "請選擇…" : "請先選鄉鎮／類別"}</option>
                                  {orgOpts.map((o) => <option key={o} value={o}>{o}</option>)}
                                  <option value="__other__">其他（自行輸入）</option>
                                </select>
                                {isOther && (
                                  <input
                                    autoFocus
                                    value={cAddOrg.trim() === "" ? "" : cAddOrg}
                                    onChange={(e) => setCAddOrg(e.target.value)}
                                    placeholder="請輸入單位／學校"
                                    className="mt-1 w-full rounded-[10px] border p-2 text-sm"
                                    style={{ borderColor: "#cbd4cf" }}
                                  />
                                )}
                              </>
                            );
                          })()}
                        </label>
                        <label className="text-xs font-bold">姓名 *
                          <input value={cAddName} onChange={(e) => setCAddName(e.target.value)} className="mt-1 w-full rounded-[10px] border p-2 text-sm" style={{ borderColor: "#cbd4cf" }} />
                        </label>
                        <label className="text-xs font-bold">職稱
                          <input value={cAddTitle} onChange={(e) => setCAddTitle(e.target.value)} placeholder="例：校長／主任" className="mt-1 w-full rounded-[10px] border p-2 text-sm" style={{ borderColor: "#cbd4cf" }} />
                        </label>
                        <div className="text-xs font-bold md:col-span-2">性別（可先略）
                          <div className="mt-1 grid grid-cols-2 gap-2">
                            {(["M", "F"] as const).map((g) => (
                              <label key={g} className={`grid min-h-[36px] cursor-pointer place-items-center rounded-[10px] border text-sm font-bold ${cAddGender === g ? "border-[#ff7540] bg-[#fff2e2] text-[#ad461e]" : "border-[#cbd4cf]"}`}>
                                <input type="radio" name="cg" checked={cAddGender === g} onChange={() => setCAddGender(g)} className="sr-only" />{g === "M" ? "男" : "女"}
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex justify-end">
                        <button type="button" disabled={cAddBusy} onClick={submitCustomAdd} className="rounded-full bg-[#ff7540] px-4 py-1.5 text-xs font-black text-white disabled:opacity-50">
                          {cAddBusy ? "建立中…" : "建立並帶入下方表單"}
                        </button>
                      </div>
                    </div>
                  )}

                  {alreadyRegistered && (
                    <div className="mt-3 rounded-[12px] border-2 border-[#efb6b0] bg-[#fde9e7] p-3 text-sm font-bold text-[#ba4a4a]">
                      此身分已完成報名。請至下方「我的報名」以姓名＋手機查詢，即可修改或刪除。
                    </div>
                  )}



                </div>

                {/* Step 2 */}
                <div className="my-3 rounded-[14px] border p-4" style={{ borderColor: "#d9dfdb" }}>
                  <div className="mb-3 flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-full text-sm font-black text-white" style={{ background: "#176b5b" }}>2</span><b>確認與修正資料</b></div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="text-sm font-bold">姓名 <span className="text-[#ba4a4a]">*</span><input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }} /></label>
                    <label className="text-sm font-bold">職稱 <span className="text-xs font-normal" style={{ color: "#5D5548" }}>（可選填）</span><input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }} /></label>
                    <div className="text-sm font-bold">性別 <span className="text-[#ba4a4a]">*</span>
                      <div className="mt-1.5 grid grid-cols-2 gap-2">
                        {(["M", "F"] as const).map((g) => (
                          <label key={g} className={`grid min-h-[46px] cursor-pointer place-items-center rounded-[14px] border font-bold ${gender === g ? "border-[#176b5b] bg-[#dff1eb] text-[#176b5b]" : "border-[#cbd4cf]"}`}>
                            <input type="radio" name="g" checked={gender === g} onChange={() => setGender(g)} className="sr-only" />{g === "M" ? "男" : "女"}
                          </label>
                        ))}
                      </div>
                    </div>
                    <label className="text-sm font-bold">Email <span className="text-xs font-normal" style={{ color: "#5D5548" }}>（可修正／可留空）</span>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }} />
                      {email && <div className={`mt-1 text-xs font-bold ${emailValid ? "text-[#187455]" : "text-[#ba4a4a]"}`}>{emailValid ? "✓ Email 格式正確" : "✕ Email 格式不完整"}</div>}
                    </label>
                    <label className="text-sm font-bold md:col-span-2">手機（09 開頭 10 碼） <span className="text-[#ba4a4a]">*</span>
                      <input inputMode="numeric" pattern="[0-9]*" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="0912345678" className="mt-1.5 w-full rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }} />
                      {phone && <div className={`mt-1 text-xs font-bold ${phoneValid ? "text-[#187455]" : "text-[#ba4a4a]"}`}>{phoneValid ? "✓ 手機格式正確" : "✕ 請輸入 09 開頭共 10 碼"}</div>}
                    </label>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="my-3 rounded-[14px] border p-4" style={{ borderColor: "#d9dfdb" }}>
                  <div className="mb-3 flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-full text-sm font-black text-white" style={{ background: "#176b5b" }}>3</span><b>用餐與住宿</b></div>

                  {hasPending && (
                    <div className="mb-3 rounded-[14px] border-2 border-[#efd67f] bg-[#fffaea] p-3">
                      <div className="mb-2 text-sm font-black text-[#7a5b12]">
                        📨 有 <b className="text-[#ad461e]">{pendingNotices.length}</b> 位同仁邀請您合住，請逐筆決定：
                      </div>
                      <div className="grid gap-2">
                        {pendingNotices.map((n) => {
                          const accepted = preAcceptId === n.id;
                          const rejected = preRejectIds.has(n.id);
                          const cross = !!n.inviter_gender && !!gender && n.inviter_gender !== gender;
                          return (
                            <div key={n.id} className={`rounded-[12px] border p-3 ${accepted ? "border-[#176b5b] bg-[#dff1eb]" : rejected ? "border-[#cbd4cf] bg-[#f4f2ec] opacity-70" : "border-[#e6d8a3] bg-white"}`}>
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="text-sm">
                                  <b className="text-[#17362f]">{n.inviter_name || "—"}</b>
                                  <span className="ml-1 text-xs" style={{ color: "#5D5548" }}>{n.inviter_title || ""}</span>
                                  <div className="text-xs" style={{ color: "#5D5548" }}>{n.inviter_township || ""}｜{n.inviter_organization || ""}</div>
                                  {cross && <span className="mt-1 inline-block rounded bg-[#fde9e7] px-1.5 py-0.5 text-[11px] font-black text-[#ba4a4a]">⚠ 異性合住</span>}
                                </div>
                                <div className="flex gap-2">
                                  <button type="button" onClick={() => { if (accepted) { setPreAcceptId(""); setPreAcceptConsent(false); setPreAcceptNote(""); } else { setPreAcceptId(n.id); setPreRejectIds((s) => { const ns = new Set(s); ns.delete(n.id); return ns; }); } }} className={`rounded-[10px] px-3 py-1.5 text-sm font-black ${accepted ? "bg-[#176b5b] text-white" : "border border-[#176b5b] text-[#176b5b]"}`}>{accepted ? "✓ 已選同意" : "同意"}</button>
                                  <button type="button" onClick={() => { setPreRejectIds((s) => { const ns = new Set(s); if (rejected) ns.delete(n.id); else ns.add(n.id); return ns; }); if (accepted) { setPreAcceptId(""); setPreAcceptConsent(false); setPreAcceptNote(""); } }} className={`rounded-[10px] px-3 py-1.5 text-sm font-black ${rejected ? "bg-[#ba4a4a] text-white" : "border border-[#ba4a4a] text-[#ba4a4a]"}`}>{rejected ? "✓ 已選不同意" : "不同意"}</button>
                                </div>
                              </div>
                              {accepted && cross && (
                                <div className="mt-2 rounded-[10px] border border-[#ba4a4a] bg-[#fff5f4] p-2">
                                  <label className="flex items-start gap-2 text-xs font-bold">
                                    <input type="checkbox" checked={preAcceptConsent} onChange={(e) => setPreAcceptConsent(e.target.checked)} className="mt-0.5" />
                                    <span>本人同意與對方（異性）合住，並已徵得對方同意。</span>
                                  </label>
                                  <label className="mt-2 block text-xs font-bold">關係說明 <span className="text-[#ba4a4a]">*</span>
                                    <input value={preAcceptNote} onChange={(e) => setPreAcceptNote(e.target.value)} placeholder="例：夫妻、家人、雙方已確認可同住" className="mt-1 w-full rounded-[10px] border p-2 text-sm" style={{ borderColor: "#efb6b0" }} />
                                  </label>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {undecidedCount > 0 && (
                        <div className="mt-2 text-xs font-bold text-[#ad461e]">尚有 {undecidedCount} 筆未決定，請逐筆點選同意或不同意。</div>
                      )}
                      {hasAcceptedPending && (
                        <div className="mt-2 rounded-[10px] bg-[#dff1eb] p-2 text-xs font-bold text-[#176b5b]">已選擇同意其中一筆邀請，送出報名後系統將直接完成配對。下方住宿選項會自動略過。</div>
                      )}
                    </div>
                  )}



                  <div className="text-sm font-bold">用餐 <span className="text-[#ba4a4a]">*</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {(["葷", "素"] as const).map((m) => (
                        <label key={m} className={`grid min-h-[46px] cursor-pointer place-items-center rounded-[14px] border font-bold ${meal === m ? "border-[#176b5b] bg-[#dff1eb] text-[#176b5b]" : "border-[#cbd4cf]"}`}>
                          <input type="radio" name="meal" checked={meal === m} onChange={() => setMeal(m)} className="sr-only" />{m === "葷" ? "葷食" : "素食"}
                        </label>
                      ))}
                    </div>
                  </div>

                  {!hasAcceptedPending && (<>
                  <div className="mt-3 text-sm font-bold">住宿 <span className="text-[#ba4a4a]">*</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {([
                        ["invite", "已找好室友，發送合住邀請"],
                        ["pool", "尚未找好，接受系統配房"],
                        ["single", "單人房"],
                        ["none", "不住宿"],
                      ] as const).map(([v, l]) => (
                        <label key={v} className={`grid min-h-[46px] cursor-pointer place-items-center rounded-[14px] border px-2 text-center text-sm font-bold ${stayMode === v ? "border-[#176b5b] bg-[#dff1eb] text-[#176b5b]" : "border-[#cbd4cf]"}`}>
                          <input type="radio" name="stay" checked={stayMode === v} onChange={() => setStayMode(v)} className="sr-only" />{l}
                        </label>
                      ))}
                    </div>
                  </div>

                  {stayMode === "invite" && (

                    <div className="mt-3 rounded-[14px] border p-3" style={{ background: "#f5f8f6", borderColor: "#d9dfdb" }}>
                      <div className="mb-2 text-xs font-bold" style={{ color: "#5D5548" }}>
                        依「鄉鎮 → 單位 → 姓名」逐層挑選，或直接以關鍵字搜尋。
                      </div>
                      <div className="grid gap-2 md:grid-cols-3">
                        <label className="text-xs font-bold">鄉鎮／類別
                          <select
                            value={inviteTownship}
                            onChange={(e) => { setInviteTownship(e.target.value); setInviteOrg(""); setInviteTargetId(""); setInviteSearch(""); }}
                            className="mt-1 w-full rounded-[12px] border p-2 text-sm"
                            style={{ borderColor: "#cbd4cf" }}
                          >
                            <option value="">全部</option>
                            {inviteTownships.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </label>
                        <label className="text-xs font-bold">單位／學校
                          <select
                            value={inviteOrg}
                            onChange={(e) => { setInviteOrg(e.target.value); setInviteTargetId(""); }}
                            disabled={!inviteTownship}
                            className="mt-1 w-full rounded-[12px] border p-2 text-sm"
                            style={{ borderColor: "#cbd4cf" }}
                          >
                            <option value="">{inviteTownship ? "全部單位" : "請先選鄉鎮"}</option>
                            {inviteOrgs.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </label>
                        <label className="text-xs font-bold">關鍵字搜尋
                          <input
                            value={inviteSearch}
                            onChange={(e) => setInviteSearch(e.target.value)}
                            placeholder="姓名／學校／職稱"
                            className="mt-1 w-full rounded-[12px] border p-2 text-sm"
                            style={{ borderColor: "#cbd4cf" }}
                          />
                        </label>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: "#5D5548" }}>
                        <span>符合 <b style={{ color: "#ff7540" }}>{roommateCandidates.length}</b> 人{inviteSearch && "（關鍵字搜尋忽略上方鄉鎮／單位）"}</span>
                        {(inviteTownship || inviteOrg || inviteSearch) && (
                          <button type="button" onClick={() => { setInviteTownship(""); setInviteOrg(""); setInviteSearch(""); setInviteTargetId(""); }} className="rounded-full border border-[#cbd4cf] bg-white px-2 py-0.5 font-bold hover:border-[#ff7540] hover:text-[#ff7540]">清除篩選</button>
                        )}
                      </div>
                      {roommateCandidates.length === 0 ? (
                        <div className="mt-2 rounded-[10px] border border-dashed p-3 text-center text-xs" style={{ borderColor: "#cbd4cf", color: "#5D5548" }}>
                          {inviteTownship || inviteSearch ? "沒有符合的人選，換個條件試試。" : "請先選擇鄉鎮或輸入關鍵字。"}
                        </div>
                      ) : (
                        <div className="mt-2 max-h-[240px] overflow-auto rounded-[12px] border bg-white" style={{ borderColor: "#cbd4cf" }}>
                          {roommateCandidates.slice(0, 300).map((m) => {
                            const active = inviteTargetId === m.id;
                            const registered = registeredIds.has(m.id);
                            return (
                              <button
                                type="button"
                                key={m.id}
                                onClick={() => { setInviteTargetId(active ? "" : m.id); setCrossConsent(false); setCrossNote(""); }}
                                className={`flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm transition last:border-b-0 ${active ? "bg-[#dff1eb] ring-2 ring-inset ring-[#176b5b]" : inviteTargetId ? "opacity-40 hover:opacity-70" : "hover:bg-[#f7f5ef]"}`}
                                style={{ borderColor: "#eef1ee" }}
                              >
                                <span className="flex items-center gap-2">
                                  <span className={`grid h-5 w-5 place-items-center rounded-full border text-xs font-black ${active ? "border-[#176b5b] bg-[#176b5b] text-white" : "border-[#cbd4cf] text-transparent"}`}>✓</span>
                                  <span>
                                    <b className={active ? "text-[#176b5b]" : ""}>{m.name || "（未填）"}</b>
                                    <span className="ml-1 text-xs" style={{ color: "#5D5548" }}>{m.title}</span>
                                    <div className="text-xs" style={{ color: "#5D5548" }}>{m.township}｜{m.organization}</div>
                                  </span>
                                </span>
                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black ${registered ? "bg-[#dff1eb] text-[#176b5b]" : "bg-[#fff2e2] text-[#ad461e]"}`}>
                                  {registered ? "已報名" : "尚未報名"}
                                </span>
                              </button>
                            );
                          })}
                          {roommateCandidates.length > 300 && (
                            <div className="p-2 text-center text-xs" style={{ color: "#5D5548" }}>僅顯示前 300 筆，請縮小條件</div>
                          )}
                        </div>
                      )}
                      {inviteTargetId && (
                        <div className="mt-2 rounded-[10px] border p-2 text-xs" style={{ background: "#fff2e2", borderColor: "#f4cf64", color: "#38281e" }}>
                          已選擇：<b>{inviteTarget?.name}</b>（{inviteTarget?.organization}）
                          {isCrossGender && <span className="ml-2 rounded bg-[#fde9e7] px-1.5 py-0.5 font-black text-[#ba4a4a]">⚠ 異性合住</span>}
                        </div>
                      )}

                      {inviteTargetId && isCrossGender && (
                        <div className="mt-2 rounded-[12px] border-2 border-[#ba4a4a] bg-[#fff5f4] p-3">
                          <div className="mb-2 text-xs font-black text-[#ba4a4a]">
                            ⚠ 異性合住規則
                          </div>
                          <ul className="mb-2 list-disc pl-5 text-xs" style={{ color: "#5D5548" }}>
                            <li>系統<b>不會</b>自動安排異性合住。</li>
                            <li>僅限<b>夫妻</b>、<b>家人</b>或雙方已明確確認可同住。</li>
                            <li>雙方皆須同意才成立：您提出後，對方登入報名時亦會看到警示並須勾選同意。</li>
                            <li>後台會標記此組為異性合住並保留您填寫的關係說明。</li>
                          </ul>
                          <label className="flex items-start gap-2 text-xs font-bold">
                            <input type="checkbox" checked={crossConsent} onChange={(e) => setCrossConsent(e.target.checked)} className="mt-0.5" />
                            <span>本人同意與對方（異性）合住，並已徵得對方同意。</span>
                          </label>
                          <label className="mt-2 block text-xs font-bold">關係說明 <span className="text-[#ba4a4a]">*</span>
                            <input value={crossNote} onChange={(e) => setCrossNote(e.target.value)} placeholder="例：夫妻、家人、雙方已確認可同住" className="mt-1 w-full rounded-[10px] border p-2 text-sm" style={{ borderColor: "#efb6b0" }} />
                          </label>
                        </div>
                      )}

                      <p className="mt-2 text-xs" style={{ color: "#5D5548" }}>送出後將建立保留邀請，對方登入報名時會被明確要求「同意／不同意」，同意即完成配對。</p>
                    </div>
                  )}
                  </>)}
                </div>

                <button type="submit" disabled={submitting || !registrationOpen} className="mt-3 w-full rounded-[14px] px-4 py-3 font-black text-white disabled:opacity-50" style={{ background: "#176b5b" }}>
                  {submitting ? "送出中…" : "檢視摘要並送出報名"}
                </button>
              </form>
            </section>

            {/* My registration */}
            <section id="mine" className="rounded-[20px] border bg-white p-6" style={{ borderColor: "#d9dfdb", boxShadow: "0 4px 14px rgba(30,62,53,.08)" }}>
              <h2 className="mb-3 flex items-center gap-2 text-[19px] font-black"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#2d678c" }} />我的報名（查詢／修改／查看邀請）</h2>
              <form onSubmit={handleQuery} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                <input value={queryPhone} onChange={(e) => setQueryPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="手機號碼 10 碼" className="rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }} />
                <input value={queryName} onChange={(e) => setQueryName(e.target.value)} placeholder="姓名" className="rounded-[14px] border p-2.5" style={{ borderColor: "#cbd4cf" }} />
                <button className="rounded-[14px] px-4 py-2.5 font-black text-white" style={{ background: "#2d678c" }}>查詢</button>
              </form>
              {myReg && (
                <div className="mt-4 rounded-[14px] border p-4" style={{ borderColor: "#d9dfdb" }}>
                  <div><b className="text-base">{myReg.member.organization}｜{myReg.member.name}</b>　<span className="text-sm" style={{ color: "#5D5548" }}>{myReg.member.title}</span></div>
                  <div className="mt-1 text-sm" style={{ color: "#49645d" }}>
                    性別：{myReg.gender === "M" ? "男" : "女"}｜手機：{maskPhone(queryPhone)}｜用餐：{myReg.meal}｜住宿：{stayLabel(myReg.stay_mode)}
                  </div>
                  <button onClick={handleDeleteMy} className="mt-3 rounded-[10px] bg-[#ba4a4a] px-3 py-1.5 text-sm font-black text-white">刪除報名</button>
                </div>
              )}

              {myMemberId && myInvitations.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-black text-[#17362f]">室友邀請</h3>
                  <div className="grid gap-2">
                    {myInvitations.map((iv) => {
                      const isTarget = iv.target_member_id === myMemberId;
                      const otherName = iv.other_name || "—";
                      const otherOrg = iv.other_organization || "";
                      const otherTitle = iv.other_title || "";
                      const statusLabel: Record<string, string> = {
                        pending: isTarget ? "待您回覆" : "等待對方回覆",
                        accepted: "已配對",
                        rejected: "已拒絕",
                        cancelled: "已取消",
                        superseded: "已被取代",
                        expired: "已過期",
                      };
                      const color = iv.status === "accepted" ? "#176b5b" : iv.status === "pending" ? "#ef9d52" : iv.status === "rejected" || iv.status === "cancelled" ? "#ba4a4a" : "#2d678c";
                      return (
                        <div key={iv.id} className="rounded-[12px] border p-3 text-sm" style={{ borderColor: "#d9dfdb" }}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <b>{isTarget ? "來自" : "邀請"}：{otherName}</b>
                              <span className="ml-2 text-xs" style={{ color: "#5D5548" }}>{otherOrg}｜{otherTitle}</span>
                              {iv.cross_gender && <span className="ml-2 rounded bg-[#fde9e7] px-1.5 py-0.5 text-xs font-bold text-[#ba4a4a]">異性</span>}
                            </div>
                            <span className="font-black" style={{ color }}>{statusLabel[iv.status] || iv.status}</span>
                          </div>
                          {isTarget && iv.status === "pending" && (
                            <div className="mt-2 flex gap-2">
                              <button onClick={() => respondInvitation(iv.id, "accept")} className="rounded-[10px] bg-[#176b5b] px-3 py-1.5 text-xs font-black text-white">同意合住</button>
                              <button onClick={() => respondInvitation(iv.id, "reject")} className="rounded-[10px] bg-[#ba4a4a] px-3 py-1.5 text-xs font-black text-white">拒絕</button>
                            </div>
                          )}
                          {!isTarget && iv.status === "pending" && (
                            <div className="mt-2">
                              <button onClick={() => cancelMyInvitation(iv.id)} className="rounded-[10px] bg-[#ef9d52] px-3 py-1.5 text-xs font-black text-white">取消邀請</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </main>

          {/* Right column */}
          <aside className="grid content-start gap-4">
            <section className="rounded-[20px] border bg-white p-4" style={{ borderColor: "#d9dfdb", boxShadow: "0 4px 14px rgba(30,62,53,.08)" }}>
              <h2 className="mb-2 flex items-center gap-2 text-[15px] font-black"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#ef9d52" }} />住宿與配對規則</h2>
              <div className="grid gap-1.5">
                {[
                  ["室友選擇全面開放", "不區分處室、高中、國中、國小或特殊教育學校，任何人都可互相邀請。"],
                  ["邀請須由對方同意", "A 選 B 後，B 登入報名時會看到「有人邀請您合住」，須明確按下同意或不同意。"],
                  ["尚未報名先保留", "保留至報名截止；其他人仍可邀請，以 B 最後同意者為準。"],
                  ["異性合住", "系統不會自動安排；僅限夫妻或雙方已確認可同住，雙方皆須勾選同意並填寫關係說明。"],
                ].map(([b, t]) => (
                  <div key={b} className="rounded-[10px] border p-2 text-[11.5px]" style={{ background: "#f7f9f7", borderColor: "#d9dfdb", color: "#49645d" }}>
                    <b className="mb-0.5 block text-[#17362f]">{b}</b>{t}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[20px] border bg-white p-6" style={{ borderColor: "#d9dfdb", boxShadow: "0 4px 14px rgba(30,62,53,.08)" }}>
              <h2 className="mb-3 flex items-center gap-2 text-[19px] font-black"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#176b5b" }} />報名狀況（最近 30 筆）</h2>
              <div className="grid max-h-[720px] gap-2 overflow-auto">
                {loading && <div className="text-sm" style={{ color: "#5D5548" }}>載入中…</div>}
                {!loading && regs.length === 0 && <div className="text-sm" style={{ color: "#5D5548" }}>目前尚無報名資料。</div>}
                {regs.slice(0, 30).map((r) => (
                  <div key={r.id} className="rounded-[12px] border p-2.5 text-[13px]" style={{ borderColor: "#d9dfdb" }}>
                    <div className="flex justify-between gap-2">
                      <span><b>{r.member.organization}</b>｜{r.member.name}</span>
                      <span className="font-black" style={{ color: "#176b5b" }}>{stayLabel(r.stay_mode)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>

        <footer className="mt-10 text-center text-[12.5px]" style={{ color: "#5D5548" }}>
          <div className="font-bold text-[#17362f]">
            主辦單位：{event?.organizer || "南投縣政府"}｜承辦單位：{event?.executor || "南投縣新興國民小學"}｜協辦單位：{event?.coorganizer || "水里鄉各國民小學"}
          </div>
          <div className="mt-1.5">
            聯絡資訊：{event?.contact_unit} {event?.contact_name}｜{event?.contact_mobile}｜{event?.contact_tel}｜{event?.contact_email}
          </div>
          <div className="mt-2">
            <Link to="/admin" className="text-[#5D5548] underline hover:text-[#ef9d52]">管理後台</Link>
          </div>
        </footer>
      </div>

      {/* Confirm summary modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => setConfirmOpen(false)}>
          <div className="w-full max-w-md rounded-[20px] bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-3 flex items-center gap-2 text-lg font-black text-[#17362f]">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#ff7540" }} />
              請確認送出內容
            </h3>
            <div className="grid gap-2 text-sm">
              {[
                ["身分", `${selectedMember?.township} / ${selectedMember?.organization}`],
                ["姓名", name + (title ? `（${title}）` : "")],
                ["性別", gender === "M" ? "男" : "女"],
                ["Email", email || "（未填）"],
                ["手機", phone],
                ["用餐", meal],
                ["住宿", hasAcceptedPending
                          ? `同意合住邀請：${acceptedNotice?.inviter_name || ""}（${acceptedNotice?.inviter_organization || ""}）`
                          : stayMode === "invite" ? `邀請合住：${inviteTarget?.name || ""}（${inviteTarget?.organization || ""}）`
                          : stayMode === "pool" ? "系統配房" : stayMode === "single" ? "單人房" : "不住宿"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-dashed border-[#eef1ee] py-1.5">
                  <span className="font-bold" style={{ color: "#5D5548" }}>{k}</span>
                  <span className="text-right font-black">{v}</span>
                </div>
              ))}
              {preRejectIds.size > 0 && (
                <div className="mt-1 rounded-[10px] border border-[#cbd4cf] bg-[#f4f2ec] p-2 text-xs font-bold" style={{ color: "#5D5548" }}>
                  將婉拒 <b>{preRejectIds.size}</b> 筆合住邀請。
                </div>
              )}
              {hasAcceptedPending && acceptedInviterCross && (
                <div className="mt-1 rounded-[10px] border border-[#ba4a4a] bg-[#fff5f4] p-2 text-xs text-[#ba4a4a]">
                  <b>⚠ 異性合住：</b>{preAcceptNote}
                </div>
              )}
              {!hasAcceptedPending && stayMode === "invite" && isCrossGender && (
                <div className="mt-1 rounded-[10px] border border-[#ba4a4a] bg-[#fff5f4] p-2 text-xs text-[#ba4a4a]">
                  <b>⚠ 異性合住：</b>{crossNote}
                </div>
              )}
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setConfirmOpen(false)} className="flex-1 rounded-[12px] border border-[#cbd4cf] bg-white px-3 py-2 text-sm font-black">回上一步修改</button>
              <button onClick={doSubmit} disabled={submitting} className="flex-1 rounded-[12px] bg-[#176b5b] px-3 py-2 text-sm font-black text-white disabled:opacity-50">確認送出</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
