# 脆饭地图 · 公开只读版

Threads 上被反复推荐的餐厅（脆饭）与面包甜品（脆糕），11 城共 308 家：
上海 112、广州 23、加州湾区 23、成都 22、东京 20、北京 20、杭州 20、
纽约 18、首尔 18、大连 17、郑州 15。只提及一次且推荐帖/评论赞数少于 10 的不收录。

卡片上显示推荐人：@用户名（链到 Threads 原帖短链）+ 推荐人本人的原文，
逐字呈现、不改写不总结。这是 2026-12-24 维护者确认的口径，推荐人信息随
公开仓库一并公开。

## 界面

- **列表 / 地图彻底分割**：列表 tab 罗列卡片；地图 tab 整页全屏地图、
  锁滚动、没有卡片列表，筛选是地图浮层，点中店铺才显示信息面板。
- **地图**：MapLibre GL 单引擎地球投影，城市聚合气泡 → flyTo 飞入城市
  街道图 → 店铺照片标记（聚合点可展开）。地球层是打包进应用的世界陆地
  轮廓自绘（`src/land.js`，Natural Earth 110m），不依赖外部样式/字体请求；
  街道级是免 API key 的 OpenStreetMap 系栅格瓦片多源回退
  （tile.openstreetmap.org → tile.openstreetmap.de → HOT），探测验内容后
  才叠加，全部不可达时陆地骨架与标记照常可见可点。坐标未逐家核实，
  导航请按店名搜索（卡片外链即按店名）。
- **卡片**：soft glass 磨砂卡、右侧方图（无图首字小方块）、mention hearts、
  等宽图标动作行（美团 / 大众点评 / 高德 / Apple，海外 Google + Apple，
  手机优先唤起 App、未安装回退网页）、吸顶毛玻璃筛选（搜索 pill +
  城市 pill 页签 + 菜系/排序下拉）、多词搜索（含推荐人 @用户名与原文）、
  24 家分页。没有删除按钮，公开站没有任何写入接口或密钥。

## 数据与照片

- `data.json`：308 家。每家字段：name / city / area / cuisine / signature /
  description / mentions / photo / lat / lng / address / sources
  （Threads 短链）/ recommenders（[{name, username, text, source, via,
  likes}]，text 为推荐人原文）。广州「牡丹楼」经核查为谐音梗，已移除且
  不在数据内。
- 照片共 178 张：`photo-index.json`（城市|店名 → 分片号）+
  `photos-1.json` … `photos-8.json` 分片（data URI），前端进入视口附近
  才加载对应分片。`data.json` 里 `photo: ""` 表示照片在分片里，
  `photo: null` 表示无图（93 家，首字占位 + 大众点评外链看图）。
  本次新增 25 张本店实拍（photos-7/8 分片）。
- 更新数据时须同步更新 photo-index 与分片；构建脚本会校验索引与分片一致。

## 部署

- 推荐构建：Node 22 + Python 3.10+，`npm ci && npm run build`，发布 `dist/`。
  构建分两步：`python3 scripts/build.py` 把照片分片转成独立二进制文件
  （`dist/photos/<hash>.jpg`，不再请求分片）并写出构建版 `dist/data.json`；
  随后 `vite build` 打包前端（`base: './'`，可部署在子路径）。构建不联网、
  不生成或替换照片。Vercel 已提供 `vercel.json`，输出目录 `dist`。
- GitHub Pages：用自定义 Actions 构建（checkout → setup node/python →
  `npm ci` → `npm run build` → 上传 `dist` 为 Pages artifact →
  deploy-pages，Settings → Pages → Source 选 GitHub Actions）。
  不要再用分支根目录直接部署：源码是 JSX，需要构建。
- 本地：`npm run dev`，或构建后 `python3 -m http.server 8000 -d dist`；
  测试 `python3 -m unittest discover -s scripts -v`。
  CI（`.github/workflows/validate.yml`）跑单测 + 构建 + 产物校验。

## 数据管道（scripts/）

`scripts/` 与 `.github/` 沿用既有版本：

- `build.py`：如上，照片分片 → 独立文件，校验来源短链格式与图片签名。
- `migrate.py`：保守元数据迁移（max_likes / precision / count_status
  缺省值），不编造精确坐标或点赞。构建版 data.json 会带上这些字段，
  前端不依赖它们隐藏店铺。
- `merge.py`：只接受人工批准的最小化证据合并（不联网），同一来源重复
  不增加提及，黑名单店铺不回加；新店字段留空、不推测照片/地址/菜系。
  注意它合并的是提及证据，不产出 recommenders——推荐人原文来自维护者
  的采集导出，更新快照时单独合并进 data.json。
- `discover.py` / `test_merge.py`：候选发现与合并器单测。

私有库是权威数据源，公开仓库只接收审过的快照。坐标经 OpenStreetMap
Nominatim 等来源核对到区域级，未确认的留空；照片为公开来源核对过的
本店图，未逐张复核版权，权利人有异议可联系维护者移除。

线上地址：https://stephaniesue777.github.io/threads-food-map/（GitHub Actions 自动构建部署）
