const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const css = read('auth-ui.css').split('/* Keep the legacy decorative layers hidden; login opts into the star drift below. */')[1];

test('Login stars drift left by one repeating tile, with two speeds and no layout or form rules', () => {
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    assert.doesNotMatch(motion, /#register-page|#app-page|\.auth-card|\.auth-layout/);
    assert.match(motion, /inset: 0 calc\(-1 \* var\(--auth-star-tile\)\) 0 0/);
    assert.match(motion, /translate3d\(calc\(-1 \* var\(--auth-star-tile\)\), 0, 0\)/);
    assert.match(motion, /--auth-star-period: 16s/);
    assert.match(motion, /--auth-star-period: 28s/);
    assert.equal((motion.match(/background-size: var\(--auth-star-tile\)/g) || []).length, 2);
    assert.match(motion, /linear infinite/);
});

test('Decorative motion respects reduced motion and performance and has a versioned stylesheet', () => {
    assert.match(css, /html:not\(\.reduce-app-motion, \.performance-mode\) #login-page \.auth-bg-scene/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]+animation: none !important;/);
    assert.match(read('index.html'), /auth-ui\.css\?v=20261212-login-star-drift-v1/);
});
