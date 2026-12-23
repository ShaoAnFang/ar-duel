# AR 對戰

兩支手機在同一個房間用瀏覽器對戰的 H5 射擊遊戲。後鏡頭當背景，準心對到對方身體並開火就扣血。介面與註解使用繁體中文。

## 指令

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發伺服器（http://localhost:5173），會先自動準備 wasm 與模型 |
| `npm run tunnel` | 開 HTTPS 臨時通道給手機用，要和 `npm run dev` 同時執行 |
| `npm test` | 單元測試 |
| `npm run typecheck` | 型別檢查 |
| `npm run build` | 型別檢查並輸出到 `dist/` |
| `npm run setup` | 只準備 wasm 與模型 |

推送到 `main` 會自動測試、建置並部署（`.github/workflows/deploy.yml`）：https://shaoanfang.github.io/ar-duel/

網址參數：`?debug=1` 顯示骨架、命中範圍與效能；`?delegate=cpu` 強制用 CPU 推論。

## 架構規則

- 純前端靜態網站，沒有後端。對戰資料走 WebRTC，不使用 WebXR。
- `src/core/` 只放純函式：不碰 DOM、網路、時鐘，時間一律由參數傳入，全部要有測試。
- 所有可調數值放 `src/config.ts`。
- 房主的手機是唯一裁判。傷害由房主依武器表計算，不接受射手傳來的傷害值；房主自己的射擊也走同一個 `referee`。
- 玩家一律用 `userId` 識別，資料結構用 `Record<userId, ...>`，之後要能加人。
- 不假設兩支手機時鐘一致，只傳剩餘毫秒數。
- 相機影像只在本機處理，不上傳、不錄影、不傳給對手。
- API 有疑問時看 `node_modules` 裡的型別檔。`trystero` 固定 `0.27.0`，不加 `^`。
- 槍枝、圖示、音效自製，不使用現成遊戲的素材、名稱或商標。

## 對戰的資料流

- 開火：`clientSession.fire()` 先在本機判斷能不能開（射速、彈藥、換彈、生死），馬上扣本機彈藥並送出 `ShotMsg` → 房主的 `hostSession` 交給 `referee` → 廣播 `ShotResult` 和 `MatchState`。
- 房主自己當玩家時走 `hostSession.link`，加入者走 `remoteLink(transport)`，兩者介面相同，`clientSession` 不分辨。
- 畫面切換（大廳 → 對戰 → 結算）只由 `MatchState.phase` 決定，寫在 `ui/roomFlow.ts`。
- `referee` 沒有變化時會回傳同一個物件，`hostSession` 用 `===` 判斷要不要廣播。
- 改規則先改 `referee.test.ts`；改連線流程先改 `match.test.ts`（用 `loopbackTransport` 跑完整比賽）。

## 手感

- 特效和音效的數值在 `FEEL`、`AUDIO`，都不影響判定。
- 開火的聲音、火光、後座力在按下時就播；命中標記、傷害數字、受傷效果等房主的 `ShotResult`。
- 提示音（倒數、換彈、勝負）由 `game/matchCues.ts` 比較前後狀態決定，在 `roomFlow` 播放，因為比賽結束時對戰畫面已經被換掉。
- 音效全部在 `ui/audio.ts` 即時合成。
- 被打中時手機會震動（`FEEL.vibrateMs`），只有 Android 有效。靠假的 `<input switch>` 觸發 iPhone 震動的偏方，據第三方資料在 iOS 26.5 已被擋掉，不要加。
- 槍是事先算好的去背圖片（`src/assets/weapons/`），模型和光線追蹤渲染器在 `art/`，不會進到正式網站。改外型：改 `art/pistol.glsl` 或 `art/rifle.glsl`，執行 `npm run dev` 後用電腦的 Chrome 打開 `/art/index.html` 重新輸出，再放回 `src/assets/weapons/`。
- `ui/weaponArt.ts` 的位置、範圍和槍口座標同時決定渲染視角和畫面擺放，改了一定要重新輸出圖片。
- 每把槍有平常拿著（`hip`）和透過瞄具看出去（`aim`）兩組圖片。瞄準時準星頂端就是瞄準點，所以 `aim` 那組不能平移（手槍單發的後座力除外，會馬上回正），只能以準心為中心縮放或傾斜。
- 瞄具高度在 GLSL 的 `SIGHT` 和 `ui/weaponArt.ts` 的 `sight.height` 各有一份，兩邊要一樣，準星才會對齊畫面中心。
- 換彈時會暫時離開瞄準，換完如果還按著就自動回到瞄準。瞄準倍率在 `FEEL.aimZoom`，每把槍不同。

## 容易踩到的地方

