import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Footer, Hero, Nav } from "@/components/chrome";
import { PersonPicker, type Person } from "@/components/PersonPicker";
import { ActivityCards } from "@/components/ActivityCards";
import { QuotaPanel } from "@/components/QuotaPanel";
import {
  fetchActivities,
  fetchCounts,
  fetchRegistration,
  openState,
  type Activity,
  type Registration,
} from "@/lib/db";
import { cancelMyRegistration, updateMyRegistration } from "@/lib/registry.functions";
import { getSettings, type PublicSettings } from "@/lib/settings.functions";
import { isValidPhone, normalizePlate, toRocDateTime } from "@/lib/roc";


export const Route = createFileRoute("/lookup")({
  head: () => ({
    meta: [
      { title: "查詢‧修改報名｜115年南投縣校長會議分組活動" },
      {
        name: "description",
        content: "查詢您在115年南投縣校長會議第二天分組活動的報名資料，並可修改分組、車牌、手機或取消報名。",
      },
      { property: "og:title", content: "查詢‧修改報名｜115年南投縣校長會議分組活動" },
      { property: "og:description", content: "查詢報名資料並於截止前修改分組、車牌或取消報名。" },
    ],
  }),
  component: LookupPage,
});

const EMPTY: Person = { category: "", town: "", unit: "", name: "", tax_id: "" };

function LookupPage() {
  const loadSettings = useServerFn(getSettings);
  const updateReg = useServerFn(updateMyRegistration);
  const cancelReg = useServerFn(cancelMyRegistration);

  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [acts, setActs] = useState<Activity[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [person, setPerson] = useState<Person>(EMPTY);
  const [reg, setReg] = useState<Registration | null>(null);
  const [searched, setSearched] = useState(false);
  const [code, setCode] = useState("");
  const [plate, setPlate] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadSettings().then(setSettings).catch(() => setSettings(null));
    fetchActivities().then(setActs).catch(() => setActs([]));
    fetchCounts().then(setCounts).catch(() => setCounts({}));
  }, [loadSettings]);

  const state = settings ? openState(settings) : { open: true, reason: "" };

  const search = async () => {
    setErr("");
    setMsg("");
    if (!person.category || !person.town || !person.unit || !person.name) {
      setErr("請完整選擇類別、鄉鎮、單位與姓名後再查詢。");
      return;
    }
    setBusy(true);
    try {
      const r = await fetchRegistration({
        category: person.category,
        town: person.town,
        unit: person.unit,
        name: person.name,
      });
      setReg(r);
      setSearched(true);
      setCode(r?.activity_code ?? "");
      setPlate(r?.plate ?? "");
      setPhone(r?.phone ?? "");
      setCounts(await fetchCounts());
    } catch (e) {
      setErr(`查詢失敗：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!reg) return;
    setErr("");
    setMsg("");
    if (!code) return setErr("請選擇分組活動。");
    if (!plate.trim()) return setErr("請填寫車牌號碼；未開車請填「無」。");
    if (!isValidPhone(phone)) return setErr("手機格式錯誤，請輸入 09 開頭共 10 碼數字。");

    setBusy(true);
    try {
      const res = await updateReg({
        data: {
          category: person.category,
          town: person.town,
          unit: person.unit,
          name: person.name,
          activity_code: code,
          plate: normalizePlate(plate),
          phone: phone.trim(),
        },
      });
      setCounts(await fetchCounts());
      if (!res.ok) {
        setErr(res.message);
        return;
      }
      setMsg(res.message);
      await search();
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!reg) return;
    setBusy(true);
    try {
      const res = await cancelReg({
        data: {
          category: person.category,
          town: person.town,
          unit: person.unit,
          name: person.name,
        },
      });
      if (!res.ok) {
        setErr(res.message);
        return;
      }
      setReg(null);
      setConfirmCancel(false);
      setMsg(res.message);
      setCounts(await fetchCounts());
    } finally {
      setBusy(false);
    }
  };


  return (
    <>
      <Nav />
      <main className="page">
        <Hero
          settings={
            settings ?? {
              is_open: true,
              close_at: null,
              announcement: "",
              contact_info: "學管科 李沁慧　049-2222106#3075　t05596@gmail.com",
            }
          }
        />
        <div className="layout">
          <div>
            <section className="card">
              <div className="card-head">
                <span className="step-num step-1">1</span>
                <div>
                  <div className="card-title">查詢我的報名</div>
                  <div className="card-sub">選擇類別、鄉鎮、單位與姓名後查詢。</div>
                </div>
              </div>
              <PersonPicker value={person} onChange={setPerson} />
              <div style={{ marginTop: 16 }}>
                <button className="btn btn-block-m" onClick={search} disabled={busy}>
                  查詢報名資料
                </button>
              </div>
              {err ? <p className="err">{err}</p> : null}
              {msg ? (
                <div className="banner banner-info" style={{ marginTop: 14 }}>
                  {msg}
                </div>
              ) : null}
            </section>

            {searched && !reg ? (
              <section className="card">
                <div className="banner banner-warn">
                  查無 {person.name} 的報名資料，請回到「前台報名」頁面完成報名。
                </div>
              </section>
            ) : null}

            {reg ? (
              <section className="card">
                <div className="card-head">
                  <span className="step-num step-2">2</span>
                  <div>
                    <div className="card-title">修改報名內容</div>
                    <div className="card-sub">
                      目前分組：{reg.activity_name}　送出時間：{toRocDateTime(reg.created_at)}
                    </div>
                  </div>
                </div>

                {!state.open ? (
                  <div className="banner banner-warn" style={{ marginBottom: 14 }}>
                    {state.reason}
                  </div>
                ) : null}

                <ActivityCards
                  activities={acts}
                  counts={counts}
                  value={code}
                  disabled={!state.open}
                  onSelect={(a) => setCode(a.code)}
                />

                <div className="grid3" style={{ marginTop: 16 }}>
                  <div className="field">
                    <label>
                      車牌號碼 <span className="req">必填</span>
                    </label>
                    <input
                      className="input"
                      value={plate}
                      disabled={!state.open}
                      onChange={(e) => setPlate(e.target.value)}
                      onBlur={(e) => setPlate(normalizePlate(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>
                      聯絡手機 <span className="req">必填</span>
                    </label>
                    <input
                      className="input"
                      value={phone}
                      disabled={!state.open}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>單位</label>
                    <input className="input" value={reg.unit} readOnly />
                  </div>
                </div>

                <div style={{ marginTop: 18, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button className="btn btn-block-m" onClick={save} disabled={busy || !state.open}>
                    儲存修改
                  </button>
                  <button
                    className="btn btn-danger btn-block-m"
                    onClick={() => setConfirmCancel(true)}
                    disabled={busy || !state.open}
                  >
                    取消報名
                  </button>
                </div>
              </section>
            ) : null}
          </div>
          <QuotaPanel showLookupCard={false} />
        </div>
      </main>
      <Footer />

      {confirmCancel ? (
        <div className="modal-bg" onClick={() => setConfirmCancel(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 20, fontWeight: 900 }}>確認取消報名？</h2>
            <p className="hint">
              取消後名額將立即釋出，若要重新報名需回到前台重新填寫，且可能已無名額。
            </p>
            <div style={{ marginTop: 18, display: "flex", gap: 8 }}>
              <button className="btn btn-danger" onClick={cancel} disabled={busy}>
                確定取消報名
              </button>
              <button className="btn btn-ghost" onClick={() => setConfirmCancel(false)}>
                我再想想
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
