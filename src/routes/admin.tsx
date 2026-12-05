import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Footer, Nav } from "@/components/chrome";
import { PersonPicker, type Person } from "@/components/PersonPicker";
import { actColor, type Activity, type Registration } from "@/lib/db";
import {
  adminAddRegistration,
  adminDeleteRegistration,
  adminSaveActivity,
  adminSnapshot,
  adminUpdateRegistration,
  type AdminSnapshot,
} from "@/lib/registry.functions";
import { getSettings, saveSettings, verifyAdminPassword } from "@/lib/settings.functions";
import { isValidPhone, normalizePlate, personKey, toLocalInput, toRocDateTime, uniq } from "@/lib/roc";
import { exportByActivity, exportFullList, exportPlates } from "@/lib/export";

type DirectoryRow = AdminSnapshot["directory"][number];


export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "後台管理｜115年南投縣校長會議分組活動報名系統" },
      {
        name: "description",
        content: "分組活動報名後台：檢視報名統計、開關報名、管理名單與活動設定、匯出報名資料。",
      },
      { property: "og:title", content: "後台管理｜115年南投縣校長會議分組活動報名系統" },
      { property: "og:description", content: "報名統計、名單管理與資料匯出。" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

const SS_KEY = "puli-admin-pw";

function AdminPage() {
  const [pw, setPw] = useState("");
  const [authed, setAuthed] = useState(false);
  const [loginErr, setLoginErr] = useState("");
  const verify = useServerFn(verifyAdminPassword);

  useEffect(() => {
    if (typeof window !== "undefined" && sessionStorage.getItem(SS_KEY)) {
      setPw(sessionStorage.getItem(SS_KEY) ?? "");
      setAuthed(true);
    }
  }, []);

  const login = async () => {
    setLoginErr("");
    const { ok } = await verify({ data: { password: pw } });
    if (!ok) {
      setLoginErr("密碼錯誤，請重新輸入。若忘記密碼請洽承辦人。");
      return;
    }
    sessionStorage.setItem(SS_KEY, pw);
    setAuthed(true);
  };

  if (!authed) {
    return (
      <>
        <Nav />
        <main className="page" style={{ paddingTop: 40, maxWidth: 460 }}>
          <section className="card">
            <div className="card-title">後台管理登入</div>
            <p className="card-sub">請輸入管理密碼；關閉分頁後即需重新登入。</p>
            <div className="field" style={{ marginTop: 16 }}>
              <label>
                管理密碼 <span className="req">必填</span>
              </label>
              <input
                className="input"
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && login()}
              />
              {loginErr ? <p className="err">{loginErr}</p> : null}
            </div>
            <button className="btn btn-block-m" style={{ marginTop: 8 }} onClick={login}>
              登入
            </button>
          </section>
        </main>
        <Footer />
      </>
    );
  }

  return <AdminDashboard password={pw} onLogout={() => {
    sessionStorage.removeItem(SS_KEY);
    setAuthed(false);
    setPw("");
  }} />;
}

const EMPTY: Person = { category: "", town: "", unit: "", name: "", tax_id: "" };

