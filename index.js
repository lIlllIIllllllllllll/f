// 첫사랑 세트 (First Love): a game-like roleplay kit for SillyTavern.
// state.js = the numbers, prompt.js = what the model reads, this file = SillyTavern wiring and the screen.
import { stageOf, isPlatonic, STAGES, castOn, statEdge, KEY, blank, parseBlock, makeSetup, initState, applyBlock, addItem, logMoney, openOf, choicesOf, tagOf, didOf, phoneOf, clockText, eul, euro, hhmm, ATTACH, lineOf, readLine, snsOf, facesOf, sayOf, pairOf, enOf, koOf, gap, atText, bigEmoji } from './src/state.js';
import { makePhone } from './src/phone.js';
import { DEFAULTS, DEFAULT_FEELINGS, rulesText, stateText, setupPrompt, choicePrompt } from './src/prompt.js';

const ctx = () => globalThis.SillyTavern.getContext();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const toast = (msg, kind = 'info') => { try { globalThis.toastr?.[kind]?.(msg, '첫사랑'); } catch (e) { /* optional */ } };
const exec = (cmd) => ctx().executeSlashCommandsWithOptions(cmd);
const P_RULES = 'first_love_rules', P_STATE = 'first_love_state';

let once = {};            // one-turn directions: { choice, world, dice, ff, ooc }
const ui = { noteMode: 'once', sheet: '', side: '', tab: 'talk', who: '', busy: false, asked: null, lootOpen: false, call: false, cards: new Set(['🎭 이야기 방식']) };
let settingUp = null;
let storyReroll = false;   // 🗨️ OOC mode is on, but the reply being rerolled is a story reply: it is told again as story, not answered out of character

function cfg() {
    const es = ctx().extensionSettings;
    const s = (es[KEY] ??= structuredClone(DEFAULTS));
    if (s.choiceWhen === '') s.choiceWhen = ['full', 'talk'].includes(s.imp) ? 'every' : 'fork';   // (the old 「알아서」 followed 사칭; now the two are apart)
    for (const [k, v] of Object.entries(DEFAULTS)) if (s[k] === undefined) s[k] = v;
    return s;
}
const saveCfg = () => { try { ctx().saveSettingsDebounced(); } catch (e) { /* saved with the next change */ } };
const hasChat = () => { try { return !!ctx().getCurrentChatId?.(); } catch (e) { return false; } };
function meta(create = false) {
    const md = ctx().chatMetadata;
    if (!md || !hasChat()) return null;
    if (!md[KEY] && create) md[KEY] = { v: 1, setup: null, init: null, saves: [], phone: {}, unread: 0 };
    return md[KEY] ?? null;
}
const saveMeta = () => { try { ctx().saveMetadataDebounced?.(); } catch (e) { /* saved with the next message */ } };
const saveChat = () => { try { ctx().saveChat?.(); } catch (e) { /* saved with the next message */ } };
// After a change made on screen (a purchase, a transfer, an opened box, a roll), the swipe's own copy follows the
// message, so swiping away and back keeps it.
function keep() {
    const chat = ctx().chat ?? [], i = lastIdx(), msg = chat[i];
    const info = msg?.swipe_info?.[msg.swipe_id ?? 0];
    if (info && msg.extra?.fl) (info.extra ??= {}).fl = structuredClone(msg.extra.fl);
    if (i < 0) saveMeta(); else saveChat();
}
// A chat with a story already in it starts only when the person taps 「이 챗에서 켜기」; a new chat starts by itself.
const oldChat = () => (ctx().chat ?? []).filter((x) => !x.is_system).length > 2;
const names = () => { const c = ctx(); return { user: c.name1 ?? 'User', char: c.name2 ?? 'Character' }; };
// 💘 Fling (a separate dating-app extension) keeps its people in this chat's metadata under "fate". While it is installed,
// First Love's own SNS app steps aside, Fling's texts stay in Fling, and the men Fling let into the story may appear in it.
const flingOn = () => !!$('fate-open');
const flingMen = (story = false) => (flingOn() ? Object.values(ctx().chatMetadata?.fate?.people ?? {}).filter((p) => p?.name && p.status !== 'gone' && (!story || p.status === 'story')).map((p) => String(p.name)) : []);
const isFling = (x) => /fling|플링/i.test(`${x?.app ?? ''}`) || flingMen().some((n) => n.toLowerCase() === String(x?.from ?? '').toLowerCase());
function flingLines() {
    const men = flingMen(true); if (!men.length) return [];
    const one = men.length === 1;
    return [`${men.join(', ')} ${one ? 'is' : 'are'} not background: {{user}} met ${one ? 'him' : 'them'} on the dating app Fling and agreed to meet in person (see the Fling note). When the date comes, or where it fits, ${one ? 'he appears' : 'they appear'} in the scene and ${one ? 'acts' : 'act'} on ${one ? 'his' : 'their'} own, played by you even though ${one ? 'he is' : 'they are'} not in the cast. Give ${one ? 'him' : 'them'} no like, bond or stats keys and keep ${one ? 'his' : 'their'} messages out of the phone and sns keys: Fling itself keeps those.`];
}

// The state is whatever the newest reply left behind; before any reply it is the starting sheet.
function lastIdx(before = Infinity) {
    const chat = ctx().chat ?? [];
    for (let i = Math.min(chat.length, before) - 1; i >= 0; i--) if (chat[i]?.extra?.fl?.after && !chat[i].is_system) return i;
    return -1;
}
function cur(before = Infinity) {
    const i = lastIdx(before);
    return i >= 0 ? ctx().chat[i].extra.fl.after : (meta()?.init ?? null);
}
const lastFl = () => { const m = (ctx().chat ?? []).findLast((x) => !x.is_system); return m && !m.is_user ? m.extra?.fl ?? null : null; };

// what the player just said or picked (to tell when they ask again for something already turned down)
const lastUserText = () => [once.choice ?? '', (ctx().chat ?? []).findLast((x) => x.is_user && !x.is_system)?.mes ?? ''].join(' ').slice(-600);
// 📲 after a quiet stretch, someone who is not with {{user}} may reach out first: a person named in the last few
// messages, else someone already texting, else anyone in the cast (never the people here). Only a nudge for the
// next reply; the story model decides whether it fits.
// 📵 who may reach the phone: nobody struck off (차단), nobody new when 「새 사람 자동 추가」 is off, and texts nobody
// asked for (not an answer to my own last text) at most once in a stretch set by ⚙️ 먼저 연락 (끔: never)
function filterIncoming(got, m) {
    const s = cfg(), gone = new Set(m.gone ?? []), gap = { always: 0, often: 2, '': 5 }[s.reach ?? 'off'];   // (always: tests only)
    const known = (n) => (m.setup.cast ?? []).some((c) => !c.off && (c.name === n || (c.aka ?? []).includes(n))) || (m.phone?.[n]?.length ?? 0) > 0;
    m.quietIn = (m.quietIn ?? 99) + 1;
    let let_in = '';
    return got.filter((x) => {
        if (isFling(x)) return false;   // 💘 Fling's own texts and notices stay in Fling
        if (x.kind === 'app' || !x.from) return true;
        if (gone.has(x.from) || (s.autoAdd === false && !known(x.from))) return false;
        if (m.phone?.[x.from]?.at(-1)?.me || x.from === let_in) return true;   // an answer to me
        if (gap === undefined || m.quietIn < gap) return false;
        m.quietIn = 0; let_in = x.from; return true;
    });
}
function pickReach(st, reached) {
    const s = cfg(), m = meta(), every = { often: 3, '': 6 }[s.reach ?? ''];
    if (!m?.setup || !every || reached || (m.quiet ?? 0) < every || Math.random() < 0.4) return '';
    const here = new Set(s.range === 'world' ? st.here ?? [] : [m.setup.cast?.[0]?.name]);
    const gone = new Set([...(m.gone ?? []), ...castCtl(m).filter(([, v]) => v === 'ban').map(([n]) => n)]);
    if (castCtl(m).some(([, v]) => v === 'only')) return '';
    const names = [...new Set([...(m.setup.cast ?? []).filter((c) => !c.off).map((c) => c.name), ...Object.keys(m.phone ?? {}).filter((n) => m.phone[n]?.length)])].filter((n) => n && !here.has(n) && !gone.has(n));
    const recent = (ctx().chat ?? []).slice(-3).map((x) => x.mes ?? '').join(' ');
    const pool = [names.filter((n) => recent.includes(n)), names.filter((n) => m.phone?.[n]?.length), names].find((p) => p.length);
    return pool ? pool[Math.floor(Math.random() * pool.length)] : '';
}
// 💭 the unspoken thought, as a bubble that pops beside the newest reply and floats away (once per reply)
function innerPop(fl) {
    if (!fl?.inner || fl.popped || (cfg().innerShow ?? '') !== '' || ui.picked) return;
    const chat = ctx().chat ?? [], id = chat.findLastIndex((x) => !x.is_system), block = document.querySelector(`#chat .mes[mesid="${id}"] .mes_block`);
    if (!block || chat[id]?.extra?.fl !== fl) return;
    fl.popped = true;
    const el = document.createElement('button');
    el.className = 'fl-think'; el.title = '눌러서 닫기';
    el.innerHTML = `<small>💭 ${esc(fl.inner.who)}의 속마음</small><span>${esc(fl.inner.t)}</span>`;
    el.addEventListener('click', () => el.remove());
    // beside that person's face (on a wide screen, the face out in the margin); no face of theirs: at the top of the reply
    const says = [...block.querySelectorAll('p.fl-say.has-face:not(.me)')], at = says.find((p) => p.dataset.flWho === fl.inner.who && !p.classList.contains('cont')) ?? says.find((p) => (p.dataset.flWho ?? '').includes(fl.inner.who) || fl.inner.who.includes(p.dataset.flWho ?? '~'));
    if (at) { el.classList.add('at-face'); at.append(el); } else block.prepend(el);
    setTimeout(() => { el.classList.add('bye'); setTimeout(() => el.remove(), 600); }, 9000);
}
// 💌 stage events: when someone reaches a new stage with {{user}}, the next reply has them mark it (a treat, an
// invitation, a gift or a secret, a confession or a date, a promise); that reply stops where {{user}} must answer,
// and a card offers yes / no / my own words. Once per person per stage; ⚙️ 관계 can switch it off.
const EVENT_KIND = {
    acquaintances: 'a small favor or a small treat for {{user}}',
    friends: 'an invitation to spend time together, somewhere they choose',
    close: 'a personal gift, or telling {{user}} something private they have told nobody',
    'about to confess': 'a confession, or asking {{user}} on a real date',
    lovers: 'a promise or a plan for the two of them',
};
const stageRank = (st) => (st.lover ? 99 : STAGES.length - STAGES.findIndex((x) => x.min === st.min));
function stageEvent(m, prev, next, id) {
    const ev = m.event;
    if (ev?.state === 'due' || (ev?.state === 'ask' && ev.mes === id)) { ev.state = 'ask'; ev.mes = id; return; }   // this reply plays it out (a swipe of it too)
    if (ev) delete m.event;                                                                                         // answered, or the story moved on
    if (cfg().events === false) return;
    for (const c of castOn(m.setup)) {
        const a = stageOf(prev.like?.[c.name] ?? c.like ?? 10, prev.bond?.[c.name]?.tie, isPlatonic(prev.bond?.[c.name], c.tie)), b = stageOf(next.like?.[c.name] ?? c.like ?? 10, next.bond?.[c.name]?.tie, isPlatonic(next.bond?.[c.name], c.tie));
        if (stageRank(b) <= stageRank(a) || (m.evDone?.[c.name] ?? []).includes(b.en) || !EVENT_KIND[b.en]) continue;
        if (m.friends?.[c.name] && (b.en === 'about to confess' || b.en === 'lovers')) continue;   // 친구로만: no romantic events
        m.event = { who: c.name, en: b.en, ko: b.ko, state: 'due' };
        (m.evDone ??= {})[c.name] = [...(m.evDone[c.name] ?? []), b.en];
        toast(`💌 ${c.name} · ${b.ko}! 다음 답에 이벤트가 생겨요`);
        return;
    }
}
const eventLine = (m) => (m?.event?.state === 'due' ? `${m.event.who} and {{user}} have just become ${m.event.en}. In this reply ${m.event.who} must make a move that marks it: ${EVENT_KIND[m.event.en]}, in ${m.event.who}'s own way, fitting the scene. Stop the reply right where {{user}} has to answer it (yes, no, or something else); do not answer for {{user}}.` : '');
const OOC_LINE = '[Out of character. The story is paused: the player is talking to you as its author, outside the story, and this outranks every instruction about writing the story, including any "write the next reply" or "before you write" elsewhere in the prompt. Do exactly what the player asks in their last message, as fully as it needs: answer a question, explain a choice you made, redo or fix something, or take a direction for what comes next (then say in a line or two how you will apply it; it is carried into the story when it resumes). Do not continue the story and do not write as any character unless asked. No hidden report, no game data. If the player wrote nothing, ask what they would like, in one line.]';
function refreshPrompts() {
    const c = ctx(), s = cfg(), m = meta(), sub0 = (t) => (c.substituteParams ? c.substituteParams(t) : t);
    try {
        if (s.on && m?.phoneOnly) {
            const as = m.contactAs ?? {}, threads = Object.entries(m.phone ?? {}).filter(([, t]) => t?.length).sort((a, b) => (b[1].at(-1)?.at ?? 0) - (a[1].at(-1)?.at ?? 0)).slice(0, 3);
            const txt = threads.map(([name, t]) => `Recent phone messages between {{user}} and ${name}${as[name] ? ` (secretly ${as[name]}; keep it hidden until the story reveals it)` : ''}${m.threadNote?.[name] ? ` [about this thread: ${m.threadNote[name]}]` : ''}; only the two of them know these:\n${t.slice(-6).map((x) => `${atText(x.when)}${x.me ? '{{user}}' : name}: ${lineOf(x)}`).join('\n')}`).join('\n\n');
            c.setExtensionPrompt(P_RULES, '', 1, 4); c.setExtensionPrompt(P_STATE, txt ? `[${sub0(txt)}]` : '', 1, 0, false, 0); return;
        }
        if (!s.on || !m?.setup) { c.setExtensionPrompt(P_RULES, '', 1, 4); c.setExtensionPrompt(P_STATE, '', 1, 0); return; }
        // 🗨️ OOC: the game stops. No rules, no state, no directions: only the one line saying the story is paused
        if ((m.ooc && !storyReroll) || once.ooc) { c.setExtensionPrompt(P_RULES, '', 1, 4); c.setExtensionPrompt(P_STATE, OOC_LINE, 1, 0, false, 1); return; }   // (role 1 = user)
        const sub = (t) => (c.substituteParams ? c.substituteParams(t) : t);
        c.setExtensionPrompt(P_RULES, sub(rulesText(flingOn() ? { ...s, noSns: true } : s, m.setup, feelingWords)), 1, 4, false, 0);
        c.setExtensionPrompt(P_STATE, sub(stateText(s, m.setup, cur() ?? blank(), once, phoneLines(), { luck: luckToday()?.en, notes: [...notesNow(), ...autoLines(), ...flingLines()], unknown: unknownLines(), user: lastUserText(), reach: m.reachWho, reachApp: m.reachWho ? appStranger(m.reachWho) : '', event: eventLine(m), friends: m.friends ?? {} })), 1, 0, false, 0);
    } catch (e) { console.warn('[first-love] prompt', e); }
}

// ---------- 🔮 luck: drawn once a day, on the game's calendar ----------
const LUCK = [
    ['🌈', '대길', '모든 게 술술 풀리는 날', 'excellent: small chances tend to go well'],
    ['🍀', '길', '작은 행운이 따르는 날', 'good: a small lucky break is likely'],
    ['☀️', '평온', '무난하게 흘러가는 날', 'ordinary: nothing unusual'],
    ['💌', '인연', '뜻밖의 사람과 엮이는 날', 'a chance meeting or unexpected contact is likely'],
    ['🌧️', '흐림', '자잘하게 꼬이는 날', 'poor: small things tend to go wrong'],
    ['⚡', '파란', '예상 못 한 일이 터지는 날', 'turbulent: a surprise disrupts plans'],
    ['🌙', '고요', '혼자만의 시간이 생기는 날', 'quiet: people are busy with their own things'],
];
function luckToday(draw = false) {
    const m = meta(), day = cur()?.day ?? 1;
    if (!m?.setup) return null;
    if (m.luck?.day !== day) { if (!draw) return null; m.luck = { day, i: Math.floor(Math.random() * LUCK.length) }; saveMeta(); }
    const [emoji, name, ko, en] = LUCK[m.luck.i]; return { emoji, name, ko, en };
}

// ---------- model calls of our own ----------
const jsonIn = (text, a, b) => { const t = String(text ?? ''), i = t.indexOf(a), j = t.lastIndexOf(b); if (i < 0 || j <= i) return null; try { return JSON.parse(t.slice(i, j + 1)); } catch (e) { return null; } };
// 🤖 every call First Love makes on its own (sheet, phone, choices) goes through here:
// the chosen connection profile, or the main connection when none is chosen
async function side(sys, prompt) {
    const c = ctx(), max = Number(c.chatCompletionSettings?.openai_max_tokens) || 1024, pid = cfg().aux, svc = c.ConnectionManagerRequestService;
    if (pid && svc && (c.extensionSettings?.connectionManager?.profiles ?? []).some((p) => p.id === pid)) {
        const r = await within(svc.sendRequest(pid, [{ role: 'system', content: sys }, { role: 'user', content: prompt }], max, { stream: false, extractData: true, includePreset: false, includeInstruct: false }), 120000);
        return typeof r === 'string' ? r : (r?.content ?? '');
    }
    return within(c.generateRaw({ systemPrompt: sys, prompt }), 120000);
}
const profiles = () => (ctx().extensionSettings?.connectionManager?.profiles ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id }));
const within = (p, ms) => { let timer; return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(timer)); };   // the timer goes once the answer is in
// The character's lorebook and the chat's lorebook, always-on entries first, for the first-turn sheet only.
async function loreText() {
    try {
        const c = ctx(), books = [c.characters?.[c.characterId]?.data?.extensions?.world, c.chatMetadata?.world_info].filter(Boolean);
        const out = [];
        for (const b of [...new Set(books)]) {
            const data = await c.loadWorldInfo(b), list = Object.values(data?.entries ?? {}).filter((e) => !e.disable && e.content);
            list.sort((a, z) => Number(!!z.constant) - Number(!!a.constant));
            for (const e of list) out.push(`${e.comment ? `${e.comment}: ` : ''}${String(e.content).replace(/\s+/g, ' ').slice(0, 800)}`);
        }
        return out.join('\n').slice(0, 8000);
    } catch (e) { return ''; }
}
async function ensureSetup() {
    const m = meta(true);
    if (!m || m.setup) return;
    if (settingUp) return settingUp;
    settingUp = (async () => {
        toast('준비 중 (｡•̀ᴗ-)✧');
        let raw = null;
        try {
            const c = ctx(), f = c.getCharacterCardFields?.() ?? {};
            const first = (c.chat ?? []).find((x) => !x.is_user && !x.is_system)?.mes ?? '';
            const { sys, prompt } = setupPrompt({ ...f, first }, names(), await loreText());
            raw = jsonIn(await side(sys, prompt), '{', '}');
        } catch (e) { console.warn('[first-love] setup fell back to defaults', e); }
        m.setup = makeSetup(raw, names());
        if (m.setup.meAka?.length) m.userAka = [...new Set([...(m.userAka ?? []), ...m.setup.meAka])].filter((n) => !m.setup.cast.some((c) => c.name === n || (c.aka ?? []).includes(n))).slice(-4);   // my own name as the story may spell it (루피 for Luffy)
        m.init = initState(m.setup);
        saveMeta();
    })().finally(() => { settingUp = null; });
    return settingUp;
}

// ---------- SillyTavern events ----------
// 🎲 a reroll changes how the turn is told (where it opens, where it ends, one touch of someone's own), not how far it goes
const VARY = [['open on something someone says', 'open on a physical reaction', 'open on what someone does next', 'open wherever the scene naturally picks up'], ['end on a line of dialogue', 'end on an action', 'end wherever it lands'], ['let one person make a small choice of their own', 'let one reaction surprise yet fit the person', 'let someone show a want without acting on it', '']];
const varyLine = () => VARY.map((l) => l[Math.floor(Math.random() * l.length)]).filter(Boolean).join('; ');
globalThis.firstLoveBeforeGen = async function (chat, contextSize, abort, type) {
    if (type === 'quiet') return;
    if (type === 'impersonate') {   // writing as me: no game rules, or the hidden report would land in my input box
        try { ctx().setExtensionPrompt(P_RULES, '', 1, 4); ctx().setExtensionPrompt(P_STATE, '', 1, 0); } catch (e) { /* nothing to clear */ }
        return;
    }
    if (!cfg().on || !hasChat()) { refreshPrompts(); return; }   // switched off: nothing of ours goes out
    if ((!meta() && oldChat()) || meta()?.phoneOnly) { refreshPrompts(); return; }   // a chat already going is never taken over by itself (and gets no rules)
    // a swipe or regenerate retells the same turn: the choice, roll or direction it was given comes back with it
    if ((type === 'swipe' || type === 'regenerate') && !Object.keys(once).length && meta()?.lastTurn) once = { ...meta().lastTurn };
    // 🎲 auto dice: every new turn gets a roll of its own (a reroll keeps the one it had)
    if (type === 'swipe' || type === 'regenerate') once.vary = varyLine(); else delete once.vary;   // 🎲 a reroll is told another way
    storyReroll = !!meta()?.ooc && (type === 'swipe' || type === 'regenerate') && !once.ooc;   // (a reroll of an OOC answer got its ooc back from lastTurn just above)
    if (meta()?.ooc && !storyReroll) once.ooc = true;   // 🗨️ OOC mode: every new turn is out of character until it is switched off
    if (cfg().diceAuto && (!type || type === 'normal') && meta()?.setup && !once.dice && !once.ooc && !once.ff) { const n = 1 + Math.floor(Math.random() * 20); once.dice = n; once.diceAuto = true; dicePop(n, '자동 판정'); }
    if (once.ooc || once.ff) { try { ctx().setExtensionPrompt('fate_peek', '', 1, 0, false, 0); } catch (e) { /* Fling is not installed */ } }   // 💘 no Fling phone-check scene in a turn outside the story
    if ((cfg().nameTags !== true || cfg().bubble === false) && Array.isArray(chat)) for (let i = 0; i < chat.length; i++) {   // 🏷 (a copy: the stored reply is not touched)
        const t = chat[i]?.mes; if (typeof t !== 'string' || !t.includes('[[')) continue;
        chat[i] = { ...chat[i], mes: t.replace(/\[\[[^\]|\n]{1,20}(?:\|[^\]\n]{1,20})?\]\]\s*/g, '') };
    }
    await ensureSetup();
    refreshPrompts();
};

