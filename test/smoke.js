'use strict';
/* 冒烟测试：临时数据文件起服务，验证页面、七模块 API 与联动。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.DATA_FILE = path.join(os.tmpdir(), `bawan-smoke-${Date.now()}.json`);
const { server, handler } = require('../src/server');
const vercelEntry = require('../api/index');
const { createApp } = require('../src/core');
const seed = require('../src/seed.json');

let failures = 0;
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); if (!cond) failures += 1; };

server.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const j = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    const home = await fetch(base + '/');
    check('首页可达', home.status === 200 && (await home.text()).includes('八万 Muse 伴侣'));
    const health = await j('GET', '/api/health');
    check('health: 7 模块 + 免费模型固定', health.body.data.modules === 7 && health.body.data.fishModel === 's3-pro-free');
    check('Vercel 入口复用同一 handler', typeof handler === 'function' && vercelEntry === handler && health.body.data.persistence === 'file');
    const state = (await j('GET', '/api/state')).body.data;
    check('种子: 喵喵1', state.character.name === '喵喵1' && state.character.timezone === 'Asia/Shanghai');
    check('种子: 衣橱15/相册12/场景4', state.wardrobe.length === 15 && state.album.length === 12 && state.scenes.length === 4);
    check('开关默认', state.character.switches.proactiveEnabled === false && state.character.switches.nsfwMode === false
      && state.character.switches.firstPersonView === true && state.character.switches.autoSync === true && state.backup.enabled === false);
    check('状态不泄露密钥', !JSON.stringify(state).includes('FISH_API_KEY') && state.voice.fishConfigured === false);

    const wear = await j('POST', '/api/wardrobe/10/wear');
    check('联动: 穿金亮片裙同步角色状态', wear.body.data.status.outfitId === 10 && wear.body.data.wardrobe.find((o) => o.id === 10).isCurrent);
    const go = await j('POST', '/api/scenes/2/go');
    check('联动: 去圣诞树旁同步位置', go.body.data.sceneId === 2 && go.body.data.location === '圣诞树旁');
    const add = await j('POST', '/api/album', { title: '冒烟测试照片' });
    check('联动: 相册收录自动关联服装/场景', add.body.data.outfitId === 10 && add.body.data.sceneId === 2);
    const voice = await j('POST', '/api/voice/voices', { name: '测试声线', referenceId: 'ref-test' });
    await j('POST', '/api/voice/current', { voiceId: voice.body.data.id });
    const after = (await j('GET', '/api/state')).body.data;
    check('联动: 声线同步角色面板', after.character.voiceName === '测试声线');
    const tts = await j('POST', '/api/voice/tts', { text: '你好' });
    check('Fish 未配置时明确 503', tts.status === 503);
    const story = await j('POST', '/api/stories', { name: '雨天居家', place: '家里', mood: '慵懒' });
    const opened = await j('POST', `/api/stories/${story.body.data.id}/open`);
    check('联动: 开支线切角色状态', opened.body.data.status === '进行中');
    const backup = await j('POST', '/api/backup/run');
    check('备份: 只含所选范围且无密钥', Boolean(backup.body.data.payload.character) && !JSON.stringify(backup.body.data.payload).includes('apiKey'));
    const notFound = await j('GET', '/api/nope');
    check('未知 API 404', notFound.status === 404);

    // Cloudflare Workers 共用核心：内存+种子模拟 worker 的 createApp 用法
    const workerApp = createApp({
      db: JSON.parse(JSON.stringify(seed)),
      runtime: 'cloudflare-workers',
      persistence: () => 'memory-seed',
      getFishKey: () => undefined,
    });
    const wHealth = await workerApp.handleApi('GET', '/api/health');
    check('Workers 核心: health 运行时/持久化', wHealth.json.data.runtime === 'cloudflare-workers' && wHealth.json.data.persistence === 'memory-seed' && wHealth.json.data.fishModel === 's3-pro-free');
    const wWear = await workerApp.handleApi('POST', '/api/wardrobe/3/wear');
    check('Workers 核心: 换装联动', wWear.json.data.status.outfitId === 3);
    const wTts = await workerApp.handleApi('POST', '/api/voice/tts', { text: '你好' });
    check('Workers 核心: Fish 未配置 503', wTts.status === 503);
  } catch (e) {
    console.error(e); failures += 1;
  } finally {
    server.close();
    fs.rmSync(process.env.DATA_FILE, { force: true });
    console.log(failures ? `\n${failures} 项失败` : '\n全部通过');
    process.exit(failures ? 1 : 0);
  }
});
