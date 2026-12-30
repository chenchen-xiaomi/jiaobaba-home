'use strict';
/** 八万 Muse 伴侣 Web 端：零依赖 Node 全栈服务。
 * 七个模块共享一份角色数据层（JSON 文件持久化），模块间联动在此统一处理。
 * Fish Audio 密钥只从环境变量 FISH_API_KEY 读取，模型固定 s3-pro-free。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
// Vercel serverless 文件系统只读（仅 /tmp 可写）：数据落 /tmp，冷启动/实例回收后回到种子。
// 本地与自托管仍用 data/db.json 持久化。DATA_FILE 可显式覆盖。
const IS_SERVERLESS = Boolean(process.env.VERCEL);
const DATA_FILE = process.env.DATA_FILE || (IS_SERVERLESS ? '/tmp/bawan-companion-db.json' : path.join(ROOT, 'data', 'db.json'));
const SEED = require('./seed.json');
const PORT = Number(process.env.PORT || 3000);
const FISH_MODEL = 's3-pro-free'; // 固定免费模型，不可配置

// ---------- 数据层 ----------
function loadDb() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(SEED, null, 2));
    }
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    // 文件不可用时内存+种子兜底，保证服务可达（改动不跨实例保留）
    return JSON.parse(JSON.stringify(SEED));
  }
}
let db = loadDb();
function save() {
  try {
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DATA_FILE);
  } catch { /* serverless 只读/并发下忽略落盘失败，内存态继续服务 */ }
}
const nextId = (arr) => arr.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1;

// ---------- 联动规则 ----------
// 衣橱「现在穿着」 <-> 角色状态 outfitId；场景 <-> 状态 sceneId；声线 <-> 角色 voiceName
function setCurrentOutfit(id) {
  db.wardrobe.forEach((o) => { o.isCurrent = o.id === id; });
  db.character.status.outfitId = id;
  touchStatus('换装');
}
function touchStatus(activity) {
  const s = db.character.status;
  s.updatedAt = new Date().toISOString();
  if (activity) s.activity = activity;
  const outfit = db.wardrobe.find((o) => o.id === s.outfitId);
  const scene = db.scenes.find((x) => x.id === s.sceneId);
  db.character.history.unshift({
    at: s.updatedAt, location: scene ? scene.name : s.location,
    mood: s.mood, activity: s.activity, outfit: outfit ? outfit.name : '',
  });
  db.character.history = db.character.history.slice(0, 50);
}
function publicState() {
  return {
    ...db,
    voice: { ...db.voice, model: FISH_MODEL, fishConfigured: Boolean(process.env.FISH_API_KEY) },
  };
}

// ---------- HTTP 工具 ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': buf.length });
  res.end(buf);
}
const ok = (res, data) => send(res, 200, { ok: true, data });
const fail = (res, code, message) => send(res, code, { ok: false, error: message });
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 2e6) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('invalid json')); } });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA 回退
    return send(res, 200, fs.readFileSync(path.join(PUBLIC, 'index.html')), MIME['.html']);
  }
  send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
}

// ---------- API 路由 ----------
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });

route('GET', '/api/health', (req, res) => ok(res, { status: 'up', modules: 7, runtime: IS_SERVERLESS ? 'vercel-serverless' : 'node', persistence: IS_SERVERLESS ? 'tmp-ephemeral' : 'file', fishConfigured: Boolean(process.env.FISH_API_KEY), fishModel: FISH_MODEL }));
route('GET', '/api/state', (req, res) => ok(res, publicState()));

// 角色面板
route('PUT', '/api/character/profile', async (req, res) => {
  const body = await readBody(req);
  const allowed = ['name', 'gender', 'age', 'birthday', 'height', 'role', 'relationship', 'callUser', 'city', 'timezone', 'personality', 'speakingStyle', 'likes', 'dislikes', 'appearance', 'defaultOutfit'];
  allowed.forEach((k) => { if (k in body) db.character[k] = body[k]; });
  save(); ok(res, db.character);
});
route('PUT', '/api/character/status', async (req, res) => {
  const body = await readBody(req);
  ['location', 'mood', 'activity', 'expression'].forEach((k) => { if (k in body) db.character.status[k] = body[k]; });
  if ('sceneId' in body) db.character.status.sceneId = body.sceneId;
  if ('outfitId' in body && body.outfitId !== db.character.status.outfitId) setCurrentOutfit(body.outfitId);
  touchStatus(body.activity); save(); ok(res, db.character.status);
});
route('PUT', '/api/character/switches', async (req, res) => {
  const body = await readBody(req);
  Object.assign(db.character.switches, body);
  save(); ok(res, db.character.switches);
});
route('POST', '/api/character/memories', async (req, res) => {
  const body = await readBody(req);
  if (!body.text) return fail(res, 400, 'text required');
  const mem = { id: nextId(db.character.memories), category: body.category || '喜好', text: body.text };
  db.character.memories.push(mem); save(); ok(res, mem);
});
route('DELETE', '/api/character/memories/:id', (req, res, p) => {
  db.character.memories = db.character.memories.filter((m) => m.id !== Number(p.id));
  save(); ok(res, db.character.memories);
});