function onReceived(id, type) {
    ui.picked = false; storyReroll = false;
    const c = ctx(), msg = c.chat?.[id], s = cfg(), m = meta();
    if (!s.on || !m?.setup || !msg || msg.is_user || msg.is_system) return;
    if (trOn() && type !== 'first_message') setTimeout(() => translateMes(id), 400);   // 🌐 once the reply is drawn
    const { text, data } = parseBlock(msg.mes);
    if (text !== msg.mes) {
        msg.mes = text;
        const sid = msg.swipe_id ?? 0;
        if (Array.isArray(msg.swipes) && msg.swipes[sid] !== undefined) msg.swipes[sid] = text;
    }
    const was = once; once = {};
    m.lastTurn = Object.keys(was).length ? { ...was } : null;
    if (was.ooc) {   // 🗨️ out of the story: Memoria (the long-term memory extension) leaves a turn marked memoria_ooc out of its records
        (msg.extra ??= {}).fl_ooc = true; msg.extra.memoria_ooc = true;
        const u = c.chat?.[id - 1]; if (u?.is_user) (u.extra ??= {}).memoria_ooc = true;
        return;
    }
    m.notes = (m.notes ?? []).filter((n) => n.mode !== 'once');
    if (!data) return;                                   // a missing or broken report changes nothing
    const prev = structuredClone(cur(id) ?? blank());
    const latest = phoneLatest(); if (latest && gap(latest, prev) > 0) { prev.day = latest.day; prev.min = latest.min; }   // a reroll keeps the time spent texting
    phonePlans(prev);   // ... and the meetups agreed by text
    const lim = { like: s.likeMode ?? '', statMax: s.statSwing === 'slow' ? 10 : 0 };
    const next = applyBlock(prev, data, was.ff ? { time: 'flow', step: 60, setup: m.setup, ...lim } : { time: s.time, step: s.step, setup: m.setup, ...lim });
    if (next.loc && next.loc !== prev.loc) m.notes = (m.notes ?? []).filter((n) => n.mode !== 'scene');
    if (next.loc && !(m.setup.places ?? []).includes(next.loc)) m.setup.places = [...(m.setup.places ?? []), next.loc].slice(-12);   // places the story goes show up on the map
    const fl = { after: next, open: openOf(data), choices: choicesOf(data), seen: false };
    // 💭 one person's unspoken thought, now and then (뾰롱 or 쪽지, ⚙️ 관계); 💌 a stage reached makes an event
    const off = new Set((m.setup.cast ?? []).filter((x) => x.off).map((x) => x.name));
    const inner = Object.entries(data.bond && typeof data.bond === 'object' ? data.bond : {}).map(([who, b]) => ({ who: String(who).slice(0, 20), t: String(b?.inner ?? '').trim().slice(0, 80) })).filter((x) => x.t && !off.has(x.who));
    if (inner.length && s.innerShow !== 'off' && Math.random() < 0.6) fl.inner = inner[Math.floor(Math.random() * inner.length)];
    stageEvent(m, prev, next, id);
    if (next.skipped) toast(`⏩ 시간이 흘러 ${next.day !== prev.day ? `${next.day}일차 ` : ''}${hhmm(next.min)}이 됐어요`);
    // a speaker tag spelled the story's way (로우 for Law): remembered on that person, so faces and colours match
    for (const [tag, name] of Object.entries(data.aka && typeof data.aka === 'object' ? data.aka : {}).slice(0, 4)) {
        const t = String(tag).trim().slice(0, 20), c = m.setup.cast.find((x) => x.name === String(name).trim());
        if (t && !c && String(name).trim() === ctx().name1 && t !== ctx().name1 && !m.setup.cast.some((x) => x.name === t || (x.aka ?? []).includes(t)) && !(m.userAka ?? []).includes(t)) m.userAka = [...(m.userAka ?? []), t].slice(-4);   // ... and my own
        if (t && c && t !== c.name && !(c.aka ?? []).includes(t)) c.aka = [...(c.aka ?? []), t].slice(-4);
    }
    // 🔔 a tiny bit of the wider world (news, weather, a cute notice), popped up once (⚙️ 이야기 방식)
    { const b = String(data.buzz ?? '').trim().slice(0, 80); if (b && s.buzz !== false) fl.buzz = b; }
    const did = didOf(data);
    m.seen = (m.seen ?? []).filter((x) => x.mes !== id && x.mes < c.chat.length);
    if (did) { fl.did = did; m.seen = [...m.seen, { mes: id, t: did, here: [...(next.here ?? [])] }].slice(-30); }
    (msg.extra ??= {}).fl = fl;
    const info = msg.swipe_info?.[msg.swipe_id ?? 0];
    if (info) (info.extra ??= {}).fl = fl;               // the record follows its swipe
    // 📱 whatever reached the phone: people's texts and calls go in their threads, app alerts in the bell list
    // (kept on the reply itself, so a reroll or a swipe swaps them instead of piling them up)
    const got = filterIncoming(phoneOf(data), m);
    for (const x of got) {
        if (x.kind === 'app' || !x.from) continue;
        const t = readLine(x.msg); if (t.kind && receive(t, x.from, next)) x.got = t.got;   // money and gifts land in this reply's state, once
        if (ui.side !== 'phone' || ui.who !== x.from) (m.unreadBy ??= {})[x.from] = (m.unreadBy[x.from] ?? 0) + 1;
    }
    fl.got = got;
    const reached = got.some((x) => x.kind !== 'app' && x.from);
    m.quiet = reached ? 0 : (m.quiet ?? 0) + 1;
    m.reachWho = pickReach(next, reached);   // (m.reach is the 지시 sheet's 「어디까지」)
    if (ui.ring && ui.ring.mes !== id) missedCall();   // a call left ringing through a whole reply was missed
    const ring = got.find((x) => x.kind === 'call' && x.from);
    if (ring) ui.ring = { who: ring.from, mes: id };
    syncPhone(id);
    deliverDue(next, id);
    fl.sns = flingOn() ? [] : snsOf(data); snsSync(id);
    { const sy = sayOf(data); if (sy.length) fl.say = sy; }
    if (got.length) { fl.text = got.find((x) => x.kind !== 'app' && x.from) ?? null; fl.alerts = got; if (ui.side !== 'phone') m.bellNew = (m.bellNew ?? 0) + got.filter((x) => x.kind === 'app' || !x.from).length; }
    if (next.day !== prev.day) m.saves.push({ mesId: id, kind: 'day', label: `${next.day}일차 아침`, state: next });
    else if (next.loc && next.loc !== prev.loc) m.saves.push({ mesId: id, kind: 'loc', label: `${next.day}일차 · ${next.loc}`, state: next });
    m.saves = m.saves.slice(-6);
    prune(id);
    saveMeta();
}
// Only the last few replies keep their state (enough to reroll or swipe back); older ones let theirs go.
const KEEP_STATES = 6;
function prune(upto) {
    const chat = ctx().chat ?? [];
    let seen = 0;
    for (let i = upto; i >= 0; i--) {
        const msg = chat[i];
        if (!msg?.extra?.fl || msg.is_user) continue;
        if (++seen <= KEEP_STATES) continue;
        delete msg.extra.fl;
        for (const sw of msg.swipe_info ?? []) if (sw?.extra?.fl) delete sw.extra.fl;
    }
}
async function onRendered(id) {
    const c = ctx(), msg = c.chat?.[id];
    if (msg?.extra?.fl_ooc && !msg.is_system && !meta()?.ooc) {
        try { await exec(`/hide ${c.chat[id - 1]?.is_user ? id - 1 : id}-${id}`); } catch (e) { /* stays visible */ }
    }
    refresh(); hintMeatball(); refreshFaces();
    const fl = lastFl();
    if (fl && id === c.chat.length - 1 && fl.alerts?.length && !fl.bannered) {
        fl.bannered = true;
        const alerts = fl.alerts; delete fl.alerts;   // shown once; nothing more to keep on the reply
        alerts.forEach((a, i) => setTimeout(() => banner(a), 400 + i * 900));
        const person = alerts.find((a) => a.kind !== 'app' && a.from);
        if (person && cfg().autoPhone) { ui.side = 'phone'; ui.tab = 'talk'; ui.who = person.from; const mm = meta(); if (mm) { mm.bellNew = 0; (mm.unreadBy ??= {})[person.from] = 0; saveMeta(); } setTimeout(refresh, 400); }
    }
    if (fl && id === c.chat.length - 1 && fl.buzz && !fl.buzzed) { fl.buzzed = true; setTimeout(() => banner({ kind: 'buzz', msg: fl.buzz }), 1600); }
    if (fl && id === c.chat.length - 1 && fl.open && !fl.seen) { fl.seen = true; ui.lootOpen = false; if (fl.open.type !== 'dice') openSheet(fl.open.type); }
}
// Meatball (the person's own extension) also adds state rules; both at once say twice what to track. A hint, once per chat.
function hintMeatball() {
    try {
        const c = ctx(), mb = c.extensionSettings?.meatball5, m = meta();
        if (!m?.setup || m.mbHint || !mb?.on || mb.paused) return;
        const here = c.chatMetadata?.meatball5;
        if (mb.offNew ? here?.chatOn !== true : here?.off) return;
        m.mbHint = true; saveMeta();
        // one tap rests Meatball in this chat only (its own per-chat switch; its global settings stay as they are)
        globalThis.toastr?.warning?.('미트볼도 이 챗에서 켜져 있어요. 눌러서 이 챗에서만 쉬게 하기', '첫사랑', { timeOut: 9000, onclick: () => {
            const md = ctx().chatMetadata; md.meatball5 ??= {};
            if (mb.offNew) md.meatball5.chatOn = false; else md.meatball5.off = true;
            ctx().saveMetadataDebounced?.(); toast('이 챗에서 미트볼을 쉬게 했어요.');
        } });
    } catch (e) { /* a hint only */ }
}
// ⏩ can be called off while it runs: the reply stops and nothing of it is kept for the next turn
function stopFf() {
    once.ff = false;
    try { ctx().stopGeneration?.(); } catch (e) { /* nothing running */ }
    refresh();
}
function onStopped() { ui.picked = false; storyReroll = false; if (once.ff || once.world || once.roll) { once = {}; refresh(); } }
function onChanged() { ui.picked = false; spriteCache.clear(); try { const ch = ctx().chat ?? [], i = ch.findLastIndex((x) => !x.is_user && !x.is_system); const fl = ch[i]?.extra?.fl, m = meta(); if (m && fl?.got?.length) { const fixed = phoneOf({ phone: fl.got.map((g) => ({ app: g.kind === 'app' || g.app ? g.app || g.kind : g.kind, icon: g.icon, from: g.from, msg: g.msg })) }); const missing = fixed.filter((x) => x.kind !== 'app' && x.from && !(m.phone?.[x.from] ?? []).some((t) => t.mes === i)); if (missing.length) { fl.got = fixed; syncPhone(i); for (const x of missing) (m.unreadBy ??= {})[x.from] = (m.unreadBy[x.from] ?? 0) + 1; if (!fl.text) fl.text = missing[0]; saveMeta(); } } } catch (e) { /* a repair only */ } learnFeelings().then(refreshPrompts); once = {}; Object.assign(ui, { sheet: '', asked: null, who: '', call: false, bub: null, attach: false, pbusy: false, sel: null, room: null, undo: null, fresh: null, ring: null, rel: '', bagOpen: '', giftTo: false, quote: null, plus: null, profile: '' }); refresh(); setTimeout(() => { decorateAll(); refreshFaces(); }, 300); setTimeout(() => { if (cfg().on) noteEn(); }, 1500); }

// ---------- actions ----------
// a picked or written choice: by default it goes only to the AI, which writes the action into the story
// 🎯 how a choice goes about it, and what it risks (the AI tags them; only the emoji and a small badge show)
const HOW_ICON = { calm: '🧠', heart: '💗', want: '🍞', tease: '😜', bold: '⚔️', luck: '🍀' };
const RISK_TAG = { safe: '🛡 안전', gamble: '🎲 모험', cost: '💸 대가' };
// ⌨️ in a First Love chat SillyTavern's own input box is folded away: 「직접 쓰기」 under the reply takes its place
const generating = () => { const st = $('mes_stop'); return !!st && getComputedStyle(st).display !== 'none'; };
// if a reply never comes (an error, a stop the event missed), the choices come back by themselves
function watchPick() { setTimeout(() => { if (!ui.picked) return; if (generating()) return watchPick(); ui.picked = false; renderDock(); }, 4000); }
// (only while there is a reply to hang 「직접 쓰기」 under: an empty chat, or one that ends on my own message with nothing
// coming, keeps SillyTavern's box, or there would be nowhere to type at all)
const noInput = () => {
    const m = meta(); if (!(cfg().on && hasChat() && m?.setup && !m.phoneOnly)) return false;
    const last = (ctx().chat ?? []).findLast((x) => !x.is_system);
    return (!!last && !last.is_user) || !!ui.picked || generating();
};
function choose(t) {
    const tg = tagOf(t); t = tg.text;
    if (cfg().choiceTags === false) { tg.risk = ''; tg.how = ''; }
    if (tg.risk === 'gamble' && !/^\s*💬/.test(t)) { const n = 1 + Math.floor(Math.random() * 20); once.dice = n; dicePop(n, '모험'); }
    if (tg.risk === 'cost') once.cost = true;
    const to = /^\s*💬/.test(t) && phoneTarget();
    if (to) { const pr = pairOf(t.replace(/^\s*💬\s*/, '')); return textFromChoices(pr.en.replace(/^\s*💬\s*/, ''), to, pr.ko); }   // a text to send: it goes on the phone, not into the story
    // 💬 대화: a choice is a line of mine; it goes in as my message (English to the AI, the Korean shown on it)
    if (cfg().imp === 'talk') { const pr = pairOf(t); ui.asked = null; once.showKo = koView() && pr.ko ? pr.ko : ''; refreshPrompts(); sendText(pr.en); return; }
    once.choice = enOf(t); ui.asked = null;   // the English half goes to the AI
    if (cfg().choiceMsg) { refreshPrompts(); sendText(t); return; }
    once.hidden = true; refresh(); exec('/trigger');
}
// ---------- 🌐 translation, built in ----------
// A reply written in another language is put into Korean paragraph by paragraph (same count, so the bubbles still line
// up) and shown through SillyTavern's own display_text; the stored reply stays as the AI wrote it. One side call a reply.
// (while Blue Lemonade's own translator still runs on every reply, ours rests: one translation per reply)
const blTr = () => typeof globalThis.blueLemonadeGenerate === 'function' && ctx().extensionSettings?.['llm-translator-custom']?.auto_mode === 'ai';
const trOn = () => { const s = cfg(); return !!(s.on && s.tr && s.lang && s.lang !== 'Korean'); };   // ours runs whenever 🌐 is on: a reply someone else already put into Korean is left alone
// 📖 the glossary: one "Source = 한국어" per line
const glossOf = (t) => String(t ?? '').split('\n').map((l) => /^\s*(.+?)\s*(?:=>|→|=|:)\s*(.+?)\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]);
// Blue Lemonade's translator settings (its glossary and the player's own translation prompt) are taken over once; when
// Blue Lemonade is gone and it was translating every reply, our 🌐 is switched on in its place, once.
function trTakeOver() {
    const s = cfg(), t = ctx().extensionSettings?.['llm-translator-custom'];
    if (!s.trImported && t) {
        const card = ctx().characters?.[ctx().characterId]?.avatar;
        const g = (Array.isArray(t.glossary_entries) ? t.glossary_entries : []).filter((x) => x?.src && x?.dst && (!x.scope || x.scope === 'global' || x.scope === card));
        const seen = new Set(); s.trGloss = [...glossOf(s.trGloss), ...g.map((x) => [x.src, x.dst])].filter(([a]) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase())).map(([a, b]) => `${a} = ${b}`).join('\n');
        if (!s.trStyle && typeof t.llm_prompt_chat === 'string') s.trStyle = t.llm_prompt_chat.replace(/###\s*Output[\s\S]*$/i, '').replace(/Now,? translate the following:?\s*$/i, '').trim();
        s.trImported = 1; saveCfg();
    }
    if (!s.trMoved && typeof globalThis.blueLemonadeGenerate !== 'function') {
        s.trMoved = 1;
        if (t?.auto_mode === 'ai' && !s.tr) { s.tr = true; toast('🌐 블루레몬에이드가 하던 번역을 이제 첫사랑이 해요 (용어집 · 번역 지시도 옮겼어요)'); }
        saveCfg(); refresh();
    }
}
// 🆓 Google, free, through SillyTavern's own translate module: the glossary's terms are put into Korean before it reads the
// text (it leaves Hangul alone) and fixed again after; paragraphs go in batches and come back numbered like the AI's answer
let gMod = null;
async function gTr(paras, gloss) {
    gMod ??= await import('/scripts/extensions/translate/index.js');
    const terms = gloss.filter(([a]) => a.length > 1).sort((x, y) => y[0].length - x[0].length);
    const esc2 = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pre = (t) => terms.reduce((s, [a, b]) => s.replace(new RegExp(`(?<![\\w가-힣])${esc2(a)}(?![\\w])`, 'gi'), b), t);
    const out = [];
    for (let i = 0; i < paras.length;) {
        const part = []; let n = 0;
        while (i < paras.length && (part.length === 0 || n + paras[i].length < 4000)) { n += paras[i].length; part.push(paras[i++]); }
        const got = String(await gMod.translate(part.map(pre).join('\n\n'), 'ko', 'google') ?? '');
        if (!got.trim()) throw new Error('구글 번역이 비어 있어요');
        const ps = got.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
        (ps.length === part.length ? ps : [ps.join('\n\n')]).forEach((x) => out.push(pre(x)));
    }
    return out.length === paras.length ? out.map((x, k) => `[${k + 1}] ${x}`).join('\n\n') : out.join('\n\n');
}
const trBusy = new Set();
const lastStoryId = () => (ctx().chat ?? []).findLastIndex((x) => !x.is_user && !x.is_system);
async function translateMes(id, force = false, manual = false) {
    const c = ctx(), msg = c.chat?.[id]; if (!msg || msg.is_user || msg.is_system || !(manual ? cfg().on : trOn())) return;
    const src = String(msg.mes ?? ''), h = String(hashOf(src));
    if (!src.trim() || (!force && msg.extra?.fl_tr === h && (msg.extra.display_text || msg.extra.fl_ko))) return;
    if (!manual && !msg.extra?.fl_tr && /[가-힣]/.test(msg.extra?.display_text ?? '')) return;   // another translator already did it
    if ((src.match(/[가-힣]/g)?.length ?? 0) > src.length * 0.3) { if (manual) toast('🌐 이미 한국어예요'); return; }   // already Korean
    if (manual) toast('🌐 번역하는 중이에요');
    const key = `${c.getCurrentChatId?.()}|${id}`; if (trBusy.has(key)) return; trBusy.add(key); renderDock();
    try {
        const paras = src.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean), m = meta();
        const names = [...(m?.setup?.cast ?? []).map((x) => [x.name, koName(x.aka)]), [c.name1, koName(m?.userAka)]].filter(([, k]) => k).map(([n, k]) => `${n} = ${k}`).join(', ');
        const gloss = glossOf(cfg().trGloss).map(([a, b]) => `${a} = ${b}`).join(', '), style = String(cfg().trStyle ?? '').trim();
        const sys = `${style || `You translate a story from ${cfg().lang} into natural Korean, in the plain, brisk prose of a popular Korean web novel: past-tense narration, no translationese, and each speaker keeps their own way of talking (존댓말 or 반말 as each relationship calls for, kept the same throughout).`}\n\n[Format] Translate every numbered paragraph and answer with the same numbers, one "[n]" per paragraph: the same count, nothing merged, split, added or left out. Keep quotation marks, *asterisks* and line breaks inside a paragraph exactly where they are. ${names || gloss ? `Names and terms, always spelled so: ${[names, gloss].filter(Boolean).join(', ')}. ` : ''}No notes and no commentary: only the numbered Korean paragraphs.`;
        const res = cfg().trEngine === 'google' ? await gTr(paras, [...glossOf(cfg().trGloss), ...(m?.setup?.cast ?? []).map((x) => [x.name, koName(x.aka)]), [c.name1, koName(m?.userAka)]].filter(([a, b]) => a && b)) : String(await side(sys, paras.map((p, i) => `[${i + 1}] ${p}`).join('\n\n')) ?? '');
        const out = []; for (const mm of res.matchAll(/\[(\d+)\]\s*([\s\S]*?)(?=\n\s*\[\d+\]|$)/g)) out[Number(mm[1]) - 1] = mm[2].trim();
        const whole = out.length === paras.length && paras.every((_, i) => out[i]);
        const text = whole ? out.join('\n\n') : res.replace(/^\s*\[\d+\]\s*/gm, '').trim();
        if (!text || !/[가-힣]/.test(text) || c.chat?.[id] !== msg || String(msg.mes ?? '') !== src) return;   // nothing usable, or the reply changed meanwhile
        (msg.extra ??= {}).fl_tr = h; delete msg.extra.fl_ko; msg.extra.display_text = text;
        const info = msg.swipe_info?.[msg.swipe_id ?? 0]; if (info) { (info.extra ??= {}).display_text = text; info.extra.fl_tr = h; }
        c.updateMessageBlock?.(id, msg); saveChat();
    } catch (e) { toast(`🌐 번역을 못 했어요${e?.message ? ` (${String(e.message).slice(0, 80)})` : ''}. 메시지 ⋯의 🌐로 다시 해 보세요.`, 'warning'); } finally { trBusy.delete(key); refresh(); }
}
// 🌐 「번역」 in every message's ⋯ menu: the first tap translates, later taps switch between the original and the Korean
function trFlipAt(id) {
    const c = ctx(), msg = c.chat?.[id]; if (!msg || msg.is_system) return;
    if (msg.is_user) return toast('🌐 내 메시지는 번역하지 않아요');
    const e = (msg.extra ??= {});
    if (!e.display_text && !e.fl_ko) return translateMes(id, true, true);
    if (e.display_text) { e.fl_ko = e.display_text; delete e.display_text; } else { e.display_text = e.fl_ko; delete e.fl_ko; }
    c.updateMessageBlock?.(id, msg); saveChat(); refresh();
}
function trButton() {
    const add = (box) => { if (!box || box.querySelector('.fl-tr-btn')) return; const b = document.createElement('div'); b.className = 'mes_button fl-tr-btn fa-solid fa-language interactable'; b.title = '🌐 번역 (한 번 더 누르면 원문 ↔ 한국어)'; b.tabIndex = 0; box.prepend(b); };
    add(document.querySelector('#message_template .extraMesButtons'));
    document.querySelectorAll('#chat .mes .extraMesButtons').forEach(add);
}
document.addEventListener('click', (e) => { const b = e.target.closest?.('.fl-tr-btn'); if (!b) return; e.stopPropagation(); const id = Number(b.closest('.mes')?.getAttribute('mesid')); if (Number.isInteger(id)) trFlipAt(id); }, true);
// 🌐 under the newest reply: the original and the Korean, back and forth; ↻ translates it again
function trFlip(again = false) {
    const c = ctx(), id = lastStoryId(), msg = c.chat?.[id]; if (!msg) return;
    const e = (msg.extra ??= {});
    if (again || (!e.display_text && !e.fl_ko)) return translateMes(id, true);
    if (e.display_text) { e.fl_ko = e.display_text; delete e.display_text; } else { e.display_text = e.fl_ko; delete e.fl_ko; }
    c.updateMessageBlock?.(id, msg); saveChat(); refresh();
}
// a swipe back to a reply translated before shows its Korean again; an edited reply is translated anew
function trSync(id, edited = false) {
    const c = ctx(), msg = c.chat?.[id]; if (!trOn() || !msg || msg.is_user || msg.is_system) return;
    const h = String(hashOf(String(msg.mes ?? ''))), info = msg.swipe_info?.[msg.swipe_id ?? 0]?.extra;
    if (edited) { if (msg.extra?.fl_tr && msg.extra.fl_tr !== h) { delete msg.extra.display_text; delete msg.extra.fl_ko; translateMes(id); } return; }
    if (!msg.extra?.display_text && !msg.extra?.fl_ko && info?.display_text && info.fl_tr === h) { (msg.extra ??= {}).display_text = info.display_text; msg.extra.fl_tr = h; c.updateMessageBlock?.(id, msg); }
}
function sendText(t) {
    const ta = $('send_textarea'); if (!ta) return;
    ta.value = t; ta.dispatchEvent(new Event('input', { bubbles: true }));
    $('send_but')?.click();
}
async function askChoices() {
    const fl = lastFl();
    if (fl?.choices?.length) { ui.asked = fl.choices; return renderDock(); }
    ui.busy = true; renderDock();
    try {
        const to = phoneTarget(), th = to ? (meta()?.phone?.[to] ?? []).slice(-6).map((x) => `${x.me ? ctx().name1 : to}: ${lineOf(x)}`).join('\n') : '';
        const ask = choicePrompt(cfg().lang || 'Korean', to, { n: cfg().choiceN, tags: cfg().choiceTags, talk: cfg().imp === 'talk' }) + (th ? `\nTheir texts so far:\n${th}` : '');
        const res = cfg().aux
            ? await side('You suggest next moves for a roleplay. Answer with JSON only.', `${(ctx().chat ?? []).filter((x) => !x.is_system).slice(-6).map((x) => `${x.name}: ${x.mes}`).join('\n').slice(-4000)}\n\n${ctx().substituteParams(ask)}`)
            : await ctx().generateQuietPrompt({ quietPrompt: ask });
        const arr = jsonIn(res, '[', ']');
        ui.asked = (Array.isArray(arr) ? arr : []).slice(0, 5).map((x) => String(x).slice(0, 160)).filter(Boolean);
        if (!ui.asked.length) { ui.asked = null; toast('선택지를 못 받았어요. 한 번 더 눌러 주세요.'); }
    } catch (e) { ui.asked = null; toast('선택지를 못 받았어요.'); }
    ui.busy = false; renderDock();
}
// a move from the map or the bag is written where I write: 「직접 쓰기」 under the reply when SillyTavern's box is folded away
function draft(text) {
    ui.side = ''; refresh();
    const own = document.querySelector('#chat .fl-inline .fl-draft textarea') ?? document.querySelector('#chat .fl-inline form[data-act="own"] input');
    if (noInput() && own) { own.value = text; own.scrollIntoView?.({ block: 'center' }); own.focus(); return; }
    const ta = $('send_textarea'); if (!ta) return;
    ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus();
}
const goTo = (place) => draft(`${euro(place)} 간다.`);
const useItem = (name) => draft(`${eul(name)} 꺼내 쓴다.`);
// 🎲 one sheet for both: the button (a roll for the next action) and the story asking for a roll (continues at once)
const DICE = [[1, '대실패', '(x_x)'], [7, '실패', '(；′⌒`)'], [13, '애매', '(´･_･`)'], [19, '성공', '( •̀ ω •́ )✧'], [20, '대성공', '✧٩(ˊᗜˋ*)و']];
// the words follow the difficulty (⚙️ 주사위 난이도): easy reads a roll a few steps kinder, hard a few steps harsher; 1 and 20 stay 1 and 20
const diceWord = (n) => { const k = n <= 1 || n >= 20 ? n : Math.max(2, Math.min(19, n + ({ easy: 5, hard: -4 }[cfg().diceDc] ?? 0))); return DICE.find(([top]) => k <= top); };
function roll() {
    const n = 1 + Math.floor(Math.random() * 20), o = lastFl()?.open, asked = o?.type === 'dice' && !o.rolled;
    once.dice = n;
    if (asked) { o.rolled = n; once.roll = true; keep(); }
    renderDock(); dicePop(n, asked ? o.why : '');
    if (asked) setTimeout(() => { refreshPrompts(); exec('/trigger'); }, 1600);   // the story asked: it goes on by itself
}
// 📳 a phone notification sliding down from the top, like the real thing; a tap opens the phone where it belongs
function banner(a) {
    const host = $('fl-banners'); if (!host) return;
    if (a.kind === 'buzz') {   // 🔔 the world's small news: no one to answer, it just floats by
        const el = document.createElement('div'); el.className = 'fl-banner buzz';
        const m = String(a.msg).match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u);
        el.innerHTML = `<i>${esc(m ? m[1] : '🔔')}</i><span><small>소식 · 지금</small><em>${esc(m ? m[2] : a.msg)}</em></span>`;
        host.append(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 4800); return;
    }
    const el = document.createElement('button');
    el.className = 'fl-banner'; el.dataset.act = a.kind === 'app' ? 'bell' : 'reply'; el.dataset.k = a.from;
    el.innerHTML = `<i>${esc(a.icon)}</i><span><small>${esc(a.kind === 'app' ? a.app : a.kind === 'call' ? '전화' : a.app || '메시지')} · 지금</small><b>${esc(a.from || a.app)}</b><em>${esc(koView() && a.ko ? a.ko : a.msg)}</em></span>`;
    el.addEventListener('click', onClick);
    host.append(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 5200);
}

