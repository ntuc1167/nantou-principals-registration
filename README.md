# 115年南投縣校長會議第二天分組活動報名系統

這是完整可執行的全端專案原始碼，包含前台報名、查詢與修改、管理後台、Excel 匯出，以及資料庫遷移檔。系統使用 TanStack Start、React、TypeScript、Tailwind CSS 與 Lovable Cloud。

> 這不是單一靜態 HTML。報名、名額檢查、密碼驗證與資料庫存取都需要伺服器端程式，因此必須執行完整專案，不能只雙擊 HTML 檔。

## 功能頁面

- `/`：前台報名、四層連動身分選單、活動名額、車牌與活動所需欄位。
- `/lookup`：查詢、修改或取消報名。
- `/admin`：管理密碼登入、報名名單管理、後台新增、活動與系統設定、Excel 匯出。

## 壓縮檔內容

- `src/`：全部前端與伺服器端程式。
- `public/`：網站公開資源。
- `supabase/migrations/`：建立資料表、權限、函式與後續變更的完整遷移檔。
- `package.json`、`bun.lock`：依賴與啟動 scripts。
- `.env.example`：環境變數範本。

壓縮檔刻意不包含：

- `node_modules`、建置輸出或快取。
- 私密 `.env`、伺服器密鑰或其他秘密。
- 通訊錄、報名者個資或任何資料列匯出。

## 方式一：在 Lovable 繼續執行

將此原始碼匯入支援 TanStack Start 的 Lovable 專案，並連結 Lovable Cloud。平台會提供雲端連線所需環境變數；若使用全新的雲端專案，請依時間順序套用 `supabase/migrations/` 內全部遷移檔。

若要在其他主機部署，部署目標必須支援 TanStack Start 的伺服器端功能，並設定下一節所有環境變數。只上傳靜態檔案無法提供完整功能。

## 方式二：本機開發

### 環境需求

- Node.js 22.12 以上（建議使用目前 LTS 版本）
- Bun 1.2 以上

### 安裝與啟動

```bash
bun install
cp .env.example .env
```

編輯 `.env`，填入後端連線值。然後執行：

```bash
bun run dev
```

終端機會顯示本機網址。正式建置指令：

```bash
bun run build
```

### 環境變數

- `VITE_SUPABASE_URL`：前端連線用的後端網址。
- `VITE_SUPABASE_PUBLISHABLE_KEY`：前端公開金鑰。
- `VITE_SUPABASE_PROJECT_ID`：後端專案識別值。
- `SUPABASE_URL`：伺服器端使用的後端網址。
- `SUPABASE_PUBLISHABLE_KEY`：伺服器端公開金鑰。
- `SUPABASE_SERVICE_ROLE_KEY`：僅限伺服器端的高權限密鑰。

目前 Lovable Cloud 不提供伺服器高權限密鑰給使用者匯出，因此本機直接連接現有 Lovable Cloud 無法只靠這個壓縮檔完成設定。若要在 Lovable 之外獨立運行，請使用可自行管理密鑰的後端專案，套用全部遷移檔，再自行匯入通訊錄與活動資料。

**安全提醒：** `SUPABASE_SERVICE_ROLE_KEY` 絕不可加上 `VITE_` 前綴、放進前端程式、提交到版本庫或提供給報名者。

## 資料庫

遷移檔請依檔名時間順序套用，勿只執行最後一版。全新的後端在遷移完成後仍需匯入：

- `directory_members`：人員通訊錄。
- `activities`：分組活動與名額。
- `settings`：系統設定；首次讀取時程式也可建立預設設定列。

本壓縮檔沒有資料庫資料列，也不會覆蓋目前線上系統的資料。

## 常用指令

```bash
bun run dev       # 開發模式
bun run build     # 正式建置
bun run preview   # 預覽建置結果
bun run lint      # 程式碼檢查
```
