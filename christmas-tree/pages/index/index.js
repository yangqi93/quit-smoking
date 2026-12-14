var store = require('../../utils/tree-store');

Page({
    data: {
        myTree: null,
        myGiftCount: 0,
        groupTrees: [],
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
        var ownerKey = store.getOwnerKey();
        var previewOn = store.isPreviewReveal();

        // 个人树：只取本机创建的第一棵作为「我的树」入口。
        store.listTrees().then(function (res) {
            var trees = res.data || [];
            var personal = [];
            for (var i = 0; i < trees.length; i++) {
                if (trees[i].kind !== 'group') {
                    personal.push(trees[i]);
                }
            }
            var myTree = personal.length > 0 ? personal[0] : null;
            var revealed = myTree ? store.isRevealed(myTree) : false;
            var countdownDays = 0;
            if (myTree && myTree.revealAt) {
                countdownDays = Math.max(0, Math.ceil((myTree.revealAt - Date.now()) / 86400000));
            }
            that.setData({
                myTree: myTree,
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
        });

        // 集体树：我创建的 + 我挂过礼物的，可能有多棵。
        store.listMyGroupTrees().then(function (res) {
            var list = res.data || [];
            var pending = list.length;
            if (pending === 0) {
                that.setData({ groupTrees: [] });
                return;
            }
            var done = false;
            var finish = function () {
                if (done) {
                    return;
                }
                for (var k = 0; k < list.length; k++) {
                    list[k].isMine = list[k].ownerKey === ownerKey;
                    list[k].roleText = list[k].isMine ? '我创建的' : '我参与挂过';
                }
                that.setData({ groupTrees: list });
                done = true;
            };
            for (var i = 0; i < list.length; i++) {
                (function (tree) {
                    store.countGifts(tree.id).then(function (c) {
                        tree.giftCount = c.data || 0;
                    }).catch(function () {
                        tree.giftCount = 0;
                    }).then(function () {
                        pending--;
                        if (pending === 0) {
                            finish();
                        }
                    });
                })(list[i]);
            }
        }).catch(function () {
            that.setData({ groupTrees: [] });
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

    onMyTreeTap: function () {
        this.goMyTree();
    },

    onGroupTreeTap: function (e) {
        var id = e.currentTarget.dataset.id;
        if (id) {
            wx.navigateTo({ url: '/pages/tree/tree?id=' + id });
        }
    },

    togglePreview: function () {
        var next = !this.data.previewOn;
        store.setPreviewReveal(next);
        this.setData({ previewOn: next });
        this.refresh();
        wx.showToast({ title: next ? '已开启预览' : '已恢复封存', icon: 'none' });
    },

    onShareAppMessage: function (res) {
        // 点某棵树的分享按钮时，从 res.target.dataset 取到对应 id。
        var shareId = '';
        if (res && res.from === 'button' && res.target && res.target.dataset) {
            shareId = res.target.dataset.id || '';
        }
        var groups = this.data.groupTrees || [];
        var target = null;
        var i;
        for (i = 0; i < groups.length; i++) {
            if (groups[i].id === shareId) {
                target = groups[i];
                break;
            }
        }
        if (!target && groups.length > 0) {
            target = groups[0];
        }
        if (target) {
            return {
                title: '来给「' + target.title + '」挂件礼物吧 🎄 圣诞一起开启',
                path: '/pages/tree/tree?id=' + target.id,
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