// a small pop above the hotbar: the die tumbles, lands, says what it means, and goes
let popTimer = null;
function dicePop(n, why) {
    const el = $('fl-roll'); if (!el) return;
    const [, word, face] = diceWord(n);
    clearTimeout(popTimer);
    el.hidden = false; el.className = 'rolling';
    requestAnimationFrame(() => placeAbove(el, 70));
    el.innerHTML = `<i>🎲</i><b>?</b><span>${why ? esc(why) : '굴리는 중'}</span>`;
    popTimer = setTimeout(() => {
        el.className = `landed${n === 20 ? ' crit' : n === 1 ? ' fumble' : ''}`;
        el.innerHTML = `<i>🎲</i><b>${n}</b><span><em>${word}</em> ${face}</span>`;
        popTimer = setTimeout(() => { el.hidden = true; }, 2400);
    }, 650);
}
async function addCast() {
    const m = meta(), s = cur(); if (!m?.setup || !s) return;
    const v = await ctx().Popup.show.input('➕ 인물 넣기', '이름을 적어 주세요. 성격은 AI가 이야기 속에서 알아서 잡아요.', '');
    const name = typeof v === 'string' ? v.trim().slice(0, 20) : '';
    if (!name || m.setup.cast.some((c) => c.name === name)) return;
    m.setup.cast.push({ name, emoji: '🙂', core: '', tie: '', likes: '', dislikes: '', routine: '', like: 10 });
    s.like[name] ??= 10; saveMeta(); keep(); refresh();
}
async function remake() {
    const m = meta(); if (!m) return;
    const ok = await ctx().Popup.show.confirm('설정집 다시 만들기', '수치 · 인물 · 장소를 새로 만들어요. 돈 · 가방 · 호감은 지금 값이 그대로 남아요.');
    if (!ok) return;
    m.setup = null; saveMeta();
    await ensureSetup(); refresh(); toast('새 설정집이 준비됐어요 (｡•̀ᴗ-)✧');
}
function buy(i) {
    const fl = lastFl(), s = cur(), it = fl?.open?.items?.[i];
    if (!s || !it) return;
    if (s.money < it.p) return toast('돈이 모자라요 (；′⌒`)');
    s.money -= it.p; addItem(s, it.n, 1); logMoney(s, -it.p, it.n);
    keep(); refresh(); renderSheet(); toast(`🎒 ${it.n} 샀어요`, 'success');
}
function takeLoot() {
    const fl = lastFl(), s = cur();
    if (!s || !fl?.open || ui.lootOpen) return;
    for (const it of fl.open.items) addItem(s, it.n, 1);
    ui.lootOpen = true; keep(); refresh(); renderSheet();
}
async function rewind(kind) {
    const c = ctx(), m = meta();
    if (kind === 'new') { closeSheet(); return exec('/newchat'); }
    const saves = (m?.saves ?? []).filter((x) => x.mesId < c.chat.length - 1);
    const sv = kind === 'day' ? saves.filter((x) => x.kind === 'day').at(-1) : saves.at(-1);
    if (!sv) return toast('돌아갈 곳이 아직 없어요.');
    const ok = await c.Popup.show.confirm('되돌리기', `「${esc(sv.label)}」 뒤의 대화를 지우고 거기서 다시 시작해요.`);
    if (!ok) return;
    await exec(`/cut ${sv.mesId + 1}-${c.chat.length - 1}`);
    const back = ctx().chat?.[sv.mesId];
    if (back && sv.state) { (back.extra ??= {}).fl = { after: structuredClone(sv.state), open: null, choices: [], seen: true }; saveChat(); }
    m.saves = m.saves.filter((x) => x.mesId <= sv.mesId); saveMeta();
    closeSheet(); refresh();
}

// ---------- the screen ----------
const THEMES = ['love', 'cozy', 'pixel', 'mobile', 'cai'];
// The SillyTavern theme that ships with the set (extras/themes)
const ST_THEME = '첫사랑';
const themeNow = () => (THEMES.includes(cfg().theme) ? cfg().theme : 'love');
// picking a First Love SillyTavern theme switches the look to match; the chip can still change it afterwards
// picking a look also puts SillyTavern on the 「첫사랑」 theme, whose colours follow the look
// and the other way round: picking 「첫사랑 생활」 (or 연애 · 픽셀 · 모바일) in SillyTavern's theme list sets the matching look
const ST_LOOKS = { '첫사랑 연애': 'love', '첫사랑 생활': 'cozy', '첫사랑 픽셀': 'pixel', '첫사랑 모바일': 'mobile', '첫사랑 cai': 'cai' };
function followStTheme(e) {
    const look = ST_LOOKS[e.target?.value]; if (!look || cfg().theme === look) return;
    cfg().theme = look; saveCfg(); refresh();
}
function useStTheme() {
    const sel = $('themes');
    if (!sel || sel.value === ST_THEME || ST_LOOKS[sel.value] === themeNow() || ![...sel.options].some((o) => o.value === ST_THEME)) return;
    sel.value = ST_THEME; sel.dispatchEvent(new Event('change', { bubbles: true }));
}
// «💎 3,000» for an emoji, «3,000원» for a word
const money = (n, c) => { const v = Number(n ?? 0).toLocaleString('ko-KR'), u = String(c ?? '💎'); return /\p{Extended_Pictographic}/u.test(u) ? `${esc(u)} ${v}` : /^[$€£¥₩₽₹¢]$/.test(u) ? `${esc(u)}${v}` : `${v}${esc(u)}`; };

function renderTop() {
    const top = $('fl-top'); if (!top) return;
    const s = cfg(), m = meta(), st = cur();
    top.hidden = !s.on || !hasChat() || (!m && oldChat()) || !!m?.phoneOnly;
    if (top.hidden) return;
    let left = '<span>✨ 첫 턴에 알아서 준비돼요</span>', gauges = '';
    if (st && m?.setup) {
        left = [clockText(st), st.loc ? `📍 ${esc(st.loc)}` : '', st.mood ? `🫧 ${esc(st.mood)}` : ''].filter(Boolean).map((x) => `<span>${x}</span>`).join('');
        const bars = m.setup.stats.map((d) => { const v = st.stats[d.name] ?? d.start, pc = Math.round(((v - d.min) / (d.max - d.min)) * 100); return `<span class="fl-g"><small>${esc(d.name)}</small><i class="fl-gbar"><b style="width:${pc}%"></b></i><em>${v}</em></span>`; }).join('');
        const here = new Set(st.here ?? []), cast = m.setup.cast.filter((c) => !c.off && (s.range === 'world' ? here.has(c.name) : c === m.setup.cast[0]));
        const people = cast.slice(0, 3).map((c) => `<span class="fl-g who">${esc(c.emoji)} ${esc(c.name)} <em>💗${st.like[c.name] ?? c.like}</em></span>`).join('');
        gauges = `<div class="fl-gauges">${bars}<span class="fl-g"><small>돈</small><em>${money(st.money, m.setup.currency)}</em></span>${people}</div>`;
    }
    // ⏳ flow time: the clock only moves by turns; ⏩ skips an hour, and can be called off while it runs
    const ff = once.ff ? '<button class="fl-ff on" data-act="ff-stop" title="빨리 감기 멈추기">⏹ 멈추기</button>' : '<button class="fl-ff" data-act="ff" title="한 시간 빨리 감기">⏩ 1시간</button>';
    const html = `<div class="fl-top-row"><div class="fl-top-l" data-act="status" title="눌러서 상태 보기">${left}</div>${(() => { const p = st?.plans?.[0]; return p ? `<div class="fl-top-r"><span class="fl-plan" data-act="plan" role="button" tabindex="0" title="정해진 시간 · 눌러서 지금으로 당기거나 지워요">⏰ ${p.day !== st.day ? '내일 ' : ''}${hhmm(p.min)} ${esc(p.who ? `${p.who} · ` : '')}${esc(p.what)}</span>${ui.planOpen ? '<button class="fl-plan-b" data-act="plan-now">지금 가기</button><button class="fl-plan-b" data-act="plan-del">지우기</button>' : ''}</div>` : ''; })()}</div>${gauges ? `<div data-act="status" title="눌러서 상태 보기">${gauges}</div>` : ''}`;
    if (top._flHtml !== html) {
        top._flHtml = html; top.innerHTML = html;
        if (st && m?.setup) {
            const clock = clockText(st);
            if (top._clock && top._clock !== clock) top.querySelector('.fl-top-l > span')?.classList.add('tick');
            if (top._money != null && top._money !== st.money) { const d = st.money - top._money, f = document.createElement('i'); f.className = `fl-float ${d > 0 ? 'up' : 'down'}`; f.textContent = `${d > 0 ? '+' : '−'}${money(Math.abs(d), m.setup.currency)}`; top.append(f); setTimeout(() => f.remove(), 1700); }
            top._clock = clock; top._money = st.money;
        }
    }
}
function renderDock() {
    const dock = $('fl-dock'); if (!dock) return;
    const s = cfg(), m = meta();
    dock.hidden = !s.on || !hasChat();
    if (dock.hidden) return;
    if (!m && oldChat()) { dock._flHtml = ''; dock.innerHTML = '<div class="fl-bar"><button class="fl-btn" data-act="start-phone"><i>📱</i><span>폰만 켜기</span></button><button class="fl-btn" data-act="start">🌸 이 챗에서 첫사랑 켜기</button></div>'; return; }
    if (m?.phoneOnly) { dock._flHtml = ''; dock.innerHTML = `<div class="fl-bar"><button class="fl-btn${ui.side === 'phone' ? ' on' : ''}" data-act="phone"><i>📱</i><span>폰</span>${unreadAll(m) ? '<b class="fl-dot"></b>' : ''}</button><button class="fl-btn" data-act="start">🌸 첫사랑 다 켜기</button></div>`; document.querySelectorAll('.fl-inline').forEach((x) => x.remove()); return; }
    const fl = lastFl(), list = ui.asked ?? (s.imp === 'full' ? fl?.choices : null) ?? (fl?.choices?.length ? fl.choices : null);
    // 💬 a text exchange is one card: their message, quick replies (the 💬 choices), one box to answer; the story's own choices stay below
    const to = phoneTarget(), items = (list ?? []).map((t, i) => ({ t, i, g: cfg().choiceTags === false ? { ...tagOf(t), how: '', risk: '' } : tagOf(t) })), texts = to ? items.filter((x) => /^\s*💬/.test(x.g.text)) : [], acts = items.filter((x) => !texts.includes(x));
    const theirs = to ? (fl?.text?.from === to ? (koView() && fl.text.ko) || fl.text.msg : (() => { const x = (meta()?.phone?.[to] ?? []).findLast((y) => !y.me && !y.kind); return x ? shown(x) : ''; })()) : '';
    const card = to ? `<div class="fl-tcard"><button class="fl-tcard-head" data-act="reply" data-k="${esc(to)}"><i>💬</i><span><b>${esc(to)}</b>${theirs ? esc(String(theirs).replace(/^📞\s*/, '')) : '<small>문자 중</small>'}</span><em>열기 ›</em></button>${texts.length ? `<div class="fl-quick">${texts.map((x) => `<button class="fl-qr" data-act="pick" data-i="${x.i}" title="${esc(enOf(x.g.text).replace(/^\s*💬\s*/, ''))}">${esc(koOf(x.g.text).replace(/^\s*💬\s*/, ''))}</button>`).join('')}</div>` : ''}<form class="fl-own text" data-act="own-text"><input placeholder="답장 보내기" autocomplete="off" aria-label="${esc(to)}에게 문자"><button aria-label="보내기">↑</button></form></div>` : '';
    // ✍️ one box for my turn, under the choices: what I write there goes in as my message
    const draft = '';
    const ownRow = '<form class="fl-own" data-act="own"><input placeholder="✏️ 직접 쓰기" autocomplete="off" aria-label="내 선택지 쓰기"><button aria-label="이걸로 하기">↑</button></form><button class="fl-choice world" data-act="world">🎲 세계에 맡긴다 (｡•̀ᴗ-)✧</button>';
    const story = acts.length ? `${acts.map((x, k) => `<button class="fl-choice" data-act="pick" data-i="${x.i}"><i class="fl-n">${HOW_ICON[x.g.how] ?? k + 1}</i><span class="fl-ct">${esc(koOf(x.g.text))}</span>${RISK_TAG[x.g.risk] ? `<em class="fl-risk ${x.g.risk}">${RISK_TAG[x.g.risk]}</em>` : ''}</button>`).join('')}${ownRow}` : noInput() && !ui.busy ? ownRow : '';
    const ev = m?.event?.state === 'ask' ? m.event : null;
    const evCard = ev ? `<div class="fl-event"><p class="fl-ev-head"><i>💌</i><span><small>${esc(ev.ko)} 이벤트</small><b>${esc(ev.who)}</b></span></p><p class="fl-ev-sub">어떻게 할까요?</p><div class="fl-ev-btns"><button data-act="ev" data-k="yes">💗 받아들인다</button><button data-act="ev" data-k="no">🙅 거절한다</button></div><form class="fl-own" data-act="own"><input placeholder="✏️ 다르게 반응하기" autocomplete="off" aria-label="직접 반응 쓰기"><button aria-label="이걸로 하기">↑</button></form></div>` : '';
    const note = fl?.inner && s.innerShow === 'note' ? `<details class="fl-paper"><summary>💌 ${esc(fl.inner.who)}의 쪽지 <small>몰래 펼쳐 보기</small></summary><p>${esc(fl.inner.t)}</p></details>` : '';
    const choices = m?.ooc ? `<div class="fl-choices"><div class="fl-wait">🗨️ OOC 중 · 이야기는 잠깐 멈춰 있어요</div><details class="fl-oocp"><summary>📚 프리셋</summary><div class="fl-chips">${OOC_PRESETS.map(([label], i) => `<button class="fl-chip" data-act="oocp" data-i="${i}">${label}</button>`).join('')}</div></details><form class="fl-own" data-act="own"><input placeholder="🗨️ AI에게 하고 싶은 말" autocomplete="off" aria-label="OOC로 말하기"><button aria-label="보내기">↑</button></form></div>`
        : ui.picked ? '<div class="fl-wait">이야기가 이어지는 중 ( •̀ ω •́ )✧</div>'
        : evCard ? `${note}${evCard}`
        : ui.busy && !list ? '<div class="fl-wait">고르는 중 ( •̀ ω •́ )✧</div>'
        : card || story ? `<div class="fl-choices">${card}${card && story && !ui.storyOpen ? `<button class="fl-choice fold" data-act="story-open">📖 이야기 선택지${acts.length ? ` ${acts.length}개` : ''} ▾</button>` : story}</div>` : '';
    if (!card) ui.storyOpen = false;   // 💬 while texting only the answer box shows; the story's choices wait folded
    const notes = [once.dice ? `🎲 ${once.dice} · ${once.roll ? '이어서 진행' : once.choice ? '모험 판정' : ui.picked ? '이번 행동 판정' : '다음 행동에 적용'}` : '', '', once.ff ? '⏩ 한 시간 빨리 감는 중' : ''].filter(Boolean).map((t) => `<button class="fl-note" data-act="clear">${t} ✕</button>`).join('');
    dock.dataset.list = JSON.stringify(list ?? []);
    const o = fl?.open, ICON = { shop: '🏪', loot: '🎁', dice: '🎲' }, NAME = { shop: '가게', loot: '상자', dice: '판정' };
    const back = o && o.type !== 'over' && !(o.type === 'dice' && o.rolled) ? `<button class="fl-pop" data-act="reopen">${ICON[o.type]} ${esc(o.type === 'dice' ? NAME.dice : o.name || NAME[o.type])}</button>` : '';
    placeInline(evCard || m?.ooc || ui.picked ? choices : `${note}${draft}${choices}`, fl);
    innerPop(fl);
    const oocChip = m?.ooc ? '<button class="fl-pop ooc" data-act="ooc">🗨️ OOC 중 · 끄기</button>' : '';
    const trChip = (() => { if (!trOn()) return ''; const id = lastStoryId(), e = ctx().chat?.[id]?.extra ?? {}; if (id < 0) return '';
        if (trBusy.has(`${ctx().getCurrentChatId?.()}|${id}`)) return '<span class="fl-note fl-tr">🌐 번역 중…</span>';
        return `<button class="fl-note fl-tr" data-act="tr-flip" title="원문 · 번역 바꿔 보기">🌐 ${e.display_text ? '원문' : '번역'}</button>${e.display_text ? '' : '<button class="fl-note fl-tr" data-act="tr-again" title="다시 번역">↻</button>'}`; })();
    const html = `${notes || back || oocChip || trChip ? `<div class="fl-notes">${oocChip}${back}${notes}${trChip}</div>` : ''}<div class="fl-bar">
<button class="fl-btn${ui.side === 'phone' ? ' on' : ''}" data-act="phone"><i>📱</i><span>폰</span>${unreadAll(m) ? '<b class="fl-dot"></b>' : ''}</button>
<button class="fl-btn${ui.sheet === 'status' ? ' on' : ''}" data-act="status"><i>💎</i><span>상태</span></button>
<button class="fl-btn${ui.sheet === 'dice' ? ' on' : ''}" data-act="dice"><i>🎲</i><span>주사위</span></button>
<button class="fl-btn${ui.asked ? ' on' : ''}" data-act="story"><i>✨</i><span>전개</span></button>
<button class="fl-btn${ui.sheet === 'direct' ? ' on' : ''}" data-act="direct"><i>🎬</i><span>지시</span>${notesNow().length ? `<b class="fl-count">${notesNow().length}</b>` : ''}</button>
<button class="fl-btn${ui.side === 'settings' ? ' on' : ''}" data-act="settings"><i>⚙️</i><span>설정</span></button></div>`;
    if (dock._flHtml !== html) { dock._flHtml = html; dock.innerHTML = html; }
}
// choices and an incoming text sit under the newest reply, in the flow of the chat (nothing covers the story)
function placeInline(choices, fl) {
    const chat = ctx().chat ?? [], id = chat.findLastIndex((x) => !x.is_system);
    const old = document.querySelectorAll('.fl-inline');
    if (id < 0 || chat[id].is_user) { old.forEach((x) => x.remove()); return; }
    const text = fl?.text && !phoneTarget() ? `<button class="fl-text" data-act="reply" data-k="${esc(fl.text.from)}"><i>${fl.text.msg.startsWith('📞') ? '📞' : '📱'}</i><span><b>${esc(fl.text.from)}</b>${esc((fl.text.ko || fl.text.msg).replace(/^📞\s*/, ''))}</span><em>답장</em></button>` : '';
    const html = text + choices, block = document.querySelector(`#chat .mes[mesid="${id}"] .mes_block`);
    if (old.length === 1 && old[0].parentElement === block && old[0].dataset.html === html) return;   // nothing changed: leave it (and its typing) alone
    const was = document.querySelector('.fl-inline .fl-draft textarea'), typed = was?.value ?? '', focused = was && document.activeElement === was;
    old.forEach((x) => x.remove());
    if (!html || !block) return;
    const box = document.createElement('div'); box.className = 'fl-inline'; box.dataset.html = html; box.innerHTML = html;
    box.addEventListener('click', onClick); box.addEventListener('submit', onSubmit);
    block.append(box);
    const ta = box.querySelector('.fl-draft textarea');
    if (ta) {
        const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 320)}px`; };
        ta.addEventListener('input', grow);
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); ta.form.requestSubmit(); } });   // Enter sends, Shift+Enter is a new line (on a phone the send button does it)
        if (typed) { ta.value = typed; grow(); } if (focused) ta.focus();
    }
}
function sheetHtml() {
    const s = cfg(), m = meta(), st = cur(), fl = lastFl(), o = fl?.open;
    if (ui.sheet === 'direct') {
        const list = (m?.notes ?? []).map((n, i) => `<div class="fl-note-row"><span class="fl-tag">${NOTE_MODES.find(([k]) => k === n.mode)?.[1] ?? ''}</span><span>${esc(n.t)}</span><button class="fl-x" data-act="note-del" data-i="${i}" aria-label="지시 지우기">✕</button></div>`).join('');
        const on = new Set(m?.quick ?? []);
        return `<h3>🎬 지시</h3><p class="fl-desc">채팅에 안 남고 AI에게만 몰래 가요.</p>
<button class="fl-ooc${m?.ooc ? ' on' : ''}" data-act="ooc"><i>🗨️</i><span><b>OOC ${m?.ooc ? '켜짐' : '꺼짐'}</b><small>${m?.ooc ? '이야기 밖에서 AI와 얘기하는 중 · 끄면 이 대화가 별지로 옮겨져요' : '켜면 이야기를 멈추고 AI와 이야기 밖에서 얘기해요'}</small></span><em class="fl-sw"></em></button>
${(() => { const l = m?.cast2 ?? [], st = { '': '', ban: '🚫 ', only: '⭐ ' }; return `<p class="fl-label">👥 등장인물 · 누를 때마다 기본 → 🚫 금지 → ⭐ 이 사람만</p>${l.length ? `<div class="fl-chips">${l.map((x, i) => `<span class="fl-chip fl-preset fl-cast${x.v ? ` ${x.v}` : ''}"><button data-act="cast-ctl" data-i="${i}" title="${x.v === 'ban' ? '등장 금지' : x.v === 'only' ? '이 사람만 (혼자 또는 모브들과)' : '기본'}">${st[x.v ?? '']}${esc(x.n)}</button><button class="fl-x" data-act="cast-del" data-i="${i}" aria-label="빼기">✕</button></span>`).join('')}</div>` : ''}<form class="fl-direct" data-act="cast-add"><input class="fl-in" placeholder="이름 추가 (내 캐릭터도 돼요)" autocomplete="off" aria-label="등장인물 이름"><button class="fl-main sm">추가</button></form>`; })()}
<form class="fl-direct" data-act="note-add"><input id="fl-note-in" class="fl-in" placeholder="예: 서하가 오늘은 먼저 사과하게" autocomplete="off" aria-label="지시 입력"><button class="fl-main sm">걸기</button></form>
<div class="fl-seg">${NOTE_MODES.map(([k, label]) => `<button class="${ui.noteMode === k ? 'on' : ''}" data-act="note-mode" data-k="${k}">${label}</button>`).join('')}</div>
${list ? `<div class="fl-notes-list">${list}</div>` : ''}
<details class="fl-anote"${m?.anote?.t ? ' open' : ''}><summary>📌 고정 작가노트${m?.anote?.t ? ' <b>켜짐</b>' : ''}</summary><textarea class="fl-in" data-anote rows="4" placeholder="지울 때까지 매 답마다 들어가요. 예: 로우는 절대 먼저 사과하지 않는다 · 비 오는 장면은 짧게">${esc(m?.anote?.t ?? '')}</textarea></details>
<p class="fl-label">💾 지시 프리셋 · 누르면 지금 지시가 그걸로 바뀌어요</p><div class="fl-chips">${(cfg().dirPresets ?? []).map((x, i) => `<span class="fl-chip fl-preset"><button data-act="dp-use" data-i="${i}" title="계속 지시 ${x.notes?.length ?? 0}개 · 분위기 ${x.quick?.length ?? 0}개${x.anote ? ' · 작가노트' : ''}">${esc(x.name)}</button><button class="fl-x" data-act="dp-del" data-i="${i}" aria-label="프리셋 지우기">✕</button></span>`).join('')}<button class="fl-chip" data-act="dp-save">＋ 지금 지시 저장</button></div>
${(() => { const n = on.size + (m?.pov ? 1 : 0) + (m?.reach ? 1 : 0); return `<button class="fl-more${ui.dirMore ? ' open' : ''}" data-act="dir-more">✨ 분위기 · 시점 더 보기${n ? ` <b>${n}개 켜짐</b>` : ''}<i>${ui.dirMore ? '▴' : '▾'}</i></button>`; })()}
${ui.dirMore ? `<p class="fl-label">묶음</p>
<div class="fl-chips">${DIR_SETS.map(([k, label, keys]) => `<button class="fl-chip${keys.length === on.size && keys.every((x) => on.has(x)) ? ' on' : ''}" data-act="dir-set" data-k="${k}">${label}</button>`).join('')}</div>
<p class="fl-label">시점</p><div class="fl-seg">${DIR_POV.map(([k, label]) => `<button class="${(m?.pov ?? '') === k ? 'on' : ''}" data-act="dir-pov" data-k="${k}">${label}</button>`).join('')}</div>
<p class="fl-label">어디까지 쓸지</p><div class="fl-seg">${DIR_REACH.map(([k, label]) => `<button class="${(m?.reach ?? '') === k ? 'on' : ''}" data-act="dir-reach" data-k="${k}">${label}</button>`).join('')}</div>
<p class="fl-label">분위기 · 누르면 켜지고 계속 가요</p>
<div class="fl-chips">${QUICK_NOTES.map(([k, label]) => `<button class="fl-chip${on.has(k) ? ' on' : ''}" data-act="quick" data-k="${k}">${label}</button>`).join('')}</div>
<p class="fl-label">버릇 막기 · 나오면 다음 답에서만 말려요</p>
<div class="fl-chips">${(() => { const off = new Set(m?.habitsOff ?? []), hit = new Set(habitsSlipped().map(([k]) => k)); return HABITS.map(([k, label]) => `<button class="fl-chip${off.has(k) ? '' : ' on'}${hit.has(k) ? ' hit' : ''}" data-act="habit" data-k="${k}" title="${hit.has(k) ? '방금 답에 나왔어요' : ''}">${label}</button>`).join(''); })()}</div>` : ''}`;
    }
    if (ui.sheet === 'status') {
        if (!st || !m?.setup) return '<h3>💎 상태</h3><p class="fl-dim">첫 턴이 지나면 알아서 채워져요.</p>';
        const bars = m.setup.stats.map((d) => { const v = st.stats[d.name] ?? d.start, p = Math.max(0, Math.min(100, Math.round(((v - d.min) / (d.max - d.min)) * 100))); return `<div class="fl-sbar${statEdge(d, v) ? ' low' : ''}"><span>${esc(d.name)}</span><b>${v}<small>/${d.max}</small></b><i><s style="width:${p}%"></s></i></div>`; }).join('');
        const people = [...new Set((s.range === 'world' ? st.here ?? [] : [m.setup.cast[0]?.name]).filter(Boolean))].map((n) => { const c = m.setup.cast.find((x) => x.name === n), v = st.like[n] ?? c?.like ?? 10; return `<div class="fl-sperson"><i>${esc(c?.emoji ?? '🙂')}</i><span><b>${esc(n)}</b><em class="fl-sheart"><s style="width:${Math.max(3, v)}%"></s></em></span><small>${stageOf(v, st.bond?.[n]?.tie, isPlatonic(st.bond?.[n], c?.tie)).ko.split(' ')[0]} ${v}</small></div>`; }).join('');
        const bag = st.bag.slice(0, 8).map((x) => `<span>${esc(x.n)}${x.c > 1 ? ` <small>×${x.c}</small>` : ''}</span>`).join('');
        return `<div class="fl-scard"><div class="fl-shead"><b>${st.day}<small>일차</small></b><strong>${hhmm(st.min)}</strong><span>${st.loc ? `📍 ${esc(st.loc)}` : ''}${st.mood ? `<em>🫧 ${esc(st.mood)}</em>` : ''}</span></div>
