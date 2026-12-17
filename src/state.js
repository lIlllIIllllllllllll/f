// First Love: game state. Pure functions only (no SillyTavern, no DOM), so tests can run them in Node.
export const KEY = 'first_love';

export const blank = () => ({ day: 1, min: 8 * 60, loc: '', mood: '', stats: {}, money: 0, bag: [], wear: '', like: {}, likeLog: [], bond: {}, moneyLog: [], here: [], stall: 0 });

const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 0; };
export const clone = (o) => JSON.parse(JSON.stringify(o));

// The reply ends with a hidden HTML comment: <!--FL {...}-->. Returns the story text without it, and the data (or null).
const BLOCK = /<!--\s*FL\b([\s\S]*?)(?:-->|$)/i;
export function parseBlock(mes) {
    const src = String(mes ?? ''), m = BLOCK.exec(src);
    if (!m) return { text: src, data: null };
    const text = (src.slice(0, m.index) + src.slice(m.index + m[0].length)).trimEnd();
    const body = m[1], a = body.indexOf('{'), b = body.lastIndexOf('}');
    if (a < 0 || b <= a) return { text, data: null };
    const raw = body.slice(a, b + 1);
    for (const tryText of [raw, raw.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')]) {   // a stray trailing comma or curly quotes are forgiven
        try { const data = JSON.parse(tryText); return { text, data: data && typeof data === 'object' ? data : null }; } catch (e) { /* try the mended copy */ }
    }
    return { text, data: null };
}

// The sheet made on the first turn (or the defaults when the model's answer is unusable).
export function makeSetup(raw, names = {}) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const stats = (Array.isArray(o.stats) ? o.stats : []).slice(0, 3).map((s) => {
        const min = num(s?.min ?? 0, -9999, 9999), max = Math.max(min + 1, num(s?.max ?? 100, -9999, 99999));
        return { name: cut(s?.name, 12), min, max, start: Math.max(min, Math.min(max, num(s?.start ?? max, min, max))) };
    }).filter((s) => s.name);
    const cast = (Array.isArray(o.cast) ? o.cast : []).slice(0, 8).map((c) => ({
        name: cut(c?.name, 20), emoji: cut(c?.emoji, 4) || '🙂', core: cut(c?.core, 300), tie: cut(c?.tie, 200), likes: cut(c?.likes, 120), dislikes: cut(c?.dislikes, 120),
        routine: cut(c?.routine, 160), life: cut(c?.life, 160), about: cut(c?.about, 120), aka: (Array.isArray(c?.aka) ? c.aka : []).slice(0, 4).map((x) => cut(x, 20)).filter(Boolean), like: num(c?.like ?? 10, 0, 100),
    })).filter((c) => c.name);
    if (!cast.length && names.char) cast.push({ name: names.char, emoji: '🙂', core: '', likes: '', dislikes: '', routine: '', like: 10 });
    const hm = /^(\d{1,2}):(\d{2})/.exec(String(o.start_time ?? ''));
    return {
        done: true,
        meAka: (Array.isArray(o.me_aka) ? o.me_aka : []).slice(0, 4).map((x) => cut(x, 20)).filter((x) => x && x !== names.user),
        world: cut(o.world, 800),
        stats: stats.length ? stats : [{ name: '체력', min: 0, max: 100, start: 100 }],
        currency: cut(o.currency, 6) || '💎',
        cast,
        places: (Array.isArray(o.places) ? o.places : []).slice(0, 7).map((p) => cut(p, 40)).filter(Boolean),
        start: {
            min: hm ? Math.min(23, Number(hm[1])) * 60 + Math.min(59, Number(hm[2])) : 8 * 60,
            loc: cut(o.loc, 40), mood: cut(o.mood, 24), wear: cut(o.wear, 80), money: num(o.money ?? 10000, 0, 1e9),
            bag: (Array.isArray(o.bag) ? o.bag : []).slice(0, 12).map((x) => cut(x, 30)).filter(Boolean),
        },
    };
}
// 👁 the people the player keeps in the game (설정집: a person switched off is left in the background)
export const castOn = (setup) => (setup?.cast ?? []).filter((c) => !c.off);
// 📉 which end of a stat is the bad one: stress, fatigue, hunger and the like are bad when high, everything else when low.
// statEdge says 'low' or 'high' only when the value sits in the last quarter at that bad end (a full 체력 or a calm 스트레스 is no warning).
const BAD_HIGH = /스트레스|피로|피곤|배고픔|허기|갈증|목마름|졸음|수면\s?부족|부상|상처|통증|오염|감염|중독|위험|수배|의심|빚|부채|분노|광기|불안|긴장|공포|취기|stress|fatigue|tired|exhaust|hunger|hungry|thirst|sleepy|injur|pain|wound|danger|wanted|suspicion|debt|anger|insanity|madness|anxiety|fear|infection|corruption|toxic|notoriety|drunk/i;
export const badHigh = (name) => BAD_HIGH.test(String(name ?? ''));
export function statEdge(def, v) {
    const r = ((v ?? def?.start ?? 0) - (def?.min ?? 0)) / Math.max(1, (def?.max ?? 100) - (def?.min ?? 0));
    return badHigh(def?.name) ? (r >= 0.75 ? 'high' : '') : (r <= 0.25 ? 'low' : '');
}
export function initState(setup) {
    const s = blank(), st = setup?.start ?? {};
    s.min = st.min ?? s.min; s.loc = st.loc ?? ''; s.mood = st.mood ?? ''; s.wear = st.wear ?? ''; s.money = st.money ?? 0;
    for (const n of st.bag ?? []) addItem(s, n, 1);
    for (const x of setup?.stats ?? []) s.stats[x.name] = x.start;
    for (const c of setup?.cast ?? []) s.like[c.name] = c.like;
    return s;
}