function AdminDashboard({ password, onLogout }: { password: string; onLogout: () => void }) {
  const loadSettings = useServerFn(getSettings);
  const persistSettings = useServerFn(saveSettings);
  const loadSnapshot = useServerFn(adminSnapshot);
  const updateReg = useServerFn(adminUpdateRegistration);
  const deleteReg = useServerFn(adminDeleteRegistration);
  const addReg = useServerFn(adminAddRegistration);
  const saveAct = useServerFn(adminSaveActivity);


  const [acts, setActs] = useState<Activity[]>([]);
  const [regs, setRegs] = useState<Registration[]>([]);
  const [dir, setDir] = useState<DirectoryRow[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [isOpen, setIsOpen] = useState(true);
  const [closeAt, setCloseAt] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [contact, setContact] = useState("");

  const [q, setQ] = useState("");
  const [filterCode, setFilterCode] = useState("");
  const [edits, setEdits] = useState<Record<string, { code: string; plate: string }>>({});

  const [newPerson, setNewPerson] = useState<Person>(EMPTY);
  const [newPhone, setNewPhone] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newPlate, setNewPlate] = useState("");

  const [unregCat, setUnregCat] = useState("");
  const [unregTown, setUnregTown] = useState("");

  const reload = async () => {
    const [snap, s] = await Promise.all([loadSnapshot({ data: { password } }), loadSettings()]);
    if (!snap.ok) {
      setErr(snap.message);
      return;
    }
    setActs(snap.data.activities as Activity[]);
    setRegs(snap.data.registrations as Registration[]);
    setDir(snap.data.directory);
    setIsOpen(s.is_open);
    setCloseAt(toLocalInput(s.close_at));
    setAnnouncement(s.announcement);
    setContact(s.contact_info);
  };


  useEffect(() => {
    reload().catch((e) => setErr(`載入失敗：${(e as Error).message}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of regs) c[r.activity_code] = (c[r.activity_code] ?? 0) + 1;
    return c;
  }, [regs]);

  const registeredKeys = useMemo(() => new Set(regs.map((r) => r.person_key)), [regs]);

  const unregistered = useMemo(
    () =>
      dir.filter(
        (m) =>
          !registeredKeys.has(personKey(m.category, m.town ?? "", m.unit, m.name)) &&
          (!unregCat || m.category === unregCat) &&
          (!unregTown || (m.town ?? "") === unregTown),
      ),
    [dir, registeredKeys, unregCat, unregTown],
  );

  const filtered = useMemo(() => {
    const key = q.trim().toLowerCase();
    return regs.filter((r) => {
      if (filterCode && r.activity_code !== filterCode) return false;
      if (!key) return true;
      return [r.name, r.unit, r.plate ?? "", r.phone ?? ""].some((v) =>
        v.toLowerCase().includes(key),
      );
    });
  }, [regs, q, filterCode]);

  const flash = (m: string) => {
    setMsg(m);
    setErr("");
    setTimeout(() => setMsg(""), 4000);
  };

  const doSaveSettings = async () => {
    const res = await persistSettings({
      data: {
        password,
        is_open: isOpen,
        close_at: closeAt ? new Date(closeAt).toISOString() : null,
        announcement,
        contact_info: contact,
      },
    });
    if (res.ok) flash(res.message);
    else setErr(res.message);
  };

  const saveRow = async (r: Registration) => {
    const e = edits[r.id];
    if (!e) return;
    const res = await updateReg({
      data: { password, id: r.id, activity_code: e.code, plate: normalizePlate(e.plate) },
    });
    if (!res.ok) return setErr(res.message);
    flash(`${r.name} 已更新。`);
    await reload();
  };

  const removeRow = async (r: Registration) => {
    if (!confirm(`確定刪除 ${r.name}（${r.unit}）的報名？名額將立即釋出。`)) return;
    const res = await deleteReg({ data: { password, id: r.id } });
    if (!res.ok) return setErr(res.message);
    flash(`已刪除 ${r.name} 的報名。`);
    await reload();
  };

  const addRegistration = async () => {
    setErr("");
    if (!newPerson.name) return setErr("請完整選擇要新增的人員。");
    if (!newCode) return setErr("請選擇分組活動。");
    if (!isValidPhone(newPhone)) return setErr("手機格式錯誤，請輸入 09 開頭共 10 碼數字。");
    if (!newPlate.trim()) return setErr("請填寫車牌號碼；未開車請填「無」。");
    const res = await addReg({
      data: {
        password,
        category: newPerson.category,
        town: newPerson.town,
        unit: newPerson.unit,
        name: newPerson.name,
        phone: newPhone.trim(),
        activity_code: newCode,
        plate: normalizePlate(newPlate),
      },
    });
    if (!res.ok) return setErr(res.message);
    flash(res.message);
    setNewPerson(EMPTY);
    setNewPhone("");
    setNewCode("");
    setNewPlate("");
    await reload();
  };

  const saveActivity = async (a: Activity, patch: Partial<Activity>) => {
    const res = await saveAct({
      data: {
        password,
        id: a.id,
        name: patch.name ?? a.name,
        quota: patch.quota === undefined ? a.quota : patch.quota,
        description: patch.description ?? a.description ?? "",
        is_active: patch.is_active ?? a.is_active,
        needs_bike_info: patch.needs_bike_info ?? a.needs_bike_info,
        needs_water_declaration: patch.needs_water_declaration ?? a.needs_water_declaration,
      },
    });
    if (!res.ok) return setErr(res.message);
    flash(`「${a.name}」已更新。`);
    await reload();
  };


  return (
    <>
      <Nav />
      <main className="page">
        <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "22px 0 16px" }}>
          <h1 style={{ fontSize: 22, fontWeight: 900 }}>後台管理</h1>
          <button className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }} onClick={onLogout}>
            登出
          </button>
        </div>

        {msg ? <div className="banner banner-info" style={{ marginBottom: 14 }}>{msg}</div> : null}
        {err ? <div className="banner banner-warn" style={{ marginBottom: 14 }}>{err}</div> : null}

        {/* KPI */}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 12,
          }}
        >
          {acts.map((a, i) => {
            const n = counts[a.code] ?? 0;
            return (
              <div className="kpi" key={a.code}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700 }}>
                  <span className="dot" style={{ background: actColor(i) }} />
                  {a.name}
                </div>
                <b>{n}</b>
                <div className="hint">
                  剩餘 {a.quota == null ? "不限" : Math.max(0, a.quota - n)}
                </div>
              </div>
            );
          })}
          <div className="kpi">
            <div style={{ fontSize: 13, fontWeight: 700 }}>總報名數</div>
            <b>{regs.length}</b>
            <div className="hint">通訊錄共 {dir.length} 人</div>
          </div>
          <div className="kpi">
            <div style={{ fontSize: 13, fontWeight: 700 }}>尚未報名人數</div>
            <b>{Math.max(0, dir.length - regs.length)}</b>
            <div className="hint">可於下方「未報名名單」催填</div>
          </div>
        </section>

        {/* 系統設定 */}
        <section className="card" style={{ marginTop: 18 }}>
          <div className="card-title">報名開關與公告</div>
          <div className="grid3" style={{ marginTop: 14 }}>
            <div className="field">
              <label>報名狀態</label>
              <select
                className="select"
                value={isOpen ? "1" : "0"}
                onChange={(e) => setIsOpen(e.target.value === "1")}
              >
                <option value="1">開放報名</option>
                <option value="0">關閉報名</option>
              </select>
            </div>
            <div className="field">
              <label>截止時間</label>
              <input
                className="input"
                type="datetime-local"
                value={closeAt}
                onChange={(e) => setCloseAt(e.target.value)}
              />
              <p className="hint">
                目前設定：{closeAt ? toRocDateTime(new Date(closeAt)) : "未設定"}
              </p>
            </div>
            <div className="field">
              <label>承辦人聯絡資訊</label>
              <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
            </div>
          </div>
          <div className="field" style={{ marginTop: 14 }}>
            <label>首頁公告</label>
            <textarea
              className="input"
              rows={3}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
            />
          </div>
          <button className="btn btn-block-m" style={{ marginTop: 14 }} onClick={doSaveSettings}>
            儲存設定
          </button>
        </section>

        {/* 匯出 */}
        <section className="card">
          <div className="card-title">匯出報名資料</div>
          <p className="card-sub">匯出格式為 Excel（xlsx）。</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
            <button className="btn btn-ghost" onClick={() => exportFullList(regs)}>
              匯出完整名單
            </button>
            <button className="btn btn-ghost" onClick={() => exportByActivity(regs)}>
              匯出分組名冊
            </button>
            <button className="btn btn-ghost" onClick={() => exportPlates(regs)}>
              匯出車牌清單
            </button>
          </div>
        </section>

        {/* 名單 */}
        <section className="card">
          <div className="card-title">報名名單（{filtered.length} 筆）</div>
          <div className="grid3" style={{ marginTop: 12 }}>
            <div className="field">
              <label>搜尋</label>
              <input
                className="input"
                value={q}
                placeholder="姓名／單位／車牌／手機"
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="field">
              <label>分組篩選</label>
              <select
                className="select"
                value={filterCode}
                onChange={(e) => setFilterCode(e.target.value)}
              >
                <option value="">全部分組</option>
                {acts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>姓名</th>
                  <th>單位</th>
                  <th>統一編號</th>
                  <th>手機</th>

                  <th>分組活動</th>
                  <th>車牌</th>
                  <th>送出時間</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const e = edits[r.id] ?? { code: r.activity_code, plate: r.plate ?? "" };
                  return (
                    <tr key={r.id}>
                      <td>{r.name}</td>
                      <td>{r.unit}</td>
                      <td>{r.tax_id ?? ""}</td>
                      <td>{r.phone}</td>

                      <td>
                        <select
                          className="select"
                          value={e.code}
                          onChange={(ev) =>
                            setEdits((p) => ({ ...p, [r.id]: { ...e, code: ev.target.value } }))
                          }
                        >
                          {acts.map((a) => (
                            <option key={a.code} value={a.code}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ minWidth: 120 }}
                          value={e.plate}
                          onChange={(ev) =>
                            setEdits((p) => ({ ...p, [r.id]: { ...e, plate: ev.target.value } }))
                          }
                        />
                      </td>
                      <td>{toRocDateTime(r.created_at)}</td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="btn btn-sm" onClick={() => saveRow(r)}>
                            儲存
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => removeRow(r)}>
                            刪除
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8}>目前沒有符合條件的報名紀錄。</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        {/* 後台新增 */}
        <section className="card">
          <div className="card-title">後台新增報名</div>
          <p className="card-sub">前台關閉時仍可由後台代為新增。</p>
          <div style={{ marginTop: 14 }}>
            <PersonPicker
              value={newPerson}
              onChange={setNewPerson}
              extra={
                <div className="field">
                  <label>
                    聯絡手機 <span className="req">必填</span>
                  </label>
                  <input
                    className="input"
                    value={newPhone}
                    placeholder="09xxxxxxxx"
                    onChange={(e) => setNewPhone(e.target.value)}
                  />
                </div>
              }
            />
          </div>
          <div className="grid3" style={{ marginTop: 14 }}>
            <div className="field">
              <label>
                分組活動 <span className="req">必填</span>
              </label>
              <select className="select" value={newCode} onChange={(e) => setNewCode(e.target.value)}>
                <option value="">請選擇分組</option>
                {acts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>
                車牌號碼 <span className="req">必填</span>
              </label>
              <input
                className="input"
                value={newPlate}
                placeholder="未開車請填 無"
                onChange={(e) => setNewPlate(e.target.value)}
              />
            </div>
          </div>
          <button className="btn btn-block-m" style={{ marginTop: 14 }} onClick={addRegistration}>
            新增報名
          </button>
        </section>

        {/* 未報名名單 */}
        <section className="card">
          <div className="card-title">未報名名單（{unregistered.length} 人）</div>
          <div className="grid3" style={{ marginTop: 12 }}>
            <div className="field">
              <label>類別篩選</label>
              <select className="select" value={unregCat} onChange={(e) => setUnregCat(e.target.value)}>
                <option value="">全部類別</option>
                {uniq(dir.map((d) => d.category)).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>鄉鎮篩選</label>
              <select className="select" value={unregTown} onChange={(e) => setUnregTown(e.target.value)}>
                <option value="">全部鄉鎮</option>
                {uniq(dir.map((d) => d.town)).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>類別</th>
                  <th>鄉鎮</th>
                  <th>單位</th>
                  <th>姓名</th>
                </tr>
              </thead>
              <tbody>
                {unregistered.map((m) => (
                  <tr key={`${m.unit}-${m.name}`}>
                    <td>{m.category}</td>
                    <td>{m.town}</td>
                    <td>{m.unit}</td>
                    <td>{m.name}</td>
                  </tr>
                ))}
                {unregistered.length === 0 ? (
                  <tr>
                    <td colSpan={4}>目前沒有未報名人員。</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        {/* 活動管理 */}
        <section className="card">
          <div className="card-title">活動管理</div>
          <div style={{ marginTop: 14, display: "grid", gap: 14 }}>
            {acts.map((a) => (
              <ActivityEditor key={a.id} activity={a} onSave={saveActivity} />
            ))}
            {acts.length === 0 ? <p className="hint">尚未建立任何分組活動資料。</p> : null}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

function ActivityEditor({
  activity,
  onSave,
}: {
  activity: Activity;
  onSave: (a: Activity, patch: Partial<Activity>) => void;
}) {
  const [name, setName] = useState(activity.name);
  const [quota, setQuota] = useState(activity.quota == null ? "" : String(activity.quota));
  const [desc, setDesc] = useState(activity.description ?? "");
  const [active, setActive] = useState(activity.is_active);
  const [bike, setBike] = useState(activity.needs_bike_info);
  const [water, setWater] = useState(activity.needs_water_declaration);

  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 18, padding: 16 }}>
      <div className="grid3">
        <div className="field">
          <label>活動名稱（{activity.code}）</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>名額（留空＝不限）</label>
          <input
            className="input"
            inputMode="numeric"
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
          />
        </div>
        <div className="field">
          <label>是否啟用</label>
          <select className="select" value={active ? "1" : "0"} onChange={(e) => setActive(e.target.value === "1")}>
            <option value="1">啟用</option>
            <option value="0">停用</option>
          </select>
        </div>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <label>活動說明</label>
        <textarea className="input" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 12, fontSize: 14 }}>
        <label>
          <input type="checkbox" checked={bike} onChange={(e) => setBike(e.target.checked)} /> 需填身高／電輔車
        </label>
        <label>
          <input type="checkbox" checked={water} onChange={(e) => setWater(e.target.checked)} /> 需勾選水域安全聲明
        </label>
      </div>
      <button
        className="btn btn-sm"
        style={{ marginTop: 14 }}
        onClick={() =>
          onSave(activity, {
            name,
            quota: quota.trim() === "" ? null : Number(quota),
            description: desc,
            is_active: active,
            needs_bike_info: bike,
            needs_water_declaration: water,
          })
        }
      >
        儲存活動設定
      </button>
    </div>
  );
}
