// 2026-12-12 review: the bad end of a stat, the auto die, and the rules that no longer pull against each other
import test from 'node:test';
import assert from 'node:assert/strict';
import { statEdge, badHigh, applyBlock, blank } from '../src/state.js';
import { stateText, rulesText, DEFAULTS, memoryOf, phonePrompt } from '../src/prompt.js';
const setup = { stats: [{ name: '체력', min: 0, max: 100, start: 85 }, { name: '스트레스', min: 0, max: 100, start: 20 }], cast: [{ name: 'Rowan' }], places: [] };

test('📉 only the bad end of a stat is marked', () => {
    assert.ok(badHigh('스트레스') && badHigh('Fatigue') && !badHigh('체력') && !badHigh('평판'));
    assert.equal(statEdge(setup.stats[0], 85), '');
    assert.equal(statEdge(setup.stats[0], 20), 'low');
    assert.equal(statEdge(setup.stats[1], 20), '');
    assert.equal(statEdge(setup.stats[1], 90), 'high');
    const s = { ...blank(), stats: { 체력: 85, 스트레스: 20 } };
    const t = stateText(DEFAULTS, setup, s);
    assert.match(t, /체력 85\/100, 스트레스 20\/100;/);
    assert.match(stateText(DEFAULTS, setup, { ...s, stats: { 체력: 10, 스트레스: 95 } }), /체력 10\/100 \(low\), 스트레스 95\/100 \(high\)/);
});
test('🎲 an automatic roll is used only when the outcome is uncertain', () => {
    const auto = stateText(DEFAULTS, setup, blank(), { dice: 3, diceAuto: true });
    assert.match(auto, /Use it only if/);
    assert.match(auto, /Never invent a mishap/);
    assert.match(stateText(DEFAULTS, setup, blank(), { dice: 3 }), /Let the outcome follow the roll\./);
});
test('🧭 rules: rich description is not told to skip the setting; warmth follows the stage', () => {
    assert.match(rulesText({ ...DEFAULTS, voice: 'plain' }, setup), /Voice: warm everyday/);
    assert.match(rulesText(DEFAULTS, setup), /Voice: witty close third/);
    assert.match(rulesText(DEFAULTS, setup), /follows where they stand with \{\{user\}\} in the state below/);
});
test('⏰ one quiet reply does not jump the clock to the next fixed time; two do', () => {
    let s = applyBlock(blank(), { mins: 5, loc: '카페', plan: [{ at: '18:00', what: '알바' }] }, { setup, time: 'free' });
    s = applyBlock(s, { mins: 5 }, { setup, time: 'free' });
    assert.equal(s.stall, 1);
    assert.doesNotMatch(stateText(DEFAULTS, setup, s), /This scene has played out/);
    s = applyBlock(s, { mins: 5 }, { setup, time: 'free' });
    assert.match(stateText({ ...DEFAULTS, pace: 'fast' }, setup, s), /This scene has played out/);
    assert.doesNotMatch(stateText(DEFAULTS, setup, s), /This scene has played out/, 'at walking pace a quiet scene is left to run');
});
test('💞 an old bond record without its lists still takes a report', () => {
    const s = { ...blank(), bond: { Rowan: { touch: 1 } } };
    const n = applyBlock(s, { bond: { Rowan: { no: '같이 밤새기' } } }, { setup, time: 'free' });
    assert.equal(n.bond.Rowan.no[0].t, '같이 밤새기');
});

test('📚 long-term memory from another extension: a texting contact gets only the lines that name them', () => {
    const prompts = { memoria_ledger: { value: '- Day 3: Mina and Rowan argued at the pier\n- Jun left town without a word\n- Rowan lent an umbrella' } };
    assert.equal(memoryOf(prompts, ['Rowan']), '- Day 3: Mina and Rowan argued at the pier\n- Rowan lent an umbrella');
    assert.equal(memoryOf(prompts, ['Sol']), '');
    assert.equal(memoryOf({}, ['Rowan']), '');
    const o = { c: { name: 'Rowan', core: 'dry' }, names: { user: 'Mina' }, thread: [], memory: memoryOf(prompts, ['Rowan']) };
    assert.match(phonePrompt(o).sys, /From further back[\s\S]*lent an umbrella/);
    assert.doesNotMatch(phonePrompt(o).sys, /Jun left town/);
    assert.doesNotMatch(phonePrompt({ ...o, stranger: 'a dating app' }).sys, /From further back/);
});
test('✍️ the rules carry the shape of a reply, the sheet-as-notes line and the memory line', () => {
    const r = rulesText({ ...DEFAULTS, range: 'world' }, setup);
    for (const head of ['Open on what {{user}}', 'Sheets are an actor', 'Long-term memory notes', 'The cast is not an audience']) assert.ok(r.includes(head), head);
});