export function logMoney(s, d, why) {
    s.moneyLog = [...(s.moneyLog ?? []), { d, why: cut(why, 40), day: s.day }].slice(-12);
}
// affection: rises slowly (+2 at most), falls easily (-10 at most)
// how far one reply can move it: ⚙️ 호감 까다로움 (느슨 · 보통 · 까다롭게)
export const LIKE_STEP = { easy: [5, 5], '': [2, 10], strict: [1, 10] };
export const likeStep = (mode) => LIKE_STEP[mode] ?? LIKE_STEP[''];
export function bumpLike(s, name, d, why, mode = '') {
    const [up, down] = likeStep(mode), nm = cut(name, 20), dv = num(d, -down, up); if (!nm || !dv) return false;
    s.like[nm] = Math.max(0, Math.min(100, (s.like[nm] ?? 10) + dv));
    s.likeLog = [...(s.likeLog ?? []), { name: nm, d: dv, why: cut(why, 60), day: s.day }].slice(-30);
    return true;
}
// 💞 how far each person and {{user}} have come, beyond the heart number (ideas from the relationship reading of
// the user's own meatball extension, cut down to one pair per person: this game is about {{user}} and the others).
//   touch: the closest they have been (affection or desire only; it never goes back down)
//   feel:  what that person feels toward {{user}} (a new feeling counts on the second reading in a row)
//   tie:   the official relationship, changed only by an explicit event (an accepted confession, a breakup)
//   no:    what they turned down from {{user}}; it stands until the story moves it
export const TOUCH = ['none', 'brush', 'hand', 'hug', 'kiss', 'more'];
export const TOUCH_KO = ['아직', '스침', '손', '포옹', '입맞춤', '그 이상'];
export const TOUCH_ICON = ['·', '🤏', '🤝', '🫂', '💋', '🔥'];
export const FEELS = ['attraction', 'desire', 'lingering', 'love-hate', 'resentment', 'bond', 'none'];
export const FEEL_KO = { attraction: '끌림', desire: '욕망', lingering: '미련', 'love-hate': '애증', resentment: '원망', bond: '정', none: '' };
export const ROMANCE = ['attraction', 'desire', 'lingering', 'love-hate'];
// how the relationship moved in one reply (a mood is not a move); the last few show as the recent trend
export const MOVES = ['closer', 'back', 'wavering', 'crack', 'clash'];
export const MOVE_KO = { closer: '↘ 다가감', back: '↗ 물러섬', wavering: '〰 흔들림', crack: '💧 금이 감', clash: '⚡ 부딪침' };
export const LOVER = /lover|couple|dating|engaged|married|husband|wife|boyfriend|girlfriend|spouse|fianc|연인|애인|사귀|약혼|부부|남편|아내|남친|여친/i;
export const BREAK = /broke up|break.?up|divorc|\bex\b|enem|헤어|이혼|원수|전 연인|전남친|전여친|절교/i;
export const isLover = (tie) => LOVER.test(tie ?? '') && !BREAK.test(tie ?? '');
const first = (list, v) => { const t = String(v ?? '').toLowerCase().trim(); return list.find((w) => t.startsWith(w)) ?? null; };
// the heart number's stages; a lover tie goes past them. call / act: how they speak and what fits now (for the AI)
export const STAGES = [
    { min: 80, ko: '💞 고백 직전', en: 'about to confess', call: 'by a nickname', act: 'can barely hide the feeling, waiting for the moment' },
    { min: 60, ko: '💗 마음이 가는 사이', en: 'close', call: 'by a nickname', act: 'a light touch, shares a little of their heart' },
    { min: 40, ko: '😊 친구', en: 'friends', call: 'by name or a nickname', act: 'jokes, small favors' },
    { min: 20, ko: '🙂 아는 사이', en: 'acquaintances', call: 'by name', act: 'small talk' },
    { min: 0, ko: '😐 낯선 사이', en: 'strangers', call: 'by name, politely', act: 'formal, keeps distance' },
];
const LOVER_STAGE = { min: 100, ko: '💑 연인', en: 'lovers', call: 'by a pet name', act: 'affection, dates, promises', lover: true };
// 🫶 the same heart number between family or friends: when the person's feeling toward {{user}} is "bond" (or, before
// any reply has said, the game sheet calls them family), the top stages are closeness, not a confession waiting to happen
export const KIN = /\b(brother|sister|sibling|father|mother|dad|mom|parent|son|daughter|uncle|aunt|cousin|niece|nephew|grand(?:father|mother|parent|son|daughter|pa|ma)|family|guardian|foster|adoptive|adopted|sworn)\b|가족|형제|남매|자매|오빠|누나|언니|동생|아버지|어머니|아빠|엄마|삼촌|이모|고모|사촌|조카|할아버지|할머니/i;
export const PLATONIC = [
    { min: 80, ko: '🫶 각별한 사이', en: 'as close as family', call: 'by a nickname', act: 'complete ease: teases, scolds, looks out for {{user}} and says hard things straight; nothing romantic in it', plat: true },
    { min: 60, ko: '🤝 믿는 사이', en: 'trusted', call: 'by a nickname', act: 'honest talk and favors without keeping count; nothing romantic in it', plat: true },
];
export const isPlatonic = (B, tie0 = '') => (B?.feel && B.feel !== 'none' ? B.feel === 'bond' : KIN.test(tie0 ?? ''));
export function stageOf(v, tie = '', plat = false) {
    if (isLover(tie)) return LOVER_STAGE;
    const st = STAGES.find((x) => (v ?? 0) >= x.min) ?? STAGES.at(-1);
    return (plat && PLATONIC.find((x) => x.min === st.min)) || st;
}
export const nextStage = (v) => [...STAGES].reverse().find((x) => x.min > (v ?? 0)) ?? null;
// one reply's bond report for one person; what changed goes in the like log as a line with no number
export function bumpBond(s, name, b, why = '') {
    const nm = cut(name, 20); if (!nm || !b || typeof b !== 'object') return false;
    const B = ((s.bond ??= {})[nm] ??= { touch: 0, feel: '', tie: '', no: [] });
    B.touch = Number(B.touch) || 0;
    const log = (t) => { s.likeLog = [...(s.likeLog ?? []), { name: nm, d: 0, why: t, day: s.day }].slice(-30); };
    let moved = false;
    const t = TOUCH.indexOf(first(TOUCH, b.touch) ?? 'none');
    if (t > B.touch) { B.touch = t; moved = true; log(`${TOUCH_ICON[t]} 처음으로 ${TOUCH_KO[t]}${t === 5 ? '' : t === 1 ? '이 닿았어요' : '까지'}`); }
    const f = first(FEELS, b.feel);
    if (f && f !== (B.feel || 'none')) {
        if (B.cand === f || !B.feel || f === 'none') { B.feel = f === 'none' ? '' : f; delete B.cand; moved = true; if (B.feel) log(`💭 ${FEEL_KO[B.feel]}`); }
        else B.cand = f;
    } else if (f) delete B.cand;
    const tie = cut(b.tie, 20);
    if (tie && tie !== B.tie) { B.tie = tie; moved = true; log(`🔗 ${tie}`); }
    const mv = first(MOVES, b.move);
    if (mv) { B.moves = [...(B.moves ?? []), { mv, day: s.day }].slice(-8); moved = true; }
    const inner = cut(b.inner, 80);
    if (inner) { B.inner = { t: inner, day: s.day }; moved = true; }   // what they think and do not say (for the screen only)
    // 🫧 a feeling one event left (after The Sims' sentiments): a few days, at most three per person, the one ending soonest gives way
    const mk = pairOf(cut(b.mark, 140));
    if (mk.en) {
        const until = (s.day ?? 1) + (b.deep ? 6 : 2), ko = cut(mk.ko || mk.en, 40), en = cut(mk.en, 60);
        let list = (B.marks ?? []).filter((x) => x.until >= (s.day ?? 1) && x.en !== en);
        if (list.length >= 3) list = list.sort((x, y) => y.until - x.until).slice(0, 2);
        B.marks = [...list, { en, ko, day: s.day, until }]; moved = true; log(`🫧 ${ko}`);
    }
    const no = cut(b.no, 40); B.no ??= [];
    if (no && !B.no.some((x) => x.t === no)) { B.no = [...B.no, { t: no, day: s.day }].slice(-4); moved = true; log(`🙅 거절: ${no}`); }
    return moved;
}
// a no that {{user}} is asking about again (any shared word of three letters or more, or two Korean syllables)
const words = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).map((w) => { const r = w.replace(/(이랑|하고|에서|으로|이라|이|가|은|는|을|를|의|에|도|만|랑|로)$/, ''); return r.length >= 2 ? r : w; }).filter((w) => w.length >= 3 || (/[가-힣]/.test(w) && w.length >= 2));
const PLAIN = new Set(['같이', '오늘', '우리', '그냥', '지금', '정말', '진짜', '조금', '하기', '해서', 'with', 'the', 'and', 'you', 'your', 'for', 'together', 'please']);
export const asksAgain = (no, text) => { const T = String(text ?? '').toLowerCase(); return !!T && words(no).some((w) => !PLAIN.has(w) && T.includes(/[가-힣]/.test(w) ? w.slice(0, 2) : w)); };   // a Korean word by its stem: 밤새기 → 밤새(자)
// "(like +1: liked the joke)" at the end of a phone reply
export function likeLine(line) {
    const m = /^\(?\s*like\s*([+-]\s*\d+)\s*(?:[:,-]\s*([^)]*))?\)?\s*$/i.exec(String(line ?? '').trim());
    return m ? { d: Number(m[1].replace(/\s/g, '')), why: (m[2] ?? '').trim() } : null;
}
export function addItem(s, name, n = 1) {
    const nm = cut(name, 30); if (!nm) return;
    const low = nm.toLowerCase();   // using up or losing something matches loosely ("the umbrella" finds "umbrella")
    const it = s.bag.find((x) => x.n === nm) ?? (n < 0 ? s.bag.find((x) => x.n.toLowerCase() === low) ?? s.bag.find((x) => low.includes(x.n.toLowerCase()) || x.n.toLowerCase().includes(low)) : null);
    if (it) it.c += n; else if (n > 0) s.bag.push({ n: nm, c: n });
    s.bag = s.bag.filter((x) => x.c > 0).slice(0, 40);
}

