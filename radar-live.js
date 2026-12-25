'use strict';
const $ = id => document.getElementById(id);
const bjDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit'});
const bjTime = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false});
const today = bjDay.format(new Date());
let weekOffset = 0, selected = '', kind = 'all', limit = 5, events = [], busy = false;
let geminiSnapshot, geminiEditorial, geminiReading = false, geminiReadFailed = false;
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
const calendarKinds = {
  forecast:{tone:'var(--calendar-blue)', label:'预告', detail:'预告', side:0, order:0},
  observation:{tone:'var(--calendar-neutral)', label:'观察', detail:'观察', side:0, order:1},
  global:{tone:'var(--rose)', label:'确认', detail:'全局重置确认', side:1, order:2},
  card:{tone:'var(--card-confirmed)', label:'确认', detail:'重置卡确认', side:1, order:3},
  other:{tone:'var(--calendar-neutral)', label:'确认', detail:'确认', side:1, order:4}
};
function calendarKind(event) {
  if (event.status === 'announced') return 'forecast';
  if (event.status !== 'confirmed') return 'observation';
  return event.type === 'global' ? 'global' : event.type === 'banked' ? 'card' : 'other';
}
function calendarBands(items) {
  const byKind = new Map();
  for (const event of items) {
    const key = calendarKind(event);
    if (!byKind.has(key)) byKind.set(key, {...calendarKinds[key], times:[]});
    const time = clock.format(new Date(event.published_at));
    const times = byKind.get(key).times;
    if (!times.includes(time)) times.push(time);
  }
  return [...byKind.values()].sort((a,b)=>a.order-b.order)
    .map(band=>({...band, times:band.times.sort()}));
}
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
        const bands = calendarBands(items);
        cell.classList.add('day-filled');
        const sides=[0,1].map(side=>bands.filter(band=>band.side===side)).filter(side=>side.length);
        const left=sides[0][0].tone;
        const right=sides[1]?.[0].tone;
        cell.style.setProperty('--tone',right ? `linear-gradient(90deg, ${left} 0 50%, ${right} 50% 100%)` : left);
        const panels=node('span','');
        panels.className='day-panels';
        for (const side of sides) {
          const column=node('span','');
          column.className=side.length>1?'day-column day-column-multiple':'day-column';
          for (const band of side) {
            const panel=node('span','');
            panel.className='day-band';
            panel.style.setProperty('--band',band.tone);
            const label=node('small',band.label);
            label.className='day-label';
            panel.append(label);
            for (const time of band.times) {
              const stamp=node('small',time);
              stamp.className='day-time';
              panel.append(stamp);
            }
            column.append(panel);
          }
          panels.append(column);
        }
        cell.append(panels);
        cell.setAttribute('aria-label',day+' '+bands.map(band=>band.detail+' '+band.times.join('、')).join('，'));
        cell.setAttribute('aria-pressed',String(selected===day));
        cell.onclick=()=>{selected=selected===day?'':day;limit=5;draw()};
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
function showForecastWindow(event, now = Date.now()) {
  const deadline = event?.status === 'announced' ? Date.parse(event.deadline_at) : NaN;
  const available = Number.isFinite(deadline);
  $('forecastWindow').hidden = !available;
  if (!available) return false;
  const expired = now >= deadline;
  $('forecastDeadline').textContent = bjTime.format(deadline) + ' 前';
  $('forecastAdvice').textContent = expired
    ? '已过预计窗口，尚未收录完成确认。请查看 Codex 用量；急用时再决定是否启用自己的重置卡。'
    : '具体时刻未公布。如果手头不急，可以先留着自己的重置卡，等公开确认或用量页刷新。';
  return expired;
}
function showCheckTimes(pipeline, article, now = Date.now()) {
  const attempt = Date.parse(pipeline?.last_attempt_at);
  const success = Date.parse(pipeline?.last_success_at);
  const successful = pipeline?.state === 'ok' && Number.isFinite(success);
  const delayed = !Number.isFinite(attempt) || now - attempt > 2 * 3600000;
  let text = Number.isFinite(attempt) ? '云端最近检查 ' + bjTime.format(attempt) : '暂无云端检查记录';
  if (successful && pipeline.new_or_changed === 0) text += ' · 未发现新来源';
  if (!successful && Number.isFinite(attempt)) {
    text += ' · 采集未成功';
    if (Number.isFinite(success)) text += '（上次成功 ' + bjTime.format(success) + '）';
  }
  if (delayed && Number.isFinite(attempt)) text += ' · 定时运行延迟';
  $('fresh').textContent = text;
  $('newsTime').textContent = article ? '最新重置消息 ' + bjTime.format(new Date(article.published_at)) + ' 发布' : '暂无重置消息';
  $('pageRead').textContent = '本页读取 ' + bjTime.format(now) + ' · 均为北京时间';
}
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
  const previous=events.find(e=>e.status==='confirmed');
  const headlines=events.filter(event=>event.status==='announced' && event.deadline_at &&
    !events.some(confirmation=>confirmation.status==='confirmed' && confirmation.type===event.type &&
      Date.parse(confirmation.published_at)>Date.parse(event.published_at)));
  const latest=headlines[0]||events[0];
  const expired=showForecastWindow(latest);
  $('headline').textContent=latest?.title||'暂无已收录消息';
  $('summary').textContent=latest?.summary||'';
  $('state').textContent=expired?'已过预计窗口 · 待确认':latest?.status_label||'等待消息';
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
  $('stageNote').textContent = latest?.status === 'observed' ? '已收录第三方观察，尚未作为公开确认。' : ['等待下一条明确预告。',expired?'已过预计窗口，仍在等公开确认。':'已看到公开预告，正在等后续确认。','已收录公开确认，个人额度可在用量页查看。'][stage];
  $('total').textContent = events.length+' 条';
  const confirmations=events.filter(e=>e.status==='confirmed').map(e=>Date.parse(e.published_at));
  const gaps=confirmations.slice(1).map((time,index)=>(confirmations[index]-time)/dayMs);
  const formatGap=value=>Number(value.toFixed(1))+' 天';
  $('meanGap').textContent=gaps.length?formatGap(gaps.reduce((a,b)=>a+b,0)/gaps.length):'—';
  $('maxGap').textContent=gaps.length?formatGap(Math.max(...gaps)):'—';
  $('predictionLatest').replaceChildren();
  if (latest?.status === 'announced') {
    record($('predictionLatest'), latest.title, expired?'已过预计窗口 · 等待确认':'当前预告 · 等待结果', latest.summary, latest.source_url);
  } else if (latest) {
    record($('predictionLatest'), latest.title, latest.status_label, latest.summary, latest.source_url);
  }
  showCheckTimes(data.pipeline, events[0]);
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
    const data=await response.json();
    geminiSnapshot=data.gemini||{};
    geminiReadFailed=false;
    showGeminiCheck();
    if (location.hash === '#gemini') renderGeminiPosts();
    update(data);
  }catch{
    $('pageRead').textContent='本页读取失败，将自动重试。';
    geminiReadFailed=true;
    showGeminiCheck();
    if(!baseline){$('fresh').textContent='暂时无法获取云端检查记录。';$('headline').textContent='数据暂时无法读取';}
  }
  finally{busy=false}
}
refresh();
setInterval(refresh,300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});



