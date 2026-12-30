'use strict';
/** 八万 Muse 伴侣 Web 端 Node 适配层：本地 http 服务 + Vercel serverless 共用。
 * 核心 API/联动逻辑在 src/core.js（与 Cloudflare Workers 共用同一份）。
 * 数据层：JSON 文件持久化；Fish 密钥只从环境变量 FISH_API_KEY 读取。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createApp } = require('./core');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
// Vercel serverless 文件系统只读（仅 /tmp 可写）：数据落 /tmp，冷启动/实例回收后回到种子。
// 本地与自托管仍用 data/db.json 持久化。DATA_FILE 可显式覆盖。
const IS_SERVERLESS = Boolean(process.env.VERCEL);
const DATA_FILE = process.env.DATA_FILE || (IS_SERVERLESS ? '/tmp/bawan-companion-db.json' : path.join(ROOT, 'data', 'db.json'));
const SEED = require('./seed.json');
const PORT = Number(process.env.PORT || 3000);

// ---------- 数据层（文件） ----------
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
const db = loadDb();
function save() {
  try {
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DATA_FILE);
  } catch { /* serverless 只读/并发下忽略落盘失败，内存态继续服务 */ }
}

const app = createApp({
  db,
  save,
  getFishKey: () => process.env.FISH_API_KEY,
  runtime: IS_SERVERLESS ? 'vercel-serverless' : 'node',
  persistence: IS_SERVERLESS ? 'tmp-ephemeral' : 'file',
});

// ---------- HTTP 工具 ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': buf.length });
  res.end(buf);
}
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

// 请求处理函数：本地 http 服务与 Vercel serverless 入口（api/index.js）共用
async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'api') {
      let body = {};
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        try { body = await readBody(req); } catch { return send(res, 400, { ok: false, error: 'invalid json' }); }
      }
      const result = await app.handleApi(req.method, url.pathname, body);
      if (result.audio) return send(res, result.status, Buffer.from(result.audio), result.contentType);
      return send(res, result.status, result.json);
    }
    serveStatic(req, res, url.pathname);
  } catch (e) {
    send(res, 500, { ok: false, error: String((e && e.message) || e) });
  }
}

const server = http.createServer(handler);
if (require.main === module) {
  server.listen(PORT, () => console.log(`bawan-companion-web listening on http://localhost:${PORT}`));
}
module.exports = { server, handler };
