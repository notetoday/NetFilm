/* 前端运行配置
 * apiBase: 后端代理基址。留空 = 与页面同源（/api/...）；后端独立域名时填完整地址，如 "https://api.example.com"。
 * useMock: true 时使用 data.js 内置 mock 数据（字段与后端接口契约一致）；后端部署后改为 false 即切换真实接口。
 * Key 只放后端环境变量，前端不拼 TMDB Key、不直连 TMDB。 */
window.JTGFLIX_CONFIG = {
  apiBase: "",
  useMock: false,
  language: "zh-CN",
  region: "US"
};