function showGeminiCheck() {
  const pipeline = geminiSnapshot?.pipeline;
  const checked = pipeline?.last_attempt_at;
  let message = '等待首次云端检查';
  if (checked && Number.isFinite(Date.parse(checked))) {
    message = `最近检查 ${bjTime.format(new Date(checked))} 北京时间`;
    if (pipeline.state === 'degraded') message += ' · 部分原帖暂无法复核';
    if (pipeline.state === 'error') message += ' · 采集延迟，已保留历史公告';
  } else if (!geminiSnapshot) {
    message = '正在读取最近检查时间…';
  }
  if (geminiReadFailed) message = checked ? `${message} · 本页读取暂时失败` : '检查记录暂时无法读取';
  $('geminiCheck').textContent = message;
}

function geminiCard(post) {
  const card = node('article', '');
  card.className = 'gemini-post';
  const header = node('div', '');
  header.className = 'gemini-post-header';
  if (post.theme === 'holiday') {
    card.classList.add('gemini-holiday');
    const illustration = node('span', '');
    illustration.className = 'gemini-hat';
    illustration.setAttribute('aria-hidden', 'true');
    illustration.append(node('i', ''));
    header.append(illustration);
  }
  const meta = node('div', '');
  meta.append(node('strong', post.author_name || `@${post.author}`));
  const time = node('time', `${bjTime.format(new Date(post.published_at))} · 北京时间`);
  time.dateTime = post.published_at;
  meta.append(time);
  const badge = node('span', post.status === 'rolling' ? '正在发放' : '官方公告');
  badge.className = 'gemini-status';
  header.append(meta, badge);
  card.append(header, node('h2', post.title), node('p', post.summary));
  if (post.tip) {
    const tip = node('p', post.tip);
    tip.className = 'gemini-tip';
    card.append(tip);
  }
  if (post.excerpt) {
    const excerpt = node('blockquote', post.excerpt);
    excerpt.lang = 'en';
    card.append(excerpt);
  }
  const links = node('div', '');
  links.className = 'gemini-post-links';
  const original = node('a', '查看 X 原帖 ↗');
  source(original, post.source_url);
  links.append(original);
  if (post.followup_url) {
    const followup = node('a', 'Antigravity 官方跟进 ↗');
    source(followup, post.followup_url);
    links.append(followup);
  }
  card.append(links);
  return card;
}

