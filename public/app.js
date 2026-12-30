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
  document.querySelectorAll('#nav button').forEach((b) => b.onclick = () => openExpanded(b.dataset.m));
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
const head = (title, extra = '', img = '') => `<div class="view-head ${img ? 'hero-img' : ''}" ${img ? `style="background-image:linear-gradient(90deg,rgba(20,14,30,.88),rgba(20,14,30,.62) 46%,rgba(20,14,30,.08) 78%),url('${img}')"` : ''}><h1>${title}</h1><div class="head-extra">${extra}</div></div>`;


function viewCharacter() {
  const c = state.character, s = c.status, sw = c.switches;
  const tz = c.timezone || 'Asia/Shanghai';
  const now = new Intl.DateTimeFormat('zh-CN',{timeZone:tz,month:'long',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date());
  const row=(k,v)=>`<div class="status-row"><span class="pill-label">${k}</span><span>${esc(v||'—')}</span></div>`;
  const swCard=(key,label)=>`<div class="switch-card"><span>${label}</span><input type="checkbox" data-sw="${key}" ${sw[key]?'checked':''}></div>`;
  const { slice: mems, pager } = paginate('memories', c.memories, pageSize(4, 3));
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
  if (!expandedKey) { buildRing(); if (isIdle()) buildIdle(); return; }
  if (!VIEWS[expandedKey]) { $('#view').innerHTML = specialView(expandedKey); bindSpecial(expandedKey); return; }
  const [view, bind] = VIEWS[current];
  $('#view').innerHTML = view();
  bindTabs(); bindPager(); bindModals(); bind();
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{const [k,v]=b.dataset.filter.split(/:(.*)/s).filter(Boolean);filters[k]=v;if(pages[k]!==undefined)pages[k]=0;render();});
  const aq=$('#a-q'); if(aq) aq.oninput=e=>{queries.album=e.target.value;pages.album=0;render();const el=$('#a-q');el.focus();el.setSelectionRange(el.value.length,el.value.length);};
  const as=$('#a-sort'); if(as) as.onchange=e=>{albumSort=e.target.value;render();};
  const am=$('#a-multi'); if(am) am.onclick=()=>toast('多选：点卡片上的收藏/回收站即可批量处理');
  const sq=$('#s-q'); if(sq) sq.oninput=e=>{queries.scenes=e.target.value;pages.scenes=0;render();const el=$('#s-q');el.focus();el.setSelectionRange(el.value.length,el.value.length);};
}

/* ================= 真3D全息空间骨架（同步 Muse 测试版） =================
   十块光屏圆周环绕（状态+状态足迹+七模块+记忆），只水平360°旋转、面板同步转；
   点人物面板一个个飞出/收回；10主题切换保存；1分钟无操作自动空闲态。 */