- **瞄準點永遠是影片的 (0.5, 0.5)**：影片用 `object-fit: cover` 置中，放大也以中心縮放。會疊在影片上的東西都要用同一個 `.video-layer` class。
- **命中範圍的單位是「身體單位」**（估計的正面肩寬），不能用固定像素。debug 疊圖直接畫 `buildHitZones` 的結果，不要另外算一份。
- **髖部看不見時軀幹是推估的**，debug 以紫色標示。這是使用者同意的規則：近距離時髖部常在畫面外。
- **`index.html` 的 CSP `connect-src` 不能放寬**：MediaPipe 會傳使用統計給 Google，靠它擋掉。console 因此出現的 CSP 錯誤是預期中的。
- **先取得相機權限再 `joinRoom`**，Safari 之後才會提供區網位址。
- **`<video>` 固定在 `.view` 裡，換畫面時不要移動它**，離開 DOM 就會暫停播放。畫面都放在 `.stage`。
- **`makeUserState` 的初始值只是本機預設值**，要呼叫過 `set()` 才會傳給對方。
- **trystero 會同步已離開玩家的舊資料**，`onChange` 要看 `online`，不能當成對方還在線上。
- **離線靠自己的心跳判斷**（3 秒），trystero 的離開通知要 5 秒以上，切到背景時更久。
- **`room-full` 也會通知已在房內的人**，有對手在線時要忽略；真正被擋下的人要立刻退出房間，否則會在對手短暫斷線時搶走位子。
- **`Transport` 是遊戲邏輯唯一認得的連線介面**，不要在 `game/` 或 `ui/` 直接用 trystero。測試用 `loopbackTransport`。
- **射擊間隔用房主收到的時間檢查**（武器間隔的 80%）。Wi-Fi 抖動會讓步槍的合法射擊被誤擋；`?debug=1` 時房主畫面的「拒絕射擊」會顯示次數和原因，太多就調 `MATCH.minFireIntervalRatio`。
- **彈藥數有本機預測**：剛開槍的 `MATCH.ammoSettleMs` 內取本機和房主較小的值，否則連發時數字會往回跳。
- **房主被凍結時沒辦法廣播暫停**，加入者要自己用心跳判斷（`clientSession` 的 `hostLostAt`）。
- **進入比賽後會自動取消「準備」**，否則打完會立刻開始下一場。
- **會移動或縮放影片的效果，準心要一起動**：受傷晃動同時作用在 `.view` 和對戰畫面；瞄準放大只能以中心縮放 `.view`。離開對戰畫面要還原 `view.style.scale`。
- **紅框不能改成每次受傷都重新閃**：`FEEL.hurtHoldMs` 讓它每秒最多明暗 3 次，這是避免誘發光敏性癲癇的安全限制，不要低於 334。
- **音效和動作感測器只能在點擊的當下啟用**，要放在任何 `await` 之前。
- **拿到相機畫面後才能進全螢幕**：Android 的權限通知和網址列都要看得到，使用者才能允許相機；失敗時要退出全螢幕。點擊的授權在權限視窗後可能已過期，`fullscreen.enter()` 會等下一次點擊再進入。
- **使用者自己退出全螢幕後不能自動搶回來**，只能由大廳的「全螢幕」按鈕再進入。
- **Android 的相機權限有兩層**（網站、手機系統給 Chrome 的），被拒時錯誤內容完全相同。`core/cameraHelp.ts` 靠網站權限狀態和被拒的速度區分，給不同的步驟。
- **掃描 QR Code 要輪流放大再試**（`SCAN.scales`）：對方畫面上的 QR Code 很小，又常常是斜的，只用原尺寸常認不出來。掃到的文字只取房間 ID，不要打開掃到的網址。
- **掃描時不進全螢幕**，掃到後才進：全螢幕會鎖定橫向，但掃描時手機通常是直拿的。
- **`manifest` 的 `display` 不能用 `fullscreen`**：從 Android 主畫面圖示打開時會沒有辦法退出。
- **`rotationRate` 的 alpha/beta/gamma 是繞 x/y/z 軸**，和 `deviceorientation` 的同名欄位定義不同。
- **隱藏網址列兩個平台做法不同**：Android 用 `requestFullscreen` 並鎖定橫向（`ui/fullscreen.ts`）；iPhone 沒有開放，改成把頁面撐高讓使用者往上滑（`ui/iphoneViewport.ts`）。
- **iPhone 上 `html` 的 `.tall-page` 不能拿掉**：Safari 靠它收起網址列；從主畫面圖示橫拿打開時，iOS 會少算一條高度（WebKit 336512），也靠它修正。畫面都要用 `position: fixed`。
- **判斷是不是從主畫面圖示打開要用 `isInstalledApp()`**：加入後第一次打開時 `display-mode` 可能還是 `browser`。
- **主畫面圖示的來源是 `public/icons/icon.svg`**，改了要重新輸出 180、192、512 三個 PNG。
- **iOS 模擬器用 GPU 推論會卡住十幾秒**，在模擬器測試要加 `?delegate=cpu`。
- **建置用相對路徑（`base: './'`）**，網站在 `/ar-duel/` 子路徑下。程式裡要用 `import.meta.env.BASE_URL` 組網址，不能寫死 `/` 開頭。
- **wasm 和模型由 `vision/loadBinary.ts` 存進 Cache API**，不用 Service Worker，避免更新後卡在舊版。快取版本是檔案內容的雜湊，由 `vite.config.ts` 算出。
- **GitHub Pages 上同帳號的網站共用同一個來源**，`localStorage` 和快取的名稱都要有 `ar-duel` 前綴。
- **電腦上測兩個玩家**要用一般視窗加無痕視窗，同一個瀏覽器的兩個分頁會被當成同一人。

## 已知限制

- 只追蹤畫面中的一個人（`numPoses: 1`），旁人入鏡可能被當成對手。
- 房主重新整理頁面會遺失裁判狀態，該場比賽直接結束，雙方回到大廳。
- iPhone 側邊的靜音開關打開時，可能聽不到音效。
- iPhone 網頁不能鎖定橫向，也不能震動。
- Android 在靜音模式，或系統關掉「觸控震動」時，被打中不會震動。網頁無法得知，也無法略過這些設定。
- iPhone 用內建相機掃 QR Code 一定會在 Safari 打開，不會打開主畫面上的圖示。要沒有網址列，就從圖示打開後按「加入房間」掃描。
- 推論在主執行緒執行；實測明顯掉幀才移到 Web Worker。

## 進度

分五個階段，標示「停」的階段要等使用者用手機測試後回覆才能繼續。

1. 單機命中測試（完成）
2. 連線大廳（完成）
3. 完整對戰（完成）。同時擊殺：150 ms 內互相打死算平手
4. 手感（完成）
5. 部署到 GitHub Pages，大型檔案只下載一次（已實作）