function renderGeminiPosts() {
  if (!geminiEditorial) return;
  const posts = new Map();
  for (const post of [...(geminiSnapshot?.posts || []), ...geminiEditorial]) posts.set(post.id, post);
  const ordered = [...posts.values()].sort((left, right) => Date.parse(right.published_at) - Date.parse(left.published_at));
  const version = JSON.stringify(ordered);
  const feed = $('geminiPosts');
  if (feed.dataset.version === version) return;
  feed.dataset.version = version;
  feed.replaceChildren(...ordered.slice(0, 5).map(geminiCard));
  $('geminiOlder').replaceChildren(...ordered.slice(5).map(geminiCard));
  $('geminiArchive').hidden = ordered.length <= 5;
}

async function loadGeminiEditorial() {
  if (geminiReading || geminiEditorial) return;
  geminiReading = true;
  const feed = $('geminiPosts');
  feed.textContent = '正在读取重置公告…';
  try {
    const response = await fetch('data/gemini.json', {cache: 'no-store'});
    if (!response.ok) throw Error();
    const posts = await response.json();
    if (!Array.isArray(posts)) throw Error();
    geminiEditorial = posts;
    renderGeminiPosts();
  } catch {
    const retry = node('button', '重试读取公告');
    retry.addEventListener('click', loadGeminiEditorial, {once: true});
    feed.replaceChildren(node('p', '历史公告暂时无法读取。'), retry);
  } finally {
    geminiReading = false;
  }
}

function renderProduct() {
  const product = location.hash === '#gemini' ? 'gemini' : location.hash === '#claude' ? 'claude' : 'codex';
  for (const name of ['codex', 'claude', 'gemini']) {
    $(name + 'View').hidden = product !== name;
    $(name + 'ViewLink').removeAttribute('aria-current');
  }
  $(product + 'ViewLink').setAttribute('aria-current', 'page');
  $('codexNav').hidden = product !== 'codex';
  if (product === 'gemini') loadGeminiEditorial();
  if (product === 'claude') {
    for (const deadline of document.querySelectorAll('[data-deadline]')) {
      const badge = deadline.closest('.claude-record').querySelector('[data-deadline-status]');
      badge.textContent = Date.now() > Date.parse(deadline.dateTime) ? '已截止' : '限时使用';
    }
  }
}
window.addEventListener('hashchange', () => {
  renderProduct();
  if (['#codex', '#claude', '#gemini'].includes(location.hash)) {
    window.scrollTo(0, 0);
  } else {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
});
const claudeFilters = document.querySelectorAll('[data-claude-filter]');
const claudeRecords = document.querySelectorAll('[data-claude-kind]');
for (const filter of claudeFilters) {
  filter.addEventListener('click', () => {
    const kind = filter.dataset.claudeFilter;
    for (const button of claudeFilters) button.setAttribute('aria-pressed', String(button === filter));
    for (const record of claudeRecords) record.hidden = kind !== 'all' && record.dataset.claudeKind !== kind;
  });
}
renderProduct();
