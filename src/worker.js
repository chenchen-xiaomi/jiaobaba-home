/** Cloudflare Workers 入口：/api/* 走核心逻辑（src/core.js，与 Node 共用），
 * 其余请求交给 Workers Assets 托管 public/（见 wrangler.toml [assets]）。
 *
 * 数据层：默认内存+种子兜底（isolate 回收后回到种子，多实例不共享）。
 * 如绑定 KV（binding 名 BAWAN_KV，见 wrangler.toml 注释示例），自动改为
 * KV 持久化：首次请求从 KV 读整份 db，每次改动后写回。未绑定不报错。
 * Fish Audio：密钥走 Workers secret FISH_API_KEY（wrangler secret put），
 * 模型在 core.js 写死 s3-pro-free。
 */
import core from './core.js';
import seed from './seed.json';

const { createApp } = core;

const db = JSON.parse(JSON.stringify(seed));
let currentEnv = {};
let currentCtx = null;
let kvLoaded = false;

const app = createApp({
  db,
  runtime: 'cloudflare-workers',
  persistence: () => (currentEnv.BAWAN_KV ? 'kv' : 'memory-seed'),
  getFishKey: () => currentEnv.FISH_API_KEY,
  save: () => {
    const kv = currentEnv.BAWAN_KV;
    if (kv && currentCtx) {
      currentCtx.waitUntil(kv.put('db', JSON.stringify(db)).catch(() => {}));
    }
  },
});

async function ensureKvLoaded(env) {
  if (kvLoaded || !env.BAWAN_KV) return;
  kvLoaded = true; // 先置位，避免并发重复读；读失败就用种子继续
  try {
    const stored = await env.BAWAN_KV.get('db', 'json');
    if (stored && typeof stored === 'object') {
      Object.keys(db).forEach((k) => delete db[k]);
      Object.assign(db, stored);
    }
  } catch { /* KV 不可用时内存+种子兜底 */ }
}

export default {
  async fetch(request, env, ctx) {
    currentEnv = env || {};
    currentCtx = ctx || null;
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      await ensureKvLoaded(currentEnv);
      let body = {};
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        const text = await request.text();
        if (text) {
          try { body = JSON.parse(text); } catch {
            return Response.json({ ok: false, error: 'invalid json' }, { status: 400 });
          }
        }
      }
      const result = await app.handleApi(request.method, url.pathname, body);
      if (result.audio) {
        return new Response(result.audio, { status: result.status, headers: { 'Content-Type': result.contentType } });
      }
      return Response.json(result.json, { status: result.status });
    }

    // 静态资源：Workers Assets（public/），SPA 回退由 wrangler.toml 配置
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('assets binding missing', { status: 500 });
  },
};
