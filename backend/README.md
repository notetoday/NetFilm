# NetFilm Backend

与 NetFilm 前端配套的目录后端：TMDB 服务端代理 + 无凭据时 mock 兜底 + 已授权播放配置。

实现约束（锁版）：

- 仅使用 Node.js 标准库（`node:http` / 全局 `fetch`），无第三方依赖；Node ≥ 18。
- 片源/播放只来自本服务环境变量中明确 `enabled` 且 `authorized` 的供应商配置；无授权时统一返回 `playable:false`。不抓取、不写死任何第三方站点的线路、接口或密钥，不照搬他人站点代码与素材。
- TMDB 凭据只从环境变量读取，代码与仓库中不写死任何 Key。

## 环境变量

复制 `.env.example` 为 `.env` 后填入真实值（`.env` 已被 `.gitignore` 忽略，切勿提交）：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `PORT` | 否 | 监听端口，默认 `8787` |
| `TMDB_ACCESS_TOKEN` | 二选一 | TMDB v4 Read Access Token（Bearer），优先使用 |
| `TMDB_API_KEY` | 二选一 | TMDB v3 API Key，仅在未设置 Access Token 时作为 `?api_key=` 使用 |
| `TMDB_BASE_URL` | 否 | 默认 `https://api.themoviedb.org/3`，必须为 https |
| `TMDB_REQUIRED` | 否 | 设为 `1/true/yes` 时进入严格模式：未配置 TMDB 的目录接口返回 `tmdb_not_configured` 错误（默认关闭，见下） |
| `PLAYBACK_PROVIDERS_JSON` | 否 | 已授权播放供应商的 JSON 数组，见下文；默认 `[]`（未授权） |
| `CORS_ORIGIN` | 否 | 允许的跨域来源，默认 `*`；填单个 Origin 时回显该值并带 `Vary: Origin` |

## 启动

无需安装依赖：

```bash
cd backend
cp .env.example .env   # 填入 TMDB 凭据（无凭据则保持为空，先以 mock 预览）
npm start              # 或 ./start.sh，或 PORT=8787 node src/server.js
npm run dev            # 开发模式（node --watch，Node ≥ 18.11）
```

启动后健康检查：`curl http://localhost:8787/api/health`

## 数据源切换（mock 与错误码）

锁版契约同时要求「未配置时返回统一错误码」与「前端可预览 mock」。按团队决议**优先保证前端可预览**：

- **未配置 TMDB（默认）**：`/api/home`、`/api/detail`、`/api/search`、`/api/discover`、`/api/collection` 返回与真实接口**结构完全一致的 mock 数据**（字段与契约一致，标题带 `Mock` 占位字样并附 `_mock:true`、`_note` 说明）；`/api/health` 返回 `tmdb_configured:false`。
- **配置真实凭据后**：设置 `TMDB_ACCESS_TOKEN`（或 `TMDB_API_KEY`）并重启，全部目录接口自动切换为真实 TMDB 数据，无需改代码。
- **严格模式**：设置 `TMDB_REQUIRED=1` 后，未配置时目录接口改为返回 `{error:{code:"tmdb_not_configured",...}}`（HTTP 503）。错误码定义在 `src/errors.js` 中保留：`invalid_params`、`not_found`、`tmdb_not_configured`、`tmdb_upstream_error`、`rate_limited`。

mock 不存在 ID（如 `/api/detail/movie/999999999`、`/api/collection/999999`）返回统一错误 `{error:{code:"not_found",message:"..."}}`（HTTP 404），不再回退首条；真实 TMDB 路径上游 404 同样映射 `not_found`。

TMDB 代理细节：优先 Bearer Token，兼容 v3 Key；每个上游请求 8 秒超时；遇 HTTP 429/5xx 或网络错误重试 1 次，仍失败分别映射为 `rate_limited` / `tmdb_upstream_error`。图片路径保持 TMDB 原始 `poster_path` / `backdrop_path`（如 `/abc.jpg`），由前端拼 `image.tmdb.org` 尺寸，或后端自行拼接。

## 接口清单

