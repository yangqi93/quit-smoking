// 圣诞留言树 —— 运行配置
// 只需改这里一处即可切换后端地址 / 数据来源。

var CONFIG = {
    // 后端 API 根地址（不含末尾斜杠）。
    // 正式发布前：在微信公众平台 → 开发管理 → 开发设置 → server.request合法域名 中加入该域名（需 https 且备案）。
    // 开发调试：可在微信开发者工具勾选「不校验合法域名」跳过此限制。
    API_BASE_URL: 'https://api.yangqi.space/api/christmas',

    // 请求超时（毫秒）。
    TIMEOUT: 8000,

    // 网络失败时是否降级到本机缓存。
    // 预览卡 / 无后端时设为 true，保证界面仍可体验；正式联调确认后端可用后可设为 false 以暴露问题。
    FALLBACK_TO_LOCAL: true,
};

module.exports = CONFIG;
