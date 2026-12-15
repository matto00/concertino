'use strict';
// CON-261: shapes of the redactor that matter in real leaks. Every value here
// is invented, and token shapes are assembled at run time from pieces so no
// literal in this file looks like a credential.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const { redact } = require(path.join(__dirname, '..', 'core', 'scripts', 'redact-secrets.cjs'));
const rep = (n, c) => c.repeat(n);
const out = (s) => redact(s).text;

test('a URL with a port in compact JSON is not widened over the next string with an @', () => {
  const docs = [
    '{"url":"http://localhost:8080","email":"a@b.example"}',
    '{"url":"http://localhost:8080","list":["x","y@z"]}',
    '{"dep":"http://localhost:3000","pkg":"@scope/name"}',
    '| link | http://localhost:8080 | me@host.example |',
    'see `http://localhost:8080` and `a@b`',
  ];
  for (const d of docs) {
    const r = redact(d);
    assert.equal(r.text, d, d);
    assert.equal(r.count, 0, d);
  }
  assert.doesNotThrow(() => JSON.parse(out(docs[0])));
});
test('a real URL password is still masked, and so is one with an empty user', () => {
  assert.equal(out('postgres://app:hunter2invented@db.local:5432/x'), 'postgres://app:[REDACTED:url-password]@db.local:5432/x');
  assert.equal(out('redis://:hunter2invented@cache.local:6379'), 'redis://:[REDACTED:url-password]@cache.local:6379');
  assert.equal(out('{"u":"postgres://app:hunter2invented@db.local/x","v":1}'), '{"u":"postgres://app:[REDACTED:url-password]@db.local/x","v":1}');
});
test('assignments after a grep -n prefix, a quote, a backtick or a markdown marker are masked', () => {
  const cases = [
    ['12:DB_PASSWORD=invented-pass-1', '12:DB_PASSWORD=[REDACTED:secret-assignment]'],
    ['backend/.env.x:3:API_TOKEN=invented-token-1', 'backend/.env.x:3:API_TOKEN=[REDACTED:secret-assignment]'],
    ['> DB_PASSWORD=invented-pass-1', '> DB_PASSWORD=[REDACTED:secret-assignment]'],
    ['`DB_PASSWORD=invented-pass-1` is set', '`DB_PASSWORD=[REDACTED:secret-assignment]` is set'],
    ['"DB_PASSWORD=invented-pass-1" here', '"DB_PASSWORD=[REDACTED:secret-assignment]" here'],
    ['AWS_SECRET_ACCESS_KEY=invented-secret-1', 'AWS_SECRET_ACCESS_KEY=[REDACTED:secret-assignment]'],
  ];
  for (const [i, o] of cases) assert.equal(out(i), o, i);
});
test('assignments of names that are not secret names, and short or placeholder values, are kept', () => {
  for (const s of ['PLAIN_NAME=visible-value-1', 'SHORT_SECRET=abc', 'X_SECRET=$FROM_ENV', 'Y_TOKEN=<your-token>', 'Z_API_KEY={{x}}', 'my_db_password=invented-pass-1']) {
    assert.equal(out(s), s, s);
  }
});
test('the NAME -> value form that sbt prints is masked, and its neighbours are kept', () => {
  const line = '[info] Map(PATH -> /usr/bin, DB_PASSWORD -> invented-pass-1, HOME -> /home/x)';
  assert.equal(out(line), '[info] Map(PATH -> /usr/bin, DB_PASSWORD -> [REDACTED:secret-assignment], HOME -> /home/x)');
  assert.equal(out('API_TOKEN -> invented-token-1'), 'API_TOKEN -> [REDACTED:secret-assignment]');
});
test('a private key block cut off before its END line is masked: its BEGIN line and the key data after it', () => {
  const t = 'before\n-----BEGIN ' + 'RSA PRIVATE KEY-----\nMIIinventedinventedinvented0123\nMoreInventedMoreInvented99==\nafter\n';
  const r = out(t);
  assert.equal(r, 'before\n[REDACTED:private-key]\nafter\n');
  const whole = 'a\n-----BEGIN ' + 'PRIVATE KEY-----\nxx\n-----END ' + 'PRIVATE KEY-----\nb\n';
  assert.equal(out(whole), 'a\n[REDACTED:private-key]\nb\n');
});
test('the OpenAI shape needs a digit or an upper-case letter, so a long slug is kept', () => {
  assert.equal(out('see reports/sk-' + 'some-long-hyphenated-report-slug-here'), 'see reports/sk-some-long-hyphenated-report-slug-here');
  assert.equal(out('k sk-' + 'proj-' + rep(8, 'aB3') + 'xyzxyz'), 'k [REDACTED:openai-key]');
});
test('a hostile line does not take long', () => {
  const t0 = Date.now();
  redact('A'.repeat(200000) + '=' + 'x'.repeat(200000) + '\n' + 'http://' + 'a:'.repeat(50000) + 'b\n');
  assert.ok(Date.now() - t0 < 2000, 'took ' + (Date.now() - t0) + ' ms');
});

