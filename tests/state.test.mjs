// node --test tests/   (pure logic only; nothing here needs SillyTavern)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlock, makeSetup, initState, applyBlock, openOf, choicesOf, textOf, phoneOf, clockText, eul, euro, meetOf, meetText, readLine, lineOf } from '../src/state.js';
import { DEFAULTS, rulesText, stateText } from '../src/prompt.js';

const setup = makeSetup({ stats: [{ name: '체력', min: 0, max: 100, start: 80 }], currency: '💎', money: 3000, bag: ['손수건'], start_time: '16:20', loc: '옥상', cast: [{ name: '서하', emoji: '🌧️', core: 'Talks short.', like: 10 }, { name: '민재', like: 30 }] }, { char: '서하' });
const s0 = initState(setup);

test('report is cut out of the text and read', () => {
    const r = parseBlock('옥상에 바람이 분다.\n<!--FL {"loc":"계단","mood":"서먹함","here":["서하"]}-->');
    assert.equal(r.text, '옥상에 바람이 분다.');
    assert.equal(r.data.loc, '계단');
});
test('a broken or unfinished report changes nothing and never shows', () => {
    assert.deepEqual(parseBlock('글.\n<!--FL {"loc": -->'), { text: '글.', data: null });
    assert.equal(parseBlock('글.\n<!--FL {"loc":"계').text, '글.');
    assert.deepEqual(parseBlock('그냥 글'), { text: '그냥 글', data: null });
});
test('starting sheet', () => {
    assert.equal(s0.min, 16 * 60 + 20); assert.equal(s0.money, 3000); assert.equal(s0.stats['체력'], 80);
    assert.deepEqual(s0.bag, [{ n: '손수건', c: 1 }]); assert.equal(s0.like['민재'], 30);
    assert.equal(makeSetup(null, { char: '아무개' }).cast[0].name, '아무개');
});
test('affection rises slowly, falls fast, and logs why', () => {
    const up = applyBlock(s0, { like: { 서하: 9 }, why: '약속을 지킴' }, { setup });
    assert.equal(up.like['서하'], 12); assert.equal(up.likeLog.at(-1).why, '약속을 지킴');
    assert.equal(applyBlock(s0, { like: { 서하: -50 } }, { setup }).like['서하'], 0);
    assert.equal(s0.like['서하'], 10, 'the state before is untouched');
});
test('flow time is fixed per reply; free time follows the report; days roll over', () => {
    assert.equal(applyBlock(s0, { mins: 600 }, { time: 'flow', step: 10, setup }).min, s0.min + 10);
    assert.equal(applyBlock(s0, { mins: 45 }, { time: 'free', setup }).min, s0.min + 45);
    const late = applyBlock({ ...s0, min: 1430 }, {}, { time: 'flow', step: 60, setup });
    assert.equal(late.day, 2); assert.equal(late.min, 50);
});
test('money, items, stats and the stall counter', () => {
    const a = applyBlock(s0, { money: -1200, get: ['크림빵'], lose: ['손수건'], stats: { 체력: -200, 없는수치: 5 } }, { setup });
    assert.equal(a.money, 1800); assert.deepEqual(a.bag, [{ n: '크림빵', c: 1 }]); assert.equal(a.stats['체력'], 0);
    assert.equal(a.stats['없는수치'], undefined); assert.equal(a.stall, 0);
    const b = applyBlock(applyBlock(a, { loc: a.loc }, { setup }), {}, { setup });
    assert.equal(b.stall, 2);
});
test('what the screen opens, choices, incoming text', () => {
    assert.deepEqual(openOf({ open: { type: 'shop', name: '매점', items: [{ n: '빵', p: 1200 }, '우유'] } }).items, [{ n: '빵', p: 1200 }, { n: '우유', p: 0 }]);
    assert.equal(openOf({ open: { type: 'weird' } }), null);
    assert.equal(choicesOf({ choices: ['a', 'b', 'c', 'd', 'e', 'f'] }).length, 5);   // up to five (⚙️ 개수)
    assert.deepEqual(textOf({ text: { from: '서하', msg: '어디야' } }), { from: '서하', msg: '어디야' });
    assert.match(clockText(s0), /1일차 16:20/);
});
test('prompts follow the chips', () => {
    const none = rulesText({ ...DEFAULTS, imp: 'none' }, setup), full = rulesText({ ...DEFAULTS, imp: 'full', range: 'world', time: 'flow' }, setup);
    assert.match(none, /Never write \{\{user\}\}/); assert.match(full, /whole world/); assert.match(full, /cannot move the clock/);
    assert.match(none, /체력 0\.\.100/);
    const st = stateText({ ...DEFAULTS, pace: 'fast' }, setup, { ...s0, stall: 3 }, { dice: 14 });
    assert.match(st, /14 out of 20/); assert.match(st, /run dry/); assert.match(st, /서하 and \{\{user\}\}: strangers, affection 10\/100/);
    assert.doesNotMatch(st, /민재 \(affection/, 'one-character range shows only the lead');
});

test('korean particles and the dice request', () => {
    assert.equal(eul('소금빵'), '소금빵을'); assert.equal(eul('우유'), '우유를');
    assert.equal(euro('편의점'), '편의점으로'); assert.equal(euro('학교'), '학교로'); assert.equal(euro('교실'), '교실로'); assert.equal(euro('Cafe'), 'Cafe로');
    assert.equal(openOf({ open: { type: 'dice', why: '담 넘기' } }).type, 'dice');
});
test('money changes are logged with their reason', () => {
    const a = applyBlock(s0, { money: -500, why: '버스비' }, { setup });
    assert.deepEqual(a.moneyLog.at(-1), { d: -500, why: '버스비', day: 1 });
});
test('a requested roll is told to the model as a continuation', () => {
    assert.match(stateText({ ...DEFAULTS }, setup, s0, { dice: 3, roll: true }), /Continue the scene from exactly where it stopped/);
});
test('directions reach the model as quiet notes', () => {
    const st = stateText({ ...DEFAULTS }, setup, s0, {}, [], { notes: ['Lean on dialogue.', '서하가 먼저 사과하게'] });
    assert.match(st, /Director's notes/); assert.match(st, /- 서하가 먼저 사과하게/);
});

test('a typed length wins over the preset words', () => {
    assert.match(rulesText({ ...DEFAULTS, chars: 1500 }, setup), /about 1500 characters/);
    const both = rulesText({ ...DEFAULTS, len: 'mid', para: 9 }, setup);
    assert.match(both, /Length: 9 paragraphs/); assert.doesNotMatch(both, /three or four/, 'a typed count replaces the preset words');
    // a character count also goes out as words, sentences and paragraphs (models keep those far better)
    const ko = rulesText({ ...DEFAULTS, chars: 3000 }, setup);
    assert.match(ko, /about 3000 characters of Korean text \(about \d+ words\), that is about \d+ sentences in \d+ paragraphs/); assert.match(ko, /come out short/);
    assert.doesNotMatch(rulesText({ ...DEFAULTS, chars: 600 }, setup), /come out short/);
});

test('a hidden choice asks the model to write the action itself', () => {
    assert.match(stateText({ ...DEFAULTS }, setup, s0, { choice: '숨긴다', hidden: true }), /off the page: "숨긴다"/);
});
test('anything that reaches the phone is sorted into texts, calls and app alerts', () => {
    const got = phoneOf({ phone: [{ app: 'Cupid', icon: '💘', msg: 'Someone liked you' }, { app: 'text', from: '서하', msg: '어디야' }, { app: 'Cupid', from: 'J', msg: 'hey' }], text: { from: '민재', msg: '📞 지금 받아' } });
    assert.deepEqual(got.map((x) => x.kind), ['app', 'text', 'text', 'call']);   // a person writing inside an app is a text from them
    assert.equal(got[0].icon, '💘'); assert.equal(got[2].app, 'Cupid'); assert.equal(got[3].msg, '지금 받아');
});

test('amounts and gift tags', async () => {
    const { amountOf, readLine } = await import('../src/state.js');
    assert.equal(amountOf('$40 for coffee'), 40);
    assert.equal(amountOf('5만 원'), 50000);
    assert.equal(amountOf('12,000원'), 12000);
    assert.deepEqual(readLine('[coupon] iced latte'), { kind: 'gift', t: 'iced latte' });
});

test('phone affection line', async () => {
    const { likeLine, bumpLike, blank } = await import('../src/state.js');
    assert.deepEqual(likeLine('(like +1: liked the joke)'), { d: 1, why: 'liked the joke' });
    assert.equal(likeLine('see you later'), null);
    const s = blank(); bumpLike(s, 'J', 5, 'x'); assert.equal(s.like.J, 12);
    bumpLike(s, 'J', -30, 'y'); assert.equal(s.like.J, 2);
});

test('loose item removal and mended report', async () => {
    const { addItem, blank, parseBlock } = await import('../src/state.js');
    const s = blank(); addItem(s, 'umbrella', 1); addItem(s, 'the umbrella', -1);
    assert.equal(s.bag.length, 0);
    const { data } = parseBlock('story\n<!--FL {"loc":"park","mins":5,}-->');
    assert.equal(data.loc, 'park');
});

test('phone prompt: light, whole thread, nickname keeps the offline tie out', async () => {
    const { phonePrompt } = await import('../src/prompt.js');
    const thread = Array.from({ length: 30 }, (_, i) => ({ me: i % 2 === 0, t: `line ${i}` }));
    const a = phonePrompt({ c: { name: 'J', real: 'Dawon', core: 'Dry.', tie: 'coworker' }, names: { user: 'Mina' }, thread, readOk: false });
    assert.ok(!a.sys.includes('coworker'));
    assert.ok(!a.sys.includes('(read)'));
    assert.ok(a.prompt.includes('line 0') && a.prompt.includes('line 29'));
    const b = phonePrompt({ c: { name: 'Dawon', core: 'Dry.', tie: 'coworker' }, names: { user: 'Mina' }, thread: [], readOk: true, note: 'short replies' });
    assert.ok(b.sys.includes('coworker') && b.sys.includes('(read)') && b.sys.includes('short replies'));
});

// ---------- ⏱ phone clock ----------
import { addMin, gap, waitOf, atText, agoText, bigEmoji, readLine as rl, lineOf as lo } from '../src/state.js';
test('phone clock: minutes add up, roll over midnight, never go back', () => {
    assert.deepEqual(addMin({ day: 1, min: 1435 }, 10), { day: 2, min: 5 });
    assert.deepEqual(addMin({ day: 3, min: 0 }, 2900), { day: 5, min: 20 });
    assert.deepEqual(addMin({ day: 1, min: 5 }, -9), { day: 1, min: 5 });
    assert.equal(gap({ day: 2, min: 5 }, { day: 1, min: 1435 }), 10);
});
test('phone clock: the wait in front of a text', () => {
    assert.deepEqual(waitOf('(after 20m) 뭐 해'), { mins: 20, text: '뭐 해' });
    assert.deepEqual(waitOf('(after 2h) 미안 이제 봄'), { mins: 120, text: '미안 이제 봄' });
    assert.deepEqual(waitOf('(after 3 minutes)ㅇㅇ'), { mins: 3, text: 'ㅇㅇ' });
    assert.equal(waitOf('(after 9999h) x').mins, 1440);
    assert.deepEqual(waitOf('after 5 I am free'), { mins: 0, text: 'after 5 I am free' });
    assert.deepEqual(waitOf('(read)'), { mins: 0, text: '(read)' });
    assert.equal(atText({ day: 2, min: 65 }), '[Day 2 01:05] ');
    assert.equal(agoText({ day: 2, min: 60 }, { day: 2, min: 72 }), '12분 전');
    assert.equal(agoText({ day: 2, min: 60 }, { day: 3, min: 10 }), '어제');
});
test('new message kinds and big emoji', () => {
    assert.deepEqual(rl('[voice] 지금 가는 중'), { kind: 'voice', t: '지금 가는 중' });
    assert.deepEqual(rl('[unsent]'), { kind: 'unsent', t: '' });
    assert.deepEqual(rl('[react] 😂'), { kind: 'react', t: '😂' });
    assert.equal(lo({ t: 'hi', react: '❤️' }), 'hi (reacted ❤️)');
    assert.ok(bigEmoji('😂😂') && bigEmoji('❤️') && !bigEmoji('ㅋㅋ😂') && !bigEmoji('😂😂😂😂'));
});

test('choices and dice follow the settings: how many, when, tags, difficulty', () => {
    const r = (o) => rulesText({ ...DEFAULTS, ...o }, setup);
    assert.match(r({}), /choices \[3 short moves, at least one of them a thing to say, each opening with its tag/);
    assert.match(r({ choiceN: 5, choiceTags: false }), /choices \[5 short moves, at least one of them a thing to say, in Korean\]/);
    assert.doesNotMatch(r({ choiceWhen: 'off' }), /choices \[/);
    assert.match(r({ choiceWhen: 'every' }), /every reply/);
    assert.match(r({ talk: 'more', desc: 'plain' }), /Dialogue: plenty.*Description: plain/);
    assert.match(stateText({ ...DEFAULTS, diceDc: 'hard' }, setup, s0, { dice: 12 }), /12 out of 20 .*15 or more goes/);
});
test('affection and stats move as far as the settings allow', () => {
    const base = () => structuredClone({ ...s0, like: { 서하: 50 }, likeLog: [] });
    const go = (like, d) => applyBlock(base(), { like: { 서하: d } }, { time: 'free', setup, like }).like['서하'];
    assert.equal(go('', 5), 52); assert.equal(go('easy', 5), 55); assert.equal(go('strict', 5), 51);
    assert.equal(go('', -20), 40); assert.equal(go('easy', -20), 45);
    const st = applyBlock(structuredClone(s0), { stats: { 체력: -40 } }, { time: 'free', setup, statMax: 10 });
    assert.equal(st.stats['체력'], (s0.stats['체력'] ?? 100) - 10);
    assert.match(rulesText({ ...DEFAULTS, likeMode: 'strict' }, setup), /hard won/);
});

test('💞 bonds: touch only climbs, a new feeling counts on the second reading, a no holds and a second ask is cooler', async () => {
    const { blank, applyBlock, stageOf } = await import('../src/state.js');
    const { bondLines } = await import('../src/prompt.js');
    let s = blank(); s.like.Mina = 45;
    s = applyBlock(s, { bond: { Mina: { touch: 'hand', feel: 'attraction', no: '밤새 같이 있기' } } });
    assert.equal(s.bond.Mina.touch, 2); assert.equal(s.bond.Mina.feel, 'attraction');
    s = applyBlock(s, { bond: { Mina: { touch: 'brush', feel: 'resentment' } } });
    assert.equal(s.bond.Mina.touch, 2, 'touch never goes back'); assert.equal(s.bond.Mina.feel, 'attraction', 'one reading is not enough');
    s = applyBlock(s, { bond: { Mina: { feel: 'resentment' } } });
    assert.equal(s.bond.Mina.feel, 'resentment');
    assert.ok(s.likeLog.some((l) => l.d === 0 && /손/.test(l.why)));
    const hold = bondLines(s, ['Mina'], '산책 가자').join('\n'), again = bondLines(s, ['Mina'], '오늘 밤새 같이 있자').join('\n');
    assert.match(hold, /friends, affection 45\/100/); assert.match(hold, /holding hands/); assert.match(hold, /That stands/);
    assert.match(again, /asking again/);
    assert.equal(stageOf(10, '연인').en, 'lovers'); assert.equal(stageOf(10, '전 연인').en, 'strangers');
});

test('⏩ an explicit 타임스킵 from the player (a note or a written move) jumps; casual time words do not', async () => {
    const { stateText, rulesText } = await import('../src/prompt.js');
    const s = { day: 1, min: 640, stats: {}, money: 0, bag: [], like: {} }, cfg = { time: 'flow', step: 10, range: 'one' };
    assert.match(stateText(cfg, { cast: [] }, s, { choice: '타임스킵. 저녁. 스튜를 만든다', hidden: true }, [], {}), /asks for a time skip/);
    assert.match(stateText(cfg, { cast: [] }, s, {}, [], { notes: ['저녁으로 넘겨 줘'] }), /asks for a time skip/);
    assert.doesNotMatch(stateText(cfg, { cast: [] }, s, { choice: '한 시간 뒤에 다시 온다고 말한다' }, [], {}), /asks for a time skip/);
    assert.match(rulesText(cfg, { cast: [] }), /explicit time skip by the player/);
});

test('📅 meetOf reads a meetup time and place from a line, on the game clock', () => {
    const now = { day: 1, min: 10 * 60 };
    const t = (x) => { const r = meetOf(x, now); return r && [r.day, r.min, r.place]; };
    assert.deepEqual(t('내일 19:30 강남역'), [2, 1170, '강남역']);
    assert.deepEqual(t('7시 카페'), [1, 1140, '카페']);                 // 7 said at 10:00 is the evening
    assert.deepEqual(t('저녁 7시 반 한강공원에서'), [1, 1170, '한강공원']);
    assert.deepEqual(t('오전 9시'), [2, 540, '']);                      // passed today: tomorrow
    assert.deepEqual(t('모레 오후 2시 30분 영화관'), [3, 870, '영화관']);
    assert.deepEqual(t('7:15 pm at Joe\'s'), [1, 1155, "Joe's"]);
    assert.deepEqual(t('19:30 서울역'), [1, 1170, '서울역']);
    assert.deepEqual(t('8시에 서점'), [1, 1200, '서점']);
    assert.deepEqual(t('8시 에버랜드'), [1, 1200, '에버랜드']);
    assert.equal(meetOf('그냥 만나자 3명이서', now), null);              // a bare number is not a time
    assert.equal(meetText({ day: 2, min: 1170, place: '강남역' }, now), '내일 19:30 · 강남역');
    assert.deepEqual(readLine('[meet] yes'), { kind: 'meet', t: 'yes' });
    assert.equal(lineOf({ me: false, kind: 'meet', meet: { day: 2, min: 1200, place: 'park' }, ok: true }), '(asks to meet: Day 2 20:00, park) — {{user}} agreed');
});

test('{{user}}\'s paragraphs get a [[name|feeling]] mark as well, in every mode', () => {
    for (const imp of ['full', 'light', 'none']) assert.match(rulesText({ ...DEFAULTS, nameTags: true, range: 'world', imp }), /where anyone speaks, \{\{user\}\} included whenever words of \{\{user\}\} appear \(as \[\[\{\{user\}\}\|feeling\]\]\)/);
    assert.match(rulesText({ ...DEFAULTS, range: 'world', imp: 'light' }), /never \{\{user\}\}'s words/);   // still not written for them
});