统一成功响应为 JSON；统一错误响应为 `{ "error": { "code": "...", "message": "..." } }`。

### `GET /api/health`

```json
{ "status": "ok", "tmdb_configured": false, "playback_configured": false }
```

`playback_configured` 表示是否存在 enabled 且 authorized 且模板合法的播放供应商。

### `GET /api/home?language=en-US&region=US`

```json
{
  "hero": [{ "id": 278, "media_type": "movie", "title": "...", "poster_path": "/x.jpg", "backdrop_path": "/y.jpg", "year": 1994, "release_date": "1994-09-23", "vote_average": 8.7, "genre_ids": [18, 80], "overview": "..." }],
  "providers": [{ "id": 8, "name": "Netflix", "logo_path": null }],
  "top10": [/* MediaItem × 10 */],
  "collections": [{ "id": 900100, "title": "Mock Collection: Placeholder Saga", "name": "Mock Collection: Placeholder Saga", "item_count": 3, "poster_path": null, "backdrop_path": null, "overview": "Mock placeholder collection for layout preview." }],
  "rails": [{ "id": "trending", "title": "Trending Now", "items": [/* MediaItem */] }]
}
```

`hero` 恒为 `MediaItem[]` 数组（真实路径取 trending 前 5 条，mock 路径取 TRENDING 前 5 条克隆；无数据时为 `[]`，不得为 `null` 或单个对象）。MediaItem 字段固定为：`id, media_type, title, poster_path, backdrop_path, year, release_date, vote_average, genre_ids, overview`。数据源（已配置时）：`/3/trending/all/week`、`/3/movie/popular`、`/3/tv/popular`、`/3/movie/top_rated`、`/3/tv/top_rated`，并尽力合并 `/3/watch/providers/movie|tv` 的 live 供应商结果：live 列表为全球全量（900+ 条，字段 `provider_id`/`provider_name`/`logo_path`，归一化兼容该形状与内部 `{id,name}` 形状，并按 id、再按不区分大小写的 name 去重），首页只展示内置 curated 清单的 9 个供应商（按 `STATIC_PROVIDERS` 顺序，展示名用 curated 名、`logo_path` 取 live 值；拉取失败时回退静态清单、`logo_path` 为 `null`）；其中 Max 只保留现行 id `1899`（旧 id `384` 已删除；TMDB 现行名称为 `HBO Max`，首页沿用既有标签 `Max`，id 不变故 `provider=1899` 筛选照常）。真实路径 `collections` 为 `[]`，口径见下。缓存：`Cache-Control: public, max-age=300`（5 分钟）。

**预告片字段 `trailer`（首页仅 `hero` 项、详情页全量）**：Trailer 对象形状固定为 `{key, site, type, official, name, published_at, embed_url, thumbnail}`，其中 `embed_url` 为 `https://www.youtube-nocookie.com/embed/{key}`，`thumbnail` 为 `https://i.ytimg.com/vi/{key}/hqdefault.jpg`（后端按 key 拼出，不向 TMDB 多取字段）。取数口径：**始终用 `language=en-US` 单独调 TMDB `/{movie|tv}/{id}/videos`**（不能跟随请求语言——TMDB 在 `zh-CN` 下对有预告的片子也返回 0 条，2026-12-31 实测 10/10 样本 zh-CN 为 0、en-US 为 10/10）；仅考虑 `site=YouTube` 且 `type` 为 Trailer/Teaser/Clip 的视频，挑选规则为类型优先（Trailer > Teaser > Clip）、同类型内 official 优先、再按 `size` 大者优先（`published_at` 倒序兜底）。`trailer` 为最佳一条或 `null`（无可用预告、上游失败、mock 模式时为 `null`，字段始终存在）；`official:false` 的 Trailer 在无官方预告时仍作为 `trailer` 返回。详情页另有 `trailers` 数组：最多 3 条 official Trailer（同排序、按 key 去重），无官方 Trailer 时为 `[]`（字段始终存在）。首页 `hero` 项另有 `trailers` 候选数组（与详情页条目同结构、最多 3 条、按 key 去重）：与详情页不同，hero 候选跨类型挑选（Trailer > Teaser > Clip、official 优先、`size` 大优先、`published_at` 倒序），第一条通常与单条 `trailer` 同片，供前端在首选约 5 秒未起播时切换下一候选；无合格候选时为 `[]`，字段始终存在。mock 模式下 hero 为 `trailer:null`、`trailers:[]`。首页只对 `hero` 的 5 部做 enrich（并发请求，单部失败降级 `trailer:null` 不影响首页其余内容），**Fan Edit 类排除**：标题（`name`）含 `Fan Edit`、`Fan Trailer`、`Fan-Made`、`Unofficial`（不区分大小写、允许空格/连字符变体）的条目直接排除——不进单条 `trailer` 首选，也不进详情页或 hero 的 `trailers` 候选（即使 TMDB 标 `official:true`）；无其他合格条目时 `trailer` 为 `null`、`trailers` 为 `[]`。`rails`/`top10` 等其他列表的 MediaItem **不带** `trailer` 字段，形状与原契约一致。前端播放提示：YouTube iframe 在用户未交互前带声 autoplay 会被浏览器拦截，可行做法为 `autoplay=1&mute=1&playsinline=1` 静音起播 + 点击开声，失败/不可嵌入时回退海报（`poster_path`/`backdrop_path`）；TMDB 不提供直链 mp4/hls。

