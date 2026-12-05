import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Footer, Hero, Nav } from "@/components/chrome";
import { PersonPicker, type Person } from "@/components/PersonPicker";
import { ActivityCards } from "@/components/ActivityCards";
import { QuotaPanel } from "@/components/QuotaPanel";
import { fetchActivities, fetchCounts, openState, type Activity } from "@/lib/db";
import { createRegistration } from "@/lib/registry.functions";
import { getSettings, type PublicSettings } from "@/lib/settings.functions";
import { isValidPhone, normalizePlate, toRocDateTime } from "@/lib/roc";


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "115年南投縣校長會議第二天分組活動報名系統" },
      {
        name: "description",
        content:
          "115年南投縣校長會議第二天（9月4日）分組活動線上報名：確認身分、選擇分組、填寫車牌，即時查看名額。",
      },
      { property: "og:title", content: "115年南投縣校長會議第二天分組活動報名系統" },
      {
        property: "og:description",
        content: "115年南投縣校長會議第二天（9月4日）分組活動線上報名：確認身分、選擇分組、填寫車牌，即時查看名額。",
      },
    ],
  }),
  component: Index,
});

const EMPTY: Person = { category: "", town: "", unit: "", name: "", tax_id: "" };

function Index() {
  const loadSettings = useServerFn(getSettings);
  const submitRegistration = useServerFn(createRegistration);

  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [acts, setActs] = useState<Activity[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const [person, setPerson] = useState<Person>(EMPTY);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [height, setHeight] = useState("");
  const [needEbike, setNeedEbike] = useState(false);
  const [water, setWater] = useState(false);
  const [plate, setPlate] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<null | {
    name: string;
    unit: string;
    activity: string;
    plate: string;
  }>(null);

  useEffect(() => {
    loadSettings().then(setSettings).catch(() => setSettings(null));
    fetchActivities().then(setActs).catch(() => setActs([]));
    fetchCounts().then(setCounts).catch(() => setCounts({}));
  }, [loadSettings]);

  const selected = acts.find((a) => a.code === code) ?? null;
  const state = settings ? openState(settings) : { open: true, reason: "" };

  const refresh = async () => {
    setCounts(await fetchCounts());
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!person.category) e['category'] = "請選擇類別。";
    if (!person.town) e['town'] = "請選擇鄉鎮。";
    if (!person.unit) e['unit'] = "請選擇單位／學校。";
    if (!person.name) e['name'] = "請選擇姓名。";
    if (!phone.trim()) e['phone'] = "請填寫聯絡手機。";
    else if (!isValidPhone(phone)) e['phone'] = "手機格式錯誤，請輸入 09 開頭共 10 碼數字，例如 0912345678。";
    if (!code) e['activity'] = "請選擇一組分組活動。";
    if (selected?.needs_bike_info) {
      const h = Number(height);
      if (!height.trim()) e['height'] = "此組別需填寫身高（公分）以配置車輛。";
      else if (!Number.isFinite(h) || h < 100 || h > 220) e['height'] = "身高請填 100～220 之間的數字（公分）。";
    }
    if (selected?.needs_water_declaration && !water) {
      e['water'] = "此組別涉及水域活動，請先勾選安全聲明才能送出。";
    }
    if (!plate.trim()) e['plate'] = "請填寫車牌號碼；未開車請填「無」。";
    return e;
  };

  const submit = async () => {
    setErrors({});
    const e = validate();
    if (Object.keys(e).length > 0) {
      setErrors(e);
      return;
    }
    setSubmitting(true);
    try {
      const act = selected!;
      const res = await submitRegistration({
        data: {
          category: person.category,
          town: person.town,
          unit: person.unit,
          name: person.name,
          phone: phone.trim(),
          activity_code: act.code,
          plate: normalizePlate(plate),
          height_cm: act.needs_bike_info && height ? Number(height) : null,
          need_ebike: act.needs_bike_info ? needEbike : false,
          water_declared: act.needs_water_declaration ? water : false,
        },
      });

      await refresh();
      if (!res.ok) {
        setErrors({ form: res.message });
        const fresh = await loadSettings();
        setSettings(fresh);
        return;
      }

      setDone({
        name: person.name,
        unit: person.unit,
        activity: res.activity_name,
        plate: res.plate,
      });
      setPerson(EMPTY);
      setPhone("");
      setCode("");
      setHeight("");
      setNeedEbike(false);
      setWater(false);
      setPlate("");
    } catch (err) {
      setErrors({ form: `系統錯誤：${(err as Error).message}` });
    } finally {
      setSubmitting(false);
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

        {settings?.announcement ? (
          <div className="banner banner-info" style={{ marginBottom: 16, whiteSpace: "pre-wrap" }}>
            {settings.announcement}
          </div>
        ) : null}
        {!state.open ? (
          <div className="banner banner-warn" style={{ marginBottom: 16 }}>
            {state.reason}
          </div>
        ) : null}

        <div className="layout">
          <div>
            <section className="card">
              <div className="card-head">
                <span className="step-num step-1">1</span>
                <div>
                  <div className="card-title">確認身分</div>
                  <div className="card-sub">依序選擇類別、鄉鎮、單位與姓名，並填寫聯絡手機。</div>
                </div>
              </div>
              <PersonPicker
                value={person}
                onChange={setPerson}
                markRegistered
                disabled={!state.open}
                extra={
                  <div className="field">
                    <label>
                      聯絡手機 <span className="req">必填</span>
                    </label>
                    <input
                      className="input"
                      data-error={!!errors['phone']}
                      value={phone}
                      inputMode="numeric"
                      placeholder="09xxxxxxxx"
                      disabled={!state.open}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                    {errors['phone'] ? <p className="err">{errors['phone']}</p> : null}
                  </div>
                }
              />
              {["category", "town", "unit", "name"].map((k) =>
                errors[k] ? (
                  <p className="err" key={k}>
                    {errors[k]}
                  </p>
                ) : null,
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <span className="step-num step-2">2</span>
                <div>
                  <div className="card-title">選擇分組活動與車牌</div>
                  <div className="card-sub">
                    每人限選 1 組，並填寫車牌號碼。
                  </div>
                </div>
              </div>

              <div className="step2-grid">
                <ActivityCards
                  className="acts-grid"
                  activities={acts}
                  counts={counts}
                  value={code}
                  disabled={!state.open}
                  onSelect={(a) => {
                    setCode(a.code);
                    setErrors((p) => ({ ...p, activity: "" }));
                  }}
                />
                {errors['activity'] ? <p className="err err-grid">{errors['activity']}</p> : null}

                <div className="plate-panel">
                  <div className="field">
                    <label>
                      車牌號碼 <span className="req">必填</span>
                    </label>
                    <input
                      className="input"
                      data-error={!!errors['plate']}
                      value={plate}
                      disabled={!state.open}
                      placeholder="例如 ABC-1234；未開車請填 無"
                      onChange={(e) => setPlate(e.target.value)}
                      onBlur={(e) => setPlate(normalizePlate(e.target.value))}
                    />
                    <p className="hint">供飯店停車場車牌自動辨識使用；未開車請填「無」。</p>
                    {errors['plate'] ? <p className="err">{errors['plate']}</p> : null}
                  </div>

                  {selected?.needs_bike_info ? (
                    <>
                      <div className="field">
                        <label>
                          身高（公分） <span className="req">必填</span>
                        </label>
                        <input
                          className="input"
                          data-error={!!errors['height']}
                          inputMode="numeric"
                          value={height}
                          onChange={(e) => setHeight(e.target.value)}
                          placeholder="例如 168"
                        />
                        {errors['height'] ? <p className="err">{errors['height']}</p> : null}
                      </div>
                      <div className="field">
                        <label>是否需要電輔車</label>
                        <label style={{ fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={needEbike}
                            onChange={(e) => setNeedEbike(e.target.checked)}
                          />
                          需要電動輔助自行車
                        </label>
                      </div>
                    </>
                  ) : null}

                  {selected?.needs_water_declaration ? (
                    <div>
                      <label style={{ display: "flex", gap: 8, fontSize: 14, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={water}
                          onChange={(e) => setWater(e.target.checked)}
                        />
                        本人已了解本組別包含水域活動，將全程遵守安全規定並穿著救生衣，身體狀況適合參加。
                      </label>
                      {errors['water'] ? <p className="err">{errors['water']}</p> : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {errors['form'] ? (
                <div className="banner banner-warn" style={{ marginTop: 16 }}>
                  {errors['form']}
                </div>
              ) : null}

              <div style={{ marginTop: 18 }}>
                <button
                  className="btn btn-block-m"
                  disabled={submitting || !state.open}
                  onClick={submit}
                >
                  {submitting ? "送出中…" : "送出報名"}
                </button>
              </div>
            </section>

          </div>

          <QuotaPanel />
        </div>
      </main>
      <Footer />

      {done ? (
        <div className="modal-bg" onClick={() => setDone(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 20, fontWeight: 900 }}>報名成功</h2>
            <p className="hint">以下為您的報名資料，請確認無誤。</p>
            <div style={{ marginTop: 14, fontSize: 14, lineHeight: 2 }}>
              <div>姓名：{done.name}</div>
              <div>單位：{done.unit}</div>
              <div>分組：{done.activity}</div>
              <div>車牌：{done.plate}</div>
              <div>
                可修改至：
                {settings?.close_at ? toRocDateTime(settings.close_at) : "報名關閉前"}
              </div>
            </div>
            <div style={{ marginTop: 18, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => setDone(null)}>
                我知道了
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
