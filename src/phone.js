// 첫사랑 · the phone: messenger, its clock, deleting, calls, and the other apps' screens.
// Split out of index.js as is; index.js hands over what it shares (makePhone at the end of index.js).
import { STAGES, PLATONIC, isPlatonic, stageOf, nextStage, TOUCH_KO, TOUCH_ICON, FEEL_KO, ROMANCE, MOVE_KO, pairOf, atText, lineOf, readLine, addMin, gap, waitOf, likeLine, bumpLike, amountOf, logMoney, addItem, hhmm, ATTACH, bigEmoji, agoText, meetOf, meetText } from './state.js';
import { phonePrompt, memoryOf } from './prompt.js';

export function makePhone(env) {
    const { $, banner, card, cardPic, cfg, ctx, cur, esc, face, hasChat, keep, lastFl, luckToday, meta, money, names, refresh, renderDock, renderTop, saveMeta, settingsPage, side, toast, ui, spriteFor } = env;

    // ---------- prompts ----------
    function phoneLines() {
        const m = meta(), s = cur(), c = cfg();
        if (!m?.phone || !s) return [];
        const here = new Set(s.here ?? []), first = m.setup?.cast?.[0]?.name;
        // the threads touched most recently, present or not (the story can answer a text from afar)
        return Object.entries(m.phone).filter(([, t]) => t?.length).sort((a, b) => (b[1].at(-1)?.at ?? 0) - (a[1].at(-1)?.at ?? 0)).slice(0, 3)
            .map(([name, t]) => {
                const real = m.contactAs?.[name], note = m.threadNote?.[name];
                return { name: `${name}${real ? ` (secretly ${real})` : ''}${note ? ` [about this thread: ${note}]` : ''}`, here: real ? null : here.has(name) || (c.range === 'one' && name === first), lines: t.slice(-6).map((x) => `${atText(x.when)}${x.me ? '{{user}}' : name}: ${lineOf(x)}`) };
            });
    }
    // The phone shows what the current swipe of each reply sent; entries carry the reply's id («mes»)
    function syncPhone(id) {
        const m = meta(), msg = ctx().chat?.[id]; if (!m) return;
        for (const [n, t] of Object.entries(m.phone ?? {})) {
            m.phone[n] = t.filter((x) => x.mes !== id);
            if (!m.phone[n].length && t.length && t.every((x) => x.mes === id)) delete m.phone[n];   // a chat that only that reply had started
        }
        m.alerts = (m.alerts ?? []).filter((a) => a.mes !== id);
        const fl = msg?.extra?.fl, at = fl?.after ?? cur() ?? {};
        for (const x of fl?.got ?? []) {
            const when = { day: at.day ?? 1, min: at.min ?? 0 };
            if (x.kind !== 'app' && x.from) {
                if (x.app && !m.contactApp?.[x.from]) (m.contactApp ??= {})[x.from] = x.app;   // where they write from, shown under their name
                if (x.app) m.alerts.push({ ...x, kind: 'app', ...when, mes: id });   // and the app's own notice in the bell list
                (m.phone[x.from] ??= []).push({ me: false, ...readLine(x.msg), ...(x.ko ? { ko: x.ko } : {}), at: Date.now(), when, mes: id, ...(x.kind === 'call' ? { call: true } : {}), ...(x.got ? { got: x.got } : {}) });
                m.phone[x.from] = m.phone[x.from].slice(-80);
            } else m.alerts.push({ ...x, ...when, mes: id });
        }
        m.alerts = m.alerts.slice(-10);
    }
    // after a delete, texts from replies that are gone go too
    function dropGone() {
        const m = meta(), n = (ctx().chat ?? []).length; if (!m) return;
        for (const [k, t] of Object.entries(m.phone ?? {})) { const left = t.filter((x) => !(x.mes >= n) && !(x.pos >= n)); if (left.length || !t.length) m.phone[k] = left; else delete m.phone[k]; }
        for (const [k, list] of Object.entries(m.pending ?? {})) { m.pending[k] = list.filter((x) => !(x.pos >= n)); if (!m.pending[k].length) delete m.pending[k]; }
        m.alerts = (m.alerts ?? []).filter((a) => !(a.mes >= n));
        saveMeta();
    }
    function textFromChoices(t, who, ko = '') {
        ui.asked = null; ui.side = 'phone'; ui.tab = 'talk'; ui.who = who;
        const m = meta(); if (m) { m.bellNew = 0; (m.unreadBy ??= {})[who] = 0; }
        refresh(); phoneSend(t, who, ko);
    }
    async function phoneSend(text, who = phoneWho(), ko = '') {
        const m = meta(true);
        if (!m || !who || !text.trim()) return;
        tick(1);
        if (m.pending?.[who]) delete m.pending[who];   // a new text: whatever they were going to send late, they answer this instead
        const q = ui.quote?.who === who ? { t: ui.quote.t, who: ui.quote.from } : null; ui.quote = null;
        (m.phone[who] ??= []).push(newText({ me: true, ...readLine(text.trim().slice(0, 300)), ...(ko ? { ko } : {}), ...(q ? { quote: q } : {}), ...(ui.call ? { call: true } : {}) }));
        saveMeta(); renderPhone(); if (!ui.quiet) reply(who);
    }
    // ---------- ⏱ texting takes time, on the game's clock ----------
    // the chat message a text came after: deleting that message takes the text with it
    const anchor = () => (ctx().chat ?? []).findLastIndex((x) => !x.is_system);
    const newText = (o) => ({ at: Date.now(), when: stamp(), pos: anchor(), ...o });
    // minutes spent on the phone move the clock of the state now (the newest reply's, or the starting sheet)
    function tick(mins) {
        const s = cur(); if (!s || !(mins > 0)) return;
        addMin(s, mins); keep(); deliverDue(s); renderTop();
    }
    // the latest time on any text the phone itself wrote (not one a story reply brought)
    function phoneLatest() {
        let latest = null;
        for (const t of Object.values(meta()?.phone ?? {})) for (const x of t ?? []) if (x.mes == null && x.when && (!latest || gap(x.when, latest) > 0)) latest = x.when;
        return latest;
    }
    // a late answer waits for its time, then lands like a new text: a banner, an unread count
    function deliverDue(now, mes) {
        const m = meta(); if (!m?.pending || !now) return;
        for (const [who, list] of Object.entries(m.pending)) {
            const due = list.filter((x) => gap(now, x.due) >= 0); if (!due.length) continue;
            m.pending[who] = list.filter((x) => !due.includes(x)); if (!m.pending[who].length) delete m.pending[who];
            const t = (m.phone[who] ??= []); let got = false;
            for (const d of due) {
                const pr = pairOf(d.t), r = { ...readLine(pr.en), ...(pr.ko ? { ko: pr.ko } : {}) };
                if (r.kind === 'react') { const lastMe = t.findLast((x) => x.me); if (lastMe) lastMe.react = r.t; continue; }
                const x = { me: false, ...r, at: Date.now(), when: { ...d.due }, pos: mes ?? anchor() };
                t.push(x); got = receive(x, who, now) || got;
                if (ui.side !== 'phone' || ui.who !== who) { (m.unreadBy ??= {})[who] = (m.unreadBy[who] ?? 0) + 1; }
            }
            t.forEach((x) => { if (x.me) x.seen = true; });
            const last = t.at(-1);
            if (!(ui.side === 'phone' && ui.who === who)) setTimeout(() => banner({ kind: 'text', icon: '💬', from: who, msg: last.kind ? PREVIEW[last.kind] ?? last.t : last.ko || last.t }), 300);
            if (got && mes == null) keep();
        }
        saveMeta(); renderPhone(); renderDock();
    }
    // the other side answers (or leaves it on read), through the helper AI when one is chosen
    async function reply(who, opt = {}) {
        const m = meta(), c = contacts().find((x) => x.name === who), thread = m?.phone?.[who];
        if (!c || !thread || ui.pbusy) return;
        thread.forEach((x) => { delete x.fail; });
        const lastMe = thread.findLast((x) => x.me); if (lastMe) delete lastMe.read;
        const chatId = ctx().getCurrentChatId?.();
        if (m.pending?.[who]) delete m.pending[who];
        ui.pbusy = true; renderPhone();
        const startLen = thread.length; let during = 0;
        try {
            const stranger = appStranger(who);   // 🔒 met only on the app: the story is left out
            const story = stranger ? '' : (ctx().chat ?? []).filter((x) => !x.is_system).slice(-6).map((x) => `${x.name}: ${x.mes}`).join('\n\n').slice(-8000);   // the latest part of the last six, so a long chat stays light
            let persona = ''; try { persona = String(ctx().getCharacterCardFields?.()?.persona ?? '').slice(0, 600); } catch (e) { /* no persona */ }
            // 📚 long-term memory (Memoria's notes, when it is installed): only the lines that name this person, so nothing they were not part of reaches them
            const memory = stranger ? '' : memoryOf(ctx().extensionPrompts, [who, c.real, ...(m.setup?.cast?.find((x) => x.name === who)?.aka ?? [])]);
            const lang = cfg().lang || 'Korean', pair = lang !== 'Korean' && koView(), meLast = thread.findLast((x) => x.me && !x.kind);
        const { sys, prompt } = phonePrompt({ c, names: names(), story, thread, bond: { v: cur()?.like?.[who], B: cur()?.bond?.[who] }, secrets: cur()?.secrets, life: cur()?.life?.[who], away: (m.seen ?? []).filter((e) => !(e.here ?? []).includes(who) && !String(e.t).toLowerCase().includes(String(who).toLowerCase())).slice(-4).map((e) => e.t), lang: cfg().lang || 'Korean', like: cfg().likeMode ?? '', call: ui.call, readOk: cfg().readOk !== false, world: m.setup?.world, persona, memory, note: [m.threadNote?.[who], snsNote(who)].filter(Boolean).join(' '), now: stamp(), stranger, nudge: !!opt.nudge, reach: !!opt.reach, ring: !!opt.ring, missed: !!opt.missed, pair, translateMe: pair && !!meLast && /[가-힣]/.test(meLast.t ?? '') && !meLast.en && !meLast.ko });
            // without a helper connection the phone shares the main one: wait for a story reply in progress to finish first
            for (let i = 0; !cfg().aux && storyRunning() && i < 240; i++) await new Promise((r) => setTimeout(r, 500));
            const res = await side(sys, prompt);
            during = thread.slice(startLen).filter((x) => x.me).length;   // texts the person sent while waiting
            if (ctx().getCurrentChatId?.() !== chatId) { ui.pbusy = false; toast('다른 챗으로 옮겨서 그 답장은 버렸어요.'); return; }
            const strip = (x) => x.replace(/^[^:\n\[(]{1,40}:\s*/, '').trim();
            const raw = String(res ?? '').split('\n').map(strip).filter(Boolean), enLine = raw.find((x) => /^\[en\]/i.test(x));
        if (enLine) { const me = thread.findLast((x) => x.me && !x.kind); if (me) me.en = enLine.replace(/^\[en\]\s*/i, '').slice(0, 300); }
        let lines = raw.filter((x) => x !== enLine).map(waitOf).map((w) => ({ ...w, text: strip(w.text) })).filter((w) => w.text || w.mins);
            // 📵 they did not pick up: the call ends as a line, and whatever they write after is texts that come a little later
            if (opt.ring && ui.dial === who) {
                ui.dial = '';
                if (/^\[?\s*no answer/i.test(pairOf(lines[0]?.text ?? '').en)) { lines = lines.slice(1).map((w, k) => (k ? w : { ...w, mins: Math.max(3, w.mins) })); ui.call = false; ui.callAt = null; thread.push(newText({ me: true, seen: true, kind: 'calllog', t: '📵 받지 않았어요' })); }
            }
            const lk = lines.map((w) => likeLine(w.text)).find(Boolean); lines = lines.filter((w) => !likeLine(w.text) && w.text).slice(0, 4);
            if (lk) { const s = cur(); if (s && m.setup && bumpLike(s, who, lk.d, lk.why, cfg().likeMode ?? '')) { keep(); refresh(); } }
            if (!lines.length || /^\(?read\)?$/i.test(lines[0].text)) { tick(Math.max(1, lines[0]?.mins ?? 1)); const last = thread.findLast((x) => x.me); if (last) last.read = true; }   // 읽씹
            else {
                // ⏱ each text waits the minutes the AI gave it; what goes past now-ish waits for the clock (a late answer)
                const maxNow = cfg().time === 'flow' ? Math.max(1, Number(cfg().step) || 10) : 30;
                let got = false, shown = 0, waited = 0;
                const from = thread.length;
                for (const [i, w] of lines.entries()) {
                    const mins = ui.call ? 1 : Math.max(i === 0 ? 1 : 0, w.mins);
                    if (!ui.call && m.setup && waited + mins > maxNow && cur()) {   // the rest comes later
                        const base = { day: cur().day, min: cur().min }; let add = 0;
                        m.pending ??= {};
                        m.pending[who] = lines.slice(i).map((v, k) => { add += Math.max(k === 0 && i === 0 ? 1 : 0, v.mins); return { t: v.text.slice(0, 300), due: addMin({ ...base }, add), pos: anchor() }; });
                        break;
                    }
                    waited += mins; tick(mins);
                    const pr = pairOf(w.text), r = { ...readLine(pr.en), ...(pr.ko ? { ko: pr.ko } : {}) };
                    if (r.quote && !r.quote.who) r.quote.who = r.quote.me ? who : (ctx().name1 ?? '');
                    if (r.kind === 'react') { const lastMe = thread.findLast((x) => x.me); if (lastMe) lastMe.react = r.t; continue; }
                    if (r.kind === 'meet') {   // 📅 an answer to mine ([meet] yes / no), or theirs with a time ([meet] 19:30 the park)
                        const ans = /^(yes|ok|okay|sure|agree|좋|응|네|그래)/i.test(r.t) ? true : /^(no\b|nope|can'?t|cannot|decline|싫|아니|못)/i.test(r.t) ? false : null;
                        const mine = thread.findLast((y) => y.me && y.kind === 'meet' && y.ok == null);
                        if (ans != null) { if (mine) { mine.ok = ans; if (ans && planAdd(who, mine.meet)) got = true; } continue; }
                        const mt = meetOf(r.t, cur()); if (!mt) continue;
                        r.meet = mt; r.t = meetText(mt, cur());
                    }
                    const x = newText({ me: false, ...r, t: r.t.slice(0, 300), ...(ui.call && !r.kind ? { call: true } : {}) });
                    thread.push(x); got = receive(x, who) || got; shown++;
                }
                if (got) { keep(); refresh(); }
                if (shown) {
                    thread.forEach((x) => { if (x.me) x.seen = true; });
                    ui.fresh = { who, from, start: Date.now() };
                }
                if (shown && (ui.side !== 'phone' || ui.who !== who)) { (m.unreadBy ??= {})[who] = (m.unreadBy[who] ?? 0) + shown; }
            }
        } catch (e) { console.warn('[first-love] phone reply', e); const last = thread.findLast((x) => x.me); if (last) last.fail = true; toast(`답장이 안 왔어요: ${e?.message ?? e}`); }
        m.phone[who] = thread.slice(-80);
        if (opt.ring) ui.dial = '';
        ui.pbusy = false; saveMeta(); renderPhone(); renderDock();
        if (during && !thread.some((x) => x.fail)) setTimeout(() => reply(who), 300);   // texts sent while they were answering get their own answer
    }
    const storyRunning = () => { const st = $('mes_stop'); return !!st && getComputedStyle(st).display !== 'none'; };
    // money and gifts someone sends land in the wallet and the bag
    function receive(x, who, s = cur()) {
        if (x.kind === 'gift' && isSnsApp(who) && gemsOf(x.t)) { x.gem = gemsOf(x.t); sns(true).gems += x.gem; return true; }
        if (!s || !meta()?.setup) return false;
        if (x.kind === 'pay') { const n = amountOf(x.t); if (!n) return false; s.money += n; logMoney(s, n, `${who}에게 받음`); x.got = n; return true; }
        if (x.kind === 'gift') { addItem(s, x.t, 1); x.got = 1; return true; }
        return false;
    }
    async function sendMoney() {
        const m = meta(), s = cur(), who = phoneWho();
        if (m?.phoneOnly && who) {   // no wallet here: the amount is just written down
            const v = await ctx().Popup.show.input('💸 송금', `${esc(who)}에게 얼마 보낼까요? (예: $40, 5만 원)`, '');
            if (typeof v !== 'string' || !v.trim()) return;
            tick(1); (m.phone[who] ??= []).push(newText({ me: true, kind: 'pay', t: v.trim().slice(0, 40) }));
            ui.attach = false; saveMeta(); renderPhone(); if (!ui.quiet) reply(who); return;
        }
        if (!m?.setup || !s || !who) return;
        const raw = await ctx().Popup.show.input('💸 송금', `${esc(who)}에게 얼마 보낼까요? (지금 ${money(s.money, m.setup.currency)})`, '');
        const n = amountOf(raw);
        if (!n) return;
        if (n > s.money) return toast('돈이 모자라요 (；′⌒`)');
        s.money -= n; logMoney(s, -n, `${who}에게 송금`);
        tick(1); (m.phone[who] ??= []).push(newText({ me: true, kind: 'pay', t: money(n, m.setup.currency), paid: n }));
        ui.attach = false; keep(); saveMeta(); refresh(); if (!ui.quiet) reply(who);
    }
    // ---------- 📱 the phone's other apps ----------
    function alertsView(m) {
        const list = (m.alerts ?? []).slice().reverse();
        if (!list.length) return '<p class="fl-dim">아직 온 알림이 없어요.</p>';
        return '<button class="fl-alert-clear" data-act="alerts-clear">모두 지우기</button>' + list.map((a, i) => {
            const chat = a.from && m.phone?.[a.from]?.length;   // a match or a message that has a chat behind it opens that chat
            const when = [a.app, a.day ? `${a.day}일차${a.min != null ? ` ${hhmm(a.min)}` : ''}` : ''].filter(Boolean).join(' · ');
            const head = a.day && (i === 0 || list[i - 1].day !== a.day) ? `<p class="fl-label day">${a.day}일차</p>` : '';
            return `${head}<${chat ? `button data-act="reply" data-k="${esc(a.from)}"` : 'div'} class="fl-alert"><i>${esc(a.icon || '🔔')}</i><span><small>${esc(when)}</small><b>${esc(a.from || a.app)}</b>${esc(koView() && a.ko ? a.ko : a.msg)}</span>${chat ? '<em>열기 ›</em>' : ''}</${chat ? 'button' : 'div'}>`;
        }).join('');
    }
    // 🗺️ a small town map drawn from the places the story has been: places on the same street or in the same building
    // make one block, the blocks sit along one winding road in the order they were first visited, and I am the big pin.
    // A tap on a pin shows its name and 「가기」. Drawn by code from the names alone: no call.
    const areaOf = (p) => String(p).trim().split(/[\s(（,，\-–—]+/)[0] || String(p);   // the first word names the street or building: 「편의점 창고」 → 편의점
    const nearName = (a, b) => {   // the same street written two ways (캐롤 / 캐럴): at most one letter apart
        if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
        let d = 0; for (let i = 0, j = 0; i < a.length || j < b.length;) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
        return true;
    };
    const shortOf = (p, area) => { const r = String(p).replace(area, '').replace(/[()（）]/g, ' ').replace(/^[\s\-–—,，]+/, '').replace(/\s+/g, ' ').trim(); return (r || String(p)).slice(0, 9); };
    function mapView(m, st) {
        const all = [...new Set([...(m.setup.places ?? []), st.loc].filter(Boolean))];
        if (!all.length) return '<p class="fl-dim">⚙️ 설정집에서 장소를 넣을 수 있어요.</p>';
        const areas = [];
        for (const p of all) { const k = areaOf(p), a = areas.find((x) => nearName(x.k, k)); if (a) a.ps.push(p); else areas.push({ k, ps: [p] }); }
        const W = 340, n = areas.length, H = Math.max(320, 70 + n * 120);
        const at = areas.map((a, i) => { const t = n === 1 ? 0.5 : i / (n - 1); return { ...a, x: W / 2 + Math.sin(t * Math.PI * 1.7 + 0.5) * (W / 2 - 92), y: 60 + t * (H - 120) }; });
        const road = at.map((a, i) => `${i ? 'L' : 'M'}${a.x.toFixed(0)} ${a.y.toFixed(0)}`).join(' ');
        // between two blocks, on the far side of the road: a little park, so the ground reads as a town and not a page
        const parks = at.slice(1).map((a, i) => { const b = at[i], x = (a.x + b.x) / 2 < W / 2 ? W - 62 : 62, y = (a.y + b.y) / 2; return `<g class="park"><ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="40" ry="24"/><text x="${x.toFixed(0)}" y="${(y + 1).toFixed(0)}">🌳</text></g>`; }).join('');
        const pick = ui.mapPick && all.includes(ui.mapPick) ? ui.mapPick : st.loc;
        const blocks = at.map((a) => {
            const cols = Math.min(3, a.ps.length), rows = Math.ceil(a.ps.length / 3), bw = 60 + cols * 56, bh = 44 + rows * 54, x0 = a.x - bw / 2, y0 = a.y - bh / 2;
            const pins = a.ps.map((p, k) => {
                const px = x0 + 30 + 28 + (k % 3) * 56 + (cols < 3 ? 0 : 0), py = y0 + 46 + Math.floor(k / 3) * 54, here = p === st.loc, on = p === pick;
                return `<g class="fl-pin${here ? ' here' : ''}${on ? ' on' : ''}" data-act="map-pin" data-k="${esc(p)}" transform="translate(${px.toFixed(0)} ${py.toFixed(0)})"><circle r="${here ? 17 : 13}"/><text class="ico" y="1">${here ? '🙂' : placeIcon(p)}</text><text class="lb" y="${here ? 32 : 28}">${esc(shortOf(p, a.k))}</text></g>`;
            }).join('');
            return `<g class="fl-block"><rect x="${x0.toFixed(0)}" y="${y0.toFixed(0)}" width="${bw}" height="${bh}" rx="18"/><text class="nm" x="${(x0 + 14).toFixed(0)}" y="${(y0 + 20).toFixed(0)}">${esc(a.k.slice(0, 16))}</text>${pins}</g>`;
        }).join('');
        const card = pick === st.loc
            ? `<div class="fl-mpick"><i>🙂</i><span><small>지금 여기</small><b>${esc(st.loc || '어딘가')}</b></span></div>`
            : `<div class="fl-mpick"><i>${placeIcon(pick)}</i><span><small>${esc(areaOf(pick))}</small><b>${esc(pick)}</b></span><button class="fl-main sm" data-act="go" data-k="${esc(pick)}">가기</button></div>`;
        return `<div class="fl-map"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="지도"><defs><pattern id="fl-grid" width="46" height="46" patternUnits="userSpaceOnUse"><path class="grid" d="M46 0H0V46"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#fl-grid)"/>${parks}<path class="road" d="${road}"/><path class="road-in" d="${road}"/>${blocks}</svg></div>${card}`;
    }
    const PLACE_ICONS = [[/카페|커피|cafe/i, '☕'], [/학교|교실|강의|캠퍼스/, '🏫'], [/집|방|아파트|자취|기숙사/, '🏠'], [/병원|의원|약국/, '🏥'], [/역|정류장|터미널|공항/, '🚉'], [/가게|편의점|마트|상점|시장/, '🏪'], [/공원|숲|산/, '🌳'], [/바다|해변|항구/, '🌊'], [/식당|레스토랑|술집|바$|포차/, '🍽️'], [/회사|사무실|오피스/, '🏢']];
    const placeIcon = (p) => PLACE_ICONS.find(([re]) => re.test(p))?.[1] ?? '📍';
    function walletView(m, st) {
        const log = (st.moneyLog ?? []).slice().reverse();
        return `<div class="fl-wcard"><small>잔액</small><b>${money(st.money, m.setup.currency)}</b><span>${st.day}일차</span></div>
    ${log.length ? log.map((x, i) => `${i === 0 || log[i - 1].day !== x.day ? `<p class="fl-label day">${x.day ?? ''}일차</p>` : ''}<p class="fl-log"><span><small>${x.day ?? ''}일차</small>${esc(x.why || '…')}</span><b class="${x.d > 0 ? 'in' : 'out'}">${x.d > 0 ? '+' : '−'}${money(Math.abs(x.d), m.setup.currency)}</b></p>`).join('') : '<p class="fl-dim">아직 거래가 없어요.</p>'}`;
    }
    // 💞 the people: a heart meter marked where each stage begins, how close they have come (touch), what they feel,
    // the last change. A tap opens the rest: how far to the next stage, what they turned down, the recent changes.
    const logRow = (l) => (l.d ? `<p><span class="${l.d > 0 ? 'up' : 'down'}">${l.d > 0 ? '▲' : '▼'}${Math.abs(l.d)}</span> ${esc(l.why || '…')}</p>` : `<p class="ev">${esc(l.why)}</p>`);
    const heart = (v) => `<div class="fl-heart"><i style="width:${Math.max(2, v)}%"></i>${STAGES.slice(0, -1).map((x) => `<s style="left:${x.min}%"></s>`).join('')}</div>`;
    const touchRow = (t) => `<span class="fl-touch" title="${TOUCH_KO[t]}">${TOUCH_ICON.slice(1).map((ic, k) => `<i class="${k + 1 <= t ? 'on' : ''}">${ic}</i>`).join('')}</span>`;
    function loveView(m, st, people) {
        const gone = new Set(m.gone ?? []), cast = (m.setup.cast ?? []).filter((c) => !c.off && !gone.has(c.name));
        const extra = people.filter((p) => !gone.has(p.name) && !cast.some((c) => c.name === p.name) && (st.like[p.name] != null || m.phone?.[p.name]?.length)).map((p) => ({ ...p, like: 10, phone: true }));
        return [...cast, ...extra].map((c) => {
            const v = st.like[c.name] ?? c.like ?? 10, B = st.bond?.[c.name] ?? {}, sg = stageOf(v, B.tie, isPlatonic(B, c.tie)), last = (st.likeLog ?? []).filter((l) => l.name === c.name).at(-1);
            const was = m.stageSeen?.[c.name], now = sg.ko, rank = (k) => (k === stageOf(100, '연인').ko ? -1 : STAGES.findIndex((x) => x.min === [...STAGES, ...PLATONIC].find((y) => y.ko === k)?.min));
            const moved = was && was !== now && rank(now) !== rank(was) ? (rank(now) < rank(was) ? ' up' : ' down') : '';
            if (was !== now) { (m.stageSeen ??= {})[c.name] = now; saveMeta(); }
            const open = ui.rel === c.name;
            let more = '';
            if (open) {
                const nx = !sg.lover && nextStage(v), log = (st.likeLog ?? []).filter((l) => l.name === c.name).slice(-5).reverse();
                const fr = !!m.friends?.[c.name];
                more = `<div class="fl-rel-more">${nx ? `<p class="fl-next">다음 <b>${esc(nx.ko)}</b>까지 💗 ${nx.min - v}</p>` : ''}${(B.marks ?? []).some((x) => x.until >= st.day) ? `<p class="fl-label">🫧 남은 감정</p><p class="fl-marks">${B.marks.filter((x) => x.until >= st.day).map((x) => `<span>${esc(x.ko)} <small>${x.until - st.day + 1}일</small></span>`).join('')}</p>` : ''}${B.inner ? `<p class="fl-label">💭 속마음 · ${B.inner.day ?? ''}일차</p><p class="fl-inner">${esc(B.inner.t)}</p>` : ''}${B.moves?.length ? `<p class="fl-label">요즘 흐름</p><p class="fl-moves">${B.moves.slice(-5).map((x) => `<span class="${x.mv}">${MOVE_KO[x.mv] ?? ''}</span>`).join('')}</p>` : ''}${B.no?.length ? `<p class="fl-label">거절한 것</p><p class="fl-nos">${B.no.map((x) => `<span>🙅 ${esc(x.t)}</span>`).join('')}</p>` : ''}<p class="fl-label">최근</p>${log.length ? log.map(logRow).join('') : '<p class="fl-dim">아직 바뀐 적이 없어요.</p>'}<div class="fl-row"><button class="fl-plain" data-act="reply" data-k="${esc(c.name)}">💬 대화</button><button class="fl-plain fl-friend${fr ? ' on' : ''}" data-act="friend" data-k="${esc(c.name)}" title="켜면 연애 쪽으로는 안 가요">🤝 친구로만${fr ? ' ✓' : ''}</button><button class="fl-plain fl-del" data-act="rel-del" data-k="${esc(c.name)}" title="관계 · 연락처에서 빼요">🗑 빼기</button></div></div>`;
            }
            const sub = [touchRow(B.touch ?? 0), B.feel && FEEL_KO[B.feel] ? `<span class="fl-feel${ROMANCE.includes(B.feel) ? ' warm' : ''}">💭 ${FEEL_KO[B.feel]}</span>` : '', last ? `<small>${last.d ? `<span class="${last.d > 0 ? 'up' : 'down'}">${last.d > 0 ? '▲' : '▼'}${Math.abs(last.d)}</span> ` : ''}${esc(last.why || '')}</small>` : ''].join('');
            return `<button class="fl-rel${moved}${open ? ' open' : ''}" data-act="rel" data-k="${esc(c.name)}">${avatarOf(c.name, 44, people)}<div><p class="fl-rel-top"><b>${esc(c.name)}</b><span class="fl-stage${sg.lover ? ' lover' : ''}">${m.friends?.[c.name] ? '🤝 ' : ''}${esc(B.tie && !sg.lover ? `${sg.ko} · ${B.tie}` : sg.ko)}</span><em>${v}</em></p>${heart(v)}<p class="fl-rel-sub">${sub}</p></div></button>${more}`;
        }).join('') || '<p class="fl-dim">아직 아는 사람이 없어요.</p>';
    }
    function bagView(st) {
        const wear = `<div class="fl-wear"><i>👕</i><span><small>입은 옷</small>${esc(st.wear || '평소 차림')}</span></div>`;
        if (!st.bag.length) return `${wear}<p class="fl-dim">가방이 비었어요.</p>`;
        const m = meta(), seen = new Set(m?.bagSeen ?? []), fresh = st.bag.filter((x) => !seen.has(x.n)).map((x) => x.n);
        if (m && fresh.length && m.bagSeen) setTimeout(() => { m.bagSeen = st.bag.map((x) => x.n); saveMeta(); }, 3000);   // seen once, then the tag goes
        else if (m && !m.bagSeen) { m.bagSeen = st.bag.map((x) => x.n); saveMeta(); }
        const isNew = (n) => m?.bagSeen && fresh.includes(n);
        return `${wear}<p class="fl-label">가방 · 누르면 꺼내 써요</p><div class="fl-bag">${st.bag.map((x) => `<button class="fl-tile${isNew(x.n) ? ' fresh' : ''}${ui.bagOpen === x.n ? ' on' : ''}" data-act="bag-open" data-k="${esc(x.n)}"><span>${esc(x.n)}</span>${x.c > 1 ? `<i>×${x.c}</i>` : ''}${isNew(x.n) ? '<em class="fl-new">NEW</em>' : ''}</button>`).join('')}</div>${bagMenu(st)}`;
    }
    // ---------- 💬 the messenger: a chat list, then a room like a real phone ----------
    const PREVIEW = { photo: '📷 사진', video: '🎬 동영상', loc: '📍 위치', pay: '💸 송금', gift: '🎁 선물', meet: '📅 약속' };
    function avatarOf(name, size = 40, list = contacts()) {
        const c = list.find((x) => x.name === name), card = c && !c.real ? cardPic(c.name, true) : null;
        return `<span class="fl-av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .5)}px">${card ? `<img src="${esc(card.pic)}" alt="">` : esc(c?.emoji2 ?? c?.emoji ?? '👤')}</span>`;
    }
    const whenText = (w) => (w ? hhmm(w.min) : '');
    // 📅 a meetup by text (after 깡폰's 약속 card): once both say yes it is a fixed time (⏰), and the story makes it happen then
    const planned = (who, mt) => !!mt && (cur()?.plans ?? []).some((p) => p.who === who && p.day === mt.day && p.min === mt.min);
    function meetCard(x, i, o) {
        const who = o.who ?? phoneWho(), on = x.ok === true && planned(who, x.meet);
        const say = x.ok === true ? (on ? '약속 잡혔어요 ⏰' : '약속했어요') : x.ok === false ? (x.off ? '취소한 약속' : x.me ? '거절당했어요' : '거절했어요') : x.me ? '답을 기다려요' : '만나자고 해요';
        const btn = (k, l) => `<span role="button" tabindex="0" data-act="meet" data-k="${k}" data-i="${i}">${l}</span>`;
        const btns = !x.me && x.ok == null ? btn('yes', '좋아요') + btn('no', '못 가요') : x.me && x.ok == null && o.answered ? btn('yes', '✓ 잡기') : on ? btn('off', '✕ 취소') : '';
        return `<span class="fl-card-att meet${x.ok === false ? ' off' : ''}"><i>📅</i><span><small>${say}</small><b>${esc(x.meet ? meetText(x.meet, cur()) : x.t)}</b>${btns ? `<em class="fl-meet-btns">${btns}</em>` : ''}</span></span>`;
    }
    function planOf(who, mt) {
        const app = appStranger(who), core = app ? String(contacts().find((c) => c.name === who)?.core ?? '').slice(0, 160) : '';
        const en = `meets {{user}}${mt.place ? ` at ${mt.place}` : ''}, as the two agreed by text${app ? `; the first time in person: until now they knew each other only from ${app}${core ? ` (${core})` : ''}` : ''}`;
        return { day: mt.day, min: mt.min, who, what: `약속${mt.place ? ` · ${mt.place}` : ''}`, en };
    }
    const putPlan = (s, p) => { s.plans = [...(s.plans ?? []).filter((x) => !(x.who === p.who && x.day === p.day && x.min === p.min)), p].sort((a, b) => a.day - b.day || a.min - b.min).slice(0, 6); };
    function planAdd(who, mt) {
        const s = cur(); if (!s || !meta()?.setup || !mt) return false;
        putPlan(s, planOf(who, mt)); keep(); return true;
    }
    // a story reply rerolled starts from the state before it: the meetups agreed by text (still ahead) come back from the threads
    function phonePlans(s) {
        const m = meta(); if (!m?.phone || !s) return;
        const now = (s.day ?? 1) * 1440 + (s.min ?? 0);
        for (const [who, t] of Object.entries(m.phone)) for (const x of t ?? []) {
            if (x.kind !== 'meet' || x.ok !== true || !x.meet || x.meet.day * 1440 + x.meet.min <= now) continue;
            if (!(s.plans ?? []).some((p) => p.who === who && p.day === x.meet.day && p.min === x.meet.min)) putPlan(s, planOf(who, x.meet));
        }
    }
    function planDrop(who, mt) {
        const s = cur(); if (!s || !mt) return;
        const same = (p) => p.who === who && p.day === mt.day && p.min === mt.min;
        s.plans = (s.plans ?? []).filter((p) => !same(p)); s.due = (s.due ?? []).filter((p) => !same(p)); keep();
    }
    // 좋아요 · 못 가요 on their card, ✓ 잡기 on mine when they answered in words, ✕ 취소 on one that is set
    function meetAct(k, i) {
        const m = meta(), who = phoneWho(), x = m?.phone?.[who]?.[i]; if (!x || x.kind !== 'meet' || !x.meet) return;
        if (k === 'off') { if (x.ok !== true) return; x.ok = false; x.off = true; planDrop(who, x.meet); }
        else if (x.ok != null || (x.me && k !== 'yes')) return;
        else { x.ok = k === 'yes'; if (x.ok) planAdd(who, x.meet); }
        tick(1); saveMeta(); refresh();
    }
    function bubble(x, i, o = {}) {   // o: { head: first of their run (a face beside it), answered: they wrote after this, time: last of a same-minute run }
        if (x.kind === 'calllog') return `<div class="fl-calllog${o.fresh ? ' fl-fresh' : ''}"${o.fresh ? ` style="animation-delay:${o.delay}s"` : ''}>📞 ${esc(x.t)} · ${whenText(x.when)}</div>`;
        const sel = ui.sel?.has(i);
        const body = x.kind === 'voice' ? `<span class="fl-card-att voice"><i>🎙️</i><span><small>음성 메시지 · 0:${String(Math.min(59, Math.max(2, Math.round(String(x.t).length / 4)))).padStart(2, '0')}</small><span class="fl-wave"><b></b><b></b><b></b><b></b><b></b><b></b><b></b></span>${esc(shown(x))}</span></span>`
            : x.kind === 'unsent' ? '<span class="fl-unsent">🚫 삭제된 메시지입니다</span>'
            : x.kind === 'photo' || x.kind === 'video'
            ? `<span class="fl-card-att"><i>${ATTACH[x.kind]}</i><span><small>${x.kind === 'photo' ? '사진' : '동영상'}</small>${esc(shown(x))}</span></span>`
            : x.kind === 'loc' ? `<span class="fl-card-att loc"><i>📍</i><span><small>위치</small>${esc(shown(x))}</span></span>`
                : x.kind === 'pay' ? `<span class="fl-card-att pay"><i>💸</i><span><small>${x.me ? '송금했어요' : x.got ? '받았어요 · 지갑에 들어감' : '송금받았어요'}</small><b>${esc(x.ko && koView() ? `${x.got ? `${x.got.toLocaleString()} · ` : ''}${x.ko}` : x.t)}</b></span></span>`
                    : x.kind === 'meet' ? meetCard(x, i, o)
                    : x.kind === 'gift' ? `<span class="fl-card-att gift"><i>🎁</i><span><small>${x.me ? '선물했어요' : x.gem ? '받았어요 · 다이아에 더해짐' : x.got ? '받았어요 · 가방에 들어감' : '선물받았어요'}</small><b>${esc(x.t)}</b></span></span>`
                    : `${x.call ? '📞 ' : ''}${esc(shown(x))}`;
        const reacts = !x.me && !x.kind ? `<div class="fl-reacts">${['❤️', '😂', '😮', '😢', '👍', '😡'].map((e) => `<button class="fl-emoji${x.mine === e ? ' on' : ''}" data-act="react" data-i="${i}" data-k="${e}">${e}</button>`).join('')}</div>` : '';
        const tools = ui.bub === i && !ui.sel ? `${reacts}<div class="fl-bub-tools"><button data-act="bub-del" data-i="${i}">🗑 삭제</button><button data-act="bub-edit" data-i="${i}">✏️ 수정</button>${o.redo ? `<button data-act="bub-redo" data-i="${i}">🔄 다른 답장</button>` : ''}${ui.plus === i ? `<button data-act="bub-add" data-i="${i}" data-k="me">➕ 내 메시지</button><button data-act="bub-add" data-i="${i}" data-k="them">➕ 상대 메시지</button>` : `${x.kind === 'calllog' || x.kind === 'unsent' ? '' : `<button data-act="quote" data-i="${i}">↩ 답장</button>`}<button data-act="bub-sel" data-i="${i}">☑️ 여러 개</button><button data-act="bub-plus" data-i="${i}">➕</button>`}</div>` : '';
        const face = x.me ? '' : o.head ? `<button class="fl-av-btn" data-act="profile" data-k="${esc(o.who)}" aria-label="프로필">${avatarOf(o.who, 30, o.people)}</button>` : '<span class="fl-av-gap"></span>';
        const seen = x.seen || o.answered;
        const big = !x.kind && !x.quote && bigEmoji(x.t), react = x.react || x.mine;
        const qt = x.quote ? `<span class="fl-quote"><small>${esc(x.quote.who ?? '')}</small>${esc(String(x.quote.t).slice(0, 80))}</span>` : '';
        const anim = o.fresh ? ` style="animation-delay:${o.delay}s"` : '';
        const meta1 = x.me ? (x.fail ? '<button class="fl-again" data-act="again">⚠️ 답장 실패 · 다시</button>' : x.read ? '<button class="fl-again" data-act="again">읽음 · 답 없음 ↻</button>' : seen ? '' : `<button class="fl-again" data-act="again" title="답장 다시 받기"><b>1</b></button>`) : '';
        return `<div class="fl-msg${x.me ? ' me' : ''}${o.head ? ' head' : ''}${sel ? ' picked' : ''}${o.fresh ? ' fl-fresh' : ''}"${anim}>${ui.sel ? `<i class="fl-check">${sel ? '✓' : ''}</i>` : ''}${face}<button class="fl-bub${x.kind ? ' att' : ''}${x.me ? ' me' : ''}${big ? ' big' : ''}" data-act="bub" data-i="${i}">${qt}${body}${react ? `<i class="fl-react">${esc(react)}</i>` : ''}</button><small class="fl-meta">${meta1}${o.time === false ? '' : whenText(x.when)}</small></div>${tools}`;
    }
    function talkView(m, st) {
        const who = phoneWho();
        if (!who) {   // the chat list
            const pins = new Set(m.pinned ?? []);
            const people = contacts(), rows = people.map((c) => ({ c, t: m.phone?.[c.name] ?? [] })).sort((a, b) => Number(pins.has(b.c.name)) - Number(pins.has(a.c.name)) || (b.t.at(-1)?.at ?? 0) - (a.t.at(-1)?.at ?? 0));
            const body = `<div class="fl-list">${rows.map(({ c, t }) => {
                const last = t.at(-1), n = m.unreadBy?.[c.name] ?? 0;
                const menu = ui.room === c.name ? `<div class="fl-room-menu"><button data-act="room-pin" data-k="${esc(c.name)}">📌 ${pins.has(c.name) ? '고정 풀기' : '고정'}</button><button data-act="room-clear" data-k="${esc(c.name)}">🧹 비우기</button><button data-act="room-del" data-k="${esc(c.name)}">🗑 방 지우기</button><button data-act="room-block" data-k="${esc(c.name)}">🚫 차단</button><button data-act="room-x">✕</button></div>` : '';
                return `<button class="fl-row-chat${n ? ' unread' : ''}" data-act="who" data-k="${esc(c.name)}">${avatarOf(c.name, 46, people)}<span><b>${pins.has(c.name) ? '📌 ' : ''}${esc(c.name)}</b><small>${last ? esc(last.kind ? PREVIEW[last.kind] ?? last.t : shown(last)) : '대화를 시작해 보세요'}</small></span><em>${last ? whenText(last.when) : ''}${n ? `<i>${n}</i>` : ''}</em></button>${menu}`;
            }).join('')}<button class="fl-plain" data-act="contact-add">➕ 새 연락처</button><p class="fl-hint">꾹 누르면 고정 · 비우기 · 지우기</p></div>`;
            return { body, foot: undoBar() };
        }
        const t = m.phone?.[who] ?? [];
        let day = 0;
        const people = contacts(), lastThem = t.findLastIndex((x) => !x.me), lastRead = t.findLastIndex((x) => x.me && (x.seen || x.read));   // what came before a read text was read too
        // 💬 answers that just came in show one by one, with the typing dots before them (only the drawing waits; the data is in)
        const fr = ui.fresh?.who === who ? ui.fresh : null, el = fr ? (Date.now() - fr.start) / 1000 : 0;
        let k = 0, total = 0;
        const freshAt = (x, i) => { if (!fr || x.me || i < fr.from) return null; const d = 0.7 + k * 1.1 - el; total = 0.7 + k * 1.1; k++; return d; };
        const same = (a, b) => a && b && a.me === b.me && a.kind !== 'calllog' && b.kind !== 'calllog' && a.when && b.when && a.when.day === b.when.day && a.when.min === b.when.min;
        const msgs = t.map((x, i) => {
            const sep = x.when && x.when.day !== day ? `<div class="fl-day">${(day = x.when.day)}일차</div>` : '';
            const d = freshAt(x, i);
            return sep + bubble(x, i, { who, people, head: !x.me && (sep || i === 0 || t[i - 1].me || t[i - 1].kind === 'calllog'), answered: x.me && (i < lastThem || i < lastRead), time: !same(x, t[i + 1]), fresh: d != null && el < total + 1, delay: (d ?? 0).toFixed(2), redo: !x.me && x.mes == null && i > t.findLastIndex((y) => y.me) && t.some((y) => y.me) && t.slice(t.findLastIndex((y) => y.me) + 1).every((y) => y.mes == null) });   // only answers the phone itself wrote
        }).join('');
        const ghost = fr && el < total ? `<div class="fl-msg fl-ghost" style="animation-duration:${(total - el).toFixed(2)}s"><span class="fl-av-gap"></span><span class="fl-bub typing"><i></i><i></i><i></i></span></div>` : '';
        if (fr && el >= total + 1) ui.fresh = null;
        else if (fr) setTimeout(() => { if (ui.fresh === fr) renderPhone(); }, (total + 1.1 - el) * 1000);
        const mins = ui.call && ui.callAt && st ? Math.max(0, gap(st, ui.callAt)) : 0;
        const body = `${ui.call ? `<div class="fl-callbar"><span>${ui.dial === who ? `📞 ${esc(who)}에게 거는 중…` : `📞 통화 중 · ${esc(who)} · ${mins}분`}</span><button data-act="call">📵 끊기</button></div>` : ''}<div class="fl-thread${ui.sel ? ' picking' : ''}${isSnsApp(who) ? ` fl-app fl-app-${esc(String(m.contactApp[who]).toLowerCase())}` : ''}">${msgs || '<p class="fl-dim">먼저 말을 걸어 봐요.</p><button class="fl-plain" data-act="bub-add" data-i="-1" data-k="them">➕ 상대가 먼저 보낸 메시지 넣기</button>'}${ghost}${ui.pbusy ? '<div class="fl-msg"><span class="fl-bub typing"><i></i><i></i><i></i></span></div>' : ''}</div>`;
        const att = ui.attach ? `<div class="fl-attach"><button data-act="att" data-k="photo">📷<small>사진</small></button><button data-act="att" data-k="video">🎬<small>동영상</small></button><button data-act="att" data-k="loc">📍<small>위치</small></button><button data-act="pay">💸<small>송금</small></button><button data-act="att" data-k="gift">🎁<small>선물</small></button>${m.setup ? '<button data-act="att" data-k="meet">📅<small>약속</small></button>' : ''}</div>` : '';
        if (ui.sel) return { body, foot: `<div class="fl-selbar"><button class="del" data-act="sel-del"${ui.sel.size ? '' : ' disabled'}>🗑 지우기 ${ui.sel.size}</button><button data-act="sel-end">⬇ 여기부터 끝까지</button><button data-act="sel-x" aria-label="고르기 끝">✕</button></div>` };
        const quoting = ui.quote?.who === who ? `<div class="fl-quoting"><span>↩ <b>${esc(ui.quote.from)}</b> ${esc(String(ui.quote.t).slice(0, 60))}</span><button data-act="quote-x" aria-label="인용 취소">✕</button></div>` : '';
        const foot = `${undoBar()}${quoting}${att}<form class="fl-send" data-act="phone-send"><button type="button" class="fl-round${ui.attach ? ' on' : ''}" data-act="attach" aria-label="첨부">＋</button><input id="fl-phone-in" placeholder="${ui.quiet ? '🤫 답장 없이 보내기' : ui.call ? '말하기' : t.length ? '메시지 · 비우고 ↑ = 상대가 이어서' : '메시지'}" autocomplete="off" aria-label="입력"><button type="button" class="fl-round${ui.quiet ? ' on' : ''}" data-act="quiet" title="답장 없이 보내기" aria-label="답장 없이 보내기">🤫</button><button aria-label="보내기">↑</button></form>`;
        return { body, foot };
    }
    // the item tapped in the bag: use it in the story, or give it to someone by text
    function bagMenu(st) {
        const n = ui.bagOpen; if (!n || !st.bag.some((x) => x.n === n)) return '';
        if (ui.giftTo) return `<div class="fl-bag-menu"><p class="fl-label">🎁 ${esc(n)} · 누구에게?</p><div class="fl-row">${contacts().map((c) => `<button class="fl-chip" data-act="bag-gift" data-k="${esc(n)}" data-to="${esc(c.name)}">${esc(c.emoji ?? '👤')} ${esc(c.name)}</button>`).join('')}</div></div>`;
        return `<div class="fl-bag-menu"><button class="fl-plain" data-act="use" data-k="${esc(n)}">✋ 꺼내 쓰기</button><button class="fl-plain" data-act="bag-gift" data-k="${esc(n)}">🎁 선물하기</button></div>`;
    }
    function giftFromBag(name, who) {
        const m = meta(), s = cur(); if (!m || !s || !s.bag.some((x) => x.n === name)) return;
        addItem(s, name, -1); keep(); tick(1);
        (m.phone[who] ??= []).push(newText({ me: true, kind: 'gift', t: name, fromBag: true }));
        ui.bagOpen = ''; ui.giftTo = false; ui.tab = 'talk'; ui.who = who; (m.unreadBy ??= {})[who] = 0;
        saveMeta(); refresh(); if (!ui.quiet) reply(who);
    }
    // 🔴 one count for the phone button: unread texts per person, plus app alerts not yet seen
    const unreadAll = (m) => Object.values(m?.unreadBy ?? {}).reduce((a, n) => a + (Number(n) || 0), 0) + (Number(m?.bellNew) || 0);
    const undoBar = () => (ui.undo ? `<div class="fl-undo"><span>🗑 ${ui.undo.room ? '대화방을' : `${ui.undo.n}개`} 지웠어요</span><button data-act="undo">되돌리기</button></div>` : '');
    async function attach(kind) {
        const m = meta(), who = phoneWho(); if (!m || !who) return;
        const s = cur(), bag = s?.bag?.map((x) => x.n) ?? [];
        if (kind === 'meet') {
            const v = await ctx().Popup.show.input('📅 약속 잡기', '언제, 어디서? 예: 내일 저녁 7시 강남역 · 19:30 카페', '');
            if (typeof v !== 'string' || !v.trim()) return;
            const mt = meetOf(v, s); if (!mt) return toast('시간을 같이 적어 주세요 (예: 19:30, 저녁 7시)');
            ui.attach = false; tick(1);
            (m.phone[who] ??= []).push(newText({ me: true, kind: 'meet', t: meetText(mt, s), meet: mt }));
            saveMeta(); refresh(); if (!ui.quiet) reply(who); return;
        }
        const label = { photo: '📷 사진 보내기', video: '🎬 동영상 보내기', loc: '📍 위치 보내기', gift: '🎁 선물 보내기' }[kind];
        const hint = { loc: '어디를 보낼까요?', gift: `무엇을 줄까요? 쿠폰 · 기프티콘도 돼요.${bag.length ? `\n가방: ${bag.join(', ')} (가방에 있는 건 빠져요)` : ''}` }[kind] ?? '무엇이 찍혔는지 적어 주세요.';
        const v = await ctx().Popup.show.input(label, hint, kind === 'loc' ? (s?.loc ?? '') : '');
        if (typeof v !== 'string' || !v.trim()) return;
        ui.attach = false;
        const name = v.trim().slice(0, 200);
        const fromBag = kind === 'gift' && s && bag.includes(name);
        if (fromBag) { addItem(s, name, -1); keep(); }
        tick(1);
        (m.phone[who] ??= []).push(newText({ me: true, kind, t: name, ...(fromBag ? { fromBag: true } : {}) }));
        saveMeta(); refresh(); if (!ui.quiet) reply(who);
    }
    // 🔄 their last answer goes (with any money or gift it brought) and they answer again
    function redoReply() {
        const m = meta(), who = phoneWho(), t = m?.phone?.[who]; if (!t) return;
        const from = t.findLastIndex((x) => x.me) + 1, gone = t.splice(from);
        if (gone.map((x) => settle(x, who, -1)).some(Boolean)) keep();
        ui.bub = null; saveMeta(); reply(who);
    }
    async function bubTool(act, i, side) {
        const m = meta(true), who = phoneWho(), t = (m.phone[who] ??= []); if (!t[i] && !(act === 'bub-add' && i === -1)) return;
        const P = ctx().Popup.show;
        if (act === 'bub-edit') { const v = await P.input('✏️ 메시지 고치기', '', t[i].t, { rows: 3 }); if (typeof v === 'string' && v.trim()) t[i].t = v.trim().slice(0, 300); }
        else if (act === 'bub-del') { ui.bub = null; return dropTexts(who, [i]); }
        else if (act === 'bub-add') { const v = await P.input(side === 'me' ? '➕ 내 메시지 넣기' : `➕ ${esc(who)}의 메시지 넣기`, '이 메시지 바로 아래에 들어가요.\n[photo] [video] [location] [money] [gift] 를 앞에 쓰면 첨부로 들어가요. 받은 돈 · 선물은 지갑 · 가방에 들어가요.', '', { rows: 3 }); if (typeof v === 'string' && v.trim()) { const x = { me: side === 'me', ...readLine(v), at: t[i]?.at ?? Date.now(), when: t[i]?.when ?? stamp(), pos: t[i]?.pos ?? anchor() }; t.splice(i + 1, 0, x); if (!x.me && receive(x, who)) { keep(); refresh(); } } }
        ui.bub = null; saveMeta(); renderPhone();
    }
    const TABS = [['talk', '💬', '메신저'], ['sns', '📸', 'SNS'], ['bell', '🔔', '알림'], ['wallet', '👛', '지갑'], ['map', '🗺️', '지도'], ['love', '💞', '관계'], ['bag', '🎒', '가방'], ['luck', '🔮', '운세']];
    const contacts = () => {
        const m = meta(), all = m?.setup?.cast ?? [], gone = new Set(m?.gone ?? []), cast = all.filter((c) => !c.off && !gone.has(c.name)), as = m?.contactAs ?? {};
        const extra = Object.keys(m?.phone ?? {}).filter((n) => !all.some((c) => c.name === n) && !gone.has(n)).map((name) => {
            const real = cast.find((c) => c.name === as[name]);   // the person really writing behind a nickname
            return { ...(real ?? {}), name, emoji: '👤', core: real?.core ?? (as[name] ? cardCore(as[name]) : (m?.sns?.Fate?.people?.[name]?.core ?? '')), emoji2: m?.sns?.Fate?.people?.[name]?.emoji, real: real?.name ?? as[name] ?? '' };
        });
        return [...cast, ...extra];
    };
    // Rename a contact (e.g. a nickname once the real person is revealed). Renaming onto someone already in the cast merges the threads.
    async function addContact() {
        const m = meta(true); if (!m) return;
        const v = await ctx().Popup.show.input('➕ 새 연락처', '이름이나 별명을 적어 주세요. 앱 이름은 「이름 / 앱」처럼 쓰면 같이 붙어요. 예: 지수 / 동창 모임', '');
        if (typeof v !== 'string' || !v.trim()) return;
        const [name, app] = v.split('/').map((x) => x.trim().slice(0, 30));
        if (!name) return;
        (m.phone ??= {})[name] ??= [];
        if (app) (m.contactApp ??= {})[name] = app;
        ui.who = name; saveMeta(); renderPhone();
    }
    async function threadNote(who) {
        const m = meta(); if (!m || !who) return;
        const v = await ctx().Popup.show.input('📝 이 대화방 지시', `${esc(who)}의 답장에만 적용돼요. 비우면 꺼져요.\n예: 답을 짧게, 이모티콘 많이, 바로 답하지 말고 뜸 들이기`, m.threadNote?.[who] ?? '', { rows: 3 });
        if (typeof v !== 'string') return;
        (m.threadNote ??= {})[who] = v.trim().slice(0, 300); if (!m.threadNote[who]) delete m.threadNote[who];
        saveMeta(); renderPhone();
    }
    async function renameContact(old) {
        const m = meta(); if (!m || !old) return;
        const v = await ctx().Popup.show.input('📝 연락처 이름', '폰에 보일 이름이에요. 같이 나오는 인물 이름으로 바꾸면 그 사람과 대화가 합쳐져요.', old);
        const name = typeof v === 'string' ? v.trim().slice(0, 30) : '';
        if (!name || name === old) return;
        const ph = (m.phone ??= {});
        ph[name] = [...(ph[name] ?? []), ...(ph[old] ?? [])]; delete ph[old];
        for (const k of ['unreadBy', 'contactApp', 'contactAs', 'threadNote']) { const o = m[k]; if (o && old in o) { if (!(name in o)) o[name] = o[old]; delete o[old]; } }
        if (m.contactAs?.[name] === name || (m.setup?.cast ?? []).some((c) => c.name === name)) delete m.contactAs?.[name];
        const s = cur();
        if (s && s.like?.[old] != null) {   // the bond made by text goes with the name; on meeting the real person, the warmer of the two stays
            const real = (m.setup?.cast ?? []).find((c) => c.name === name);
            s.like[name] = Math.max(s.like[old], s.like[name] ?? real?.like ?? 0); delete s.like[old];
            s.likeLog = (s.likeLog ?? []).map((l) => (l.name === old ? { ...l, name } : l)); keep();
        }
        ui.who = name; saveMeta(); refresh();
    }
    function cardCore(name) {   // a short sketch from the open card, for a nickname that hides the card's own character
        try { const c = ctx(); if (c.name2 !== name) return ''; const f = c.getCharacterCardFields?.() ?? {}; return String([f.description, f.personality].filter(Boolean).join('\n')).slice(0, 1500); } catch (e) { return ''; }
    }
    const phoneWho = () => (contacts().some((c) => c.name === ui.who) ? ui.who : '');
    const stamp = () => { const s = cur(); return s ? { day: s.day, min: s.min } : null; };
    // 🌐 the phone shows Korean (the Korean half, or a translation) unless 「원문」 is chosen; the AI always reads the original
    function koView() { return !['orig', 'English', 'Japanese'].includes(cfg().msgLang); }
    function shown(x) { const p = pairOf(x.t); return koView() ? (x.ko || p.ko || p.en) : p.en; }
    // texts that came without a Korean half (older ones, or the AI forgot) are translated once when their room is opened
    const trTried = new Set();
    async function translateRoom(who) {
        const m = meta(), t = m?.phone?.[who], lang = cfg().lang || 'Korean'; if (!t || !koView() || trTried.has(who)) return;
        // in a Korean story only what a photo, video or voice message says can still be foreign
        const media = (x) => ['photo', 'video', 'voice', 'loc'].includes(x.kind);
        const todo = t.filter((x) => !x.ko && x.t && !/[가-힣]/.test(x.t) && /[a-z]{3}/i.test(x.t) && (media(x) || (!x.kind && lang !== 'Korean'))).slice(-20);
        trTried.add(who); if (!todo.length) return;
        try {
            const res = await side('You translate text messages into natural, casual Korean as people really text. Keep emoji. Answer with a JSON array of strings only, one per input, same order.', JSON.stringify(todo.map((x) => x.t)));
            const a = String(res ?? ''), arr = (() => { try { return JSON.parse(a.slice(a.indexOf('['), a.lastIndexOf(']') + 1)); } catch (e) { return null; } })();
            if (!Array.isArray(arr)) return;
            todo.forEach((x, k) => { const v = String(arr[k] ?? '').trim(); if (v && /[가-힣]/.test(v)) x.ko = v.slice(0, 300); });
            saveMeta(); renderPhone();
        } catch (e) { trTried.delete(who); }
    }
    // 👤 a profile: their face, how they show in the phone, where the two of you stand, the photos they sent
    function profileView(m, st, who) {
        const people = contacts(), c = people.find((x) => x.name === who) ?? { name: who }, v = st?.like?.[c.real || who] ?? st?.like?.[who] ?? c.like ?? 10;
        const card = c.real ? null : cardPic(who, true), log = (st?.likeLog ?? []).filter((l) => l.name === who || l.name === c.real).slice(-3).reverse();
        const photos = (m.phone?.[who] ?? []).filter((x) => !x.me && (x.kind === 'photo' || x.kind === 'video')).slice(-6).reverse();
        const about = (c.about || (/[가-힣]/.test(c.core ?? '') ? c.core : '')).slice(0, 220);   // the Korean line for the screen; the English sheet stays for the AI
        return `<div class="fl-prof"><button class="fl-x in fl-prof-x" data-act="profile" data-k="" aria-label="닫기">✕</button><div class="fl-prof-pic" data-fl-who="${esc(c.real || who)}" data-fl-own="${esc(card?.folder ?? '')}">${card ? `<img src="${esc(card.pic)}" alt="">` : `<span>${esc(c.emoji ?? '👤')}</span>`}</div>
<b class="fl-prof-name">${esc(who)}</b>${m.contactApp?.[who] ? `<small class="fl-prof-app">${esc(m.contactApp[who])}</small>` : ''}
${about ? `<p class="fl-prof-about">${esc(about)}</p>` : ''}
<div class="fl-prof-love"><span>${stageOf(v, st?.bond?.[c.real || who]?.tie).ko} · 💗 ${v}</span>${heart(v)}${log.map(logRow).join('')}</div>
${photos.length ? `<p class="fl-label">받은 사진</p><div class="fl-prof-photos">${photos.map((x) => `<span><i>${ATTACH[x.kind]}</i>${esc(x.ko || x.t)}</span>`).join('')}</div>` : ''}
${(() => { const pp = sns()?.people?.[who]; return pp && (pp.status || pp.bio) ? `<p class="fl-label">${SNS_APPS[snsApp()].icon} ${snsApp()}</p>${pp.status ? `<p class="fl-prof-status">“${esc(tx(pp.status))}”</p>` : ''}${pp.bio ? `<p class="fl-prof-about">${esc(tx(pp.bio))}</p>` : ''}` : ''; })()}<button class="fl-plain" data-act="profile" data-k="">💬 대화로</button></div>`;
    }
    function renderPhone() {
        const el = $('fl-phone'); if (!el) return;
        const open = !!ui.side && hasChat();
        el.hidden = !open; if (!open) { el._flHtml = ''; return; }
        el.classList.add('fl-panel');
        if (ui.side === 'settings') {   // a redraw keeps the scroll and whatever field is being typed in
            const html = settingsPage(); if (el._flHtml === html) return;   // nothing changed: leave the page alone
            el._flHtml = html;
            const keepTop = el.querySelector('.fl-pbody')?.scrollTop ?? 0, act = document.activeElement;
            const field = el.contains(act) && act.matches?.('[data-edit],[data-cfg],[data-cfgs],[data-asset-new]') ? { sel: act.dataset.edit ? `[data-edit="${act.dataset.edit}"]` : act.dataset.cfg ? `[data-cfg="${act.dataset.cfg}"]` : act.dataset.cfgs ? `[data-cfgs="${act.dataset.cfgs}"]` : '[data-asset-new]', v: act.value, s: act.selectionStart, e: act.selectionEnd } : null;
            el.innerHTML = html;
            const pb = el.querySelector('.fl-pbody'); if (pb) pb.scrollTop = keepTop;
            const back = field && el.querySelector(field.sel);
            if (back) { back.value = field.v; back.focus(); try { back.setSelectionRange(field.s, field.e); } catch (e) { /* number inputs */ } }
            return;
        }
        const fling = !!$('fate-open'); if (fling && ui.tab === 'sns') ui.tab = 'talk';   // 💘 with Fling installed, the SNS tab opens Fling instead of the built-in app
        const m = meta(), st = cur(), cast = m?.setup?.cast ?? [], who = phoneWho(), people = contacts();
        let body = '<p class="fl-dim">첫 턴이 지나면 쓸 수 있어요.</p>', foot = '';
        if (ui.profile && ui.tab === 'talk' && m) body = profileView(m, st, ui.profile);
        else if (m?.phoneOnly && ui.tab === 'talk') ({ body, foot } = talkView(m, st));
        else if (m?.phoneOnly && ui.tab === 'bell') body = alertsView(m);
        else if (m?.phoneOnly) body = '<p class="fl-dim">이 챗은 폰만 켜져 있어요.</p>';
        else if (m?.setup && st) {
            if (ui.tab === 'talk' && !ui.profile) ({ body, foot } = talkView(m, st));
            else if (ui.tab === 'wallet') body = walletView(m, st);
            else if (ui.tab === 'map') body = mapView(m, st);
            else if (ui.tab === 'bell') body = alertsView(m);
            else if (ui.tab === 'luck') { const l = luckToday(); body = l ? `<div class="fl-big${ui.flip ? ' flip' : ''}">${l.emoji}</div><p class="fl-center"><b>${st.day}일차 · ${esc(l.name)}</b></p><p class="fl-center">${esc(l.ko)}</p>` : `<div class="fl-big">🔮</div><button class="fl-main" data-act="luck">오늘 운세 뽑기</button>`; }
            else if (ui.tab === 'bag') body = bagView(st);
            else if (ui.tab === 'love') body = loveView(m, st, people);
            else if (ui.tab === 'sns') ({ body, foot } = snsView(m));
        }
        const head = ui.tab === 'talk' && who ? `<button class="fl-back" data-act="back" aria-label="목록으로">‹</button><button class="fl-av-btn" data-act="profile" data-k="${esc(who)}" aria-label="프로필">${avatarOf(who, 30)}</button><span class="fl-tname" data-act="rename" title="눌러서 이름 바꾸기">${esc(who)}${(() => { const lt = (m?.phone?.[who] ?? []).findLast((x) => !x.me && x.when), sub = [m?.contactApp?.[who], lt && st ? agoText(lt.when, st) : ''].filter(Boolean).join(' · '); return sub ? `<small>${esc(sub)}</small>` : ''; })()}</span>` : (ui.tab === 'sns' && m?.setup && st ? snsHead() : (() => { const tb = TABS.find((x) => x[0] === ui.tab); return tb ? `${tb[1]} ${tb[2]}` : '📱'; })());
        const callBtn = ui.tab === 'talk' && who ? `<button class="fl-x in${m?.threadNote?.[who] ? ' on' : ''}" data-act="tnote" aria-label="이 대화방 지시" title="${esc(m?.threadNote?.[who] || '이 대화방에만 거는 지시')}">📝</button>`+`<button class="fl-x in${ui.call ? ' on' : ''}" data-act="call" aria-label="${ui.call ? '통화 끊기' : '통화로 전환'}">${ui.call ? '📵' : '📞'}</button>` : '';
        const unread = unreadAll({ unreadBy: m?.unreadBy });
        const html = `<div class="fl-phead"><b>${head}</b><span>${callBtn}<button class="fl-x in" data-act="side-close" aria-label="폰 닫기">✕</button></span></div><div class="fl-pbody">${ringCard()}${body}</div>${foot}<div class="fl-tabs">${TABS.map((x) => (x[0] === 'sns' && fling ? ['sns', '💘', '플링'] : x)).map(([k, e, t]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-k="${k}">${e}<small>${t}</small>${k === 'sns' && !fling && m?.snsNew ? '<b class="fl-count">N</b>' : ''}${k === 'talk' && unread ? `<b class="fl-count">${unread > 99 ? '99+' : unread}</b>` : ''}</button>`).join('')}</div>`;
        if (el._flHtml === html) return;   // nothing changed: no redraw (pictures, scroll and typing stay as they are)
        el._flHtml = html;
        // what the person was doing survives the redraw: a half-typed text, the focus, where they had scrolled to
        const inp = el.querySelector('#fl-phone-in'), typed = inp?.value ?? '', focused = document.activeElement === inp;
        const oldPb = el.querySelector('.fl-pbody')?.scrollTop ?? 0;
        const oldTh = el.querySelector('.fl-thread'), sameRoom = el.dataset.room === `${ui.tab}:${who}`;
        const atEnd = !oldTh || oldTh.scrollHeight - oldTh.scrollTop - oldTh.clientHeight < 40, oldTop = oldTh?.scrollTop ?? 0, oldCount = Number(el.dataset.count ?? -1);
        el.innerHTML = html;
        const count = who ? (m?.phone?.[who]?.length ?? 0) : -1;
        el.dataset.room = `${ui.tab}:${who}`; el.dataset.count = String(count);
        if (who && ui.tab === 'talk') translateRoom(who);
        const pp = el.querySelector('.fl-prof-pic[data-fl-who]');
        if (pp) spriteFor(pp.dataset.flWho, 'neutral', 0, pp.dataset.flOwn).then((src) => { if (src && pp.isConnected) { pp.innerHTML = ''; const img = document.createElement('img'); img.src = src; pp.append(img); pp.classList.add('sprite'); } });
        const th = el.querySelector('.fl-thread');
        if (th) th.scrollTop = !sameRoom || atEnd || count > oldCount ? th.scrollHeight : oldTop;   // new texts pull down; reading old ones stays put
        if (ui.tab === 'map') {   // the map opens on where I am; picking a pin keeps the place
            const pb = el.querySelector('.fl-pbody'), me = el.querySelector('.fl-pin.here');
            if (pb && sameRoom) pb.scrollTop = oldPb;
            else if (pb && me) pb.scrollTop += me.getBoundingClientRect().top - pb.getBoundingClientRect().top - pb.clientHeight / 2;
        }
        const ni = el.querySelector('#fl-phone-in');
        if (ni && sameRoom) { ni.value = typed; if (focused) ni.focus(); }
    }
    // 📞 someone calls: a card on top of the phone; answered it opens their room as a call, declined or let ring it stays as a line
    function missedCall(declined = false) {
        const r = ui.ring, m = meta(); ui.ring = null; if (!r || !m) return;
        (m.phone[r.who] ??= []).push(newText({ me: false, kind: 'calllog', t: declined ? '거절한 전화' : '📵 부재중 전화' }));
        saveMeta();
    }
    function ringAct(act) {
        const r = ui.ring; if (!r) return;
        if (act === 'ring-no') { missedCall(true); refresh(); setTimeout(() => reply(r.who, { missed: true }), 1500); return; }   // turned down: they may text instead
        ui.ring = null; ui.side = 'phone'; ui.tab = 'talk'; ui.who = r.who; ui.call = true; ui.callAt = stamp();
        const m = meta(); if (m) (m.unreadBy ??= {})[r.who] = 0;
        saveMeta(); refresh(); $('fl-phone-in')?.focus();
    }
    const ringCard = () => (ui.ring ? `<div class="fl-ring">${avatarOf(ui.ring.who, 44)}<span><small>전화 왔어요</small><b>${esc(ui.ring.who)}</b></span><button class="no" data-act="ring-no" aria-label="거절">📵</button><button class="yes" data-act="ring-yes" aria-label="받기">📞</button></div>` : '');
    // 📞 a call: starts on the game clock, ends as a line in the chat with how long it took
    function callToggle() {
        const m = meta(), who = phoneWho();
        if (!ui.call) { ui.call = true; ui.callAt = stamp(); ui.dial = who; if (m && who) m.phone[who] ??= []; renderPhone(); if (who) reply(who, { ring: true }); return; }   // it rings first: they pick up and speak, or they do not
        ui.call = false; ui.dial = '';
        const now = stamp(), mins = ui.callAt && now ? Math.max(0, gap(now, ui.callAt)) : 0;
        if (m && who && (m.phone?.[who] ?? []).some((x) => x.call)) { (m.phone[who] ??= []).push(newText({ me: true, seen: true, kind: 'calllog', t: `통화 ${mins}분` })); saveMeta(); }
        ui.callAt = null; renderPhone();
    }
    // ---------- 🗑 deleting texts: no "are you sure", an undo instead; pick many with a long press ----------
    // what a text moved in the wallet and bag, taken back (sign -1) or put back (sign +1)
    function settle(x, who, sign, s = cur()) {
        if (x.gem || x.gemPaid) { const d = sns(true); d.gems = Math.max(0, d.gems + sign * ((x.gem ?? 0) - (x.gemPaid ?? 0))); return true; }
        if (!s) return false;
        if (!x.me && x.kind === 'pay' && x.got) { s.money = Math.max(0, s.money + sign * x.got); logMoney(s, sign * x.got, sign < 0 ? `${who} 송금 취소` : `${who}에게 받음`); return true; }
        if (!x.me && x.kind === 'gift' && x.got) { addItem(s, x.t, sign); return true; }
        if (x.me && x.kind === 'pay' && x.paid) { s.money = Math.max(0, s.money - sign * x.paid); logMoney(s, -sign * x.paid, sign < 0 ? `${who} 송금 취소` : `${who}에게 송금`); return true; }
        if (x.me && x.kind === 'gift' && x.fromBag) { addItem(s, x.t, -sign); return true; }
        return false;
    }
    // a text a story reply brought lives on that reply too: take it off there, or a swipe brings it back
    function unGot(x, who) {
        const msg = ctx().chat?.[x.mes]; if (!msg) return null;
        const lists = [msg.extra?.fl?.got, msg.swipe_info?.[msg.swipe_id ?? 0]?.extra?.fl?.got].filter(Array.isArray);
        let taken = null;
        for (const list of [...new Set(lists)]) {
            const k = list.findIndex((g) => g.from === who && readLine(g.msg).t === x.t);
            if (k >= 0) taken = list.splice(k, 1)[0];
        }
        return taken;
    }
    let undoTimer = null;
    function dropTexts(who, idxs, opt = {}) {
        const m = meta(), t = m?.phone?.[who]; if (!t) return;
        const set = new Set(idxs), gone = t.map((x, i) => ({ i, x })).filter(({ i }) => set.has(i));
        if (!gone.length && !opt.room) return;
        let moved = false, story = false;
        for (const g of gone) {
            moved = settle(g.x, who, -1) || moved;
            if (g.x.mes != null) { g.got = unGot(g.x, who); story = story || !!g.got; }
        }
        m.phone[who] = t.filter((_, i) => !set.has(i));
        const room = opt.room ? { unread: m.unreadBy?.[who], app: m.contactApp?.[who], as: m.contactAs?.[who], note: m.threadNote?.[who], pin: (m.pinned ?? []).includes(who) } : null;
        if (opt.room) { delete m.phone[who]; for (const k of ['unreadBy', 'contactApp', 'contactAs', 'threadNote']) if (m[k]) delete m[k][who]; m.pinned = (m.pinned ?? []).filter((n) => n !== who); if (ui.who === who) ui.who = ''; }
        if (moved || story) keep();
        ui.sel = null; ui.bub = null; ui.room = null;
        ui.undo = { who, gone, room, n: gone.length };
        saveMeta(); refresh();
        clearTimeout(undoTimer); undoTimer = setTimeout(() => { ui.undo = null; renderPhone(); }, 6000);
    }
    function undoDrop() {
        const u = ui.undo, m = meta(); if (!u || !m) return;
        const t = (m.phone[u.who] ??= []);
        let moved = false;
        for (const g of u.gone) {   // back in their old places, oldest first
            t.splice(Math.min(g.i, t.length), 0, g.x);
            moved = settle(g.x, u.who, +1) || moved;
            if (g.got) { const msg = ctx().chat?.[g.x.mes]; const fl = msg?.extra?.fl; if (fl) { (fl.got ??= []).push(g.got); const sw = msg.swipe_info?.[msg.swipe_id ?? 0]?.extra?.fl; if (sw && sw !== fl) (sw.got ??= []).push(g.got); moved = true; } }
        }
        if (u.room) {
            if (u.room.unread) (m.unreadBy ??= {})[u.who] = u.room.unread;
            for (const [k, v] of [['contactApp', u.room.app], ['contactAs', u.room.as], ['threadNote', u.room.note]]) if (v) (m[k] ??= {})[u.who] = v;
            if (u.room.pin) (m.pinned ??= []).push(u.who);
        }
        if (moved) keep();
        clearTimeout(undoTimer); ui.undo = null; saveMeta(); refresh();
    }
    // a long press (or right click) starts picking: on a text it picks that text, on a chat it opens the chat's menu
    function onPress(e) {
        const b = e.target.closest?.('#fl-phone [data-act="bub"], #fl-phone [data-act="who"]'); if (!b) return;
        if (e.type === 'contextmenu') { e.preventDefault(); return pressed(b); }
        clearTimeout(onPress.t);
        if (e.type !== 'pointerdown') return;
        onPress.t = setTimeout(() => { onPress.swallow = true; pressed(b); }, 450);
    }
    function pressed(b) {
        if (b.dataset.act === 'who') { ui.room = b.dataset.k; renderPhone(); return; }
        const i = Number(b.dataset.i);
        ui.bub = null; ui.sel = new Set([...(ui.sel ?? []), i]); ui.selFrom = Math.min(ui.selFrom ?? i, i); renderPhone();
    }
    function selAct(act) {
        const who = phoneWho(), t = meta()?.phone?.[who] ?? [];
        if (act === 'sel-x') { ui.sel = null; ui.selFrom = null; }
        else if (act === 'sel-end') { const from = Math.min(...(ui.sel?.size ? ui.sel : [t.length - 1])); ui.sel = new Set(t.map((_, i) => i).filter((i) => i >= from)); }
        else if (act === 'sel-del') { const list = [...(ui.sel ?? [])]; ui.selFrom = null; return dropTexts(who, list); }
        renderPhone();
    }
    // 🚫 struck off: gone from the phone and 관계, and nothing of theirs comes in any more (⚙️ 관계 ↩ brings them back)
    function goneAdd(who) {
        const m = meta(); if (!m || !who) return;
        m.gone = [...new Set([...(m.gone ?? []), who])];
        if (ui.who === who) ui.who = ''; if (ui.rel === who) ui.rel = '';
        delete m.unreadBy?.[who]; saveMeta(); toast(`🚫 ${who} · 관계와 연락처에서 뺐어요. ⚙️ 관계에서 되돌릴 수 있어요.`);
    }
    function roomAct(act, who) {
        const m = meta(); if (!m || !who) return;
        if (act === 'room-x') ui.room = null;
        else if (act === 'room-pin') { const p = new Set(m.pinned ?? []); p.has(who) ? p.delete(who) : p.add(who); m.pinned = [...p]; ui.room = null; saveMeta(); }
        else if (act === 'room-clear') return dropTexts(who, (m.phone?.[who] ?? []).map((_, i) => i));
        else if (act === 'room-del') return dropTexts(who, (m.phone?.[who] ?? []).map((_, i) => i), { room: true });
        else if (act === 'room-block') { goneAdd(who); ui.room = null; refresh(); return; }
        renderPhone();
    }
    // 💬 who a text from the choices goes to: the open chat, else whoever just texted in the story
    function phoneTarget() {
        if (ui.side === 'phone' && ui.tab === 'talk' && phoneWho()) return phoneWho();
        const fl = lastFl(); return fl?.text?.from && contacts().some((c) => c.name === fl.text.from) ? fl.text.from : '';
    }

    // ---------- 📸 SNS: one app in the phone, sorted by service (Fate first; more can be added to SNS_APPS) ----------
    // Talking still happens in the messenger: a match or a DM opens that person's room, tinted like the service.
    // Fate is a dating app drawn around the red thread of fate: swipe cards, a nearby map, anonymous notes, 💎 to spend.
    const SNS_APPS = { Fate: { icon: '💘', kind: 'dating', en: 'the dating app Fate', logo: '<span class="fate-logo">fate<svg viewBox="0 0 34 20" aria-hidden="true"><path d="M1 14c6 0 7-10 13-10 5 0 5 7 1 7-4 0-3-8 4-8 6 0 8 9 14 9"/></svg></span>' } };
    const snsApp = () => 'Fate';
    // traits: the English key goes to the AI, the Korean label is only shown
    const TAGS = [['kind', '다정한'], ['playful', '장난스러운'], ['calm', '차분한'], ['blunt', '무뚝뚝한'], ['shy', '수줍은'], ['bold', '적극적인'], ['witty', '웃긴'], ['serious', '진지한'], ['night owl', '올빼미'], ['homebody', '집콕'], ['fitness', '운동'], ['travel', '여행'], ['food', '맛집'], ['drinks', '술'], ['games', '게임'], ['music', '음악'], ['books', '책'], ['movies', '영화'], ['pets', '동물'], ['art', '예술']];
    const GENDERS = [['any', '누구나'], ['m', '남자'], ['f', '여자']], AGES = [[20, '20대'], [30, '30대'], [40, '40대 이상']], KMS = [[1, '1km'], [5, '5km'], [20, '20km'], [0, '어디든']];
    const tagKo = (k) => TAGS.find((x) => x[0] === k)?.[1] ?? k;
    const FIND_COST = 10, GIFT = 5, PACK = 10;
    function sns(create = false) {
        const m = meta(create); if (!m) return null;
        if (!m.sns && !create) return null;
        m.sns ??= {};
        const d = (m.sns[snsApp()] ??= { me: { bio: '', status: '', photos: [] }, people: {}, posts: [], cards: [] });
        d.me.tags ??= []; d.want ??= { gender: 'any', ages: [], km: 0, tags: [] }; d.gems ??= 30; d.knocks ??= [];
        return d;
    }
    const snsPerson = (name) => { const d = sns(true); return (d.people[name] ??= { bio: null, status: null, photos: [] }); };
    const tx = (x) => (x ? (koView() && x.ko ? x.ko : x.t) : '');
    const jsonOf = (text, a, b) => { const t = String(text ?? ''), i = t.indexOf(a), j = t.lastIndexOf(b); if (i < 0 || j <= i) return null; try { return JSON.parse(t.slice(i, j + 1)); } catch (e) { return null; } };
    const pairText = (v) => { const p = pairOf(String(v ?? '').slice(0, 400)); return { t: p.en.slice(0, 240), ...(p.ko ? { ko: p.ko.slice(0, 240) } : {}) }; };
    const isSnsApp = (who) => !!SNS_APPS[meta()?.contactApp?.[who]];
    const gemsOf = (t) => { const g = /💎\s*(\d{1,3})|(\d{1,3})\s*(?:diamonds?|다이아)/i.exec(String(t ?? '')); return g ? Math.min(100, Number(g[1] ?? g[2])) : 0; };
    // 💎 1 costs about a hundredth of the money this world starts with, rounded to a clean figure
    const gemRate = () => { const base = (meta()?.setup?.start?.money || 10000) / 100, p = 10 ** Math.floor(Math.log10(Math.max(1, base))); return Math.max(1, Math.round(base / p) * p); };
    // what a story reply said about the app: kept on the reply (so a reroll swaps it), mirrored here
    function snsSync(id) {
        const msg = ctx().chat?.[id], list = msg?.extra?.fl?.sns ?? [], d = sns(list.length > 0); if (!d) return;
        d.posts = d.posts.filter((p) => p.mes !== id);
        for (const p of d.posts) p.comments = (p.comments ?? []).filter((c) => c.mes !== id);
        const at = msg?.extra?.fl?.after ?? cur() ?? {}, when = { day: at.day ?? 1, min: at.min ?? 0 };
        for (const x of list) {
            const pp = snsPerson(x.from), body = { t: x.t, ...(x.ko ? { ko: x.ko } : {}) };
            if (x.kind === 'status') pp.status = body;
            else if (x.kind === 'bio') pp.bio = body;
            else if (x.kind === 'comment') { const mine = d.posts.findLast((p) => p.me); if (mine) (mine.comments ??= []).push({ who: x.from, ...body, mes: id }); }
            else { d.posts.push({ id: `${id}-${d.posts.length}`, who: x.from, kind: x.kind, ...body, when, mes: id, likes: 0, comments: [] }); if (x.kind === 'photo') pp.photos = [...(pp.photos ?? []), body].slice(-9); }
        }
        d.posts = d.posts.slice(-40);
        if (list.length && !(ui.side === 'phone' && ui.tab === 'sns' && ui.sns === 'feed')) meta().snsNew = (meta().snsNew ?? 0) + list.length;
    }
    function snsDrop() {
        const d = sns(), n = (ctx().chat ?? []).length; if (!d) return;
        d.posts = d.posts.filter((p) => !(p.mes >= n) && !(p.pos >= n));
        for (const p of d.posts) p.comments = (p.comments ?? []).filter((c) => !(c.mes >= n));
        saveMeta();
    }
    // ----- pictures: the person's own picture when there is one, otherwise a soft colour of their own
    const hue = (s) => { let h = 7; for (const ch of String(s ?? '')) h = (h * 31 + ch.codePointAt(0)) % 360; return h; };
    const picSrc = (name) => { if (name === ctx().name1) return document.querySelector('#chat .mes[is_user="true"] .avatar img')?.getAttribute('src') || null; const c = contacts().find((x) => x.name === name); return (c && !c.real ? cardPic(c.name, true)?.pic : null) || null; };
    const snsFace = (name, size = 36) => (name === ctx().name1 ? `<span class="fl-av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .5)}px">${(() => { const src = picSrc(name); return src ? `<img src="${esc(src)}" alt="">` : '🙂'; })()}</span>` : contacts().some((c) => c.name === name) && picSrc(name) ? avatarOf(name, size) : `<span class="fl-av fate-av" style="--h:${hue(name)};width:${size}px;height:${size}px;font-size:${Math.round(size * .5)}px">${esc(sns()?.people?.[name]?.emoji ?? '👤')}</span>`);
    const facePic = (name, { cls = '', emoji = '', cap = '', over = '' } = {}) => { const src = picSrc(name); return `<div class="fate-pic ${cls}" style="--h:${hue(name)}">${src ? `<img src="${esc(src)}" alt="" draggable="false">` : `<i>${esc(emoji || sns()?.people?.[name]?.emoji || (name === ctx().name1 ? '🙂' : '👤'))}</i>`}${cap ? `<span class="fate-cap">📷 ${esc(cap)}</span>` : ''}${over}</div>`; };
    const shotPic = (text, cls = '') => `<div class="fate-pic shot ${cls}" style="--h:${hue(text)}"><span>${esc(text)}</span></div>`;
    const tagRow = (tags, d) => ((tags ?? []).length ? `<span class="fate-tags">${tags.slice(0, 4).map((k) => `<em class="${d.want.tags.includes(k) ? 'hit' : ''}">${esc(tagKo(k))}</em>`).join('')}</span>` : '');
    const kmText = (km) => (km || km === 0 ? `${km < 1 ? '1km 이내' : `${Math.round(km)}km`}` : '');
    function postHtml(p) {
        const open = ui.snsOpen === p.id, cs = p.comments ?? [];
        const body = p.kind === 'photo' ? shotPic(tx(p), 'wide') : `<p>${esc(tx(p))}</p>`;
        return `<div class="fl-post fate-post"><button class="fl-post-head" data-act="sns-who" data-k="${esc(p.who)}">${snsFace(p.who)}<span><b>${esc(p.who)}</b><small>${p.when ? (cur() ? agoText(p.when, cur()) : `${p.when.day}일차 ${hhmm(p.when.min)}`) : ''}</small></span></button>${body}
<div class="fate-acts"><button class="fl-like${p.liked ? ' on' : ''}" data-act="sns-like" data-k="${esc(p.id)}" aria-label="좋아요">${p.liked ? '♥' : '♡'} ${(p.likes ?? 0) + (p.liked ? 1 : 0)}</button><button data-act="sns-open" data-k="${esc(p.id)}" aria-label="댓글">💬 ${cs.length}</button></div>
${cs.slice(open ? 0 : -2).map((c) => `<p class="fl-cmt"><b>${esc(c.who)}</b> ${esc(tx(c))}</p>`).join('')}
${open ? `<form class="fl-own fl-cmt-in" data-act="sns-comment" data-k="${esc(p.id)}"><input placeholder="댓글 달기" autocomplete="off" aria-label="댓글"><button aria-label="올리기">↑</button></form>` : ''}</div>`;
    }
    const wantKo = (w) => [w.gender !== 'any' && GENDERS.find((x) => x[0] === w.gender)?.[1], w.ages.length && AGES.filter((x) => w.ages.includes(x[0])).map((x) => x[1]).join('·'), w.km ? `${w.km}km` : '', w.tags.length && (w.tags.length > 2 ? `${tagKo(w.tags[0])} 외 ${w.tags.length - 1}` : w.tags.map(tagKo).join('·'))].filter(Boolean).join(' · ') || '누구나';
    const wantEn = (w) => [w.gender === 'm' ? 'men' : w.gender === 'f' ? 'women' : '', w.ages.length && `aged ${w.ages.map((a) => (a === 40 ? '40 or older' : `${a}-${a + 9}`)).join(' or ')}`, w.km ? `within ${w.km} km` : '', w.tags.length && `who are: ${w.tags.join(', ')}`].filter(Boolean).join(', ') || 'anyone';
    function snsProfile(who, d) {
        const me = who === ctx().name1, pp = me ? d.me : (d.people[who] ?? {}), posts = d.posts.filter((p) => (me ? p.me : p.who === who)).slice(-6).reverse();
        const info = `<div class="fate-info"><b>${esc(who)}${pp.age ? ` <small>${esc(pp.age)}</small>` : ''}</b>${!me && kmText(pp.km) ? `<span>📍 ${kmText(pp.km)}</span>` : ''}</div>`;
        const back = me ? '' : '<button class="fate-back on-pic" data-act="sns-who" data-k="" aria-label="뒤로">‹</button>';
        const wallet = me ? `<div class="fate-wallet"><b>💎 ${d.gems}</b>${cur() && meta()?.setup ? `<button data-act="sns-buy">충전 <small>💎${PACK} · ${money(gemRate() * PACK, meta().setup.currency)}</small></button><button data-act="sns-sell">환전 <small>💎${PACK} → ${money(gemRate() * PACK, meta().setup.currency)}</small></button>` : ''}</div>
<button class="fate-line" data-act="sns-edit" data-k="me"><span>내 특성</span><b>${d.me.tags.length ? esc(d.me.tags.map(tagKo).join(' · ')) : '골라 주세요'}</b><i>›</i></button>
<button class="fate-line" data-act="sns-edit" data-k="want"><span>찾는 사람</span><b>${esc(wantKo(d.want))}</b><i>›</i></button>` : '';
        return `<div class="fl-prof fate-prof">${facePic(who, { cls: 'hero', over: back + info })}
${me ? `<input class="fl-prof-edit" data-sns="status" value="${esc(pp.status?.t ?? pp.status ?? '')}" placeholder="상태메시지" maxlength="60"><textarea class="fl-prof-edit" data-sns="bio" rows="2" placeholder="자기소개" maxlength="200">${esc(pp.bio?.t ?? pp.bio ?? '')}</textarea>${wallet}` : `${pp.status ? `<p class="fl-prof-status">${esc(tx(pp.status))}</p>` : ''}${pp.bio ? `<p class="fl-prof-about">${esc(tx(pp.bio))}</p>` : ''}${tagRow(pp.tags, d)}`}
${(pp.photos ?? []).length ? `<div class="fate-grid">${pp.photos.slice(-6).reverse().map((x) => shotPic(tx(x))).join('')}</div>` : ''}
${posts.map((p) => postHtml(p)).join('')}</div>`;
    }
    function prefsView(d) {
        const chips = (act, list, on) => `<div class="fate-chips">${list.map(([k, l]) => `<button class="fate-chip${on(k) ? ' on' : ''}" data-act="${act}" data-k="${esc(k)}">${esc(l)}</button>`).join('')}</div>`;
        const top = (t, sub = '') => `<div class="fate-sub"><button class="fate-back" data-act="sns-edit" data-k="" aria-label="뒤로">‹</button><b>${t}</b><small>${sub}</small></div>`;
        if (ui.snsEdit === 'me') return `<div class="fate">${top('내 특성', `${d.me.tags.length}/5`)}${chips('sns-mytag', TAGS, (k) => d.me.tags.includes(k))}</div>`;
        return `<div class="fate">${top('찾는 사람')}<p class="fl-label">성별</p>${chips('sns-gender', GENDERS, (k) => d.want.gender === k)}<p class="fl-label">나이</p>${chips('sns-age', AGES, (k) => d.want.ages.includes(k))}<p class="fl-label">거리</p>${chips('sns-km', KMS, (k) => d.want.km === k)}<p class="fl-label">특성</p>${chips('sns-wtag', TAGS, (k) => d.want.tags.includes(k))}</div>`;
    }
    // 🗺️ who is near: me in the middle, everyone else by how far they are
    function nearView(d) {
        const u = ctx().name1, pts = [
            ...Object.entries(d.people).filter(([n, p]) => p.km != null && isSnsApp(n)).map(([n, p]) => ({ n, km: p.km, kind: 'match', e: p.emoji })),
            ...d.knocks.filter((k) => k.km != null).map((k) => ({ n: k.name, km: k.km, kind: 'knock', e: '✉️' })),
            ...d.cards.filter((c) => c.km != null).map((c) => ({ n: c.name, km: c.km, kind: 'card', e: '?' })),
        ], max = Math.max(d.want.km || 0, ...pts.map((p) => p.km), 1);
        const dots = pts.map((p) => { const r = 13 + 34 * Math.min(1, p.km / max), a = hue(p.n) * Math.PI / 180; return `<button class="fate-dot ${p.kind}" style="left:${(50 + r * Math.cos(a)).toFixed(1)}%;top:${(50 + r * Math.sin(a)).toFixed(1)}%;--h:${hue(p.n)}" data-act="sns-dot" data-k="${esc(p.n)}" data-kind="${p.kind}" aria-label="${esc(p.kind === 'card' ? '아직 모르는 사람' : p.n)}"><i>${esc(p.e || '👤')}</i>${p.kind === 'card' ? '' : `<small>${esc(p.n)} · ${kmText(p.km)}</small>`}</button>`; }).join('');
        return `<div class="fate-map"><span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"><em>${kmText(max)}</em></span>${dots}<span class="fate-me">${snsFace(u, 44)}</span></div>${pts.length ? '' : '<p class="fate-lead">아직 근처에 아는 사람이 없어요</p>'}`;
    }
    const snsHead = () => { const d = sns(true); return `${SNS_APPS[snsApp()].logo}<button class="fate-gems" data-act="sns-view" data-k="me" aria-label="다이아 ${d.gems}개">💎 ${d.gems}</button>`; };
    function snsView(m) {
        const d = sns(true), view = ui.sns || 'match', u = ctx().name1;
        if (m.snsNew && view === 'feed') { m.snsNew = 0; saveMeta(); }
        if (ui.snsMatch) {   // the moment two people like each other: a red thread ties the two faces
            const pp = d.people[ui.snsMatch] ?? {}, first = (m.phone?.[ui.snsMatch] ?? []).find((x) => !x.me && !x.kind);
            return { body: `<div class="fate fate-match"><div class="fate-pair">${snsFace(u, 88)}<svg viewBox="0 0 120 40" aria-hidden="true"><path pathLength="1" d="M0 20c20-22 34 22 52 4 10-10-6-20-8-6-2 12 22 14 30 2 12-18 30 10 46 0"/></svg>${snsFace(ui.snsMatch, 88)}</div><h3>이어졌어요</h3><p>${esc(ui.snsMatch)}님도 좋아요를 눌렀어요</p>${first ? `<p class="fate-first">${esc(shown(first))}</p>` : ''}<button class="fate-cta" data-act="sns-dm" data-k="${esc(ui.snsMatch)}">메시지 보내기</button><button class="fate-quiet" data-act="sns-keep">계속 둘러보기</button></div>`, foot: '' };
        }
        if (ui.snsEdit) return { body: prefsView(d), foot: '' };
        if (ui.snsWho) return { body: `<div class="fate">${snsProfile(ui.snsWho, d)}</div>`, foot: `<div class="fate-foot">${isSnsApp(ui.snsWho) ? `<button class="fate-quiet gift" data-act="sns-gift" data-k="${esc(ui.snsWho)}">💎 ${GIFT} 선물</button>` : ''}<button class="fate-cta" data-act="sns-dm" data-k="${esc(ui.snsWho)}">메시지 보내기</button></div>` };
        const nav = `<div class="fate-nav">${[['match', '만나기'], ['near', '지도'], ['feed', '소식'], ['me', '나']].map(([k, l]) => `<button class="${view === k ? 'on' : ''}" data-act="sns-view" data-k="${k}">${l}${k === 'feed' && (m.snsNew || d.knocks.length) ? '<i></i>' : ''}</button>`).join('')}</div>`;
        if (view === 'me') return { body: `<div class="fate">${nav}${snsProfile(u, d)}</div>`, foot: `<form class="fl-send" data-act="sns-post"><button type="button" class="fl-round${ui.snsPhoto ? ' on' : ''}" data-act="sns-photo" aria-label="사진으로 올리기" title="사진으로 올리기">📷</button><input placeholder="${ui.snsPhoto ? '어떤 사진인지 적어 주세요' : '무슨 생각 해요?'}" autocomplete="off" aria-label="글 올리기"><button aria-label="올리기">↑</button></form>` };
        if (view === 'near') return { body: `<div class="fate">${nav}${nearView(d)}</div>`, foot: '' };
        if (view === 'match') {
            const c = d.cards[0], nx = d.cards[1];
            // 📷 more than one photo: thin bars on top, a tap on the left or right of the picture flips (after the SNS cards of 깡뮤니티 · 깡폰)
            const ph = c ? (c.photos?.length ? c.photos : c.photo ? [c.photo] : []) : [], k = Math.max(0, Math.min(ui.snsPic ?? 0, ph.length - 1));
            const flip = ph.length > 1 ? `<span class="fate-bars">${ph.map((_, j) => `<i${j === k ? ' class="on"' : ''}></i>`).join('')}</span><button class="fate-flip l" data-act="sns-flip" data-k="-1" aria-label="이전 사진"></button><button class="fate-flip r" data-act="sns-flip" data-k="1" aria-label="다음 사진"></button>` : '';
            const deck = ui.snsBusy ? `<div class="fate-radar busy"><span></span><span></span>${snsFace(u, 84)}</div><p class="fate-lead">근처를 둘러보는 중이에요</p>`
                : c ? `<div class="fate-deck">${nx ? `<div class="fate-card under"><div class="fate-pic" style="--h:${hue(nx.name)}"></div></div>` : ''}<div class="fate-card top fl-mcard">${facePic(c.name, { emoji: c.emoji, cls: flip ? 'flips' : '', cap: ph[k] ? tx(ph[k]) : '', over: `${flip}<div class="fate-info"><b>${esc(c.name)}${c.age ? ` <small>${esc(c.age)}</small>` : ''}</b>${kmText(c.km) ? `<span>📍 ${kmText(c.km)}</span>` : ''}<p>${esc(tx(c.bio))}</p>${tagRow(c.tags, d)}</div>` })}</div></div><div class="fate-btns"><button class="no" data-act="sns-pass" aria-label="넘기기">✕</button><button class="yes" data-act="sns-heart" aria-label="좋아요">♥</button></div>`
                    : `<div class="fate-radar"><span></span><span></span>${snsFace(u, 84)}</div><p class="fate-lead">${esc(wantKo(d.want))}</p><button class="fate-cta" data-act="sns-find">새 사람 찾기 <small>💎 ${FIND_COST}</small></button><button class="fate-quiet" data-act="sns-edit" data-k="want">찾는 사람 바꾸기</button>`;
            return { body: `<div class="fate">${nav}${deck}</div>`, foot: '' };
        }
        const posts = d.posts.slice().reverse(), mates = contacts().filter((c) => isSnsApp(c.name));
        const knocks = d.knocks.map((k) => `<div class="fate-knock"><span class="fl-av fate-av" style="--h:${hue(k.name)};width:40px;height:40px;font-size:20px">${esc(k.emoji || '👤')}</span><span><b>${esc(k.name)}${kmText(k.km) ? ` <small>${kmText(k.km)}</small>` : ''}</b><p>${esc(tx(k.text))}</p>${k.gems ? `<em>💎 ${k.gems} 선물</em>` : ''}</span><button class="yes" data-act="sns-knock" data-k="${esc(k.id)}">답장</button><button class="no" data-act="sns-knock-no" data-k="${esc(k.id)}" aria-label="지우기">✕</button></div>`).join('');
        const row = mates.length ? `<div class="fate-mates">${mates.map((c) => `<button data-act="sns-who" data-k="${esc(c.name)}">${snsFace(c.name, 54)}<small>${esc(c.name)}</small></button>`).join('')}</div>` : '';
        return { body: `<div class="fate">${nav}${row}${knocks}${posts.length ? posts.map((p) => postHtml(p)).join('') : (row || knocks ? '' : '<p class="fate-lead">아직 소식이 없어요</p>')}</div>`, foot: '' };
    }
    const snsLang = () => { const lang = cfg().lang || 'Korean', pair = lang !== 'Korean' && koView(); return { lang, two: pair ? ' | its Korean translation' : '' }; };
    const cleanTags = (v) => (Array.isArray(v) ? v : []).map((x) => String(x).toLowerCase().trim()).filter((k) => TAGS.some((t) => t[0] === k)).slice(0, 4);
    const kmOf = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(999, Math.round(n * 10) / 10) : null; };
    function addKnocks(list, d) {
        const taken = new Set([...contacts().map((c) => c.name), ...Object.keys(d.people), ...d.knocks.map((k) => k.name)]);
        let n = 0;
        for (const k of (Array.isArray(list) ? list : []).slice(0, 2)) {
            const name = String(k?.name ?? '').slice(0, 20); if (!name || !k?.text || taken.has(name)) continue;
            taken.add(name); n += 1;
            d.knocks.push({ id: `k${Date.now()}${n}`, name, emoji: String(k.emoji ?? '👤').slice(0, 4), km: kmOf(k.km), text: pairText(k.text), gems: Math.max(0, Math.min(10, Math.round(Number(k.gems) || 0))), core: String(k.core ?? '').slice(0, 400) });
            banner({ kind: 'app', app: snsApp(), icon: SNS_APPS[snsApp()].icon, from: name, msg: '쪽지가 왔어요' });
        }
        d.knocks = d.knocks.slice(-6);
    }
    // 🎲 new people to match with: one call, three background characters of this world — and now and then a stranger who writes first
    async function snsFind() {
        const m = meta(), d = sns(true); if (!m || ui.snsBusy) return;
        if (d.gems < FIND_COST) { ui.sns = 'me'; toast('다이아가 모자라요. 충전해 주세요 💎'); return renderPhone(); }
        ui.snsBusy = true; renderPhone();
        try {
            const { lang, two } = snsLang(), u = ctx().name1, taken = [...contacts().map((c) => c.name), ...Object.keys(d.people)].join(', ');
            const res = await side('You invent dating-app profiles for a story world. Answer with JSON only.', `World: ${m.setup?.world ?? 'the world of the current story'}\nApp: ${SNS_APPS[snsApp()].en}. ${u} is browsing.${d.me.bio ? ` ${u}'s own profile: ${d.me.bio.t ?? d.me.bio}` : ''}${d.me.tags.length ? ` ${u}'s traits: ${d.me.tags.join(', ')}.` : ''}\n${u} is looking for: ${wantEn(d.want)}.\nInvent 3 different background people ${u} could match with (not: ${taken || 'nobody yet'}). Two fit what ${u} is looking for; one is a wildcard. Write in ${lang}.\nJSON: {"cards":[{"name":"","age":0,"gender":"m|f|x","km":distance from ${u} as a number${d.want.km ? ` (at most ${d.want.km})` : ''},"tags":[2 or 3 of: ${TAGS.map((t) => t[0]).join(', ')}],"emoji":"one face emoji","bio":"their profile line${two}","photos":["what each profile photo shows${two}" (two or three; the first is the main one)],"core":"two English sentences: who they really are and how they text","likes_back":true,"opener":"the first message they would send on matching${two}"}],"knocks":[{"name":"an anonymous handle","emoji":"","km":0,"text":"their first message${two}","gems":0,"core":"two English sentences"}]} (one of the three cards has likes_back false; knocks = zero to two anonymous strangers who saw ${u}'s profile and write first, gems = diamonds they send along, usually 0, at most 10).`);
            const o = jsonOf(res, '{', '}'), arr = Array.isArray(o?.cards) ? o.cards : jsonOf(res, '[', ']');
            d.cards = (Array.isArray(arr) ? arr : []).slice(0, 3).filter((x) => x?.name).map((x) => ({ name: String(x.name).slice(0, 20), age: Number(x.age) || '', emoji: String(x.emoji ?? '👤').slice(0, 4), km: kmOf(x.km), tags: cleanTags(x.tags), bio: pairText(x.bio), ...(() => { const ph = (Array.isArray(x.photos) ? x.photos : [x.photo]).filter(Boolean).slice(0, 3).map(pairText); return { photos: ph, photo: ph[0] ?? null }; })(), core: String(x.core ?? '').slice(0, 400), back: x.likes_back !== false, opener: x.opener ? pairText(x.opener) : null }));
            ui.snsPic = 0;
            if (!d.cards.length) toast('사람을 못 찾았어요. 한 번 더 눌러 주세요.');
            else { d.gems -= FIND_COST; addKnocks(o?.knocks, d); }
        } catch (e) { toast(`못 찾았어요: ${e?.message ?? e}`); }
        ui.snsBusy = false; saveMeta(); renderPhone();
    }
    // the card leaves the way it was sent: a copy flies off inside the phone while the next one is already there
    function flyCard(yes) {
        const card = document.querySelector('#fl-phone .fate-card.top'), box = $('fl-phone'); if (!card || !box || !card.getBoundingClientRect) return;
        const r = card.getBoundingClientRect(), b = box.getBoundingClientRect(); if (!r.width) return;
        const g = card.cloneNode(true); g.classList.add('fate-fly'); g.classList.remove('top');
        Object.assign(g.style, { left: `${r.left - b.left}px`, top: `${r.top - b.top}px`, width: `${r.width}px`, height: `${r.height}px`, transition: '' });
        box.appendChild(g);
        setTimeout(() => { g.style.transform = `translateX(${yes ? '' : '-'}130%) rotate(${yes ? '' : '-'}22deg)`; g.style.opacity = '0'; }, 20);
        setTimeout(() => g.remove(), 420);
    }
    function snsHeart(yes) {
        const m = meta(), d = sns(true); if (!d.cards.length) return;
        flyCard(yes); ui.snsPic = 0;
        const c = d.cards.shift();
        if (yes && c.back) {   // a match: they become a contact in the messenger, and write first
            Object.assign(snsPerson(c.name), { bio: c.bio, photos: c.photos?.length ? c.photos : c.photo ? [c.photo] : [], core: c.core, emoji: c.emoji, age: c.age, km: c.km, tags: c.tags ?? [], mob: true });
            (m.phone[c.name] ??= []); (m.contactApp ??= {})[c.name] = snsApp();
            tick(1);
            if (c.opener) { m.phone[c.name].push(newText({ me: false, ...c.opener })); (m.unreadBy ??= {})[c.name] = (m.unreadBy[c.name] ?? 0) + 1; }
            (m.alerts ??= []).push({ kind: 'app', app: snsApp(), icon: SNS_APPS[snsApp()].icon, from: c.name, msg: '매칭됐어요!', ...(stamp() ?? {}) });
            ui.snsMatch = c.name;
        }
        saveMeta(); refresh();
    }
    // an anonymous note: answering opens a room with them in the messenger; what they sent along lands in 💎
    function snsKnock(id, yes) {
        const m = meta(), d = sns(true), i = d.knocks.findIndex((k) => k.id === id); if (i < 0) return;
        const [k] = d.knocks.splice(i, 1);
        if (yes) {
            Object.assign(snsPerson(k.name), { core: k.core, emoji: k.emoji, km: k.km, mob: true });
            const th = (m.phone[k.name] ??= []); (m.contactApp ??= {})[k.name] = snsApp();
            th.push(newText({ me: false, ...k.text }));
            if (k.gems) { th.push(newText({ me: false, kind: 'gift', t: `💎 ${k.gems}`, gem: k.gems })); d.gems += k.gems; }
            ui.tab = 'talk'; ui.who = k.name; ui.profile = '';
        }
        saveMeta(); refresh();
    }
    // my post: it goes up at once; the people on the app react in one call
    async function snsPost(text) {
        const m = meta(), d = sns(true), t = text.trim().slice(0, 240); if (!m || !t) return;
        const photo = !!ui.snsPhoto; ui.snsPhoto = false; tick(1);
        const post = { id: `me-${Date.now()}`, who: ctx().name1, me: true, kind: photo ? 'photo' : 'post', t, when: stamp(), pos: anchor(), likes: 0, comments: [] };
        d.posts.push(post); if (photo) d.me.photos = [...(d.me.photos ?? []), { t }].slice(-9);
        ui.sns = 'feed'; saveMeta(); renderPhone();
        try {
            const { lang, two } = snsLang(), u = ctx().name1, people = contacts().filter((c) => isSnsApp(c.name) || m.setup?.cast?.some((x) => x.name === c.name)).slice(0, 6);
            const res = await side('You write the reactions to a social media post inside a story. Answer with JSON only.', `${u} just posted on ${SNS_APPS[snsApp()].en}${photo ? ' a photo' : ''}: "${t}"\nPeople who may see it: ${people.map((c) => `${c.name} (${String(c.core ?? d.people[c.name]?.core ?? '').slice(0, 120)})`).join('; ') || 'only strangers'}.\nWrite in ${lang}. JSON: {"likes": a number from 0 to 30, "comments":[{"from":"name","text":"a short comment${two}"}], "knocks":[{"name":"an anonymous handle","emoji":"","km":0,"text":"a private first message${two}","gems":0,"core":"two English sentences about them"}]} with zero to three comments, each from a listed person who would really bother, or one stranger with an invented handle. Most people do not comment. knocks: at most one stranger the post made curious enough to write privately, often none; gems = diamonds sent along, usually 0, at most 10.`);
            const o = jsonOf(res, '{', '}');
            if (o && d.posts.includes(post)) {
                post.likes = Math.max(0, Math.min(999, Math.round(Number(o.likes) || 0)));
                for (const c of (Array.isArray(o.comments) ? o.comments : []).slice(0, 3)) if (c?.from && c?.text) post.comments.push({ who: String(c.from).slice(0, 20), ...pairText(c.text) });
                addKnocks((Array.isArray(o.knocks) ? o.knocks : []).slice(0, 1), d);
                saveMeta(); renderPhone();
            }
        } catch (e) { /* the post stays up without reactions */ }
    }
    const flip = (list, k, max = 99) => { const i = list.indexOf(k); if (i >= 0) list.splice(i, 1); else if (list.length < max) list.push(k); else toast(`${max}개까지 고를 수 있어요`); };
    function snsAct(act, b) {
        const m = meta(), d = sns(true), k = b.dataset.k; if (!m || !d) return;
        if (act === 'sns-view') { ui.sns = k; ui.snsWho = ''; ui.snsMatch = ''; ui.snsEdit = ''; }
        else if (act === 'sns-who') ui.snsWho = k || '';
        else if (act === 'sns-keep') ui.snsMatch = '';
        else if (act === 'sns-open') ui.snsOpen = ui.snsOpen === k ? '' : k;
        else if (act === 'sns-edit') ui.snsEdit = k || '';
        else if (act === 'sns-mytag') { flip(d.me.tags, k, 5); saveMeta(); }
        else if (act === 'sns-wtag') { flip(d.want.tags, k, 5); saveMeta(); }
        else if (act === 'sns-gender') { d.want.gender = k; saveMeta(); }
        else if (act === 'sns-age') { flip(d.want.ages, Number(k)); saveMeta(); }
        else if (act === 'sns-km') { d.want.km = Number(k); saveMeta(); }
        else if (act === 'sns-photo') ui.snsPhoto = !ui.snsPhoto;
        else if (act === 'sns-flip') { if (Date.now() - swiped < 400) return; const c = d.cards[0], n = c?.photos?.length || 1; ui.snsPic = Math.max(0, Math.min(n - 1, (ui.snsPic ?? 0) + Number(k))); }
        else if (act === 'sns-like') { const p = d.posts.find((x) => x.id === k); if (p) { p.liked = !p.liked; saveMeta(); } }
        else if (act === 'sns-find') return snsFind();
        else if (act === 'sns-heart' || act === 'sns-pass') return snsHeart(act === 'sns-heart');
        else if (act === 'sns-knock' || act === 'sns-knock-no') return snsKnock(k, act === 'sns-knock');
        else if (act === 'sns-dot') { if (b.dataset.kind === 'match') ui.snsWho = k; else ui.sns = b.dataset.kind === 'card' ? 'match' : 'feed'; }
        else if (act === 'sns-buy' || act === 'sns-sell') {   // 💎 ↔ the world's money, ten at a time
            const s = cur(), cost = gemRate() * PACK; if (!s || !m.setup) return;
            if (act === 'sns-buy') { if (s.money < cost) return toast('돈이 모자라요 (；′⌒`)'); s.money -= cost; d.gems += PACK; logMoney(s, -cost, 'Fate 다이아 충전'); }
            else { if (d.gems < PACK) return toast('다이아가 모자라요'); d.gems -= PACK; s.money += cost; logMoney(s, cost, 'Fate 다이아 환전'); }
            keep(); saveMeta(); return refresh();
        }
        else if (act === 'sns-gift') {
            if (d.gems < GIFT) return toast('다이아가 모자라요 💎');
            d.gems -= GIFT; tick(1); (m.phone[k] ??= []).push(newText({ me: true, kind: 'gift', t: `💎 ${GIFT}`, gemPaid: GIFT }));
            ui.snsWho = ''; ui.tab = 'talk'; ui.who = k; ui.profile = ''; saveMeta(); refresh(); if (!ui.quiet) reply(k); return;
        }
        else if (act === 'sns-dm') { (m.phone[k] ??= []); (m.contactApp ??= {})[k] ??= snsApp(); ui.snsWho = ''; ui.snsMatch = ''; ui.tab = 'talk'; ui.who = k; ui.profile = ''; saveMeta(); return refresh(); }
        renderPhone();
    }
    function snsSubmit(f) {
        const inp = f.querySelector('input'), v = inp.value; inp.value = '';
        if (f.dataset.act === 'sns-post') return snsPost(v);
        const d = sns(true), p = d.posts.find((x) => x.id === f.dataset.k);
        if (p && v.trim()) { (p.comments ??= []).push({ who: ctx().name1, t: v.trim().slice(0, 200), me: true }); saveMeta(); renderPhone(); }
    }
    function snsEdit(el) {
        const d = sns(true), k = el.dataset.sns; if (!d || !['status', 'bio'].includes(k)) return false;
        d.me[k] = el.value.trim() ? { t: el.value.trim().slice(0, 200) } : ''; saveMeta(); return true;
    }
    // 🔒 someone {{user}} only knows from a dating/social app: until they turn up in the story itself, the story is not theirs to know
    // (the name in a story reply, outside the hidden report, counts as meeting; a cast member or a nickname for one never was a stranger)
    function appStranger(who) {
        const m = meta(), app = m?.contactApp?.[who];
        if (!SNS_APPS[app] || !m?.sns?.[app]?.people?.[who]?.mob) return '';
        if ((m.setup?.cast ?? []).some((c) => c.name === who) || m.contactAs?.[who]) return '';
        const met = (ctx().chat ?? []).some((x) => !x.is_system && !x.is_user && String(x.mes ?? '').replace(/<!--[\s\S]*?-->/g, '').includes(who));
        return met ? '' : SNS_APPS[app].en;
    }
    // what the person texting on the app knows: both profiles (for the phone prompt)
    function snsNote(who) {
        const d = sns(); if (!d || !isSnsApp(who)) return '';
        const pp = d.people[who] ?? {}, me = d.me, one = (v) => (v ? (v.t ?? v) : '');
        return [`This chat is inside ${SNS_APPS[meta().contactApp[who]].en}.`, pp.core && `About you: ${pp.core}`, one(pp.bio) && `Your profile there: ${one(pp.bio)}`, pp.km != null && `You are about ${pp.km} km from ${ctx().name1}.`, (one(me.bio) || one(me.status) || me.tags?.length) && `${ctx().name1}'s profile there: ${[one(me.status), one(me.bio), me.tags?.join(', ')].filter(Boolean).join(' / ')}`, me.photos?.length && `${ctx().name1}'s photos there: ${me.photos.slice(-3).map(one).join('; ')}`, 'People on this app can send each other diamonds: only when truly charmed, a line may be [gift] 💎 and a number up to 10.'].filter(Boolean).join(' ');
    }
    // swiping the top card with a finger or the mouse does the same as the two buttons
    let drag = null, swiped = 0;
    if (typeof document !== 'undefined') {
        document.addEventListener('pointerdown', (e) => { const c = e.target?.closest?.('#fl-phone .fate-card.top'); if (c) drag = { c, x: e.clientX, dx: 0 }; });
        document.addEventListener('pointermove', (e) => { if (!drag) return; drag.dx = e.clientX - drag.x; drag.c.style.transition = 'none'; drag.c.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 18}deg)`; drag.c.dataset.lean = drag.dx > 40 ? 'yes' : drag.dx < -40 ? 'no' : ''; });
        const end = () => { if (!drag) return; const { c, dx } = drag; drag = null; if (Math.abs(dx) > 90 && c.isConnected) { swiped = Date.now(); return snsHeart(dx > 0); } c.style.transition = ''; c.style.transform = ''; c.dataset.lean = ''; };
        document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    }
    return { appStranger, meetAct, phonePlans, goneAdd, snsSync, snsDrop, snsAct, snsSubmit, snsEdit, PREVIEW, addContact, attach, bubTool, callToggle, deliverDue, dropGone, giftFromBag, missedCall, newText, onPress, phoneLatest, phoneLines, phoneSend, phoneTarget, phoneWho, receive, redoReply, renameContact, renderPhone, reply, ringAct, roomAct, selAct, sendMoney, syncPhone, textFromChoices, threadNote, tick, undoDrop, unreadAll, koView, shown };
}