// 声音（Fish 配置位：密钥仅环境变量，模型固定 s3-pro-free）
route('GET', '/api/voice', (req, res) => ok(res, publicState().voice));
route('POST', '/api/voice/voices', async (req, res) => {
  const body = await readBody(req);
  if (!body.name || !body.referenceId) return fail(res, 400, 'name and referenceId required');
  const v = { id: nextId(db.voice.voices), name: body.name, referenceId: body.referenceId, note: body.note || '' };
  db.voice.voices.push(v); save(); ok(res, v);
});
route('POST', '/api/voice/current', async (req, res) => {
  const body = await readBody(req);
  const v = db.voice.voices.find((x) => x.id === body.voiceId);
  if (!v) return fail(res, 404, 'voice not found');
  db.voice.currentVoiceId = v.id;
  db.character.voiceName = v.name; // 联动角色面板
  db.character.voiceReferenceId = v.referenceId;
  save(); ok(res, publicState().voice);
});
route('PUT', '/api/voice/params', async (req, res) => {
  Object.assign(db.voice.params, await readBody(req)); save(); ok(res, db.voice.params);
});
route('POST', '/api/voice/tts', async (req, res) => {
  const body = await readBody(req);
  if (!body.text) return fail(res, 400, 'text required');
  if (!process.env.FISH_API_KEY) return fail(res, 503, 'Fish Audio 未配置：请设置环境变量 FISH_API_KEY');
  const referenceId = body.referenceId || db.character.voiceReferenceId;
  if (!referenceId) return fail(res, 400, 'referenceId required（先在声音模块选定声线）');
  const r = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.FISH_API_KEY}`, 'Content-Type': 'application/json', model: FISH_MODEL },
    body: JSON.stringify({ text: body.text, reference_id: referenceId, format: db.voice.params.format || 'mp3' }),
  });
  if (!r.ok) return fail(res, 502, `Fish Audio 返回 ${r.status}`);
  const audio = Buffer.from(await r.arrayBuffer());
  db.voice.clips.unshift({ id: nextId(db.voice.clips), text: body.text, voiceName: db.character.voiceName, model: FISH_MODEL, at: new Date().toISOString(), bytes: audio.length });
  save();
  send(res, 200, audio, 'audio/mpeg');
});

// 衣橱
route('POST', '/api/wardrobe', async (req, res) => {
  const body = await readBody(req);
  if (!body.name) return fail(res, 400, 'name required');
  const o = { id: nextId(db.wardrobe), name: body.name, pieces: body.pieces || '', occasion: body.occasion || '', note: body.note || '', isCurrent: false, isFavorite: false, praised: false };
  db.wardrobe.push(o); save(); ok(res, o);
});
route('POST', '/api/wardrobe/:id/wear', (req, res, p) => {
  const o = db.wardrobe.find((x) => x.id === Number(p.id));
  if (!o) return fail(res, 404, 'outfit not found');
  setCurrentOutfit(o.id); save(); ok(res, { wardrobe: db.wardrobe, status: db.character.status });
});
route('POST', '/api/wardrobe/:id/favorite', (req, res, p) => {
  const o = db.wardrobe.find((x) => x.id === Number(p.id));
  if (!o) return fail(res, 404, 'outfit not found');
  o.isFavorite = !o.isFavorite; save(); ok(res, o);
});

// 相册（收录时自动关联当前服装/场景）
route('POST', '/api/album', async (req, res) => {
  const body = await readBody(req);
  if (!body.title) return fail(res, 400, 'title required');
  const item = {
    id: nextId(db.album), title: body.title, mediaType: body.mediaType || 'photo',
    category: body.category || '日常', note: body.note || '', durationSec: body.durationSec || null,
    favorite: false, trashed: false,
    outfitId: body.outfitId ?? db.character.status.outfitId,
    sceneId: body.sceneId ?? db.character.status.sceneId,
  };
  db.album.unshift(item); save(); ok(res, item);
});
route('POST', '/api/album/:id/favorite', (req, res, p) => {
  const it = db.album.find((x) => x.id === Number(p.id));
  if (!it) return fail(res, 404, 'item not found');
  it.favorite = !it.favorite; save(); ok(res, it);
});
route('POST', '/api/album/:id/trash', (req, res, p) => {
  const it = db.album.find((x) => x.id === Number(p.id));
  if (!it) return fail(res, 404, 'item not found');
  it.trashed = !it.trashed; save(); ok(res, it);
});

// 场景
route('POST', '/api/scenes', async (req, res) => {
  const body = await readBody(req);
  if (!body.name) return fail(res, 400, 'name required');
  const s = { id: nextId(db.scenes), name: body.name, category: body.category || '家里', description: body.description || '', isFavorite: false };
  db.scenes.push(s); save(); ok(res, s);
});
route('POST', '/api/scenes/:id/go', (req, res, p) => {
  const s = db.scenes.find((x) => x.id === Number(p.id));
  if (!s) return fail(res, 404, 'scene not found');
  db.character.status.sceneId = s.id; db.character.status.location = s.name;
  touchStatus('来到' + s.name); save(); ok(res, db.character.status);
});

// 故事空间
route('POST', '/api/stories', async (req, res) => {
  const body = await readBody(req);
  if (!body.name) return fail(res, 400, 'name required');
  const st = { id: nextId(db.stories), name: body.name, place: body.place || '', time: body.time || '', outfit: body.outfit || '', mood: body.mood || '', setting: body.setting || '', opening: body.opening || '', tags: body.tags || '', status: body.status || '待开启', favorite: false, openCount: 0, updatedAt: new Date().toISOString() };
  db.stories.unshift(st); save(); ok(res, st);
});
route('POST', '/api/stories/:id/open', (req, res, p) => {
  const st = db.stories.find((x) => x.id === Number(p.id));
  if (!st) return fail(res, 404, 'story not found');
  st.status = '进行中'; st.openCount += 1; st.updatedAt = new Date().toISOString();
  // 联动：角色状态切到支线设定
  if (st.place) db.character.status.location = st.place;
  if (st.mood) db.character.status.mood = st.mood;
  touchStatus('开启支线「' + st.name + '」'); save(); ok(res, st);
});
route('DELETE', '/api/stories/:id', (req, res, p) => {
  db.stories = db.stories.filter((x) => x.id !== Number(p.id)); save(); ok(res, db.stories);
});

// 备份（只导出所选角色资料，绝不含密钥）
route('PUT', '/api/backup/settings', async (req, res) => {
  const body = await readBody(req);
  ['enabled', 'time', 'retainDays', 'folderName', 'scope'].forEach((k) => { if (k in body) db.backup[k] = body[k]; });
  save(); ok(res, db.backup);
});
route('POST', '/api/backup/run', (req, res) => {
  const scope = db.backup.scope || [];
  const payload = {};
  scope.forEach((k) => { if (db[k]) payload[k] = db[k]; });
  const record = { id: nextId(db.backup.records), at: new Date().toISOString(), scope, bytes: Buffer.byteLength(JSON.stringify(payload)), status: '已备份（本地导出）' };
  db.backup.records.unshift(record);
  db.backup.events.unshift({ at: record.at, type: 'backup', text: `整体备份完成，${record.bytes} 字节，范围 ${scope.join('/')}` });
  save(); ok(res, { record, payload });
});

// 请求处理函数：本地 http 服务与 Vercel serverless 入口（api/index.js）共用
async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'api') {
      for (const r of routes) {
        if (r.method !== req.method || r.parts.length !== parts.length) continue;
        const params = {};
        const match = r.parts.every((seg, i) => seg.startsWith(':') ? (params[seg.slice(1)] = parts[i], true) : seg === parts[i]);
        if (match) return await r.handler(req, res, params);
      }
      return fail(res, 404, 'api not found');
    }
    serveStatic(req, res, url.pathname);
  } catch (e) {
    fail(res, 500, String(e && e.message || e));
  }
}

const server = http.createServer(handler);
if (require.main === module) {
  server.listen(PORT, () => console.log(`bawan-companion-web listening on http://localhost:${PORT}`));
}
module.exports = { server, handler };