// One reply's report applied to the state before it. Returns the new state; `prev` is not changed.
// opt: { time: 'free' | 'flow', step: minutes per reply in flow mode, setup }
export function applyBlock(prev, data, opt = {}) {
    const s = clone(prev ?? blank()), d = data && typeof data === 'object' ? data : {}, setup = opt.setup ?? {};
    let moved = false;
    // the clock belongs to the extension: fixed step in flow mode, the model's minutes (bounded) in free mode
    // flow: the fixed step, plus a jump only the story makes (someone sleeps, leaves, the day ends); never the player's
    const skip = opt.time === 'flow' ? num(d.skip ?? 0, 0, 1440) : 0;
    const add = opt.time === 'flow' ? Math.max(1, opt.step ?? 10) + skip : (d.mins === undefined ? 10 : num(d.mins, 0, 1440));
    s.skipped = skip;
    s.min += add; while (s.min >= 1440) { s.min -= 1440; s.day += 1; }
    // ⏰ fixed times ahead (a shift, an appointment): kept until the clock gets there, then due for the next reply
    for (const p of Array.isArray(d.plan) ? d.plan.slice(0, 4) : []) {
        const m = /^(\d{1,2}):(\d{2})/.exec(String(p?.at ?? '')), what = cut(p?.what, 40), who = cut(p?.who, 20);
        if (!m || !what) continue;
        const min = Math.min(23, num(m[1], 0, 23)) * 60 + num(m[2], 0, 59);
        // which day: the one the report names (0 today, 1 tomorrow …); else today, also when that hour passed within the last
        // three hours (someone is running late for it: it is due now, not a day away); else tomorrow
        const off = p?.day === undefined || p?.day === '' ? null : num(p.day, 0, 30), day = off !== null ? s.day + off : (min > s.min || s.min - min <= 180 ? s.day : s.day + 1);
        if ((s.plans ?? []).some((x) => x.who === who && x.day === day && x.min === min)) continue;   // already held (a meetup set by text keeps its own line)
        s.plans = [...(s.plans ?? []).filter((x) => !(x.who === who && x.what === what)), { day, min, who, what }].sort((a, b) => a.day - b.day || a.min - b.min).slice(0, 6);
    }
    const now = s.day * 1440 + s.min;
    s.due = (s.plans ?? []).filter((x) => x.day * 1440 + x.min <= now);
    s.plans = (s.plans ?? []).filter((x) => x.day * 1440 + x.min > now);
    const loc = cut(d.loc, 40); if (loc && loc !== s.loc) { s.loc = loc; moved = true; }
    const mood = cut(d.mood, 20); if (mood) s.mood = mood;
    const wear = cut(d.wear, 80); if (wear && wear !== s.wear) { s.wear = wear; moved = true; }
    if (Array.isArray(d.here)) s.here = d.here.slice(0, 6).map((x) => cut(x, 20)).filter(Boolean);
    for (const def of setup.stats ?? []) {
        const span = opt.statMax > 0 ? Math.min(opt.statMax, def.max - def.min) : def.max - def.min, dv = num(d.stats?.[def.name] ?? 0, -span, span);
        if (dv) { s.stats[def.name] = Math.max(def.min, Math.min(def.max, (s.stats[def.name] ?? def.start) + dv)); moved = true; }
    }
    // affection: slow to rise (at most +2 a reply), quick to fall (down to -10)
    for (const [name, v] of Object.entries(d.like && typeof d.like === 'object' ? d.like : {})) {
        const [up, down] = likeStep(opt.like), nm = cut(name, 20), dv = num(v, -down, up);
        if (!nm || !dv) continue;
        bumpLike(s, nm, dv, d.why, opt.like); moved = true;
    }
    for (const [name, b] of Object.entries(d.bond && typeof d.bond === 'object' ? d.bond : {}).slice(0, 6)) if (bumpBond(s, name, b)) moved = true;
    s.likeLog = s.likeLog.slice(-30);
    // 🌱 their own life lately; 🌡 how tense each reply ran (the last few, for pacing)
    for (const [n, l] of Object.entries(d.life && typeof d.life === 'object' && !Array.isArray(d.life) ? d.life : {}).slice(0, 4)) { const t = cut(l, 160); if (t && n) s.life = { ...(s.life ?? {}), [cut(n, 30)]: t }; }
    if (d.heat !== undefined && d.heat !== null && d.heat !== '') s.heat = [...(s.heat ?? []), num(d.heat, 0, 3)].slice(-4);
    for (const B of Object.values(s.bond ?? {})) if (B?.marks) B.marks = B.marks.filter((x) => x.until >= s.day);   // feelings fade by the day
    // 🤫 who knows what: secrets kept by a short key; the AI names everyone who knows, and adds a name when someone learns it on the page
    const secIn = Array.isArray(d.secret) ? d.secret.map((x, i) => [x?.key ?? String(x?.what ?? i).toLowerCase().split(/\s+/).slice(0, 3).join('-'), x]) : Object.entries(d.secret && typeof d.secret === 'object' ? d.secret : {});
    for (const [k, v] of secIn.slice(0, 4)) {
        const key = cut(String(k).replace(/^#/, '').replace(/\s+/g, '-'), 24), old = s.secrets?.[key], what = cut(v?.what, 140) || old?.what;
        const who = [...new Set([...(old?.who ?? []), ...(Array.isArray(v?.who) ? v.who : []).map((x) => cut(x, 20))].filter(Boolean))].slice(0, 8);
        if (!key || !what || !who.length) continue;
        if (v?.out) { if (s.secrets) delete s.secrets[key]; continue; }   // it became common knowledge
        s.secrets = { ...(s.secrets ?? {}), [key]: { what, who, day: old?.day ?? s.day } };
    }
    if (s.secrets) { const keep = Object.entries(s.secrets).sort((x, y) => y[1].day - x[1].day).slice(0, 8); s.secrets = Object.fromEntries(keep); }
    const money = num(d.money ?? 0, -1e9, 1e9);
    if (money) { s.money = Math.max(0, s.money + money); logMoney(s, money, d.why); moved = true; }
    for (const x of Array.isArray(d.get) ? d.get.slice(0, 8) : []) { addItem(s, x, 1); moved = true; }
    for (const x of Array.isArray(d.lose) ? d.lose.slice(0, 8) : []) { addItem(s, x, -1); moved = true; }
    s.stall = moved ? 0 : (s.stall ?? 0) + 1;
    return s;
}

// What the reply asks the screen to open (a shop, something to open, the end), cleaned.
export function openOf(data) {
    const o = data?.open; if (!o || typeof o !== 'object') return null;
    const type = ['shop', 'loot', 'dice', 'over'].includes(o.type) ? o.type : '';
    if (!type) return null;
    const items = (Array.isArray(o.items) ? o.items : []).slice(0, 8).map((x) => (typeof x === 'string' ? { n: cut(x, 20), p: 0 } : { n: cut(x?.n ?? x?.name, 20), p: num(x?.p ?? x?.price ?? 0, 0, 1e9) })).filter((x) => x.n);
    return { type, name: cut(o.name, 24), why: cut(o.why, 60), items };
}
// (when the model wraps every single choice in quotation marks they mean nothing and are dropped; when only some are quoted, those are lines to say and stay)
const QUOTED = /^\s*["“]([^"“”]*)["”]\s*$/;
export const choicesOf = (data) => {
    const list = (Array.isArray(data?.choices) ? data.choices : []).slice(0, 5).map((x) => cut(x, 160)).filter(Boolean);
    const parts = (x) => { const m = /^(\s*\[[^\]]*\]\s*)?([\s\S]*)$/.exec(x); return [m[1] ?? '', m[2].split(' | ')]; };
    if (list.length < 2 || !list.every((x) => parts(x)[1].every((h) => QUOTED.test(h)))) return list;
    return list.map((x) => { const [tag, hs] = parts(x); return tag + hs.map((h) => h.replace(QUOTED, '$1')).join(' | '); });
};
// 🌐 "English | 한국어": the English half is what goes back to the AI, the Korean half is what the player sees
const HANGUL = /[가-힣]/;
export function pairOf(s) {
    const t = String(s ?? '').trim(), i = t.lastIndexOf(' | ');
    if (i > 0) { const en = t.slice(0, i).trim(), ko = t.slice(i + 3).trim(); if (en && en === ko) return { en, ko: '' };   // "A | A": nothing to translate, shown once
        if (en && HANGUL.test(ko) && !HANGUL.test(en)) return { en, ko }; }
    return { en: t, ko: '' };
}
export const enOf = (s) => pairOf(s).en;
export const koOf = (s) => { const p = pairOf(s); return p.ko || p.en; };
// 📎 phone messages can carry a photo, a video, a place or money; all of it is just described in words
export const ATTACH = { photo: '📷', video: '🎬', loc: '📍', pay: '💸', gift: '🎁', voice: '🎙️', meet: '📅' };
// 📅 "내일 저녁 7시 강남역" · "19:30 카페" · "tomorrow 7pm the park" -> { day, min, place } on the game's clock (null without a time).
// Without 오전/오후 or am/pm an hour under 12 is the next one to come (7 at 10:00 is 19:00); with no day it is the next time it comes.
export function meetOf(text, now) {
    const t = String(text ?? '').trim(), day0 = now?.day ?? 1, cur = now?.min ?? 0;
    const m = /(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분|\s*(반))?)?\s*(am\b|pm\b|a\.m\.|p\.m\.)?/gi;
    let hit; while ((hit = m.exec(t)) && !(hit[2] != null || /시/.test(hit[0]) || hit[5])) { /* a bare number is not a time */ }
    if (!hit) return null;
    return meetAt(t, hit, day0, cur);
}
function meetAt(t, m, day0, cur) {
    let h = Number(m[1]); const mm = m[2] ?? m[3] ?? (m[4] ? '30' : '0'), min0 = Math.min(59, Number(mm) || 0);
    if (h > 24) return null;
    const before = t.slice(0, m.index), ap = m[5]?.toLowerCase().replace(/\./g, '');
    const pm = ap === 'pm' || /오후|저녁|밤/.test(before), am = ap === 'am' || /오전|새벽|아침/.test(before);
    if (h === 24) h = 0;
    if (pm && h < 12) h += 12; else if (am && h === 12) h = 0;
    const add = /모레|day after tomorrow/i.test(before) ? 2 : /내일|tomorrow/i.test(before) ? 1 : null;
    let min = h * 60 + min0, day = day0 + (add ?? 0);
    if (add == null) {
        if (!pm && !am && h < 12 && min <= cur && min + 720 > cur) min += 720;   // 7 o'clock said at 10:00 means the evening
        if (min <= cur) day += 1;
    }
    const place = (before.replace(/모레|내일|오늘|오전|오후|저녁|밤|새벽|아침|day after tomorrow|tomorrow|today|at\s*$/gi, '') + ' ' + t.slice(m.index + m[0].length)).replace(/^[\s,·\-|]+|[\s,·\-|]+$/g, '').replace(/^(?:에서|에)\s+/, '').replace(/\s{2,}/g, ' ').trim().replace(/^(at|in)\s+/i, '').replace(/\s*에서$/, '');
    return { day, min, place: place.slice(0, 40) };
}
// how a meetup shows: "내일 19:30 · 강남역" (seen from now)
export const meetText = (x, now) => `${x.day === (now?.day ?? x.day) ? '' : x.day === (now?.day ?? 0) + 1 ? '내일 ' : `${x.day}일차 `}${hhmm(x.min)}${x.place ? ` · ${x.place}` : ''}`;
export function lineOf(x) {   // how one phone message reads for the AI
    if (x.read) return '(left on read)';
    if (x.quote) return `(replying to "${String(x.quote.t).slice(0, 80)}") ${lineOf({ ...x, quote: null })}`;
    const r = x.react || x.mine ? ` (reacted ${x.react || x.mine})` : '';
    if (x.kind === 'photo') return `(sends a photo: ${x.t})${r}`;
    if (x.kind === 'video') return `(sends a video: ${x.t})${r}`;
    if (x.kind === 'loc') return `(shares a location: ${x.t})${r}`;
    if (x.kind === 'pay') return `(sends money: ${x.t})${r}`;
    if (x.kind === 'gift') return `(sends a gift: ${x.t})${r}`;
    if (x.kind === 'voice') return `(voice message: ${x.t})${r}`;
    if (x.kind === 'unsent') return '(sent a message, then unsent it)';
    if (x.kind === 'calllog') return `(${x.t})`;
    if (x.kind === 'meet') return `(asks to meet: Day ${x.meet?.day} ${hhmm(x.meet?.min ?? 0)}${x.meet?.place ? `, ${x.meet.place}` : ''})${x.ok === true ? (x.me ? ' — agreed' : ' — {{user}} agreed') : x.ok === false ? (x.off ? ' — called off later' : x.me ? ' — declined' : ' — {{user}} declined') : ''}`;
    return `${x.call ? '(call) ' : ''}${x.en ?? x.t}${r}`;
}
export function readLine(line) {   // one line the AI wrote back, with a tag for attachments
    const rq = /^\[reply\]\s*([^|\n]{1,200}?)\s*\|\s*(.+)$/i.exec(String(line ?? '').trim());   // [reply] the words quoted | the text
    if (rq) return { ...readLine(rq[2]), quote: { t: rq[1].trim() } };
    const s = String(line ?? '').trim(), m = /^\[(photo|video|location|money|gift|coupon|voice|unsent|react|meet|meetup)\]\s*(.*)$/i.exec(s);
    if (!m) return { t: s };
    const kind = { photo: 'photo', video: 'video', location: 'loc', money: 'pay', gift: 'gift', coupon: 'gift', voice: 'voice', unsent: 'unsent', react: 'react', meet: 'meet', meetup: 'meet' }[m[1].toLowerCase()];
    return { kind, t: m[2].trim() || ({ photo: '사진', video: '동영상', loc: '위치', pay: '', gift: '선물', voice: '음성 메시지', unsent: '', react: '❤️', meet: '' }[kind]) };
}
// "$40", "5만 원", "1.5k", "12,000원" -> a number (0 when there is none)
export function amountOf(t) {
    const m = /(\d[\d,]*(?:\.\d+)?)\s*(만|천|k|K)?/.exec(String(t ?? '')); if (!m) return 0;
    const n = Number(m[1].replace(/,/g, '')) * ({ 만: 10000, 천: 1000, k: 1000, K: 1000 }[m[2]] ?? 1);
    return Number.isFinite(n) ? Math.round(n) : 0;
}
// everything that reached the phone this reply: [{ kind: 'text' | 'call' | 'app', app, icon, from, msg }]
export function phoneOf(data) {
    const list = [...(Array.isArray(data?.phone) ? data.phone : data?.phone ? [data.phone] : [])];
    const t = textOf(data); if (t) list.push({ app: t.msg.startsWith('📞') ? 'call' : 'text', from: t.from, msg: t.msg.replace(/^📞\s*/, '') });
    return list.slice(0, 4).map((x) => {
        const app = cut(x?.app, 20) || 'text', low = app.toLowerCase();
        const from = cut(x?.from, 20);
        let kind = ['text', 'sms', 'message', 'messages', '문자', '메시지'].includes(low) ? 'text' : ['call', '전화', '통화'].includes(low) ? 'call' : 'app';
        // a person writing inside an app (a dating app, a DM) is still a text from that person; the app's own notices stay notices
        const viaApp = kind === 'app' && from && from.toLowerCase() !== low && !/^(system|app|알림|공지)$/i.test(from);
        if (viaApp) kind = 'text';
        const pr = pairOf(cut(x?.msg, 400));
        return { kind, app: kind === 'app' || viaApp ? app : '', icon: cut(x?.icon, 4) || (kind === 'call' ? '📞' : kind === 'text' ? '💬' : '🔔'), from: cut(x?.from, 20), msg: pr.en.slice(0, 200), ...(pr.ko ? { ko: pr.ko.slice(0, 200) } : {}) };
    }).filter((x) => x.msg || x.from);
}
export function textOf(data) {
    const t = data?.text; if (!t || typeof t !== 'object') return null;
    const from = cut(t.from, 20), msg = cut(t.msg, 200);
    return from && msg ? { from, msg } : null;
}

