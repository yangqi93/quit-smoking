var store = require('../../utils/tree-store');

Page({
    data: {
        title: '',
        ownerName: '',
        style: 'classic',
        planting: false,
        isGroup: false,
        pageTitle: '种下圣诞树',
        titlePlaceholder: '例如：小雪的圣诞树',
        introTitle: '给你的树取个名字吧',
        introDesc: '朋友会通过分享链接来到这里，为你挂上礼物',
        ownerLabel: '你的昵称',
        ownerPlaceholder: '例如：小雪',
    },

    onLoad: function (options) {
        var isGroup = options.kind === 'group';
        var patch = { isGroup: isGroup };
        if (isGroup) {
            patch.pageTitle = '建集体圣诞树';
            patch.titlePlaceholder = '例如：我们部门的圣诞树';
            patch.introTitle = '建一棵大家一起挂的树';
            patch.introDesc = '把树分享到群，群里每个人都能往同一棵树上挂礼物';
            patch.ownerLabel = '你的昵称（创建人）';
            patch.ownerPlaceholder = '例如：小雪';
            wx.setNavigationBarTitle({ title: '建集体圣诞树' });
        }
        this.setData(patch);
    },

    onTitleInput: function (e) {
        this.setData({ title: e.detail.value });
    },

    onOwnerInput: function (e) {
        this.setData({ ownerName: e.detail.value });
    },

    onStyleTap: function (e) {
        this.setData({ style: e.currentTarget.dataset.style });
    },

    onPlant: function () {
        var that = this;
        if (this.data.planting) {
            return;
        }
        var title = (this.data.title || '').trim();
        var ownerName = (this.data.ownerName || '').trim();
        if (!title) {
            wx.showToast({ title: '给树取个名字吧', icon: 'none' });
            return;
        }
        if (!ownerName) {
            wx.showToast({ title: '填一下你的昵称', icon: 'none' });
            return;
        }
        this.setData({ planting: true });
        store.createTree({
            title: title,
            ownerName: ownerName,
            style: this.data.style,
            kind: this.data.isGroup ? 'group' : 'personal',
        }).then(function (res) {
            that.setData({ planting: false });
            if (res.error || !res.data) {
                wx.showToast({ title: '种树失败，请重试', icon: 'none' });
                return;
            }
            wx.showToast({ title: '种好啦 🎄', icon: 'success' });
            setTimeout(function () {
                wx.redirectTo({ url: '/pages/tree/tree?id=' + res.data.id });
            }, 500);
        });
    },

    onShareAppMessage: function () {
        return {
            title: this.data.isGroup ? '来给咱们群的圣诞树挂件礼物吧 🎄' : '我种了一棵圣诞树，来帮我挂件礼物吧 🎄',
            path: '/pages/index/index',
        };
    },
});
