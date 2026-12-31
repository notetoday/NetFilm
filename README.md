# NetFilm

电影与剧集浏览站点：原生 HTML/CSS/JS 前端 + Node.js 标准库后端（TMDB 服务端代理，无凭据时 mock 兜底，播放仅来自后端明确授权的供应商配置）。

## 目录结构

```text
NetFilm/
├── frontend/          # 静态前端（index.html / app.js / data.js / config.js / styles.css / assets/）
├── backend/           # Node 后端（src/server.js 等，仅标准库，Node >= 18）
│   ├── .env.example   # 环境变量模板，复制为 .env 后填写（.env 切勿提交）
│   └── README.md      # 后端接口与配置说明
└── scripts/
    └── proxy.py       # 同源预览代理：静态托管 frontend/ 并把 /api/* 转发到后端 8787
```

## 本地运行

后端（先复制 `backend/.env.example` 为 `backend/.env` 并填写 TMDB 凭据；留空则为 mock 预览模式）：

```bash
cd backend
npm start            # 默认端口 8787
```

前端预览（二选一）：

```bash
# 方式一：同源代理（推荐，/api/* 自动转发到后端）
python3 scripts/proxy.py 5199

# 方式二：任意静态服务器托管 frontend/，并把 config.js 的 apiBase 指向后端地址
```

前端配置在 `frontend/config.js`（`window.NETFILM_CONFIG`）：`apiBase` 留空为同源，`useMock` 为 true 时使用内置 mock 数据。TMDB Key 只放后端环境变量，前端不直连 TMDB。

## 说明

- `.env`、`node_modules/`、日志等已由 `.gitignore` 排除，仓库中仅保留 `.env.example` 模板。
- 播放源只消费后端 `/api/playback` 返回的已授权 `sources`；无授权时显示不可播状态，本站不托管视频文件。
