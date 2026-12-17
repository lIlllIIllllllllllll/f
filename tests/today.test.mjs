// 2026-12-13: a time that just passed is today's, family is not a confession waiting to happen, quoted choices, my other names
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, applyBlock, stageOf, isPlatonic, choicesOf, makeSetup, facesOf, sayOf } from '../src/state.js';
import { bondLines, rulesText, stateText, DEFAULTS } from '../src/prompt.js';

const at = (min) => ({ ...blank(), day: 1, min });
test('a fixed time that passed within three hours is due today, not tomorrow', () => {
    const s = applyBlock(at(22 * 60), { mins: 10, plan: [{ at: '21:30', who: 'Doyun', what: '카페에서 만남' }] }, {});
    assert.equal(s.plans.length, 0); assert.equal(s.due[0].day, 1); assert.equal(s.due[0].min, 21 * 60 + 30);
});
test('a fixed time long past is tomorrow; the report may name the day', () => {
    const a = applyBlock(at(22 * 60), { mins: 10, plan: [{ at: '08:00', who: 'Doyun', what: '출근' }] }, {});
    assert.equal(a.plans[0].day, 2);
    const b = applyBlock(at(10 * 60), { mins: 10, plan: [{ at: '19:00', day: 2, who: 'Doyun', what: '저녁' }] }, {});
    assert.equal(b.plans[0].day, 3);
    const c = applyBlock(at(10 * 60), { mins: 10, plan: [{ at: '19:00', who: 'Doyun', what: '저녁' }] }, {});
    assert.equal(c.plans[0].day, 1);
});
test('family and friends: high affection is closeness, with no confession pending', () => {
    assert.equal(stageOf(90).en, 'about to confess');
    assert.equal(stageOf(90, '', true).en, 'as close as family'); assert.equal(stageOf(65, '', true).en, 'trusted'); assert.equal(stageOf(45, '', true).en, 'friends');
    assert.equal(stageOf(90, '연인', true).en, 'lovers');
    assert.equal(isPlatonic({ feel: 'bond' }), true); assert.equal(isPlatonic({ feel: 'attraction' }, 'her older brother'), false);
    assert.equal(isPlatonic({}, 'her older brother, protective'), true); assert.equal(isPlatonic({}, 'a regular at the cafe'), false);
    const s = { ...blank(), like: { Jiho: 90 }, bond: { Jiho: { feel: 'bond', touch: 0 } } };
    const lines = bondLines(s, ['Jiho']).join('\n');
    assert.match(lines, /as close as family/); assert.doesNotMatch(lines, /confess|small step closer|skip ahead/);
    const kin = bondLines({ ...blank(), like: { Jiho: 90 } }, ['Jiho'], '', {}, { Jiho: 'older brother of {{user}}' }).join('\n');
    assert.match(kin, /as close as family/);
    assert.match(bondLines({ ...blank(), like: { Jiho: 90 } }, ['Jiho']).join('\n'), /about to confess/);
});
test('choices all wrapped in quotation marks lose them; a mix keeps them', () => {
    assert.deepEqual(choicesOf({ choices: ['[calm|safe] "Wait here." | "여기서 기다린다."', '[bold|gamble] "Go in." | "들어간다."'] }), ['[calm|safe] Wait here. | 여기서 기다린다.', '[bold|gamble] Go in. | 들어간다.']);
    const mix = ['"가지 마."', '문을 닫는다']; assert.deepEqual(choicesOf({ choices: mix }), mix);
});
test('the game sheet may carry my own name in other spellings', () => {
    assert.deepEqual(makeSetup({ me_aka: ['미나', 'Mina'] }, { user: 'Mina', char: 'Seoha' }).meAka, ['미나']);
    assert.deepEqual(makeSetup({}, { user: 'Mina', char: 'Seoha' }).meAka, []);
});
test('a reroll asks for another telling; speech tags are not hung on every line', () => {
    assert.match(stateText(DEFAULTS, { cast: [] }, blank(), { vary: 'open on an action' }), /Reroll:.*open on an action/);
    assert.doesNotMatch(stateText(DEFAULTS, { cast: [] }, blank(), {}), /Reroll/);
    assert.match(rulesText({ ...DEFAULTS, nameTags: true }, { cast: [] }), /Speaker marks do the naming/);
});
test('🏷 speaker marks are off by default: plain prose, and the faces come in the report', () => {
    const off = rulesText({ ...DEFAULTS }, { cast: [{ name: 'Seoha' }] }), on = rulesText({ ...DEFAULTS, nameTags: true }, { cast: [{ name: 'Seoha' }] });
    assert.doesNotMatch(off, /Start each paragraph where anyone/); assert.match(off, /no speaker marks or labels of any kind/); assert.match(off, /say \[\["Name","feeling"\]\] every reply/);
    assert.match(on, /Start each paragraph where anyone speaks/); assert.doesNotMatch(on, /say \[\["Name"/);
    assert.deepEqual(facesOf({ faces: { Seoha: 'Joy', Mina: 'neutral' } }), [{ name: 'Seoha', feel: 'joy' }, { name: 'Mina', feel: 'neutral' }]);
    assert.deepEqual(facesOf({ faces: ['x'] }), []);
    assert.deepEqual(sayOf({ say: [['Seoha', 'Joy'], { name: 'Mina', feeling: 'neutral' }, 'x'] }), [{ name: 'Seoha', feel: 'joy' }, { name: 'Mina', feel: 'neutral' }]);
});
test('💘 → 📲 a text sent first (while Fling is open) is asked for as reaching out, not as an answer', async () => {
    const { phonePrompt } = await import('../src/prompt.js');
    const base = { c: { name: 'Seoha', core: '' }, names: { user: 'Mina', char: 'Seoha' }, thread: [] };
    assert.match(phonePrompt({ ...base, reach: true }).sys, /reaching out to Mina first/);
    assert.doesNotMatch(phonePrompt(base).sys, /reaching out/);
});