MediaItem 缺失字段约定：`year`、`vote_average` 无数据时保持 `null`（不编造 `0`）；前端负责不渲染 `null`/`0.0`。`poster_path`/`backdrop_path` 无数据为 `null`，`overview` 无数据为 `""`，`genre_ids` 无数据为 `[]`。

`collections` 项字段（前端按 `title` 渲染、`item_count != null` 时显示角标，故 `title` 与 `name` 同值并列提供）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 合集 ID |
| `title` | string | 展示标题（与 `name` 同值） |
| `name` | string | 合集名称（与 `title` 同值） |
| `item_count` | number \| null | 合集条目数；无数据时为 `null`（前端不显示角标）。mock 示例为 `3` |
| `poster_path` | string \| null | TMDB 原始海报路径 |
| `backdrop_path` | string \| null | TMDB 原始背景图路径 |
| `overview` | string | 合集简介 |

**`collections` 口径（真实路径）**：TMDB 没有「合集列表」接口，`trending`/`popular`/`top_rated` 等列表响应也不携带 `belongs_to_collection`（2026-12-31 实测 `/trending/all/week` 20 条中 0 条带该字段），从列表结果反推合集需逐条调详情接口（额外上游调用），成本与风险不划算，故真实路径 `home.collections` 恒为 `[]`，前端不渲染该入口（mock 路径仍返回占位合集，仅供预览）。详情接口的 `belongs_to_collection` 与 `GET /api/collection/{id}` 不受影响，照常返回真实数据。

### `GET /api/detail/{media_type}/{id}?language=en-US`

`media_type` 仅 `movie|tv`，`id` 必须为正整数，否则 `invalid_params`。返回 MediaItem 全部字段，另含：`genres`（`[{id,name}]`）、`runtime`、`seasons`（`[{id,name,season_number,episode_count}]`，电影为 `[]`）、`status`、`original_language`、`credits:{cast:[{id,name,character,profile_path,order}]}`、`similar: MediaItem[]`（恒为数组，不再是 `{results:[...]}` 对象）、`belongs_to_collection`（见下表，无所属时为 `null`）、`images:{backdrops:[...]}`（TMDB 原始 backdrop 对象数组）、`trailer`（最佳预告对象或 `null`）、`trailers`（最多 3 条官方 Trailer，无则 `[]`；见上「预告片字段」口径，取数固定 `language=en-US`）。上游转发时带 `append_to_response=credits,similar,collection,images,external_ids`，预告另行调 `/{media_type}/{id}/videos?language=en-US`（失败降级 `trailer:null`/`trailers:[]`，不影响详情主体；Fan Edit 类条目同样排除，见上「预告片字段」）。缓存 1 小时。资源不存在（真实上游 404 或 mock 查无此 ID）返回 `not_found`（404）。