// ---------- review round 3 (evaluation-2): the masks must not eat JSON or prose ----------
const INVENTED = 'inventedpw1';
const PRIVATE_BEGIN = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
const SAMPLES = [
  'export DB_PASSWORD=' + INVENTED + ' && run',
  '12:DB_PASSWORD=' + INVENTED + '\n13:X=1',
  'said "DB_PASSWORD=' + INVENTED + '" ok',
  'said `DB_PASSWORD=' + INVENTED + '` ok',
  'renames OLD_TOKEN -> NEW_TOKEN',
  'Map(A -> 1, DB_PASSWORD -> ' + INVENTED + ', B -> 2)',
  'run DB_PASSWORD=' + INVENTED + '; next',
  'x(DB_PASSWORD=' + INVENTED + ') y',
  'postgres://app:' + INVENTED + '@db.local:5432/x and me@host.example',
  PRIVATE_BEGIN + '\nMIIinventedinventedinvented0123\nabcdefabcdefabcdefabcdef==\n',
  'only mentions ' + PRIVATE_BEGIN + ' here and carries on',
];
test('property: a sample inside JSON.stringify({a, b}) still parses, b is intact and no invented value remains', () => {
  for (const sample of SAMPLES) {
    const doc = JSON.stringify({ a: sample, b: 'keep' });
    const r = redact(doc).text;
    let parsed;
    assert.doesNotThrow(() => { parsed = JSON.parse(r); }, sample + ' -> ' + r);
    assert.equal(parsed.b, 'keep', sample);
    assert.ok(!r.includes(INVENTED), 'a value remains: ' + sample);
    assert.ok(!r.includes('MIIinvented'), 'key data remains: ' + sample);
  }
});
test('property: a sample in a markdown table row keeps its later cells', () => {
  for (const sample of SAMPLES.filter((s) => !s.includes('\n'))) {
    const row = '| ' + sample + ' | PASS | evidence |';
    const r = redact(row).text;
    assert.ok(r.endsWith(' | PASS | evidence |'), sample + ' -> ' + r);
    assert.ok(!r.includes(INVENTED), sample);
  }
});
test('prose and code keep their text after a value or an arrow', () => {
  const keep = [
    'if (API_TOKEN===undefined) throw new Error("x")',
    'if (API_TOKEN == undefined) go()',
    'The API_TOKEN -> config mapping is described in docs/x.md and more words follow',
    '| X_TOKEN=abcdefgh1 | PASS | evidence |',
  ];
  assert.equal(out(keep[0]), keep[0]);
  assert.equal(out(keep[1]), keep[1]);
  assert.equal(out(keep[2]), keep[2]);
  assert.equal(out(keep[3]), '| X_TOKEN=[REDACTED:secret-assignment] | PASS | evidence |');
});
test('a report that mentions only the BEGIN line keeps what follows, verdict included', () => {
  const t = 'the key starts with ' + PRIVATE_BEGIN + ' and is never stored\nVerdict: PASS\nnext line of prose follows here\n';
  assert.equal(out(t), t.replace(PRIVATE_BEGIN, '[REDACTED:private-key]'));
});
test('a later assignment on the same line is still seen after a placeholder', () => {
  assert.equal(out('X_TOKEN=$A DB_PASSWORD=' + INVENTED), 'X_TOKEN=$A DB_PASSWORD=[REDACTED:secret-assignment]');
});
test('a name at the start of a line still masks to the end of the line, as D9 says', () => {
  assert.equal(out('DB_PASSWORD=has some spaces in it\nnext'), 'DB_PASSWORD=[REDACTED:secret-assignment]\nnext');
});

