'use strict';
/** 八万 Muse 伴侣核心逻辑：与运行时无关，Node 本地/Vercel（src/server.js）
 * 与 Cloudflare Workers（src/worker.js）共用同一份，避免两份逻辑漂移。
 * 数据层由调用方注入：db 对象（原地修改）+ save 回调（可返回 Promise）。
 * Fish Audio 密钥由 getFishKey() 注入，模型固定 s3-pro-free，不可配置。
 */
const FISH_MODEL = 's3-pro-free'; // 固定免费模型，不可配置

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const nextId = (arr) => arr.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1;

function createApp({ db, save = () => {}, getFishKey = () => undefined, runtime = 'node', persistence = 'file' }) {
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
      voice: { ...db.voice, model: FISH_MODEL, fishConfigured: Boolean(getFishKey()) },
    };
  }

  // ---------- API 路由 ----------
  // handler(body, params) 返回 data（200 JSON），或 { audio, contentType }，或抛 HttpError
  const routes = [];
  const route = (method, pattern, handler) => routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });

  route('GET', '/api/health', () => ({ status: 'up', modules: 7, runtime, persistence: typeof persistence === 'function' ? persistence() : persistence, fishConfigured: Boolean(getFishKey()), fishModel: FISH_MODEL }));
  route('GET', '/api/state', () => publicState());

  // 角色面板
  route('PUT', '/api/character/profile', async (body) => {
    const allowed = ['name', 'gender', 'age', 'birthday', 'height', 'role', 'relationship', 'callUser', 'city', 'timezone', 'personality', 'speakingStyle', 'likes', 'dislikes', 'appearance', 'defaultOutfit'];
    allowed.forEach((k) => { if (k in body) db.character[k] = body[k]; });
    await save(); return db.character;
  });
  route('PUT', '/api/character/status', async (body) => {
    ['location', 'mood', 'activity', 'expression'].forEach((k) => { if (k in body) db.character.status[k] = body[k]; });
    if ('sceneId' in body) db.character.status.sceneId = body.sceneId;
    if ('outfitId' in body && body.outfitId !== db.character.status.outfitId) setCurrentOutfit(body.outfitId);
    touchStatus(body.activity); await save(); return db.character.status;
  });
  route('PUT', '/api/character/switches', async (body) => {
    Object.assign(db.character.switches, body);
    await save(); return db.character.switches;
  });
  route('POST', '/api/character/memories', async (body) => {
    if (!body.text) fail(400, 'text required');
    const mem = { id: nextId(db.character.memories), category: body.category || '喜好', text: body.text };
    db.character.memories.push(mem); await save(); return mem;
  });
  route('DELETE', '/api/character/memories/:id', async (body, p) => {
    db.character.memories = db.character.memories.filter((m) => m.id !== Number(p.id));
    await save(); return db.character.memories;
  });

  // 声音（Fish 配置位：密钥仅注入，模型固定 s3-pro-free）
  route('GET', '/api/voice', () => publicState().voice);
  route('POST', '/api/voice/voices', async (body) => {
    if (!body.name || !body.referenceId) fail(400, 'name and referenceId required');
    const v = { id: nextId(db.voice.voices), name: body.name, referenceId: body.referenceId, note: body.note || '' };
    db.voice.voices.push(v); await save(); return v;
  });
  route('POST', '/api/voice/current', async (body) => {
    const v = db.voice.voices.find((x) => x.id === body.voiceId);
    if (!v) fail(404, 'voice not found');
    db.voice.currentVoiceId = v.id;
    db.character.voiceName = v.name; // 联动角色面板
    db.character.voiceReferenceId = v.referenceId;
    await save(); return publicState().voice;
  });
  route('PUT', '/api/voice/params', async (body) => {
    Object.assign(db.voice.params, body); await save(); return db.voice.params;
  });
  route('POST', '/api/voice/tts', async (body) => {
    if (!body.text) fail(400, 'text required');
    const fishKey = getFishKey();
    if (!fishKey) fail(503, 'Fish Audio 未配置：请设置 FISH_API_KEY（本地环境变量 / Workers secret）');
    const referenceId = body.referenceId || db.character.voiceReferenceId;
    if (!referenceId) fail(400, 'referenceId required（先在声音模块选定声线）');
    const r = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fishKey}`, 'Content-Type': 'application/json', model: FISH_MODEL },
      body: JSON.stringify({ text: body.text, reference_id: referenceId, format: db.voice.params.format || 'mp3' }),
    });
    if (!r.ok) fail(502, `Fish Audio 返回 ${r.status}`);
    const audio = new Uint8Array(await r.arrayBuffer());
    db.voice.clips.unshift({ id: nextId(db.voice.clips), text: body.text, voiceName: db.character.voiceName, model: FISH_MODEL, at: new Date().toISOString(), bytes: audio.length });
    await save();
    return { audio, contentType: 'audio/mpeg' };
  });

  // 衣橱
  route('POST', '/api/wardrobe', async (body) => {
    if (!body.name) fail(400, 'name required');
    const o = { id: nextId(db.wardrobe), name: body.name, pieces: body.pieces || '', occasion: body.occasion || '', note: body.note || '', isCurrent: false, isFavorite: false, praised: false };
    db.wardrobe.push(o); await save(); return o;
  });
  route('POST', '/api/wardrobe/:id/wear', async (body, p) => {
    const o = db.wardrobe.find((x) => x.id === Number(p.id));
    if (!o) fail(404, 'outfit not found');
    setCurrentOutfit(o.id); await save(); return { wardrobe: db.wardrobe, status: db.character.status };
  });
  route('POST', '/api/wardrobe/:id/favorite', async (body, p) => {
    const o = db.wardrobe.find((x) => x.id === Number(p.id));
    if (!o) fail(404, 'outfit not found');
    o.isFavorite = !o.isFavorite; await save(); return o;
  });

  // 相册（收录时自动关联当前服装/场景）
  route('POST', '/api/album', async (body) => {
    if (!body.title) fail(400, 'title required');
    const item = {
      id: nextId(db.album), title: body.title, mediaType: body.mediaType || 'photo',
      category: body.category || '日常', note: body.note || '', durationSec: body.durationSec || null,
      favorite: false, trashed: false,
      outfitId: body.outfitId ?? db.character.status.outfitId,
      sceneId: body.sceneId ?? db.character.status.sceneId,
    };
    db.album.unshift(item); await save(); return item;
  });
  route('POST', '/api/album/:id/favorite', async (body, p) => {
    const it = db.album.find((x) => x.id === Number(p.id));
    if (!it) fail(404, 'item not found');
    it.favorite = !it.favorite; await save(); return it;
  });
  route('POST', '/api/album/:id/trash', async (body, p) => {
    const it = db.album.find((x) => x.id === Number(p.id));
    if (!it) fail(404, 'item not found');
    it.trashed = !it.trashed; await save(); return it;
  });

  // 场景
  route('POST', '/api/scenes', async (body) => {
    if (!body.name) fail(400, 'name required');
    const s = { id: nextId(db.scenes), name: body.name, category: body.category || '家里', description: body.description || '', isFavorite: false };
    db.scenes.push(s); await save(); return s;
  });
  route('POST', '/api/scenes/:id/go', async (body, p) => {
    const s = db.scenes.find((x) => x.id === Number(p.id));
    if (!s) fail(404, 'scene not found');
    db.character.status.sceneId = s.id; db.character.status.location = s.name;
    touchStatus('来到' + s.name); await save(); return db.character.status;
  });

  // 故事空间
  route('POST', '/api/stories', async (body) => {
    if (!body.name) fail(400, 'name required');
    const st = { id: nextId(db.stories), name: body.name, place: body.place || '', time: body.time || '', outfit: body.outfit || '', mood: body.mood || '', setting: body.setting || '', opening: body.opening || '', tags: body.tags || '', status: body.status || '待开启', favorite: false, openCount: 0, updatedAt: new Date().toISOString() };
    db.stories.unshift(st); await save(); return st;
  });
  route('POST', '/api/stories/:id/open', async (body, p) => {
    const st = db.stories.find((x) => x.id === Number(p.id));
    if (!st) fail(404, 'story not found');
    st.status = '进行中'; st.openCount += 1; st.updatedAt = new Date().toISOString();
    // 联动：角色状态切到支线设定
    if (st.place) db.character.status.location = st.place;
    if (st.mood) db.character.status.mood = st.mood;
    touchStatus('开启支线「' + st.name + '」'); await save(); return st;
  });
  route('DELETE', '/api/stories/:id', async (body, p) => {
    db.stories = db.stories.filter((x) => x.id !== Number(p.id)); await save(); return db.stories;
  });

  // 备份（只导出所选角色资料，绝不含密钥）
  route('PUT', '/api/backup/settings', async (body) => {
    ['enabled', 'time', 'retainDays', 'folderName', 'scope'].forEach((k) => { if (k in body) db.backup[k] = body[k]; });
    await save(); return db.backup;
  });
  route('POST', '/api/backup/run', async () => {
    const scope = db.backup.scope || [];
    const payload = {};
    scope.forEach((k) => { if (db[k]) payload[k] = db[k]; });
    const record = { id: nextId(db.backup.records), at: new Date().toISOString(), scope, bytes: new TextEncoder().encode(JSON.stringify(payload)).length, status: '已备份（本地导出）' };
    db.backup.records.unshift(record);
    db.backup.events.unshift({ at: record.at, type: 'backup', text: `整体备份完成，${record.bytes} 字节，范围 ${scope.join('/')}` });
    await save(); return { record, payload };
  });

  /** 处理一次 API 请求。返回 { status, json } 或 { status, audio, contentType }。 */
  async function handleApi(method, pathname, body = {}) {
    const parts = pathname.split('/').filter(Boolean);
    try {
      for (const r of routes) {
        if (r.method !== method || r.parts.length !== parts.length) continue;
        const params = {};
        const match = r.parts.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = parts[i]), true) : seg === parts[i]));
        if (match) {
          const data = await r.handler(body || {}, params);
          if (data && data.audio) return { status: 200, audio: data.audio, contentType: data.contentType };
          return { status: 200, json: { ok: true, data } };
        }
      }
      return { status: 404, json: { ok: false, error: 'api not found' } };
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, json: { ok: false, error: e.message } };
      return { status: 500, json: { ok: false, error: String((e && e.message) || e) } };
    }
  }

  return { handleApi, db };
}

module.exports = { createApp, FISH_MODEL };
