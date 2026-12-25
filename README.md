# 風力發電教具總站

給老師與學生的入口頁。葉片、齒輪、底座各自留在原來的倉庫維護，這個網站只放整機規格、待決定事項、設計器卡片、接口對照、組裝關係和 KidWind 檢核，不複製它們的程式。

網站在 `docs/`。路徑都是相對的，要開 GitHub Pages 時，用 main 分支的 `/docs`。

風機模擬實驗室在 `docs/simulator/`，見下面「風機模擬實驗室」。

`docs/tunnel/` 是整台風機 3D 氣流模擬的圖和說明，`docs/files/worksheet-student.pdf` 是學生版學習單。含答案的教師版不要放進來，這個網站是公開的。

首頁由上到下（最上面是「上課用」入口）：

1. **整機規格**：三個設計器共用的數字（葉輪直徑、片數、齒輪比、發電機、整機重）。
2. **待決定與待確認**：要老師拍板的事，加上下面接口表和檢核裡所有標黃的項目，自動集中成一張清單。
3. **設計器**：每個設計器一張卡片，有縮圖、版本、預設值和「開啟設計器」連結。
4. **接口對照**：兩個零件相接時，哪些尺寸兩邊要一樣。
5. **組裝關係**：從葉片到底板、尾翼的順序。
6. **KidWind 檢核**：圓柱包絡、高度、防傾倒等。

## 本機預覽

需要 Node.js 18 以上。不必安裝套件。

```bash
npm test                 # 檢查資料檔，並實際連線每個網址
npm run test:offline     # 同上，但不連網
npm run test:simulator   # 只檢查風機模擬的計算
npm run check-updates    # 看哪個設計器的 main 比卡片記的還新
python3 -m http.server 8765 --directory docs
```

然後打開 <http://127.0.0.1:8765/>。不要用檔案總管直接點 `index.html`，頁面要讀 `data/components.json`，需要網站伺服器。

## 風機模擬實驗室

`docs/simulator/` 是給學生操作的網頁，不需要安裝套件，也不收集資料，設定只存在自己的瀏覽器。

- 基本模式有風速、片數、安裝角、齒輪比、負載電阻，加上戶外、風洞 A、風洞 B。進階模式再開放葉片外形、風向、齒輪效率、發電機參數和校正。
- 計算都在 `js/model.js`，不碰畫面：葉片元素動量法 → 齒輪 → 直流發電機 → 電阻，從靜止開始找第一個扭力平衡的轉速。
- 翼型係數在 `js/airfoil.js`，表面壓力在 `js/pressure.js`，都由 NeuralFoil 0.3.3 算出，不是量測值。
- 電解產氫把負載電阻換成電解槽：起始電壓 2.0 V、內阻 10 Ω、電流效率 100%，都是假設，實測後改 `model.js` 的 `CELL`。
- 壓力分布只算到攻角 24 度，更大時網頁會說明原因，不畫圖。
- 風洞用封閉流道致動盤（Garrett & Cummins 2007）和等效風速（Bahaj 等人 2007），再加上固定壓力風扇的風速下降。阻塞比 44% 已超出這類公式可靠的範圍，結果只適合比較設計。
- 發電機的內阻、電壓常數、摩擦由大會規格表推算，齒輪效率 70% 和風洞阻力係數 2 是假設。實測後改 `model.js` 的 `OFFICIAL_GENERATOR` 和 `DEFAULTS`。

葉片站位抄自葉片壓模設計器 v1.8.0 的 `DEFAULT_STATIONS` 和 `EXPO_STATIONS`。那邊改了，`model.js` 的 `BLADES` 要跟著改。

## 更新一個設計器

設計器改版後，卡片上的數字不會自己變。`npm run check-updates` 會列出哪個設計器的 main 已經比卡片記的 `commit` 新，並給一個 GitHub 比較連結。照那個連結看改了什麼，再：

1. 改 `components.json` 那一筆的 `version`、`versionSource`、`commit`，以及受影響的 `defaults`、`computed`、`interfaces`、`checks`。
2. 重截縮圖（1440×900 畫面），覆蓋 `docs/assets/` 裡同名的 PNG。
3. 改 `site.readAt` 為讀取日期。若共用規格或待決定事項有變，一併改 `site.spec`、`site.decisions`。
4. 跑 `npm test`。

## 如何新增一個設計器

頁面上的卡片、接口對照表、組裝關係圖都只讀 `docs/data/components.json`。新增一筆設計器，三處會一起更新，不用改 `index.html`。

