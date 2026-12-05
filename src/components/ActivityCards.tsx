import { useState } from "react";
import { actColor, isFull, type Activity } from "@/lib/db";

export function ActivityCards({
  activities,
  counts,
  value,
  onSelect,
  disabled,
  className,
}: {
  activities: Activity[];
  counts: Record<string, number>;
  value: string;
  onSelect: (a: Activity) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (activities.length === 0) {
    return <p className="hint">尚未建立分組活動資料。</p>;
  }

  return (
    <div className={className}>

      {activities.map((a, i) => {
        const n = counts[a.code] ?? 0;
        const full = isFull(a, n) && a.code !== value;
        const rest = a.quota == null ? null : Math.max(0, a.quota - n);
        return (
          <div
            key={a.code}
            className="act"
            data-selected={value === a.code}
            data-full={full}
            style={{ ["--act-color" as string]: actColor(i) }}
            role="button"
            tabIndex={0}
            onClick={() => !full && !disabled && onSelect(a)}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !full && !disabled) onSelect(a);
            }}
          >
            <span className="blob" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="act-name">{a.name}</span>
                {full ? <span className="tag tag-full">已額滿</span> : null}
                {a.quota == null ? <span className="tag">不限名額</span> : null}
              </div>
              <div className="hint">
                名額 <b className="quota-num">{a.quota == null ? "不限" : a.quota}</b>　已報名{" "}
                <b className="quota-num">{n}</b>　剩餘{" "}
                <b className="quota-num">{rest == null ? "不限" : rest}</b>
              </div>
              {a.quota != null ? (
                <div className="bar">
                  <span style={{ width: `${Math.min(100, (n / a.quota) * 100)}%` }} />
                </div>
              ) : null}
              {a.description ? (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ marginTop: 10 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded(expanded === a.code ? null : a.code);
                    }}
                  >
                    {expanded === a.code ? "收合說明" : "查看說明"}
                  </button>
                  {expanded === a.code ? (
                    <p className="hint" style={{ whiteSpace: "pre-wrap" }}>
                      {a.description}
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
