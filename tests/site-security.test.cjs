const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');

const read = path => readFileSync(join(__dirname, '..', path), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const config = read('.htaccess');
const policy = config.match(/Header always set Content-Security-Policy "([^"]+)"/)[1];
const directives = Object.fromEntries(policy.split(';').map(part => {
    const [directive, ...values] = part.trim().split(/\s+/);
    return [directive, values];
}));

test('Default browser security headers and canonical origin use a small, explicit scope', () => {
    assert.match(config, /Header always set Strict-Transport-Security "max-age=86400"/);
    assert.match(config, /Header always set X-Content-Type-Options "nosniff"/);
    assert.match(config, /Header always set X-Frame-Options "DENY"/);
    assert.match(config, /RewriteCond %\{HTTP_HOST\} \^www\\\.edunity\\\.me/);
    assert.match(config, /RewriteRule \^ https:\/\/edunity\.me%\{REQUEST_URI\} \[R=301,L,NE\]/);
    assert.match(config, /supabase\|tests\|tools\|node_modules/);
    assert.match(config, /well-known/);
    for (const option of ['base-uri', 'object-src', 'frame-ancestors', 'form-action']) {
        assert.deepEqual(directives[option], ["'none'"]);
    }
});

test('Policy pins an exact script allowlist, theme hash and both external libraries', () => {
    const theme = html.match(/<script id="theme-preload">([\s\S]*?)<\/script>/)[1];
    assert.ok(directives['script-src'].includes(`'sha256-${createHash('sha256').update(theme).digest('base64')}'`));
    const auth = html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/[^"]+)" integrity="(sha384-[\w+/=]+)" crossorigin="anonymous"><\/script>/);
    const map = read('goals-projects.js').match(/script\.src='(https:\/\/cdn\.jsdelivr\.net\/[^']+)';script\.integrity='(sha384-[\w+/=]+)';script\.crossOrigin='anonymous';/);
    assert.ok(auth && map);
    for (const script of [auth, map]) assert.ok(directives['script-src'].includes(script[1]));
    assert.equal(directives['script-src'].length, 4);
    assert.doesNotMatch(directives['script-src'].join(' '), /unsafe|\*/);
    assert.deepEqual(directives['script-src-attr'], ["'unsafe-inline'"]);
    assert.match(html, /<form id="login-form" method="post">/);
    assert.match(html, /<form id="register-form" method="post"/);
});

test('Public privacy notice stays in the landing footer; landing headings never skip a level', () => {
    const landing = html.split('<!-- LANDING PAGE -->')[1].split('<!-- LOGIN PAGE -->')[0];
    const headings = [...landing.matchAll(/<h([1-6])\b/g)].map(match => Number(match[1]));
    assert.equal(headings[0], 1);
    assert.equal(headings.filter(h => h === 1).length, 1);
    assert.ok(headings.every((heading, i) => i === 0 || heading <= headings[i - 1] + 1));
    assert.equal((landing.match(/href="privacidad\.html"/g) || []).length, 1);
    assert.match(landing, /<footer class="landing-footer reveal">\s*<p>&copy;[^<]*<\/p>\s*<p class="privacy-link landing-privacy-link"><a href="privacidad.html">Política de privacidad<\/a>/);
    const registration = html.split('<!-- REGISTER PAGE -->')[1].split('<!-- MAIN APP -->')[0];
    assert.doesNotMatch(registration, /register-privacy-notice|href="privacidad\.html"/);
    assert.match(registration, /<form id="register-form" method="post" novalidate>/);
    const privacy = read('privacidad.html');
    assert.match(privacy, /<link rel="canonical" href="https:\/\/edunity\.me\/privacidad\.html">/);
    assert.match(privacy, /<header class="privacy-document-header">\s*<img class="privacy-document-logo"[^>]+alt="Logo de AC Edunity"/);
    assert.match(privacy, /<h1>Política de privacidad<\/h1>/);
    assert.doesNotMatch(privacy, /mailto:|@gmail\.com|privacidad@edunity\.me/);
    assert.match(read('sitemap.xml'), /<loc>https:\/\/edunity\.me\/privacidad\.html<\/loc>/);
});
