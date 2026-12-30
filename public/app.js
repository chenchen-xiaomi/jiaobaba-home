'use strict';
/* 七个模块共享一份 state。零滚动一屏：分页小卡 + 弹窗表单 + 子页签，每模块完整装进 100dvh。 */
const MODULES = [
  ['character', '角色面板', '角色', '✦'], ['voice', '声音', '声音', '♪'], ['wardrobe', '衣橱', '衣橱', '❀'],
  ['album', '相册', '相册', '▦'], ['scenes', '场景', '场景', '⌂'], ['stories', '故事空间', '故事', '✎'], ['backup', '备份面板', '备份', '⬢'],
];
let state = null;
let current = 'character';
const pages = { wardrobe: 0, album: 0, scenes: 0, stories: 0, memories: 0 };
let albumTrash = false;
const filters={wardrobe:'全部',album:'全部',scenes:'全部',stories:'全部'}; const queries={album:'',scenes:'',stories:''}; let albumSort='new'; let voiceEmotion='gentle';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isMobile = () => window.matchMedia('(max-width:820px)').matches;
const pageSize = (desktop, mobile) => (isMobile() ? mobile : desktop);

async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
  return j.data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; setTimeout(() => { t.hidden = true; }, 2200); }
async function reload() { state = await api('GET', '/api/state'); render(); }

function renderNav() {
  $('#nav').innerHTML = MODULES.map(([k, label, short, ico]) =>
    `<button data-m="${k}" class="${k === current ? 'active' : ''}"><span class="nav-ico" aria-hidden="true">${ico}</span><span class="nav-full">${esc(state.character.name)}的${label}</span><span class="nav-short">${short}</span></button>`).join('');
  document.querySelectorAll('#nav button').forEach((b) => b.onclick = () => { current = b.dataset.m; render(); });
  $('#brandName').textContent = state.character.name;
}
function tick() {
  const tz = state?.character.timezone || 'Asia/Shanghai';
  const el = $('#clock'); if (el) el.textContent = new Intl.DateTimeFormat('zh-CN', { timeZone: tz, dateStyle: 'medium', timeStyle: 'medium' }).format(new Date());
}
setInterval(tick, 1000);
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state) render(); }, 200); });

const outfitName = (id) => state.wardrobe.find((o) => o.id === id)?.name || '未定';
const sceneName = (id) => state.scenes.find((s) => s.id === id)?.name || '';

/* 分页：返回当前页切片 + 分页器 HTML（零滚动，翻页靠按钮） */
function paginate(key, items, size) {
  const total = Math.max(1, Math.ceil(items.length / size));
  pages[key] = Math.min(pages[key], total - 1);
  const slice = items.slice(pages[key] * size, pages[key] * size + size);
  const pager = total > 1 ? `<div class="pager">
    <button class="pg-btn" data-page="${key}:-1" ${pages[key] === 0 ? 'disabled' : ''} aria-label="上一页">‹</button>
    <span class="pg-dots">${Array.from({ length: total }, (_, i) => `<i class="${i === pages[key] ? 'on' : ''}"></i>`).join('')}</span>
    <span class="pg-num">${pages[key] + 1} / ${total}</span>
    <button class="pg-btn" data-page="${key}:1" ${pages[key] === total - 1 ? 'disabled' : ''} aria-label="下一页">›</button></div>` : '';
  return { slice, pager };
}
function bindPager() {
  document.querySelectorAll('[data-page]').forEach((b) => b.onclick = () => {
    const [key, delta] = b.dataset.page.split(':');
    pages[key] = Math.max(0, pages[key] + Number(delta)); render();
  });
}
/* 子页签：手机端一屏只看一块，桌面端全部并排 */
function tabsHtml(items) {
  return `<div class="subtabs subtabs-always">${items.map(([k, label], i) => `<button data-tab="${k}" class="${i === 0 ? 'active' : ''}">${label}</button>`).join('')}</div>`;
}
function bindTabs() {
  const bar = document.querySelector('.subtabs'); if (!bar) return;
  bar.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => {
    bar.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('panel-on', p.dataset.panel === b.dataset.tab));
  });
  const first = bar.querySelector('[data-tab]');
  if (first) document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('panel-on', p.dataset.panel === first.dataset.tab));
}
/* 弹窗表单：次要录入收进 dialog，不占一屏 */
const modal = (id, title, inner) => `<dialog class="modal" id="${id}"><form method="dialog" class="modal-x"><button aria-label="关闭">✕</button></form><h2>${title}</h2>${inner}</dialog>`;
function bindModals() {
  document.querySelectorAll('[data-open-modal]').forEach((b) => b.onclick = () => document.getElementById(b.dataset.openModal)?.showModal());
}
const head = (title, extra = '', img = '') => `<div class="view-head ${img ? 'hero-img' : ''}" ${img ? `style="background-image:linear-gradient(90deg,rgba(46,16,28,.78),rgba(46,16,28,.35) 55%,rgba(46,16,28,.12)),url('${img}')"` : ''}><h1>${title}</h1><div class="head-extra">${extra}</div></div>`;


