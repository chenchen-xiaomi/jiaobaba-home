'use strict';
/* 七个模块共享一份 state，任何模块改动后整站重拉，保证联动一致。 */
const MODULES = [
  ['character', '角色面板', '✦'], ['voice', '声音', '♪'], ['wardrobe', '衣橱', '❀'], ['album', '相册', '▦'],
  ['scenes', '场景', '⌂'], ['stories', '故事空间', '✎'], ['backup', '备份面板', '⬢'],
];
let state = null;
let current = 'character';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
  return j.data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; setTimeout(() => { t.hidden = true; }, 2200); }
async function reload() { state = await api('GET', '/api/state'); render(); }

function renderNav() {
  $('#nav').innerHTML = MODULES.map(([k, label, ico]) =>
    `<button data-m="${k}" class="${k === current ? 'active' : ''}"><span class="nav-ico" aria-hidden="true">${ico}</span>${esc(state.character.name)}的${label}</button>`).join('');
  document.querySelectorAll('#nav button').forEach((b) => b.onclick = () => { current = b.dataset.m; render(); });
  $('#brandName').textContent = state.character.name;
}
function tick() {
  const tz = state?.character.timezone || 'Asia/Shanghai';
  $('#clock').textContent = new Intl.DateTimeFormat('zh-CN', { timeZone: tz, dateStyle: 'medium', timeStyle: 'medium' }).format(new Date());
}
setInterval(tick, 1000);

const outfitName = (id) => state.wardrobe.find((o) => o.id === id)?.name || '未定';
const sceneName = (id) => state.scenes.find((s) => s.id === id)?.name || '';

function viewCharacter() {
  const c = state.character, s = c.status, sw = c.switches;
  const switchRow = (key, label) => `<div class="switch"><span>${label}</span><input type="checkbox" data-sw="${key}" ${sw[key] ? 'checked' : ''}></div>`;
  return `<h1>${esc(c.name)}的角色面板</h1>
  <div class="card"><h2>此刻的状态</h2>
    <div class="kv"><b>位置</b><span>${esc(s.location || sceneName(s.sceneId) || '未定')}</span></div>
    <div class="kv"><b>心情</b><span>${esc(s.mood || '未定')}</span></div>
    <div class="kv"><b>当前</b><span>${esc(s.activity || '未定')}</span></div>
    <div class="kv"><b>表情</b><span>${esc(s.expression || '未定')}</span></div>
    <div class="kv"><b>穿着</b><span>${esc(outfitName(s.outfitId))}</span></div>
    <label>位置</label><input id="st-location" value="${esc(s.location)}">
    <label>心情</label><input id="st-mood" value="${esc(s.mood)}">
    <label>正在做什么</label><input id="st-activity" value="${esc(s.activity)}">
    <p><button class="btn" id="st-save">同步状态</button></p></div>
  <div class="card"><h2>基础参数</h2>
    ${[['外貌', c.appearance], ['时区', c.timezone], ['喜好', c.likes], ['雷区', c.dislikes], ['说话风格', c.speakingStyle], ['声音', c.voiceName || '未选声线'], ['城市', c.city || '未填'], ['称呼', c.callUser || '未填']].map(([k, v]) => `<div class="kv"><b>${k}</b><span>${esc(v)}</span></div>`).join('')}</div>
  <div class="card"><h2>开关</h2>
    ${switchRow('proactiveEnabled', '主动找你')}${switchRow('voiceReply', '回复带语音')}
    ${switchRow('firstPersonView', '一人称视角')}${switchRow('nsfwMode', 'NSFW')}
    ${switchRow('autoSync', '自动联动')}
    <p class="dim">主动程度 ${sw.proactiveLevel} · 时段 ${sw.proactiveStartHour}:00–${sw.proactiveEndHour}:00</p></div>
  <div class="card"><h2>关联记忆（${c.memories.length} 条）</h2>
    ${c.memories.map((m) => `<div class="kv"><span class="tag">${esc(m.category)}</span><span style="flex:1">${esc(m.text)}</span><button class="btn ghost" data-del-mem="${m.id}">删除</button></div>`).join('')}
    <label>新记忆</label><input id="mem-text" placeholder="想让她记住的事">
    <p><button class="btn" id="mem-add">添加记忆</button></p></div>
  <div class="card"><h2>状态足迹</h2>${c.history.length ? c.history.map((h) => `<div class="kv"><span class="dim">${esc(h.at.slice(0, 16).replace('T', ' '))}</span><span>${esc([h.location, h.activity, h.mood, h.outfit].filter(Boolean).join(' · '))}</span></div>`).join('') : '<p class="dim">还没有足迹，换装或去个场景就会记下来。</p>'}</div>`;
}
function bindCharacter() {
  $('#st-save').onclick = async () => { await api('PUT', '/api/character/status', { location: $('#st-location').value, mood: $('#st-mood').value, activity: $('#st-activity').value }); toast('状态已同步'); reload(); };
  document.querySelectorAll('[data-sw]').forEach((el) => el.onchange = async () => { await api('PUT', '/api/character/switches', { [el.dataset.sw]: el.checked }); toast('开关已保存'); reload(); });
  $('#mem-add').onclick = async () => { await api('POST', '/api/character/memories', { text: $('#mem-text').value }); reload(); };
  document.querySelectorAll('[data-del-mem]').forEach((b) => b.onclick = async () => { await api('DELETE', `/api/character/memories/${b.dataset.delMem}`); reload(); });
}

