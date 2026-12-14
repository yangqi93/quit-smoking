// 圣诞留言树数据层。
// 远程优先：通过 wx.request 调用自建后端（api.yangqi.space），实现跨设备共享；
// 网络不可用时按 config.FALLBACK_TO_LOCAL 降级到本机缓存，保证预览 / 离线也能体验。
// 所有方法签名与返回 { data, error } 结构保持不变，页面代码无需改动。

var config = require('./config.js');

var TREE_KEY = 'christmas_trees_v1';
var GIFT_KEY = 'christmas_gifts_v1';
var SEED_KEY = 'christmas_seeded_v1';
var GROUP_SEED_KEY = 'christmas_group_seeded_v1';
var OWNER_KEY = 'christmas_owner_key_v1';
var PREVIEW_KEY = 'christmas_preview_reveal_v1';

// 礼物挂饰样式表：type 为稳定标识，emoji 为展示，color 为光晕色。
var ORNAMENTS = [
    { type: 'ball-red', emoji: '🔴', color: '#e5484d', label: '红彩球' },
    { type: 'ball-gold', emoji: '🟡', color: '#e2a825', label: '金彩球' },
    { type: 'star', emoji: '⭐', color: '#e2a825', label: '星星' },
    { type: 'bell', emoji: '🔔', color: '#d9a441', label: '铃铛' },
    { type: 'candy', emoji: '🍬', color: '#e07a9b', label: '糖果' },
    { type: 'snow', emoji: '❄️', color: '#8ecae6', label: '雪花' },
    { type: 'gift', emoji: '🎁', color: '#e5484d', label: '礼物' },
    { type: 'sock', emoji: '🧦', color: '#e5484d', label: '圣诞袜' },
    { type: 'heart', emoji: '💖', color: '#e07a9b', label: '爱心' },
];

// ---------- 本机缓存工具（降级路径用） ----------

