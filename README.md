# 脆饭地图（公开只读版）

Threads 上被反复推荐的餐厅合集：11 城 265 家，地图 / 列表双视图、城市页签、菜系筛选、搜索。
卡片外链：国内店是大众点评 + 高德地图 + Apple 地图，海外店是 Google Maps + Apple 地图。
纯静态站，没有后端、没有账号、没有删除和拉取功能，打开就能看。

## 文件

- `index.html` — 页面和全部逻辑（原生 JS，地图用 Leaflet + OpenStreetMap 瓦片，CDN 加载）
- `data.json` — 265 家餐厅数据（店名、城市、区域、菜系、招牌、描述、提及次数、照片路径、坐标、来源帖短链）
- `photos/` — 146 家的实拍照片；没有照片的店显示首字占位，点「大众点评」看店铺图

## 部署

### GitHub Pages

1. 在 GitHub 新建一个仓库（比如 `threads-food-map`），把这个文件夹里的全部文件推上去（`index.html`、`data.json`、`photos/`、`README.md` 都在仓库根目录）。
2. 仓库 Settings → Pages → Build and deployment 选 **Deploy from a branch**，Branch 选 `main` / `(root)`，保存。
3. 等一两分钟，页面地址是 `https://<你的用户名>.github.io/threads-food-map/`。

### Vercel

- 把仓库连到 Vercel（Add New → Project → Import 这个 GitHub 仓库），Framework Preset 选 **Other**，直接 Deploy，不用任何构建命令。
- 或者在 Vercel 控制台把这个文件夹拖进去部署。

Netlify 同理：拖放文件夹或连仓库，发布目录就是根目录。

注意：不要直接双击用 `file://` 打开 `index.html`，浏览器会拦 `data.json` 的加载；本地预览用 `python3 -m http.server` 起个静态服务再打开 `http://localhost:8000`。

## 更新数据

数据是导出那一刻的快照（265 家），不会自动跟随 Muse 里的脆饭地图更新。要更新：

- **手动改**：直接编辑 `data.json`，每家一个对象，字段照现有格式；新照片放进 `photos/`，`photo` 填相对路径（如 `photos/xxx.jpg`），没有照片填 `null`。改完提交推送，GitHub Pages / Vercel 会自动重新部署。
- **重新导出**：在 Muse 里让它重新导出一份部署包，覆盖 `data.json` 和 `photos/` 再推送。

来源链接只保留 `https://www.threads.net/t/<帖子码>` 短链，不带推荐人用户名。

## 收录规则

只提及一次且赞数少于 10 的推荐不收录；不显示推荐人。