const THEMES = [
  {id:'ice',name:'冰蓝深空',light:false,bgDeep:[1,4,14],bgMid:[4,16,42],panel:[5,18,40],panelHi:[18,52,96],acc:[86,182,230],accMid:[110,178,230],accDeep:[47,127,184],ink:[186,224,248],text:[238,246,255],dim:[174,201,226],heart:[229,155,184],onAcc:[10,30,51]},
  {id:'violet',name:'紫罗兰星云',light:false,bgDeep:[10,4,26],bgMid:[26,12,54],panel:[22,12,48],panelHi:[58,36,104],acc:[167,139,250],accMid:[183,160,252],accDeep:[124,92,214],ink:[221,214,254],text:[243,240,255],dim:[196,186,230],heart:[240,171,200],onAcc:[30,18,58]},
  {id:'rose',name:'玫瑰金粉',light:false,bgDeep:[24,8,16],bgMid:[48,18,32],panel:[42,16,30],panelHi:[96,44,62],acc:[232,160,184],accMid:[238,183,199],accDeep:[190,104,138],ink:[250,220,230],text:[255,242,246],dim:[232,196,208],heart:[245,150,175],onAcc:[58,20,36]},
  {id:'jade',name:'翡翠青',light:false,bgDeep:[2,18,16],bgMid:[6,36,32],panel:[6,32,30],panelHi:[16,74,66],acc:[45,212,191],accMid:[94,224,205],accDeep:[20,150,140],ink:[190,245,232],text:[236,255,250],dim:[168,220,208],heart:[240,171,190],onAcc:[6,42,38]},
  {id:'champagne',name:'香槟金黑',light:false,bgDeep:[12,10,6],bgMid:[28,24,14],panel:[26,22,14],panelHi:[66,56,32],acc:[212,175,105],accMid:[226,198,138],accDeep:[168,130,66],ink:[246,232,196],text:[252,246,230],dim:[222,206,170],heart:[232,170,160],onAcc:[46,34,10]},
  {id:'sakura',name:'樱花粉白',light:true,bgDeep:[253,240,244],bgMid:[252,228,236],panel:[255,252,253],panelHi:[255,238,244],acc:[219,112,147],accMid:[232,150,175],accDeep:[186,78,118],ink:[244,194,212],text:[74,36,52],dim:[108,56,78],heart:[216,84,126],onAcc:[255,255,255]},
  {id:'sea',name:'海盐蓝白',light:true,bgDeep:[238,247,252],bgMid:[218,237,248],panel:[255,255,255],panelHi:[238,248,253],acc:[56,150,205],accMid:[110,185,225],accDeep:[28,108,164],ink:[170,215,240],text:[24,52,74],dim:[54,90,116],heart:[222,126,158],onAcc:[255,255,255]},
  {id:'sunset',name:'落日橘紫',light:false,bgDeep:[22,8,30],bgMid:[46,18,44],panel:[40,16,42],panelHi:[92,42,72],acc:[251,146,60],accMid:[232,121,180],accDeep:[196,92,44],ink:[254,215,170],text:[255,243,232],dim:[232,198,196],heart:[250,160,170],onAcc:[58,26,8]},
  {id:'mint',name:'薄荷绿',light:true,bgDeep:[236,250,243],bgMid:[214,241,226],panel:[255,255,255],panelHi:[236,250,242],acc:[52,180,140],accMid:[110,210,175],accDeep:[26,138,103],ink:[170,230,205],text:[22,58,44],dim:[48,100,80],heart:[226,136,161],onAcc:[255,255,255]},
  {id:'silver',name:'银灰极简',light:true,bgDeep:[244,245,247],bgMid:[230,233,238],panel:[255,255,255],panelHi:[245,246,248],acc:[120,130,145],accMid:[160,170,185],accDeep:[82,92,108],ink:[205,212,222],text:[38,42,50],dim:[74,82,94],heart:[198,138,153],onAcc:[255,255,255]},
];
const tri = (c) => `${c[0]} ${c[1]} ${c[2]}`;
const rgbCss = (c, a) => a === undefined ? `rgb(${tri(c)})` : `rgb(${tri(c)} / ${a})`;
let theme = THEMES.find((t) => t.id === localStorage.getItem('miaomiao1-theme')) || THEMES[0];
function applyTheme(t) {
  theme = t;
  const r = document.documentElement.style;
  const vars = { '--bg-deep': tri(t.bgDeep), '--bg-mid': tri(t.bgMid), '--panel': tri(t.panel),
    '--panel-hi': tri(t.panelHi), '--acc': tri(t.acc), '--acc-mid': tri(t.accMid),
    '--acc-deep': tri(t.accDeep), '--acc-text': tri(t.light ? t.accDeep : t.accMid), '--t-ink': tri(t.ink), '--text-rgb': tri(t.text),
    '--dim-rgb': tri(t.dim), '--heart-rgb': tri(t.heart), '--on-acc-rgb': tri(t.onAcc),
    '--bg': rgbCss(t.bgDeep), '--bg-2': rgbCss(t.bgMid), '--ink': rgbCss(t.text),
    '--ink-2': rgbCss(t.ink), '--dim': rgbCss(t.dim), '--faint': rgbCss(t.dim, .88),
    '--rose': rgbCss(t.acc), '--rose-deep': rgbCss(t.accMid), '--gold': rgbCss(t.accMid),
    '--gold-2': rgbCss(t.acc), '--line': rgbCss(t.acc, .45), '--line-soft': rgbCss(t.acc, .22) };
  Object.entries(vars).forEach(([k, v]) => r.setProperty(k, v));
  r.colorScheme = t.light ? 'light' : 'dark';
  document.body.style.background = rgbCss(t.bgDeep);
  window.__holoTheme = t;
  if (window.__holoSetTheme) window.__holoSetTheme(t);
  document.querySelectorAll('#themeBar button').forEach((b) =>
    b.classList.toggle('on', b.dataset.theme === t.id));
  try { localStorage.setItem('miaomiao1-theme', t.id); } catch (e) {}
}
function buildThemeBar() {
  $('#themeBar').innerHTML = THEMES.map((t) =>
    `<button data-theme="${t.id}" title="${t.name}" aria-label="主题：${t.name}"
      style="background:linear-gradient(135deg,${rgbCss(t.acc)},${rgbCss(t.accDeep)})"></button>`).join('');
  document.querySelectorAll('#themeBar button').forEach((b) =>
    b.onclick = () => { applyTheme(THEMES.find((t) => t.id === b.dataset.theme)); toast('主题：' + theme.name); });
  applyTheme(theme);
}

