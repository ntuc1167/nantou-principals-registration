## 專案範圍評估

您提供的 Prompt 規格量體極大（含 Supabase 資料庫、Auth、RLS、RPC 交易、室友邀請/配對狀態機、通訊錄 208 筆匯入、後台管理、CSV 匯出、匿名 session 草稿等）。若要「一次到位」品質難以保證，建議分階段交付。

## 建議分階段

### 階段 1（本輪執行）：啟用 Lovable Cloud + 前台報名可用版
1. 啟用 Lovable Cloud（Supabase）
2. 建立資料表 migration：`event_settings`、`directory_members`、`registrations`、`room_invitations`、`room_assignments`、`registration_drafts`，含 RLS 與索引
3. 匯入附件 xlsx 208 筆通訊錄（分類轉換、手機清洗、來源保留）
4. 主視覺 png 上傳為專案資產（Banner 右側）
5. 建立首頁：Hero、活動資訊、報名表單（選擇本人→輸入手機→性別/餐點/住宿模式）、我的報名、住宿狀態列表
6. 高度還原附件 HTML 的版面（色彩 tokens、卡片、pill、banner、tag）

### 階段 2：室友邀請/配對邏輯
- RPC：`send_invitation` / `accept_invitation` / `decline` / `cancel` / `release_pair`
- 狀態機：pending→accepted_draft→accepted / declined / superseded
- 交易更新 `registrations.stay_mode`

### 階段 3：後台
- 固定 admin 帳號（`VITE_ADMIN_EMAIL` + Supabase Auth 密碼 CHANGE_ME_ADMIN_PASSWORD）
- 只顯示「管理密碼」欄位的登入 Modal
- app_metadata.role='admin' + RLS 授權
- 統計、報名列表、通訊錄管理、活動設定、截止時間、報名開關、CSV 匯出、SheetJS 重新匯入

### 階段 4：安全強化與收尾
- 登入嘗試限制、session 過期回前台
- 匿名 session 儲存 draft
- 全站 QA、通訊錄手機遮罩、錯誤訊息一致化

## 本輪具體交付
- 啟用 Cloud
- 完成階段 1 全部項目（前台可實際新增/查詢報名，資料寫入 Supabase）
- 後續階段作為第二、三輪指令繼續

## 請確認
1. 同意此分階段（本輪先做階段 1）？或您希望我一次嘗試全部（品質風險較高）？
2. `VITE_ADMIN_EMAIL` 要用哪個 email 作為管理員？（例：`t05596@gmail.com`）
