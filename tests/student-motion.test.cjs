const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const css = read('student-motion.css');

test('Student motion loads after module CSS and is scoped to the authenticated shell', () => {
    const html = read('index.html');
    assert.match(html, /href="student-motion\.css\?v=[^"]+"/);
    assert.ok(html.indexOf('student-motion.css?v=') > html.indexOf('backpack-ui.css?v='));
    assert.doesNotMatch(css, /#landing-page|#login-page|#register-page/);
    assert.match(css, /html:not\(\.reduce-app-motion, \.performance-mode\) body\.student-active/);
    assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) and \(prefers-reduced-motion: no-preference\)/);
});

test('Entry transitions are short, one-shot and do not delay dialog controls', () => {
    for (const layer of ['quick-modal-card', 'gp-modal-card', 'gp-reminder-warning-card', 'settings-modal-card', 'academic-year-welcome-card', 'academic-notification-panel']) {
        assert.ok(css.includes('.' + layer), layer);
    }
    assert.match(css, /\.quick-modal:not\(\.task-delete-modal, \.password-modal\)/);
    assert.match(css, /:not\(\[hidden\], \[aria-hidden="true"\]\)/);
    assert.match(css, /student-dialog-enter 220ms [^;]+ backwards;/);
    assert.doesNotMatch(css, /infinite|animation-delay|pointer-events|will-change/);
});
