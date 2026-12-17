// First Love: everything the model reads. All of it is English; the story language is set by a rule inside.
import { VOICE, VOICE_PLAIN, POV, COWRITE, REALISM, SCENE, PACE_SLOW, PACE_MID, PACE_FAST, LANG_EN, LANG_KO, TAGS_EN, FRESH_EN, BAN_KO, ENSEMBLE, SLOW_LOVE, THINK } from './taste.js';
import { castOn, hhmm, lineOf, atText, stageOf, isLover, isPlatonic, asksAgain, statEdge, TOUCH, ROMANCE } from './state.js';

const TOUCH_EN = ['no touch yet', 'a passing brush', 'holding hands', 'an embrace', 'a kiss', 'more than a kiss'];
// 💞 where {{user}} stands with each person here: the stage (how they speak, what fits), the pace of touch, a no that
// holds, and now and then a feeling that shows in one small act. Lines first tested in the user's own meatball extension.
// 🌡 pacing (RimWorld's storytellers, Façade's drama manager): after a run of hot replies a breather, after a long calm some friction from the people
export function heatLine(h = [], pace = 'mid') {
    const calm = pace === 'fast' ? 4 : 6, last = (Array.isArray(h) ? h : []).slice(-calm);
    if (last.length >= 2 && last.slice(-2).every((x) => x >= 2)) return 'Heat: the last replies ran hot. Give a breather now: something light, an easy exchange, a laugh, before anything sharpens again.';
    if (pace !== 'slow' && last.length >= calm && last.every((x) => x <= 1)) return 'Heat: it has been easy for a while. Let a want, a feeling someone carries or someone\'s own life sharpen into some friction or a turn now, from the people (never out of nowhere, and no new outside events unless the director allows them), unless {{user}} is asleep or resting by choice.';
    return '';
}
export function bondLines(s, names = [], userText = '', friends = {}, ties = {}) {
    const out = [], leak = Math.floor((s.min ?? 0) / 10) % 3 === 0;
    for (const n of names.slice(0, 3)) {
        const v = s.like?.[n] ?? 10, B = s.bond?.[n] ?? {}, plat = isPlatonic(B, ties[n]), st = stageOf(v, B.tie, plat), lover = isLover(B.tie);
        out.push(`${n} and {{user}}: ${st.en}${B.tie ? ` (${B.tie})` : ''}, affection ${v}/100. ${n} speaks to {{user}} ${st.call}; what fits now: ${st.act}.${st.plat ? '' : ' Do not skip ahead to a later stage.'}`);
        if (friends[n]) { out.push(`${n} and {{user}} are friends and stay friends: no romantic or sexual moves between them, whatever the scene.`); continue; }
        const mv = (B.moves ?? []).slice(-3).map((x) => x.mv);
        if (mv.length >= 2) out.push(`Lately ${n} toward {{user}}: ${mv.join(', ')}. Keep that direction unless the scene truly turns it.`);
        const marks = (B.marks ?? []).filter((x) => x.until >= (s.day ?? 1));
        if (marks.length) out.push(`${n} still carries from earlier: ${marks.map((x) => `"${x.en}"`).join(', ')}. Let it colour how ${n} acts around {{user}} (guarded, softer, testing, cold), without naming it.`);
        const t = B.touch ?? 0;
        if (!st.plat && !(lover && t >= 4)) out.push(`The closest ${n} and {{user}} have been is ${TOUCH_EN[t]}. Across this whole reply, however long it runs: at most one small step closer, and only if the scene earns it.`);
        const no = !lover && B.no?.at(-1);
        if (no && asksAgain(no.t, userText)) out.push(`{{user}} is asking again for what ${n} already turned down ("${no.t}"). ${n}'s answer gets shorter and cooler, not kinder; ${n} does not explain twice.`);
        else if (no && (s.day ?? 1) - (no.day ?? 1) <= 1) out.push(`${n} turned down "${no.t}". That stands: something new in the story could move it, asking again does not.`);
        if (leak && !lover && ROMANCE.includes(B.feel)) out.push(`${n} -> {{user}}: ${B.feel}. It may show once in this reply, in one small act, tone or distance, never in narration that explains it; the feeling itself stays unspoken.`);
    }
    return out;
}

export const DEFAULTS = Object.freeze({
    on: true, range: 'one', imp: 'light', len: 'match', chars: 0, para: 0, genre: '', pace: 'mid', lang: 'Korean', msgLang: '', readOk: true,
    msgr: false, time: 'free', step: 10, choiceTags: true, choiceN: 3, choiceWhen: 'fork', diceDc: '', charsMin: false, calm: false, bubble: true, pics: true,
    voice: '', nameTags: false, tr: false, trEngine: 'ai', likeMode: '', reach: 'off', autoAdd: true, innerShow: '', events: true, statSwing: '', talk: '', desc: '', bodyFont: '', uiFont: '', textSize: 0, uiSize: 0, faceK: 0, skin: false, theme: 'love', clean: true, aux: '', choiceMsg: false, autoPhone: true, buzz: true,
});