// Korean particles after a word: 을/를, 으로/로 (ㄹ-final takes 로)
const finalOf = (w) => { const c = String(w ?? '').trim().slice(-1).charCodeAt(0) - 0xac00; return c >= 0 && c <= 11171 ? c % 28 : -1; };
export const eul = (w) => `${w}${finalOf(w) > 0 ? '을' : '를'}`;
export const euro = (w) => { const f = finalOf(w); return `${w}${f > 0 && f !== 8 ? '으로' : '로'}`; };
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const CLOCKS = ['🕛', '🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚'];
export const clockText = (s) => `${CLOCKS[Math.floor((s.min ?? 0) / 60) % 12]} ${s.day ?? 1}일차 ${hhmm(s.min ?? 0)}`;

// ---------- ⏱ the phone's own clock: texting takes time too ----------
// adds minutes to a state's clock (never backwards), rolling over midnight
export function addMin(s, mins) {
    s.min = (s.min ?? 0) + Math.max(0, Math.round(Number(mins) || 0));
    while (s.min >= 1440) { s.min -= 1440; s.day = (s.day ?? 1) + 1; }
    return s;
}
// how many minutes a is after b (negative when before)
export const gap = (a, b) => ((a?.day ?? 1) - (b?.day ?? 1)) * 1440 + ((a?.min ?? 0) - (b?.min ?? 0));
// "(after 20m) text" / "(after 2h) text": the wait the AI chose for one text; only read inside brackets
const WAIT = /^\(\s*after\s+(\d{1,4})\s*(m|h)?[a-z]*\s*\)\s*/i;
export function waitOf(line) {
    const m = WAIT.exec(String(line ?? ''));
    if (!m) return { mins: 0, text: String(line ?? '').trim() };
    const mins = Math.min(1440, Number(m[1]) * ((m[2] ?? 'm').toLowerCase() === 'h' ? 60 : 1));
    return { mins, text: String(line).slice(m[0].length).trim() };
}
// a time stamp in front of a phone line, for the AI
export const atText = (w) => (w ? `[Day ${w.day} ${hhmm(w.min)}] ` : '');
// "방금", "12분 전", "3시간 전", "어제", "3일 전" on the game's clock
export function agoText(w, now) {
    if (!w || !now) return '';
    const g = gap(now, w);
    if (g < 2) return '방금';
    if (g < 60) return `${g}분 전`;
    if (now.day === w.day) return `${Math.floor(g / 60)}시간 전`;
    return now.day - w.day === 1 ? '어제' : `${now.day - w.day}일 전`;
}
// a text that is only one to three emoji shows big, without a bubble
export const bigEmoji = (t) => /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*\s*){1,3}$/u.test(String(t ?? '').trim());

