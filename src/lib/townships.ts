export const CATEGORY_ORDER = ["教育處", "校外會", "高中職", "國民中學", "國民小學"];

export const TOWNSHIP_ORDER = [
  "教育處", "南投市", "草屯鎮", "埔里鎮", "竹山鎮", "集集鎮",
  "名間鄉", "鹿谷鄉", "中寮鄉", "魚池鄉", "國姓鄉", "水里鄉", "信義鄉", "仁愛鄉",
];

export function sortCategories(items: Iterable<string>): string[] {
  const set = new Set(items);
  return CATEGORY_ORDER.filter((t) => set.has(t)).concat([...set].filter((t) => !CATEGORY_ORDER.includes(t)).sort((a, b) => a.localeCompare(b, "zh-Hant")));
}

export function sortTownships(items: Iterable<string>): string[] {
  const set = new Set(items);
  return TOWNSHIP_ORDER.filter((t) => set.has(t)).concat([...set].filter((t) => !TOWNSHIP_ORDER.includes(t)).sort((a, b) => a.localeCompare(b, "zh-Hant")));
}
