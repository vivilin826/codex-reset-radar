'use strict';
const $ = id => document.getElementById(id);
const bjDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit'});
const bjTime = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false});
const today = bjDay.format(new Date());
let weekOffset = 0, selected = '', kind = 'all', limit = 5, events = [], busy = false;
const key = e => e.id + ':' + e.status;
function node(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}
function source(link, url) {
  link.hidden = true;
  try {
    const safe = new URL(url);
    if (safe.protocol !== 'https:') return;
    link.href = safe.href;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    link.hidden = false;
  } catch {}
}
function record(parent, title, meta, description, url) {
  const box = node('article','');
  box.className = 'record';
  const link = node('a','查看来源 ↗');
  source(link,url);
  box.append(node('small',meta),node('h3',title),node('p',description),link);
  parent.append(box);
}
const dayMs = 86400000;
const clock = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const phaseNames = {announced:'预告', confirmed:'确认', observed:'观察'};
function drawCalendar(filtered) {
  const grouped = new Map();
  for (const event of filtered) {
    const date = bjDay.format(new Date(event.published_at));
    if (!grouped.has(date)) grouped.set(date, []);
    grouped.get(date).push(event);
  }
  const nowDay = Date.parse(bjDay.format(new Date()));
  const weekday = (new Date(nowDay).getUTCDay()+6)%7;
  const start = nowDay + (weekOffset*84-weekday-77)*dayMs;
  const iso = offset => new Date(start+offset*dayMs).toISOString().slice(0,10);
  $('month').textContent = iso(0).replaceAll('-','.')+' — '+iso(83).slice(5).replace('-','.')+' · 12 周';
  $('next').disabled = weekOffset===0;
  const table = $('days');
  table.replaceChildren();
  const header = table.createTHead().insertRow();
  header.append(node('th','周'));
  for(let w=0;w<12;w++) header.append(node('th',iso(w*7).slice(5).replace('-','.')));
  const body = table.createTBody();
  for(const [r,weekday] of Array.from('一二三四五六日').entries()){
    const row = body.insertRow();
    const label=node('th',weekday); label.scope='row'; row.append(label);
    for(let w=0;w<12;w++){
      const day=iso(w*7+r), items=(grouped.get(day)||[]).slice().reverse();
      const cell = node(items.length?'button':'span','');
      cell.className='day-cell';
      cell.append(node('b',Number(day.slice(-2))));
      if(items.length){
        const has = status=>items.some(e=>e.status===status);
        const tone = has('announced') && has('confirmed')?'both':has('confirmed')?'done':has('announced')?'forecast':'observation';
        cell.classList.add(tone);
        const lines=items.map(e=>(phaseNames[e.status]||'记录')+' '+clock.format(new Date(e.published_at)));
        for(const line of lines) cell.append(node('small',line));
        cell.setAttribute('aria-label',day+' '+lines.join('，'));
        cell.setAttribute('aria-pressed',String(selected===day));
        cell.onclick=()=>{selected=selected===day?'':day;limit=5;draw();$('rows').scrollIntoView({block:'nearest'})};
      }
      row.insertCell().append(cell);
    }
  }
}
function draw() {
  const filtered = events.filter(e => kind==='all' || e.type===kind || e.status===kind);
  drawCalendar(filtered);
  $('clear').hidden=!selected;
  $('clear').textContent=selected+' × 清除日期';
  const visible=filtered.filter(e=>!selected || selected===bjDay.format(new Date(e.published_at)));
  $('rows').replaceChildren();
  for(const e of visible.slice(0,limit)) record($('rows'),e.title,bjTime.format(new Date(e.published_at))+' · '+e.status_label,e.summary,e.source_url);
  if(!visible.length) $('rows').append(node('p','这个筛选条件下暂无记录。'));
  $('more').hidden=visible.length<=limit;
}
function shiftWeeks(delta){ weekOffset=Math.min(0,weekOffset+delta); selected='';limit=5;draw(); }
$('back').onclick=()=>shiftWeeks(-1);
$('next').onclick=()=>shiftWeeks(1);
$('more').onclick=()=>{limit+=10;draw()};
$('clear').onclick=()=>{selected='';draw()};
const filters=document.querySelectorAll('[data-kind]');
for(const button of filters) button.onclick=()=>{
  kind=button.dataset.kind;selected='';limit=5;
  for(const b of filters) b.setAttribute('aria-pressed',String(b===button));
  draw();
};
let enabled=false, seen=new Set(), baseline=false;
try{enabled=localStorage.getItem('radar-alerts')==='on'}catch{}
function notificationLabel(){
  $('notify').textContent=enabled?'关闭浏览器提醒':'开启浏览器提醒';
}
notificationLabel();
$('notify').onclick=async()=>{
  try{
    if(!enabled){
      if(!('Notification' in window)) throw Error('此浏览器不支持桌面通知，可使用邮件提醒。');
      if(await Notification.requestPermission()!=='granted') throw Error('请在浏览器的网站权限中允许通知。');
    }
    enabled=!enabled;
    try{localStorage.setItem('radar-alerts',enabled?'on':'off')}catch{}
    $('permission').textContent=enabled?'已开启，页面打开时会检查新消息。':'已关闭。';
    notificationLabel();
    if(enabled) $('notify').title='页面保持打开时接收提醒';
  }catch(error){$('permission').textContent=error.message; $('permission').scrollIntoView({block:'center'})}
};
$('email').onclick = $('emailBottom').onclick = () => $('mailDialog').showModal();
let wishes = 0;
try { wishes = Number(localStorage.getItem('radar-wishes')) || 0; } catch {}
function showWishes() {
  $('wishCount').textContent = wishes ? '本机已记下 ' + wishes + ' 个愿望。' : '在这台设备上记下期待。';
}
showWishes();
$('wish').onclick = () => {
  wishes++;
  try { localStorage.setItem('radar-wishes', wishes); } catch {}
  showWishes();
};
function update(data){
  events=[...data.events];
  const grantAnnouncement = data.source_posts?.['2125784147889393806'];
  if(grantAnnouncement && !events.some(e=>e.source_url===grantAnnouncement.url)){
    events.push({id:grantAnnouncement.id,type:'banked',status:'announced',status_label:'Tibo 已预告',title:'11 月 26 日重置卡发放预告',summary:grantAnnouncement.translation || grantAnnouncement.text,published_at:grantAnnouncement.published_at,source_url:grantAnnouncement.url});
  }
  // Preserve the two November banked grants verified in the previous archive.
  for(const id of ['2116692529970311254','2117035794678546764']){
    const p=data.source_posts?.[id];
    if(p && !events.some(e=>String(e.id)===id))events.push({id,type:'banked',status:'confirmed',status_label:'已公布',title:'备用重置卡已公布',summary:p.translation||p.text,published_at:p.published_at,source_url:p.url});
  }
  events=events.filter(e=>Number.isFinite(Date.parse(e.published_at))).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
  const latest=events[0], previous=events.find(e=>e.status==='confirmed');
  $('headline').textContent=latest?.title||'暂无已收录消息';
  $('summary').textContent=latest?.summary||'';
  $('state').textContent=latest?.status_label||'等待消息';
  source($('primary'),latest?.source_url);
  $('previous').textContent=previous?.title||'暂无确认记录';
  $('previousText').textContent=previous?bjTime.format(new Date(previous.published_at))+' · 北京时间':'';
  source($('previousLink'),previous?.source_url);
  const elapsed = previous ? Date.parse(today) - Date.parse(bjDay.format(new Date(previous.published_at))) : NaN;
  $('elapsed').textContent = Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed / 86400000)) : '—';
  const stage = latest?.status === 'confirmed' ? 2 : latest?.status === 'announced' ? 1 : 0;
  Array.from($('steps').children).forEach((step,i) => {
    step.classList.toggle('active', i <= stage);
    if(i === stage) step.setAttribute('aria-current','step'); else step.removeAttribute('aria-current');
  });
  $('stageNote').textContent = ['等待下一条明确预告。','已看到公开预告，正在等后续确认。','已收录公开确认，个人额度可在用量页查看。'][stage];
  $('total').textContent = events.length+' 条';
  const confirmations=events.filter(e=>e.status==='confirmed').map(e=>Date.parse(e.published_at));
  const gaps=confirmations.slice(1).map((time,index)=>(confirmations[index]-time)/dayMs);
  const formatGap=value=>Number(value.toFixed(1))+' 天';
  $('meanGap').textContent=gaps.length?formatGap(gaps.reduce((a,b)=>a+b,0)/gaps.length):'—';
  $('maxGap').textContent=gaps.length?formatGap(Math.max(...gaps)):'—';
  $('predictionLatest').replaceChildren();
  if (latest?.status === 'announced') {
    record($('predictionLatest'), latest.title, '当前预告 · 等待结果', latest.summary, latest.source_url);
  } else if (latest) {
    record($('predictionLatest'), latest.title, latest.status_label, latest.summary, latest.source_url);
  }
  const stamp=Date.parse(data.pipeline?.last_success_at);
  const stale=data.pipeline?.state!=='ok'||Date.now()-stamp>3*3600000;
  $('fresh').textContent=Number.isFinite(stamp)?(stale?'采集延迟 · 上次成功 ':'上次采集 ')+bjTime.format(stamp)+' 北京时间':'暂无采集时间';
  $('predictions').replaceChildren();
  for(const p of data.predictions||[]){
    const followed=p.id==='p-20261031-banked' && ['2116692529970311254','2117035794678546764'].every(id=>events.some(e=>e.id===id));
    record($('predictions'),p.headline,p.window||'',followed?'后续已公布两次备用重置。':p.actual_kind||p.basis||'',followed?events.find(e=>e.id==='2117035794678546764').source_url:p.confirmation_url||p.source_url);
  }
  draw();
  if(!baseline){const scroller=$('weekScroll');scroller.scrollLeft=scroller.scrollWidth;}
  const signals=events.filter(e=>['announced','confirmed'].includes(e.status));
  const fresh=signals.find(e=>!seen.has(key(e)));
  if(baseline && enabled && fresh && window.Notification?.permission==='granted'){
    try{const n=new Notification('Codex 重置雷达',{body:fresh.title,tag:'codex-reset-'+key(fresh)});n.onclick=()=>window.focus()}
    catch{$('permission').textContent='此设备无法显示桌面通知，可使用邮件提醒。'}
  }
  seen=new Set(signals.map(key));baseline=true;
}
async function refresh(){
  if(busy)return;
  busy=true;
  try{
    const response=await fetch('data/radar.json',{cache:'no-store'});
    if(!response.ok)throw Error();
    update(await response.json());
  }catch{$('fresh').textContent='暂时无法获取最新数据。';if(!baseline)$('headline').textContent='数据暂时无法读取'}
  finally{busy=false}
}
refresh();
setInterval(refresh,300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});


const pacificDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
});
const pacificTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'America/Los_Angeles', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// Find the start of the next Pacific calendar day, including daylight-saving changes.
function nextPacificMidnight(now) {
  const day = pacificDay.format(now);
  let low = Math.floor(now / 60000);
  let high = low + 26 * 60;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (pacificDay.format(middle * 60000) === day) low = middle;
    else high = middle;
  }
  return high * 60000;
}
let apiResetAt = 0;
function renderApiCountdown() {
  if ($('geminiView').hidden) return;
  const now = Date.now();
  if (now >= apiResetAt) {
    apiResetAt = nextPacificMidnight(now);
    $('apiResetTime').textContent =
      '下次重置：北京时间 ' + bjTime.format(apiResetAt) + '（美国太平洋时间 ' + pacificTime.format(apiResetAt) + '）';
  }
  const seconds = Math.ceil((apiResetAt - now) / 1000);
  $('apiCountdown').textContent = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}
function renderProduct() {
  const gemini = location.hash === '#gemini';
  $('codexView').hidden = gemini;
  $('codexNav').hidden = gemini;
  $('geminiView').hidden = !gemini;
  $('codexViewLink').removeAttribute('aria-current');
  $('geminiViewLink').removeAttribute('aria-current');
  $(gemini ? 'geminiViewLink' : 'codexViewLink').setAttribute('aria-current', 'page');
  renderApiCountdown();
}
window.addEventListener('hashchange', () => {
  renderProduct();
  if (location.hash === '#codex' || location.hash === '#gemini') {
    window.scrollTo(0, 0);
  } else {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
});
renderProduct();
setInterval(renderApiCountdown, 1000);
