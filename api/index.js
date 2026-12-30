'use strict';
/** Vercel serverless 入口：所有 /api/* 请求经 vercel.json rewrite 到这里，
 * 复用 src/server.js 的同一套路由与联动逻辑。静态文件由 public/ 直接托管。
 * 数据层在 serverless 下落 /tmp（见 src/server.js），冷启动回到种子数据。
 */
const { handler } = require('../src/server');
module.exports = handler;