// Shapes tried against the cycle 3 rules that the report did not list.
test('more shapes: a bare value stops at a comma, a semicolon or a bracket, and equality tests are kept', () => {
  assert.equal(out('{"k":"API_TOKEN=' + INVENTED + '","n":1}'), '{"k":"API_TOKEN=[REDACTED:secret-assignment]","n":1}');
  assert.equal(out('env: {X_NAME: 1, API_TOKEN=' + INVENTED + '}'), 'env: {X_NAME: 1, API_TOKEN=[REDACTED:secret-assignment]}');
  assert.equal(out('config.API_TOKEN=' + INVENTED + ';'), 'config.API_TOKEN=[REDACTED:secret-assignment];');
  assert.equal(out("it's DB_PASSWORD=" + INVENTED + " and 'q'"), "it's DB_PASSWORD=[REDACTED:secret-assignment] and 'q'");
  assert.equal(out('a == b; X_TOKEN !== undefined'), 'a == b; X_TOKEN !== undefined');
  assert.equal(out('| a | DB_PASSWORD -> ' + INVENTED + ' | PASS |'), '| a | DB_PASSWORD -> [REDACTED:secret-assignment] | PASS |');
});
test('more shapes: a cut-off key block in a JSON string stops at its closing quote', () => {
  const doc = JSON.stringify({ k: PRIVATE_BEGIN + '\n' + 'A'.repeat(28) + '\n' + 'B'.repeat(24), z: 1 });
  const r = out(doc);
  assert.equal(JSON.parse(r).z, 1);
  assert.ok(!r.includes('AAAAAAAA'));
});