1. 到那個設計器的倉庫讀 README 和原始碼。版號、預設尺寸只抄程式裡的數字。程式沒有寫的，值就寫「待確認」，不要自己估。
2. 用無頭瀏覽器打開它的網頁，截預設畫面，存成 `docs/assets/` 底下的 PNG。檔名用英文，例如 `assets/thumb-my-designer.png`。
3. 打開 `docs/data/components.json`，在 `designers` 陣列加一筆。欄位如下。
4. 存檔後重新整理頁面。
5. 再跑一次 `npm test`。它會檢查 JSON 格式、縮圖在不在，並實際連線每一個 https 連結。

一筆長這樣：

```json
{
  "id": "my-designer",
  "order": 40,
  "name": "新設計器的名稱",
  "purpose": "一句話說明它做什麼。",
  "version": "1.0.0",
  "versionSource": "版號出現在哪個檔案。找不到就寫待確認。",
  "commit": "讀取時的 40 碼 commit SHA",
  "outputs": [{ "type": "STL", "detail": "輸出什麼" }],
  "defaults": [
    { "label": "主要尺寸", "value": "從原始碼抄來的數字", "source": "檔案路徑與常數名" }
  ],
  "links": {
    "open": "https://設計器網址/",
    "github": "https://github.com/擁有者/倉庫"
  },
  "thumbnail": "assets/thumb-my-designer.png",
  "thumbnailAlt": "新設計器的預設畫面",
  "assemblyNodes": [
    { "id": "my-part", "label": "零件名", "order": 35, "detail": "短註", "status": "match" }
  ],
  "interfaces": [],
  "checks": []
}
```

`assemblyNodes` 的 `order` 決定整機箭頭的先後，數字不必連號。`status` 用 `match`、`mismatch` 或 `unconfirmed`。後兩者在圖上是虛線黃框。

要讓接口表多一列，把物件放進這一筆的 `interfaces`：

| 欄位 | 寫什麼 |
| --- | --- |
| `pair` | 哪兩個零件相接，例如「葉片葉根 ↔ 輪轂」 |
| `dimension` | 要兩邊一致的那個尺寸 |
| `mustMatch` | 為什麼這兩個數要相同 |
| `status` | `match` 一致、`mismatch` 不一致、`unconfirmed` 待確認。後兩者標黃 |
| `left` / `right` | 各含 `part`、`value`、`source`。若這一側屬於另一個已收錄的設計器，加上 `designerId` |
| `note` | 不一致或待確認時必填，說明差在哪 |

比賽或使用上的檢核放進 `checks`。`status` 用 `pass`、`warn` 或 `unconfirmed`。沒有就留空陣列 `[]`。三個陣列都要在，不能省掉。

不要把設計器的 JavaScript、STL 或網頁複製進這個倉庫。總站只留網址、縮圖和從原始碼抄來的尺寸。

## 現在收了哪三個

數字以各倉庫 main 的原始碼為準（讀取日 2026-12-25）。README 若和程式不同，以程式為準。

| 設計器 | 版本 | 版本出處 | 讀取時的 commit |
| --- | --- | --- | --- |
| 葉片壓模設計器 | 1.8.0 | `index.html` 標題與 README | `860d67a53a9b60540d0f7371f2cf8f7e2896cacf` |
| 風力齒輪設計室 | 1.3.4 | `package.json` 與 `src/app.jsx` | `e65b1c5322a8fa37072fd3197b5bc33458034a99` |
| 底座支架設計器 | 1.2.14 | `package.json` 與 `src/calc.mjs` 的 `VERSION` | `6a8110d995cca9c59e2cb9d8a7f56fc935ed64e6` |

齒輪設計室的 README 標題仍寫 v1.3.1，頁面和 `package.json` 是 1.3.4。

`site` 底下除了標題與版本，還有：

| 欄位 | 寫什麼 |
| --- | --- |
| `audience` | 頁首「給誰看」 |
| `lede` | 頁首說明 |
| `readAt` | 資料讀取日期，顯示在頁尾 |
| `spec` | 整機規格，每項有 `label`、`value`、`source` |
| `decisions` | 要決定的事，每項有 `title`、`detail`、`source` |

## 檔案

| 路徑 | 內容 |
| --- | --- |
| `docs/index.html` | 頁面骨架，不含設計器名單 |
| `docs/css/site.css` | 版面 |
| `docs/js/site.js` | 讀資料檔並畫出卡片、接口表、組裝圖、檢核 |
| `docs/data/components.json` | 唯一的元件資料 |
| `docs/simulator/` | 風機模擬實驗室：`js/model.js` 計算、`js/scene.js` 立體圖、`js/chart.js` 曲線圖、`js/app.js` 操作 |
| `docs/assets/` | 各設計器預設畫面的縮圖 |
| `scripts/validate.mjs` | `npm test` 執行的檢查，加 `--offline` 不連網 |
| `scripts/test-simulator.mjs` | 檢查模擬的計算 |
| `scripts/check-updates.mjs` | 比對各設計器 main 的最新 commit |
