'use strict';
// CON-295: a NODE_OPTIONS=--require preload that replaces https.request, so no test
// reaches a real tracker. It answers from the JSON file named by CON295_HTTPS_STUB,
// logs each request (never the key) to CON295_HTTPS_LOG, and exits 97 on any request
// to a host or path other than Linear's, or when no answer file is set.
const https = require('https');
const fs = require('fs');
const { EventEmitter } = require('events');

https.request = function stubbedRequest(opts, cb) {
  const req = new EventEmitter();
  let body = '';
  let onTimeout = null;
  req.setTimeout = (ms, fn) => { onTimeout = fn; };
  req.destroy = (err) => { process.nextTick(() => req.emit('error', err)); };
  req.write = (chunk) => { body += chunk; };
  req.end = () => {
    const log = process.env.CON295_HTTPS_LOG;
    const note = (o) => { if (log) fs.appendFileSync(log, JSON.stringify(o) + '\n'); };
    const stubFile = process.env.CON295_HTTPS_STUB;
    if (!stubFile || opts.hostname !== 'api.linear.app' || opts.path !== '/graphql' || opts.method !== 'POST') {
      note({ unexpected: true, host: opts.hostname, path: opts.path });
      process.stderr.write('STUB: unexpected https request\n');
      process.exit(97);
    }
    let parsed = null;
    try { parsed = JSON.parse(body); } catch (_) { /* logged as null */ }
    note({ host: opts.hostname, path: opts.path, auth: opts.headers && opts.headers.Authorization ? 'present' : 'absent', body: parsed });
    let cfg = JSON.parse(fs.readFileSync(stubFile, 'utf8'));
    // CON-336: `byId` answers each ticket id of the request on its own.
    if (cfg.byId) cfg = cfg.byId[parsed && parsed.variables && parsed.variables.id] || cfg;
    if (cfg.mode === 'error') return void process.nextTick(() => req.emit('error', new Error(cfg.message || 'connection failed')));
    if (cfg.mode === 'timeout') return void process.nextTick(() => onTimeout && onTimeout());
    const res = new EventEmitter();
    res.statusCode = cfg.status === undefined ? 200 : cfg.status;
    res.setEncoding = () => {};
    process.nextTick(() => {
      cb(res);
      res.emit('data', cfg.raw !== undefined ? cfg.raw : JSON.stringify(cfg.body));
      res.emit('end');
    });
  };
  return req;
};