// ---- cycle 4: secrets inside JSON strings (evaluation-3, change request 2) ----
const ESC = String.fromCharCode(27);
// Each sample is text as a program printed it. The cases put the secret on the first,
// a middle and the last line, in the shapes the report lists.
function dump(secretLine, lines) {
  const out = [];
  for (let k = 0; k < lines; k++) out.push(k === secretLine ? 'DB_PASSWORD=' + INVENTED : 'PORT=' + (k + 1));
  return out.join('\n');
}
const MULTI = [0, 2, 4].map((k) => dump(k, 5));
const FORMS = [
  (t) => t,
  (t) => t.split('\n').join('\r\n'),
  (t) => t.split('\n').map((l) => ESC + '[32m' + l + ESC + '[0m').join('\n'),
  (t) => t.split('\n').join('\n\t'),
  (t) => t.split('\n').map((l) => '+ ' + l).join('\n'),
  (t) => t.split('\n').map((l) => l.replace('DB_PASSWORD=', 'DB_PASSWORD -> ')).join('\n'),
  (t) => t.split('\n').map((l) => l.replace('DB_PASSWORD=', 'DB_PASSWORD="') + (l.includes('DB_PASSWORD') ? '"' : '')).join('\n'),
  (t) => t.split('\n').map((l) => 'export ' + l.replace('DB_PASSWORD=', 'DB_PASSWORD="') + (l.includes('DB_PASSWORD') ? '"' : '')).join('\n'),
];
test('cycle 4: the secret on the first, a middle or the last line, singly and doubly JSON encoded, parses at both levels and leaves no value', () => {
  for (const base of MULTI) {
    for (const form of FORMS) {
      const text = form(base);
      const once = JSON.stringify({ stdout: text, ok: 'keep' });
      const twice = JSON.stringify({ line: once, ok: 'keep' });
      for (const [doc, levels] of [[once, 1], [twice, 2]]) {
        const r = redact(doc).text;
        assert.ok(!r.includes(INVENTED), 'a value remains (' + levels + '): ' + JSON.stringify(text));
        let p;
        assert.doesNotThrow(() => { p = JSON.parse(r); }, 'level 1 does not parse: ' + JSON.stringify(text) + ' -> ' + r);
        if (levels === 2) {
          assert.equal(p.ok, 'keep');
          assert.doesNotThrow(() => { p = JSON.parse(p.line); }, 'level 2 does not parse: ' + JSON.stringify(text) + ' -> ' + r);
        }
        assert.equal(p.ok, 'keep');
        assert.ok(p.stdout.split(/\r?\n/).length >= 1);
      }
    }
  }
});
test('cycle 4: a quoted value in a JSON string is masked, with and without a line before it and export', () => {
  for (const sample of [
    'DB_PASSWORD="' + INVENTED + '"',
    'PORT=1\nDB_PASSWORD="' + INVENTED + '"',
    'PORT=1\nexport DB_PASSWORD="' + INVENTED + '"\nX=1',
    "PORT=1\nexport DB_PASSWORD='" + INVENTED + "'\nX=1",
  ]) {
    const r = redact(JSON.stringify({ a: sample, b: 'keep' })).text;
    assert.ok(!r.includes(INVENTED), JSON.stringify(sample) + ' -> ' + r);
    assert.equal(JSON.parse(r).b, 'keep');
  }
});
test('cycle 4: a name after a JSON escape or a colour code is masked', () => {
  for (const pre of ['\n', '\t', '\r', ESC + '[32m', ESC + '[1;31m']) {
    const r = redact(JSON.stringify('x' + pre + 'DB_PASSWORD=' + INVENTED + ' y')).text;
    assert.ok(!r.includes(INVENTED), JSON.stringify(pre));
    JSON.parse(r);
  }
});
test('cycle 4: the arrow form after an escape is masked', () => {
  const r = redact(JSON.stringify('Map(A -> 1)\nDB_PASSWORD -> ' + INVENTED + '\nB -> 2')).text;
  assert.ok(!r.includes(INVENTED), r);
  JSON.parse(r);
});
test('cycle 4: a run of backslashes before a closing quote is stepped back over whole', () => {
  const inner = JSON.stringify('DB_PASSWORD="' + INVENTED + '"');
  const doc = JSON.stringify({ a: JSON.stringify({ b: inner }), c: 'keep' });
  const r = redact(doc).text;
  assert.ok(!r.includes(INVENTED), r);
  const p = JSON.parse(r);
  assert.equal(p.c, 'keep');
  assert.doesNotThrow(() => JSON.parse(JSON.parse(p.a).b));
});
test('cycle 4: a plain letter before a name is still not a name start', () => {
  assert.equal(out('xDB_PASSWORD=' + INVENTED), 'xDB_PASSWORD=' + INVENTED);
  assert.equal(out('a\\nDB_PASSWORD=short'), 'a\\nDB_PASSWORD=short');
});
test('cycle 4 shapes: CRLF, a single-quoted value, a nested JSON object and a tab before an arrow are masked, and placeholders after an escape are kept', () => {
  const masked = [
    JSON.stringify('PORT=1\r\nAPI_TOKEN=' + INVENTED + '\r\nX=2'),
    JSON.stringify("PORT=1\nDB_PASSWORD='" + INVENTED + "'"),
    JSON.stringify(JSON.stringify({ o: 'X=1\nSECRET_KEY_TOKEN=' + INVENTED })),
    JSON.stringify('x\tAPI_TOKEN -> ' + INVENTED),
  ];
  for (const doc of masked) {
    const r = out(doc);
    assert.ok(!r.includes(INVENTED), doc);
    JSON.parse(r);
  }
  const kept = [
    JSON.stringify('PORT=1\nDB_PASSWORD=$SECRET_VALUE\nX=1'),
    JSON.stringify('the\nTOKEN_COUNT=123'),
    JSON.stringify('PORT=1\nDB_PASSWORD=""\nX=1'),
  ];
  for (const doc of kept) assert.equal(out(doc), doc);
});