const WHO = {
    one: 'You play {{char}} only; others may pass in the background. Start each paragraph where anyone but {{user}} speaks with [[Name|feeling]] (feeling: FEELINGS).',
    world: 'You are the whole world: narrate it and play everyone except {{user}}. People share scenes, talk among themselves, keep their own business and come and go on their own schedules. Start each paragraph where anyone but {{user}} speaks with [[Name|feeling]] (feeling: FEELINGS).',
};
const TAG_RULE = ' Start each paragraph where anyone but {{user}} speaks with [[Name|feeling]] (feeling: FEELINGS).';
export const DEFAULT_FEELINGS = ['joy', 'love', 'anger', 'sadness', 'surprise', 'fear', 'embarrassment', 'amusement', 'annoyance', 'neutral'];
const IMP = {
    none: 'Never write {{user}} in any way; stop where {{user}} must respond.',
    light: "You may write {{user}}'s small physical follow-through of what the user stated; never {{user}}'s words, decisions, thoughts or feelings. Stop where {{user}} must speak or decide.",
    full: "Also write {{user}} (speech, action, thought) in the persona's voice; keep any line the user wrote for {{user}} word for word; never decide anything life-changing for {{user}} and never undo what the player chose for {{user}}: stop and offer choices.",
    talk: "A back-and-forth, one turn each: {{user}} speaks and acts for themself in their own messages; never write {{user}}. Write only the others' answering turn (what they say back and do, with a touch of setting or background where it helps) and stop where it is {{user}}'s turn.",
};
const LEN = { short: 'one or two short paragraphs', mid: 'three or four paragraphs', long: 'six to eight paragraphs' };
const PACE = { slow: PACE_SLOW, mid: PACE_MID, fast: PACE_FAST };

// 📏 a length in characters is the measure models keep worst; words, sentences and paragraphs they keep far better.
// So a character count goes out with what it comes to in those, and the reply is planned paragraph by paragraph.
// (characters per word / per sentence, spaces included, rough averages for story prose)
const PER = { Korean: [3.6, 45], Japanese: [0, 38], English: [6.3, 100] };
export function lengthLine(cfg) {
    const chars = Math.round(Number(cfg.chars) || 0), para = Math.round(Number(cfg.para) || 0), lang = cfg.lang || 'Korean', [cw, cs] = PER[lang] ?? PER.English;
    if (chars <= 0) return para > 0 ? `Length: ${para} paragraph${para > 1 ? 's' : ''}; plan them silently before writing.` : '';
    const sents = Math.max(2, Math.round(chars / cs)), p = para > 0 ? para : Math.max(1, Math.round(sents / 4)), per = Math.max(1, Math.round(sents / p));
    const words = cw ? Math.max(10, Math.round(chars / cw / 10) * 10) : 0;
    // 📏 "at least": a floor, not a target; going over is fine
    if (cfg.charsMin) return `Length: at least ${chars} characters of ${lang} text${words ? ` (at least about ${words} words)` : ''}, that is ${sents} or more sentences in ${p} or more paragraph${p > 1 ? 's' : ''}. This is a floor: never stop below it, and going well past it is fine. Plan the paragraphs silently first, then write each in full. Replies tend to come out short: fill the length with story, never with padding.`;
    return `Length: about ${chars} characters of ${lang} text${words ? ` (about ${words} words)` : ''}, that is about ${sents} sentences in ${p} paragraph${p > 1 ? 's' : ''} of about ${per} sentences each. Plan the ${p} paragraph${p > 1 ? 's' : ''} silently first, then write each to its share.${chars >= 1500 ? ' Long replies tend to come out short: fill the whole length with story, never with padding.' : ''}`;
}
const AFFECTION = {
    easy: 'Affection moves with what happens: up to +5 for what pleases that person, down to -5 for what hurts them.',
    '': "Affection: usually no change; +1 (max +2) only for acts that fit that person's values; falls fast (to -10) for broken promises or crossed lines.",
    strict: "Affection is hard won: almost always no change; +1 only for something that truly matters to that person, and rarely; falls fast (to -10) for broken promises or crossed lines.",
};
const TALK = { less: 'Dialogue: sparing; most of the reply is narration and action.', more: 'Dialogue: plenty; people talk, answer back and interrupt.' };
const DESC = { plain: 'Description: plain and brief; only what matters.', rich: 'Description: rich; the senses, the room, small physical details.' };

// 🎯 the choices key, as the player set it up: how many, when, and whether each carries its tag
const TAG = 'each opening with its tag [how|risk] (how: calm, heart, want, tease, bold or luck; risk: safe, gamble, cost or none; vary them)';
function choiceKey(cfg, pair, full) {
    const when = cfg.choiceWhen || (full ? 'every' : 'fork'); if (when === 'off') return '';
    const n = [3, 4, 5].includes(Number(cfg.choiceN)) ? Number(cfg.choiceN) : 3;
    const what = cfg.imp === 'talk' ? 'lines {{user}} could say next, in {{user}}\'s own voice, each a different move (push back, tease, ask something real, change the subject, say something true); a line may start with a short action' : 'short moves, at least one of them a thing to say';
    return `choices [${n} ${what}${cfg.choiceTags === false ? '' : `, ${TAG}`}${pair ? ', then "English | its Korean translation"' : ', in Korean'}] ${when === 'every' ? 'every reply' : 'only at a real fork'}, as 💬 texts while {{user}} is texting someone. At least one choice grows from what is already in play (a feeling someone still carries, a stat at its edge, something left unsettled earlier); none are generic filler.`;
}