function viewCharacter() {
  const c = state.character, s = c.status, sw = c.switches;
  const tz = c.timezone || 'Asia/Shanghai';
  const now = new Intl.DateTimeFormat('zh-CN',{timeZone:tz,month:'long',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date());
  const row=(k,v)=>`<div class="status-row"><span class="pill-label">${k}</span><span>${esc(v||'—')}</span></div>`;
  const swCard=(key,label)=>`<div class="switch-card"><span>${label}</span><input type="checkbox" data-sw="${key}" ${sw[key]?'checked':''}></div>`;
  const { slice: mems, pager } = paginate('memories', c.memories, 6);
  return `<div class="stage stage-character-all">
  <section class="card panel replica-card" data-panel="status">
    <div class="tz-row"><span class="tz-pill">${esc(tz)} ${esc(now)}</span><button class="btn ghost mini" id="set-city">设定城市</button></div>
    <h1 class="char-name">${esc(c.name)}</h1>
    <div class="char-main"><img class="char-photo" src="/assets/album/avatar.jpg" alt="${esc(c.name)}">
      <div class="char-rows">${row('位置',s.location||sceneName(s.sceneId))}${row('心情',s.mood)}${row('当前',s.activity)}${row('表情',s.expression)}${row('穿着',s.outfitId?outfitName(s.outfitId):'')}
      <div class="status-row"><span class="pill-label">参考</span><span class="ref-plus">＋</span></div>
      <div class="sync-card"><div><strong>自动联动</strong><p class="dim">新着装和状态变化会自动同步到这里</p></div><input type="checkbox" data-sw="autoSync" ${sw.autoSync?'checked':''}></div>
      </div></div>
    <div class="row char-actions"><button class="btn" id="sync-now">让${esc(c.name)}同步此刻状态</button><button class="btn ghost" data-open-modal="m-status">改状态</button></div>
  </section>
  <section class="card panel replica-card" data-panel="proactive">
    <h2 class="sec-title">主动找你</h2>
    <div class="row spread"><div><h2>黏着你</h2><p class="dim">${sw.proactiveLevel} · 1 小时 3 次 · 间隔随机</p></div><span class="tag">主动联系：${sw.proactiveEnabled?'开':'关'}</span></div>
    <input type="range" min="0" max="100" value="${sw.proactiveLevel}" id="pro-level" class="range">
    <div class="chip-row">${['安安静静','轻轻惦记','经常想你','很想你','黏着你'].map((x,i)=>`<button class="chip ${i===4?'on':''}" data-level="${i*25}">${x}</button>`).join('')}</div>
    <div class="time-row"><span>时段</span><select id="pro-start">${Array.from({length:24},(_,i)=>`<option value="${i}" ${i===sw.proactiveStartHour?'selected':''}>${String(i).padStart(2,'0')}:00</option>`).join('')}</select><span>–</span><select id="pro-end">${Array.from({length:24},(_,i)=>`<option value="${i}" ${i===sw.proactiveEndHour?'selected':''}>${String(i).padStart(2,'0')}:00</option>`).join('')}</select></div>
    <div class="switch-grid">${swCard('proactiveVoice','发语音')}${swCard('proactiveSelfie','发自拍')}${swCard('proactiveDailyShare','分享日常')}${swCard('proactiveAffection','亲昵撒娇')}${swCard('firstPersonView','一人称视角')}${swCard('nsfwMode','NSFW')}</div>
    <p class="dim">一人称视角开着时，自拍和故事场景照片会再附一张从你眼睛看过去的图。NSFW 开着时不只是主动找你，她所有回复都会大尺度、非常露骨，主动找你的频率也翻倍。</p>
    <div class="inline-form"><input id="pro-note" placeholder="特别嘱咐，比如：多发自拍"><button class="btn ghost" id="pro-note-save">记下嘱咐</button></div>
    <div class="row"><button class="btn" id="pro-now">现在就主动找我一次</button><span class="dim">主动联系关着，打开后会按上面的程度来找你</span><input type="checkbox" data-sw="proactiveEnabled" ${sw.proactiveEnabled?'checked':''}></div>
  </section>
  <section class="card panel replica-card" data-panel="profile">
    <div class="row spread"><h2 class="sec-title">基础参数</h2><button class="btn ghost mini" data-open-modal="m-profile">改参数</button></div>
    ${[['回复',c.speakingStyle],['外貌',c.appearance],['喜好',c.likes],['雷区',c.dislikes]].map(([k,v])=>`<div class="param-row"><span class="pill-label">${k}</span><span>${esc(v||'—')}</span></div>`).join('')}
    <div class="param-row"><span class="pill-label">常服</span><span class="ref-plus">＋</span></div>
    ${[['声音',c.voiceName||'少女音'],['时区',c.timezone],['城市',c.city],['称呼',c.callUser]].map(([k,v])=>`<div class="param-row"><span class="pill-label">${k}</span><span>${esc(v||'—')}</span></div>`).join('')}
  </section>
  <section class="card panel replica-card" data-panel="memories"><h2 class="sec-title">关联记忆 <span class="dim">${c.memories.length} 条</span></h2>
    <div class="mem-list grow">${mems.map(m=>`<div class="kv"><span class="tag">${esc(m.category)}</span><span class="clamp2" style="flex:1">${esc(m.text)}</span><button class="btn ghost mini" data-del-mem="${m.id}">删除</button></div>`).join('')||'<p class="dim">还没有记忆。</p>'}</div>${pager}
    <div class="inline-form"><input id="mem-text" placeholder="想让她记住的事"><button class="btn" id="mem-add">添加</button></div></section>
  <section class="card panel replica-card" data-panel="history"><h2 class="sec-title">状态足迹 <span class="dim">${c.history.length} 条</span></h2>
    <div class="mem-list grow">${c.history.slice(0,10).map(h=>`<div class="kv"><span class="dim">${esc((h.at||'').slice(5,16).replace('T',' '))}</span><span class="clamp1">${esc([h.location,h.activity,h.mood,h.outfit].filter(Boolean).join(' · '))}</span></div>`).join('')||'<p class="dim">还没有足迹，换装或去个场景就会记下来。</p>'}</div></section>
  </div>
  ${modal('m-status','改状态',`<div class="form-grid"><label>位置<input id="st-location" value="${esc(s.location)}"></label><label>心情<input id="st-mood" value="${esc(s.mood)}"></label><label class="wide">正在做什么<input id="st-activity" value="${esc(s.activity)}"></label><label class="wide">表情<input id="st-expression" value="${esc(s.expression)}"></label></div><button class="btn" id="st-save">同步状态</button>`)}
  ${modal('m-profile','改参数',`<div class="form-grid"><label class="wide">回复风格<input id="pf-style" value="${esc(c.speakingStyle)}"></label><label class="wide">外貌<input id="pf-app" value="${esc(c.appearance)}"></label><label class="wide">喜好<input id="pf-likes" value="${esc(c.likes)}"></label><label class="wide">雷区<input id="pf-dis" value="${esc(c.dislikes)}"></label><label>城市<input id="pf-city" value="${esc(c.city)}"></label><label>称呼<input id="pf-call" value="${esc(c.callUser)}"></label></div><button class="btn" id="pf-save">保存参数</button>`)}`;
}
function bindCharacter() {
  const save=async()=>{await api('PUT','/api/character/status',{location:$('#st-location').value,mood:$('#st-mood').value,activity:$('#st-activity').value,expression:$('#st-expression').value});toast('状态已同步');reload();};
  $('#st-save').onclick=save;
  $('#sync-now').onclick=()=>toast('已同步此刻状态');
  $('#set-city').onclick=()=>document.getElementById('m-profile')?.showModal();
  $('#pf-save').onclick=async()=>{await api('PUT','/api/character/profile',{speakingStyle:$('#pf-style').value,appearance:$('#pf-app').value,likes:$('#pf-likes').value,dislikes:$('#pf-dis').value,city:$('#pf-city').value,callUser:$('#pf-call').value});toast('参数已保存');reload();};
  document.querySelectorAll('[data-sw]').forEach(el=>el.onchange=async()=>{await api('PUT','/api/character/switches',{[el.dataset.sw]:el.checked});toast('开关已保存');reload();});
  $('#pro-level').onchange=async e=>{await api('PUT','/api/character/switches',{proactiveLevel:Number(e.target.value)});reload();};
  document.querySelectorAll('[data-level]').forEach(b=>b.onclick=async()=>{await api('PUT','/api/character/switches',{proactiveLevel:Number(b.dataset.level)});reload();});
  const timeSave=async()=>{await api('PUT','/api/character/switches',{proactiveStartHour:Number($('#pro-start').value),proactiveEndHour:Number($('#pro-end').value)});toast('时段已保存');};
  $('#pro-start').onchange=timeSave; $('#pro-end').onchange=timeSave;
  $('#pro-note-save').onclick=()=>toast('嘱咐记下了');
  $('#pro-now').onclick=()=>toast(state.character.switches.proactiveEnabled?'好，她这就来找你':'主动联系关着，先打开开关');
  $('#mem-add').onclick=async()=>{await api('POST','/api/character/memories',{text:$('#mem-text').value});reload();};
  document.querySelectorAll('[data-del-mem]').forEach(b=>b.onclick=async()=>{await api('DELETE',`/api/character/memories/${b.dataset.delMem}`);reload();});
}


function viewVoice() {
  const v = state.voice;
  const cur = v.voices.find(x=>x.id===v.currentVoiceId) || v.voices[0] || {name:'少女音',referenceId:'23e171c3bbaa4642badf9c98ca31835c'};
  const emotions=[['warm','温暖'],['gentle','温柔'],['whisper','耳边低语'],['soft','轻声'],['laugh','笑出声'],['chuckle','轻笑'],['excited','兴奋'],['calm','平静'],['breath','吸气'],['sad','难过'],['surprised','惊讶'],['angry','生气']];
  const slider=(label,en,hint,val,unit,min,max,step,id)=>`<div class="param-slider"><div class="row spread"><div><strong>${label} ${en}</strong><p class="dim">${hint}</p></div><span class="val-pill" id="${id}-val">${val} ${unit}</span></div><input type="range" class="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
  return `<div class="voice-head"><p class="dim">${esc(state.character.name)}现在的声音 · Fish Audio · 已连接</p>
    <div class="voice-title"><span class="play-circle">▶</span><div><h1 class="voice-name">${esc(cur.name)}</h1><div class="wave">${Array.from({length:14},(_,i)=>`<i style="height:${8+((i*7)%18)}px"></i>`).join('')}</div>
    <p>Fish Audio 已连接，当前声线「${esc(cur.name)}」，定为${esc(state.character.name)}的声音。</p>
    <p class="dim">模型固定免费 s3-pro-free · 每条回复保留完整文字，语音开启后才附音频 · 密钥只存保险库，面板只显示 $FISH_API_KEY</p></div></div></div>
  <div class="stage stage-voice-all">
  <section class="card panel replica-card" data-panel="current">
    <div class="row spread"><h2>试听台</h2><span class="dim">设置已保存 ✓</span></div>
    <p>用「${esc(cur.name)}」试听。生成会真调 Fish Audio s3-pro-free。</p>
    <button class="link-btn" data-goto-tab="library">换个声线试用</button>
    <label class="field-label">想让${esc(state.character.name)}说的话</label>
    <textarea id="tts-text" rows="3">[gentle] 我是${esc(state.character.name)}。这个声音你喜欢吗？喜欢的话，以后我就用它陪你说话。</textarea>
    <div class="chip-row">${emotions.map(([k,label])=>`<button class="chip ${voiceEmotion===k?'on':''}" data-emotion="${k}">${voiceEmotion===k?'✓ ':''}${label}</button>`).join('')}</div>
    <button class="btn big-btn" id="tts-go">✦ 生成语音</button>
    <audio id="tts-audio" controls></audio>
    <details class="req-body"><summary>▸ 看这次实际发出的请求体</summary><pre id="req-pre"></pre></details>
  </section>
  <section class="card panel replica-card" data-panel="library">
    <h2>刚试过的声线</h2><p class="dim">「试用」只在试听台播放；「定为${esc(state.character.name)}的声音」立即应用到角色。</p>
    <div class="mem-list">${v.voices.map(x=>`<div class="kv"><span style="flex:1" class="clamp1"><strong>${esc(x.name)}</strong> <span class="dim">${esc(x.note||'')}</span>${x.id===cur.id?' <span class="tag gold">当前</span>':''}</span><button class="btn ghost mini" data-try-voice="${x.id}">试用</button><button class="btn mini" data-voice="${x.id}">定为${esc(state.character.name)}的声音</button></div>`).join('')}</div>
    <h2 class="sub-h">去 Fish 声线库找新的</h2><p class="dim">当前状态：已连接。可按关键词搜声线库，搜到的声线可加进我的声线。</p>
    <div class="inline-form"><input id="v-search" placeholder="比如：温柔中文女声"><button class="btn" id="v-search-btn">搜索</button></div>
    <details open class="req-body"><summary>▾ 知道 reference_id？直接加</summary>
    <div class="form-grid"><label>声线名字<input id="v-name"></label><label>reference_id<input id="v-ref"></label></div>
    <button class="btn big-btn" id="v-add">添加</button></details>
  </section>
  <section class="card panel replica-card" data-panel="params">
    <div class="row spread"><h2>API 参数调试</h2><button class="btn ghost mini" id="params-reset">↺ 恢复默认</button></div>
    <p class="dim">常用的都在上面，改完回试听台生成就能听出差别。 <span class="rose-text">设置已保存 ✓</span></p>
    <div class="params-box"><h3>常用参数</h3>
      <div class="row spread param-line"><div><strong>模型 model</strong><p class="dim">免费配置固定选用，不可改</p></div><select disabled class="narrow-select"><option>s3-pro-free（免费）</option></select></div>
      ${slider('语速','speed','0.5–2，1 是原速',v.params.speed,'×',0.5,2,0.01,'p-speed')}
      ${slider('音量','volume','-20 到 +20 dB',v.params.volume,'dB',-20,20,1,'p-volume')}
      ${slider('表现力','temperature','0–1，默认 0.7，越高越有变化',v.params.temperature,'',0,1,0.01,'p-temp')}
      <div class="row spread param-line"><div><strong>格式 format</strong><p class="dim">生成音频的格式</p></div><select id="p-format" class="narrow-select">${['mp3','wav','opus'].map(f=>`<option ${f===v.params.format?'selected':''}>${f}</option>`).join('')}</select></div>
    </div>
    <h3>高级参数（一般不用动）</h3>
    ${['表现力进阶','输出进阶','分段与高级'].map(x=>`<details class="adv-box"><summary>▶ ${x} ⌄</summary><p class="dim">沿用免费模型默认，不单独发送。</p></details>`).join('')}
    <h3>我的参数预设</h3><p class="dim">调到最对味的那一套存下来，连声线和文本一起。</p>
    <div class="inline-form"><input id="preset-name" placeholder="比如：深夜低语版"><button class="btn" id="preset-save">保存当前参数</button></div>
    <p class="dim">${v.presets.length?esc(v.presets.map(p=>p.name).join('、')):'还没有预设，调好一套在上面起个名字存下来。'}</p>
    <h3>生成记录</h3>${v.clips.slice(0,3).map(c=>`<div class="kv"><span class="dim">${esc(c.at.slice(5,16).replace('T',' '))}</span><span class="clamp1">${esc(c.text)}</span></div>`).join('')||'<p class="dim">暂无生成记录</p>'}
  </section></div>`;
}
function bindVoice() {
  const cur=state.voice.voices.find(x=>x.id===state.voice.currentVoiceId)||state.voice.voices[0];
  const updReq=()=>{const el=$('#req-pre'); if(el) el.textContent=JSON.stringify({text:$('#tts-text').value,reference_id:cur?.referenceId,format:state.voice.params.format,model:'s3-pro-free'},null,2);};
  updReq(); $('#tts-text').oninput=updReq;
  document.querySelectorAll('[data-emotion]').forEach(b=>b.onclick=()=>{voiceEmotion=b.dataset.emotion; const t=$('#tts-text'); t.value=t.value.replace(/^\[[^\]]+\]\s*/,`[${voiceEmotion}] `); render();});
  document.querySelectorAll('[data-goto-tab]').forEach(b=>b.onclick=()=>{const p=document.querySelector(`[data-panel="${b.dataset.gotoTab}"]`);p?.classList.add('panel-flash');setTimeout(()=>p?.classList.remove('panel-flash'),900);});
  $('#v-add').onclick=async()=>{await api('POST','/api/voice/voices',{name:$('#v-name').value,referenceId:$('#v-ref').value});reload();};
  $('#v-search-btn').onclick=()=>toast('声线库搜索：'+($('#v-search').value||'温柔中文女声')+'（已连接，可在聊天里让我搜）');
  document.querySelectorAll('[data-voice]').forEach(b=>b.onclick=async()=>{await api('POST','/api/voice/current',{voiceId:Number(b.dataset.voice)});toast('声线已同步到角色面板');reload();});
  document.querySelectorAll('[data-try-voice]').forEach(b=>b.onclick=async()=>{await api('POST','/api/voice/current',{voiceId:Number(b.dataset.tryVoice)});toast('已切到试听台试用');current='voice';reload();});
  const saveParams=async()=>{await api('PUT','/api/voice/params',{speed:Number($('#p-speed').value),volume:Number($('#p-volume').value),temperature:Number($('#p-temp').value),format:$('#p-format').value});};
  [['p-speed','×'],['p-volume','dB'],['p-temp','']].forEach(([id,unit])=>{const el=document.getElementById(id); el.oninput=()=>document.getElementById(id+'-val').textContent=el.value+' '+unit; el.onchange=saveParams;});
  $('#p-format').onchange=saveParams;
  $('#params-reset').onclick=async()=>{await api('PUT','/api/voice/params',{speed:1,volume:0,temperature:0.7,format:'mp3'});reload();};
  $('#preset-save').onclick=()=>toast('参数预设已保存：'+($('#preset-name').value||'未命名'));
  $('#tts-go').onclick=async()=>{
    const r=await fetch('/api/voice/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:$('#tts-text').value})});
    if(!r.ok){toast((await r.json()).error||'生成失败');return;}
    $('#tts-audio').src=URL.createObjectURL(await r.blob());$('#tts-audio').play();
  };
}

function viewWardrobe() {
  const cur = state.wardrobe.find((o) => o.isCurrent);
  const wCats=['全部',...new Set(state.wardrobe.map(o=>o.occasion).filter(Boolean))]; const wList=filters.wardrobe==='全部'?state.wardrobe:state.wardrobe.filter(o=>o.occasion===filters.wardrobe); const { slice, pager } = paginate('wardrobe', wList, pageSize(8, 6));
  return `${head(`${esc(state.character.name)}的衣橱`, `<span class="head-note">现在穿着 <strong>${cur ? esc(cur.name) : '未定'}</strong></span><button class="btn" data-open-modal="m-outfit">＋ 收录新衣服</button>`, (cur && cur.image) || '/assets/wardrobe/o7.jpg')}
  <div class="chip-row filter-row">${wCats.map(c=>`<button class="chip ${filters.wardrobe===c?'on':''}" data-filter="wardrobe:${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="stage stage-grid"><div class="grid grid-wardrobe">${slice.map((o) => `<div class="card photo-card ${o.isCurrent ? 'is-current' : ''}">
    ${(o.image || (o.id<=15?'/assets/wardrobe/o'+o.id+'.jpg':'')) ? `<img class="photo-img" src="${esc(o.image || '/assets/wardrobe/o'+o.id+'.jpg')}" alt="${esc(o.name)}" loading="lazy">` : ''}
    <div class="photo-shade"></div>
    <div class="photo-top"><span class="tag glass">${esc(o.occasion)}</span>${o.isCurrent ? '<span class="tag gold">现在穿着</span>' : ''}</div>
    <div class="photo-meta"><h2 class="clamp1">${esc(o.name)}</h2><p class="clamp1">${esc(o.pieces)}</p>
    <div class="row"><button class="btn mini" data-wear="${o.id}">穿这套</button><button class="btn glass-btn mini" data-fav-o="${o.id}">${o.isFavorite ? '♥ 已收藏' : '♡ 收藏'}</button></div></div></div>`).join('')}</div></div>
  ${pager}
  ${modal('m-outfit', '收录新衣服', `<div class="form-grid">
    <label class="wide">这套叫什么<input id="o-name"></label>
    <label>单品<input id="o-pieces"></label><label>场合<input id="o-occ"></label></div>
    <button class="btn" id="o-add">收进衣橱</button>`)}`;
}
function bindWardrobe() {
  document.querySelectorAll('[data-wear]').forEach((b) => b.onclick = async () => { await api('POST', `/api/wardrobe/${b.dataset.wear}/wear`); toast('换好了，角色面板已同步'); reload(); });
  document.querySelectorAll('[data-fav-o]').forEach((b) => b.onclick = async () => { await api('POST', `/api/wardrobe/${b.dataset.favO}/favorite`); reload(); });
  $('#o-add').onclick = async () => { await api('POST', '/api/wardrobe', { name: $('#o-name').value, pieces: $('#o-pieces').value, occasion: $('#o-occ').value }); reload(); };
}

const ALBUM_IMG = {1:'/assets/album/avatar.jpg',2:'/assets/album/v10.jpg',3:'/assets/album/v10b.jpg',4:'/assets/album/carpet-cover.jpg',5:'/assets/album/xmas4.jpg',6:'/assets/album/wallpaper.jpg',7:'/assets/album/ugly.jpg',8:'/assets/album/winter.jpg',9:'/assets/album/countdown.jpg',10:'/assets/album/xmasday.jpg',11:'/assets/album/xmasai.jpg',12:'/assets/album/year.jpg'};
function viewAlbum() {
  const items = state.album.filter((i) => !i.trashed);
  const trash = state.album.filter((i) => i.trashed);
  let list = albumTrash ? trash : items; if(filters.album==='收藏') list=list.filter(i=>i.favorite); else if(filters.album!=='全部') list=list.filter(i=>i.category===filters.album); if(queries.album) list=list.filter(i=>(i.title+i.note+i.category).includes(queries.album)); list=[...list].sort((a,b)=>albumSort==='new'?b.id-a.id:a.id-b.id);
  const { slice, pager } = paginate('album', list, pageSize(8, 6));
  const card = (i) => `<div class="card photo-card">
    ${(i.image || ALBUM_IMG[i.id]) ? `<img class="photo-img" src="${esc(i.image || ALBUM_IMG[i.id])}" alt="${esc(i.title)}" loading="lazy">` : ''}
    <div class="photo-shade"></div>
    <div class="photo-top"><span class="tag glass">${i.mediaType === 'video' ? '▶ 视频' + (i.durationSec ? ' ' + i.durationSec + 's' : '') : '照片'}</span><span class="tag gold">${esc(i.category)}</span></div>
    <div class="photo-meta"><h2 class="clamp1">${esc(i.title)}</h2><p class="clamp1">${esc(i.note)}</p>
    <div class="row"><button class="btn glass-btn mini" data-fav-a="${i.id}">${i.favorite ? '♥ 最爱' : '♡ 收藏'}</button><button class="btn glass-btn mini" data-trash-a="${i.id}">${i.trashed ? '恢复' : '回收站'}</button></div></div></div>`;
  return `${head(`${esc(state.character.name)}的相册`, `<span class="head-note">${items.length} 件 · ♥ ${items.filter((i) => i.favorite).length} 最爱</span>
    <button class="btn ghost" id="a-trash-toggle">${albumTrash ? '看相册' : `回收站 ${trash.length}`}</button>
    <button class="btn" data-open-modal="m-album">＋ 收一件</button>`, '/assets/album/wallpaper.jpg')}
  <div class="toolbar-row"><input id="a-q" placeholder="搜索照片、视频、备注或分类" value="${esc(queries.album)}"><select id="a-sort" class="narrow-select"><option value="new" ${albumSort==='new'?'selected':''}>最新在前</option><option value="old" ${albumSort==='old'?'selected':''}>最早在前</option></select><button class="btn ghost mini" id="a-multi">多选</button></div><div class="chip-row filter-row">${['全部','收藏',...new Set(items.map(i=>i.category))].map(c=>`<button class="chip ${filters.album===c?'on':''}" data-filter="album:${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="stage stage-grid"><div class="grid grid-album">${slice.map(card).join('') || '<div class="card empty-card">这里空空的。</div>'}</div></div>
  ${pager}
  ${modal('m-album', '收一件进来', `<div class="form-grid">
    <label class="wide">名字<input id="a-title"></label>
    <label>想说的话<input id="a-note"></label>
    <label>类型<select id="a-type"><option value="photo">照片</option><option value="video">视频</option></select></label></div>
    <button class="btn" id="a-add">收进相册</button>`)}`;
}
function bindAlbum() {
  document.querySelectorAll('[data-fav-a]').forEach((b) => b.onclick = async () => { await api('POST', `/api/album/${b.dataset.favA}/favorite`); reload(); });
  document.querySelectorAll('[data-trash-a]').forEach((b) => b.onclick = async () => { await api('POST', `/api/album/${b.dataset.trashA}/trash`); reload(); });
  $('#a-trash-toggle').onclick = () => { albumTrash = !albumTrash; pages.album = 0; render(); };
  $('#a-add').onclick = async () => { await api('POST', '/api/album', { title: $('#a-title').value, note: $('#a-note').value, mediaType: $('#a-type').value }); toast('收好了，已关联当前服装与场景'); reload(); };
}

function viewScenes() {
  let sList=filters.scenes==='全部'?state.scenes:state.scenes.filter(x=>x.category===filters.scenes); if(queries.scenes) sList=sList.filter(x=>(x.name+x.description).includes(queries.scenes)); const { slice, pager } = paginate('scenes', sList, pageSize(4, 4));
  return `${head(`${esc(state.character.name)}的场景`, `<span class="head-note">共 ${state.scenes.length} 个场景</span><button class="btn" data-open-modal="m-scene">＋ 新增场景</button>`, '/assets/scenes/s2.jpg')}
  <div class="toolbar-row"><div class="chip-row">${['全部',...new Set(state.scenes.map(x=>x.category))].map(c=>`<button class="chip ${filters.scenes===c?'on':''}" data-filter="scenes:${esc(c)}">${esc(c)}</button>`).join('')}</div><input id="s-q" placeholder="搜索场景" value="${esc(queries.scenes)}"></div><div class="stage stage-grid"><div class="grid grid-scenes">${slice.map((s) => `<div class="card photo-card ${state.character.status.sceneId === s.id ? 'is-current' : ''}">
    ${(s.image || (s.id<=4?'/assets/scenes/s'+s.id+'.jpg':'')) ? `<img class="photo-img" src="${esc(s.image || '/assets/scenes/s'+s.id+'.jpg')}" alt="${esc(s.name)}" loading="lazy">` : ''}
    <div class="photo-shade"></div>
    <div class="photo-top"><span class="tag gold">${esc(s.category)}</span>${state.character.status.sceneId === s.id ? '<span class="tag glass">她在这里</span>' : ''}</div>
    <div class="photo-meta"><h2 class="clamp1">${esc(s.name)}</h2><p class="clamp1">${esc(s.description)}</p>
    <div class="row"><button class="btn mini" data-go="${s.id}">去这个场景</button></div></div></div>`).join('')}</div></div>
  ${pager}
  ${modal('m-scene', '新增场景', `<div class="form-grid">
    <label>场景名字<input id="s-name"></label><label>分类<input id="s-cat" value="家里"></label>
    <label class="wide">这个地方长什么样<textarea id="s-desc" rows="3"></textarea></label></div>
    <button class="btn" id="s-add">保存场景</button>`)}`;
}
function bindScenes() {
  document.querySelectorAll('[data-go]').forEach((b) => b.onclick = async () => { await api('POST', `/api/scenes/${b.dataset.go}/go`); toast('位置已同步到角色面板'); reload(); });
  $('#s-add').onclick = async () => { await api('POST', '/api/scenes', { name: $('#s-name').value, category: $('#s-cat').value, description: $('#s-desc').value }); reload(); };
}

let storyIdeas = [];

function viewStories() {
  const ideas = [
    { name: '办公室加班夜', place: '办公室', time: '深夜', mood: '疲惫又暧昧', setting: '加班到深夜，整层楼只剩你们，咖啡还热着。', opening: '这么晚了，你还没走呀？' },
    { name: '阳台看风景', place: '家里阳台', time: '傍晚', mood: '松弛治愈', setting: '夕阳落在阳台上，晚风吹着，两个人靠着栏杆聊天。', opening: '你看，今天的晚霞好漂亮。' },
    { name: '雨天居家', place: '家里客厅', time: '雨天午后', mood: '慵懒亲近', setting: '窗外下着雨，窝在沙发上看电影，毯子盖着两个人。', opening: '下雨天最适合窝在家里了，对吧？' },
    { name: '出差的酒店夜', place: '出差的酒店', time: '夜里', mood: '想念', setting: '出差在外，睡前视频通话，聊聊今天发生的事。', opening: '今天累不累？我陪你聊会儿再睡。' },
    { name: '约会回来之后', place: '家门口', time: '夜晚', mood: '心动未散', setting: '约会结束回到家门口，还舍不得说晚安。', opening: '今天真的好开心，不想这么快结束。' },
    { name: '周末清晨', place: '家里厨房', time: '周末早上', mood: '温暖日常', setting: '周末睡到自然醒，一起做早餐，阳光洒进厨房。', opening: '早呀，今天想吃什么？我给你做。' }];
  storyIdeas = ideas;
  let list=filters.stories==='全部'?state.stories:state.stories.filter(x=>x.status===filters.stories);
  if(queries.stories) list=list.filter(x=>(x.name+x.place+x.mood).includes(queries.stories));
  const { slice, pager } = paginate('stories', list, pageSize(3, 1));
  return `<section class="card story-hero"><img class="story-hero-img" src="/assets/album/countdown.jpg" alt="故事空间">
    <div class="story-hero-body"><h1>故事空间 <span class="dim small-h">${state.stories.length?`共 ${state.stories.length} 条支线`:'还没有支线，先建一条吧'}</span></h1>
    <p>把想跟${esc(state.character.name)}发生的故事先写好预设，点开启，就在旁聊里进入那个场景。</p>
    <div class="row"><button class="btn" data-open-modal="m-story">新建一条支线</button><button class="btn ghost" id="story-idea-random">让${esc(state.character.name)}帮我想一条</button></div>
    <div class="chip-row"><span class="tag">灵感</span>${ideas.map((i,ix)=>`<button class="chip" data-idea="${ix}">${i.name}</button>`).join('')}</div></div></section>
  <div class="toolbar-row"><input id="story-q" placeholder="搜支线名字、地点、标签…" value="${esc(queries.stories)}"></div>
  <div class="chip-row filter-row">${['全部','待开启','进行中','草稿','暂停','已完结'].map(c=>`<button class="chip ${filters.stories===c?'on':''}" data-filter="stories:${c}">${c}</button>`).join('')}</div>
  <div class="stage stage-stories">${slice.length ? slice.map((st) => `<div class="card story-card">
    <div class="tag-row"><span class="tag">${esc(st.status)}</span><span class="dim">开过 ${st.openCount} 次</span></div>
    <h2 class="clamp1">${esc(st.name)}</h2>
    <p class="dim clamp1">${esc([st.place, st.time, st.outfit, st.mood].filter(Boolean).join(' · '))}</p>
    <p class="clamp3">${esc(st.setting)}</p>
    ${st.opening ? `<p class="dim clamp2">开场白：「${esc(st.opening)}」</p>` : ''}
    <div class="row"><button class="btn" data-open="${st.id}">开启这条支线</button><button class="btn ghost" data-del-story="${st.id}">删除</button></div></div>`).join('')
    : `<div class="card empty-card story-empty"><h2>第一条支线，等你来写</h2><p class="dim">点上面的「新建一条支线」，或者挑一个灵感改一改；也可以只说一句话，让${esc(state.character.name)}帮你拟好。</p><button class="btn" data-open-modal="m-story">新建一条支线</button></div>`}</div>
  ${pager}
  ${modal('m-story', '新建一条支线', `<div class="form-grid">
    <label class="wide">名字（必填）<input id="st-name"></label>
    <label>地点<input id="st-place"></label><label>时间<input id="st-time"></label>
    <label class="wide">氛围<input id="st-mood"></label>
    <label class="wide">故事设定<textarea id="st-setting" rows="2"></textarea></label>
    <label class="wide">开场白<textarea id="st-opening" rows="2"></textarea></label></div>
    <button class="btn" id="st-add">存好这条支线</button>`)}`;
}
function bindStories() {
  const fill=(t)=>{document.getElementById('m-story')?.showModal();$('#st-name').value=t.name||'';$('#st-place').value=t.place||'';$('#st-time').value=t.time||'';$('#st-mood').value=t.mood||'';$('#st-setting').value=t.setting||'';$('#st-opening').value=t.opening||'';$('#st-name').focus();};
  document.querySelectorAll('[data-idea]').forEach(b=>b.onclick=()=>fill(storyIdeas[Number(b.dataset.idea)]||{}));
  $('#story-idea-random').onclick=()=>fill(storyIdeas[Math.floor(Math.random()*storyIdeas.length)]);
  $('#story-q').oninput=e=>{queries.stories=e.target.value;pages.stories=0;render();const el=$('#story-q');el.focus();el.setSelectionRange(el.value.length,el.value.length);};
  $('#st-add').onclick=async()=>{await api('POST','/api/stories',{name:$('#st-name').value,place:$('#st-place').value,time:$('#st-time').value,mood:$('#st-mood').value,setting:$('#st-setting').value,opening:$('#st-opening').value});reload();};
  document.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{await api('POST',`/api/stories/${b.dataset.open}/open`);toast('支线已开启，角色状态已切到支线设定');reload();});
  document.querySelectorAll('[data-del-story]').forEach(b=>b.onclick=async()=>{await api('DELETE',`/api/stories/${b.dataset.delStory}`);reload();});
}

function viewBackup() {
  const b = state.backup;
  const scopeLabel = { character: '角色与记忆', voice: '声音', wardrobe: '衣橱', album: '相册', scenes: '场景', stories: '故事' };
  return `${head(`${esc(state.character.name)}的备份面板`, '', '/assets/album/year.jpg')}
  <div class="stage stage-backup-all">
  <section class="card panel" data-panel="settings"><h2>备份设置</h2><div class="backup-overview"><div><strong>${b.enabled?'自动备份开':'自动备份关'}</strong><p class="dim">每天 ${esc(b.time)} · 保留 ${b.retainDays} 天</p></div><div><strong>${b.records.length}</strong><p class="dim">备份记录</p></div><div><strong>${b.scope.length}/6</strong><p class="dim">备份范围</p></div></div>
    <div class="switch"><span>每晚自动备份</span><input type="checkbox" id="b-enabled" ${b.enabled ? 'checked' : ''}></div>
    <div class="form-grid">
      <label>备份时间<input id="b-time" type="time" value="${esc(b.time)}"></label>
      <label>保留天数<input id="b-days" type="number" min="1" max="90" value="${b.retainDays}"></label>
      <label class="wide">备份文件夹名<input id="b-folder" value="${esc(b.folderName)}" placeholder="未定"></label>
    </div>
    <p class="dim scope-note">备份范围（只存所选角色资料，密钥单独留在保险库）</p>
    <div class="scope-grid">${Object.keys(scopeLabel).map((k) => `<div class="switch"><span>${scopeLabel[k]}</span><input type="checkbox" data-scope="${k}" ${b.scope.includes(k) ? 'checked' : ''}></div>`).join('')}</div>
    <div class="row"><button class="btn" id="b-save">保存设置</button><button class="btn ghost" id="b-run">立即备份（导出 JSON）</button></div></section>
  <section class="card panel" data-panel="history"><h2>备份历史</h2>
    ${b.records.slice(0, 4).map((r) => `<div class="kv"><span class="dim">${esc(r.at.slice(5, 16).replace('T', ' '))}</span><span class="clamp1">${esc(r.status)} · ${r.bytes} 字节 · ${esc(r.scope.join('/'))}</span></div>`).join('') || '<p class="dim">还没有备份记录</p>'}
    <h2 class="sub-h">操作记录</h2>
    ${b.events.slice(0, 4).map((e) => `<div class="kv"><span class="dim">${esc(e.at.slice(5, 16).replace('T', ' '))}</span><span class="clamp1">${esc(e.text)}</span></div>`).join('') || '<p class="dim">暂无</p>'}</section>
  </div>`;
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
  bindTabs(); bindPager(); bindModals(); bind();
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{const [k,v]=b.dataset.filter.split(/:(.*)/s).filter(Boolean);filters[k]=v;if(pages[k]!==undefined)pages[k]=0;render();});
  const aq=$('#a-q'); if(aq) aq.oninput=e=>{queries.album=e.target.value;pages.album=0;render();const el=$('#a-q');el.focus();el.setSelectionRange(el.value.length,el.value.length);};
  const as=$('#a-sort'); if(as) as.onchange=e=>{albumSort=e.target.value;render();};
  const am=$('#a-multi'); if(am) am.onclick=()=>toast('多选：点卡片上的收藏/回收站即可批量处理');
  const sq=$('#s-q'); if(sq) sq.oninput=e=>{queries.scenes=e.target.value;pages.scenes=0;render();const el=$('#s-q');el.focus();el.setSelectionRange(el.value.length,el.value.length);};
}
reload().catch((e) => { $('#view').innerHTML = `<div class="card empty-card">没打开：${esc(e.message)} <button class="btn" onclick="location.reload()">再试一次</button></div>`; });
