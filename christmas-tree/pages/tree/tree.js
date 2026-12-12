var store = require('../../utils/tree-store');

// 礼物在树上的预置分布坐标（百分比）。
var POSITIONS = [
    { top: 30, left: 50 },
    { top: 40, left: 34 },
    { top: 42, left: 66 },
    { top: 52, left: 24 },
    { top: 54, left: 50 },
    { top: 55, left: 76 },
    { top: 64, left: 38 },
    { top: 66, left: 62 },
    { top: 74, left: 50 },
];

function formatTime(ts) {
    var d = new Date(ts);
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var h = d.getHours();
    var min = d.getMinutes();
    if (min < 10) {
        min = '0' + min;
    }
    return m + '月' + day + '日 ' + h + ':' + min;
}

function softColor(hex) {
    var value = (hex || '#e5484d').replace('#', '');
    if (value.length === 6) {
        var r = parseInt(value.slice(0, 2), 16);
        var g = parseInt(value.slice(2, 4), 16);
        var b = parseInt(value.slice(4, 6), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',0.14)';
    }
    return 'rgba(229,72,77,0.14)';
}

Page({
    data: {
        tree: null,
        gifts: [],
        revealed: false,
        countdownDays: 0,
        showEdit: false,
        editTitle: '',
        editOwnerName: '',
        saving: false,
        isGroup: false,
    },

    onLoad: function (options) {
        this.treeId = options.id || '';
    },

    onShow: function () {
        this.refresh();
    },

    refresh: function () {
        var that = this;
        if (!this.treeId) {
            wx.showToast({ title: '缺少树的分享码', icon: 'none' });
            return;
        }
        store.getTree(this.treeId).then(function (res) {
            if (res.error || !res.data) {
                // 分享链接在新设备上打开：本地没有这棵树，按分享码建一棵占位树，
                // 让「进来挂礼物」的闭环可演示（接云端后这里会换成拉取真实树）。
                store.createTree({
                    id: that.treeId,
                    title: '大家的圣诞树',
                    ownerName: '群友',
                    kind: 'group',
                }).then(function (created) {
                    if (created.error || !created.data) {
                        wx.showToast({ title: '打开失败，请重试', icon: 'none' });
                        return;
                    }
                    wx.showToast({ title: '欢迎来到集体树 🎄', icon: 'none' });
                    that.refresh();
                });
                return;
            }
            var tree = res.data;
            var revealed = store.isRevealed(tree);
            var countdownDays = Math.max(0, Math.ceil((tree.revealAt - Date.now()) / 86400000));
            wx.setNavigationBarTitle({ title: tree.title });
            that.setData({
                tree: tree,
                revealed: revealed,
                countdownDays: countdownDays,
                isGroup: tree.kind === 'group',
            });
            store.listGifts(tree.id).then(function (gRes) {
                var gifts = (gRes.data || []).map(function (g, index) {
                    var pos = POSITIONS[index % POSITIONS.length];
                    g.pos = pos;
                    g.timeText = formatTime(g.createdAt);
                    g.softColor = softColor(g.color);
                    return g;
                });
                that.setData({ gifts: gifts });
            });
        });
    },

    onGiftTap: function (e) {
        var id = e.currentTarget.dataset.id;
        var target = null;
        for (var i = 0; i < this.data.gifts.length; i++) {
            if (this.data.gifts[i].id === id) {
                target = this.data.gifts[i];
                break;
            }
        }
        if (!target) {
            return;
        }
        if (!this.data.revealed) {
            wx.showToast({ title: '礼物将在 12月25日开启', icon: 'none' });
            return;
        }
        wx.showModal({
            title: target.emoji + ' 来自 ' + target.sender,
            content: target.message,
            showCancel: false,
            confirmText: '谢谢你的祝福',
            confirmColor: '#12352b',
        });
    },

    openEdit: function () {
        if (!this.data.tree) {
            return;
        }
        this.setData({
            showEdit: true,
            editTitle: this.data.tree.title || '',
            editOwnerName: this.data.tree.ownerName || '',
        });
    },

    closeEdit: function () {
        if (this.data.saving) {
            return;
        }
        this.setData({ showEdit: false });
    },

    onEditTitleInput: function (e) {
        this.setData({ editTitle: e.detail.value });
    },

    onEditOwnerInput: function (e) {
        this.setData({ editOwnerName: e.detail.value });
    },

    saveEdit: function () {
        var that = this;
        if (this.data.saving) {
            return;
        }
        var title = (this.data.editTitle || '').trim();
        var ownerName = (this.data.editOwnerName || '').trim();
        if (!title) {
            wx.showToast({ title: '树名不能为空', icon: 'none' });
            return;
        }
        this.setData({ saving: true });
        store.updateTree(this.treeId, {
            title: title,
            ownerName: ownerName || '神秘朋友',
        }).then(function (res) {
            that.setData({ saving: false });
            if (res.error || !res.data) {
                wx.showToast({ title: '保存失败，请重试', icon: 'none' });
                return;
            }
            that.setData({ showEdit: false });
            wx.showToast({ title: '已更新 🎄', icon: 'success' });
            that.refresh();
        });
    },

    togglePreview: function () {
        var next = !store.isPreviewReveal();
        store.setPreviewReveal(next);
        this.refresh();
        wx.showToast({ title: next ? '已开启预览' : '已恢复封存', icon: 'none' });
    },

    onCopyCode: function () {
        var code = this.data.tree.id;
        wx.setClipboardData({
            data: code,
            success: function () {
                wx.showToast({ title: '分享码已复制', icon: 'success' });
            },
        });
    },

    goHangGift: function () {
        wx.navigateTo({ url: '/pages/gift/gift?treeId=' + this.treeId });
    },

    onShareAppMessage: function () {
        var tree = this.data.tree;
        var title = this.data.isGroup
            ? '🎄 来给咱们群的「' + (tree ? tree.title : '圣诞树') + '」挂件礼物，圣诞一起开启！'
            : (tree ? '我在「' + tree.title + '」给你留了棵圣诞树，来挂件礼物吧 🎄' : '来我的圣诞树挂件礼物吧 🎄');
        return {
            title: title,
            path: '/pages/tree/tree?id=' + this.treeId,
        };
    },
});
