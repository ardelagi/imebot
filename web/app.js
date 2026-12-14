// web/app.js
const path    = require('path');
const crypto  = require('crypto');
const express = require('express');
const views   = require('./views');
const { createDiscord } = require('./discord');

const SESSION_MS    = 8 * 60 * 60 * 1000;
const ROLE_CACHE_MS = 30 * 1000; // hanya untuk halaman baca; simpan/hapus selalu cek ulang

const randomId = () => crypto.randomBytes(32).toString('hex');

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}

function createApp({ repo, baseUrl, prefix, fetch, ...discordOptions }) {
  const app      = express();
  const sessions = new Map(); // hilang saat restart, admin cukup login ulang
  const discord  = createDiscord({ ...discordOptions, fetch, redirectUri: `${baseUrl}/callback` });
  const cookie   = { httpOnly: true, sameSite: 'lax', secure: baseUrl.startsWith('https://'), path: '/' };

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': 'no-store',
    });
    next();
  });
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  // ========================= LOGIN =========================

  app.get('/login', (req, res) => {
    const state = randomId();
    res.cookie('oauth_state', state, { ...cookie, maxAge: 10 * 60 * 1000 });
    res.redirect(discord.authorizeUrl(state));
  });

  app.get('/callback', async (req, res) => {
    const { code, state } = req.query;
    const expected = readCookie(req, 'oauth_state');
    res.clearCookie('oauth_state', cookie);

    if (typeof code !== 'string' || !expected || state !== expected) {
      return res.status(400).send(views.login('Sesi login tidak valid atau dibatalkan. Coba lagi.'));
    }

    const user = await discord.fetchUser(code);
    if (!await discord.isAdmin(user.id)) {
      console.log(`[WEB] Login ditolak: ${user.username} (${user.id})`);
      return res.status(403).send(views.login('Akun ini tidak punya role admin.'));
    }

    for (const [id, session] of sessions) {
      if (session.expires < Date.now()) sessions.delete(id);
    }
    const sid = randomId();
    sessions.set(sid, {
      userId: user.id,
      username: user.username,
      csrf: randomId(),
      expires: Date.now() + SESSION_MS,
      checkedAt: Date.now(),
    });
    res.cookie('sid', sid, { ...cookie, maxAge: SESSION_MS });
    console.log(`[WEB] Login: ${user.username} (${user.id})`);
    res.redirect('/');
  });

  // ========================= PROTEKSI =========================

  app.use(async (req, res, next) => {
    const sid     = readCookie(req, 'sid');
    const session = sid && sessions.get(sid);
    if (!session || session.expires < Date.now()) {
      sessions.delete(sid);
      if (req.method === 'GET') return res.send(views.login());
      return res.status(401).send(views.login('Sesi berakhir. Login lagi.'));
    }

    const writing = req.method !== 'GET';
    if (writing && req.body?._csrf !== session.csrf) {
      return res.status(403).send(views.login('Token formulir tidak valid. Muat ulang halaman.'));
    }

    if (writing || Date.now() - session.checkedAt > ROLE_CACHE_MS) {
      if (!await discord.isAdmin(session.userId)) {
        sessions.delete(sid);
        res.clearCookie('sid', cookie);
        return res.status(403).send(views.login('Akses dicabut: role admin tidak ditemukan.'));
      }
      session.checkedAt = Date.now();
    }

    req.session = session;
    req.sid = sid;
    next();
  });

  app.post('/logout', (req, res) => {
    sessions.delete(req.sid);
    res.clearCookie('sid', cookie);
    res.redirect('/');
  });

  // ========================= CRUD =========================

  const page = (req, extra) => ({ user: req.session.username, csrf: req.session.csrf, prefix, ...extra });

  app.get('/', (req, res) => {
    const notice = { saved: 'Command disimpan.', deleted: 'Command dihapus.' }[req.query.ok];
    res.send(views.list(page(req, { commands: repo.getAll(), notice })));
  });

  app.get('/new', (req, res) => {
    res.send(views.form(page(req, { command: { name: '', description: '', response: '' }, isNew: true })));
  });

  app.get('/edit/:name', (req, res) => {
    const command = repo.get(req.params.name);
    if (!command || repo.RESERVED.has(req.params.name)) return res.redirect('/');
    res.send(views.form(page(req, {
      command: { name: req.params.name, ...command },
      usage: repo.autoReplyUsage(req.params.name),
    })));
  });

  // Simpan; kalau ditolak, form dikembalikan dengan isian yang belum hilang.
  function save(req, res, isNew) {
    const { name = req.params.name, description = '', response = '' } = req.body;
    try {
      if (isNew) repo.create(name, { description, response }, req.session.username);
      else repo.update(name, { description, response }, req.session.username);
    } catch (err) {
      if (!(err instanceof repo.CommandError)) throw err;
      return res.status(400).send(views.form(page(req, {
        command: { name, description, response },
        isNew,
        error: err.message,
      })));
    }
    console.log(`[WEB] ${req.session.username} ${isNew ? 'menambah' : 'mengubah'} command "${name}"`);
    res.redirect('/?ok=saved');
  }

  app.post('/new', (req, res) => save(req, res, true));
  app.post('/edit/:name', (req, res) => save(req, res, false));

  app.post('/delete/:name', (req, res) => {
    try {
      repo.remove(req.params.name);
    } catch (err) {
      if (!(err instanceof repo.CommandError)) throw err;
      return res.status(400).send(views.list(page(req, { commands: repo.getAll(), error: err.message })));
    }
    console.log(`[WEB] ${req.session.username} menghapus command "${req.params.name}"`);
    res.redirect('/?ok=deleted');
  });

  app.use((err, req, res, next) => {
    console.error('[WEB ERROR]', err.message);
    res.status(500).send(views.login('Terjadi kesalahan di server. Coba lagi.'));
  });

  return app;
}

module.exports = { createApp };
