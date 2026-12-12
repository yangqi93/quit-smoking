const { ensureSeed } = require('./utils/tree-store');

App({
    globalData: {
        appName: '圣诞留言树',
    },

    onLaunch() {
        // 首次进入写入一棵演示树，让裂变闭环可立即体验。
        ensureSeed();
    },
});