// 📸 social apps: [{ app, from, kind: 'post' | 'photo' | 'status' | 'bio' | 'comment', t, ko }]
// 🖼 who was in the reply and how they felt as it ended (for the pictures beside the chat when speaker marks are off)
export function facesOf(data) {
    const f = data?.faces && typeof data.faces === 'object' && !Array.isArray(data.faces) ? data.faces : {};
    return Object.entries(f).slice(0, 6).map(([name, feel]) => ({ name: cut(name, 20), feel: cut(feel, 20).toLowerCase() })).filter((x) => x.name);
}
// 🗨️ who speaks in each talking paragraph, in order (speaker marks off): [["Name","feeling"], …]
export function sayOf(data) {
    return (Array.isArray(data?.say) ? data.say : []).slice(0, 60).map((x) => (Array.isArray(x) ? { name: cut(x[0], 20), feel: cut(x[1], 20).toLowerCase() } : x && typeof x === 'object' ? { name: cut(x.name ?? x.who, 20), feel: cut(x.feeling ?? x.feel, 20).toLowerCase() } : { name: '', feel: '' })).filter((x) => x.name);
}
export function snsOf(data) {
    const list = Array.isArray(data?.sns) ? data.sns : data?.sns ? [data.sns] : [];
    return list.slice(0, 4).map((x) => {
        const k = String(x?.kind ?? 'post').toLowerCase(), kind = ['post', 'photo', 'status', 'bio', 'comment'].includes(k) ? k : 'post';
        const pr = pairOf(cut(x?.text ?? x?.msg, 400));
        return { app: cut(x?.app, 20), from: cut(x?.from, 20), kind, t: pr.en.slice(0, 240), ...(pr.ko ? { ko: pr.ko.slice(0, 240) } : {}) };
    }).filter((x) => x.from && x.t);
}

// 🎯 a choice may start with its tag: "[bold|gamble] Open the door | 문을 연다" -> { how, risk, text }
const HOWS = ['calm', 'heart', 'want', 'tease', 'bold', 'luck'], RISKS = ['safe', 'gamble', 'cost', 'none'];
export function tagOf(t) {
    const s = String(t ?? ''), m = /^\s*\[\s*([a-z]+)\s*(?:\|\s*([a-z]+)\s*)?\]\s*/i.exec(s);
    if (!m) return { how: '', risk: '', text: s };
    const a = m[1].toLowerCase(), b = (m[2] ?? '').toLowerCase();
    return { how: HOWS.includes(a) ? a : HOWS.includes(b) ? b : '', risk: RISKS.includes(b) ? b : RISKS.includes(a) ? a : '', text: s.slice(m[0].length) };
}
// 🤫 one short line of what happened in a reply, kept with who was there (so people elsewhere do not know it)
export const didOf = (data) => cut(data?.did, 200);