function readList(key) {
    try {
        var raw = wx.getStorageSync(key);
        if (!raw) {
            return [];
        }
        var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function writeList(key, list) {
    try {
        wx.setStorageSync(key, JSON.stringify(list));
        return null;
    } catch (e) {
        return { message: '本地存储写入失败', code: 'CLIENT_EXCEPTION' };
    }
}

function makeId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function defaultRevealAt() {
    var now = new Date();
    var year = now.getMonth() === 11 && now.getDate() > 25 ? now.getFullYear() + 1 : now.getFullYear();
    return new Date(year, 11, 25, 0, 0, 0).getTime();
}

// 设备归属标识：首次启动生成并持久化，用于区分「我的树」。
function getOwnerKey() {
    try {
        var key = wx.getStorageSync(OWNER_KEY);
        if (key) {
            return key;
        }
        key = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        wx.setStorageSync(OWNER_KEY, key);
        return key;
    } catch (e) {
        return 'anonymous';
    }
}

// ---------- 网络请求 ----------

// 统一请求：resolve 后端信封 { data, error }；网络层失败时 reject({ _network: true })。
function request(path, method, data) {
    return new Promise(function (resolve, reject) {
        wx.request({
            url: config.API_BASE_URL + path,
            method: method || 'GET',
            data: data || {},
            header: { 'content-type': 'application/json' },
            timeout: config.TIMEOUT,
            success: function (res) {
                // 后端无论成功失败都返回 { data, error } 信封，直接透传。
                if (res.data && typeof res.data === 'object' && 'data' in res.data) {
                    resolve({ data: res.data.data, error: res.data.error || null });
                } else {
                    resolve({ data: null, error: { message: '服务端响应格式异常', code: 'BAD_RESPONSE' } });
                }
            },
            fail: function (err) {
                reject({ _network: true, message: (err && err.errMsg) || '网络请求失败' });
            },
        });
    });
}

// 判断是否降级：仅网络层失败才降级；服务端返回的业务错误（如 NOT_FOUND）照常透传。
function shouldFallback(err) {
    return !!(config.FALLBACK_TO_LOCAL && err && err._network);
}

// ---------- 本机降级实现 ----------

var local = {
    listTrees: function () {
        var list = readList(TREE_KEY);
        var ownerKey = getOwnerKey();
        var result = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].kind === 'group' || list[i].ownerKey === ownerKey || !list[i].ownerKey) {
                result.push(list[i]);
            }
        }
        return { data: result, error: null };
    },
    listGroupTrees: function () {
        var list = readList(TREE_KEY);
        var result = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].kind === 'group') {
                result.push(list[i]);
            }
        }
        return { data: result, error: null };
    },
    // 与远程 scope=mygroups 对齐：我创建的集体树 ∪ 我挂过礼物的集体树。
    listMyGroupTrees: function () {
        var trees = readList(TREE_KEY);
        var gifts = readList(GIFT_KEY);
        var ownerKey = getOwnerKey();
        var joined = {};
        var i;
        for (i = 0; i < gifts.length; i++) {
            if (gifts[i].giverKey && gifts[i].giverKey === ownerKey) {
                joined[gifts[i].treeId] = true;
            }
        }
        var result = [];
        for (i = 0; i < trees.length; i++) {
            var t = trees[i];
            if (t.kind === 'group' && (t.ownerKey === ownerKey || joined[t.id])) {
                result.push(t);
            }
        }
        return { data: result, error: null };
    },
    getTree: function (id) {
        var list = readList(TREE_KEY);
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) {
                return { data: list[i], error: null };
            }
        }
        return { data: null, error: { message: '未找到这棵树', code: 'NOT_FOUND_OR_FORBIDDEN' } };
    },
    createTree: function (fields) {
        var list = readList(TREE_KEY);
        var tree = {
            id: fields.id || store.newShareCode(),
            ownerKey: fields.ownerKey || getOwnerKey(),
            ownerName: fields.ownerName || '神秘朋友',
            title: fields.title || '我的圣诞树',
            style: fields.style || 'classic',
            kind: fields.kind === 'group' ? 'group' : 'personal',
            createdAt: Date.now(),
            revealAt: fields.revealAt || defaultRevealAt(),
        };
        var exists = true;
        while (exists) {
            exists = false;
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === tree.id) {
                    exists = true;
                    break;
                }
            }
            if (exists) {
                tree.id = store.newShareCode();
            }
        }
        list.unshift(tree);
        var err = writeList(TREE_KEY, list);
        return { data: err ? null : tree, error: err };
    },
    updateTree: function (id, patch) {
        var list = readList(TREE_KEY);
        var hit = false;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) {
                for (var k in patch) {
                    if (Object.prototype.hasOwnProperty.call(patch, k)) {
                        list[i][k] = patch[k];
                    }
                }
                hit = true;
                break;
            }
        }
        if (!hit) {
            return { data: null, error: { message: '未找到这棵树', code: 'NOT_FOUND_OR_FORBIDDEN' } };
        }
        var err = writeList(TREE_KEY, list);
        return { data: err ? null : list[i === 0 ? 0 : i], error: err };
    },
    listGifts: function (treeId) {
        var list = readList(GIFT_KEY);
        var result = [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].treeId === treeId) {
                result.push(list[i]);
            }
        }
        result.sort(function (a, b) {
            return a.createdAt - b.createdAt;
        });
        return { data: result, error: null };
    },
    createGift: function (fields) {
        var list = readList(GIFT_KEY);
        var gift = {
            id: fields.id || makeId(),
            treeId: fields.treeId,
            type: fields.type || 'ball-red',
            emoji: fields.emoji || '🎁',
            color: fields.color || '#e5484d',
            message: fields.message || '',
            sender: fields.sender || '神秘朋友',
            giverKey: fields.giverKey || getOwnerKey(),
            createdAt: Date.now(),
        };
        list.push(gift);
        var err = writeList(GIFT_KEY, list);
        return { data: err ? null : gift, error: err };
    },
    removeGift: function (id) {
        var list = readList(GIFT_KEY);
        var next = [];
        var removed = null;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) {
                removed = list[i];
            } else {
                next.push(list[i]);
            }
        }
        if (!removed) {
            return { data: null, error: { message: '未找到该礼物', code: 'NOT_FOUND_OR_FORBIDDEN' } };
        }
        var err = writeList(GIFT_KEY, next);
        return { data: err ? null : removed, error: err };
    },
    countGifts: function (treeId) {
        var list = readList(GIFT_KEY);
        var count = 0;
        for (var i = 0; i < list.length; i++) {
            if (list[i].treeId === treeId) {
                count++;
            }
        }
        return { data: count, error: null };
    },
};