`detail.belongs_to_collection` 与 `GET /api/collection/{id}` 统一形状（`title` 与 `name` 同值；前端以 `items`/`title` 为准）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 合集 ID |
| `title` | string | 展示标题（与 `name` 同值） |
| `name` | string | 合集名称（与 `title` 同值） |
| `poster_path` | string \| null | TMDB 原始海报路径 |
| `backdrop_path` | string \| null | TMDB 原始背景图路径 |
| `overview` | string | 合集简介 |
| `item_count` | number \| null | 条目数；真实 detail 的 `belongs_to_collection` 在无 parts 数据时为 `null`，collection 接口为 `items.length` |
| `items` | MediaItem[] | 合集条目（真实路径由 TMDB `parts` 映射） |
| `parts` | MediaItem[] | 兼容别名，与 `items` 同值（仅 collection 接口输出） |

### `GET /api/search?q=&media_type=all&page=1&language=en-US`

- `q` 为空 → `{page:1,total_pages:1,total_results:0,results:[]}`（200，不报错）。
- `media_type`：`all`（默认，多类型搜索并保留每条的 `media_type`）| `movie` | `tv`，其它值 `invalid_params`。
- `page`：1–500 的整数。另支持 `include_adult=true` 透传。
- 返回 `{page,total_pages,total_results,results:[MediaItem]}`。缓存 3 分钟。

### `GET /api/discover?media_type=movie&provider=&genre=&year=&origin_country=&sort_by=&page=1&region=US&language=en-US`

全部参数可选：`media_type`（`movie` 默认 | `tv` | `all`）、`provider`（TMDB 数字 watch-provider id，如 `8`）、`genre`（数字 id，可逗号分隔多个）、`year`（4 位年份，电影走 `primary_release_year`、剧集走 `first_air_date_year`）、`origin_country`（2 位国家码）、`sort_by`（形如 `popularity.desc`）、`page`（1–500）、`region`、`language`。非法参数（含非法 `media_type`）返回 `invalid_params`。返回同分页结构 `{page,total_pages,total_results,results:[MediaItem]}`。缓存 3 分钟。

- `region` 映射：前端向后端传 `region=US`，后端在 discover 路径映射为 TMDB 的 `watch_region` 参数（值仍取 `region`，默认 US）。TMDB discover 的 `with_watch_providers` 过滤必须同时带 `watch_region` 才生效；若误传 `region`，TMDB 会忽略该参数导致各 provider 返回同一批热门结果。其他接口（如 `/movie/popular`）的 `region` 参数保持不变，那是 TMDB 认可的参数。
- `media_type=all`（真实路径）：并发请求 movie+tv 两路 discover，按交替排名（movie[0],tv[0],movie[1],tv[1],…）混合后截取 20 条/页；`total_results` 为两路之和，`total_pages` 按 20 条/页计算（两路各自深页时为近似值）。
- `media_type=all`（mock 路径）：合并 MOVIES+TV 两池后走现有 genre/year 筛选、排序与分页逻辑。

### `GET /api/collection/{id}?language=en-US`

转发 TMDB `/3/collection/{id}`，返回统一形状 `{id,title,name,poster_path,backdrop_path,overview,item_count,items:[MediaItem],parts:[MediaItem]}`：`title` 与 `name` 同值；`items` 由 TMDB `parts` 映射，`parts` 为同值兼容别名；`item_count` 为 `items.length`。mock 路径仅 `900100` 存在，查无返回 `not_found`（404）。缓存 1 小时。

### `GET /api/playback?media_type=movie&tmdb_id=278&season=1&episode=1`

只返回 `PLAYBACK_PROVIDERS_JSON` 中 `enabled:true` 且 `authorized:true` 的供应商生成的播放地址；无授权时：

```json
{ "playable": false, "reason": "not_authorized", "sources": [] }
```

有授权时：`{ "playable": true, "sources": [{ "id": "...", "label": "...", "provider_name": "...", "type": "iframe", "url": "https://..." }] }`（`provider_id` 兼容别名同 `id` 一并输出）。响应头 `Cache-Control: no-store`。

