import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBlock, blank } from '../src/state.js';
import { stateText, rulesText, DEFAULTS } from '../src/prompt.js';
const setup = { stats: [{ name: 'Energy', min: 0, max: 100, start: 80 }], cast: [{ name: 'Rowan' }, { name: 'Pip' }], places: [] };
const opt = { setup, time: 'free' };

test('🫧 a lasting feeling: kept a few days, fades by the day, at most three', () => {
    let s = applyBlock(blank(), { bond: { Rowan: { mark: 'wary since the broken vase | 꽃병 일로 경계' } } }, opt);
    assert.deepEqual(s.bond.Rowan.marks.map((x) => [x.en, x.ko, x.until]), [['wary since the broken vase', '꽃병 일로 경계', 3]]);
    assert.match(stateText({ ...DEFAULTS, range: 'world' }, setup, { ...s, here: ['Rowan'] }), /Rowan still carries from earlier: "wary since the broken vase"/);
    for (let i = 0; i < 3; i++) s = applyBlock(s, { mins: 1440 }, opt);   // day 4
    assert.equal(s.bond.Rowan.marks.length, 0);
    for (const m of ['a | 가', 'b | 나', 'c | 다', 'd | 라']) s = applyBlock(s, { bond: { Rowan: { mark: m, deep: m.startsWith('a') } } }, opt);
    assert.equal(s.bond.Rowan.marks.length, 3);
    assert.ok(s.bond.Rowan.marks.some((x) => x.en === 'a'), 'the deep one stays');
});
test('🤫 secrets: who knows grows on the page, others are told they do not', () => {
    let s = applyBlock(blank(), { secret: { vase: { what: 'Pip broke the vase and hid it', who: ['Pip', 'Mina'] } } }, opt);
    s = applyBlock(s, { secret: { vase: { who: ['Rowan'] } } }, opt);
    assert.deepEqual(s.secrets.vase.who, ['Pip', 'Mina', 'Rowan']);
    assert.match(stateText({ ...DEFAULTS }, setup, s), /#vase: Pip broke the vase and hid it \(known to: Pip, Mina, Rowan\)/);
    s = applyBlock(s, { secret: [{ what: 'Mina sleeps in the attic', who: ['Mina'] }] }, opt);
    assert.equal(Object.keys(s.secrets).length, 2);
    s = applyBlock(s, { secret: { vase: { out: true, who: ['all'] } } }, opt);
    assert.equal(s.secrets.vase, undefined);
});
test('📉 a stat at its edge is marked for the AI', () => {
    const s = { ...blank(), stats: { Energy: 12 } };
    assert.match(stateText({ ...DEFAULTS }, setup, s), /Energy 12\/100 \(low\)/);
    assert.match(rulesText({ ...DEFAULTS }, setup), /No convenience plotting/);
    assert.match(rulesText({ ...DEFAULTS }, setup), /Who knows what/);
});
import { phonePrompt } from '../src/prompt.js';
test('📱 texting keeps the layers: shared secrets, unknown ones, scenes elsewhere, a lasting feeling', () => {
    const { sys } = phonePrompt({ c: { name: 'Rowan', core: 'a baker' }, names: { user: 'Mina' }, now: { day: 1, min: 600 }, bond: { v: 30, B: { marks: [{ en: 'wary since the vase', until: 2 }] } },
        secrets: { vase: { what: 'Pip broke the vase', who: ['Pip', 'Mina'] }, map: { what: 'Mina has the old map', who: ['Mina', 'Rowan'] } }, away: ['Mina met Pip at the docks'], persona: 'secretly a runaway' });
    assert.match(sys, /Secrets you share: Mina has the old map/);
    assert.match(sys, /do not know and cannot hint at: Pip broke the vase/);
    assert.match(sys, /where you were not.*Mina met Pip at the docks/);
    assert.match(sys, /Still with you from earlier: "wary since the vase"/);
    assert.match(sys, /not the past, secrets or feelings written here\): secretly a runaway/);
});
import { heatLine, setupPrompt } from '../src/prompt.js';
test('🌱 own lives: reported once, kept, shown for the people here (and on the phone); new sheets ask for one', () => {
    let s = applyBlock(blank(), { life: { Rowan: 'his bakery lease ends this month' } }, opt);
    s = applyBlock(s, { mins: 5 }, opt);
    assert.equal(s.life.Rowan, 'his bakery lease ends this month');
    assert.match(stateText({ ...DEFAULTS, range: 'world' }, setup, { ...s, here: ['Rowan'] }), /Own lives lately: Rowan: his bakery lease ends this month/);
    assert.doesNotMatch(stateText({ ...DEFAULTS, range: 'world' }, setup, { ...s, here: ['Pip'] }), /Own lives/);
    assert.match(rulesText({ ...DEFAULTS }, setup), /Own lives: everyone has something going on/);
    assert.match(phonePrompt({ c: { name: 'Rowan', core: 'x' }, names: { user: 'Mina' }, life: 'his lease ends' }).sys, /Lately: his lease ends/);
    assert.match(setupPrompt({}, { char: 'Rowan', user: 'Mina' }).prompt, /"life": what is going on in their own life/);
});
test('🌡 pacing: two hot replies ask for a breather, four easy ones for some friction from the people', () => {
    let s = blank();
    for (const h of [1, 0, 1, 1]) s = applyBlock(s, { heat: h }, opt);
    assert.deepEqual(s.heat, [1, 0, 1, 1]);
    assert.match(stateText({ ...DEFAULTS, pace: 'fast' }, setup, s), /Heat: it has been easy for a while/);
    assert.doesNotMatch(stateText({ ...DEFAULTS }, setup, s), /Heat: it has been easy/, 'walking pace waits for six calm replies');
    for (const h of [3, 2]) s = applyBlock(s, { heat: h }, opt);
    assert.match(heatLine(s.heat), /breather/);
    s = applyBlock(s, { heat: 1 }, opt);
    assert.equal(heatLine(s.heat), '');
    assert.match(stateText({ ...DEFAULTS }, setup, s, {}, [], { notes: ['no romance'] }), /they win over the stage/);
});
test('✂️ cut to what matters (skip dull stretches) and the beat between lines may be a thought; flow time keeps its clock', () => {
    assert.match(rulesText({ ...DEFAULTS }, setup), /Stay in the scene: a reply covers one stretch of one scene/);
    assert.match(rulesText({ ...DEFAULTS, pace: 'fast' }, setup), /Cut to what matters: skip dull stretches/);
    assert.match(rulesText({ ...DEFAULTS }, setup), /Between those beats the narration has room/);
    const flow = rulesText({ ...DEFAULTS, time: 'flow', step: 30 }, setup);
    assert.doesNotMatch(flow, /Cut to what matters/); assert.match(flow, /routine inside the minutes this reply covers/);
});
