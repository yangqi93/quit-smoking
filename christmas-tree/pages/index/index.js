var store = require('../../utils/tree-store');

Page({
    data: {
        myTree: null,
        myGiftCount: 0,
        groupTree: null,
        groupGiftCount: 0,
        previewOn: false,
        revealed: false,
        countdownDays: 0,
        steps: [
            { n: '1', title: '建一棵圣诞树', desc: '个人树收自己的祝福，集体树放群里大家一起挂' },
            { n: '2', title: '分享给朋友 / 群', desc: '把链接丢进群，邀请大家来挂礼物' },
            { n: '3', title: '圣诞那天开启', desc: '礼物和留言在 12 月 25 日揭晓' },
        ],
    },

    onShow: function () {
        this.refresh();
    },

    refresh: function () {
        var that = this;
        store.listTrees().then(function (res) {
            var trees = res.data || [];
            var personal = [];
            var groups = [];
            for (var i = 0; i < trees.length; i++) {
                if (trees[i].kind === 'group') {
                    groups.push(trees[i]);
                } else {
                    personal.push(trees[i]);
                }
            }
            var myTree = personal.length > 0 ? personal[0] : null;
            var groupTree = groups.length > 0 ? groups[0] : null;
            var previewOn = store.isPreviewReveal();
            var revealed = myTree ? store.isRevealed(myTree) : false;
            var countdownDays = 0;
            if (myTree && myTree.revealAt) {
                countdownDays = Math.max(0, Math.ceil((myTree.revealAt - Date.now()) / 86400000));
            }
            that.setData({
                myTree: myTree,
                groupTree: groupTree,
                previewOn: previewOn,
                revealed: revealed,
                countdownDays: countdownDays,
            });
            if (myTree) {
                store.countGifts(myTree.id).then(function (c) {
                    that.setData({ myGiftCount: c.data || 0 });
                });
            } else {
                that.setData({ myGiftCount: 0 });
            }
            if (groupTree) {
                store.countGifts(groupTree.id).then(function (c) {
                    that.setData({ groupGiftCount: c.data || 0 });
                });
            } else {
                that.setData({ groupGiftCount: 0 });
            }
        });
    },

    goCreate: function () {
        wx.navigateTo({ url: '/pages/create/create' });
    },

    goCreateGroup: function () {
        wx.navigateTo({ url: '/pages/create/create?kind=group' });
    },

    goDemoTree: function () {
        wx.navigateTo({ url: '/pages/tree/tree?id=DEMO01' });
    },

    goGroupDemoTree: function () {
        wx.navigateTo({ url: '/pages/tree/tree?id=GROUP01' });
    },

    goMyTree: function () {
        if (this.data.myTree) {
            wx.navigateTo({ url: '/pages/tree/tree?id=' + this.data.myTree.id });
        }
    },

    goGroupTree: function () {
        if (this.data.groupTree) {
            wx.navigateTo({ url: '/pages/tree/tree?id=' + this.data.groupTree.id });
        }
    },

    onMyTreeTap: function () {
        this.goMyTree();
    },

    onGroupTreeTap: function () {
        this.goGroupTree();
    },

    togglePreview: function () {
        var next = !this.data.previewOn;
        store.setPreviewReveal(next);
        this.setData({ previewOn: next });
        this.refresh();
        wx.showToast({ title: next ? '已开启预览' : '已恢复封存', icon: 'none' });
    },

    onShareAppMessage: function () {
        // 首页分享优先进集体树：这是「分享到群、大家一起挂」的入口。
        var group = this.data.groupTree;
        if (group) {
            return {
                title: '来给咱们群的圣诞树挂件礼物吧 🎄 圣诞一起开启',
                path: '/pages/tree/tree?id=' + group.id,
            };
        }
        var tree = this.data.myTree;
        if (tree) {
            return {
                title: '我种了一棵圣诞树，来帮我挂件礼物吧 🎄',
                path: '/pages/tree/tree?id=' + tree.id,
            };
        }
        return {
            title: '一起种棵圣诞树吧，把祝福挂上去 🎄',
            path: '/pages/index/index',
        };
    },
});
