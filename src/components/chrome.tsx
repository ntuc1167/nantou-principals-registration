import { Link, useRouterState } from "@tanstack/react-router";
import { toRocDateTime } from "@/lib/roc";
import type { PublicSettings } from "@/lib/settings.functions";

function Logo() {
  return (
    <span className="nav-logo" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 26 26">
        <rect x="4" y="8" width="18" height="4" rx="2" fill="#fff" />
        <rect x="7" y="15" width="12" height="4" rx="2" fill="#fff" />
      </svg>
    </span>
  );
}

const TABS = [
  { to: "/", label: "前台報名" },
  { to: "/lookup", label: "查詢‧修改" },
  { to: "/admin", label: "後台管理" },
] as const;

export function Nav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <header className="nav">
      <div className="nav-inner">
        <Logo />
        <span className="nav-title">115年南投縣校長會議</span>
        <nav className="nav-tabs">
          {TABS.map((t) => (
            <Link key={t.to} to={t.to} className="nav-tab" data-active={pathname === t.to}>
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

function Face({
  x,
  y,
  glasses = false,
  curl = false,
}: {
  x: number;
  y: number;
  glasses?: boolean;
  curl?: boolean;
}) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      stroke="#231F1C"
      strokeWidth="4"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M-16 -6 L-16 4" />
      <path d="M16 -6 L16 4" />
      <path d="M-18 18 Q0 34 18 18" />
      {glasses ? (
        <>
          <circle cx="-16" cy="-1" r="14" />
          <circle cx="16" cy="-1" r="14" />
          <path d="M-2 -1 L2 -1" />
        </>
      ) : null}
      {curl ? (
        <path d="M-30 -26 q10 -14 20 -4 q10 -14 20 -4 q10 -12 18 -2" />
      ) : (
        <path d="M-26 -24 q12 -12 24 -2" />
      )}
    </g>
  );
}

function HeroArt() {
  return (
    <div className="hero-art">
      <svg
        viewBox="0 0 1200 190"
        preserveAspectRatio="xMidYMid slice"
        width="100%"
        height="100%"
        role="img"
        aria-label="會議主視覺插畫：粉彩橢圓與塗鴉臉譜"
      >
        <rect width="1200" height="190" fill="#E5E4E3" />
        <ellipse cx="90" cy="130" rx="70" ry="52" fill="#85CAC8" />
        <ellipse cx="215" cy="58" rx="46" ry="34" fill="#F1CD63" />
        <ellipse cx="330" cy="126" rx="86" ry="60" fill="#9C97CA" />
        <ellipse cx="452" cy="52" rx="38" ry="30" fill="#F2A679" />
        <ellipse cx="560" cy="120" rx="60" ry="46" fill="#F1CD63" />
        <ellipse cx="672" cy="56" rx="52" ry="38" fill="#85CAC8" />
        <ellipse cx="800" cy="128" rx="92" ry="62" fill="#F2A679" />
        <ellipse cx="940" cy="52" rx="44" ry="32" fill="#9C97CA" />
        <ellipse cx="1058" cy="124" rx="72" ry="54" fill="#85CAC8" />
        <ellipse cx="1168" cy="56" rx="40" ry="30" fill="#F1CD63" />
        <Face x={330} y={116} curl />
        <Face x={800} y={118} glasses />
        <Face x={1058} y={116} />
      </svg>
    </div>
  );
}

export function Hero({ settings }: { settings: PublicSettings }) {
  const open =
    settings.is_open &&
    (!settings.close_at || new Date(settings.close_at).getTime() > Date.now());
  return (
    <section className="hero">
      <HeroArt />
      <div className="hero-band">
        <span className="hero-pill">115 學年度第一學期・第二天分組活動</span>
        <h1 className="hero-slogan">健康友善　熱忱共學</h1>
        <p className="hero-h1">9月4日（星期五）分組活動三選一</p>
        <p className="hero-desc">
          每人限選 1 組、送出 1 次，以利統計交通與保險。
        </p>
        <div className="hero-info">
          <span className="info-pill">報名狀態：{open ? "開放中" : "已關閉"}</span>
          <span className="info-pill">
            截止時間：{settings.close_at ? toRocDateTime(settings.close_at) : "未設定"}
          </span>
          <span className="info-pill">承辦人：{settings.contact_info}</span>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return null;
}