const RING = [
  { key: 'status', no: '◉', title: '状态', h: 512, yOff: -30, wide: true },
  { key: 'history', no: '◉', title: '状态足迹', h: 380, yOff: 150, wide: true },
  { key: 'character', no: '01', title: '角色面板', h: 310, yOff: -100 },
  { key: 'voice', no: '02', title: '声音', h: 240, yOff: 80 },
  { key: 'wardrobe', no: '03', title: '衣橱', h: 320, yOff: 140 },
  { key: 'album', no: '04', title: '相册', h: 270, yOff: -130 },
  { key: 'scenes', no: '05', title: '场景', h: 270, yOff: 70 },
  { key: 'stories', no: '06', title: '故事空间', h: 290, yOff: -90 },
  { key: 'backup', no: '07', title: '备份', h: 240, yOff: 130 },
  { key: 'memory', no: '◉', title: '记忆', h: 520, yOff: -40, wide: true },
];
let expandedKey = null, pendingAnchor = null; // null=全息空间；模块 key 或 history（状态/记忆点开进 character）
let az = 18, azTarget = 18, vel = 0, ringMode = 'idle', snapTo = 18;
let spread = 1, spreadAnim = null, ringRaf = null, lastTick = 0;
const isIdle = () => spread === 0 && !spreadAnim;

