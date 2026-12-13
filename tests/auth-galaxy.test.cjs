const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const css = read('auth-ui.css').split('/* Keep legacy decorative layers hidden until either auth view opts into star drift. */')[1];

test('Login and registration share identical star layers without layout or form rules', () => {
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    assert.doesNotMatch(motion, /#app-page|#landing-page|\.auth-card|\.auth-layout/);
    assert.match(motion, /:is\(#login-page, #register-page\) \.auth-bg-scene::before\s*\{\s*--auth-star-tile: 528px;/);
    assert.match(motion, /:is\(#login-page, #register-page\) \.auth-bg-scene::after\s*\{\s*--auth-star-tile: 432px;/);
    assert.match(motion, /inset: 0 calc\(-1 \* var\(--auth-star-tile\)\) 0 0/);
    assert.match(motion, /translate3d\(calc\(-1 \* var\(--auth-star-tile\)\), 0, 0\)/);
    assert.match(motion, /--auth-star-period: 15s/);
    assert.match(motion, /--auth-star-period: 25s/);
    assert.equal((motion.match(/background-size: var\(--auth-star-tile\)/g) || []).length, 2);
    assert.match(motion, /linear infinite/);
});

test('Decorative motion respects reduced motion and performance and has a versioned stylesheet', () => {
    assert.match(css, /html:not\(\.reduce-app-motion, \.performance-mode\) :is\(#login-page, #register-page\) \.auth-bg-scene/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]+animation: none !important;/);
    assert.match(read('index.html'), /auth-ui\.css\?v=20261212-auth-star-drift-v3/);
});
