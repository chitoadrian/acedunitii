const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const html = read('index.html');
const shortcuts = [
    ['docs', 'https://docs.google.com/document/u/0/', 'Docs'],
    ['slides', 'https://docs.google.com/presentation/u/0/', 'Slides'],
    ['sheets', 'https://docs.google.com/spreadsheets/u/0/', 'Sheets'],
    ['calendar', 'https://calendar.google.com/calendar/u/0/r', 'Calendar'],
    ['classroom', 'https://classroom.google.com/', 'Classroom'],
    ['forms', 'https://docs.google.com/forms/u/0/', 'Forms']
];

test('The six branded shortcuts use local artwork and preserve their names and destinations', () => {
    const markup = html.split('<section class="google-tools-sidebar"')[1].split('</section>')[0];
    assert.equal((markup.match(/<img\b/g) || []).length, shortcuts.length);
    assert.doesNotMatch(markup, /<svg\b/);
    for (const [slug, href, label] of shortcuts) {
        const row = markup.split(`google-tool-${slug}"`)[1].split('</a>')[0];
        assert.ok(row.includes(`href="${href}" target="_blank" rel="noopener noreferrer"`));
        assert.ok(row.includes(`src="assets/google-tools/${slug}.svg" width="26" height="26" alt=""`));
        assert.ok(row.includes(`<span>Google ${label}</span>`));
        const svg = read(`assets/google-tools/${slug}.svg`);
        assert.match(svg, /^<svg\b/);
        assert.doesNotMatch(svg, /<(?:script|foreignObject|iframe|object|style)\b|\son\w+\s*=/i);
        for (const [, ref] of svg.matchAll(/\b(?:xlink:)?href\s*=\s*["']([^"']+)/ig)) {
            assert.match(ref, /^(?:#[\w.-]+|data:image\/png;base64,[\s\w+/=]+)$/i);
        }
    }
});

test('Sidebar style keeps the original logo and does not alter motion CSS or global themes', () => {
    const sidebar = html.split('<aside class="sidebar">')[1].split('</aside>')[0];
    assert.match(sidebar, /<img src="favicon\.png\?v=[^"]+" alt="Logo AC Edunity"/);
    assert.equal((sidebar.match(/<span class="nav-icon sidebar-icon\b/g) || []).length, 13);
    assert.match(html, /href="student-motion\.css\?v=20261212-student-motion-v2"/);
    const css = read('student-sidebar.css');
    assert.doesNotMatch(css, /#landing-page|#login-page|#register-page|linear-gradient|filter:/);
    assert.match(css, /background: var\(--sidebar-symbol-bg\) !important/);
    assert.match(css, /stroke: currentColor !important/);
});
