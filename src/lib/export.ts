import type { Registration } from "./db";
import { toRocDateTime } from "./roc";

async function xlsx() {
  return await import("xlsx");
}

function download(wb: unknown, filename: string, XLSX: typeof import("xlsx")) {
  XLSX.writeFile(wb as import("xlsx").WorkBook, filename);
}

const FULL_HEADER = [
  "序號",
  "類別",
  "鄉鎮",
  "單位",
  "統一編號",
  "姓名",
  "手機",
  "分組活動",
  "車牌號碼",
  "身高",
  "電輔車",
  "送出時間",
  "最後更新",
];

function rowOf(r: Registration, i: number) {
  return [
    i + 1,
    r.category,
    r.town ?? "",
    r.unit,
    r.tax_id ?? "",
    r.name,
    r.phone ?? "",
    r.activity_name,
    r.plate ?? "",
    r.height_cm ?? "",
    r.need_ebike ? "是" : "",
    toRocDateTime(r.created_at),
    toRocDateTime(r.updated_at),
  ];
}

export async function exportFullList(rows: Registration[]) {
  const XLSX = await xlsx();
  const ws = XLSX.utils.aoa_to_sheet([FULL_HEADER, ...rows.map(rowOf)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "完整名單");
  download(wb, "分組活動_完整名單.xlsx", XLSX);
}

export async function exportByActivity(rows: Registration[]) {
  const XLSX = await xlsx();
  const wb = XLSX.utils.book_new();
  const groups = new Map<string, Registration[]>();
  for (const r of rows) {
    const list = groups.get(r.activity_name) ?? [];
    list.push(r);
    groups.set(r.activity_name, list);
  }
  if (groups.size === 0) groups.set("無資料", []);
  for (const [name, list] of groups) {
    const ws = XLSX.utils.aoa_to_sheet([FULL_HEADER, ...list.map(rowOf)]);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 30));
  }
  download(wb, "分組活動_分組名冊.xlsx", XLSX);
}

export async function exportPlates(rows: Registration[]) {
  const XLSX = await xlsx();
  const data = rows
    .filter((r) => r.plate && r.plate !== "無")
    .map((r) => [r.name, r.unit, r.plate]);
  const ws = XLSX.utils.aoa_to_sheet([["姓名", "單位", "車牌"], ...data]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "車牌清單");
  download(wb, "分組活動_車牌清單.xlsx", XLSX);
}