<div class="fl-sbars">${bars}</div>
<div class="fl-stiles"><div><small>👛 돈</small><b>${money(st.money, m.setup.currency)}</b></div><div><small>👕 옷</small><b>${esc(st.wear || '평소 차림')}</b></div></div>
<p class="fl-label">🎒 가방</p><div class="fl-sbag">${bag || '<span class="fl-dim">비었어요</span>'}${st.bag.length > 8 ? `<span>외 ${st.bag.length - 8}</span>` : ''}</div>
${people ? `<p class="fl-label">💞 같이 있는 사람</p>${people}` : ''}</div>`;
    }
    if (ui.sheet === 'shop' && o) return `<h3>🏪 ${esc(o.name || '가게')}</h3><p class="fl-dim">👛 ${money(st?.money, m?.setup?.currency)}</p>${o.items.map((it, i) => { const have = st?.bag?.find((x) => x.n === it.n)?.c ?? 0, poor = (st?.money ?? 0) < it.p; return `<button class="fl-item${poor ? ' poor' : ''}" data-act="buy" data-i="${i}"><span>${esc(it.n)}${have ? `<small> · 가방에 ${have}개</small>` : ''}</span><span>${poor ? '돈 부족' : money(it.p, m?.setup?.currency)}</span></button>`; }).join('')}<button class="fl-plain" data-act="close">그냥 나가기</button>`;
    if (ui.sheet === 'loot' && o) return ui.lootOpen
        ? `<h3>🎁 ${esc(o.name || '상자')}</h3>${o.items.map((it) => `<p>✨ ${esc(it.n)}</p>`).join('') || '<p>비어 있다 (´･_･`)</p>'}<p class="fl-dim">🎒 가방에 넣었어요</p><button class="fl-plain" data-act="close">닫기</button>`
        : `<h3>🎁 ${esc(o.name || '상자')}</h3><div class="fl-big">📦</div><p>뭔가 들어 있다 ( •̀ ω •́ )✧</p><button class="fl-main" data-act="loot">열기</button>`;
    if (ui.sheet === 'dice') {
        const ask = o?.type === 'dice' && !o.rolled ? o : null, n = once.dice;
        const auto = `<button class="fl-chip${s.diceAuto ? ' on' : ''}" data-act="dice-auto">🔁 매 턴 자동으로 굴리기</button>`;
        if (!n) return `<h3>🎲 주사위</h3>${ask?.why ? `<p>${esc(ask.why)}</p>` : `<p class="fl-dim">${s.diceAuto ? '턴마다 알아서 굴려요. 지금 굴리면 다음 행동에 써요.' : '다음 행동의 결과가 이걸로 정해져요.'}</p>`}<div class="fl-big">🎲</div><button class="fl-main" data-act="roll">굴리기</button><div class="fl-chips fl-center-row">${auto}</div>`;
        const [, word, face] = diceWord(n);
        return `<h3>🎲 주사위</h3><div class="fl-big">${n}</div><p class="fl-center"><b>${word}</b> ${face}</p>${once.roll ? '<button class="fl-main" data-act="go-on">이어서 →</button>' : '<p class="fl-dim fl-center">다음 행동에 적용돼요</p><button class="fl-plain" data-act="close">확인</button>'}`;
    }
    if (ui.sheet === 'over') {   // each way back says where it lands; one that has nowhere to go is not offered
        const n = ctx().chat?.length ?? 0, saves = (m?.saves ?? []).filter((x) => x.mesId < n - 1), last = saves.at(-1), morning = saves.filter((x) => x.kind === 'day').at(-1);
        return `<div class="fl-over"><div class="fl-big">💀</div><h3>GAME OVER</h3><p>${esc(o?.why || '')} (x_x)</p>${last ? `<button class="fl-item" data-act="rewind" data-k="save">⏪ 마지막 저장부터<small> · ${esc(last.label)}</small></button>` : ''}${morning ? `<button class="fl-item" data-act="rewind" data-k="day">🌅 오늘 아침부터<small> · ${esc(morning.label)}</small></button>` : ''}<button class="fl-item" data-act="rewind" data-k="new">🆕 새 챗으로 처음부터</button></div>`;
    }
    return '';
}
function renderSheet() {
    const el = $('fl-sheet'); if (!el) return;
    const html = ui.sheet ? sheetHtml() : '';
    el.hidden = !html; el.className = `${ui.sheet === 'over' ? 'dark ' : ''}fl-panel`;
    const ni = $('fl-note-in'), typed = ni?.value ?? '', focused = document.activeElement === ni;   // a half-written direction survives
    el.innerHTML = html ? `<button class="fl-x" data-act="close" aria-label="닫기">✕</button>${html}` : '';
    const back = $('fl-note-in'); if (back && typed) { back.value = typed; if (focused) back.focus(); }
    if (html) placeAbove(el, 10);
}
// sit just above the hotbar, whatever its height, never above the HUD line (measured from the top: see #fl-phone in style.css)
function placeAbove(el, gap) {
    const dock = $('fl-dock'), limit = Math.max(8, ($('fl-top')?.getBoundingClientRect().bottom ?? 0) + 8);
    const floor = dock && !dock.hidden ? dock.getBoundingClientRect().top - gap : innerHeight - 160;
    el.style.maxHeight = `${Math.max(160, floor - limit)}px`;
    el.style.top = `${Math.max(limit, floor - el.offsetHeight)}px`;
}
const openSheet = (name) => { ui.sheet = ui.sheet === name ? '' : name; renderSheet(); renderDock(); };
const closeSheet = () => { ui.sheet = ''; renderSheet(); renderDock(); };


// ---------- 🎬 directions: words to the AI that never show in the chat ----------
const NOTE_MODES = [['once', '다음 답만'], ['scene', '이 장면 동안'], ['always', '계속']];
const QUICK_NOTES = [
    ['talk', '💬 대사 많이', 'Lean on dialogue: more spoken lines and quick exchanges, less narration.'],
    ['senses', '🌫️ 묘사 풍부', 'Give the scene more texture: sounds, smells, light, small physical details.'],
    ['inner', '💭 속마음', "Let the other characters' unspoken thoughts show through small tells and asides."],
    ['sweet', '🍬 달달하게', 'Warm the mood: tender, flustered, affectionate beats where it fits the characters.'],
    ['tension', '🔥 갈등 키우기', 'Raise the friction: disagreements, stakes and pressure between people.'],
    ['funny', '😂 웃기게', 'Bring out the comedy: timing, banter, wit and the absurdity of the situation itself, not slapstick or anyone acting dumb.'],
    ['slow', '🐢 천천히', 'Slow down: stay in this moment and do not move the plot forward much.'],
    ['twist', '🌀 반전', 'Introduce one surprising but believable turn in this reply.'],
    ['logic', '🧩 개연성', 'Keep it plausible: things happen for reasons, motives hold together, no lucky coincidences.'],
    ['npc', '👥 조연 활약', 'Side characters want things of their own and act on them; they are not scenery.'],
    ['world', '🌍 세계가 반응', 'The world answers what happened: places, crowds, rumours and consequences move.'],
    ['voice', '🗣 말투 살리기', 'Each person sounds like themselves: their own words, rhythm and habits of speech.'],
    ['literary', '📖 문학처럼', 'Write like literary fiction: plain exact words, room for the moments that matter, feelings left under the surface.'],
    ['fast', '⏱ 빠른 전개', 'Keep it moving: less description, more happening.'],
    ['hook', '🎣 다음이 궁금하게', 'End the reply on something that makes the next one wanted.'],
    ['memory', '🧠 지난 일 기억', 'People remember what happened before and bring it up.'],
    ['breath', '🕊 쉬어 가기', 'Leave room for a quiet, ordinary moment between the big ones.'],
    ['foreshadow', '📜 복선', 'Plant a small hint that can pay off later.'],
];
// one tap sets a few of the above together
const DIR_SETS = [['plain', '기본', []], ['talkie', '대화극', ['talk', 'voice', 'memory']], ['movie', '영화처럼', ['fast', 'senses', 'hook', 'twist']], ['novel', '소설처럼', ['literary', 'inner', 'breath', 'foreshadow']], ['drama', '드라마', ['tension', 'sweet', 'hook', 'npc']]];
const DIR_POV = [['', '알아서', ''], ['first', '1인칭', 'Write in first person, as the main other character in the scene.'], ['third', '3인칭', 'Write in close third person, staying with one character at a time.'], ['omni', '전지적', "Write in third person that can move between characters and show each one's thoughts."]];
const DIR_REACH = [['', '알아서', ''], ['upto', '내 입력까지', "Write only as far as the user's message goes, then stop: do not decide what {{user}} does next."], ['beyond', '더 이어서', "After what the user's message covers, carry the story a little further on its own."]];
// habits the AI slips into: looked for in the last reply (by code, no call), warned about only in the next one
const HABITS = [
    ['kiddo', '🍼 유아화', /어리둥절|고개를 갸웃|눈을 (?:동그랗게|깜빡)|헤헤|bewildered|tilt(?:ed|s) (?:her|his|their) head/i, "Do not make {{user}} childish, dim or helpless in ways the user never wrote."],
    ['mine', '🔗 소유 선언', /넌 내 (?:거|것)|내 여자|내 남자|you'?re mine/i, 'No possessive lines such as "you\'re mine".'],
    ['instead', '↔️ A 대신 B', /instead of|rather than|하는 대신|말하는 대신/i, 'Do not describe what someone does by what they did not do ("instead of X, Y"); just say what they do.'],
    ['notbut', '🔁 X가 아니라 Y', /아니었다[.\s]+[^.\n]{0,40}(?:였다|이었다)|\bit wasn'?t\b[^.\n]{0,40}\.\s*it was\b/i, 'Avoid the "It wasn\'t X. It was Y." reveal; state the thing itself.'],
    ['breath', '😮‍💨 숨 클리셰', /참았던 숨|숨을 (?:참|내쉬|멈추)|let out a breath|breath (?:she|he|they|i) didn'?t know/i, 'No breath clichés (a breath someone did not know they held, letting out a breath).'],
    ['dots', '… 말줄임표', (t) => (t.match(/…|\.\.\./g) ?? []).length >= 6, 'Two ellipses at most in a reply.'],
];
function habitsSlipped() {
    const m = meta(), off = new Set(m?.habitsOff ?? []), ch = ctx().chat ?? [], last = untag(ch.findLast((x) => !x.is_user && !x.is_system)?.mes);
    if (!last) return [];
    return HABITS.filter(([k, , test]) => !off.has(k) && (typeof test === 'function' ? test(last) : test.test(last)));
}
// 🤫 what happened where someone was not: told to the AI for the people here now (world range; nothing else is kept)
function unknownLines() {
    const s = cfg(), m = meta(), st = cur(); if (s.range !== 'world' || !st || !m?.seen?.length) return [];
    const now = (st.here ?? []).filter(Boolean), out = [], n = (ctx().chat ?? []).length;
    for (const p of now) {
        const lp = p.toLowerCase(), miss = m.seen.filter((e) => e.mes < n && !e.here.includes(p) && !e.t.toLowerCase().includes(lp)).slice(-3).map((e) => e.t);
        if (miss.length) out.push(`${p} does not know: ${miss.join('; ')}`);
    }
    return out.slice(0, 6);
}
// 🔁 wording the last replies keep reusing: from the newest reply, runs of 3 to 6 words that an earlier one already had
// (Korean compared without spaces, since its endings glue on), kept when they end like a verb — a name alone is no habit
const VERB_END = /(었다|았다|였다|했다|렸다|졌다|웠다|냈다|었고|았고|하며|면서|듯이|처럼|ed|ing)$/;
const PLAIN_KO = /(고있었다|것이었다|수없었다|수있었다|지않았다|이었다|였다)$/;
function repeatsIn(texts) {
    const [now, ...before] = texts.slice().reverse(); if (!now || !before.length) return [];
    const flat = (t) => String(t).toLowerCase().replace(/["“”'‘’*_()[\]…—\-.,!?]/g, '').replace(/\s+/g, '');
    const olds = before.map(flat), out = [];
    for (const sen of String(now).split(/[.!?…\n]+/)) {
        const w = sen.replace(/["“”'‘’*_()[\]…—]/g, ' ').split(/\s+/).filter(Boolean);
        for (let i = 0; i < w.length && out.length < 3; i++) {
            let best = '';
            for (let n = 3; n <= 6 && i + n <= w.length; n++) { const p = w.slice(i, i + n).join(' '), f = flat(p); if (f.length >= 8 && VERB_END.test(f) && !PLAIN_KO.test(f) && olds.some((o) => o.includes(f))) best = p; }
            if (best && !out.some((o) => o.includes(best) || best.includes(o))) { out.push(best); i += best.split(' ').length - 1; }
        }
    }
    return out;
}
// lines the code adds by itself, only while the situation lasts (no call, nothing on screen, not counted as directions)
// (narrow on purpose: an English story is full of «again» and «didn't» that are no asking and no refusal)
const ASK_AGAIN = /\bplease\b|come on\b|just (?:this )?once|one more time|ask(?:ed|ing)? again|why not\?|제발|부탁|한 ?번만|딱 한 번|다시 한 ?번|한 번 더|왜 안 ?돼|그러지 말고|조르|졸라/i;
const SAID_NO = /\bno[.!,]|\bnot happening\b|\bi won'?t\b|\bforget it\b|\brefus(?:ed|es|e)\b|\bdeclin(?:ed|es|e)\b|shook (?:his|her|their) head|안 돼|안돼|싫어|싫다|거절|못 해 ?줘|못해 ?줘|고개를 저|그럴 수 없/i;
// the speaker marks ([[Name|feeling]]) are not wording: every reply has them, so they are taken out before looking for repeats
const untag = (t) => String(t ?? '').replace(/\[\[[^\]\n]{1,44}\]\]\s*/g, '');
function autoLines() {
    const ch = (ctx().chat ?? []).filter((x) => !x.is_system), ai = ch.filter((x) => !x.is_user).slice(-3).map((x) => untag(x.mes)), out = [];
    out.push(...habitsSlipped().map(([, , , en]) => `The last reply slipped into a habit; not in this one: ${en}`));
    const rep = repeatsIn(ai);
    if (rep.length) out.push(`The last replies keep reusing the same wording (${rep.map((p) => `"${p}"`).join(', ')}): say it another way or leave it out this time.`);
    const head = (t) => String(t).trim().split(/[.!?…\n]/)[0].split(/\s+/).slice(0, 2).join(' ');
    if (ai.length >= 3 && head(ai[0]).length >= 4 && ai.every((t) => head(t) === head(ai[0]))) out.push('The last replies all opened the same way; open this one differently.');
    const ask = once.choice || (ch.at(-1)?.is_user ? String(ch.at(-1).mes ?? '') : ''), prev = ai.at(-1) ?? '';
    if (ask && ASK_AGAIN.test(ask) && SAID_NO.test(prev.slice(-900))) out.push("Someone refused in the last reply and had reasons. Being asked again is not a new reason: unless the user's turn brings something that would truly change their mind, the refusal still stands at the end of this reply; if it does, they give only part of the way, on their own terms.");
    return out;
}
// 👥 who may be in the story: names I add myself (my own character too), each 기본 / 🚫 금지 / ⭐ 이 사람만; kept for this chat
const castCtl = (m) => (m?.cast2 ?? []).filter((x) => x.v).map((x) => [x.n, x.v]);
const isMeName = (n, m) => { const c = ctx(); return n === c.name1 || (m?.userAka ?? []).includes(n); };
function castNotes(m) {
    const ctl = castCtl(m), who = (n) => (isMeName(n, m) ? '{{user}}' : n);
    const ban = ctl.filter(([, v]) => v === 'ban').map(([n]) => n), only = ctl.filter(([, v]) => v === 'only').map(([n]) => n), out = [];
    const meOut = ban.some((n) => isMeName(n, m)) || (only.length && !only.some((n) => isMeName(n, m)));
    if (only.length) out.push(`Only ${only.map(who).join(' and ')} appear${only.length === 1 ? 's' : ''} in this reply. Anyone else is at most an unnamed passer-by, staff member or stranger (a mob) who exchanges a few words; no other named person shows up, calls, texts or is met.`);
    const others = ban.filter((n) => !isMeName(n, m));
    if (others.length) out.push(`${others.join(', ')} ${others.length === 1 ? 'does' : 'do'} not appear in this reply at all: not in person, not by phone, call or text, and nobody runs into them. Others may mention them in passing.`);
    if (meOut) out.push("{{user}} is not in this reply: it follows the other people on their own, in their own day, while {{user}} is elsewhere (they may think of or talk about {{user}}). Treat the user's latest message as a director's note for this, not as {{user}} acting, and write nothing {{user}} does or says.");
    return out;
}
// 💾 지시 프리셋: the lasting part of the 지시 (계속 notes, 분위기 chips, 시점, 어디까지, the pinned note) kept by name for every chat
async function dirSave() {
    const m = meta(true); if (!m) return;
    const name = String(await ctx().Popup.show.input('💾 지시 프리셋', '이름을 붙여 주세요. 계속 지시 · 분위기 · 시점 · 작가노트가 같이 저장돼요.', '') ?? '').trim().slice(0, 20); if (!name) return;
    const x = { name, notes: (m.notes ?? []).filter((n) => n.mode === 'always').map((n) => ({ t: n.t, ...(n.en ? { en: n.en } : {}) })), quick: [...(m.quick ?? [])], pov: m.pov ?? '', reach: m.reach ?? '', ...(m.anote?.t ? { anote: { ...m.anote } } : {}) };
    const s = cfg(); s.dirPresets = [...(s.dirPresets ?? []).filter((p) => p.name !== name), x].slice(-12); saveCfg(); toast(`💾 「${name}」 저장했어요`); refresh();
}
function dirUse(i) {
    const m = meta(true), x = cfg().dirPresets?.[i]; if (!m || !x) return;
    m.notes = [...(m.notes ?? []).filter((n) => n.mode !== 'always'), ...(x.notes ?? []).map((n) => ({ ...n, mode: 'always', loc: cur()?.loc ?? '' }))].slice(-12);
    m.quick = [...(x.quick ?? [])]; m.pov = x.pov ?? ''; m.reach = x.reach ?? ''; if (x.anote?.t) m.anote = { ...x.anote }; else delete m.anote;
    saveMeta(); refreshPrompts(); refresh(); noteEn(); toast(`💾 「${x.name}」 지시로 바꿨어요`);
}
function notesNow() {
    const m = meta(); if (!m) return [];
    const q = new Set(m.quick ?? []);
    const pov = DIR_POV.find(([k]) => k && k === m.pov)?.[2], reach = DIR_REACH.find(([k]) => k && k === m.reach)?.[2];
    const an = String(m.anote?.en || m.anote?.t || '').trim();
    return [...(an ? [`Author's note, pinned by the user for every reply: ${an}`] : []), ...castNotes(m), ...[pov, reach].filter(Boolean), ...QUICK_NOTES.filter(([k]) => q.has(k)).map(([, , en]) => en), ...(m.notes ?? []).map((n) => n.en || n.t)];
}
// 🎬 a note written in Korean goes to the AI in English: translated once when it is set (and once for older ones), shown as written
const noteBusy = new Set();
function noteEn() {
    const m = meta(); if (!m) return;
    for (const n of [...(m.notes ?? []), ...(m.anote?.t ? [m.anote] : [])]) {
        if (n.en || !/[가-힣]/.test(n.t ?? '') || noteBusy.has(n.t)) continue;
        noteBusy.add(n.t);
        side('You translate a director\'s note for a roleplay into short, plain English. Keep its meaning and force exactly; add nothing. Answer with the English only.', n.t)
            .then((r) => { const en = String(r ?? '').trim().replace(/^["'“]+|["'”]+$/g, '').slice(0, n === m.anote ? 1500 : 240); if (en && !/[가-힣]/.test(en)) { n.en = en; saveMeta(); } })
            .catch(() => { /* stays as written */ }).finally(() => noteBusy.delete(n.t));
    }
}

// ---------- ⚙️ settings: one page beside the chat, every option in sight, a line on what the choice does ----------
const OPT = {
    range: [['one', '🎭 한 명', 'AI가 캐릭터 한 명만 맡아요.'], ['world', '🌍 세계', 'AI가 세계 전체와 여러 인물을 맡아요. 단체챗 없이도 여럿이 나와요.']],
    imp: [['none', '없음', '내 캐릭터는 전부 내가 써요.'], ['light', '살짝', '내가 한 행동을 이어받는 동작만 AI가 써요. 대사 · 속마음은 안 써요.'], ['full', '전부', 'AI가 내 캐릭터까지 다 써요(풀사칭 소설).'], ['talk', '💬 대화', '나 한 마디 · 상대 한 마디씩 주고받아요. 선택지는 내가 할 말이고, 고르거나 직접 쓰면 내 메시지로 올라가요.']],
    len: [['match', '맞춤', '내가 쓴 길이에 맞춰요.'], ['short', '짧게', '1~2문단'], ['mid', '보통', '3~4문단'], ['long', '길게', '6~8문단']],
    voice: [['', '속마음', '인물 머릿속 목소리로, 소설처럼 맛있게 써요.'], ['plain', '담백', '대사와 장면 위주로 담백하게 써요.']],
    pace: [['slow', '느긋', '한 장면에 오래 머물러요. 장소 · 시간 이동은 내가 정해요.'], ['mid', '보통', '장면이 살아 있는 동안은 그 장면에 있어요.'], ['fast', '빠름', 'AI가 장면을 끊고 다음으로 넘어가기도 해요.']],
    genre: [['', '자유', '카드에 맞춰요.'], ['romance', '💗 로맨스', ''], ['slice of life', '☕ 일상', ''], ['comedy', '😂 코미디', ''], ['fantasy adventure', '🗡️ 판타지', ''], ['mystery', '🔍 미스터리', ''], ['horror', '👻 호러', '']],
    lang: [['Korean', '한국어', ''], ['English', 'English', ''], ['Japanese', '日本語', '']],
    msgLang: [['', '🇰🇷 한국어로', '영어로 온 문자도 한국어로 보여요. AI에는 원문이 가요.'], ['orig', '원문', '온 그대로 보여요.']],
    time: [['free', '자유', 'AI가 장면에 맞게 시간을 넘겨요.'], ['flow', '⏳ 흐름', '턴마다 정해진 만큼만 흘러요. 건너뛰기 없이 ⏩ 빨리 감기만 돼요.']],
    step: [[10, '10분', ''], [30, '30분', ''], [60, '1시간', '']],
    choiceWhen: [['every', '매 답', '사칭이 뭐든 매 답 밑에 와요.'], ['fork', '갈림길만', '고를 만한 순간에만 와요.'], ['off', '끔', '사칭이 뭐든 선택지가 안 와요. 답 밑에 「직접 쓰기」만 남아요. ✨ 전개로 따로 받을 수는 있어요.']],
    trEngine: [['ai', '🤖 AI', '보조 연결로 번역해요. 번역 지시(문체)가 먹혀요. 답마다 호출 한 번.'], ['google', '🆓 구글 무료', 'AI 호출 없이 구글 번역으로 옮겨요. 용어집과 인물 이름은 그대로 적용돼요.']],
    charsMin: [[false, '안팎', '그 길이쯤으로 써요.'], [true, '이상', '최소 그만큼은 쓰고, 넘는 건 괜찮아요.']],
    choiceN: [[3, '3개', ''], [4, '4개', ''], [5, '5개', '']],
    diceDc: [['easy', '쉬움', '6 이상이면 잘 풀려요.'], ['', '보통', '11 이상이면 잘 풀려요.'], ['hard', '어려움', '15 이상이어야 잘 풀려요.']],
    innerShow: [['', '뾰롱', '가끔 말 안 한 속마음이 답 옆에 뾰롱 떴다 사라져요.'], ['note', '쪽지', '가끔 답 아래에 접힌 쪽지로 와요. 눌러야 보여요.'], ['off', '끔', '속마음을 안 보여 줘요.']],
    reach: [['off', '끔', '내가 먼저 보낸 문자에 대한 답만 와요. 선톡 · 선전화는 안 와요.'], ['', '가끔', '선톡 · 선전화는 다섯 턴에 한 번까지만 와요.'], ['often', '자주', '두 턴에 한 번까지 선톡이 올 수 있어요.']],
    likeMode: [['easy', '느슨', '한 번에 +5 · −5까지. 마음이 쉽게 열려요.'], ['', '보통', '오를 땐 +2까지 천천히, 실망하면 −10까지 확 떨어져요.'], ['strict', '까다롭게', '+1씩 아주 드물게만 올라요. 떨어지는 건 그대로 빨라요.']],
    statSwing: [['', '알아서', ''], ['slow', '천천히', '수치가 한 답에 10씩까지만 움직여요.']],
    textSize: [[0, '테마대로', ''], [14, '작게', ''], [16, '크게', ''], [18, '아주 크게', '']],
    uiSize: [[14, '작게', ''], [0, '보통', ''], [17, '크게', '']],
    faceK: [[0.75, '작게', ''], [0, '보통', ''], [1.3, '크게', '']],
    talk: [['', '알아서', ''], ['less', '적게', '서술 · 행동 위주로 써요.'], ['more', '많이', '서로 말을 주고받는 장면이 많아져요.']],
    desc: [['', '알아서', ''], ['plain', '담백', '꼭 필요한 것만 짧게 그려요.'], ['rich', '풍부', '소리 · 냄새 · 빛 · 작은 몸짓까지 그려요.']],
    theme: [['love', '💗 연애', ''], ['cozy', '🌿 생활', ''], ['pixel', '👾 픽셀', ''], ['mobile', '🍭 모바일', ''], ['cai', '💬 cai', '']],
};
function seg(k, s) {
    const opts = OPT[k], cur = opts.find(([v]) => v === s[k]) ?? opts[0];
    return `<div class="fl-seg${opts.length > 5 ? ' wrap' : ''}">${opts.map(([v, label]) => `<button class="${v === cur[0] ? 'on' : ''}" data-act="set" data-k="${k}" data-v="${esc(JSON.stringify(v))}">${label}</button>`).join('')}</div>${cur[2] ? `<p class="fl-desc">${cur[2]}</p>` : ''}`;
}
// a number you type or step: 0 means the AI decides
const num = (k, s, max, step, unit) => `<div class="fl-num"><button data-act="step" data-k="${k}" data-d="${-step}" data-max="${max}" aria-label="줄이기">−</button><input class="fl-in" type="number" min="0" max="${max}" step="${step}" data-cfg="${k}" value="${Number(s[k]) || 0}" aria-label="${unit}"><button data-act="step" data-k="${k}" data-d="${step}" data-max="${max}" aria-label="늘리기">＋</button><span class="fl-desc">${Number(s[k]) > 0 ? `${Number(s[k]).toLocaleString('ko-KR')}${unit}` : '0이면 AI가 알아서'}</span></div>`;
const tog = (k, s, label, desc) => `<div class="fl-line"><div><b>${label}</b>${desc ? `<p class="fl-desc">${desc}</p>` : ''}</div><button class="fl-tog${s[k] ? ' on' : ''}" data-act="set" data-k="${k}" data-v="${s[k] ? 'false' : 'true'}" aria-label="${label}"><i></i></button></div>`;
const item = (label, body) => `<div class="fl-field"><span class="fl-label">${label}</span>${body}</div>`;
// ⚙️ one section open at a time is enough to read: the rest show only their titles (ui.cards = the open ones)
const card = (title, body) => { const open = ui.cards.has(title); return `<section class="fl-card${open ? ' open' : ''}"><h4 data-act="card" data-k="${esc(title)}" role="button" tabindex="0" aria-expanded="${open}">${title}<i>${open ? '−' : '+'}</i></h4>${open ? body : ''}</section>`; };
function bookCard() {
    const m = meta(), su = m?.setup, st = cur();
    if (!su || !st) return card('📘 설정집', `<p class="fl-desc">수치 · 돈 · 인물 · 장소예요. 안 넣으면 첫 턴에 카드를 읽고 알아서 만들어요.</p><button class="fl-main" data-act="make">지금 만들기</button>`);
    const inp = (path, val, type = 'text', w = '') => `<input class="fl-in${w}" data-edit="${path}" type="${type}" value="${esc(val)}">`;
    const stats = su.stats.map((d, i) => `<div class="fl-erow">${inp(`stat.${i}.name`, d.name)}${inp(`stat.${i}.now`, st.stats[d.name] ?? d.start, 'number', ' n')}<span class="fl-dim">/</span>${inp(`stat.${i}.max`, d.max, 'number', ' n')}</div>`).join('');
    const cast = su.cast.map((c, i) => `<div class="fl-erow${c.off ? ' off' : ''}"><button class="fl-eye${c.off ? '' : ' on'}" data-act="cast-on" data-i="${i}" title="${c.off ? '꺼짐 · 배경으로만 나와요' : '켜짐 · 관계 · 폰 · 지시에 나와요'}" aria-label="${esc(c.name)} 켜고 끄기">${c.off ? '🙈' : '👁'}</button>${inp(`cast.${i}.emoji`, c.emoji, 'text', ' e')}${inp(`cast.${i}.name`, c.name)}<input class="fl-in aka" data-edit="cast.${i}.aka" value="${esc((c.aka ?? []).join(', '))}" placeholder="다른 이름" title="이야기에서 다르게 부르는 이름 (쉼표로)"><span class="fl-dim">💗</span>${inp(`cast.${i}.like`, st.like[c.name] ?? c.like, 'number', ' n')}</div>`).join('');
    return card('📘 설정집', `<p class="fl-desc">고치면 바로 이야기에 반영돼요.</p>
${item('수치 (이름 · 지금 · 최대)', stats)}
${item('돈', `<div class="fl-erow">${inp('cur', su.currency, 'text', ' e')}${inp('money', st.money, 'number')}</div>`)}
${item('세계 (AI가 로어북을 줄여 둔 것)', `<textarea class="fl-in" data-edit="world" rows="4" placeholder="비어 있으면 아래 🔄 다시 만들기로 채우거나 직접 써도 돼요.">${esc(su.world ?? '')}</textarea>`)}
${item('인물 (👁 켜진 사람만 관계 · 폰에 나와요)', `${cast}<button class="fl-plain" data-act="cast-add">➕ 인물 넣기</button>`)}
${item('장소 (쉼표로 나눠요)', inp('places', su.places.join(', ')))}
<button class="fl-plain" data-act="remake">🔄 AI로 처음부터 다시 만들기</button>`);
}
function settingsPage() {
    const s = cfg();
    const story = card('🎭 이야기 방식', `${item('범위', seg('range', s))}${item('사칭', seg('imp', s))}${tog('autoPhone', s, '📱 문자 · 전화 오면 폰 열기', '이야기 속에서 누가 연락하면 폰이 그 대화로 알아서 열려요.')}${tog('calm', s, '🚫 NPC · 사건 금지', '새 인물이 끼어들거나 사고 · 소식 · 우연 같은 일이 저절로 안 생겨요. 지금 장면에 있는 사람들끼리만 움직여요. (🎲 세계에 맡긴다를 직접 누르면 그때만 생겨요)')}${tog('buzz', s, '🔔 세계 소식 알림', '가끔 뉴스 · 날씨 · 귀여운 앱 알림이 위에 잠깐 떴다 사라져요.')}${tog('choiceMsg', s, '선택지를 내 메시지로 남기기', '끄면 고른 행동은 AI에게만 가고, AI가 이야기 속에 직접 써 넣어요.')}${s.range === 'one' ? tog('msgr', s, '📱 메신저 모드', '채팅 자체를 문자 대화처럼 주고받아요.') : ''}`);
    const write = card('✍️ 글', `${item('분량', Number(s.chars) > 0 || Number(s.para) > 0 ? `<div class="fl-off">${seg('len', s)}</div><p class="fl-desc">아래 글자수 · 문단을 정해 둬서 지금은 그쪽을 따라요. 둘 다 0으로 두면 이게 다시 쓰여요.</p>` : seg('len', s))}${item('글자수', `${num('chars', s, 20000, 100, s.charsMin ? '자 이상' : '자 안팎')}${Number(s.chars) > 0 ? `${seg('charsMin', s)}<p class="fl-desc">AI는 글자수를 잘 못 세서, 단어 · 문장 · 문단 수로 바꿔 같이 알려 줘요.</p>` : ''}`)}${item('문단', num('para', s, 50, 1, '문단'))}${item('문체', seg('voice', s))}${tog('tr', s, '🌐 번역', '다른 언어로 쓴 답을 첫사랑이 한국어로 옮겨 보여 줘요(AI 번역이면 답마다 보조 연결 한 번, 구글 무료는 호출 없음). 메시지 ⋯ 메뉴의 🌐로 아무 답이나 직접 번역할 수도 있어요.')}${s.tr ? `${item('번역기', seg('trEngine', s))}${item('📖 용어집 (한 줄에 하나 · Law = 로우)', `<textarea class="fl-in" data-cfgs="trGloss" rows="4" placeholder="Law = 로우">${esc(s.trGloss ?? '')}</textarea>`)}${s.trEngine === 'google' ? '' : item('🖋 번역 지시 (비우면 기본 지시)', `<textarea class="fl-in" data-cfgs="trStyle" rows="5" placeholder="예: 문학적인 문체로, 대사는 자연스럽게">${esc(s.trStyle ?? '')}</textarea>`)}` : ''}${s.bubble === false ? '' : `${tog('nameTags', s, '🏷 글 안에 이름표 쓰기', '끔(추천): 글은 소설 그대로 쓰고, 말풍선 · 얼굴은 숨은 보고로 붙여요. 켬: AI가 문단마다 [[이름|감정]]을 쓰는 옛 방식이에요.')}`}${item('속도', seg('pace', s))}${item('대사', seg('talk', s))}${item('묘사', seg('desc', s))}${item('장르', seg('genre', s))}${item('언어', seg('lang', s))}${item('📱 문자 보기', seg('msgLang', s === s && ['Korean', 'English', 'Japanese'].includes(s.msgLang) ? { ...s, msgLang: s.msgLang === 'Korean' ? '' : 'orig' } : s))}${tog('readOk', s, '📱 읽씹 허용', '켜 두면 바쁘거나 관심 없을 때 답 안 하고 읽기만 해요. 끄면 늘 답장해요.')}`);
    const time = card('🕓 시간', `${seg('time', s)}${s.time === 'flow' ? item('한 턴에', seg('step', s)) : ''}`);
    const rel = card('💞 관계 · 수치', `${item('호감 까다로움', seg('likeMode', s))}${item('📲 선톡 · 먼저 연락', seg('reach', s))}${meta()?.gone?.length ? item('🚫 뺀 사람 · 누르면 되돌려요', `<div class="fl-chips">${meta().gone.map((n) => `<button class="fl-chip" data-act="gone-back" data-k="${esc(n)}">↩ ${esc(n)}</button>`).join('')}</div>`) : ''}${tog('autoAdd', s, '👥 새 사람 자동 추가', '끄면 처음 보는 사람은 문자 · 관계에 새로 안 생겨요. 설정집에 있는 사람과 이미 연락한 사람만 남아요.')}${item('💭 속마음', seg('innerShow', s))}${tog('events', s, '💌 단계 이벤트', '호감 단계가 오르면 그 사람이 선물 · 초대 · 고백 같은 걸 꼭 해요. 받아들일지 거절할지 골라요.')}${item('수치 변화', seg('statSwing', s))}`);
    const pick = card('🎯 선택지 · 🎲 주사위', `${item('선택지 받기', seg('choiceWhen', s))}${s.choiceWhen === 'off' ? '' : item('개수', seg('choiceN', s))}${tog('choiceTags', s, '🧠🛡 성향 · 위험 딱지', '선택지마다 어떻게 하는지(이모지)와 위험(안전 · 모험 · 대가)을 붙여요. 모험을 고르면 주사위를 굴려요.')}${item('주사위 난이도', seg('diceDc', s))}${tog('diceAuto', s, '🎲 매 턴 자동 주사위', '턴마다 알아서 d20을 굴려요. 결과가 갈릴 만한 행동을 했을 때만 반영돼요.')}`);
    const fontSeg = (k, list) => `<div class="fl-seg">${Object.entries(list).map(([v, [label]]) => `<button class="${(s[k] ?? '') === v ? 'on' : ''}" data-act="set" data-k="${k}" data-v='${esc(JSON.stringify(v))}' style="font-family:${esc(list[v][2])}">${label}</button>`).join('')}</div>`;
    const look = card('🎨 화면', `${item('테마', seg('theme', s))}${item('본문 글꼴', fontSeg('bodyFont', FONT_BODY))}${item('본문 글자 크기', seg('textSize', s))}${item('메뉴 글꼴', fontSeg('uiFont', FONT_UI))}${item('메뉴 글자 크기', seg('uiSize', s))}${tog('bubble', s, '💬 말풍선 · 이름표', '끄면 대사에 이름 · 말풍선 · 얼굴이 하나도 안 붙고, 소설 글 그대로만 보여요. AI에 보내는 말풍선용 보고도 빠져요.')}${s.bubble === false ? '' : `${tog('pics', s, '🖼 얼굴 그림', '끄면 이름 · 말풍선은 그대로 두고 얼굴 그림(에셋)만 안 띄워요.')}${s.pics === false ? '' : item('밖에 서는 얼굴 그림', seg('faceK', s))}`}${tog('clean', s, '🧹 깔끔 모드', '첫사랑 챗에서는 빠른 답장 줄 · 다른 확장 줄 · 비용 표시를 접어요. 다른 챗은 그대로예요.')}${tog('skin', s, '채팅 꾸밈', '채팅 말풍선도 테마 색으로 바꿔요.')}`);
    const aux = card('🤖 보조 AI', `<select class="fl-in" data-cfgs="aux" aria-label="보조 AI 연결"><option value="">본편과 같은 연결</option>${profiles().map((p) => `<option value="${esc(p.id)}"${p.id === s.aux ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select><p class="fl-desc">첫 세팅 · 폰 답장 · 전개 선택지만 이 연결로 불러요. 빠르고 싼 모델이면 충분해요. 목록은 실리태번 「연결 프로필」에 저장한 것들이에요.</p>`);
    const power = card('⏯️ 켜고 끄기', tog('on', s, '🌸 첫사랑 켜기', '끄면 AI에 아무것도 보내지 않아요.'));
    const peekC = card('📝 AI에 가는 글', `<button class="fl-plain" data-act="peek">지금 보내는 규칙 · 상태 보기 <span class="fl-dim">${aiChars().toLocaleString('ko-KR')}자</span></button>`);
    return `<div class="fl-phead"><b>⚙️ 설정</b><span><button class="fl-x in" data-act="side-close" aria-label="설정 닫기">✕</button></span></div><div class="fl-pbody settings">${story}${write}${pick}${rel}${time}${bookCard()}${look}${assetCard()}${aux}${power}${peekC}</div>`;
}
function aiChars() { const e = ctx().extensionPrompts ?? {}; return (e[P_RULES]?.value?.length ?? 0) + (e[P_STATE]?.value?.length ?? 0); }
async function peek() {
    refreshPrompts();
    const e = ctx().extensionPrompts ?? {}, text = [e[P_RULES]?.value, e[P_STATE]?.value].filter(Boolean).join('\n\n') || '(아직 보내는 글이 없어요)';
    await ctx().Popup.show.text('📝 AI에 가는 글', `<pre class="fl-pre">${esc(text)}</pre>`);
}
// an edit in the settings book: the sheet and the state now both take it
function onEdit(e) {
    if (e.target.closest('[data-upload]')) return assetUpload(e.target);
    if (e.target.closest('[data-asset-new],[data-asset-to]')) return;
    const se = e.target.closest('[data-sns]');
    if (se) { snsEdit(se); return; }
    const sc = e.target.closest('[data-cfgs]');
    if (sc) { cfg()[sc.dataset.cfgs] = sc.value; saveCfg(); refresh(); return; }
    const nc = e.target.closest('[data-cfg]');
    if (nc) { const v = Math.round(Number(nc.value)); cfg()[nc.dataset.cfg] = Number.isFinite(v) ? Math.max(0, Math.min(Number(nc.max) || 99999, v)) : 0; saveCfg(); refresh(); return; }
    const el = e.target.closest('[data-edit]'); if (!el) return;
    const m = meta(), su = m?.setup, s = cur(); if (!su || !s) return;
    const [kind, i, f] = el.dataset.edit.split('.'), v = el.value.trim(), n = Math.round(Number(v));
    if (kind === 'stat') {
        const d = su.stats[Number(i)]; if (!d) return;
        if (f === 'name' && v && v !== d.name) { s.stats[v] = s.stats[d.name]; delete s.stats[d.name]; d.name = v.slice(0, 12); }
        if (f === 'now' && Number.isFinite(n)) s.stats[d.name] = Math.max(d.min, Math.min(d.max, n));
        if (f === 'max' && Number.isFinite(n) && n > d.min) d.max = n;
    } else if (kind === 'cast') {
        const c = su.cast[Number(i)]; if (!c) return;
        if (f === 'emoji' && v) c.emoji = v.slice(0, 4);
        if (f === 'name' && v && v !== c.name) { s.like[v] = s.like[c.name]; delete s.like[c.name]; c.name = v.slice(0, 20); }
        if (f === 'like' && Number.isFinite(n)) s.like[c.name] = Math.max(0, Math.min(100, n));
        if (f === 'aka') c.aka = v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean).slice(0, 4);
    } else if (kind === 'cur' && v) su.currency = v.slice(0, 6);
    else if (kind === 'money' && Number.isFinite(n)) s.money = Math.max(0, n);
    else if (kind === 'world') su.world = v.slice(0, 800);
    else if (kind === 'places') su.places = v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    saveMeta(); keep(); refresh();
}



// the themes' lettering (Jua, Gaegu, Gowun Dodum, Galmuri, Pretendard; all free-licensed), fetched only once the set is on
// fonts to pick from: only ones First Love already loads (style.css @font-face, and the links below)
const FONT_BODY = { '': ['리디바탕', '', "'RIDIBatang'"], pre: ['프리텐다드', '', "'Pretendard Variable'"], gowun: ['고운돋움', '', "'Gowun Dodum'"] };
const FONT_UI = { '': ['박다현', '', "'OngleipParkDahyeon'"], pre: ['프리텐다드', '', "'Pretendard Variable'"], gowun: ['고운돋움', '', "'Gowun Dodum'"], jua: ['주아', '', "'Jua'"] };
function fonts() {
    if ($('fl-fonts') || !cfg().on) return;
    document.head.insertAdjacentHTML('beforeend', '<link id="fl-fonts" rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Gowun+Dodum&family=Jua&display=swap"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri/dist/galmuri.css">');
}
// 🖼 the faces step out only where the margin can hold them; a narrower margin (a wide chat column) keeps them in the card
function roomCheck() {
    if (!document.body.classList.contains('fl-wide')) return;
    const col = document.querySelector('#chat .mes')?.getBoundingClientRect(); if (!col || !col.width) return;
    const k = Number(cfg().faceK) || 1;
    if (col.left < 170 * k + 40 || innerWidth - col.right < 40) { ui.noRoomAt = innerWidth; document.body.classList.remove('fl-wide'); }
}
globalThis.window?.addEventListener?.('resize', () => { if (ui.noRoomAt && ui.noRoomAt !== innerWidth) { ui.noRoomAt = 0; refresh(); } });
function refresh() {
    fonts();
    document.body.classList.toggle('fl-skin', !!cfg().skin && cfg().on);
    // 🧹 in a First Love chat, other bars around the input fold away (they stay as they were everywhere else)
    document.body.classList.toggle('fl-clean', !!cfg().clean && cfg().on && hasChat() && !!meta());
    const look = themeNow();
    for (const th of THEMES) document.body.classList.toggle(`fl-t-${th}`, look === th);
    if (!hasChat()) ui.side = '';
    if (!cfg().on && ui.side === 'phone') ui.side = '';
    document.body.classList.toggle('fl-phone-open', !!ui.side);
    // 🎨 the player's own fonts and sizes (⚙️ 화면): plain CSS variables on the body, read by style.css
    { const s = cfg(), B = document.body.style, set = (k, v) => (v ? B.setProperty(k, v) : B.removeProperty(k));
        set('--fl-body-font', s.on ? FONT_BODY[s.bodyFont]?.[2] : ''); set('--fl-ui-font', s.on ? FONT_UI[s.uiFont]?.[2] : '');
        set('--fl-chat-size', s.on && Number(s.textSize) ? String(Number(s.textSize)) : ''); set('--fl-ui-size', s.on && Number(s.uiSize) ? `${Number(s.uiSize)}px` : ''); set('--fl-face-k', s.on && Number(s.faceK) ? String(Number(s.faceK)) : ''); }
    document.body.classList.toggle('fl-noinput', noInput());
    // 🖼 wide screens: the chat column stays where it was, the faces in it step out into the margins (theirs left, mine right)
    // (only while the phone and settings are closed: beside them there is no room, and the faces go back into the card)
    document.body.classList.toggle('fl-wide', noInput() && cfg().wide !== false && !ui.side && ui.noRoomAt !== globalThis.innerWidth);
    globalThis.requestAnimationFrame?.(roomCheck);
    queueStage();
    document.body.classList.toggle('fl-on', !!cfg().on && hasChat() && !!meta());
    remote();
    document.body.classList.toggle('fl-novel', !!cfg().on && cfg().imp === 'full' && !!meta()?.setup && !msgrOn());
    document.body.classList.toggle('fl-msgr', msgrOn());
    const sw = $('fl-on'); if (sw) sw.checked = !!cfg().on;
    renderTop(); renderDock(); renderSheet(); renderPhone();
}

function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'FORM') return;
    const act = b.dataset.act, s = cfg(), m = meta();
    if (act === 'start-phone') { meta(true).phoneOnly = true; saveMeta(); refresh(); refreshPrompts(); }
    else if (act === 'start') { const mm = meta(true); delete mm.phoneOnly; saveMeta(); refresh(); toast('다음 턴에 알아서 준비돼요 (｡•̀ᴗ-)✧'); }
    else if (act === 'phone') { ui.side = ui.side === 'phone' ? '' : 'phone'; if (m && ui.side) { m.bellNew = 0; saveMeta(); } refresh(); }
    else if (act === 'settings') { ui.side = ui.side === 'settings' ? '' : 'settings'; refresh(); }
    else if (act === 'side-close') { ui.side = ''; refresh(); }
    else if (act === 'tr-flip') trFlip();
    else if (act === 'tr-again') trFlip(true);
    else if (act === 'plan') { ui.planOpen = !ui.planOpen; renderTop(); }
    else if (act === 'plan-now' || act === 'plan-del') {   // ⏰ the next fixed time: pulled to this moment (it happens in the next reply), or dropped
        const st = cur(), p = st?.plans?.[0]; ui.planOpen = false;
        if (p) { st.plans = st.plans.slice(1); if (act === 'plan-now') st.due = [...(st.due ?? []), { ...p, day: st.day, min: st.min }]; keep(); refreshPrompts(); toast(act === 'plan-now' ? '⏰ 다음 답에서 바로 그 일이 일어나요' : '⏰ 지웠어요'); }
        renderTop();
    }
    else if (act === 'status' || act === 'direct') openSheet(act);
    else if (act === 'dir-set') { const mm = meta(true); if (!mm) return; mm.quick = [...(DIR_SETS.find(([k]) => k === b.dataset.k)?.[2] ?? [])]; saveMeta(); refresh(); }
    else if (act === 'dp-save') { dirSave(); return; }
    else if (act === 'dp-use') { dirUse(Number(b.dataset.i)); return; }
    else if (act === 'dp-del') { const l = cfg().dirPresets ?? [], x = l[Number(b.dataset.i)]; if (x && confirm(`「${x.name}」 프리셋을 지울까요?`)) { l.splice(Number(b.dataset.i), 1); saveCfg(); refresh(); } return; }
    else if (act === 'cast-ctl') { const mm = meta(true), x = mm?.cast2?.[Number(b.dataset.i)]; if (!x) return; x.v = { '': 'ban', ban: 'only', only: '' }[x.v ?? '']; saveMeta(); refreshPrompts(); refresh(); }
    else if (act === 'cast-del') { const mm = meta(true); if (!mm?.cast2) return; mm.cast2.splice(Number(b.dataset.i), 1); saveMeta(); refreshPrompts(); refresh(); }
    else if (act === 'dir-pov' || act === 'dir-reach') { const mm = meta(true); if (!mm) return; mm[act === 'dir-pov' ? 'pov' : 'reach'] = b.dataset.k; saveMeta(); refresh(); }
    else if (act === 'habit') { const mm = meta(true); if (!mm) return; const off = new Set(mm.habitsOff ?? []); off.has(b.dataset.k) ? off.delete(b.dataset.k) : off.add(b.dataset.k); mm.habitsOff = [...off]; saveMeta(); refresh(); }
    else if (act === 'dice-auto') { cfg().diceAuto = !cfg().diceAuto; saveCfg(); renderSheet(); }
    else if (act === 'note-mode') { ui.noteMode = b.dataset.k; renderSheet(); }
    else if (act === 'note-del') { const mm = meta(); mm?.notes?.splice(Number(b.dataset.i), 1); saveMeta(); refresh(); }
    else if (act === 'quick') { const mm = meta(true); if (!mm) return; const q = new Set(mm.quick ?? []); q.has(b.dataset.k) ? q.delete(b.dataset.k) : q.add(b.dataset.k); mm.quick = [...q]; saveMeta(); refresh(); }
    else if (act === 'make') { ensureSetup().then(refresh); }
    else if (act === 'peek') peek();
    else if (act === 'close') closeSheet();
    else if (act === 'step') { const k = b.dataset.k; s[k] = Math.max(0, Math.min(Number(b.dataset.max), (Number(s[k]) || 0) + Number(b.dataset.d))); saveCfg(); refresh(); }
    else if (act === 'set') { s[b.dataset.k] = JSON.parse(b.dataset.v); saveCfg(); refresh(); if (b.dataset.k === 'theme') useStTheme(); if (['imp', 'range', 'msgr', 'bubble', 'pics'].includes(b.dataset.k)) redrawChat(); }
    else if (act === 'dice') roll();
    else if (act === 'use') useItem(b.dataset.k);
    else if (act === 'ooc') oocToggle();
    else if (act === 'ev') { const e = meta()?.event; if (!e || ui.picked || generating()) return; e.state = 'answered'; saveMeta(); choose(b.dataset.k === 'yes' ? `${e.who}의 마음을 받아들인다` : `${e.who}에게 정중히 거절한다`); }
    else if (act === 'rel-del') { const who = b.dataset.k; ctx().Popup.show.confirm('🗑 빼기', `${who}을(를) 관계와 연락처에서 뺄까요? 이후로 문자도 안 와요. (⚙️ 관계에서 되돌릴 수 있어요)`).then((ok) => { if (ok) { goneAdd(who); refresh(); refreshPrompts(); } }); }
    else if (act === 'gone-back') { const mm = meta(); if (!mm) return; mm.gone = (mm.gone ?? []).filter((x) => x !== b.dataset.k); saveMeta(); refresh(); }
    else if (act === 'friend') { const mm = meta(); if (!mm) return; mm.friends ??= {}; if (mm.friends[b.dataset.k]) delete mm.friends[b.dataset.k]; else mm.friends[b.dataset.k] = true; saveMeta(); refresh(); refreshPrompts(); }
    else if (act === 'clear') { if (once.ff) return stopFf(); once = {}; refresh(); }
    else if (act === 'story') { if (ui.asked) { ui.asked = null; renderDock(); } else askChoices(); }
    else if ((act === 'pick' || act === 'world') && (ui.picked || generating())) return;   // already going on: a second tap does nothing
    else if (act === 'pick') { const t = JSON.parse($('fl-dock').dataset.list || '[]')[Number(b.dataset.i)]; if (t) { if (!/^\s*💬/.test(tagOf(t).text) || !phoneTarget()) { ui.picked = true; watchPick(); } choose(t); } }
    else if (act === 'story-open') { ui.storyOpen = true; renderDock(); }
    else if (act === 'world') { ui.picked = true; watchPick(); once.world = true; ui.asked = null; refresh(); exec('/trigger'); }
    else if (act === 'ff') { once.ff = true; refresh(); exec('/trigger'); }
    else if (act === 'ff-stop') stopFf();
    else if (act === 'remake') remake();
    else if (act === 'asset-join') assetJoin(b.closest('.fl-card')?.querySelector('[data-asset-new]')?.value);
    else if (act === 'asset-leave') assetLeave(b.dataset.k);
    else if (act === 'cast-add') addCast();
    else if (act === 'cast-on') { const c = meta()?.setup?.cast?.[Number(b.dataset.i)]; if (c) { if (c.off) delete c.off; else c.off = true; saveMeta(); refresh(); refreshPrompts(); } }
    else if (act === 'call') callToggle();
    else if (act === 'pay') sendMoney();
    else if (act === 'map-pin') { ui.mapPick = b.dataset.k; renderPhone(); }
    else if (act === 'go') { ui.mapPick = ''; goTo(b.dataset.k); }
    else if (act === 'luck') { luckToday(true); ui.flip = true; refresh(); setTimeout(() => { ui.flip = false; }, 700); }
    else if (act === 'reopen') { const o = lastFl()?.open; if (o?.type === 'dice') roll(); else if (o) openSheet(o.type); }
    else if (act === 'bell') { ui.side = 'phone'; ui.tab = 'bell'; const mm = meta(); if (mm) { mm.bellNew = 0; saveMeta(); } refresh(); }
    else if (act === 'reply') { ui.side = 'phone'; ui.tab = 'talk'; ui.who = b.dataset.k; const mm = meta(); if (mm) { mm.bellNew = 0; (mm.unreadBy ??= {})[ui.who] = 0; saveMeta(); } refresh(); }
    else if (act === 'buy') buy(Number(b.dataset.i));
    else if (act === 'loot') takeLoot();
    else if (act === 'rewind') rewind(b.dataset.k);
    else if (act === 'tab' && b.dataset.k === 'sns' && flingOn()) { $('fate-open').click(); }   // 💘 with Fling installed, the SNS tab is Fling
    else if (act === 'tab') { if (b.dataset.k === 'talk') { ui.who = ''; ui.bub = null; ui.attach = false; ui.sel = null; } ui.tab = b.dataset.k; refresh(); }
    else if (act === 'rename') renameContact(ui.who);
    else if (act === 'tnote') threadNote(ui.who);
    else if (act === 'contact-add') addContact();
    else if (act === 'again' && ui.who) reply(ui.who);
    else if (act === 'quiet') { ui.quiet = !ui.quiet; renderPhone(); $('fl-phone-in')?.focus(); }
    else if (act === 'who') { if (onPress.swallow) { onPress.swallow = false; return; } ui.room = null; ui.sel = null; ui.profile = ''; ui.who = b.dataset.k; ui.bub = null; ui.attach = false; if (m?.unreadBy) { m.unreadBy[ui.who] = 0; saveMeta(); } refresh(); }
    else if (act === 'back') { if (ui.call) callToggle(); ui.profile = ''; ui.who = ''; ui.bub = null; ui.attach = false; ui.sel = null; refresh(); }
    else if (act === 'attach') { ui.attach = !ui.attach; renderPhone(); }
    else if (act === 'att') attach(b.dataset.k);
    else if (act === 'meet') meetAct(b.dataset.k, Number(b.dataset.i));
    else if (act === 'bub') { if (onPress.swallow) { onPress.swallow = false; return; } const i = Number(b.dataset.i); ui.plus = null; if (ui.sel) { ui.sel.has(i) ? ui.sel.delete(i) : ui.sel.add(i); renderPhone(); return; } ui.bub = ui.bub === i ? null : i; renderPhone(); }
    else if (act === 'quote') { const x = meta()?.phone?.[phoneWho()]?.[Number(b.dataset.i)]; if (x) ui.quote = { who: phoneWho(), t: x.kind ? (PREVIEW[x.kind] ?? '') + (x.t ? ` ${x.t}` : '') : x.t, from: x.me ? (ctx().name1 ?? '나') : phoneWho() }; ui.bub = null; renderPhone(); $('fl-phone-in')?.focus(); }
    else if (act === 'quote-x') { ui.quote = null; renderPhone(); }
    else if (act === 'bub-plus') { ui.plus = Number(b.dataset.i); renderPhone(); }
    else if (act === 'bub-sel') { ui.bub = null; ui.sel = new Set([Number(b.dataset.i)]); renderPhone(); }
    else if (act === 'sel-del' || act === 'sel-end' || act === 'sel-x') selAct(act);
    else if (act.startsWith('room-')) roomAct(act, b.dataset.k ?? ui.room);
    else if (act === 'undo') undoDrop();
    else if (act.startsWith('sns-')) snsAct(act, b);
    else if (act === 'react') { const x = meta()?.phone?.[phoneWho()]?.[Number(b.dataset.i)]; if (x) { x.mine = x.mine === b.dataset.k ? '' : b.dataset.k; ui.bub = null; saveMeta(); renderPhone(); } }
    else if (act === 'profile') { ui.profile = b.dataset.k || ''; ui.bub = null; renderPhone(); }
    else if (act === 'ring-yes' || act === 'ring-no') ringAct(act);
    else if (act === 'rel') { ui.rel = ui.rel === b.dataset.k ? '' : b.dataset.k; renderPhone(); }
    else if (act === 'bag-open') { ui.bagOpen = ui.bagOpen === b.dataset.k ? '' : b.dataset.k; ui.giftTo = false; renderPhone(); }
    else if (act === 'bag-gift') { if (b.dataset.to) giftFromBag(b.dataset.k, b.dataset.to); else { ui.giftTo = true; renderPhone(); } }
    else if (act === 'alerts-clear') { const mm = meta(); if (mm) { mm.alerts = []; saveMeta(); } renderPhone(); }
    else if (act === 'bub-edit' || act === 'bub-del' || act === 'bub-add') bubTool(act, Number(b.dataset.i), b.dataset.k);
    else if (act === 'bub-redo') redoReply();
    else if (act === 'remote') { ui.remote = !ui.remote; remote(); }
    else if (act === 'dir-more') { ui.dirMore = !ui.dirMore; renderSheet(); }
    else if (act === 'card') { const k = b.dataset.k; if (ui.cards.has(k)) ui.cards.delete(k); else ui.cards.add(k); refresh(); }
    else if (act === 'oocp') { const p = OOC_PRESETS[Number(b.dataset.i)]; if (!p || !meta()?.ooc || ui.picked || generating()) return; ui.picked = true; watchPick(); once.showKo = `🗨️ ${p[0]}`; refreshPrompts(); sendText(p[1]); }
    else if (act === 'rlen') { s.len = JSON.parse(b.dataset.v); s.chars = 0; s.para = 0; saveCfg(); refresh(); }   // 🎛 a length picked on the remote wins over a number set in ⚙️
}
// 🗨️ OOC mode (in the 🎬 지시 sheet): on, every turn is talk outside the story and leaves the game state alone;
// off, everything said since it went on leaves the chat: into 별지 (Sideleaf), the archive extension, when it is
// installed (one message at a time from the end, with its own archive button), else hidden from the AI.
// 📚 OOC presets (picked from the player's own quick replies, rewritten short): one tap sends it as an OOC message,
// English to the AI, the Korean name on screen. Folded under the OOC box until opened.
const OOC_PRESETS = [
    ['💭 속마음', "Out of character, no story: write {{char}}'s honest thoughts and feelings right now, about {{user}} and about the current scene, in {{char}}'s own inner voice. What they would never say out loud too. Write it in Korean."],
    ['💝 숨겨둔 진심', "Out of character, no story: look back over the story so far and pick four or five moments where {{char}} felt more than they showed. For each: what happened, what {{char}} showed, what they really felt. Write it in Korean."],
    ['👥 주변 반응', "Out of character, no story: what do the people around {{char}} and {{user}} (friends, colleagues, people who have seen them together) think of the two of them? A few short, candid takes in each person's own voice, with what they would never say to their faces. Write it in Korean."],
    ['🎞 비하인드', "Out of character, no story: write a short behind-the-scenes moment from the story so far that the page never showed: where {{char}} was and what they did or thought when {{user}} was not there. It must fit everything already established. Write it in Korean."],
    ['📸 지금 이 장면', "Out of character, no story: describe the current scene as a single photograph: who is in the frame, where, the light, each person's expression and posture, and one small detail nobody noticed. Then one line of caption. Write it in Korean."],
    ['🔮 스포일러', "Out of character, no story: give three short glimpses of where this story could go next, each a different direction (one sweet, one tense, one unexpected), grown from what is already in play. They are only possibilities, not decided. Write it in Korean."],
    ['🩺 모순 검사', "Out of character, no story: check the story so far for continuity problems: contradictions, forgotten facts, people knowing what they should not, dropped threads, characters acting against their sheet. List each with where it happened and a one-line fix. If there are none, say so. Write it in Korean."],
    ['✒️ 평론', "Out of character, no story: review the story so far like a candid literary critic: what works, what has gone stale (repeated beats, stock phrases, flat characters), and three concrete suggestions for the next scenes. Write it in Korean."],
];
const sideleafOn = () => !!document.querySelector('#message_template .sideleaf-archive-button');
async function toSideleaf(i) {
    const c = ctx(), n = c.chat.length, mes = document.querySelector(`#chat .mes[mesid="${i}"]`);
    if (!mes) return false;
    let b = mes.querySelector('.sideleaf-archive-button');
    if (!b) { b = document.createElement('div'); b.className = 'sideleaf-archive-button'; b.hidden = true; (mes.querySelector('.mes_buttons') ?? mes).append(b); }
    b.click();
    for (let k = 0; k < 60 && ctx().chat.length === n; k++) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 300));
    return ctx().chat.length < n;
}
// 🗨️ → 🎬 an OOC talk is put away when it ends, so the story model never sees it again. What the player asked for there
// (how the story should go from here) is kept as a director's note: for this scene, or for good. Questions leave nothing.
async function oocCarry(talk) {
    const asked = talk.filter((x) => x.me && x.t.trim() && !OOC_PRESETS.some(([, p]) => ctx().substituteParams(p) === x.t || p === x.t));
    if (!asked.length) return;
    const add = (t, mode, en) => { const m = meta(); if (!m || !t) return; (m.notes ??= []).push({ t: t.slice(0, 200), mode, loc: cur()?.loc ?? '', ...(en ? { en } : {}) }); m.notes = m.notes.slice(-12); saveMeta(); refresh(); refreshPrompts(); toast('🗨️ OOC에서 한 말을 🎬 지시로 옮겼어요'); };
    try {
        const r = String(await side('You read an out-of-character talk between a player and the author of an interactive story. Answer with one line only.', `${talk.map((x) => `${x.me ? 'Player' : 'Author'}: ${x.t.slice(0, 1200)}`).join('\n').slice(-5000)}\n\nDid the player give a direction for how the story should go from here (what happens next, pace, time, how someone behaves, something to stop or to fix)? If so, write it as one or two short, plain English sentences addressed to the author, keeping its force exactly and adding nothing. Start the line with ONCE: if it is about what happens next or this scene, or with ALWAYS: if it should hold from now on. If the player only asked questions, answer NONE.`) ?? '').trim();
        const mm = /^(ONCE|ALWAYS)\s*:\s*([\s\S]+)$/i.exec(r.replace(/^["'“]+|["'”]+$/g, ''));
        if (/^NONE\b/i.test(r)) return;
        if (mm && !/[가-힣]/.test(mm[2])) return add(`🗨️ ${asked.at(-1).t}`, mm[1].toUpperCase() === 'ALWAYS' ? 'always' : 'scene', mm[2].trim().slice(0, 400));
    } catch (e) { /* kept as written, below */ }
    add(`🗨️ ${asked.at(-1).t}`, 'scene'); noteEn();
}
async function oocToggle() {
    const m = meta(true); if (!m) return;
    if (!m.ooc) { m.ooc = { from: ctx().chat.length }; saveMeta(); refresh(); toast('🗨️ OOC 켜짐 · 이야기 밖에서 얘기해요'); return; }
    if (generating()) { toast('답이 끝나면 꺼 주세요.'); return; }
    const from = m.ooc.from; delete m.ooc; once.ooc = false; saveMeta(); refresh(); refreshPrompts();
    const to = ctx().chat.length - 1;
    if (from > to) return;
    oocCarry(ctx().chat.slice(from, to + 1).filter((x) => !x.is_system).map((x) => ({ me: !!x.is_user, t: String(x.mes ?? '') })));
    if (sideleafOn()) {
        let moved = 0;
        for (let i = to; i >= from; i--) { if (await toSideleaf(i)) moved++; else break; }
        if (moved === to - from + 1) toast(`🗨️ OOC 대화 ${moved}개를 별지로 옮겼어요.`);
        else { try { await exec(`/hide ${from}-${to - moved}`); } catch (e) { /* stays */ } toast(`별지로 ${moved}개 옮기고, 나머지는 숨겨 뒀어요.`, 'warning'); }
    } else {
        try { await exec(`/hide ${from}-${to}`); } catch (e) { /* stays visible */ }
        toast('별지 확장이 없어서 OOC 대화를 AI가 못 보게 숨기기만 했어요.', 'warning');
    }
    refresh();
}
function onSubmit(e) {
    const df = e.target.closest('form[data-act="draft"]');
    if (df) {   // my own words, as they are, into the chat as my message
        e.preventDefault();
        const ta = df.querySelector('textarea'), v = ta.value.trim(); if (!v || ui.picked || generating()) return;
        ui.picked = true; watchPick(); ta.value = '';
        refreshPrompts(); sendText(v); return;
    }
    const own = e.target.closest('form[data-act="own"]');
    if (own) {   // my own option counts as a picked choice
        e.preventDefault();
        const v = own.querySelector('input').value.trim(); if (!v || ui.picked || generating()) return;
        ui.picked = true; watchPick();
        own.querySelector('input').value = '';
        // 💬 대화 (or 「선택지를 내 메시지로 남기기」 on): it goes in as my message; otherwise it leaves no trace, like a picked choice
        if (cfg().imp === 'talk' || cfg().choiceMsg) { refreshPrompts(); sendText(v); return; }
        once.choice = v; once.hidden = true; once.own = true; ui.asked = null; refresh(); exec('/trigger'); return;
    }
    const ot = e.target.closest('form[data-act="own-text"]');
    if (ot) {
        e.preventDefault();
        const v = ot.querySelector('input').value.trim(), who = phoneTarget(); if (!v || !who) return;
        ot.querySelector('input').value = '';
        textFromChoices(v, who);
        return;
    }
    const cf = e.target.closest('form[data-act="cast-add"]');
    if (cf) {
        e.preventDefault();
        const v = cf.querySelector('input').value.trim().slice(0, 30), mm = meta(true); cf.querySelector('input').value = '';
        if (!v || !mm) return; mm.cast2 ??= []; if (!mm.cast2.some((x) => x.n === v)) mm.cast2.push({ n: v, v: '' }); delete mm.castCtl; delete mm.away;
        saveMeta(); refreshPrompts(); refresh(); return;
    }
    const nf = e.target.closest('form[data-act="note-add"]');
    if (nf) {
        e.preventDefault();
        const v = nf.querySelector('input').value.trim(), mm = meta(true);
        nf.querySelector('input').value = '';
        if (!v || !mm) return;
        (mm.notes ??= []).push({ t: v.slice(0, 200), mode: ui.noteMode, loc: cur()?.loc ?? '' });
        mm.notes = mm.notes.slice(-12); saveMeta(); refresh(); noteEn();
        return;
    }
    const sf = e.target.closest('form[data-act="sns-post"], form[data-act="sns-comment"]');
    if (sf) { e.preventDefault(); snsSubmit(sf); return; }
    const f = e.target.closest('form[data-act="phone-send"]'); if (!f) return;
    e.preventDefault();
    const input = f.querySelector('input'), t = input.value; input.value = '';
    if (!t.trim()) { const w = phoneWho(), m = meta(true); if (w && m && !ui.quiet && !ui.pbusy) { m.phone[w] ??= []; reply(w, { nudge: true }); } return; }   // nothing typed: they send what they would send next
    phoneSend(t);
}

// While a reply streams in, the hidden report would show as text for a moment (1.19 has no display hook).
// Only the drawn copy of the newest reply is cut from «<!--» on; the stored text is cleaned when it arrives.
function cutDrawn(el) {
    if (!el || !/<(?:!-?-?)?\s*$|<!--/.test(el.textContent)) return;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push(n);
    const hit = nodes.find((n) => n.nodeValue.includes('<!--'));
    if (!hit) {   // the first letters of the report have just arrived («<», «<!», «<!-»)
        const end = nodes.at(-1);
        if (end) end.nodeValue = end.nodeValue.replace(/<(?:!-?-?)?\s*$/, '');
        return;
    }
    hit.nodeValue = hit.nodeValue.slice(0, hit.nodeValue.indexOf('<!--'));
    for (let x = hit; x && x !== el; x = x.parentNode) while (x.nextSibling) x.nextSibling.remove();   // all drawn after the cut goes too
}
// 🌍 world range: a paragraph that starts with [[Name]] is drawn as that person's speech block.
// Only the drawn copy changes; without the mark a reply stays one block.
const SAY = /^\s*\[\[([^\]|\n]{1,20})(?:\|([^\]\n]{1,20}))?\]\]\s*/;
// 🖼 a face beside each spoken block: an expression sprite for that feeling, else the character card's picture,
// else my persona's picture (for me), else the emoji in a circle
// 🖼 「캐릭터 에셋」(Blue Lemonade, settings 'esetham') keeps a character's pictures in the card folder and in sub-folders
// it calls presets ('Law/원피스'), and can borrow another card's folders (links). We read all that are switched on, in its order.
let assetSnap = '';
function assetFolders(folder) {
    const es = ctx().extensionSettings ?? {}, mine = cfg().assetOwn === true, a = !mine && es.esetham?.presets ? es.esetham : cfg().assetList ?? {};
    if (!mine && es.esetham?.presets) { const snap = JSON.stringify({ presets: es.esetham.presets, links: es.esetham.links ?? {} }); if (snap !== assetSnap) { assetSnap = snap; cfg().assetList = JSON.parse(snap); saveCfg(); } }
    const path = (owner, p) => (p?.name ? `${owner}/${p.name}` : owner);
    const own = Array.isArray(a.presets?.[folder]) ? a.presets[folder].filter((p) => p && p.enabled !== false).map((p) => path(folder, p)) : [folder];
    const linked = (Array.isArray(a.links?.[folder]) ? a.links[folder] : []).filter((l) => l?.enabled !== false && (l.owner || l.path)).map((l) => {
        if (l.path) return l.path;   // (a folder joined in First Love's own 🖼 그림 card)
        const p = (a.presets?.[l.owner] ?? []).find((x) => x?.id === l.presetId) ?? (l.presetId === 'base' ? { name: '' } : null);
        return p && p.enabled !== false ? path(l.owner, p) : null;
    });
    return [...new Set([...own, ...linked].filter(Boolean))];
}
// 🖼 그림 card: the folders this chat's pictures come from, joined or left here. Writing here makes First Love keep its
// own list (cfg.assetList, same shape as before), so the asset add-on can be removed without losing anything.
const cleanPath = (p) => String(p ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).slice(0, 2).join('/');
function assetOwnList() {
    const s = cfg();
    if (s.assetOwn !== true) { const es = ctx().extensionSettings?.esetham; s.assetList = JSON.parse(JSON.stringify(es?.presets ? { presets: es.presets, links: es.links ?? {} } : s.assetList ?? {})); s.assetOwn = true; }
    s.assetList.presets ??= {}; s.assetList.links ??= {};
    return s.assetList;
}
function assetJoin(raw) {
    const F = chatFolder(), path = cleanPath(raw); if (!F || !path) return toast('폴더 이름을 적어 주세요. (예: Law 또는 Law/원피스)', 'warning');
    const A = assetOwnList(), [owner, subName = ''] = path.split('/');
    if (owner === F) {
        const list = (A.presets[F] ??= [{ id: 'base', name: '', enabled: true }]);
        const p = list.find((x) => (x.name ?? '') === subName);
        if (p) p.enabled = true; else list.push({ id: subName ? `fl${hashOf(path)}` : 'base', name: subName, enabled: true });
    } else {
        const links = (A.links[F] ??= []), have = links.find((l) => l.path === path);
        if (have) have.enabled = true; else links.push({ path, enabled: true });
    }
    spriteCache.clear(); assetInfo.clear(); saveCfg(); learnFeelings(); refresh(); toast(`🖼 ${path} 그림을 이 챗에서 써요`);
}
function assetLeave(path) {
    const F = chatFolder(), A = assetOwnList(), [owner, subName = ''] = path.split('/');
    if (owner === F) { const list = (A.presets[F] ??= [{ id: 'base', name: '', enabled: true }]); const p = list.find((x) => (x.name ?? '') === subName); if (p) p.enabled = false; }
    A.links[F] = (A.links[F] ?? []).filter((l) => {
        if (l.path) return l.path !== path;
        const p = (A.presets[l.owner] ?? []).find((x) => x?.id === l.presetId) ?? (l.presetId === 'base' ? { name: '' } : null);
        return (p?.name ? `${l.owner}/${p.name}` : l.owner) !== path;
    });
    spriteCache.clear(); assetInfo.clear(); saveCfg(); learnFeelings(); refresh();
}
// how many pictures a folder has and whose they are (filled in after the page is drawn)
const assetInfo = new Map();
function assetInfoOf(path) {
    if (assetInfo.has(path)) return assetInfo.get(path);
    assetInfo.set(path, null);
    spriteFolder(path).then((list) => { assetInfo.set(path, { n: list.length, who: [...new Set(list.map((x) => x.l?.who).filter(Boolean))] }); refresh(); });
    return null;
}
async function assetUpload(input) {
    const to = cleanPath(input.closest('.fl-card')?.querySelector('[data-asset-to]')?.value || chatFolder()), files = [...(input.files ?? [])].filter((f) => /^image\//.test(f.type));
    if (!to || !files.length) return;
    const h = { ...(ctx().getRequestHeaders?.() ?? {}) }; delete h['Content-Type']; delete h['content-type'];
    let ok = 0;
    for (const f of files) {
        const name = f.name.replace(/\.[^.]+$/, '').trim(); if (!name) continue;
        const fd = new FormData(); fd.append('avatar', f); fd.append('name', to); fd.append('label', name.toLowerCase()); fd.append('spriteName', name);
        try { const r = await fetch('/api/sprites/upload', { method: 'POST', headers: h, body: fd }); if (r.ok) ok++; } catch (e) { /* counted below */ }
    }
    input.value = '';
    spriteCache.clear(); assetInfo.clear(); learnFeelings(); refresh();
    toast(ok === files.length ? `🖼 ${to}에 ${ok}장 넣었어요` : `🖼 ${files.length}장 중 ${ok}장만 넣었어요`, ok === files.length ? 'success' : 'warning');
}
function assetCard() {
    const F = chatFolder(); if (!F) return '';
    const list = assetFolders(F), all = new Set([...(ctx().characters ?? []).map(folderOfCard).filter(Boolean)]);
    const A = cfg().assetOwn === true ? cfg().assetList : ctx().extensionSettings?.esetham ?? cfg().assetList;
    for (const [o, ps] of Object.entries(A?.presets ?? {})) for (const p of ps ?? []) all.add(p?.name ? `${o}/${p.name}` : o);
    const rows = list.map((p) => { const i = assetInfoOf(p); return `<div class="fl-line"><div><b>📁 ${esc(p)}</b><p class="fl-desc">${i ? (i.n ? `${i.n}장${i.who.length ? ` · ${esc(i.who.slice(0, 6).join(', '))}${i.who.length > 6 ? ' …' : ''}` : ''}` : '그림이 아직 없어요') : '세는 중…'}</p></div><button class="fl-x in" data-act="asset-leave" data-k="${esc(p)}" title="이 챗에서 빼기" aria-label="${esc(p)} 빼기">✕</button></div>`; }).join('');
    return card('🖼 그림', `<p class="fl-desc">이 챗(${esc(F)})의 얼굴 그림을 이 폴더들에서 찾아요. 파일 이름은 <b>이름_감정</b> (예: Law_smile.png), 한 사람 폴더면 <b>감정</b>만 (smile.png).</p>${rows || '<p class="fl-desc">아직 폴더가 없어요.</p>'}
${item('폴더 잇기', `<div class="fl-erow"><input class="fl-in" list="fl-asset-dirs" data-asset-new placeholder="Law 또는 Law/원피스"><button class="fl-plain" data-act="asset-join">잇기</button></div><datalist id="fl-asset-dirs">${[...all].sort().map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`)}
${item('그림 넣기', `<div class="fl-erow"><select class="fl-in" data-asset-to aria-label="넣을 폴더">${[...new Set([...list, F])].map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select><label class="fl-plain fl-file">📤 고르기<input type="file" accept="image/*" multiple data-upload hidden></label></div>`)}`);
}
// each folder is asked again after a while, so pictures added while playing show up without a reload
const spriteCache = new Map(), SPRITE_TTL = 60000;
function spriteFolder(name) {
    const hit = spriteCache.get(name);
    if (hit && Date.now() - hit.at < SPRITE_TTL) return hit.p;
    const p = fetch(`/api/sprites/get?name=${encodeURIComponent(name)}`, { headers: ctx().getRequestHeaders?.() ?? {}, cache: 'no-cache' }).then((r) => (r.ok ? r.json() : [])).then((list) => (Array.isArray(list) ? list : []).map((x) => ({ ...x, l: parseLabel(x.label) }))).catch(() => []);
    spriteCache.set(name, { at: Date.now(), p });
    return p;
}
async function sprites(folder) {   // the folder and its asset sub-folders, one list; the same name in an earlier folder wins
    const seen = new Set(), out = [];
    for (const list of await Promise.all(assetFolders(folder).map(spriteFolder))) {
        for (const x of list) { const k = String(x.label ?? '').toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(x); }
    }
    return out;
}
const folderOfCard = (ch) => String(ch?.avatar ?? '').replace(/\.[^/.]+$/, '');
const chatFolder = () => { const c = ctx(); return folderOfCard(c.characters?.[c.characterId]) || c.name2 || ''; };
function cardPic(name, loose = false) {   // loose (a near name) only for people in the settings book, never for extras
    const all = ctx().characters ?? [];
    const ch = all.find((x) => x.name === name) ?? (loose && name ? all.find((x) => x.name.includes(name) || name.includes(x.name)) : null);
    return ch?.avatar ? { pic: `/thumbnail?type=avatar&file=${encodeURIComponent(ch.avatar)}`, folder: folderOfCard(ch) || ch.name } : null;
}
// Sprites may be one folder per person ('joy.png') or shared, named person_feeling + a number ('law_smile2.webp').
// Both are read: the speaker's own card folder first, then the folder of the character this chat is with.
const SYN = { joy: ['smile', 'laugh', 'happy', 'excitement'], love: ['smile', 'embarrassed', 'blush', 'caring'], anger: ['angry', 'mad', 'annoyed'], sadness: ['sad', 'cry', 'grief'], surprise: ['surprised', 'shock', 'realization'], fear: ['scared', 'nervous', 'nervousness'], embarrassment: ['embarrassed', 'blush', 'shy'], amusement: ['laugh', 'smile'], annoyance: ['annoyed', 'angry', 'disapproval'], neutral: ['default', 'calm', 'thinking'], smile: ['joy', 'happy'], laugh: ['amusement', 'joy'], angry: ['anger'], annoyed: ['annoyance'], cry: ['sadness', 'sad'], scared: ['fear'], embarrassed: ['embarrassment'], surprised: ['surprise'] };
function parseLabel(label) {
    const t = String(label ?? '').trim().toLowerCase().replace(/[\s_-]*\d*$/, '').replace(/_+$/, '');
    if (!t) return null;
    const i = t.indexOf('_'), who = i > 0 ? t.slice(0, i) : '', rest = i > 0 ? t.slice(i + 1) : t;
    const feel = rest.replace(/\([^)]*\)/g, '').replace(/_+$/, '').replace(/^_+/, '');
    return feel ? { who, feel, family: FAMILY[feel] ?? FAMILY[feel.split('_').at(-1)] ?? FAMILY[feel.split('_')[0]] ?? '' } : null;
}
// many picture names, ten families the AI is told about
const FAMILY = Object.fromEntries(Object.entries({
    joy: 'joy smile happy joyful excitement excited glad cheerful delighted grin',
    love: 'love caring comfort affection tender loving blushing',
    anger: 'anger angry mad rage furious fuck_you',
    sadness: 'sadness sad cry crying grief tears whimpering hurt pain desperate',
    surprise: 'surprise surprised shock shocked realization astonished',
    fear: 'fear scared nervous nervousness panic afraid anxious',
    embarrassment: 'embarrassment embarrassed blush shy flustered awkward',
    amusement: 'amusement laugh laughing amused playful cheeky mischievous smug taunting teasing',
    annoyance: 'annoyance annoyed disapproval disgusted pouting irritated',
    neutral: 'neutral default calm thinking serious inscrutable expressionless confident',
}).flatMap(([fam, words]) => words.split(' ').map((w) => [w, fam])));
const keysOf = (name) => { const n = String(name ?? '').toLowerCase().trim(); return [n, n.split(/\s+/)[0], n.split(/\s+/).at(-1)].filter(Boolean); };
let feelingWords = DEFAULT_FEELINGS;
async function learnFeelings() {   // the feelings this chat's sprites really have, told to the AI
    const folder = chatFolder(); feelingWords = DEFAULT_FEELINGS;
    if (!folder || !meta()) return;
    const set = new Set((await sprites(folder)).map((x) => x.l?.feel).filter(Boolean));
    if (set.size >= 3 && set.size <= 16) feelingWords = [...set];   // many names: the ten families, each picture still found by its family
}
async function spriteFor(name, feeling, seed, own) {
    const keys = keysOf(name), wants = [feeling, ...(SYN[feeling] ?? []), 'neutral', ...SYN.neutral].filter(Boolean);
    const fam = FAMILY[feeling] ?? (DEFAULT_FEELINGS.includes(feeling) ? feeling : '');
    for (const folder of [...new Set([own, chatFolder()].filter(Boolean))]) {
        const list = (await sprites(folder)).filter((x) => x.l && (x.l.who ? keys.includes(x.l.who) : folder === own));
        if (!list.length) continue;
        const pick = (hits) => hits[seed % hits.length].path;
        for (const w of wants) { const hits = list.filter((x) => x.l.feel === w); if (hits.length) return pick(hits); }   // the exact name first
        for (const f of [fam, 'neutral'].filter(Boolean)) { const hits = list.filter((x) => x.l.family === f); if (hits.length) return pick(hits); }   // then its family
    }
    return '';
}
// a line of mine with no [[name|feeling]] mark: a face from how the spoken words sound, not always the blank one
function guessFeel(text) {
    const said = [...String(text ?? '').matchAll(/["“]([^"”]*)["”]/g)].map((x) => x[1]).join(' ') || String(text ?? '');
    if (/시시|ㅋㅋ|ㅎㅎ|하하|헤헤|히히|shishi|haha|hehe/i.test(said)) return 'amusement';
    if (/[?？]\s*[!！]|[!！]\s*[?？]|에엑|헉|엥|뭐어/.test(said)) return 'surprise';
    if (/으윽|아야|아파|흑|ouch/i.test(said)) return 'sadness';
    if (/[!！]/.test(said)) return 'joy';
    return 'neutral';
}
const hashOf = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
// which of a feeling's pictures (smile1, smile2 …): fixed by the message, the speaker and which of their lines it is,
// so the face stays the same while the reply streams in, once it is done, and after a translator rewrites the words
function seedOf(p, who) {
    const box = p.closest('.mes'), id = box?.getAttribute('mesid') ?? '', all = [...(p.parentElement?.querySelectorAll(':scope > p.fl-say') ?? [])];
    const n = all.filter((x) => x !== p && x.dataset.flWho === who && (x.compareDocumentPosition(p) & 4)).length;   // their lines before this one
    return hashOf(`${id}|${who}|${n}`);
}
function face(p, name, me, feeling = '', emoji = '', loose = false) {
    if (cfg().pics === false) return;   // 🖼 pictures off: the name and the bubble stay
    const box = document.createElement('span'); box.className = 'fl-face'; box.setAttribute('aria-hidden', 'true');
    p.classList.add('has-face'); p.prepend(box);
    const put = (src) => { box.classList.remove('emo'); box.innerHTML = ''; const img = document.createElement('img'); img.src = src; img.onerror = () => { box.textContent = emoji || '💬'; box.classList.add('emo'); }; box.append(img); };
    const who = me ? ctx().name1 : name, card = me ? null : cardPic(name, loose);
    const seed = p.dataset.flWho ? seedOf(p, p.dataset.flWho) : hashOf(p.textContent);
    Object.assign(box.dataset, { flWho: who ?? '', flFeel: feeling, flSeed: String(seed), flOwn: card?.folder ?? '', flEmoji: emoji });   // so the face can be looked up again later
    if (me) {
        const src = document.querySelector('#chat .mes[is_user="true"] .avatar img')?.getAttribute('src');
        if (src) put(src); else { box.textContent = '🙂'; box.classList.add('emo'); }
    } else if (card) put(card.pic); else { box.textContent = emoji || '💬'; box.classList.add('emo'); }
    spriteFor(who, feeling, seed, card?.folder ?? '').then((s) => { if (s) { put(s); box.classList.add('sprite'); } });
}
// faces already drawn look again: pictures added in 「캐릭터 에셋」 since then show up on old messages too
// 🖼 the people of the newest reply stand on either side of the chat: the first one to speak on the left, the next on
// the right. Only the newest reply, only real sprites (a small avatar blown up looks wrong); nothing is kept.
let stageTimer = null;
const queueStage = () => { clearTimeout(stageTimer); stageTimer = setTimeout(renderStage, 150); };
async function renderStage() {
    const L = $('fl-stage-l'), R = $('fl-stage-r'); if (!L || !R) return;
    const m = meta(), off = () => { L.hidden = true; R.hidden = true; };
    if (!cfg().on || !hasChat() || !m?.setup || m.phoneOnly || cfg().stage !== true || cfg().pics === false || cfg().bubble === false) return off();   // (off unless switched on: the faces in the margins do this job)
    const mes = [...document.querySelectorAll('#chat .mes:not([is_user="true"])')].at(-1); if (!mes) return off();
    const by = new Map();
    for (const f of mes.querySelectorAll('.fl-face[data-fl-who]')) { const d = f.dataset; if (d.flWho && d.flWho !== ctx().name1 && !by.has(d.flWho)) by.set(d.flWho, { name: d.flWho, feel: d.flFeel, seed: Number(d.flSeed) || 0, own: d.flOwn }); }
    let who = [...by.values()].slice(0, 2);
    if (!who.length && m.setup.cast?.[0]) { const c0 = m.setup.cast[0].name; who = [{ name: c0, feel: 'neutral', seed: 0, own: cardPic(c0, true)?.folder ?? '' }]; }
    const src = await Promise.all(who.map((w) => spriteFor(w.name, w.feel, w.seed, w.own).catch(() => '')));
    const sh = $('sheld')?.getBoundingClientRect?.(), ph = ui.side ? $('fl-phone')?.getBoundingClientRect?.() : null;
    const put = (el, s, w, room, x) => {
        if (!s || !sh || room < 150 || innerWidth < 900) { el.hidden = true; return; }
        if (el.dataset.src !== s) { el.innerHTML = `<img src="${esc(s)}" alt="">`; el.dataset.src = s; }
        el.title = w.name; el.hidden = false;
        Object.assign(el.style, { left: `${x}px`, width: `${Math.min(room, 420)}px` });
    };
    put(L, src[0], who[0], sh ? sh.left - 16 : 0, sh ? Math.max(8, sh.left - 8 - Math.min(sh.left - 16, 420)) : 0);
    const edge = ph?.width ? ph.left : innerWidth;
    put(R, src[1], who[1], sh ? edge - sh.right - 16 : 0, sh ? sh.right + 8 : 0);
}
function refreshFaces() {
    for (const box of document.querySelectorAll('#chat .fl-face[data-fl-who]')) {
        const d = box.dataset;
        spriteFor(d.flWho, d.flFeel, Number(d.flSeed) || 0, d.flOwn).then((src) => {
            if (!src || box.querySelector('img')?.getAttribute('src') === src) return;
            box.innerHTML = ''; const img = document.createElement('img'); img.src = src; img.onerror = () => { box.textContent = d.flEmoji || '💬'; }; box.append(img); box.classList.add('sprite');
        });
    }
}

// ✏️ double-click a paragraph: a small bar to change it, add one under it or remove it (the stored text, even when translated)
let pTarget = null;
function onBlockEdit(e) {
    const p = e.target.closest('#chat .mes_text > p'), mes = p?.closest('.mes');
    if (!p || !mes || !cfg().on || !meta()) return;
    pTarget = { id: Number(mes.getAttribute('mesid')), i: [...p.parentElement.querySelectorAll(':scope > p')].indexOf(p) };
    const bar = $('fl-ptools'), r = p.getBoundingClientRect();
    bar.hidden = false;
    bar.style.top = `${Math.max(8, r.top - 44)}px`; bar.style.left = `${Math.min(innerWidth - 260, Math.max(8, r.left))}px`;
}
async function pTool(act) {
    $('fl-ptools').hidden = true;
    const c = ctx(), msg = c.chat?.[pTarget?.id]; if (!msg) return;
    const paras = String(msg.mes ?? '').split(/\n\s*\n/), i = pTarget.i;
    if (i < 0 || i >= paras.length) return toast('이 문단은 연필(메시지 편집)로 고쳐 주세요.');
    const P = c.Popup.show;
    if (act === 'p-edit') { const v = await P.input('✏️ 이 문단 고치기', '', paras[i], { rows: 6, wide: true }); if (typeof v !== 'string' || v === paras[i]) return; paras[i] = v.trim(); }
    else if (act === 'p-add') { const v = await P.input('➕ 아래에 문단 넣기', '이 문단 바로 아래에 들어가요. 대사면 [[이름]]을 앞에 붙여도 돼요.', '', { rows: 5, wide: true }); if (typeof v !== 'string' || !v.trim()) return; paras.splice(i + 1, 0, v.trim()); }
    else if (act === 'p-del') { if (!(await P.confirm('🗑 문단 지우기', '이 문단을 지울까요?'))) return; paras.splice(i, 1); }
    msg.mes = paras.filter((x) => x.trim()).join('\n\n');
    if (Array.isArray(msg.swipes) && msg.swipes[msg.swipe_id ?? 0] !== undefined) msg.swipes[msg.swipe_id ?? 0] = msg.mes;
    c.updateMessageBlock(pTarget.id, msg); saveChat();
}

// Untagged paragraphs with spoken lines in a reply that tags its speakers are my own character's.
const QUOTE = /["“”「『]/;
function decorate(el) {
    if (!el) return;
    if (msgrOn()) return bubbleMes(el);
    if (cfg().bubble === false) unmark(el); else decorateSay(el);
    if (cfg().imp === 'full') { if (el.dataset.flQ && !el.querySelector('.fl-q')) delete el.dataset.flQ; markQuotes(el); }
}
// 🗨️ speaker marks off (the default): the prose carries no [[marks]]. Who speaks in each paragraph that has quotation
// marks comes in the hidden report (say), in order; when the count lines up with what is on screen, those paragraphs get
// their name, bubble and face. When it does not (a paragraph merged or split on the way), the reply simply stays plain.
const koName = (list) => (list ?? []).find((n) => /[가-힣]/.test(n));
function decorateBySay(el) {
    const id = Number(el.closest('.mes')?.getAttribute('mesid')), msg = ctx().chat?.[id], say = msg?.extra?.fl?.say;
    if (!say?.length || msg.is_user || msg.is_system) return;
    const ps = [...el.querySelectorAll(':scope > p')];
    for (const p of ps) {
        if (!p.classList.contains('fl-say') || p.querySelector(':scope > .fl-who')) continue;
        p.classList.remove('fl-say', 'me', 'cont', 'has-face'); delete p.dataset.flWho; p.style.removeProperty('--fl-say-h'); p.querySelectorAll(':scope > .fl-face').forEach((x) => x.remove());
    }
    const text = (p) => [...p.childNodes].filter((n) => !(n.nodeType === 1 && (n.classList.contains('fl-who') || n.classList.contains('fl-face')))).map((n) => n.textContent).join('');
    const talk = ps.filter((p) => QUOTE.test(text(p)));
    let targets = talk.length === say.length ? talk : null;
    if (!targets) {   // counted on the stored text instead, when the screen has the same paragraphs
        const raw = String(msg.mes ?? '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean), idx = raw.map((t, i) => (QUOTE.test(t) ? i : -1)).filter((i) => i >= 0);
        if (raw.length === ps.length && idx.length === say.length) targets = idx.map((i) => ps[i]);
    }
    if (!targets) return;
    const m0 = meta(), cast = m0?.setup?.cast ?? [], user = ctx().name1 ?? '', mine = [user, ...(m0?.userAka ?? [])], ko = !!msg.extra?.display_text;
    let prev = '';
    targets.forEach((p, i) => {
        const who = say[i].name, c = cast.find((x) => x.name === who || (x.aka ?? []).includes(who)), me = mine.includes(who), key = me ? user : c?.name ?? who;
        if (p.classList.contains('fl-say')) { prev = key; return; }
        const tag = document.createElement('span'); tag.className = 'fl-who';
        const label = me ? ((ko && koName(m0?.userAka)) || user) : ((ko && koName(c?.aka)) || c?.name || who);
        tag.textContent = me ? label : `${c?.emoji ?? '💬'} ${label}`;
        p.classList.add('fl-say'); if (me) p.classList.add('me'); p.prepend(tag);
        p.dataset.flWho = key; p.style.setProperty('--fl-say-h', String(hashOf(key) % 360));
        if (key === prev) p.classList.add('cont'); prev = key;
        face(p, me ? null : key, me, say[i].feel, c?.emoji, !!c);
    });
}
// 💬 bubbles off: a reply that still carries [[Name|feeling]] marks shows without them, and nothing else is added
function unmark(el) {
    for (const p of el.querySelectorAll('p')) { const f = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode(); if (f && f.nodeValue.trimStart().startsWith('[[') && SAY.test(f.nodeValue)) f.nodeValue = f.nodeValue.replace(SAY, ''); }
}
function decorateSay(el) {
    if (el.textContent.includes('[[')) el.dataset.flTagged = '1';   // the marks are taken out once drawn; remember they were there
    if (!el.dataset.flTagged) return decorateBySay(el);
    // a streaming display or a translator may keep our paragraph and write the raw text back into it: the name and face
    // we put there are gone and the [[mark]] is back, but the paragraph still looks drawn. Such a paragraph is drawn again.
    for (const p of el.querySelectorAll('p.fl-say')) {
        if (p.querySelector(':scope > .fl-who')) continue;
        p.classList.remove('fl-say', 'me', 'cont', 'has-face', 'fl-auto'); delete p.dataset.flWho; p.style.removeProperty('--fl-say-h');
        p.querySelectorAll(':scope > .fl-face').forEach((x) => x.remove());
    }
    const cast = meta()?.setup?.cast ?? [], user = ctx().name1 ?? '';
    // a translator may have renamed the speakers on screen; the stored reply keeps them as the AI wrote them
    // a translator may rename people on screen (Law → 로우, my Luffy → 루피). Learned only when it is sure:
    // - the marks line up one to one (same count): where the stored text has me, the name on screen is mine too
    //   (and is taken back from anyone it was wrongly given to)
    // - else exactly one cast person missing on screen (under every name they have) and exactly one unknown name shown
    const m0 = meta(), mine = () => [user, ...(m0?.userAka ?? [])].filter(Boolean);
    {
        const id = Number(el.closest('.mes')?.getAttribute('mesid')), raw = String(ctx().chat?.[id]?.mes ?? '');
        const rawSeq = [...raw.matchAll(/\[\[([^\]|\n]{1,20})(?:\|[^\]\n]*)?\]\]/g)].map((x) => x[1].trim());
        const shownSeq = [...el.querySelectorAll('p')].map((p) => { const f = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode(), mm = f && SAY.exec(f.nodeValue); return mm && f.nodeValue.trimStart().indexOf('[[') === 0 ? mm[1].trim() : ''; }).filter(Boolean);
        const shown = new Set(shownSeq), known = (n) => cast.some((x) => x.name === n || (x.aka ?? []).includes(n));
        let changed = false;
        // Learned only when the whole reply agrees: every place the name shows is mine in the stored text, and the
        // reverse. A reply caught mid-swipe or mid-translation lines up wrong, and then nothing is learned.
        // (Before this, one such moment could hand a cast name like 로우 to me, and every line of theirs got my side.)
        const owner = (r) => (mine().includes(r) ? '@me' : (cast.find((x) => x.name === r || (x.aka ?? []).includes(r))?.name ?? ''));
        const agree = (n) => { const o = rawSeq.map((r, i) => (shownSeq[i] === n ? owner(r) : null)).filter((x) => x !== null); return o.length && o.every((x) => x && x === o[0]) ? o[0] : ''; };
        // one reply is proof enough when its other speakers show the two texts line up: every name on screen that is
        // already known sits on its own person in the stored text, and at least one such name is there
        const lined = rawSeq.length && rawSeq.length === shownSeq.length, same = (n, i) => { const o = owner(n); return o ? (o === owner(rawSeq[i]) ? 1 : -1) : 0; };
        const proof = lined && shownSeq.every((n, i) => same(n, i) >= 0) && shownSeq.some((n, i) => same(n, i) > 0);
        if (m0 && rawSeq.length && rawSeq.length === shownSeq.length) for (const n of new Set(shownSeq)) {
            const who = agree(n); if (!who) continue;
            if (who === '@me') {
                if (mine().includes(n) || cast.some((x) => x.name === n)) continue;
                if (!rawSeq.every((r, i) => !mine().includes(r) || shownSeq[i] === n || mine().includes(shownSeq[i]))) continue;
                if (cast.some((x) => (x.aka ?? []).includes(n))) continue;   // already someone else's name: never take it
                // and only once two different replies agree, so one bad moment can't do it
                const votes = (m0.akaVotes ??= {}), got = new Set(votes[n] ?? []); if (!got.has(String(id))) { got.add(String(id)); votes[n] = [...got].slice(-3); changed = true; }
                if (got.size < 2 && !proof) continue;
                delete votes[n];
                m0.userAka = [...(m0.userAka ?? []), n].slice(-4);
            } else if (m0.akaVotes?.[n]) { delete m0.akaVotes[n]; changed = true;   // a clean reply shows it is theirs: forget the stray vote
            } else if ((m0.userAka ?? []).includes(n) && n !== user) {
                // a name wrongly learned as mine shows up, the whole reply through, as one cast person: give it back
                m0.userAka = m0.userAka.filter((a) => a !== n);
                const c = cast.find((x) => x.name === who); if (c && !(c.aka ?? []).includes(n)) c.aka = [...(c.aka ?? []), n].slice(-4);
                changed = true;
            }
        }
        const seen = (n) => { const c = cast.find((x) => x.name === n || (x.aka ?? []).includes(n)); return [c?.name ?? n, ...(c?.aka ?? [])].some((a) => shown.has(a)); };
        const lost = [...new Set(rawSeq)].filter((n) => known(n) && !seen(n)), odd = [...shown].filter((n) => !known(n) && !mine().includes(n));
        const meGone = rawSeq.some((r) => mine().includes(r)) && !shownSeq.some((n) => mine().includes(n));   // my name changed too: not sure whose the odd one is
        if (!meGone && lost.length === 1 && odd.length === 1) { const c = cast.find((x) => x.name === lost[0] || (x.aka ?? []).includes(lost[0])); if (c) { c.aka = [...(c.aka ?? []), odd[0]].slice(-4); changed = true; } }
        if (changed) saveMeta();
    }
    // who speaks is read from the name on screen only (lining it up with the stored text gave people the wrong faces);
    // a name the story spells its own way (로우 for Law) is matched through the person's other names (aka)
    let k = el.querySelectorAll('p.fl-say:not(.fl-auto)').length, prevWho = [...el.querySelectorAll('p.fl-say')].at(-1)?.dataset.flWho ?? '';
    for (const p of el.querySelectorAll('p')) {
        if (p.classList.contains('fl-say')) continue;
        const first = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode(), m = first && SAY.exec(first.nodeValue);
        if (!m || first.nodeValue.trimStart().indexOf('[[') !== 0) {
            if (user && !m && QUOTE.test(p.textContent) && !p.closest('.mes[is_user="true"]')) {
                const tag = document.createElement('span'); tag.className = 'fl-who'; tag.textContent = user;
                p.classList.add('fl-say', 'me', 'fl-auto'); p.dataset.flWho = user; p.prepend(tag); face(p, null, true, guessFeel(p.textContent));
            }
            continue;
        }
        first.nodeValue = first.nodeValue.replace(SAY, '');
        const who = m[1].trim(), real = who; k++;
        const same = (n) => (x) => x.name === n || (x.aka ?? []).includes(n), loose = (n) => (x) => n.length >= 2 && x.name.length >= 2 && (x.name.includes(n) || n.includes(x.name));
        const c = cast.find(same(who)) ?? cast.find(same(real)) ?? cast.find(loose(who)) ?? cast.find(loose(real));
        const me = mine().includes(real) || mine().includes(who);   // my own character (under any name a translator gave): the right side, like a sent message
        const tag = document.createElement('span');
        tag.className = 'fl-who'; tag.textContent = me ? who : `${c?.emoji ?? '💬'} ${who}`;
        p.classList.add('fl-say'); if (me) p.classList.add('me'); p.prepend(tag);
        // each speaker a colour of their own (from the name), and a run of the same speaker shows the face once
        const key = me ? user : c?.name ?? who; p.dataset.flWho = key; p.style.setProperty('--fl-say-h', String(hashOf(key) % 360));
        if (key === prevWho) p.classList.add('cont'); prevWho = key;
        face(p, me ? null : (c?.name ?? real), me, (m[2] ?? '').trim().toLowerCase(), c?.emoji, !!c);
    }
}
const decorateAll = () => { if (!cfg().on || !meta()) return; document.querySelectorAll('#chat .mes:not([is_user="true"]) .mes_text').forEach(decorate); if (msgrOn()) document.querySelectorAll('#chat .mes[is_user="true"] .mes_text').forEach(bubbleMes); };
// 📱 messenger mode: each line of a message is a bubble, like the phone; *a line in italics* stays outside, as narration
const msgrOn = () => { const c = cfg(); return !!(c.on && c.msgr && c.range === 'one' && c.imp !== 'full' && meta()?.setup); };   // (a novel written for both leads is never a messenger window)
function bubbleMes(el) {
    if (!el || el.querySelector(':scope > .fl-mbox') || !el.textContent.trim()) return;
    const me = el.closest('.mes')?.getAttribute('is_user') === 'true', lines = [];
    const ps = el.querySelectorAll(':scope > p');
    for (const p of ps.length ? ps : [el]) {
        for (const part of p.innerHTML.split(/<br\s*\/?>|\n/i)) {
            const box = document.createElement('div'); box.innerHTML = part;
            const text = box.textContent.trim(); if (!text) continue;
            const only = (box.children.length === 1 && /^(EM|I)$/.test(box.children[0].tagName) && box.children[0].textContent.trim() === text) || /^\*[^*]+\*$/.test(text);
            lines.push({ html: part.trim(), text, narr: only });
        }
    }
    if (!lines.length) return;
    const html = lines.map((l) => {
        if (l.narr) return `<div class="fl-narr">${l.html}</div>`;
        const r = readLine(l.text);
        const body = r.kind === 'unsent' ? '<span class="fl-unsent">🚫 삭제된 메시지입니다</span>' : r.kind ? `<span class="fl-card-att"><i>${ATTACH[r.kind] ?? '📎'}</i><span><small>${esc(PREVIEW[r.kind] ?? r.kind)}</small>${esc(r.t)}</span></span>` : l.html;
        return `<div class="fl-msg${me ? ' me' : ''}"><span class="fl-bub${me ? ' me' : ''}${r.kind ? ' att' : ''}${!r.kind && bigEmoji(l.text) ? ' big' : ''}">${body}</span></div>`;
    }).join('');
    el.innerHTML = `<div class="fl-mbox">${html}</div>`;
}
// a mode that draws the chat differently: SillyTavern draws the messages again, then we decorate them
function redrawChat() {
    const c = ctx();
    try { (c.chat ?? []).forEach((m, i) => { if (document.querySelector(`#chat .mes[mesid="${i}"]`)) c.updateMessageBlock(i, m); }); } catch (e) { /* drawing only */ }
    document.querySelectorAll('#chat .mes_text').forEach((x) => { delete x.dataset.flQ; delete x.dataset.flTagged; });
    setTimeout(decorateAll, 50);
}
// 📖 full impersonation: spoken lines get a soft colour (only the drawn copy)
const QUOTES = /("[^"\n]{1,400}"|“[^”\n]{1,400}”|「[^」\n]{1,400}」|『[^』\n]{1,400}』)/;
function markQuotes(el) {
    if (!el || el.dataset.flQ || el.querySelector('.fl-mbox')) return;
    el.dataset.flQ = '1';
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (QUOTES.test(n.nodeValue) && !n.parentElement.closest('.fl-q, .fl-who, .fl-face')) nodes.push(n);
    for (const n of nodes) {
        const frag = document.createDocumentFragment();
        for (const [k, part] of n.nodeValue.split(QUOTES).entries()) {
            if (!part) continue;
            if (k % 2) { const q = document.createElement('span'); q.className = 'fl-q'; q.textContent = part; frag.append(q); } else frag.append(part);
        }
        n.replaceWith(frag);
    }
}

// A MutationObserver runs before the next paint, so the cut is never seen; our own removals end the loop.
let cutting = false;
const queueCut = (records = []) => {
    if (cutting || !cfg().on || !meta()) return; cutting = true;
    try {
        const last = $('chat')?.querySelector(':scope > .mes:last-of-type');
        if (last && last.getAttribute('is_user') !== 'true') { cutDrawn(last.querySelector('.mes_text')); decorate(last.querySelector('.mes_text')); }
        // any other reply redrawn in place (a translator, an edit) gets its speech blocks back
        const seen = new Set([last]);
        for (const r of records) {
            const mes = (r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest?.('.mes');
            if (!mes || seen.has(mes) || mes.getAttribute('is_user') === 'true') continue;
            seen.add(mes); decorate(mes.querySelector('.mes_text'));
        }
    } catch (e) { /* drawing only */ } finally { cutting = false; }
};

// 💘 → 📲 while the Fling window is open, someone from the story may text {{user}} out of the blue. They know nothing of
// Fling; it is only bad (or good) timing. Follows ⚙️ 📲 선톡: off means never. One side call when it happens.
let flingReachAt = 0;
async function flingReach() {
    try {
        if (!$('fate')?.classList.contains('open')) return;
        const s = cfg(), m = meta(), st = cur();
        if (!s.on || !m?.setup || !st || m.phoneOnly || m.ooc || (s.reach ?? 'off') === 'off' || ui.pbusy || generating()) return;
        if (Date.now() - flingReachAt < 8 * 60000 || Math.random() > 0.15) return;
        const here = new Set(s.range === 'world' ? st.here ?? [] : []), gone = new Set(m.gone ?? []);
        const pool = castOn(m.setup).filter((c) => !here.has(c.name) && !gone.has(c.name));
        if (!pool.length) return;
        // someone closer is likelier to be the one who writes
        let r = Math.random() * pool.reduce((n, c) => n + 5 + (st.like?.[c.name] ?? c.like ?? 10), 0), who = pool[0].name;
        for (const c of pool) { r -= 5 + (st.like?.[c.name] ?? c.like ?? 10); if (r <= 0) { who = c.name; break; } }
        flingReachAt = Date.now();
        const thread = ((m.phone ??= {})[who] ??= []), before = thread.length;
        await reply(who, { reach: true });
        const got = thread.slice(before).filter((x) => !x.me).at(-1);
        if (got) { banner({ kind: 'text', icon: '💬', from: who, msg: got.ko || got.t || lineOf(got) }); saveMeta(); refresh(); }
    } catch (e) { /* next time */ }
}
async function syncPreset() {
    try {
        const oai = ctx().chatCompletionSettings, mine = (oai?.prompts ?? []).filter((p) => ['main', 'nsfw', 'jailbreak'].includes(p.identifier) && String(p.name ?? '').startsWith('🌸 첫사랑'));
        if (!mine.length) return;   // another preset is loaded: nothing of ours to keep
        const url = new URL('./extras/첫사랑 세트.json', import.meta.url).href, file = await (await fetch(url, { cache: 'no-cache' })).json();
        const fresh = Object.fromEntries((file.prompts ?? []).filter((p) => ['main', 'nsfw', 'jailbreak'].includes(p.identifier)).map((p) => [p.identifier, String(p.content ?? '')]));
        const rev = String(hashOf(JSON.stringify(fresh)));
        if (cfg().presetRev === rev) return;   // already brought up to this version (later hand edits are left alone)
        let n = 0; for (const p of mine) if (fresh[p.identifier] && p.content !== fresh[p.identifier]) { p.content = fresh[p.identifier]; n++; }
        cfg().presetRev = rev; saveCfg();
        if (n) toast(`🌸 프리셋의 첫사랑 프롬프트 ${n}개를 새 내용으로 맞췄어요`);
    } catch (e) { console.warn('[first-love] preset sync', e); }
}
function mount() {
    if ($('fl-top')) return;
    const sheld = $('sheld'), chatEl = $('chat'), form = $('form_sheld');
    if (!sheld || !chatEl || !form) return;
    // the themes' lettering: Jua, Gaegu, Gowun Dodum (Google Fonts) and Galmuri (pixel), all free-licensed
    const mk = (tag, id) => { const el = document.createElement(tag); el.id = id; el.hidden = true; return el; };
    sheld.insertBefore(mk('div', 'fl-top'), chatEl);
    // sits right on top of the input card, full width, so other bars above it never split the two
    const dock = mk('div', 'fl-dock'), card = $('send_form');
    if (card?.parentNode === form) form.insertBefore(dock, card); else form.insertBefore(dock, form.firstChild);
    document.body.append(mk('div', 'fl-sheet'), mk('aside', 'fl-phone'), mk('div', 'fl-roll'), mk('div', 'fl-stage-l'), mk('div', 'fl-stage-r'));
    globalThis.addEventListener?.('resize', queueStage);
    const bn = document.createElement('div'); bn.id = 'fl-banners'; document.body.append(bn);
    const pt = mk('div', 'fl-ptools'); pt.innerHTML = '<button data-act="p-edit">✏️ 수정</button><button data-act="p-add">➕ 아래에 추가</button><button data-act="p-del">🗑 삭제</button>';
    pt.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) pTool(b.dataset.act); });
    document.body.append(pt);
    document.addEventListener('mousedown', (e) => { if (!e.target.closest('#fl-ptools')) pt.hidden = true; });
    new MutationObserver(queueCut).observe(chatEl, { childList: true, subtree: true, characterData: true });
    chatEl.addEventListener('dblclick', onBlockEdit);
    globalThis.addEventListener?.('focus', () => { if (!cfg().on || !meta()) return; spriteCache.clear(); refreshFaces(); });
    document.addEventListener('keydown', (e) => {   // Esc closes what First Love opened, newest first (never while typing in SillyTavern's own box)
        if (e.key !== 'Escape' || e.target?.id === 'send_textarea' || document.querySelector('dialog[open]') || $('fate')?.classList.contains('open')) return;   // (an open Fling window takes Esc first)
        if (!$('fl-ptools').hidden) { $('fl-ptools').hidden = true; return; }
        if (ui.sheet) { closeSheet(); return; }
        if (ui.attach || ui.bub != null || ui.sel || ui.room) { ui.attach = false; ui.bub = null; ui.sel = null; ui.room = null; renderPhone(); return; }
        if (ui.side) { ui.side = ''; refresh(); }
    });
    for (const id of ['fl-top', 'fl-dock', 'fl-sheet', 'fl-phone']) { $(id).addEventListener('click', onClick); $(id).addEventListener('submit', onSubmit); }
    $('fl-phone').addEventListener('change', onEdit);
    // 📌 the pinned author's note: kept when the box is left; written in Korean, it goes out in English
    $('fl-sheet').addEventListener('change', (e) => { const t = e.target.closest?.('[data-anote]'); if (!t) return; const mm = meta(true); if (!mm) return; const v = String(t.value).trim().slice(0, 2000); if (v) mm.anote = { t: v }; else delete mm.anote; saveMeta(); refreshPrompts(); noteEn(); });
    for (const ev of ['pointerdown', 'pointerup', 'pointerleave', 'pointercancel', 'contextmenu']) $('fl-phone').addEventListener(ev, onPress);
    $('themes')?.addEventListener('change', followStTheme);
    // the one switch that lives in SillyTavern's own Extensions panel, so the set can always be turned back on
    $('extensions_settings2')?.insertAdjacentHTML('beforeend', '<div class="extension_settings"><label class="checkbox_label"><input id="fl-on" type="checkbox"><span>첫사랑 세트 켜기</span></label></div>');
    const on = $('fl-on'); if (on) { on.checked = cfg().on; on.addEventListener('change', () => { cfg().on = on.checked; saveCfg(); refresh(); }); }
}

// 🪄 전개지시M also adds directions; both at once can pull two ways. A hint, once per chat, only when its text really went in.
function hintDirections(data) {
    try {
        const m = meta(), dm = ctx().extensionSettings?.['Direction-Manager-DB'];
        if (!cfg().on || !m?.setup || m.dmHint || !dm?.extensionEnabled) return;
        const heads = Object.values(dm.directionPrompt ?? {}).map((t) => String(t ?? '').split('{{direction}}')[0].trim().slice(-40)).filter((x) => x.length >= 8);
        const msgs = data?.chat ?? data?.messages ?? [];
        if (!heads.length || !msgs.some((x) => heads.some((h) => String(x?.content ?? '').includes(h)))) return;
        m.dmHint = true; saveMeta();
        toast('🪄 전개지시M의 지시도 이 챗에 들어가고 있어요. 첫사랑 🎬 지시와 겹치면 한쪽만 쓰는 게 좋아요.', 'warning');
    } catch (e) { /* a hint only */ }
}
// 📱 the phone lives in src/phone.js; it gets what it shares with this file
const { appStranger, meetAct, phonePlans, goneAdd, snsSync, snsDrop, snsAct, snsSubmit, snsEdit, PREVIEW, addContact, attach, bubTool, callToggle, deliverDue, dropGone, giftFromBag, missedCall, newText, onPress, phoneLatest, phoneLines, phoneSend, phoneTarget, phoneWho, receive, redoReply, renameContact, renderPhone, reply, ringAct, roomAct, selAct, sendMoney, syncPhone, textFromChoices, threadNote, tick, undoDrop, unreadAll, koView, shown } = makePhone({ $, banner, card, cardPic, cfg, ctx, cur, esc, face, hasChat, keep, lastFl, luckToday, meta, money, names, refresh, renderDock, renderTop, saveMeta, settingsPage, side, toast, ui, spriteFor });

// ---------- /fl-… commands, for quick replies and scripts ----------
function slashCommands() {
    const c = ctx(), P = c.SlashCommandParser, C = c.SlashCommand, A = c.SlashCommandNamedArgument, U = c.SlashCommandArgument, T = c.ARGUMENT_TYPE;
    if (!P?.addCommandObject || !C?.fromProps) return;
    const ready = () => cfg().on && !!meta();
    const named = (name, desc, req = false) => (A?.fromProps ? A.fromProps({ name, description: desc, typeList: [T?.STRING ?? 'string'], isRequired: req }) : null);
    const unnamed = (desc) => (U?.fromProps ? U.fromProps({ description: desc, typeList: [T?.STRING ?? 'string'], isRequired: false }) : null);
    const add = (props) => { try { P.addCommandObject(C.fromProps({ ...props, namedArgumentList: (props.namedArgumentList ?? []).filter(Boolean), unnamedArgumentList: (props.unnamedArgumentList ?? []).filter(Boolean) })); } catch (e) { console.warn('[first-love] command', props.name, e); } };
    add({ name: 'fl-text', helpString: '첫사랑 폰: 그 사람에게 문자를 보내요. reply=false면 답장 없이.', namedArgumentList: [named('name', '받는 사람', true), named('reply', 'false면 답장 없이')], unnamedArgumentList: [unnamed('내용')],
        callback: async (a, text) => { if (!ready() || !a.name || !String(text ?? '').trim()) return ''; const q = ui.quiet; ui.quiet = String(a.reply) === 'false'; await phoneSend(String(text), a.name); ui.quiet = q; return 'ok'; } });
    add({ name: 'fl-get', helpString: '첫사랑 폰: 그 사람이 보낸 문자로 넣어요. [money] [gift] 같은 태그도 돼요.', namedArgumentList: [named('name', '보낸 사람', true)], unnamedArgumentList: [unnamed('내용')],
        callback: async (a, text) => {
            const m = meta(); if (!ready() || !m || !a.name || !String(text ?? '').trim()) return '';
            const x = newText({ me: false, ...readLine(String(text).slice(0, 300)) }); (m.phone[a.name] ??= []).push(x);
            if (receive(x, a.name)) keep();
            if (!(ui.side === 'phone' && ui.who === a.name)) { (m.unreadBy ??= {})[a.name] = (m.unreadBy[a.name] ?? 0) + 1; banner({ kind: 'text', icon: '💬', from: a.name, msg: x.kind ? PREVIEW[x.kind] ?? x.t : x.t }); }
            saveMeta(); refresh(); return 'ok';
        } });
    add({ name: 'fl-time', helpString: '첫사랑: 시계를 그만큼 앞으로 (분). ⏳ 흐름 모드에서는 안 돼요.', unnamedArgumentList: [unnamed('분')],
        callback: async (_, mins) => { if (!ready()) return ''; if (cfg().time === 'flow') return 'flow mode: time only moves by turns'; const n = Math.round(Number(mins)); if (!(n > 0)) return ''; tick(Math.min(n, 1440)); refreshPrompts(); return clockText(cur()); } });
    add({ name: 'fl-state', helpString: '첫사랑: 지금 상태를 JSON 글자로 돌려줘요(시간 · 장소 · 돈 · 호감 · 가방).', returns: 'JSON',
        callback: async () => { const s = cur(); if (!ready() || !s) return ''; return JSON.stringify({ day: s.day, time: hhmm(s.min), loc: s.loc, mood: s.mood, money: s.money, like: s.like, bag: s.bag, stats: s.stats }); } });
}

/* 🎛 퀵: one small button beside the input. Tapped, a little card with three rows: 사칭 · 분량 · 선택지. Nothing else.
   (Other extensions' wand items stay in SillyTavern's wand menu; an older version moved them here, so they are sent back.) */
const OLD_REMOTE_IDS = ['luffy_law_forge_wand', 'luffy_law_forge_sync_wand', 'luffy_law_forge_skip_wand', 'luffy_law_forge_solo_wand', 'stcm_wand'];
const QUICK = [
    ['imp', '사칭', [['none', '없음'], ['light', '살짝'], ['full', '전부'], ['talk', '대화']]],
    ['len', '분량', [['short', '짧게'], ['mid', '보통'], ['long', '길게']]],
    ['choiceWhen', '선택지', [['every', '매 답'], ['fork', '갈림길'], ['off', '끔']]],
];
let remoteWatch = false;
function remoteQuick() {
    const s = cfg(), numbers = Number(s.chars) > 0 || Number(s.para) > 0;
    const now = (k) => (k === 'len' ? (numbers ? '' : s.len) : s[k]);
    return QUICK.map(([k, label, opts]) => `<div class="fl-rrow"><span>${label}</span><div class="fl-seg">${opts.map(([v, l]) => `<button class="${now(k) === v ? 'on' : ''}" data-act="${k === 'len' ? 'rlen' : 'set'}" data-k="${k}" data-v="${esc(JSON.stringify(v))}">${l}</button>`).join('')}</div></div>`).join('');
}
function remote() {
    const menu = $('extensionsMenu'); let box = $('fl-remote');
    if (menu) for (const id of OLD_REMOTE_IDS) { const n = $(id); if (n && n.parentElement !== menu) menu.appendChild(n); }   // back where they belong
    if (!remoteWatch) {
        remoteWatch = true;
        if (globalThis.ResizeObserver && $('form_sheld')) new ResizeObserver(placeRemote).observe($('form_sheld'));
        if ($('fl-phone')) new MutationObserver(placeRemote).observe($('fl-phone'), { attributes: true, attributeFilter: ['hidden'] });
        globalThis.addEventListener?.('resize', placeRemote);
        document.addEventListener('pointerdown', (e) => { const bx = $('fl-remote'); if (ui.remote && bx && !bx.contains(e.target)) { ui.remote = false; remote(); } }, true);   // a tap elsewhere closes it
    }
    const want = !!(cfg().on && hasChat() && meta() && !meta()?.phoneOnly);
    if (!want) { ui.remote = false; box?.remove(); return; }
    if (!box) {
        box = document.createElement('div'); box.id = 'fl-remote';
        box.innerHTML = '<div class="fl-rpanel" hidden></div><button class="fl-rbtn" data-act="remote" title="퀵 설정" aria-label="퀵 설정"><i class="fa-solid fa-sliders"></i></button>';
        document.body.append(box);
        box.addEventListener('click', onClick);
    }
    const panel = box.querySelector('.fl-rpanel'); panel.hidden = !ui.remote;
    box.querySelector('.fl-rbtn').classList.toggle('on', !!ui.remote);
    if (ui.remote) { const q = remoteQuick(); if (panel._h !== q) { panel._h = q; panel.innerHTML = q; } }
    placeRemote(); globalThis.requestAnimationFrame?.(() => globalThis.requestAnimationFrame?.(placeRemote));
}
// beside the input card when there is room, otherwise at the right edge just above it (and never under the phone)
function placeRemote() {
    const box = $('fl-remote'), form = $('form_sheld'); if (!box || !form) return;
    const r = form.getBoundingClientRect(), w = box.querySelector('.fl-rbtn')?.offsetWidth || 36, ph = $('fl-phone');
    const edge = ph && !ph.hidden ? ph.getBoundingClientRect().left : globalThis.innerWidth;
    const out = edge - r.right >= w + 20;
    box.style.visibility = !out && ph && !ph.hidden && !ui.remote ? 'hidden' : '';
    box.style.left = `${Math.round(out ? r.right + 10 : edge - w - 8)}px`;
    box.style.bottom = `${Math.round(globalThis.innerHeight - (out ? r.bottom - 6 : r.top - 8))}px`;
}

(function init() {
    const { eventSource, event_types } = ctx();
    eventSource.on(event_types.APP_READY, () => { trButton(); mount(); refresh(); slashCommands(); syncPreset(); setInterval(flingReach, 45000)?.unref?.(); setTimeout(trTakeOver, 4000); });
    eventSource.on(event_types.CHAT_CHANGED, onChanged);
    if (event_types.CHAT_COMPLETION_PROMPT_READY) (typeof eventSource.makeLast === 'function' ? eventSource.makeLast : eventSource.on).call(eventSource, event_types.CHAT_COMPLETION_PROMPT_READY, hintDirections);
    eventSource.on(event_types.GENERATION_STOPPED, onStopped);
    // the hidden report must be gone before any other extension reads the reply (a memory extension would file it)
    if (typeof eventSource.makeFirst === 'function') eventSource.makeFirst(event_types.MESSAGE_RECEIVED, onReceived); else eventSource.on(event_types.MESSAGE_RECEIVED, onReceived);
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, onRendered);
    eventSource.on(event_types.USER_MESSAGE_RENDERED, (id) => {
        if (once.showKo) { const c = ctx(), msg = c.chat?.[id]; if (msg && msg.is_user) { msg.extra = { ...(msg.extra ?? {}), display_text: once.showKo }; try { c.updateMessageBlock(Number(id), msg); c.saveChat?.(); } catch (e) { /* shown as sent */ } } once.showKo = ''; }
        ui.asked = null; renderDock(); if (msgrOn()) bubbleMes(document.querySelector(`#chat .mes[mesid="${id}"] .mes_text`)); });
    eventSource.on(event_types.MESSAGE_SWIPED, (id) => { ui.asked = null; trSync(Number(id)); if (cfg().on && meta() && Number.isInteger(Number(id))) { syncPhone(Number(id)); snsSync(Number(id)); saveMeta(); } refresh(); });
    eventSource.on(event_types.MESSAGE_DELETED, () => { ui.asked = null; if (meta()) { dropGone(); snsDrop(); } refresh(); });
    eventSource.on(event_types.MESSAGE_EDITED, (id) => { ui.asked = null; trSync(Number(id), true); refresh(); });
})();

