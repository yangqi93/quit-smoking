// 圣诞留言树 —— 运行配置
// 只需改这里一处即可切换后端地址 / 数据来源。

var CONFIG = {
    // 后端 API 根地址（不含末尾斜杠）。
    // 注意：服务器上 api.yangqi.space 用「路径前缀」反代，quit-smoking 后端挂在 /quit-smoking/ 前缀下，
    //       所以正确地址是 https://api.yangqi.space/quit-smoking/api/christmas（不是根路径）。
    // 正式发布前：在微信公众平台 → 开发管理 → 开发设置 → server.request合法域名 中加入 https://api.yangqi.space（需 https 且备案）。
    // 开发调试：工程已设 urlCheck:false，不校验合法域名。
    API_BASE_URL: 'https://api.yangqi.space/quit-smoking/api/christmas',

    // 请求超时（毫秒）。
    TIMEOUT: 8000,

    // 网络失败时是否降级到本机缓存。
    // 预览卡 / 无后端时设为 true，保证界面仍可体验；正式联调确认后端可用后可设为 false 以暴露问题。
    FALLBACK_TO_LOCAL: true,
};

module.exports = CONFIG;