export function rulesText(cfg, setup, feelings = DEFAULT_FEELINGS) {
    const full = cfg.imp === 'full', talk = cfg.imp === 'talk', msgr = !!(cfg.msgr && cfg.range === 'one' && !full);
    const length = lengthLine(cfg) || (cfg.len === 'match' ? (full ? `Write ${LEN.mid}.` : "Match the user's length; never pad.")
                : `Write ${full ? 'about' : 'at most'} ${LEN[cfg.len]}${full ? '' : '; never pad'}.`);
    const stats = (setup?.stats ?? []).map((s) => `${s.name} ${s.min}..${s.max}`).join(', ');
    const feels = (feelings?.length ? feelings : DEFAULT_FEELINGS).slice(0, 16).join(', ');
    const pair = cfg.lang && cfg.lang !== 'Korean';   // a story not in Korean: what shows on the Korean screen comes as "English | 한국어"
    return [
        '[First Love rules]',
        // 🏷 speaker marks are off unless the player wants the name bubbles: the prose stays a novel's, and the faces come from the report
        cfg.nameTags && cfg.bubble !== false ? (WHO[cfg.range] ?? WHO.one).replace('FEELINGS', feels).replace('where anyone but {{user}} speaks', 'where anyone speaks, {{user}} included whenever words of {{user}} appear (as [[{{user}}|feeling]]),')   // {{user}}'s face follows their feeling too
            : `${(WHO[cfg.range] ?? WHO.one).replace(TAG_RULE, '').replace('You play {{char}} only', full ? 'Besides {{user}} (see below), you play {{char}} only' : 'You play {{char}} only')} Write plain prose: no speaker marks or labels of any kind (no [[Name|feeling]], no "Name:"), even where earlier replies carry them.`,
        full ? `${COWRITE}\n${cfg.choiceWhen === 'off' ? IMP.full.replace('stop and offer choices', 'stop there and leave the decision to the player') : IMP.full}` : IMP[cfg.imp] ?? IMP.light,
        cfg.range === 'world' ? ENSEMBLE : '',
        (() => { const on = castOn(setup).map((c) => c.name), off = (setup?.cast ?? []).filter((c) => c.off).map((c) => c.name); return on.length && (cfg.range === 'world' || off.length) ? `People who matter: ${on.join(', ')}. Anyone else stays in the background (brief, no scenes of their own) and gets no like or bond keys.${off.length ? ` Leave ${off.join(', ')} out unless the story truly needs them.` : ''}` : ''; })(),
        cfg.calm ? 'No outside events: nothing arrives from outside the scene. No new people walk in, nobody interrupts, calls or texts unprompted, and no news, accidents, trouble, emergencies or coincidences happen on their own. Only the people already here act, and what happens grows out of what they want and what is already in play. This wins over anything below about the world moving on its own.' : '',
        `Initiative: everyone ${cfg.calm ? 'here ' : ''}wants something now and acts first;${cfg.calm ? '' : ' the world moves on its own (news, trouble, other people).'} Nobody\'s life centres on {{user}}: people are busy, often not that interested, may brush {{user}} off. Warmth is earned: how warm each person is toward {{user}} follows where they stand with {{user}} in the state below, not this default. People stay and act inside the scene (talk, do things, push their own wants there) instead of walking off: someone leaves only for a strong reason (a fixed time comes, a real emergency, the scene is plainly over), at most once every several replies, and never just to end a moment or to show they are busy. ${talk ? 'End on something {{user}} can answer back to' : 'Never end on a question to the user'}; never repeat the last reply\'s shape.`,
        `Let {{user}} be: what the player has {{user}} doing holds until the player changes it. Asleep, resting, staying in, saying no or simply doing nothing stands as chosen${full ? ': you write {{user}}, but never have {{user}} wake, get up, give in or go along on their own' : ''}. Others may act around it (a knock, a call, a note left, waiting, giving up and going), but nobody drags {{user}} out of it and no scene is built on top of it; when nothing pressing comes, let the time pass in a line or two.`,
        'Sheets are an actor\'s notes, not lines: never quote or lightly reword a character sheet or world note. A scene uses only the traits it touches; a trait that showed one way shows another way next time. A job, a rank or a past is one part of a person, not the lens on every thought; history is pressure under the present, a clause at most, never a recap.',
        'Long-term memory notes that appear elsewhere in the prompt are the past: use them for continuity and callbacks in passing, never recited. For the present (time, place, numbers, who is here, where each relationship stands) the state below wins. A remembered event still belongs only to the people who lived it or were told.',
        cfg.time === 'flow' ? 'Spend the words where something is at stake: routine inside the minutes this reply covers (dressing, walking, waiting) gets a line at most.' : cfg.pace === 'fast' ? 'Cut to what matters: skip dull stretches (getting dressed, walking somewhere, waiting, chores) in a line ("Twenty minutes later, ...") and open where something is at stake; leave a scene once its point has landed. Skipped time still counts in mins.' : 'Stay in the scene: a reply covers one stretch of one scene, minutes of it, played beat by beat and never summarised into a chain of events. Do not leave the scene, cut ahead or wrap it up on your own: only truly empty stretches (getting dressed, walking somewhere, waiting) pass in a line. Skipped time still counts in mins.',
        'Between people: nobody plays child or parent to the other (no whining-and-scolding loop); the upper hand changes sides within a scene, a little at a time, and nobody stays on top or underneath. Moods shift and nobody is stuck on one note.',
        // 🍋 the taste: who they are, the voice, the scene, the language (reference blocks, see taste.js)
        REALISM,
        msgr ? '' : `<narrative>\n# POV\n${full ? 'Two leads share the page, as the co-writing section says: the narration lives mostly in the head of the person {{user}} is dealing with and steps into {{user}}\'s for a beat or two. Third person always; "I" only inside dialogue.' : POV}\n\n# STYLE\n${cfg.voice === 'plain' ? VOICE_PLAIN : VOICE}\n\n${SCENE}\n</narrative>`,
        msgr ? '' : (cfg.lang || '').startsWith('English') ? `${TAGS_EN}${cfg.nameTags && cfg.bubble !== false ? '\nThe [[Name|feeling]] mark at the head of a paragraph already names its speaker.' : ''}` : !cfg.nameTags || cfg.bubble === false ? '' : 'Speaker marks do the naming: [[Name|feeling]] already says who speaks, so do not also hang a speech tag on every line. At most two said-type tags in a reply, never on lines in a row, and the shape «"line," X said, doing something» must not repeat. Let lines sit differently: alone, after an act, cut off, answered by a movement or by silence. No adverbs on speech tags and no fancy stand-ins for "said".',
        (cfg.lang || '').startsWith('English') ? LANG_EN : cfg.lang === 'Korean' || !cfg.lang ? LANG_KO : '',
        msgr ? '' : (cfg.lang || '').startsWith('English') ? FRESH_EN : cfg.lang === 'Korean' || !cfg.lang ? BAN_KO : '',
        cfg.likeMode === 'easy' ? '' : SLOW_LOVE,
        'Own lives: everyone has something going on that has nothing to do with {{user}} (work, a person, a worry, a plan). It colours their mood and comes up in talk, a little at a time as trust grows; {{user}} cannot fix it in one go. When someone here has none listed under Own lives, settle one and report it as life once.',
        'No convenience plotting: never make {{user}} or anyone dumber, clumsier or more naive than their character to get a scene going (slapstick accidents, getting stuck, dropping things at the worst moment, missing the obvious), unless the player chose it. Scenes come from what people want and how the world works. No stock tropes (a stumble into someone\'s arms, a drunken confession, hiding in a closet, a timely rescue) unless the story truly earned them.',
        'No favouritism: the world does not bend to {{user}}. People do not forgive, admire, help or explain things to {{user}} for free; {{user}}\'s mistakes cost something, and others can be right while {{user}} is wrong. {{user}} stays as sharp and capable as their character is. Liking {{user}} never makes anyone drop their work, their promises or their sense; possessiveness, control or jealousy is never proof of love.',
        'Who knows what: a person knows only what they saw, were told on the page, or what is common knowledge where they live. Secrets stay with those who share them; word spreads one person at a time, through someone with a reason to tell, and a person who knows may keep quiet. What {{user}}\'s own description says about their past, secrets or feelings is for you, not for the people in the story, until they learn it on the page.',
        'Numbers are real: a stat marked (low) or (high) is at its bad end; it shows in the scene and limits what {{user}} can manage (worn out: slow, nodding off, short of breath; stressed: snappish, careless, worse luck), and people notice. Unmarked stats need no mention. Money limits what {{user}} can buy or offer.',
        `${length} ${PACE[cfg.pace] ?? PACE.mid}${TALK[cfg.talk] ? ` ${TALK[cfg.talk]}` : ''}${DESC[cfg.desc] ? ` ${DESC[cfg.desc]}` : ''}${cfg.genre ? ` Tone: ${cfg.genre}.` : ''} Language: ${cfg.lang || 'the user\'s'}.`,
        msgr ? 'Messenger mode: reply only with the texts {{char}} sends, one per line, no narration.' : '',
    AFFECTION[cfg.likeMode] ?? AFFECTION[''],
    cfg.statSwing === 'slow' ? 'Stats move slowly: at most 10 a reply.' : '',
        cfg.time === 'flow' ? `Time flows on its own: each reply covers about ${cfg.step} minutes. {{user}} cannot move the clock: ignore any time skip or time setting in {{user}}'s messages ("an hour later", "next morning", "it is 8 now") and play on from the real time. The exception is an explicit time skip by the player (the word 타임스킵 or "time skip", in a director's note or in {{user}}'s message): when one asks for it ("skip to the evening", "next day"), do it in this reply, jump straight there in a line or two and add skip (the minutes jumped). Otherwise only the world moves it further: when someone goes to sleep, leaves for work, makes {{user}} wait, or the day simply ends, write that and add skip (the minutes jumped, at most 1440) to the report. Fixed times are kept: when one comes, it happens.` : 'Fixed times are kept: when one comes, it happens.',
        msgr ? '' : THINK,
        'End with one hidden line, nothing after: <!--FL {"loc":"","mood":"","here":[],"mins":0}--> (mins = minutes covered); add only keys that apply. Everything in it that the player reads goes in Korean (places, mood, clothes, items, shops, every why); people as the story names them.',
        `Keys: stats {name:delta}${stats ? ` (${stats})` : ''}; like {name:delta} + why "the reason, in Korean"; plan [{at:"HH:MM",day:0,who,what}] for every fixed time ahead that someone set or mentions (an appointment, a shift, a train), also ones set earlier in the story and not yet listed as fixed times (24-hour clock; day 0 = today, 1 = tomorrow and so on, counted from the day in the state; something {{user}} is already on the way to or late for is day 0; what in Korean); ${cfg.time === 'flow' ? 'skip minutes when the story jumps time; ' : ''}${cfg.bubble === false ? '' : cfg.nameTags ? `aka {"tag":"cast name"} the first time a speaker tag spells a cast member or {{user}} differently (cast: ${(setup?.cast ?? []).map((c) => c.name).join(', ')});` : `say [["Name","feeling"]] every reply: one pair for each paragraph of this reply that contains quotation marks, in the order they come, naming who speaks in it (the first speaker if two do; {{user}} included; names as in the cast list: ${(setup?.cast ?? []).map((c) => c.name).join(', ')}) and how they feel there (one of: ${feels}); a paragraph without quotation marks gets no pair, so the count equals the number of paragraphs that have them;`} bond {name:{touch:"none|brush|hand|hug|kiss|more" (the closest that person and {{user}} have been; affection or desire only, care or a fight is not touch), feel:"attraction|desire|lingering|love-hate|resentment|bond|none" (what they feel toward {{user}}; bond = friendship or family care), tie:"the official relationship, in Korean" (only on an explicit event: an accepted confession, a breakup), no:"what they turned down from {{user}}, in Korean", move:"closer|back|wavering|crack|clash" (only when the relationship itself moved in this reply; a passing mood is not a move; kindness is not love, a quarrel is not romance), inner:"what they think of {{user}} right now and would not say, one short playful Korean line" (people here only, and only when they have something), mark:"a few English words | the same in Korean" (what this reply left in them toward {{user}} that will stay for days: a betrayal, a kindness, an embarrassment, a fight; not every reply) with deep:true if it will last about a week}}; secret {key:{what:"one English line",who:[everyone who knows it]}} when something private is told or done out of others' sight (a past, a confession, a hidden deed), and again with the new name added when someone else learns it on the page (out:true once everyone knows) with only the parts that changed in this reply; life {name:"what is going on in their own life lately, one English line"} once per person and when it changes; heat 0-3 every reply (how tense it was: 0 easy, 1 light friction, 2 real conflict or stakes, 3 a peak); money delta; get/lose [items]; wear; phone [{app,icon,from,msg}] for anything reaching {{user}}'s phone, never from someone who is with {{user}} right now${cfg.reach === 'often' ? '' : cfg.reach === '' ? ', and people text or call {{user}} on their own only rarely' : ', and nobody texts or calls {{user}} on their own: only answers to what {{user}} sent'} (app "text"/"call", or the app a person writes in with from = that person; an app's own notice has no from; msg may start [photo] [video] [voice] [location] [money] [gift], banked by the game, not also money/get${pair ? '; write msg as "English | its Korean translation"' : ''}); open {type:"shop",name,items:[{n,p}]} on entering | {type:"loot",name,items} before opening | {type:"dice",why} before a risky outcome, then stop | {type:"over",why} on death or failure only; ${cfg.noSns ? '' : `sns [{app,from,kind:"post"|"photo"|"status"|"bio"|"comment",text}] when someone posts or changes their profile on a social or dating app (comment = on {{user}}'s newest post${pair ? '; text as "English | Korean"' : ''}); `}${cfg.range === 'world' ? 'did "who did what in this reply, one short English line" when something happened that people elsewhere would not know; ' : ''}${cfg.buzz === false ? '' : 'buzz "one tiny line, in Korean" in about one reply out of four: a bit of the wider world that fits the setting, day and hour, not about the people in the scene (a headline, the weather, a shop sale, a cat on a wall, a cute app notice); '}${choiceKey(cfg, pair, full || talk)} Never mention any of this.`,
    ].filter(Boolean).join('\n');
}

// The state the model must respect this turn, plus one-off directions (a picked choice, a dice roll, a stalled scene).
// once: { choice, world, dice, ff, ooc }  ·  phone: [{ name, lines: ['A: ...'] }]
// extra: { luck: 'English line', notes: ['direction', ...] }
// a fixed time for the AI: the English line a meetup by text carries, else what the story wrote
const planLine = (p) => `${p.who ? `${p.who}: ` : ''}${p.en ?? p.what}`;
export function stateText(cfg, setup, s, once = {}, phone = [], extra = {}) {
    const cur = setup?.currency ?? '';
    const out = ['[State: respect, never recite]'];
    const nextP = s.plans?.[0], toNext = nextP ? (nextP.day - s.day) * 1440 + nextP.min - s.min : 0, jumpKey = cfg.time === 'flow' ? `skip ${toNext}` : `mins ${toNext}`;
    if (nextP) out.push(`Fixed times ahead (they happen when the clock gets there, whatever the scene): ${s.plans.map((p) => `${p.day === s.day ? 'today' : `day ${p.day}`} ${hhmm(p.min)} ${planLine(p)}`).join('; ')}. ${cfg.pace === 'slow' && cfg.time !== 'flow' ? 'Keep them in mind, but do not jump there yourself: moving the clock is the player\'s call, and they come due when the story reaches that hour.' : `Play the scene now for as long as it has life in it; only once it has truly ended (people have parted, {{user}} is alone with nothing to do or asleep) let the hours pass in a line or two and go to ${hhmm(nextP.min)} (${jumpKey} in the report). Never cut a live scene short to get there.`}`);
    out.push(`Day ${s.day}, ${hhmm(s.min)}${cfg.time === 'flow' ? ' (set by the game clock)' : ''}. Place: ${s.loc || 'not set yet'}. Mood: ${s.mood || 'not set yet'}.`);
    const stats = (setup?.stats ?? []).map((d) => { const v = s.stats?.[d.name] ?? d.start, e = statEdge(d, v); return `${d.name} ${v}/${d.max}${e ? ` (${e})` : ''}`; }).join(', ');
    out.push(`{{user}}: ${[stats, `money ${s.money} ${cur}`.trim(), s.wear ? `wearing ${s.wear}` : '', s.bag?.length ? `carrying ${s.bag.map((x) => (x.c > 1 ? `${x.n} x${x.c}` : x.n)).join(', ')}` : 'carrying nothing'].filter(Boolean).join('; ')}.`);
    const here = cfg.range === 'world' ? (s.here ?? []) : (setup?.cast?.[0] ? [setup.cast[0].name] : []), off = new Set((setup?.cast ?? []).filter((c) => c.off).map((c) => c.name));
    if (here.length) out.push(`Here: ${here.join(', ')}.`, ...bondLines(s, here.filter((n) => !off.has(n)), extra.user, extra.friends, Object.fromEntries((setup?.cast ?? []).map((c) => [c.name, c.tie]))));
    // 🌱 everyone's own life (Persona's confidants, the Sims' wants): something of theirs to talk about besides {{user}}
    const lives = here.filter((n) => !off.has(n)).map((n) => [n, s.life?.[n] || (setup?.cast ?? []).find((c) => c.name === n)?.life]).filter(([, l]) => l);
    if (lives.length) out.push(`Own lives lately: ${lives.map(([n, l]) => `${n}: ${l}`).join('; ')}.`);
    const hl = heatLine(s.heat, cfg.pace); if (hl) out.push(hl);
    if (extra.notes?.length) out.push(`[Director's notes from the user: they win over the stage, the people's sheets and every rule above wherever they disagree; follow them quietly, never mention them]\n${extra.notes.map((x) => `- ${x}`).join('\n')}`);
    const sec = Object.entries(s.secrets ?? {});
    if (sec.length) out.push(`[Secrets: only the people listed know; nobody else learns, hints at or guesses them unless it happens on the page]\n${sec.map(([k, v]) => `- #${k}: ${v.what} (known to: ${v.who.join(', ')})`).join('\n')}`);
    if (extra.unknown?.length) out.push(`[Who does not know what: they were elsewhere and nobody has told them on the page]\n${extra.unknown.map((x) => `- ${x}`).join('\n')}`);
    if (extra.luck) out.push(`{{user}}'s luck today: ${extra.luck}. Let small chances lean that way.`);
    for (const p of phone) out.push(`Recent phone messages between {{user}} and ${p.name}${p.here == null ? '' : p.here ? ' (who is here now)' : ' (who is elsewhere)'}; only the two of them know these:\n${p.lines.join('\n')}`);
    const turn = [];
    if (once.ooc) turn.push('The user is speaking out of character. Answer plainly as the author, as fully as the request needs; do not advance the story, and do not add the hidden report.');
    if (once.vary && !once.ooc && !once.ff) turn.push(`Reroll: the player asked for this turn again. Tell it differently from the reply it replaces, not the same beats reworded: ${once.vary}. How far the story goes stays about the same.`);
    if (once.ff) turn.push('Fast-forward: cover the next 60 minutes in a brief summary of three to five sentences. If something happens that needs {{user}}, stop there instead.');
    // a choice the player wrote in Korean: the story stays in its own language
    if (once.choice && /[가-힣]/.test(once.choice) && cfg.lang && cfg.lang !== 'Korean') once = { ...once, choice: `${once.choice} [written in Korean; put it in ${cfg.lang}]` };
    if (once.choice && once.hidden && once.own) turn.push(`The player wrote what {{user}} does next, off the page (it is not in the chat): "${once.choice}". Open this reply by writing it into the story in your own prose, as narration and {{user}}'s own lines where it has any (never copy the note as it is), then continue.`);
    else if (once.choice && once.hidden) turn.push(`The user chose, off the page: "${once.choice}". Open this reply by writing that action for {{user}} into the story in a sentence or two (it is not in the chat yet), then continue.`);
    else if (once.choice) turn.push(cfg.imp === 'full' ? `The user chose: "${once.choice}". Play it out.` : `The user chose: "${once.choice}". Write that one action for {{user}} in a sentence or two, then continue as usual.`);
    if (once.cost) turn.push('The choice the user picked costs {{user}} something real (money, time, trust or comfort): let the price show in this reply.');
    if (once.world) turn.push('The user leaves this moment to the world: something happens now that nobody in the scene planned.');
    const dc = { easy: 6, hard: 15 }[cfg.diceDc] ?? 11, scale = `1 is a disaster, 20 a triumph; ${dc} or more goes {{user}}'s way`;
    if (once.dice && once.roll) turn.push(`The die was rolled for what {{user}} was attempting: ${once.dice} out of 20 (${scale}). Continue the scene from exactly where it stopped and let the outcome follow the roll.`);
    else if (once.dice && once.diceAuto) turn.push(`A die was rolled for this turn: ${once.dice} out of 20 (${scale}). Use it only if {{user}} tries something whose outcome is truly uncertain in this reply, and let that outcome follow the roll; otherwise ignore it. Never invent a mishap or a stroke of luck just to use the roll.`);
    else if (once.dice) turn.push(`Dice for {{user}}'s action this turn: ${once.dice} out of 20 (${scale}). Let the outcome follow the roll.`);
    if (!once.ooc && nextP && !s.due?.length && (cfg.pace === 'fast' || cfg.time === 'flow') && (s.stall ?? 0) >= 2) turn.push(`This scene has played out: in this reply let the time pass and jump to ${hhmm(nextP.min)} (${planLine(nextP)}), with ${jumpKey} in the report, and play that moment.`);
    const skipNote = [...(extra.notes ?? []), ...(/타임\s?스킵|time\s?skip/i.test(`${once.choice ?? ''} ${extra.user ?? ''}`) ? [String(once.choice || extra.user).slice(0, 160)] : [])].find((n) => /타임\s?스킵|time\s?skip|skip to|시간.{0,4}(넘|건너|흘러)|(아침|점심|오후|저녁|밤|새벽|다음\s?날|내일)\s?(으로|로|까지)/i.test(n));
    if (!once.ooc && skipNote) turn.push(`The director asks for a time skip ("${skipNote}"): open this reply by letting the time pass in a line or two, jump straight there, and add skip with the minutes jumped (or mins in free time). Then play the new moment.`);
    if (!once.ooc && s.due?.length) turn.push(`The clock has reached ${s.due.map((p) => `${hhmm(p.min)} (${planLine(p)})`).join(', ')}: it happens in this reply; move the scene there (people leave, arrive or go). If it is {{user}}'s own (a shift, a deadline), the time arrives and what follows lands, but {{user}} is not moved against the player's choice.`);
    if (!once.ooc && extra.event) turn.push(extra.event);
    if (!once.ooc && extra.reach && !extra.event) turn.push(`${extra.reach} is elsewhere, not with {{user}}. In this reply ${extra.reach} may text or call {{user}} (the phone key) about something from their own day or ${extra.reachApp ? `their chat on ${extra.reachApp} (they know {{user}} only from there and know nothing of what happens in the scenes)` : 'what just happened'}; ordinary, not an emergency. Leave it out if it would not fit.`);
    // a scene that stays put is not stuck: a slow story never gets this nudge, a walking-pace one only after a long while
    if (!once.ooc && cfg.pace !== 'slow' && (s.stall ?? 0) >= (cfg.pace === 'fast' ? 3 : 8)) turn.push(`Nothing has changed for ${s.stall} replies. If the scene has truly run dry, someone in it may want something new now (if {{user}} is asleep or resting by choice, let the time pass instead); if it is still alive, stay in it.`);
    if (turn.length) out.push('[This turn]', ...turn);
    return out.join('\n');
}

export function setupPrompt(card, names, lore = '') {
    const sys = 'You prepare the game sheet for an interactive roleplay. Read the material and answer with one JSON object only, no other text.';
    const prompt = `Material (may be thin; invent sensible defaults that fit the world):
"""
Character (${names.char}): ${String(card.description ?? '').slice(0, 2500)}
Personality: ${String(card.personality ?? '').slice(0, 600)}
Scenario: ${String(card.scenario ?? '').slice(0, 800)}
User persona (${names.user}): ${String(card.persona ?? '').slice(0, 800)}
Opening: ${String(card.first ?? '').slice(0, 1200)}${lore ? `\nWorld notes:\n${String(lore).slice(0, 8000)}` : ''}
"""
JSON shape:
{"world":"","stats":[{"name":"","min":0,"max":100,"start":80}],"currency":"","money":0,"bag":[""],"wear":"","start_time":"HH:MM","loc":"","mood":"","cast":[{"name":"","emoji":"","core":"","tie":"","likes":"","dislikes":"","routine":"","life":"","about":"","aka":[],"like":10}],"me_aka":[],"places":[""]}
Rules:
- "world": the material squeezed into three to five short English sentences: setting, era, tone, and the facts that matter most.
- "stats": one to three numbers about ${names.user} worth tracking in THIS world (for example stamina, stress, reputation). Fewer is better.
- "currency": the world's money as one emoji or a short word. "money", "bag" (at most 5 things) and "wear": what ${names.user} starts with.
- "start_time", "loc", "mood": where the opening stands.
- "cast": ${names.char} first, then only the other people the material itself names (at most five); invent nobody. "emoji": one standard emoji for the person. "core": three short English sentences: how they talk, what they want, what they would never do. "likes" / "dislikes": what raises or lowers their opinion of someone, in English. "tie": how they stand with ${names.user} and what they know of ${names.user}, one English line. "routine": their usual day in one English line. "life": what is going on in their own life right now that has nothing to do with ${names.user} (work, a person, a worry, a plan), one English line. "about": one short Korean sentence introducing them for the player's screen. "aka": other names the story may call them by, such as the name written in Korean (a list). "like": starting affection toward ${names.user}, 0 to 100, low unless the material says otherwise.
- "me_aka": other spellings the story may use for ${names.user}, such as the name written in Korean (a list; empty if none).
- "places": about five places in this world.
- Keep people's "name" values as the material writes them. Write stat names, places, items, "wear", "loc" and "mood" in Korean: they show on the player's Korean screen. Write "world", "core", "tie", "likes", "dislikes" and "routine" in English.`;
    return { sys, prompt };
}

// Texting / calling: a light prompt of its own. It reads only the game sheet, the recent story and the whole thread.
// o: { c, names, story, thread, lang, call, readOk, world, persona, note }
// 📚 another extension's long-term memory (Memoria injects 'memoria_ledger' / 'memoria_archive'): the lines that name one person, newest last
export function memoryOf(prompts, names = [], max = 14) {
    const keys = names.map((n) => String(n ?? '').trim().toLowerCase()).filter((n) => n.length > 1);
    if (!prompts || !keys.length) return '';
    const text = ['memoria_archive', 'memoria_ledger'].map((k) => prompts[k]?.value).filter(Boolean).join('\n');
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 8 && keys.some((k) => l.toLowerCase().includes(k)));
    return [...new Set(lines)].slice(-max).join('\n');
}
export function phonePrompt(o) {
    const { c, names, thread = [], call = false } = o, u = names.user;
    const who = c.real ? `${c.name} (secretly ${c.real}; keep that hidden unless the story already revealed it)` : c.name;
    const sheet = [
        o.world && `World: ${o.world}`,
        `${c.real || c.name}: ${[c.core, c.routine && `Usual day: ${c.routine}`, (o.life || c.life) && `Lately: ${o.life || c.life}`, !c.real && c.tie && `With ${u}: ${c.tie}`].filter(Boolean).join(' ')}`,
        c.real && `Here you are only "${c.name}" to ${u}. Assume neither of you knows who the other is offline, unless this thread, the story or the player's direction says otherwise.`,
        o.persona && !o.stranger && `About ${u} (for you to play against; you know only what ${u} has shown or told you, not the past, secrets or feelings written here): ${o.persona}`,
        !c.real && o.bond && (() => { const B = o.bond.B ?? {}, st = stageOf(o.bond.v ?? 10, B.tie, isPlatonic(B, c.tie)), no = !isLover(B.tie) && B.no?.at(-1); return `How you two stand: ${st.en}${B.tie ? ` (${B.tie})` : ''}, affection ${o.bond.v ?? 10}/100. You write to ${u} ${st.call}; what fits now: ${st.act}.${no ? ` You turned down "${no.t}"; that stands.` : ''}`; })(),
        !c.real && (() => { const day = o.now?.day ?? 1, mk = (o.bond?.B?.marks ?? []).filter((x) => x.until >= day); return mk.length ? `Still with you from earlier: ${mk.map((x) => `"${x.en}"`).join(', ')}. It colours how you write, unnamed.` : ''; })(),
        (() => { const sec = Object.values(o.secrets ?? {}), mine = sec.filter((x) => x.who.includes(c.real || c.name)), not = sec.filter((x) => !x.who.includes(c.real || c.name));
            return [mine.length && `Secrets you share: ${mine.map((x) => `${x.what} (known to ${x.who.join(', ')})`).join('; ')}. Keep them as the people who know would.`, not.length && `Things you do not know and cannot hint at: ${not.map((x) => x.what).join('; ')}.`].filter(Boolean).join('\n'); })(),
        o.memory && !o.stranger && `From further back, notes that mention you (the narrator's notes, not yours: you remember only the parts you were there for or were told, and loosely):\n${o.memory}`,
        o.away?.length && `Happened where you were not, and nobody has told you: ${o.away.join('; ')}.`,
        o.now && `Now: Day ${o.now.day}, ${hhmm(o.now.min)}.`,
        o.stranger && `You and ${u} know each other only from ${o.stranger}: the two profiles and this thread. You have never met in person. Where ${u} is, what ${u} does and who else ${u} talks to, you do not know unless ${u} told you here.`,
    ].filter(Boolean).join('\n');
    const sys = `You are ${who}, ${call ? `on a voice call with ${u}` : `texting ${u}`}.
${sheet}
${call ? 'Write only what you say next out loud: one to three short spoken lines, one per line.' : 'Write only the messages you send next: one to three short texts, one per line, typed the way you type. A line may instead be [photo] what it shows, [video] what it shows, [voice] what you say in a voice message, [location] a place, [money] an amount, [gift] a gift or coupon, [react] one emoji on their last text, [unsent] for a text you sent and took back, [reply] the words you answer | your text, or [meet] for meeting in person: [meet] yes or [meet] no answers a request to meet you (always answer one this way, with your texts around it), and [meet] a time and place (like [meet] 19:30 the river park) asks to meet in person, only when you truly want to.\nStart every line with how long after the message before it you send it, like (after 1m) or (after 3h): quick only when you are free and keen; long when you are busy, asleep, at work or sulking. Judge by the time now and your usual day. A later line may come much later, as a follow-up.'}
Now and then, when it fits, send a [photo] (a selfie, what you are looking at, your food) rather than describing it; about one reply in five. When ${u} asks for a photo, answer with a [photo] line rather than only words; what it shows is your choice and may tease or fall short of what was asked.\nYou have your own life and are not waiting on ${u}: you may answer short, late, change the subject, tease or refuse. Remember everything said in the thread${o.stranger ? '' : ', and from the story only what you saw or were told'}.
Only if this exchange truly changed how you feel about ${u}, end with one extra line (like +1: a few Korean words why) or (like -4: why, in Korean). ${o.like === 'easy' ? 'Affection moves either way by up to 5' : o.like === 'strict' ? 'Affection rises very rarely (+1 at most) and falls easily (down to -10)' : 'Affection rises rarely and slowly (+2 at most) and falls easily (down to -10)'}; most replies have no such line.${!call && o.readOk ? ' If you would not answer right now, reply with exactly (read).' : ''}${o.note ? `\nThe player's direction for this chat: ${o.note}` : ''}${o.pair ? `\nEnd every line with " | " and its Korean translation (after any tag), e.g. (after 2m) Where are you? | 어디야?` : ''}${o.translateMe ? `\nFirst write one line: [en] ${u}'s last text in English.` : ''}${o.reach ? `\nNobody asked you to write: this is you reaching out to ${u} first, right now, about something from your own day or something left hanging between you two. One or two short texts; or (read) if you would not text at this hour.` : ''}${o.nudge ? `\n${u} has not answered your last text. Send what you would send next, or (read) if you would not.` : ''}${o.ring ? `\nYour phone is ringing: ${u} is calling you now. If you pick up, write the first thing you say. If you would not pick up right now (asleep, busy, somewhere you cannot talk, upset with ${u}, or you just do not want to), write only [no answer] on the first line; on the next lines you may add texts you send a little later, or nothing.` : ''}${o.missed ? `\nYou just called ${u} and ${u} declined it. Send what you would text now, or (read) if you would not.` : ''}
No narration, no quotation marks, no name prefix. Write in ${o.lang || 'the language of the thread'}, including what a [photo], [video] or [voice] line says.`;
    const prompt = `${o.stranger ? '' : `Recent story (for context; scenes you were not in happened out of your sight):
"""${String(o.story ?? '')}"""
`}The thread${thread.length > 30 ? ` (last 30; ${thread.length - 30} earlier messages left out)` : ''}:
${thread.slice(-30).map((m) => `${atText(m.when)}${m.me ? u : c.name}: ${lineOf(m).replace(/ \(reacted /, ` (${m.me ? c.name : u} reacted `)}`).join('\n') || '(nothing yet)'}
${c.name}:`;
    return { sys, prompt };
}

export function choicePrompt(lang, texting = '', o = {}) {
    const n = [3, 4, 5].includes(Number(o.n)) ? Number(o.n) : 3, words = ['', '', '', 'three', 'four', 'five'][n];
    const how = lang && lang !== 'Korean' ? `in ${lang}, each followed by " | " and its Korean translation` : 'in Korean';
    if (texting) return `Stop the story for a moment. {{user}} is texting ${texting}. Offer ${words} different texts {{user}} could send next, each starting with 💬 and at most 15 words, ${how}, in {{user}}'s own voice. Answer with a JSON array of ${words} strings only.`;
    if (o.talk) return `Stop the story for a moment. Offer ${words} different lines {{user}} could say next, in {{user}}'s own voice, each a different move (push back, tease, ask something real, change the subject, say something true), each at most 20 words, ${how}${o.tags === false ? '' : `, ${TAG}`}. Answer with a JSON array of ${words} strings only.`;
    return `Stop the story for a moment. Offer ${words} different things {{user}} could do next, each a short action of at most 12 words, ${how}${o.tags === false ? '' : `, ${TAG}`}. Answer with a JSON array of ${words} strings only.`;
}