// ---------- 对外 store：远程优先，失败降级 ----------

var store = {
    ORNAMENTS: ORNAMENTS,

    getOwnerKey: function () {
        return getOwnerKey();
    },

    newShareCode: function () {
        var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        var code = '';
        for (var i = 0; i < 6; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return code;
    },

    listTrees: function () {
        var ownerKey = getOwnerKey();
        return request('/trees?ownerKey=' + encodeURIComponent(ownerKey), 'GET')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.listTrees());
                }
                return Promise.reject(err);
            });
    },

    listGroupTrees: function () {
        return request('/trees?kind=group', 'GET')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.listGroupTrees());
                }
                return Promise.reject(err);
            });
    },

    // 我相关的集体树：我创建的 + 我挂过礼物的（跨设备、跨群，去重）。
    listMyGroupTrees: function () {
        var ownerKey = getOwnerKey();
        return request('/trees?scope=mygroups&ownerKey=' + encodeURIComponent(ownerKey), 'GET')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.listMyGroupTrees());
                }
                return Promise.reject(err);
            });
    },

    getTree: function (id) {
        return request('/trees/' + encodeURIComponent(id), 'GET')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.getTree(id));
                }
                return Promise.reject(err);
            });
    },

    createTree: function (fields) {
        var payload = {
            id: fields.id || '',
            ownerKey: fields.ownerKey || getOwnerKey(),
            ownerName: fields.ownerName || '神秘朋友',
            title: fields.title || '我的圣诞树',
            style: fields.style || 'classic',
            kind: fields.kind === 'group' ? 'group' : 'personal',
            revealAt: fields.revealAt || defaultRevealAt(),
        };
        return request('/trees', 'POST', payload)
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.createTree(fields));
                }
                return Promise.reject(err);
            });
    },

    updateTree: function (id, patch) {
        var payload = {};
        for (var k in patch) {
            if (Object.prototype.hasOwnProperty.call(patch, k)) {
                payload[k] = patch[k];
            }
        }
        payload.ownerKey = getOwnerKey();
        return request('/trees/' + encodeURIComponent(id), 'PUT', payload)
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.updateTree(id, patch));
                }
                return Promise.reject(err);
            });
    },

    listGifts: function (treeId) {
        return request('/trees/' + encodeURIComponent(treeId) + '/gifts', 'GET')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.listGifts(treeId));
                }
                return Promise.reject(err);
            });
    },

    createGift: function (fields) {
        var payload = {
            id: fields.id || '',
            type: fields.type || 'ball-red',
            emoji: fields.emoji || '🎁',
            color: fields.color || '#e5484d',
            message: fields.message || '',
            sender: fields.sender || '神秘朋友',
            giverKey: fields.giverKey || getOwnerKey(),
        };
        return request('/trees/' + encodeURIComponent(fields.treeId) + '/gifts', 'POST', payload)
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.createGift(fields));
                }
                return Promise.reject(err);
            });
    },

    removeGift: function (id) {
        return request('/gifts/' + encodeURIComponent(id), 'DELETE')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.removeGift(id));
                }
                return Promise.reject(err);
            });
    },

    countGifts: function (treeId) {
        return request('/trees/' + encodeURIComponent(treeId) + '/gifts/count', 'GET')
            .catch(function (err) {
                if (shouldFallback(err)) {
                    return Promise.resolve(local.countGifts(treeId));
                }
                return Promise.reject(err);
            });
    },

    // 预览开关 & 开启判定：纯本机逻辑，与后端无关。
    isPreviewReveal: function () {
        try {
            return wx.getStorageSync(PREVIEW_KEY) === '1';
        } catch (e) {
            return false;
        }
    },

    setPreviewReveal: function (on) {
        try {
            wx.setStorageSync(PREVIEW_KEY, on ? '1' : '0');
        } catch (e) {
            // 忽略存储异常
        }
    },

    isRevealed: function (tree) {
        if (store.isPreviewReveal()) {
            return true;
        }
        if (!tree || !tree.revealAt) {
            return true;
        }
        return Date.now() >= tree.revealAt;
    },

    // 首次进入写入演示数据到本地缓存（降级路径用；远程模式下后端已有种子数据）。
    ensureSeed: function () {
        try {
            if (wx.getStorageSync(SEED_KEY) === '1' && wx.getStorageSync(GROUP_SEED_KEY) === '1') {
                return;
            }
            var trees = readList(TREE_KEY);
            var gifts = readList(GIFT_KEY);
            var seedTrees = [
                { id: 'DEMO01', ownerKey: '__demo__', ownerName: '小雪', title: '小雪的圣诞树', style: 'classic', kind: 'personal', createdAt: Date.now(), revealAt: defaultRevealAt() },
                { id: 'GROUP01', ownerKey: '__demo__', ownerName: '大家', title: '伙伴们的圣诞树', style: 'snow', kind: 'group', createdAt: Date.now(), revealAt: defaultRevealAt() },
            ];
            for (var t = 0; t < seedTrees.length; t++) {
                var has = false;
                for (var a = 0; a < trees.length; a++) {
                    if (trees[a].id === seedTrees[t].id) {
                        has = true;
                        break;
                    }
                }
                if (!has) {
                    trees.unshift(seedTrees[t]);
                }
            }
            var seedGifts = [
                { treeId: 'DEMO01', type: 'star', emoji: '⭐', color: '#e2a825', message: '愿你今年所有的好运，都在圣诞这天如期而至。', sender: '阿哲' },
                { treeId: 'DEMO01', type: 'ball-red', emoji: '🔴', color: '#e5484d', message: '谢谢你一直都在，圣诞快乐！', sender: '妈妈' },
                { treeId: 'DEMO01', type: 'snow', emoji: '❄️', color: '#8ecae6', message: '希望新的一年，少一点加班，多一点睡眠。', sender: '大壮' },
                { treeId: 'GROUP01', type: 'ball-gold', emoji: '🟡', color: '#e2a825', message: '团队今年辛苦了，明年继续一起冲！', sender: '组长' },
                { treeId: 'GROUP01', type: 'bell', emoji: '🔔', color: '#d9a441', message: '愿我们的项目都顺顺利利，按期上线 🎉', sender: '产品小林' },
                { treeId: 'GROUP01', type: 'candy', emoji: '🍬', color: '#e07a9b', message: '感谢大家的照顾，圣诞快乐呀～', sender: '实习生小周' },
                { treeId: 'GROUP01', type: 'heart', emoji: '💖', color: '#e07a9b', message: '认识你们真好，这就是最好的圣诞礼物。', sender: '设计阿May' },
                { treeId: 'GROUP01', type: 'snow', emoji: '❄️', color: '#8ecae6', message: '希望明年团队再添新成员！', sender: 'HR 姐姐' },
            ];
            for (var g = 0; g < seedGifts.length; g++) {
                var giftExists = false;
                for (var b = 0; b < gifts.length; b++) {
                    if (gifts[b].treeId === seedGifts[g].treeId && gifts[b].sender === seedGifts[g].sender) {
                        giftExists = true;
                        break;
                    }
                }
                if (!giftExists) {
                    gifts.push({
                        id: makeId(),
                        treeId: seedGifts[g].treeId,
                        type: seedGifts[g].type,
                        emoji: seedGifts[g].emoji,
                        color: seedGifts[g].color,
                        message: seedGifts[g].message,
                        sender: seedGifts[g].sender,
                        createdAt: Date.now() + g,
                    });
                }
            }
            writeList(TREE_KEY, trees);
            writeList(GIFT_KEY, gifts);
            wx.setStorageSync(SEED_KEY, '1');
            wx.setStorageSync(GROUP_SEED_KEY, '1');
        } catch (e) {
            // 忽略初始化异常，不阻断启动
        }
    },
};

module.exports = store;
