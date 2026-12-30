// お知らせ・パッチノート定義と未読判定・保存の単体テスト
import assert from 'node:assert/strict';
import {
    NOTICE_ARTICLES,
    NOTICE_CATEGORY_META,
    NOTICE_LAST_SEEN_KEY,
    filterNotices,
    getLatestNoticeId,
    hasUnreadNotice,
    isNoticeNew,
    markLatestNoticeSeen,
    readLastSeenNoticeId,
} from '../src/core/notices.ts';

const createMemoryStorage = () => {
    const map = new Map();
    return {
        data: map,
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
    };
};

const throwingStorage = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
};

// 1. 記事一覧の整合性（空でない・ID重複なし・日付形式・新しい順・必須項目）
assert.ok(NOTICE_ARTICLES.length >= 6, 'NOTICE_ARTICLES should contain patch history');
const seenIds = new Set();
const dateRe = /^\d{4}\/\d{2}\/\d{2}$/;
for (const article of NOTICE_ARTICLES) {
    assert.ok(article.id && typeof article.id === 'string');
    assert.equal(seenIds.has(article.id), false, `duplicate id: ${article.id}`);
    seenIds.add(article.id);
    assert.match(article.date, dateRe, `invalid date format: ${article.date}`);
    assert.ok(article.category in NOTICE_CATEGORY_META, `invalid category: ${article.category}`);
    assert.ok(article.title.trim().length > 0);
    assert.ok(article.summary.trim().length > 0);
    assert.ok(Array.isArray(article.sections) && article.sections.length > 0);
    for (const sec of article.sections) {
        assert.ok(sec.heading.trim().length > 0);
        assert.ok(Array.isArray(sec.items) && sec.items.length > 0);
        for (const item of sec.items) assert.ok(item.trim().length > 0);
    }
}
for (let i = 1; i < NOTICE_ARTICLES.length; i += 1) {
    assert.ok(
        NOTICE_ARTICLES[i - 1].date >= NOTICE_ARTICLES[i].date,
        `articles must be sorted newest first: ${NOTICE_ARTICLES[i - 1].date} < ${NOTICE_ARTICLES[i].date}`
    );
}

// 2. カテゴリ定義
for (const cat of ['PATCH', 'FEATURE', 'INFO']) {
    assert.ok(NOTICE_CATEGORY_META[cat]?.label);
    assert.ok(NOTICE_CATEGORY_META[cat]?.tone);
}

// 3. 絞り込み
assert.equal(filterNotices(NOTICE_ARTICLES, 'ALL').length, NOTICE_ARTICLES.length);
for (const cat of ['PATCH', 'FEATURE', 'INFO']) {
    const filtered = filterNotices(NOTICE_ARTICLES, cat);
    assert.ok(filtered.length >= 1, `at least one ${cat} article expected`);
    assert.ok(filtered.every(a => a.category === cat));
}

// 4. 最新ID・未読判定
const latestId = getLatestNoticeId(NOTICE_ARTICLES);
assert.equal(latestId, NOTICE_ARTICLES[0].id);
assert.equal(getLatestNoticeId([]), null);
assert.equal(hasUnreadNotice(null, NOTICE_ARTICLES), true);
assert.equal(hasUnreadNotice('', NOTICE_ARTICLES), true);
assert.equal(hasUnreadNotice(NOTICE_ARTICLES[1].id, NOTICE_ARTICLES), true);
assert.equal(hasUnreadNotice(latestId, NOTICE_ARTICLES), false);
assert.equal(hasUnreadNotice(null, []), false);

// 5. NEW バッジ判定
assert.equal(isNoticeNew(NOTICE_ARTICLES[0].id, null, NOTICE_ARTICLES), true);
assert.equal(isNoticeNew(NOTICE_ARTICLES[1].id, null, NOTICE_ARTICLES), false);
assert.equal(isNoticeNew(NOTICE_ARTICLES[0].id, NOTICE_ARTICLES[2].id, NOTICE_ARTICLES), true);
assert.equal(isNoticeNew(NOTICE_ARTICLES[1].id, NOTICE_ARTICLES[2].id, NOTICE_ARTICLES), true);
assert.equal(isNoticeNew(NOTICE_ARTICLES[2].id, NOTICE_ARTICLES[2].id, NOTICE_ARTICLES), false);
assert.equal(isNoticeNew(NOTICE_ARTICLES[3].id, NOTICE_ARTICLES[2].id, NOTICE_ARTICLES), false);
assert.equal(isNoticeNew(NOTICE_ARTICLES[0].id, 'unknown-old-id', NOTICE_ARTICLES), true);
assert.equal(isNoticeNew(NOTICE_ARTICLES[1].id, 'unknown-old-id', NOTICE_ARTICLES), false);
assert.equal(isNoticeNew('nope', null, []), false);

// 6. 既読保存（正常 / null / 例外ストレージ）
assert.equal(NOTICE_LAST_SEEN_KEY, 'tenfubu.lastSeenNoticeId.v1');
const storage = createMemoryStorage();
assert.equal(readLastSeenNoticeId(storage), null);
assert.equal(markLatestNoticeSeen(storage, NOTICE_ARTICLES), true);
assert.equal(storage.getItem(NOTICE_LAST_SEEN_KEY), latestId);
assert.equal(readLastSeenNoticeId(storage), latestId);
assert.equal(hasUnreadNotice(readLastSeenNoticeId(storage), NOTICE_ARTICLES), false);
assert.equal(readLastSeenNoticeId(null), null);
assert.equal(markLatestNoticeSeen(null, NOTICE_ARTICLES), false);
assert.equal(readLastSeenNoticeId(throwingStorage), null);
assert.equal(markLatestNoticeSeen(throwingStorage, NOTICE_ARTICLES), false);

console.log('check-notices PASS');
