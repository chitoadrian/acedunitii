const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'landing-mascot.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const petStart = html.indexOf('<div class="study-pet"');
const pet = html.slice(petStart, html.indexOf('</svg>', petStart) + 6);

test('Original mascot keeps the existing accessible interaction target and exact CTA', () => {
    assert.equal((html.match(/id="study-pet"/g) || []).length, 1);
    assert.equal((html.match(/landing-mascot\.css\?v=/g) || []).length, 1);
    assert.ok(html.indexOf('class="landing-mascot-slot"') < petStart);
    assert.ok(petStart < html.indexOf('class="hero-right hero-visual'));
    assert.match(pet, /id="study-pet" role="button" tabindex="0" aria-label="Regístrate e inicia tu estudio"/);
    assert.match(pet, /class="pet-bubble" aria-hidden="true"/);
    assert.match(pet, /class="pet-bubble-size"><strong>Regístrate<\/strong> e inicia tu estudio<\/div>/);
    assert.match(pet, /class="pet-robot" aria-hidden="true"/);
    assert.match(pet, /class="edunity-bot".*focusable="false"/);
    assert.doesNotMatch(pet, /onclick|<script|<image|<foreignObject|<animate|https?:\/\/(?!www\.w3\.org)/);
});

test('Inline SVG is self-contained and every paint reference resolves to a unique definition', () => {
    const ids = [...pet.matchAll(/\bid="(edunity-bot-[^"]+)"/g)].map(x => x[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, id] of pet.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id), id);
    assert.match(pet, />AC<\/text>/);
    assert.equal((pet.match(/class="edunity-bot-eyes"/g) || []).length, 1);
});

test('Scoped CSS animates only the illustration, respects reduced motion and supports both themes', () => {
    assert.match(css, /#landing-page #study-pet \{[\s\S]*?animation: none !important/);
    assert.match(css, /@media \(max-width: 767px\)/);
    assert.match(css, /\.landing-mascot-slot \{[\s\S]*?min-height: 108px/);
    assert.match(css, /#study-pet\[style\] \{ position: fixed !important; \}/);
    assert.match(css, /body:is\(\.light-theme, \.light-mode, \[data-theme="light"\]\)/);
    assert.match(css, /:focus-visible/);
    assert.match(css, /:active \.pet-robot/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important;[\s\S]*transition: none !important;/);
    for (const name of ['float', 'breathe', 'blink', 'glance', 'wave-idle', 'type-left', 'type-right', 'antenna']) {
        assert.match(css, new RegExp(`@keyframes edunity-bot-${name} \\{`));
    }
});

test('Bubble is hidden at rest and only the robot receives pointer hits', () => {
    assert.match(css, /#study-pet \{[^}]*pointer-events: none/);
    assert.match(css, /#study-pet \.pet-robot \{[^}]*pointer-events: auto/);
    assert.match(css, /#study-pet \.pet-bubble \{[^}]*visibility: hidden/);
    assert.match(css, /#study-pet\.is-previewing \.pet-bubble \{[^}]*visibility: visible/);
    assert.match(pet, /class="edunity-bot-typing-pose"/);
    assert.match(css, /\.is-typing \.edunity-bot-type-right \{[^}]*220ms infinite/);
});

test('Existing register destination, keyboard activation and drag guard are retained', () => {
    const init = js.slice(js.indexOf('function initStudyPet()'), js.indexOf('// SUPABASE AUTH + DATOS REALES'));
    assert.match(init, /if \(moved\) return;\s*showRegister\(\);/);
    assert.match(init, /event\.key === 'Enter' \|\| event\.key === ' '/);
    assert.match(init, /pet\.setPointerCapture\(event\.pointerId\)/);
    assert.match(init, /pet\.addEventListener\('pointercancel', stopDrag\)/);
});

test('Typing advances, cancels on exit and shows the full CTA with reduced motion', () => {
    const classes = new Set();
    const petEvents = {};
    const robotEvents = {};
    const timers = new Map();
    let serial = 0;
    let reduced = false;
    const label = 'Regístrate e inicia tu estudio';
    const robot = { addEventListener: (name, fn) => { robotEvents[name] = fn; } };
    const lead = { textContent: '' };
    const rest = { textContent: '' };
    const nodes = { '.pet-robot': robot, '.pet-bubble-writing strong': lead, '.pet-bubble-rest': rest };
    const target = {
        dataset: {}, getAttribute: () => label, querySelector: selector => nodes[selector],
        classList: {
            contains: c => classes.has(c), add: c => classes.add(c), remove: c => classes.delete(c),
            toggle: (c, on) => on ? classes.add(c) : classes.delete(c)
        },
        addEventListener: (name, fn) => { petEvents[name] = fn; }
    };
    const init = js.slice(js.indexOf('function initStudyPet()'), js.indexOf('// SUPABASE AUTH + DATOS REALES'));
    vm.runInNewContext(`${init}\ninitStudyPet();`, {
        document: { getElementById: () => target },
        shouldReduceLandingTutorMotion: () => reduced,
        window: { setTimeout(fn) { timers.set(++serial, fn); return serial; }, clearTimeout(id) { timers.delete(id); } }
    });

    robotEvents.pointerenter({ pointerType: 'touch' });
    assert.equal(classes.has('is-previewing'), false);
    robotEvents.pointerenter({ pointerType: 'mouse' });
    assert.equal(classes.has('is-typing'), true);
    const [id, tick] = timers.entries().next().value;
    timers.delete(id);
    tick();
    assert.equal(lead.textContent + rest.textContent, 'R');
    robotEvents.pointerleave();
    assert.equal(classes.size, 0);
    assert.equal(timers.size, 0);
    assert.equal(lead.textContent + rest.textContent, '');

    reduced = true;
    robotEvents.pointerenter({ pointerType: 'mouse' });
    assert.equal(classes.has('is-previewing'), true);
    assert.equal(classes.has('is-typing'), false);
    assert.equal(lead.textContent + rest.textContent, label);
    assert.equal(timers.size, 0);
});
