// web/app.js
const path    = require('path');
const crypto  = require('crypto');
const express = require('express');
const views   = require('./views');
const { findRule } = require('../src/features/faq/match');
const { createDiscord } = require('./discord');

const NOTICES = {
  saved: 'Command disimpan.',
  deleted: 'Command dihapus. Bisa dipulihkan lewat Riwayat.',
  restored: 'Versi lama dipulihkan.',
  rule: 'Aturan auto reply disimpan.',
  ruledeleted: 'Aturan auto reply dihapus.',
  schedule: 'Jadwal disimpan.',
  scheduledeleted: 'Jadwal dihapus.',
  automod: 'Pengaturan automod disimpan.',
  antiscam: 'Pengaturan antiscam disimpan.',
  sent: 'Pengumuman terkirim ke channel pengumuman.',
  msgsaved: 'Pesan disimpan. Bot menerapkannya dalam beberapa detik.',
  msgdeleted: 'Pesan akan dihapus dari Discord dalam beberapa detik. Bisa dipulihkan lewat Riwayat.',
  msgapplied: 'Permintaan terkirim. Bot menerapkannya dalam beberapa detik.',
  msgrestored: 'Versi lama dipulihkan. Bot menerapkannya dalam beberapa detik.',
};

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

function createApp({ repo, rules, schedules, announcements, automod, spawn, antiscam, announceChannelId, baseUrl, prefix, fetch, ...discordOptions }) {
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
    const notice = NOTICES[req.query.ok];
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
      repo.remove(req.params.name, req.session.username);
    } catch (err) {
      if (!(err instanceof repo.CommandError)) throw err;
      return res.status(400).send(views.list(page(req, { commands: repo.getAll(), error: err.message })));
    }
    console.log(`[WEB] ${req.session.username} menghapus command "${req.params.name}"`);
    res.redirect('/?ok=deleted');
  });

  // ========================= RIWAYAT =========================

  const historyPage = (req, extra) => {
    const filter = typeof req.query.name === 'string' ? req.query.name : '';
    return views.history(page(req, { entries: repo.history(filter), filter, ...extra }));
  };

  app.get('/history', (req, res) => res.send(historyPage(req, { notice: NOTICES[req.query.ok] })));

  app.post('/restore/:id', (req, res) => {
    let name;
    try {
      name = repo.restore(Number(req.params.id), req.session.username);
    } catch (err) {
      if (!(err instanceof repo.CommandError)) throw err;
      return res.status(400).send(historyPage(req, { error: err.message }));
    }
    console.log(`[WEB] ${req.session.username} memulihkan command "${name}"`);
    res.redirect('/history?ok=restored');
  });

  // ========================= AUTO REPLY =========================

  app.get('/autoreply', async (req, res) => {
    const text    = typeof req.query.q === 'string' ? req.query.q.slice(0, 2000) : '';
    const channel = typeof req.query.channel === 'string' ? req.query.channel : '';
    const all     = rules.getAll();
    const test    = text ? { found: findRule(all, text, channel) } : null;
    res.send(views.rules(page(req, {
      rules: all, names: await discord.channelNames(), text, channel, test,
      notice: NOTICES[req.query.ok],
    })));
  });

  const usableCommands = () => Object.entries(repo.getAll())
    .filter(([, cmd]) => cmd.response)
    .map(([name]) => name);

  const ruleForm = (req, extra) => views.ruleForm(page(req, { commands: usableCommands(), ...extra }));

  app.get('/autoreply/new', (req, res) => {
    res.send(ruleForm(req, { rule: { command: '', channels: '', keywords: '', cooldown: 30 }, action: '/autoreply/new' }));
  });

  app.get('/autoreply/edit/:id', (req, res) => {
    const rule = rules.get(Number(req.params.id));
    if (!rule) return res.redirect('/autoreply');
    res.send(ruleForm(req, {
      action: `/autoreply/edit/${rule.id}`,
      rule: {
        command: rule.command,
        channels: rule.channels.join('\n'),
        keywords: rule.keywords.join('\n'),
        cooldown: Math.round(rule.cooldown / 1000),
      },
    }));
  });

  function saveRule(req, res, write) {
    const { command = '', channels = '', keywords = '', cooldown = '' } = req.body;
    const rule = { command, channels, keywords, cooldown };
    try {
      write(rule);
    } catch (err) {
      if (!(err instanceof repo.CommandError)) throw err;
      return res.status(400).send(ruleForm(req, { rule, action: req.path, error: err.message }));
    }
    console.log(`[WEB] ${req.session.username} menyimpan auto reply "${command}"`);
    res.redirect('/autoreply?ok=rule');
  }

  app.post('/autoreply/new', (req, res) => saveRule(req, res, (rule) => rules.create(rule)));
  app.post('/autoreply/edit/:id', (req, res) => saveRule(req, res, (rule) => rules.update(Number(req.params.id), rule)));

  app.post('/autoreply/delete/:id', (req, res) => {
    rules.remove(Number(req.params.id));
    console.log(`[WEB] ${req.session.username} menghapus aturan auto reply #${Number(req.params.id)}`);
    res.redirect('/autoreply?ok=ruledeleted');
  });

  // ========================= JADWAL PENGUMUMAN =========================

  const guildId = discordOptions.guildId;
  const ownSchedule = (id) => {
    const schedule = schedules.getSchedule(Number(id));
    return schedule?.guild_id === guildId ? schedule : null;
  };

  const schedulePage = (req, extra) => views.schedules(page(req, {
    schedules: schedules.getSchedules(guildId).map((s) => ({
      ...s,
      preview: (s.type === 'maintenance' ? announcements.buildMaintenanceMessage : announcements.buildRestartMessage)(s)
        .replace(/<:\w+:\d+>/g, '•'),
    })),
    form: { type: 'maintenance', hour: '', minute: '0', label: '', estimasi: '' },
    ...extra,
  }));

  app.get('/schedules', (req, res) => res.send(schedulePage(req, { notice: NOTICES[req.query.ok] })));

  app.post('/schedules', (req, res) => {
    try {
      const created = schedules.createSchedule(guildId, req.body);
      console.log(`[WEB] ${req.session.username} menambah jadwal #${created.id}`);
    } catch (err) {
      if (!(err instanceof schedules.ScheduleError)) throw err;
      return res.status(400).send(schedulePage(req, { form: req.body, error: err.message }));
    }
    res.redirect('/schedules?ok=schedule');
  });

  app.post('/schedules/:id/toggle', (req, res) => {
    const schedule = ownSchedule(req.params.id);
    if (schedule) {
      schedules.setScheduleActive(schedule.id, schedule.active !== 1);
      console.log(`[WEB] ${req.session.username} ${schedule.active !== 1 ? 'mengaktifkan' : 'menonaktifkan'} jadwal #${schedule.id}`);
    }
    res.redirect('/schedules?ok=schedule');
  });

  app.post('/schedules/:id/delete', (req, res) => {
    const schedule = ownSchedule(req.params.id);
    if (schedule) {
      schedules.deleteSchedule(schedule.id);
      console.log(`[WEB] ${req.session.username} menghapus jadwal #${schedule.id}`);
    }
    res.redirect('/schedules?ok=scheduledeleted');
  });

  // ========================= AUTOMOD =========================

  const automodPage = async (req, extra) => {
    const [channelNames, roleNames] = await Promise.all([discord.channelNames(), discord.roleNames()]);
    return views.automod(page(req, { channelNames, roleNames, ...extra }));
  };

  const formValues = (config) => ({
    ...config,
    channels: config.channels.join('\n'),
    excludedRoles: config.excludedRoles.join('\n'),
  });

  app.get('/automod', async (req, res) => {
    res.send(await automodPage(req, { config: formValues(automod.get()), notice: NOTICES[req.query.ok] }));
  });

  app.post('/automod', async (req, res) => {
    try {
      automod.save(req.body);
    } catch (err) {
      if (!(err instanceof automod.AutomodError)) throw err;
      return res.status(400).send(await automodPage(req, { config: req.body, error: err.message }));
    }
    console.log(`[WEB] ${req.session.username} mengubah pengaturan automod`);
    res.redirect('/automod?ok=automod');
  });

  // ========================= ANTISCAM =========================

  const homeGuild = discordOptions.guildId;

  const antiscamPage = async (req, serverId, config, extra) => {
    const [guilds, channelNames, roleNames, logNames] = await Promise.all([
      discord.guildNames(), discord.channelNames(serverId), discord.roleNames(serverId), discord.channelNames(homeGuild),
    ]);
    return views.antiscam(page(req, {
      config, guilds, serverId, isCentral: serverId === homeGuild, channelNames, roleNames, logNames, ...extra,
    }));
  };

  // Hanya server yang benar-benar dimasuki bot; selain itu jatuh ke server pusat.
  const pickServer = async (id) => (id !== homeGuild && Object.hasOwn(await discord.guildNames(), String(id)) ? String(id) : homeGuild);

  app.get('/antiscam', async (req, res) => {
    const serverId = await pickServer(req.query.server);
    const config = antiscam.get(serverId);
    res.send(await antiscamPage(req, serverId, {
      ...config,
      excludedRoles: config.excludedRoles.join('\n'),
      ignoredChannels: config.ignoredChannels.join('\n'),
      allowedDomains: config.allowedDomains.join('\n'),
    }, { notice: NOTICES[req.query.ok] }));
  });

  app.post('/antiscam', async (req, res) => {
    const serverId = await pickServer(req.body.server);
    const fail = async (error) => res.status(400).send(await antiscamPage(req, serverId, req.body, { error }));

    if (serverId !== req.body.server) return fail('Server tidak ditemukan. Pilih ulang dari daftar.');
    const logChannelId = String(req.body.logChannelId ?? '').trim();
    if (serverId === homeGuild && logChannelId) {
      const channels = await discord.channelNames(homeGuild);
      if (Object.keys(channels).length && !channels[logChannelId]) return fail('Channel log harus ada di server pusat.');
    }

    try {
      antiscam.save(req.body, serverId);
    } catch (err) {
      if (!(err instanceof antiscam.AntiscamError)) throw err;
      return fail(err.message);
    }
    console.log(`[WEB] ${req.session.username} mengubah pengaturan antiscam server ${serverId}`);
    res.redirect(`/antiscam?server=${serverId}&ok=antiscam`);
  });

  // ========================= PESAN AUTO-SPAWN =========================

  const spawnRows = () => spawn.list().filter((e) => !e.deleted).map((e) => ({
    ...e,
    status: spawn.status(e),
    messageId: spawn.messageId(e.key),
    pendingLinks: spawn.pendingLinks(e),
    preview: ((e.data.sections ?? []).map((s) => s.text ?? '').find(Boolean) ?? '(hanya gambar)').replace(/\s+/g, ' ').slice(0, 80),
  }));

  const messagesPage = async (req, extra) =>
    views.messages(page(req, { entries: spawnRows(), guildId: discordOptions.guildId, channelNames: await discord.channelNames(), ...extra }));

  app.get('/messages', async (req, res) => res.send(await messagesPage(req, { notice: NOTICES[req.query.ok] })));

  const formPage = async (req, entry, isNew, extra) => views.messageForm(page(req, {
    entry, isNew, groups: spawn.groups(), channelNames: await discord.channelNames(), ...extra,
  }));

  app.get('/messages/new', async (req, res) => {
    const group = typeof req.query.group === 'string' ? req.query.group : '';
    res.send(await formPage(req, { key: '', group, channel: '', sections: spawn.toForm([{ text: '' }]) }, true));
  });

  app.get('/messages/edit/:key', async (req, res) => {
    const entry = spawn.get(req.params.key);
    if (!entry || entry.deleted) return res.redirect('/messages');
    res.send(await formPage(req, { key: entry.key, group: entry.group, channel: entry.channel, sections: spawn.toForm(entry.data.sections) }, false));
  });

  async function saveMessage(req, res, isNew) {
    const key = isNew ? String(req.body.key ?? '').trim() : req.params.key;
    const group = String(req.body.group ?? '').trim();
    const channel = String(req.body.channel ?? '').trim();
    const raw = spawn.rawSections(req.body);
    try {
      const sections = spawn.buildSections(raw);
      if (isNew) spawn.create(key, { group, channel, sections }, req.session.username);
      else spawn.update(key, { group, channel, sections }, req.session.username);
    } catch (err) {
      if (!(err instanceof spawn.SpawnError)) throw err;
      return res.status(400).send(await formPage(req, { key, group, channel, sections: raw.length ? raw : spawn.toForm([{ text: '' }]) }, isNew, { error: err.message }));
    }
    console.log(`[WEB] ${req.session.username} ${isNew ? 'menambah' : 'mengubah'} pesan "${key}"`);
    res.redirect('/messages?ok=msgsaved');
  }

  app.post('/messages/new', (req, res) => saveMessage(req, res, true));
  app.post('/messages/edit/:key', (req, res) => saveMessage(req, res, false));

  app.post('/messages/delete/:key', async (req, res) => {
    try {
      spawn.remove(req.params.key, req.session.username);
    } catch (err) {
      if (!(err instanceof spawn.SpawnError)) throw err;
      return res.status(400).send(await messagesPage(req, { error: err.message }));
    }
    console.log(`[WEB] ${req.session.username} menghapus pesan "${req.params.key}"`);
    res.redirect('/messages?ok=msgdeleted');
  });

  app.post('/messages/apply-all', (req, res) => {
    spawn.requestApplyAll();
    console.log(`[WEB] ${req.session.username} menerapkan ulang semua pesan`);
    res.redirect('/messages?ok=msgapplied');
  });

  app.post('/messages/apply/:key', (req, res) => {
    spawn.requestApply(req.params.key);
    console.log(`[WEB] ${req.session.username} menerapkan ulang pesan "${req.params.key}"`);
    res.redirect('/messages?ok=msgapplied');
  });

  const messageHistoryPage = (req, extra) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    return views.messageHistory(page(req, { entries: spawn.history(key), key, ...extra }));
  };

  app.get('/messages/history', (req, res) => res.send(messageHistoryPage(req)));

  app.post('/messages/restore/:id', (req, res) => {
    let key;
    try {
      key = spawn.restore(Number(req.params.id), req.session.username);
    } catch (err) {
      if (!(err instanceof spawn.SpawnError)) throw err;
      return res.status(400).send(messageHistoryPage(req, { error: err.message }));
    }
    console.log(`[WEB] ${req.session.username} memulihkan pesan "${key}"`);
    res.redirect('/messages?ok=msgrestored');
  });

  // ========================= KIRIM PENGUMUMAN =========================

  const SEND_COOLDOWN_MS = 10 * 1000; // cegah klik ganda: pesannya memakai @everyone
  const lastSent = new Map();

  const wibClock = () => {
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return `${String(now.getUTCHours()).padStart(2, '0')}.${String(now.getUTCMinutes()).padStart(2, '0')} WIB`;
  };

  const announcePage = (req, input, extra) => {
    const type = Object.hasOwn(announcements.KINDS, input.type) ? input.type : 'maintenance';
    const defaults = { label: wibClock(), estimasi: announcements.KINDS[type].estimasi ?? '' };
    const form = { type, label: input.label ?? defaults.label, estimasi: input.estimasi ?? defaults.estimasi };

    let preview = null;
    try { preview = announcements.compose(type, form).content.replace(/<:\w+:\d+>/g, '•'); } catch { /* error tampil di form */ }
    return views.announce(page(req, { form, kinds: announcements.KINDS, preview, ...extra }));
  };

  app.get('/announce', (req, res) => {
    const { type, label, estimasi } = req.query;
    res.send(announcePage(req, { type, label, estimasi }, { notice: NOTICES[req.query.ok] }));
  });

  app.post('/announce', async (req, res) => {
    const input = { type: req.body.type, label: req.body.label, estimasi: req.body.estimasi };
    const fail = (status, error) => res.status(status).send(announcePage(req, input, { error }));

    if (!announceChannelId) return fail(500, 'Channel pengumuman belum diatur di config.json (announcement.maintenanceChannelId).');

    let message;
    try {
      message = announcements.compose(input.type, input);
    } catch (err) {
      if (!(err instanceof announcements.AnnouncementError)) throw err;
      return fail(400, err.message);
    }

    if (Date.now() - (lastSent.get(input.type) ?? 0) < SEND_COOLDOWN_MS) {
      return fail(429, 'Pengumuman jenis ini baru saja dikirim. Tunggu beberapa detik.');
    }
    lastSent.set(input.type, Date.now());

    try {
      await discord.sendMessage(announceChannelId, message);
    } catch (err) {
      lastSent.delete(input.type);
      console.error(`[WEB] Gagal kirim pengumuman: ${err.message}`);
      return fail(502, `Gagal mengirim ke Discord (${err.status ?? 'tanpa respons'}). Cek izin bot di channel pengumuman.`);
    }

    console.log(`[WEB] ${req.session.username} mengirim pengumuman ${message.name}`);
    res.redirect('/announce?ok=sent');
  });

  app.use((err, req, res, next) => {
    console.error('[WEB ERROR]', err.message);
    res.status(500).send(views.login('Terjadi kesalahan di server. Coba lagi.'));
  });

  return app;
}

module.exports = { createApp };
