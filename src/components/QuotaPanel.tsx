import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { actColor, fetchActivities, fetchCounts, isFull, type Activity } from "@/lib/db";

export function QuotaPanel({ showLookupCard = true }: { showLookupCard?: boolean }) {
  const [acts, setActs] = useState<Activity[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const load = async () => {
      try {
        const [a, c] = await Promise.all([fetchActivities(), fetchCounts()]);
        setActs(a);
        setCounts(c);
      } catch {
        /* 忽略側欄載入錯誤，主流程仍可運作 */
      }
    };
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <aside className="aside-grid">
      <div className="card">
        <div className="card-title">即時名額</div>
        <p className="card-sub">每 30 秒自動更新</p>
        <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
          {acts.length === 0 ? (
            <p className="hint">尚未設定分組活動。</p>
          ) : (
            acts.map((a, i) => {
              const n = counts[a.code] ?? 0;
              const rest = a.quota == null ? null : Math.max(0, a.quota - n);
              return (
                <div key={a.code}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="dot" style={{ background: actColor(i) }} />
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{a.name}</span>
                  </div>
                  <div className="hint" style={{ marginTop: 4 }}>
                    已報名 <b className="quota-num">{n}</b> ／ 上限{" "}
                    {a.quota == null ? "不限" : a.quota} ／ 剩餘{" "}
                    <b className="quota-num">{rest == null ? "不限" : rest}</b>
                    {isFull(a, n) ? <span className="tag tag-full" style={{ marginLeft: 6 }}>已額滿</span> : null}
                  </div>
                  <div className="bar">
                    <span
                      style={{
                        width: a.quota ? `${Math.min(100, (n / a.quota) * 100)}%` : "0%",
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {showLookupCard ? (
        <div className="card">
          <div className="card-title">查詢／修改我的報名</div>
          <p className="card-sub">已完成報名者可於截止前修改或取消。</p>
          <Link to="/lookup" className="btn btn-sm" style={{ marginTop: 12 }}>
            前往查詢‧修改
          </Link>
        </div>
      ) : null}
    </aside>
  );
}
