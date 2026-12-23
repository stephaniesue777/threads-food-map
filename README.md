# 脆饭地图 · 公开只读版

原始快照 11 城 265 家。所有原有餐厅、短链和照片分片保留，本次不增加未经确认的店。

## 部署

- GitHub Pages 分支根目录：仍可直接部署；首屏只加载 data.json，照片按需读取 photo-index.json 对应的分片。更新旧格式分片时须同步更新索引。
- 推荐构建：Python 3.10+，执行 `python3 scripts/build.py`，发布 `dist/`。照片按内容哈希转为独立二进制资源，不再请求分片。构建不联网，不生成或替换照片。Vercel 已提供 vercel.json，项目输出目录 dist。
- GitHub Pages 自定义 Actions 构建：checkout → python3 scripts/build.py → 上传 dist 为 Pages artifact → deploy-pages（Settings → Pages → Source 选 GitHub Actions）。不要同时启用两种 Pages 部署。
- 本地：`python3 -m http.server 8000 -d dist`；测试 `python3 -m unittest discover -s scripts -v`。

## 数据质量和内部版同步

旧记录没有逐条推荐事件和点赞证据。迁移脚本只补充 max_likes=null、count_status=legacy_unverified、precision=unconfirmed，不改原始字段。检测共享且无区域/地址的坐标，仅隐藏地图落点，不删除餐厅。精度应由核实后的证据明确写为 exact / area / city；city 不落餐厅针。原有分片仅表示已有对应图片，不证明所有照片版权或真实性已重新核验。

`python3 scripts/migrate.py data.json migrated.json`（独立输出，避免覆盖原数据）。

私有 DB 是唯一权威数据源，公开仓库只接收审过的快照。内部代码未在本仓库，以下为接口契约，不是已配置的 DB 同步任务。

### 每周管道

1. Meta Threads 官方 keyword_search (RECENT)；TOP 用于低频回补。按城市、脆饭/脆糕/面包/甜品和菜系组合。每个查询记录水位、上次成功时间、重扫最近 7 天；仅成功完成后推进水位；遇 429 按 Retry-After 停止/退避。API 未授权的第三方评论区通过用户授权提交/人工核对，不绕访问限制。不要记录推荐人的账号或原始帖子正文。
2. OCR/视觉：仅对有权处理的帖内截图临时本地提取店名/商圈，裁除人物、昵称、handle；OCR 与分享链接标题只是候选；无法确认店名、城市、分店和正向语境就进入人工审核，不入公开库。不把截图当店铺照片。
3. 单位是一个独立推荐帖或回复的短链，不是父帖。重复命中同短链只算一次；点赞取该条本身，不借父帖点赞；未知为 null。两条不同的正向证据或一条本身 >=10 赞。无法区分推荐者时不能声称不同用户。已有历史 mentions 不盲加，verified_mentions 单列，旧数保留直到回溯可核验。
4. 异名候选通过 NFKC、空格/大小写归一、城市、已确认地址、距离及人工确认。共享坐标不代表同店；不同分店不自动合并；私有 aliases 表只保存审核过的同店映射。设备地理坐标采用 WGS84；高德外链仍用店名城市搜索。Nominatim 仅在维护者知情并承担其 [政策](https://operations.osmfoundation.org/policies/nominatim/) 时使用；周期性批量优先自托管/商用服务，缓存、单线程、定时任务最多每分钟 4 请求，保留 OSM attribution，禁止前端批量查询。无法确认地址/坐标留空。
5. 照片优先店家授权素材、推荐者明确授权、自己拍摄、开放许可且同店同城可核对的图片；保存私有 provenance（许可、核验日期、店铺地址及内容哈希），许可要求署名时选择不含推荐者身份的授权方式或不发布。缩略图可用 WebP/AVIF 后保留合规源文件；不盗链点评/美团/小红书，不从泛图搜索猜图。既有照片待逐张核验。
6. 私有库先写 evidence（source+canonical restaurant 唯一），原子事务中查 blacklist，再发布。删除/撤销与拉取共用事务锁；别名也需查黑名单。负面/分化进入人工复核、冻结对外发布。流水线不得把私有 ledger/blacklist/raw data 上传到公开 GitHub。

### 已实现的 reviewed evidence 合并器

`scripts/merge.py` 不联网，只接受人工批准的最小化数据。私有 batch/ledger 为 JSON 数组，每条允许 name, city, source（threads.net/t/短链）, likes（非负整数或 null）, sentiment（positive/negative/mixed/unknown）, reviewed=true。私有 blacklist 数组仅 name/city；可选 aliases 对象为规范化 city|name -> city|name。同一来源重复/同一批次重试不会增加提及；只允许明确确认的别名；不推测照片、地址、菜系、描述。

```sh
python3 scripts/merge.py --snapshot data.json --ledger .private/ledger.json --batch .private/reviewed.json --blacklist .private/blacklist.json --out .private/next.json --ledger-out .private/next-ledger.json --report .private/report.json
```

私有集成方必须审阅 report（尤其既有店的负面/分化），补分类和合法照片，检查别名/分店及地址，再决定是否发布 next.json；不能将 output 自动无条件覆盖线上。新店允许未分类、不确定字段留空。更新时从 DB 导出字段白名单，运行构建与测试，核对新增/删除/缺图统计后创建公开 PR。内部定时任务用私有服务器凭据和低权限 GitHub App token，只能写快照分支。公开站没有任何写入接口或密钥。暂未取得内部数据库代码或 Meta token，因此不伪造 API 自动拉取能力。

## 增长

保留城市动态扩展，脆糕跨城专题采用菜系归一（原始字段不改），默认历史提及排序。郑州、大连、首尔优先搜当地多语言食物名和脆糕关键词；不能为了覆盖率放宽阈值。热度排序等可审核点赞覆盖足够后再启用。