`sources[]` 每项字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string \| null | 供应商配置 `id`（同时输出兼容别名 `provider_id` 同值） |
| `label` | string \| null | 展示标签，取配置 `label` → `name` → `provider_name` → `id` 依次回退 |
| `provider_name` | string \| null | 与 `label` 同值 |
| `type` | string | 取配置 `type`，仅允许 `iframe`/`hls`/`mp4`；缺失或非法时默认 `iframe`（不再默认 `hls`）。不因 type 与前端预期不一致而丢弃已授权源 |
| `url` | string | 展开后的 https 播放地址 |

校验规则（任一不满足即跳过该供应商或返回 `invalid_params`）：

- `media_type` 必须为 `movie|tv`；`tmdb_id`（兼容别名 `id`）必须为正整数；`tv` 时 `season`、`episode` 必填且为正整数，`movie` 时出现 season/episode 视为参数错误。
- 模板仅可使用占位符 `{media_type} {tmdb_id} {id} {season} {episode}`，替换值经 `encodeURIComponent` 编码；未被替换的占位符（缺值）直接丢弃该供应商。
- 最终 URL 必须为 `https:`；模板含 `javascript:` 或在域名/协议位置出现占位符（任意外链域名模板）直接拒绝。
- 域名白名单：配置中的 `allowed_hosts`；未配置时仅允许模板自身的域名。

`PLAYBACK_PROVIDERS_JSON` 示例（拿到真实授权后才启用，示例域名不可直接使用）：

```json
[{"id":"example-provider","enabled":true,"authorized":true,"name":"Example Provider","url_template":"https://media.example.com/v1/{media_type}/{tmdb_id}/{season}/{episode}/index.m3u8","allowed_hosts":["media.example.com"]}]
```

## 错误码

| code | HTTP | 含义 |
| --- | --- | --- |
| `invalid_params` | 400 | 参数校验失败（类型、整数、年份、sort_by 格式等） |
| `not_found` | 404 | 路由、TMDB 资源或 mock 资源不存在（mock detail/collection 查无 ID、真实上游 404） |
| `tmdb_not_configured` | 503 | 严格模式（`TMDB_REQUIRED=1`）且未配置 TMDB 凭据 |
| `tmdb_upstream_error` | 502 | TMDB 请求重试后仍失败（5xx/网络/超时） |
| `rate_limited` | 429 | TMDB 持续返回 429（重试 1 次后） |

## 缓存策略

通过 `Cache-Control` 头体现：home 5 分钟（`max-age=300`）、discover/search 3 分钟（`max-age=180`）、detail/collection 1 小时（`max-age=3600`）、playback 与 health 为 `no-store`；错误响应均为 `no-store`。

## 目录结构

```text
backend/
├── package.json          # 无第三方依赖；npm start / npm run dev / npm run check
├── start.sh              # 启动脚本
├── .env.example          # 环境变量模板（复制为 .env 后填写）
├── README.md
└── src/
    ├── server.js         # HTTP 服务与全部路由
    ├── config.js         # 环境变量加载（.env + process.env）
    ├── tmdb.js           # TMDB 代理客户端（超时/重试）与 MediaItem 归一化
    ├── mock.js           # 未配置 TMDB 时的结构一致占位数据
    ├── playback.js       # 已授权播放配置解析与安全校验
    ├── providerCatalog.js# 流媒体供应商 curated 清单、live 归一化与首页合并（Max 只保留 1899）
    └── errors.js         # 统一错误码 {error:{code,message}}
```

## 未决阻塞（上线前必须补齐）

1. **TMDB 凭据**：提供 `TMDB_ACCESS_TOKEN` 或 `TMDB_API_KEY` 后重启即切换真实数据源；在此之前仅为 mock 预览数据。
2. **已授权播放供应商**：拿到与供应商的授权合作后，把其 `url_template` 与 `allowed_hosts` 填入 `PLAYBACK_PROVIDERS_JSON` 并设 `enabled/authorized` 为 true；在那之前播放接口恒为 `playable:false`。