function viewVoice() {
  const v = state.voice;
  return `<h1>${esc(state.character.name)}的声音</h1>
  <div class="card"><h2>当前声线</h2>
    <p><span class="tag">${esc(v.engine)}</span><span class="tag gold">模型 ${esc(v.model)}（免费，固定）</span>
    <span class="tag">${v.fishConfigured ? 'Fish 已连接' : 'Fish 待连接（设置 FISH_API_KEY）'}</span></p>
    <p>声线：<strong>${esc(state.character.voiceName || '未选')}</strong></p>
    <label>试听文本</label><textarea id="tts-text" rows="3">你好，这是我的声音。这个声音你喜欢吗？</textarea>
    <p><button class="btn" id="tts-go" ${v.fishConfigured ? '' : 'disabled'}>生成语音试听</button></p>
    <audio id="tts-audio" controls style="width:100%"></audio></div>
  <div class="card"><h2>声线库（${v.voices.length}）</h2>
    ${v.voices.map((x) => `<div class="kv"><span style="flex:1"><strong>${esc(x.name)}</strong> <span class="dim">${esc(x.note)}</span></span><button class="btn ghost" data-voice="${x.id}">定为她的声音</button></div>`).join('') || '<p class="dim">还没有声线，填 reference_id 添加。</p>'}
    <label>声线名</label><input id="v-name"><label>reference_id</label><input id="v-ref">
    <p><button class="btn" id="v-add">添加声线</button></p></div>
  <div class="card"><h2>参数</h2><p class="dim">语速 ${v.params.speed}× · 音量 ${v.params.volume} dB · 表现力 ${v.params.temperature} · 格式 ${esc(v.params.format)}</p>
    <h2>生成记录</h2>${v.clips.map((c) => `<div class="kv"><span class="dim">${esc(c.at.slice(0, 16).replace('T', ' '))}</span><span>${esc(c.text)}</span></div>`).join('') || '<p class="dim">暂无</p>'}</div>`;
}
function bindVoice() {
  $('#v-add').onclick = async () => { await api('POST', '/api/voice/voices', { name: $('#v-name').value, referenceId: $('#v-ref').value }); reload(); };
  document.querySelectorAll('[data-voice]').forEach((b) => b.onclick = async () => { await api('POST', '/api/voice/current', { voiceId: Number(b.dataset.voice) }); toast('声线已同步到角色面板'); reload(); });
  const go = $('#tts-go');
  if (go) go.onclick = async () => {
    const r = await fetch('/api/voice/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: $('#tts-text').value }) });
    if (!r.ok) { toast((await r.json()).error || '生成失败'); return; }
    $('#tts-audio').src = URL.createObjectURL(await r.blob()); $('#tts-audio').play();
  };
}

function viewWardrobe() {
  const cur = state.wardrobe.find((o) => o.isCurrent);
  return `<h1>${esc(state.character.name)}的衣橱</h1>
  <div class="card"><h2>现在穿着</h2><p>${cur ? `<strong>${esc(cur.name)}</strong> <span class="dim">${esc(cur.pieces)}</span>` : '还没定，去下面挑一套穿上。'}</p></div>
  <div class="grid">${state.wardrobe.map((o) => `<div class="card"><span class="tag">${esc(o.occasion)}</span>${o.isCurrent ? '<span class="tag gold">现在穿着</span>' : ''}
    <h2 style="font-size:19px">${esc(o.name)}</h2><p class="dim">${esc(o.pieces)}</p><p class="dim">${esc(o.note)}</p>
    <div class="row"><button class="btn" data-wear="${o.id}">现在就穿这套</button><button class="btn ghost" data-fav-o="${o.id}">${o.isFavorite ? '♥ 已收藏' : '♡ 收藏'}</button></div></div>`).join('')}</div>
  <div class="card"><h2>收录新衣服</h2><label>这套叫什么</label><input id="o-name"><label>单品</label><input id="o-pieces"><label>场合</label><input id="o-occ">
  <p><button class="btn" id="o-add">收进衣橱</button></p></div>`;
}
function bindWardrobe() {
  document.querySelectorAll('[data-wear]').forEach((b) => b.onclick = async () => { await api('POST', `/api/wardrobe/${b.dataset.wear}/wear`); toast('换好了，角色面板已同步'); reload(); });
  document.querySelectorAll('[data-fav-o]').forEach((b) => b.onclick = async () => { await api('POST', `/api/wardrobe/${b.dataset.favO}/favorite`); reload(); });
  $('#o-add').onclick = async () => { await api('POST', '/api/wardrobe', { name: $('#o-name').value, pieces: $('#o-pieces').value, occasion: $('#o-occ').value }); reload(); };
}

function viewAlbum() {
  const items = state.album.filter((i) => !i.trashed);
  const trash = state.album.filter((i) => i.trashed);
  const card = (i) => `<div class="card"><span class="tag">${i.mediaType === 'video' ? '▶ 视频' + (i.durationSec ? ' ' + i.durationSec + 's' : '') : '照片'}</span><span class="tag gold">${esc(i.category)}</span>
    <h2 style="font-size:19px">${esc(i.title)}</h2><p class="dim">${esc(i.note)}</p>
    <p class="dim">服装：${esc(outfitName(i.outfitId))}${i.sceneId ? ' · 场景：' + esc(sceneName(i.sceneId)) : ''}</p>
    <div class="row"><button class="btn ghost" data-fav-a="${i.id}">${i.favorite ? '♥ 最爱' : '♡ 收藏'}</button><button class="btn ghost" data-trash-a="${i.id}">${i.trashed ? '恢复' : '移到回收站'}</button></div></div>`;
  return `<h1>${esc(state.character.name)}的相册</h1><p class="dim">${items.length} 件 · ♥ ${items.filter((i) => i.favorite).length} 件最爱 · 回收站 ${trash.length} 件。新照片和视频会自动收进来，并关联当时的服装与场景。</p>
  <div class="grid">${items.map(card).join('')}</div>
  ${trash.length ? `<h2>回收站</h2><div class="grid">${trash.map(card).join('')}</div>` : ''}
  <div class="card"><h2>收一件进来</h2><label>名字</label><input id="a-title"><label>想说的话</label><input id="a-note">
  <label>类型</label><select id="a-type"><option value="photo">照片</option><option value="video">视频</option></select>
  <p><button class="btn" id="a-add">收进相册</button></p></div>`;
}
function bindAlbum() {
  document.querySelectorAll('[data-fav-a]').forEach((b) => b.onclick = async () => { await api('POST', `/api/album/${b.dataset.favA}/favorite`); reload(); });
  document.querySelectorAll('[data-trash-a]').forEach((b) => b.onclick = async () => { await api('POST', `/api/album/${b.dataset.trashA}/trash`); reload(); });
  $('#a-add').onclick = async () => { await api('POST', '/api/album', { title: $('#a-title').value, note: $('#a-note').value, mediaType: $('#a-type').value }); toast('收好了，已关联当前服装与场景'); reload(); };
}

function viewScenes() {
  return `<h1>${esc(state.character.name)}的场景</h1><p class="dim">共 ${state.scenes.length} 个场景</p>
  <div class="grid">${state.scenes.map((s) => `<div class="card"><span class="tag gold">${esc(s.category)}</span>${state.character.status.sceneId === s.id ? '<span class="tag">她在这里</span>' : ''}
    <h2 style="font-size:19px">${esc(s.name)}</h2><p class="dim">${esc(s.description)}</p>
    <button class="btn" data-go="${s.id}">去这个场景</button></div>`).join('')}</div>
  <div class="card"><h2>新增场景</h2><label>场景名字</label><input id="s-name"><label>分类</label><input id="s-cat" value="家里"><label>这个地方长什么样</label><textarea id="s-desc" rows="3"></textarea>
  <p><button class="btn" id="s-add">保存场景</button></p></div>`;
}
function bindScenes() {
  document.querySelectorAll('[data-go]').forEach((b) => b.onclick = async () => { await api('POST', `/api/scenes/${b.dataset.go}/go`); toast('位置已同步到角色面板'); reload(); });
  $('#s-add').onclick = async () => { await api('POST', '/api/scenes', { name: $('#s-name').value, category: $('#s-cat').value, description: $('#s-desc').value }); reload(); };
}

function viewStories() {
  const ideas = ['办公室加班夜', '阳台看风景', '雨天居家', '出差的酒店夜', '约会回来之后', '周末清晨'];
  return `<h1>${esc(state.character.name)}的故事空间</h1>
  <div class="card"><p>把想跟${esc(state.character.name)}发生的故事先写好预设，点开启，就进入那个场景。</p>
  <div class="row"><span class="tag gold">灵感</span>${ideas.map((i) => `<button class="btn ghost" data-idea="${i}">${i}</button>`).join('')}</div></div>
  ${state.stories.length ? state.stories.map((st) => `<div class="card"><span class="tag">${esc(st.status)}</span><h2 style="font-size:21px">${esc(st.name)}</h2>
    <p class="dim">${esc([st.place, st.time, st.outfit, st.mood].filter(Boolean).join(' · '))}</p><p>${esc(st.setting)}</p>
    ${st.opening ? `<p class="dim">开场白：「${esc(st.opening)}」</p>` : ''}
    <div class="row"><button class="btn" data-open="${st.id}">开启这条支线</button><button class="btn ghost" data-del-story="${st.id}">删除</button><span class="dim">开过 ${st.openCount} 次</span></div></div>`).join('')
    : '<div class="card"><h2>第一条支线，等你来写</h2></div>'}
  <div class="card"><h2>新建一条支线</h2><label>名字（必填）</label><input id="st-name"><label>地点</label><input id="st-place"><label>时间</label><input id="st-time">
  <label>氛围</label><input id="st-mood"><label>故事设定</label><textarea id="st-setting" rows="3"></textarea><label>开场白</label><textarea id="st-opening" rows="2"></textarea>
  <p><button class="btn" id="st-add">存好这条支线</button></p></div>`;
}
function bindStories() {
  document.querySelectorAll('[data-idea]').forEach((b) => b.onclick = () => { $('#st-name').value = b.dataset.idea; $('#st-name').focus(); });
  $('#st-add').onclick = async () => { await api('POST', '/api/stories', { name: $('#st-name').value, place: $('#st-place').value, time: $('#st-time').value, mood: $('#st-mood').value, setting: $('#st-setting').value, opening: $('#st-opening').value }); reload(); };
  document.querySelectorAll('[data-open]').forEach((b) => b.onclick = async () => { await api('POST', `/api/stories/${b.dataset.open}/open`); toast('支线已开启，角色状态已切到支线设定'); reload(); });
  document.querySelectorAll('[data-del-story]').forEach((b) => b.onclick = async () => { await api('DELETE', `/api/stories/${b.dataset.delStory}`); reload(); });
}

function viewBackup() {
  const b = state.backup;
  const scopeLabel = { character: '角色与记忆', voice: '声音', wardrobe: '衣橱', album: '相册', scenes: '场景', stories: '故事' };
  return `<h1>${esc(state.character.name)}的备份面板</h1>
  <div class="card"><div class="switch"><span>每晚自动备份</span><input type="checkbox" id="b-enabled" ${b.enabled ? 'checked' : ''}></div>
    <label>备份时间</label><input id="b-time" type="time" value="${esc(b.time)}">
    <label>保留天数</label><input id="b-days" type="number" min="1" max="90" value="${b.retainDays}">
    <label>备份文件夹名</label><input id="b-folder" value="${esc(b.folderName)}" placeholder="未定">
    <label>备份范围（只存所选角色资料，密钥单独留在保险库）</label>
    ${Object.keys(scopeLabel).map((k) => `<div class="switch"><span>${scopeLabel[k]}</span><input type="checkbox" data-scope="${k}" ${b.scope.includes(k) ? 'checked' : ''}></div>`).join('')}
    <p><button class="btn" id="b-save">保存设置</button> <button class="btn ghost" id="b-run">立即备份一次（导出 JSON）</button></p></div>
  <div class="card"><h2>备份历史</h2>${b.records.map((r) => `<div class="kv"><span class="dim">${esc(r.at.slice(0, 16).replace('T', ' '))}</span><span>${esc(r.status)} · ${r.bytes} 字节 · ${esc(r.scope.join('/'))}</span></div>`).join('') || '<p class="dim">还没有备份记录</p>'}
  <h2>操作记录</h2>${b.events.map((e) => `<div class="kv"><span class="dim">${esc(e.at.slice(0, 16).replace('T', ' '))}</span><span>${esc(e.text)}</span></div>`).join('') || '<p class="dim">暂无</p>'}</div>`;
}
function bindBackup() {
  $('#b-save').onclick = async () => {
    const scope = [...document.querySelectorAll('[data-scope]:checked')].map((el) => el.dataset.scope);
    await api('PUT', '/api/backup/settings', { enabled: $('#b-enabled').checked, time: $('#b-time').value, retainDays: Number($('#b-days').value), folderName: $('#b-folder').value, scope });
    toast('备份设置已保存'); reload();
  };
  $('#b-run').onclick = async () => {
    const { payload } = await api('POST', '/api/backup/run');
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `bawan-companion-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    toast('备份已导出（不含任何密钥）'); reload();
  };
}

const VIEWS = { character: [viewCharacter, bindCharacter], voice: [viewVoice, bindVoice], wardrobe: [viewWardrobe, bindWardrobe], album: [viewAlbum, bindAlbum], scenes: [viewScenes, bindScenes], stories: [viewStories, bindStories], backup: [viewBackup, bindBackup] };
function render() {
  renderNav(); tick();
  const [view, bind] = VIEWS[current];
  $('#view').innerHTML = view();
  bind();
}
reload().catch((e) => { $('#view').innerHTML = `<div class="card">没打开：${esc(e.message)} <button class="btn" onclick="location.reload()">再试一次</button></div>`; });