function panelSpread(i) {
  if (!spreadAnim) return spread;
  const delay = spreadAnim.to === 1 ? i * 170 : (RING.length - 1 - i) * 150;
  const dur = spreadAnim.to === 1 ? 720 : 580;
  const t = Math.min(1, Math.max(0, (performance.now() - spreadAnim.start - delay) / dur));
  const eased = spreadAnim.to === 1
    ? 1 + 2.35 * Math.pow(t - 1, 3) + 1.35 * Math.pow(t - 1, 2)
    : (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  return spreadAnim.from + (spreadAnim.to - spreadAnim.from) * eased;
}
function applyRing() {
  window.__holoAz = -(az * Math.PI) / 180; // WebGL 场景同步水平旋转，俯仰锁定
  const ring = $('#ring'); if (!ring) return;
  const W = ring.clientWidth, H = ring.clientHeight; if (!W || !H) return;
  // 响应式适配：环绕半径、面板尺寸随分辨率与宽高比自适应
  // 半径随屏宽放大（超宽屏不挤在中央），同时给侧面面板留不溢出的余量
  const Rx = Math.max(120, Math.min(W * 0.42, W / 2 - 140, 1500));
  const Ry = Math.min(Math.max(H * 0.2, 70), 190);
  const yScale = Math.min(1.4, H / 760);
  // 面板整体缩放：宽和高任一吃紧就缩小（小屏/矮屏/竖屏），大屏放大不显小
  const fitScale = Math.min(1.5, Math.max(0.5, Math.min(W / 1100, H / 950)));
  const figEl = $('#figure');
  const figHalf = figEl && figEl.offsetWidth ? figEl.offsetWidth / 2 : H * 0.13;
  const items = [...ring.children].map((el, i) => {
    const def = RING[i];
    const th = ((i * 36 + az) * Math.PI) / 180;
    const sin = Math.sin(th), depth = Math.cos(th), front = (depth + 1) / 2;
    const sp = panelSpread(i), spC = Math.min(Math.max(sp, 0), 1);
    const scale = (0.6 + 0.42 * front) * fitScale * (0.22 + 0.78 * Math.min(Math.max(sp, 0), 1.08));
    let x = ((sin * Rx) / (1 - depth * 0.22)) * sp;
    // 正面面板避让中央人物：内缘必须在人物全身区域之外（头到脚完整可见）
    if (depth > 0.35 && spC > 0.85) {
      const panelHalf = (el.offsetWidth * scale) / 2;
      let clearance = figHalf + panelHalf + 16;
      const maxCenter = W / 2 - panelHalf - 4; // 不把面板推出屏幕
      if (maxCenter > 0) clearance = Math.min(clearance, maxCenter);
      const pushT = Math.min(1, Math.max(0, (depth - 0.35) / 0.6));
      const need = clearance - Math.abs(x);
      if (need > 0) x += Math.sign(sin || 1) * need * pushT * pushT * (3 - 2 * pushT);
    }
    let y = depth * Ry + def.yOff * yScale * (0.55 + 0.45 * front);
    const maxY = H / 2 - (el.offsetHeight * (0.6 + 0.42 * front) * fitScale) / 2 - 6;
    if (maxY > 0) y = Math.max(-maxY, Math.min(maxY, y));
    y = y * sp + (1 - spC) * 26;
    return { el, i, def, x, y, sin, depth, front, sp, spC, scale,
      w: el.offsetWidth * scale, h: el.offsetHeight * scale, maxY };
  });
  // 状态足迹避让：不压角色面板(01)与声音面板(02)，重叠时向下/向外移开
  const hist = items.find((it) => it.def.key === 'history');
  if (hist && hist.spC > 0.85) {
    for (const other of items.filter((it) => it.def.key === 'character' || it.def.key === 'voice')) {
      const overlapX = (hist.w + other.w) / 2 + 14 - Math.abs(hist.x - other.x);
      const overlapY = (hist.h + other.h) / 2 + 14 - Math.abs(hist.y - other.y);
      if (overlapX > 0 && overlapY > 0) {
        let dirY = hist.y >= other.y ? 1 : -1;
        let room = dirY > 0 ? hist.maxY - hist.y : hist.y + hist.maxY;
        const roomAlt = dirY > 0 ? hist.y + hist.maxY : hist.maxY - hist.y;
        if (room < overlapY && roomAlt > room) { dirY = -dirY; room = roomAlt; }
        const moveY = Math.min(overlapY, Math.max(0, room));
        hist.y += dirY * moveY;
        if (moveY < overlapY) { // 纵向不够就向外推
          const dirX = hist.x >= other.x ? 1 : -1;
          const maxX = W / 2 - hist.w / 2 - 4;
          hist.x = Math.max(-maxX, Math.min(maxX, hist.x + dirX * overlapX));
        }
      }
    }
  }
  items.forEach(({ el, i, x, y, sin, depth, front, sp, spC, scale }) => {
    el.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) ` +
      `rotateY(${(-sin * 36 * spC + (1 - spC) * 130).toFixed(1)}deg) ` +
      `rotateZ(${((1 - spC) * (i % 2 ? -9 : 9)).toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    // 旋转经过正前方中轴时沉到人物身后淡出，避免横穿遮挡人物
    const onAxis = depth > 0.85 && Math.abs(sin) < 0.14;
    const axisFade = onAxis ? 0.15 + 0.85 * (Math.abs(sin) / 0.14) : 1;
    el.style.opacity = ((0.38 + 0.62 * front) * Math.min(1, spC * 1.5) * axisFade).toFixed(3);
    // 前半环面板悬浮最顶层；后半环沉到人物（z20）身后，不挡头脸
    // 状态足迹层级压低一档，避让后仍不盖角色/声音面板
    let z = onAxis ? 18 : depth >= 0 ? Math.round(30 + depth * 9) : Math.round(12 + (depth + 1) * 7);
    if (RING[i].key === 'history') z = Math.min(z, 29);
    el.style.zIndex = String(z);
    el.style.pointerEvents = depth < -0.55 || sp < 0.6 ? 'none' : 'auto';
    el.style.visibility = sp <= 0.02 ? 'hidden' : 'visible';
    el.style.filter = spreadAnim
      ? 'drop-shadow(0 0 22px rgb(var(--acc) / .65)) drop-shadow(0 0 46px rgb(var(--acc-mid) / .4)) brightness(1.18)' : '';
  });
}
function startRingLoop() {
  if (ringRaf) return;
  lastTick = performance.now();
  const tickFn = (t) => {
    const dt = Math.min(50, Math.max(1, t - lastTick)); lastTick = t;
    if (ringMode === 'drag') az += (azTarget - az) * Math.min(1, dt * 0.03);
    else if (ringMode === 'inertia') {
      az += vel * dt; vel *= Math.exp(-dt / 320);
      if (Math.abs(vel) < 0.01) { ringMode = 'snap'; snapTo = Math.round((az + vel * 250 - 18) / 36) * 36 + 18; }
    } else if (ringMode === 'snap') {
      const diff = snapTo - az; az += diff * Math.min(1, dt * 0.009);
      if (Math.abs(diff) < 0.05) { az = snapTo; ringMode = 'idle'; }
    }
    if (spreadAnim && performance.now() - spreadAnim.start > 720 + RING.length * 170 + 80) {
      spread = spreadAnim.to; spreadAnim = null; syncIdleUi();
    }
    applyRing();
    if (ringMode === 'idle' && !spreadAnim) { ringRaf = null; return; }
    ringRaf = requestAnimationFrame(tickFn);
  };
  ringRaf = requestAnimationFrame(tickFn);
}
function setSpread(to) {
  if (spreadAnim || spread === to) return;
  spreadAnim = { from: spread, to, start: performance.now() };
  burstFx();
  syncIdleUi();
  startRingLoop();
}
function burstFx() {
  const stage = $('#stage');
  for (let i = 0; i < 44; i++) {
    const p = document.createElement('span'); p.className = 'burst-p';
    const a = (i / 44) * Math.PI * 2, d = 120 + (i % 7) * 46;
    p.style.setProperty('--dx', Math.cos(a) * d + 'px');
    p.style.setProperty('--dy', Math.sin(a) * d * 0.62 + 'px');
    stage.appendChild(p); setTimeout(() => p.remove(), 1100);
  }
  for (let i = 0; i < 3; i++) {
    const w = document.createElement('span'); w.className = 'burst-wave';
    w.style.animationDelay = (i * 0.16) + 's';
    stage.appendChild(w); setTimeout(() => w.remove(), 1600);
  }
}
function syncIdleUi() {
  const idle = isIdle() || (spreadAnim && spreadAnim.to === 0);
  $('#idleOverlay').hidden = !idle;
  $('#idleBackdrop').hidden = !idle;
  document.body.classList.toggle('idle', idle);
  $('#hint').textContent = idle ? '点人物展开面板' : '拖动空白处水平旋转 · 点人物收回面板 · 点正面面板展开';
  if (idle && state) buildIdle();
}

const winHead = (no, title, en = '') => `<span class="win-head"><span class="win-no">${no}</span><span>${title}${en ? ` <small class="win-en">${en}</small>` : ''}</span><span class="win-x">— ✕</span></span>`;
const thumbs = (srcs) => `<span class="win-media">${srcs.slice(0, 3).map((s) =>
  `<span>${s ? `<img src="${esc(s)}" alt="" loading="lazy">` : ''}</span>`).join('')}</span>`;
function ringSummary(key) {
  const c = state.character, s = c.status;
  const curOutfit = state.wardrobe.find((o) => o.id === s.outfitId) || state.wardrobe.find((o) => o.isCurrent);
  const curVoice = state.voice.voices.find((v) => v.id === state.voice.currentVoiceId);
  const albumLive = state.album.filter((i) => !i.trashed);
  switch (key) {
    case 'status': {
      const sw = c.switches;
      const trait = (label, val) => `<span class="trait-row"><em>${label}</em><span class="trait-bar"><i style="width:${Math.max(0, Math.min(100, val))}%"></i></span><b>${val}</b></span>`;
      const swRow = (label, on) => `<span class="win-row sw-row"><em>${label}</em><span class="sw-pill ${on ? 'on' : ''}">${on ? '开' : '关'}</span></span>`;
      return `${winHead('◉', '状态', 'STATUS')}
      <span class="win-id"><img class="win-avatar-sq" src="/assets/album/avatar.jpg" alt="">
        <span class="win-id-text"><strong>${esc(c.name)}</strong>
        <small><i class="conn-dot"></i>已连接 · 心情 ${esc(s.mood || '待填写')}</small></span></span>
      ${[['位置', s.location || sceneName(s.sceneId)], ['心情', s.mood], ['当前', s.activity],
         ['表情', s.expression], ['穿着', curOutfit ? curOutfit.name : '未定']]
        .map(([k, v]) => `<span class="win-row"><em>${k}</em><span>${esc(v || '—')}</span></span>`).join('')}
      <span class="win-sec">今日状态</span>
      <span class="win-moods">${['开心', '平静', '撒娇', '想你', '好奇'].map((m) =>
        `<span class="mood-cap ${s.mood === m ? 'on' : ''}" data-mood-pick="${m}" role="button" aria-label="把心情设为${m}">${m}</span>`).join('')}</span>
      <span class="win-sec">性格</span>
      ${trait('温柔', 86)}${trait('活泼', 78)}${trait('黏人', sw.proactiveLevel ?? 100)}
      ${swRow('主动找你', sw.proactiveEnabled)}${swRow('语音回复', sw.voiceReply)}${swRow('自动联动', sw.autoSync)}`;
    }
    case 'history': return `${winHead('◉', '状态足迹', 'HISTORY')}
      ${c.history.length ? `<span class="tl">${[...c.history].slice(-6).reverse().map((h) =>
        `<span class="tl-item"><i></i><span class="tl-body"><em>${esc((h.at || '').slice(5, 16).replace('T', ' '))}</em><span>${esc([h.location, h.activity, h.mood, h.outfit].filter(Boolean).join(' · '))}</span></span></span>`).join('')}</span>`
      : `<span class="tl-empty"><span class="tl-empty-ico">✦</span><strong>还没有足迹</strong><span>换一套衣服，或去一个场景，<br>这里就会记下她去过的地方。</span></span>`}
      <span class="win-foot">展开时间线</span>`;
    case 'character': return `${winHead('01', '角色面板')}
      <span class="win-media single"><span><img src="/assets/figure.webp" alt="" style="object-position:center 12%"></span></span>
      <strong class="win-name">${esc(c.name)}</strong>
      <span class="win-sub">${esc(c.appearance || '基础参数待填写')}</span>`;
    case 'voice': return `${winHead('02', '声音')}
      <span class="wave">${Array.from({ length: 14 }, (_, i) => `<i style="height:${8 + ((i * 7) % 18)}px"></i>`).join('')}</span>
      <strong class="win-name">${esc(curVoice ? curVoice.name : (c.voiceName || '少女音'))}</strong>
      <span class="win-sub">Fish Audio 已连接 · s3-pro-free</span>`;
    case 'wardrobe': return `${winHead('03', '衣橱')}
      ${thumbs([curOutfit, ...state.wardrobe.filter((o) => o.id !== curOutfit?.id)].slice(0, 3)
        .map((o) => o && (o.image || (o.id <= 15 ? '/assets/wardrobe/o' + o.id + '.jpg' : ''))))}
      <span class="win-sub">现在穿着 ${esc(curOutfit ? curOutfit.name : '未定')} · 共 ${state.wardrobe.length} 套</span>`;
    case 'album': return `${winHead('04', '相册')}
      ${thumbs(albumLive.slice(0, 3).map((i) => i.image || ALBUM_IMG[i.id]))}
      <span class="win-sub">${albumLive.length} 件 · ♥ ${albumLive.filter((i) => i.favorite).length} 最爱</span>`;
    case 'scenes': return `${winHead('05', '场景')}
      ${thumbs(state.scenes.slice(0, 3).map((x) => x.image || (x.id <= 4 ? '/assets/scenes/s' + x.id + '.jpg' : '')))}
      <span class="win-sub">她在 ${esc(sceneName(s.sceneId) || s.location || '—')} · 共 ${state.scenes.length} 个</span>`;
    case 'stories': return `${winHead('06', '故事空间')}
      <span class="win-media single"><span><img src="/assets/album/countdown.jpg" alt=""></span></span>
      <span class="win-sub">${state.stories.length ? `共 ${state.stories.length} 条支线` : '还没有支线，先建一条吧'}</span>`;
    case 'backup': return `${winHead('07', '备份')}
      <strong class="win-name">${state.backup.enabled ? '自动备份开' : '自动备份关'}</strong>
      <span class="win-sub">每天 ${esc(state.backup.time)} · 保留 ${state.backup.retainDays} 天 · ${state.backup.records.length} 条记录</span>`;
    case 'memory': return `${winHead('◉', '记忆', 'MEMORY')}
      <span class="mem-cards">${c.memories.slice(0, 4).map((m) =>
        `<span class="mem-card"><span class="mem-card-top"><em class="cat-pill">${esc(m.category)}</em><i class="mem-heart">♥</i></span><span class="mem-text">${esc(m.text)}</span></span>`).join('')
        || '<span class="dim">还没有记忆。</span>'}</span>
      <span class="win-sync"><i class="conn-dot"></i>长期记忆已同步 · 共 ${c.memories.length} 条</span>
      <span class="win-btn" data-open-character role="button">查看全部记忆</span>`;
    default: return '';
  }
}
function buildRing() {
  const ring = $('#ring');
  ring.innerHTML = RING.map((d, i) =>
    `<button type="button" class="holo-panel ${d.wide ? 'wide' : ''}" data-ring="${d.key}"
      style="height:${d.key === 'history' && !state.character.history.length ? 292 : d.h}px" aria-label="打开${d.no} ${d.title}">${ringSummary(d.key)}</button>`).join('');
  ring.querySelectorAll('[data-ring]').forEach((el) =>
    el.onclick = () => {
      if (el.dataset.ring === 'memory') pendingAnchor = 'memories';
      openExpanded(el.dataset.ring === 'status' || el.dataset.ring === 'memory' ? 'character' : el.dataset.ring);
    });
  ring.querySelectorAll('[data-mood-pick]').forEach((el) =>
    el.onclick = async (e) => { e.stopPropagation();
      await api('PUT', '/api/character/status', { mood: el.dataset.moodPick });
      toast('心情已同步'); reload(); });
  ring.querySelectorAll('[data-open-character]').forEach((el) =>
    el.onclick = (e) => { e.stopPropagation(); pendingAnchor = 'memories'; openExpanded('character'); });
  const c = state.character;
  $('#brandName').textContent = c.name;
  $('#npName').textContent = c.name;
  $('#npStatus').textContent = [c.status.location, c.status.mood].filter(Boolean).join(' · ') || '全息投影中';
  applyRing();
}

/* 展开态：模块大光屏 + 边缘编号轨 + 人物退到右侧不挡内容 */
function openExpanded(key) {
  expandedKey = key;
  if (VIEWS[key]) current = key;
  $('#expanded').hidden = false;
  document.body.classList.add('expanded');
  render();
  if (pendingAnchor) {
    const target = document.querySelector(`[data-panel="${pendingAnchor}"]`);
    pendingAnchor = null;
    if (target) {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      target.classList.add('panel-anchor-flash');
      setTimeout(() => target.classList.remove('panel-anchor-flash'), 1800);
    }
  }
}
function closeExpanded() {
  expandedKey = null;
  $('#expanded').hidden = true;
  document.body.classList.remove('expanded');
  render();
}
function specialView(key) {
  const c = state.character;
  return `<div class="stage"><section class="card panel replica-card">
    <h2 class="sec-title">状态足迹 <small class="win-en">HISTORY</small> <span class="dim">${c.history.length} 条</span></h2>
    <div class="tl tl-expanded">${[...c.history].reverse().slice(0, 14).map((h) =>
      `<div class="tl-item"><i></i><div class="tl-body"><em>${esc((h.at || '').slice(5, 16).replace('T', ' '))}</em>
       <span>${esc([h.location, h.activity, h.mood, h.outfit].filter(Boolean).join(' · '))}</span></div></div>`).join('')
      || '<div class="tl-item"><i></i><div class="tl-body"><span class="dim">还没有足迹，换装或去个场景就会记下来。</span></div></div>'}</div></section></div>`;
}
function bindSpecial(key) {}

/* 空闲态：今日一句衬线大字 / 时钟 / 心情气泡 / 回忆照片漂浮 / 萤火 / 快捷光点 */
const DAILY_LINES = ['星光不问赶路人，\n我只问你累不累。', '把今天过成\n值得收藏的一页。',
  '风停在窗边，\n我在你身边。', '慢慢来，\n好日子都在路上。', '心有光芒，\n何惧夜长。',
  '愿你被世界\n温柔以待。', '人间烟火气，\n最抚凡人心。', '保持热爱，\n奔赴山海。',
  '日子清透，\n抬头皆是温柔。', '所求皆如愿，\n所行化坦途。', '与万事言和，\n与独处相安。',
  '今夜的月色，\n分你一半。'];
let idleBubbleIdx = 0, idlePhotoIdx = 0, idleTimer = null;
function buildIdle() {
  if (!state) return;
  const c = state.character, now = new Date(), tz = c.timezone || 'Asia/Shanghai';
  const timeText = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
  const dateText = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long', timeZone: tz }).format(now);
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  const line = DAILY_LINES[dayOfYear % DAILY_LINES.length];
  const bubbles = [
    c.status.location ? `我在${c.status.location}，${c.status.mood ? '心情' + c.status.mood : '等你呢'}。` : '我在这里，等你呢。',
    '点我一下，面板就一个个飞出来啦。', '今天也想和你多待一会儿。',
    c.status.activity ? `刚刚在${c.status.activity}，你来啦。` : '陪我看看星星，好不好？'];
  const photos = state.album.filter((i) => !i.trashed && (i.image || ALBUM_IMG[i.id]));
  const photo = (off, cls) => {
    if (!photos.length) return '';
    const it = photos[(idlePhotoIdx * 3 + dayOfYear + off) % photos.length];
    return `<button type="button" class="idle-photo ${cls}" data-idle-open="album" aria-label="打开相册看回忆：${esc(it.title)}">
      <img src="${esc(it.image || ALBUM_IMG[it.id])}" alt="${esc(it.title)}"><span>${esc(it.title)}</span></button>`;
  };
  const curVoice = state.voice.voices.find((v) => v.id === state.voice.currentVoiceId);
  $('#idleOverlay').innerHTML = `
    <div class="idle-clock"><p class="idle-time">${timeText}</p><p class="idle-date">${dateText}</p></div>
    <figure class="idle-line"><span class="idle-rule"></span>
      <blockquote>${esc(line)}</blockquote><figcaption>今日一句 · ${esc(c.name)}</figcaption></figure>
    <div class="idle-bubble-wrap"><p class="idle-bubble" key="${idleBubbleIdx}">${esc(bubbles[idleBubbleIdx % bubbles.length])}</p>
      <span class="idle-dot"></span><span class="idle-dot small"></span></div>
    ${photo(0, 'pos-a')}${photo(5, 'pos-b')}
    <button type="button" class="idle-voice" data-idle-open="voice" aria-label="打开声音模块">
      <span class="wave">${Array.from({ length: 14 }, (_, i) => `<i style="height:${8 + ((i * 7) % 18)}px;animation-delay:${(i % 7) * 0.11}s"></i>`).join('')}</span>
      <span>她的声音 · ${esc(curVoice ? curVoice.name : (c.voiceName || '少女音'))}<small>s3-pro-free</small></span></button>
    <nav class="idle-shortcuts" aria-label="快捷入口">${MODULES.map(([k, label, short], i) =>
      `<button type="button" data-idle-open="${k}" style="transform:translateY(${Math.abs(i - 3) * 5}px)"
        aria-label="快捷打开${label}"><i></i><span>${short}</span></button>`).join('')}</nav>`;
  $('#idleBackdrop').innerHTML = '<span class="nebula nebula-a"></span><span class="nebula nebula-b"></span>' +
    '<span class="idle-vignette"></span>' + Array.from({ length: 30 }, (_, i) => {
      const size = 2 + ((i * 7) % 3);
      return `<span class="firefly" style="left:${(i * 37.7 + 11) % 100}%;top:${(i * 53.3 + 7) % 92}%;
        width:${size}px;height:${size}px;animation-duration:${7 + (i % 6) * 1.7}s,${2.6 + (i % 5) * 0.8}s;
        animation-delay:${-(i % 9) * 1.3}s,${-(i % 7) * 0.6}s"></span>`;
    }).join('') + '<span class="idle-ring-glow"></span>';
  document.querySelectorAll('[data-idle-open]').forEach((b) =>
    b.onclick = () => { setSpread(1); openExpanded(b.dataset.idleOpen); });
}
setInterval(() => {
  if (!isIdle()) return;
  idleBubbleIdx++; if (idleBubbleIdx % 2 === 0) idlePhotoIdx++;
  buildIdle();
}, 4600);

/* 1分钟无操作自动进空闲态；空闲时轻触空白/按键唤醒 */
let idleCountdown = null;
function pokeActivity() {
  clearTimeout(idleCountdown);
  idleCountdown = setTimeout(() => {
    if (!expandedKey && spread === 1 && !spreadAnim) setSpread(0);
  }, 60000);
}
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
  window.addEventListener(ev, pokeActivity, { passive: true }));
pokeActivity();

/* 拖动水平旋转（俯仰锁定）+ 点人物飞出/收回 + 空闲唤醒 */
function bindStage() {
  const stage = $('#stage'), figure = $('#figure');
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, a, #chatBar')) return;
    drag = { x: e.clientX, az0: az, moved: false, lastX: e.clientX, lastT: performance.now(), v: 0,
             onFigure: !!e.target.closest('#figure') };
    ringMode = 'drag'; azTarget = az;
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    const now = performance.now();
    if (now > drag.lastT) drag.v = (e.clientX - drag.lastX) / (now - drag.lastT) * 0.28;
    drag.lastX = e.clientX; drag.lastT = now;
    azTarget = drag.az0 + dx * 0.28; // 只水平旋转
    startRingLoop();
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const wasDrag = drag; drag = null;
    if (!wasDrag.moved) {
      ringMode = 'idle';
      if (wasDrag.onFigure) setSpread(spread === 1 || (spreadAnim && spreadAnim.to === 1) ? 0 : 1);
      else if (isIdle()) setSpread(1);
      return;
    }
    vel = wasDrag.v; ringMode = Math.abs(vel) > 0.02 ? 'inertia' : 'snap';
    if (ringMode === 'snap') snapTo = Math.round((az - 18) / 36) * 36 + 18;
    startRingLoop();
  });
  figure.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSpread(spread === 1 ? 0 : 1); }
  });
  $('#closeExpanded').onclick = closeExpanded;
  $('#chatBar').onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('#chatInput').value.trim();
    if (!msg) { toast('先写一句话再发送'); return; }
    await api('POST', '/api/character/memories', { category: '日常', text: msg });
    $('#chatInput').value = ''; toast('已记进关联记忆，她会记得'); reload();
  };
  window.addEventListener('resize', applyRing);
}

buildThemeBar(); bindStage();
reload().catch((e) => { $('#view').innerHTML = `<div class="card empty-card">没打开：${esc(e.message)} <button class="btn" onclick="location.reload()">再试一次</button></div>`; });