// ---- final gate round 1: a name that is just the keyword ----
const BARE = ['SECRET', 'PASSWORD', 'PASSWD', 'TOKEN', 'API_KEY', 'ACCESS_KEY', 'PRIVATE_KEY', 'MASTER_KEY'];
const BARE_FORMS = [
  (n) => n + '=' + INVENTED,
  (n) => 'export ' + n + '=' + INVENTED,
  (n) => n + '="' + INVENTED + '"',
  (n) => 'PORT=1\n' + n + "='" + INVENTED + "'\nX=1",
  (n) => '| a | ' + n + '=' + INVENTED + ' | PASS |',
  (n) => 'Map(A -> 1, ' + n + ' -> ' + INVENTED + ', B -> 2)',
  (n) => '12:' + n + '=' + INVENTED,
  (n) => 'x ' + n + '=' + INVENTED + ' y',
];
test('final gate: each bare secret name is masked in plain, export, quoted, table, arrow and grep forms', () => {
  for (const n of BARE) for (const f of BARE_FORMS) {
    const text = f(n);
    assert.ok(!out(text).includes(INVENTED), text);
  }
});
test('final gate: each bare secret name is masked inside JSON text, singly and doubly encoded, and the text still parses', () => {
  for (const n of BARE) for (const f of BARE_FORMS) {
    const once = JSON.stringify({ a: f(n), b: 'keep' });
    const twice = JSON.stringify({ line: once, b: 'keep' });
    for (const doc of [once, twice]) {
      const r = out(doc);
      assert.ok(!r.includes(INVENTED), doc);
      const p = JSON.parse(r);
      assert.equal(p.b, 'keep');
    }
  }
});
test('final gate: a name at column 0, at the start and the end of the file and with no trailing newline is masked', () => {
  for (const n of BARE) {
    for (const text of [n + '=' + INVENTED, n + '=' + INVENTED + '\n', '\n' + n + '=' + INVENTED, n + '=' + INVENTED + '\r\n', 'a\r\n' + n + '=' + INVENTED, '\n\n' + n + ' -> ' + INVENTED, n + ' -> ' + INVENTED]) {
      assert.ok(!out(text).includes(INVENTED), JSON.stringify(text));
    }
  }
  assert.equal(out(''), '');
  assert.equal(out('PASSWORD='), 'PASSWORD=');
  assert.equal(out('TOKEN'), 'TOKEN');
});
test('final gate: ordinary text with a bare name stays whole', () => {
  for (const t of ['TOKEN -> next', 'the PASSWORD= field', 'SECRET=$X', 'PASSWORD == hunter2hunter', 'TOKEN=<value>', 'API_KEY={{ key }}', 'PASSWORD=short', 'the TOKEN, a SECRET and an API_KEY', 'TOKEN: abcdefghijkl', 'MASTER_KEY=[REDACTED:x]', 'PASSWORD -> NEXT_STEP']) {
    assert.equal(out(t), t);
  }
});
test('final gate: a name that carries a word but does not end in it is not masked, as the docs say', () => {
  assert.equal(out('JWT_SECRET_KEY=' + INVENTED), 'JWT_SECRET_KEY=' + INVENTED);
  assert.equal(out('SECRET_KEY_BASE=' + INVENTED), 'SECRET_KEY_BASE=' + INVENTED);
});
test('final gate: an arrow at the end of a line does not take the next line as its value', () => {
  assert.equal(out('X_TOKEN ->\nsomethinglong here'), 'X_TOKEN ->\nsomethinglong here');
  assert.equal(out('TOKEN ->\r\nsomethinglong here'), 'TOKEN ->\r\nsomethinglong here');
});
