var store = require('../../utils/tree-store');

Page({
    data: {
        treeId: '',
        ornaments: store.ORNAMENTS,
        selected: store.ORNAMENTS[0],
        message: '',
        sender: '',
        hanging: false,
    },

    onLoad: function (options) {
        this.setData({ treeId: options.treeId || '' });
    },

    onOrnamentTap: function (e) {
        var d = e.currentTarget.dataset;
        var selected = null;
        for (var i = 0; i < this.data.ornaments.length; i++) {
            if (this.data.ornaments[i].type === d.type) {
                selected = this.data.ornaments[i];
                break;
            }
        }
        if (selected) {
            this.setData({ selected: selected });
        }
    },

    onMessageInput: function (e) {
        this.setData({ message: e.detail.value });
    },

    onSenderInput: function (e) {
        this.setData({ sender: e.detail.value });
    },

    onHang: function () {
        var that = this;
        if (this.data.hanging) {
            return;
        }
        var message = (this.data.message || '').trim();
        if (!message) {
            wx.showToast({ title: '写点祝福再挂吧', icon: 'none' });
            return;
        }
        if (!this.data.treeId) {
            wx.showToast({ title: '缺少树的分享码', icon: 'none' });
            return;
        }
        this.setData({ hanging: true });
        store.createGift({
            treeId: this.data.treeId,
            type: this.data.selected.type,
            emoji: this.data.selected.emoji,
            color: this.data.selected.color,
            message: message,
            sender: (this.data.sender || '').trim() || '神秘朋友',
        }).then(function (res) {
            that.setData({ hanging: false });
            if (res.error || !res.data) {
                wx.showToast({ title: '挂礼物失败，请重试', icon: 'none' });
                return;
            }
            wx.showToast({ title: '礼物挂好啦 🎁', icon: 'success' });
            setTimeout(function () {
                var pages = getCurrentPages();
                if (pages.length >= 2) {
                    wx.navigateBack();
                } else {
                    wx.redirectTo({ url: '/pages/tree/tree?id=' + that.data.treeId });
                }
            }, 600);
        });
    },

    onShareAppMessage: function () {
        return {
            title: '我给圣诞树挂了件礼物，你也来试试 🎄',
            path: '/pages/index/index',
        };
    },
});
