'use strict';
const $=s=>document.querySelector(s), main=$('#main');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=esc, mapUrl=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
const mapLink=(q,label='구글지도')=>'<a class="maplink" href="'+e(mapUrl(q))+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>';
const dateLabel=d=>d.slice(5).replace('-','.');
let trip, state, selected=0, view='home', installPrompt, storageOK=true, draft=null, toastTimer;
const KEY='pt-masil:morocco-2027:personal:v1';
const APP_VERSION='2.1.0';
const UPDATE_FILES=['index.html','app.js','style.css','trip.json','manifest.webmanifest','icon-192.png','icon-512.png','cover.png'];
let appUpdating=false, appUpdateMessage='';
const defaultChecks=['여권·항공권','여행자 보험 정보','카메라·렌즈','예비 배터리·충전기','메모리카드·백업 저장장치','휴대폰·eSIM','보온 의류·편한 신발','복용약·처방 정보'];
const defaultChecklist=()=>defaultChecks.map((name,i)=>({id:'default-'+i,name,done:false}));
const fresh=()=>({schema:1,tripId:'morocco-2027',notes:{},entries:{},checks:{},checklist:defaultChecklist(),large:false});
let editingCheckId=null, exportFile=null, pendingRestore=null, installedThisSession=false;
const THUMB_MAX=30000,PHOTO_LIMIT=10;let newPhotos=[];let personalDB=null;const MIGRATED_KEY=KEY+':indexeddb';
const defaultAirline='에미레이트항공', defaultCabin='일반석', defaultBaggage='무료 수하물 2개 (첨부표 기준)';
function openPersonalDB(){return new Promise((resolve,reject)=>{if(!globalThis.indexedDB){reject(Error('IndexedDB unavailable'));return}const req=indexedDB.open('morocco-2027-personal',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('records'))req.result.createObjectStore('records')};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('저장소가 다른 창에서 사용 중입니다.'))})}
function dbRead(db){return new Promise((resolve,reject)=>{const tx=db.transaction('records','readonly'),r=tx.objectStore('records').get('personal');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function dbWrite(db,value){return new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite');tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error||Error('저장 실패'));tx.objectStore('records').put(value,'personal')})}
async function loadPersonal(){
 let raw=null,migrated=false;
 try{raw=localStorage.getItem(KEY);migrated=localStorage.getItem(MIGRATED_KEY)==='1'}catch{}
 try{
  personalDB=await openPersonalDB();const result=await dbRead(personalDB);
  if(result){const normalized=validateBackup(result);try{localStorage.setItem(MIGRATED_KEY,'1');localStorage.removeItem(KEY)}catch{}return normalized}
  if(migrated&&!raw)throw Error('기존 개인 저장소를 읽을 수 없습니다.');
  const initial=raw?validateBackup(JSON.parse(raw)):fresh();await dbWrite(personalDB,initial);
  try{localStorage.setItem(MIGRATED_KEY,'1');localStorage.removeItem(KEY)}catch{}
  return initial
 }catch(err){
  personalDB?.close();personalDB=null;
  if(migrated)throw Error('개인 저장소를 열지 못했습니다. 앱을 다시 실행하세요. 기존 기록은 변경하지 않았습니다.');
  return raw?validateBackup(JSON.parse(raw)):fresh()
 }
}
async function save(){try{if(personalDB)await dbWrite(personalDB,state);else localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;return true}catch(err){storageOK=false;toast('저장 실패: 저장 공간을 확인하고 백업하세요.');return false}}
function toast(t){const x=$('#toast');x.textContent=t;x.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.classList.remove('show'),4800)}
function recordStatus(t){const el=$('#record-status');if(el)el.textContent=t;toast(t)}
function validateBackup(obj){if(!obj||obj.schema!==1||obj.tripId!=='morocco-2027')throw Error('다른 여행 또는 지원하지 않는 백업입니다.');const result=fresh();
 for(const [k,v] of Object.entries(obj.notes||{}))if(/^2027-\d{2}-\d{2}$/.test(k)&&typeof v==='string')result.notes[k]=v.slice(0,50000);
 for(const [k,arr] of Object.entries(obj.entries||{}))if(/^2027-\d{2}-\d{2}$/.test(k)&&Array.isArray(arr)){result.entries[k]=arr.slice(0,1000).filter(x=>x&&typeof x.name==='string'&&typeof x.memo==='string').map(x=>({id:String(x.id||uid()).slice(0,100),name:x.name.slice(0,500),memo:x.memo.slice(0,50000),time:typeof x.time==='string'?x.time.slice(0,100):'',lat:typeof x.lat==='number'&&Math.abs(x.lat)<=90?x.lat:null,lon:typeof x.lon==='number'&&Math.abs(x.lon)<=180?x.lon:null,photos:normalizePhotos(x)}))}
 for(const [k,v] of Object.entries(obj.checks||{}))if(typeof v==='boolean')result.checks[k]=v;
 if(Array.isArray(obj.checklist)){
  const used=new Set();result.checklist=obj.checklist.slice(0,500).filter(x=>x&&typeof x.name==='string'&&x.name.trim()).map(x=>{let id=typeof x.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x.id)?x.id:uid();if(used.has(id))id=uid();used.add(id);return {id,name:x.name.trim().slice(0,160),done:!!x.done}});
 }else{result.checklist.forEach((x,i)=>x.done=!!result.checks[i])}
 result.large=!!obj.large;return result}
function uid(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}
function today(){const parts=new Intl.DateTimeFormat('en',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=t=>parts.find(p=>p.type===t).value;return get('year')+'-'+get('month')+'-'+get('day')}
function todayIdx(){const d=today();let i=trip.days.findIndex(x=>x.date===d);return i>=0?i:d<trip.start?0:trip.days.length-1}
function day(){return trip.days[selected]}
function setView(v,i){view=v;if(Number.isInteger(i))selected=Math.max(0,Math.min(trip.days.length-1,i));render();window.scrollTo({top:0,behavior:'instant'})}
function changeDay(i){selected=Math.max(0,Math.min(trip.days.length-1,i));render()}
function tabs(){return '<div class="tabs" aria-label="날짜 선택">'+trip.days.map((d,i)=>'<button data-day="'+i+'" class="'+(i===selected?'active':'')+'" aria-pressed="'+(i===selected)+'"><small>'+e(['일','월','화','수','목','금','토'][new Date(d.date+'T12:00:00Z').getUTCDay()])+(today()===d.date?' · 오늘':'')+'</small>'+e(dateLabel(d.date))+'</button>').join('')+'</div>'}
function heading(t,other=''){return '<div class="heading"><h2>'+t+'</h2>'+other+'</div>'}
function routeCanvas(){return '<div class="map"><canvas id="route-map" width="780" height="520" role="img" aria-label="카사블랑카에서 출발하여 에사우이라, 마라케시, 아이트벤하두, 다데스, 메르주가, 페스, 메크네스를 거쳐 돌아오는 경로 개념도"></canvas></div><p class="mapnote">방문 순서 개념도 · 직선으로 연결한 대략적 위치이며 실제 도로·주행거리와 다릅니다.</p>'}
function drawMap(){const c=$('#route-map');if(!c)return;const ctx=c.getContext('2d'),w=c.width,h=c.height;const xy=(lat,lon)=>[50+(lon+10.2)/6.9*680,40+(34.65-lat)/4.1*440];ctx.fillStyle='#dbe8ed';ctx.fillRect(0,0,w,h);
 const coast=[[35.05,-6.0],[34.5,-6.45],[34.03,-6.84],[33.57,-7.68],[33.15,-8.62],[32.32,-9.3],[31.51,-9.82],[30.7,-9.87],[30.2,-10.05]];
 ctx.beginPath();coast.forEach(([a,b],i)=>{const [x,y]=xy(a,b);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.lineTo(780,520);ctx.lineTo(780,0);ctx.closePath();ctx.fillStyle='#ece8d3';ctx.fill();ctx.strokeStyle='#a4b9b2';ctx.lineWidth=2;ctx.stroke();
 ctx.font='600 21px system-ui';ctx.fillStyle='#78919a';ctx.fillText('대서양',32,115);ctx.fillStyle='#b1a98c';ctx.font='700 24px system-ui';ctx.fillText('MOROCCO',340,230);
 const route=trip.route.map(r=>trip.places[r.city]);ctx.beginPath();route.forEach((p,i)=>{let [x,y]=xy(p.lat,p.lon);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.lineJoin='round';ctx.lineWidth=6;ctx.strokeStyle='#a75634';ctx.stroke();
 // Direction marks on every leg.
 for(let i=1;i<route.length;i++){let a=xy(route[i-1].lat,route[i-1].lon),b=xy(route[i].lat,route[i].lon),x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,ang=Math.atan2(b[1]-a[1],b[0]-a[0]);ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(-8,-6);ctx.lineTo(-8,6);ctx.closePath();ctx.fillStyle='#a75634';ctx.fill();ctx.restore()}
 const labelOffset={casablanca:[-25,-23,'center'],essaouira:[-18,36,'left'],marrakech:[-4,-24,'center'],ait:[-2,32,'center'],dades:[-8,-25,'center'],merzouga:[-12,32,'right'],fes:[15,-22,'center'],meknes:[-18,35,'right']};
 Object.entries(trip.places).forEach(([k,p],i)=>{const [x,y]=xy(p.lat,p.lon),[dx,dy,align]=labelOffset[k]||[0,-24,'center'];ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.fillStyle='#173c3a';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();ctx.font='bold 16px system-ui';ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(i===0?'1':String(i+1),x,y);ctx.font='bold 21px system-ui';ctx.textAlign=align;ctx.strokeStyle='#fffdf3';ctx.lineWidth=5;ctx.strokeText(p.name,x+dx,y+dy);ctx.fillStyle='#173c3a';ctx.fillText(p.name,x+dx,y+dy)});
}
function dirLink(keys,label){const names=keys.map(k=>trip.places[k].en+' Morocco');const url='https://www.google.com/maps/dir/?api=1&travelmode=driving&origin='+encodeURIComponent(names[0])+'&destination='+encodeURIComponent(names.at(-1))+(names.length>2?'&waypoints='+encodeURIComponent(names.slice(1,-1).join('|')):'');return '<a class="maplink" href="'+e(url)+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>'}
function home(){const i=todayIdx(),d=trip.days[i];const date=today();const label=date<trip.start?'첫 일정 보기':date>trip.end?'마지막 일정 보기':'오늘 일정 보기';return '<section class="travel-cover"><div class="cover-photo"><img src="./cover.png" alt="모로코 사진여행 전체 이동 경로 위성지도"><span class="cover-credit">Google 지도 · 위성지도</span></div><div class="cover-content"><div class="eyebrow">2027.01.19 — 02.03</div><h1>'+e(trip.title)+'</h1><p class="meta">'+e(trip.summary)+'</p><div class="row"><button class="btn primary" data-open-day="'+i+'">'+label+' · '+e(dateLabel(d.date))+'</button><button class="btn" data-view="info" data-scroll="flights">여행 정보</button></div></div></section><section class="hero route-hero">'+heading('전체 이동 경로','<span class="muted">8개 지역</span>')+routeCanvas()+'<div class="row" style="margin-top:12px"><button class="btn primary" data-open-day="'+i+'">'+label+' · '+e(dateLabel(d.date))+'</button><button class="btn" id="refresh">공동 일정 새로고침</button></div></section>'+
 '<section class="section">'+heading('날짜별 바로가기','<span class="muted">16일</span>')+'<div class="day-index">'+trip.days.map((d,j)=>'<button class="day-index-item" data-open-day="'+j+'"><span class="day-index-date">'+e(dateLabel(d.date))+'</span><strong>'+e(d.title)+'</strong><span class="day-index-num">D'+(j+1)+'</span></button>').join('')+'</div></section><section class="section">'+heading('숙박 지역','<span class="muted">현지 13박</span>')+'<div class="route-list">'+trip.route.map((r,i)=>'<button data-open-day="'+r.day+'"><b>'+String(i+1).padStart(2,'0')+'</b>'+e(trip.places[r.city].name)+'<small>'+e(dateLabel(trip.days[r.day].date))+' · '+e(r.stay)+'</small></button>').join('')+'</div></section>'+
 '<section class="section" id="live-announcements">'+heading('공지사항','<span class="muted">업데이트 '+e(trip.updated)+'</span>')+announcements()+'</section>'+
 '<section class="section">'+heading('이용 안내')+'<div class="card"><p>공동 일정은 모든 동행자가 동일하게 봅니다. 개인 메모와 GPS 기록은 이 브라우저에만 저장되며 다른 동행자에게 전송되지 않습니다.</p><p class="muted">처음 온라인으로 실행한 뒤 오프라인 준비를 확인하세요. 주기적으로 백업해 주세요.</p><div class="status" id="offline-state">오프라인 준비 확인 중…</div></div></section>'}
function announcements(){return trip.announcements.length?[...trip.announcements].reverse().map(noticeCard).join(''):'<div class="card muted">등록된 공동 공지가 없습니다.</div>'}
function dayView(){const d=day(),p=trip.places[d.city],prev=trip.days[selected-1]?.city,f=d.date==='2027-01-19'||d.date==='2027-02-03';return tabs()+'<section class="dayhead"><div class="muted">'+e(dateLabel(d.date))+' · '+(selected+1)+'일차 / '+trip.days.length+'일</div><h1>'+e(d.title)+'</h1><p>'+e(p?.description||'항공 이동일')+'</p><div class="row">'+(p?mapLink(p.en+' Morocco','지역 지도')+(prev&&prev!==d.city?dirLink([prev,d.city],'오늘 이동 경로'):''):'')+'<button class="btn" data-view="notes">내 기록 작성</button></div></section>'+
 '<section id="live-day-data">'+heading('확정 일정','<span class="chip">최종 일정표</span>')+'<div class="card">'+d.events.map(t=>'<div class="timeline"><span class="node"></span><p>'+e(t)+'</p></div>').join('')+'</div><div class="card"><h3>숙박 · '+e(d.stay)+'</h3><p>'+e(d.hotel||((selected===0||selected===14)?'기내':selected===15?'해당 없음':'호텔 이름·주소 미정'))+'</p>'+(d.hotel?mapLink(d.hotel+' Morocco','숙소 지도'):'')+'<p class="muted">집합: '+e(d.meeting||'미정')+'</p>'+(d.notice?'<p class="notice">'+e(d.notice)+'</p>':'')+'</div></section>'+
 (f||selected===1||selected===14?'<div class="section" id="live-day-flights">'+heading('항공편')+flightCards(selected<2?0:1)+'</div>':'')+
 (p&&selected!==14?'<section class="section">'+heading('랜드마크 · 촬영 후보','<span class="chip orange">추천</span>')+'<p class="muted" style="margin-bottom:12px">실제 방문은 인솔자 일정에 따릅니다. 장소의 운영·접근 여건은 현장에서 확인하세요.</p>'+p.landmarks.map((l,i)=>'<article class="card place"><div><h3>'+e(l.name)+'</h3><p>'+e(l.description)+'</p><button class="btn" data-candidate="'+i+'" style="margin-top:10px">내 경유지로 기록</button></div>'+mapLink(l.query)+'</article>').join('')+'</section>':'')+
 '<section class="section">'+heading('나의 현장 메모','<span class="chip gray">개인 기록</span>')+memoBox()+'<button class="btn full" data-view="notes">경유지 추가 및 메모 관리</button></section>'+dayPager()}
function flightCards(only){return trip.flights.filter((_,i)=>only===undefined||i===only).map(f=>'<div class="card flight"><h3>'+e(f.label)+' · '+e(f.airline??defaultAirline)+'</h3><p class="muted">'+e(f.total)+'</p>'+f.legs.map(l=>'<div class="entry"><strong>'+e(l.flight)+'</strong><p>'+e(l.departure)+'<br>'+e(l.arrival)+'</p><small>비행 '+e(l.duration)+' · '+e(l.cabin??defaultCabin)+' · '+e(l.baggage??defaultBaggage)+'</small></div>').join('')+'<p class="muted" style="margin-top:12px">각 공항 현지 시각 · 항공사 최신 안내 우선</p></div>').join('')}
function dayPager(){return '<div class="row between section"><button class="btn" data-day="'+(selected-1)+'" '+(selected===0?'disabled':'')+'>이전 날짜</button><button class="btn" data-day="'+(selected+1)+'" '+(selected===trip.days.length-1?'disabled':'')+'>다음 날짜</button></div>'}
function memoBox(){return '<div class="card"><label for="daily-note">오늘의 기록</label><textarea id="daily-note" maxlength="50000" placeholder="어디에서 무엇을 보고 촬영했는지 남겨 보세요.">'+e(state.notes[day().date]||'')+'</textarea><div class="row" style="margin-top:10px"><button class="btn warn" id="delete-note">메모 삭제</button></div><div class="status" id="saved-status">'+(storageOK?'자동 저장 · 이 기기에서만 보관':'저장 상태를 확인해 주세요')+'</div></div>'}
function noteView(){let d=day(),arr=state.entries[d.date]||[];return '<div class="heading"><h1>나의 여행수첩</h1><span class="chip gray">개인</span></div><p class="muted">동행자와 공유되지 않습니다. 날짜를 선택하고 사진 촬영 기록을 남기세요.</p>'+tabs()+'<div class="heading"><h2>'+e(dateLabel(d.date))+' · '+e(d.title)+'</h2></div>'+memoBox()+
 '<section class="section">'+heading('실제 방문 경유지','<span class="muted">'+arr.length+'곳</span>')+'<div class="card"><form id="entry-form"><div class="field"><label for="entry-name">장소 이름</label><input id="entry-name" type="text" maxlength="500" required placeholder="시장, 가게, 골목 등"></div><div class="field"><label for="entry-memo">촬영·방문 메모</label><textarea id="entry-memo" maxlength="50000" placeholder="무엇을 찍었나요?"></textarea></div>'+photoSlot(null)+'<div class="row"><button class="btn" type="button" id="gps">현재 GPS 추가</button><button class="btn primary" type="submit">경유지 저장</button></div><p class="status" id="gps-status">위치는 버튼을 누를 때만 요청합니다.</p></form></div>'+arr.map(x=>'<article class="card"><div class="field"><label>장소 이름<input type="text" maxlength="500" data-entry="'+e(x.id)+'" data-field="name" value="'+e(x.name)+'"></label></div><small>'+e(x.time?new Date(x.time).toLocaleString('ko-KR',{timeZone:'Africa/Casablanca'}):'')+' (모로코 시각)</small><div class="field"><label>개인 메모<textarea maxlength="50000" data-entry="'+e(x.id)+'" data-field="memo">'+e(x.memo)+'</textarea></label></div>'+photoSlot(x)+'<div class="row between">'+mapLink(x.lat!==null&&x.lon!==null?x.lat+','+x.lon:x.name+' Morocco',x.lat!==null?'저장 위치 지도':'장소 검색')+'<button class="btn warn" data-delete="'+e(x.id)+'">삭제</button></div>'+(x.lat!==null?'<p class="muted">GPS '+e(x.lat.toFixed(5))+', '+e(x.lon.toFixed(5))+'</p>':'')+'</article>').join('')+(arr.length?'':'<div class="empty">아직 저장한 경유지가 없습니다.</div>')+'</section>'+
 '<section class="section">'+heading('기록 관리')+'<div class="card"><div class="row"><button class="btn primary" id="backup">전체 백업 JSON</button><button class="btn" id="restore">백업 복원</button><button class="btn" id="export">글로 내보내기</button><button class="btn" id="csv">CSV 내보내기</button></div><p id="record-status" class="action-status" role="status">버튼을 선택하면 처리 결과가 여기에 표시됩니다.</p><div id="record-result"></div><p class="muted" style="margin-top:10px">백업 파일은 다운로드 폴더에 보관하세요. 앱 내 브라우저에서 저장이 제한되면 파일 공유 또는 내용 복사를 사용하세요. 복원은 현재 기록을 덮어씁니다. JSON에는 기억용 썸네일도 포함되며 원본 사진은 갤러리에서 별도로 보관하세요.</p></div></section>'+dayPager()}
const phraseGroups=[
 {name:'인사 · 감사',items:[
 ['안녕하세요','Salam alikoum','살라무 알리쿰','السلام عليكم'],
 ['안녕하세요 (인사에 답하기)','Wa alikoum salam','와 알리쿰 살람','وعليكم السلام'],
 ['좋은 아침입니다','Sbah lkhir','스바흐 르키르','صباح الخير'],
 ['좋은 저녁입니다','Msa lkhir','므사 르키르','مسا الخير'],
 ['잘 지내세요?','Labas?','라바스?','لاباس؟'],
 ['잘 지냅니다','Labas, lhamdulillah','라바스, 르함둘릴라','لاباس، الحمد لله'],
 ['감사합니다','Shukran','슈크란','شكرا'],
 ['정말 감사합니다','Shukran bzaf','슈크란 브자프','شكرا بزاف'],
 ['부탁합니다 / 제발','Afak','아팍','عافاك'],
 ['실례합니다 / 죄송합니다','Smeh liya','스메흐 리야','سمح ليا']
 ]},
 {name:'만남 · 자기소개',items:[
 ['저는 한국에서 왔습니다','Ana men Korya','아나 믄 코리아','أنا من كوريا'],
 ['저는 사진을 좋아합니다','Kanbghi tswir','칸브기 츠위르','كنبغي التصوير'],
 ['저는 사진가입니다','Ana msowwer','아나 므쏘우웨르','أنا مصور'],
 ['만나서 반갑습니다','Metsharfin','메트샤르핀','متشرفين'],
 ['모로코가 정말 좋아요','3jebni l-Maghrib bzaf','아즈브니 르마그리브 브자프','عجبني المغرب بزاف'],
 ['정말 아름다워요','Zwin bzaf','즈윈 브자프','زوين بزاف'],
 ['아주 좋습니다','Mzyan bzaf','므지안 브자프','مزيان بزاف'],
 ['네','Iyyeh','이예','إيه'],
 ['아니요','La','라','لا'],
 ['괜찮습니다 / 문제없어요','Ma kayn mushkil','마 카인 무쉬킬','ما كاين مشكل']
 ]},
 {name:'촬영 허락 · 현장 질문',items:[
 ['사진을 찍어도 될까요?','Wash mumkin nsowwer?','와쉬 뭄킨 느소우웨르?','واش ممكن نصور؟'],
 ['당신의 사진을 찍어도 될까요?','Mumkin nsowrek?','뭄킨 느소우렉?','ممكن نصورك؟'],
 ['여기서 사진을 찍어도 될까요?','Mumkin nsowwer hna?','뭄킨 느소우웨르 흐나?','ممكن نصور هنا؟'],
 ['가게 사진을 찍어도 될까요?','Mumkin nsowwer l-hanut?','뭄킨 느소우웨르 르하누트?','ممكن نصور الحانوت؟'],
 ['가게 안에 들어가도 될까요?','Mumkin ndkhel?','뭄킨 느드켈?','ممكن ندخل؟'],
 ['일하는 모습을 찍어도 될까요?','Mumkin nsowrek w nta kat-khdem? / w nti kat-khedmi?','뭄킨 느소우렉 우 은타 캇크뎀? / 우 은티 캇케드미?','ممكن نصورك ونتا كتخدم؟ / ونتي كتخدمي؟'],
 ['동영상을 찍어도 될까요?','Mumkin nsowwer video?','뭄킨 느소우웨르 비디오?','ممكن نصور فيديو؟'],
 ['사진 찍는 데 돈이 드나요?','Tswir b l-flus?','츠위르 블플루스?','التصوير بالفلوس؟'],
 ['얼마예요?','Bshhal?','브슈할?','بشحال؟'],
 ['여기는 촬영이 금지인가요?','Wash tswir memnu3 hna?','와쉬 츠위르 멤누아 흐나?','واش التصوير ممنوع هنا؟']
 ]},
 {name:'촬영 중 · 짧은 요청',items:[
 ['여기','Hna','흐나','هنا'],
 ['저기','Temma','템마','تما'],
 ['조금만','Shwiya','슈위야','شوية'],
 ['한 번 더','Marra khra','마라 크라','مرة خرا'],
 ['잠시만요','Shwiya, afak','슈위야 아팍','شوية، عافاك'],
 ['오른쪽으로 조금','Shwiya l-limin','슈위야 릴리민','شوية لليمين'],
 ['왼쪽으로 조금','Shwiya l-lisar','슈위야 릴리사르','شوية لليسار'],
 ['카메라를 봐 주세요 (남/여)','Shuf / Shufi l-kamira, afak','슈프 / 슈피 르카미라 아팍','شوف / شوفي الكاميرا، عافاك'],
 ['조금 웃어 주세요 (남/여)','Dhek / Dheki shwiya','드헥 / 드헤키 슈위야','ضحك / ضحكي شوية'],
 ['그대로 있어 주세요 (남/여)','Bqa / Bqay hakka','브카 / 브카이 하카','بقا / بقاي هكا']
 ]},
 {name:'사진 보여주기 · 작별',items:[
 ['사진을 보여드릴까요?','Nwerrik tswira?','느웨릭 츠위라?','نوريك تصويرة؟'],
 ['이게 사진입니다','Hadi hiya tswira','하디 히야 츠위라','هادي هي التصويرة'],
 ['사진이 마음에 드세요?','3jebatek tswira?','아즈바텍 츠위라?','عجباتك التصويرة؟'],
 ['사진을 보내 드릴까요?','Nsift lik tswira?','느시프트 리크 츠위라?','نصيفط ليك التصويرة؟'],
 ['사진을 올려도 될까요?','Mumkin npost-i tswira?','뭄킨 느포스티 츠위라?','ممكن نبوستي التصويرة؟'],
 ['사진을 지울게요','Ghadi nmesah tswira','가디 느메사흐 츠위라','غادي نمسح التصويرة'],
 ['사진을 찍지 않겠습니다','Ma ghadi nsowwer-sh','마 가디 느소우웨르쉬','ما غادي نصورش'],
 ['수고하셨습니다 / 건강하세요','Llah i3tik sseha','알라 이아틱 쎄하','الله يعطيك الصحة'],
 ['또 만나요','Ntlqaw marra khra','느틀카오 마라 크라','نتلاقاو مرة خرا'],
 ['안녕히 계세요','Bslama','브슬라마','بسلامة']
 ]}
];
function phraseBook(){return '<section class="section" id="darija">'+heading('사진여행 다리자','<span class="chip orange">50개 표현</span>')+'<p class="muted phrase-help">상황을 선택해 펼치세요. 한글 발음은 근사치이며, 아랍 문자도 함께 보여줄 수 있습니다. 남/여 표기는 상대방에 따라 다르게 말합니다.</p>'+phraseGroups.map((g,i)=>'<details class="card phrase-group" '+(i===0?'open':'')+'><summary><span>'+e(g.name)+'</span><small>'+g.items.length+'개</small></summary><div class="phrase-grid">'+g.items.map(x=>'<div class="phrase"><strong>'+e(x[0])+'</strong><p class="phrase-pron">'+e(x[2])+'</p><small>'+e(x[1])+'</small><p class="arabic" lang="ar" dir="rtl">'+e(x[3])+'</p></div>').join('')+'</div></details>').join('')+'</section>'}
function checkRows(){let list=state.checklist;let done=list.filter(x=>x.done).length;return '<div class="check-summary"><strong>완료 '+done+' / '+list.length+'</strong><span class="muted">이 기기에서만 자동 저장</span></div><progress class="check-progress" max="'+Math.max(1,list.length)+'" value="'+done+'" aria-label="준비물 완료 진행률"></progress><div class="check-list">'+list.map(x=>editingCheckId===x.id?'<form id="check-edit-form" class="check-edit"><label for="check-edit-name">항목 수정</label><input id="check-edit-name" type="text" required maxlength="160" value="'+e(x.name)+'"><div class="row"><button class="btn primary" type="submit">저장</button><button class="btn" id="check-cancel" type="button">취소</button></div></form>':'<div class="check-row"><label class="check"><input type="checkbox" data-check="'+e(x.id)+'" '+(x.done?'checked':'')+'><span>'+e(x.name)+'</span></label><div class="check-actions"><button class="btn check-action" data-check-edit="'+e(x.id)+'" aria-label="'+e(x.name)+' 수정">수정</button><button class="btn check-action warn" data-check-remove="'+e(x.id)+'" aria-label="'+e(x.name)+' 삭제">삭제</button></div></div>').join('')+(!list.length?'<p class="empty">준비물 목록이 비었습니다. 아래에서 추가하세요.</p>':'')+'</div>'}
function checklistView(){return '<section class="section" id="checklist">'+heading('개인 준비물 체크리스트')+'<div class="card"><p class="muted">기본 준비물을 자유롭게 수정하거나 내 물품을 추가하세요. 전체 백업 JSON에 함께 저장됩니다.</p><div id="checklist-content">'+checkRows()+'</div><form id="check-add-form" class="check-add"><label for="check-add-name">새 준비물</label><div class="check-add-row"><input id="check-add-name" type="text" maxlength="160" required placeholder="예: 카메라 청소용품"><button class="btn primary" type="submit">추가</button></div></form></div></section>'}
function renderChecklist(){const el=$('#checklist-content');if(el)el.innerHTML=checkRows()}
function updateCheckSummary(){const summary=$('.check-summary strong'),progress=$('.check-progress');let done=state.checklist.filter(x=>x.done).length;if(summary)summary.textContent='완료 '+done+' / '+state.checklist.length;if(progress)progress.value=done}
function infoView(){return '<div class="page-intro"><div class="eyebrow">2027 모로코 사진여행</div><h1>여행 정보</h1><p>여행에 필요한 회화와 개인 준비물을 한곳에서 확인하세요.</p><div class="row info-shortcuts"><button class="btn" data-scroll="darija">다리자 50문장</button><button class="btn" data-scroll="checklist">준비물 체크</button><button class="btn" data-scroll="flights">항공편</button></div></div>'+phraseBook()+checklistView()+'<section class="section" id="flights">'+heading('왕복 항공편')+flightCards()+'</section><section class="section">'+heading('앱 설정')+'<div class="card"><div class="row"><button class="btn" id="install">홈 화면 설치</button><button class="btn" id="large">'+(state.large?'기본 글씨':'큰 글씨')+'</button><button class="btn" id="app-update" '+(appUpdating?'disabled':'')+'>앱 업데이트</button></div><p class="action-status" id="app-update-status" role="status">'+e(appUpdateMessage||'앱 버전 '+APP_VERSION+' · 일정, 화면, 이미지 업데이트를 확인합니다.')+'</p><p class="action-status" id="install-status" role="status">설치 가능 여부 확인 중…</p><div id="install-help" hidden></div><p class="status" id="offline-state"></p></div></section><section class="section">'+heading('공동 일정 관리')+'<div class="card"><p>관리자만 로그인하여 공지, 집합 장소, 일정, 숙소, 항공편을 게시할 수 있습니다.</p><a class="btn primary" href="https://morocco-2027-travel-notices.magneticsaffron512.chatgpt.site/admin" target="_blank" rel="noopener">관리자 로그인 및 공지 게시</a><p class="muted">동행자는 로그인할 필요가 없습니다. 개인 기록은 공유되지 않습니다.</p></div></section><footer>2027 모로코 사진여행<br>확정 일정표 및 항공편: 제공된 원본(2026년 12월)<br>랜드마크는 추천 정보이며 실제 일정이 아닙니다.<br><a href="https://www.visitmorocco.com/en/discover-morocco/medinas-in-morocco" target="_blank" rel="noopener">모로코 관광청 지역 정보</a></footer>'}
function render(){clearPhotoTransient();if(exportFile){URL.revokeObjectURL(exportFile.url);exportFile=null}pendingRestore=null;document.documentElement.classList.toggle('bigtext',state.large);main.innerHTML='<section id="live-panel" aria-label="공동 공지">'+livePanel()+'</section>'+({home,day:dayView,notes:noteView,info:infoView}[view]||home)();document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===view);b.setAttribute('aria-current',b.dataset.tab===view?'page':'false')});$('#route-map')&&drawMap();let active=$('.tabs .active');if(active)active.scrollIntoView({block:'nearest',inline:'center'});updateOffline();updateInstallState()}
function updateOffline(){const el=$('#offline-state');if(!el)return;el.textContent=navigator.onLine?'온라인 · 오프라인 준비 확인 중…':'오프라인 모드 · 저장된 일정 사용';if('serviceWorker' in navigator){navigator.serviceWorker.getRegistration().then(r=>{if(el.isConnected)el.textContent=(navigator.onLine?'온라인':'오프라인')+' · '+(r?.active?'오프라인 저장 준비됨':'최초 온라인 접속 후 준비됩니다')}).catch(()=>{})}else el.textContent='이 환경은 오프라인 설치를 지원하지 않습니다.'}
let pendingGps=null;
async function addEntry(name,memo='',gps=null,photos=[]){const d=day().date,old=state.entries[d]||[];const item={id:uid(),name:name.trim(),memo,time:new Date().toISOString(),lat:gps?.lat??null,lon:gps?.lon??null,photos:normalizePhotos({photos})};state.entries[d]=[...old,item];if(await save())return item;state.entries[d]=old;return null}
function validThumb(v){return typeof v==='string'&&v.length<=THUMB_MAX&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:''}
function normalizePhotos(item){const raw=Array.isArray(item?.photos)?item.photos:item?.thumb?[{thumb:item.thumb,photoName:item.photoName}]:[];const used=new Set();return raw.filter(x=>x&&validThumb(x.thumb)).slice(0,PHOTO_LIMIT).map(x=>{let id=typeof x.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x.id)?x.id:uid();if(used.has(id))id=uid();used.add(id);return {id,thumb:x.thumb,photoName:typeof x.photoName==='string'?x.photoName.slice(0,250):''}})}
function clearPhotoTransient(){newPhotos=[]}
function requestOriginalDownload(file,name){
 let url,link;
 try{
  url=URL.createObjectURL(file);link=document.createElement('a');link.href=url;link.download=name;link.hidden=true;document.body.append(link);link.click();return true
 }catch{return false}
 finally{link?.remove();if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)}
}
function findPhotoEntry(key){return key?(state.entries[day().date]||[]).find(x=>x.id===key):null}
function photoSlot(item){const key=item?.id||'';return '<div class="photo-slot" data-photo-slot="'+e(key)+'">'+photoSlotContent(item,key)+'</div>'}
function photoSlotContent(item,key){
 const photos=item?item.photos:newPhotos,full=photos.length>=PHOTO_LIMIT;
 return '<div class="photo-title"><strong>기억용 사진</strong><small>'+photos.length+' / '+PHOTO_LIMIT+'장 · 썸네일</small></div>'+
 (photos.length?'<div class="photo-strip" aria-label="기억용 사진 목록">'+photos.map((p,i)=>'<div class="photo-tile"><button type="button" class="photo-zoom" data-photo-view="'+e(p.id)+'" aria-label="사진 '+(i+1)+' 확대"><img src="'+e(p.thumb)+'" alt="경유지 사진 '+(i+1)+'"></button><small>'+e(p.photoName||'사진 '+(i+1))+'</small><button type="button" class="btn warn photo-delete" data-photo-remove="'+e(p.id)+'" aria-label="사진 '+(i+1)+' 삭제">삭제</button></div>').join('')+'</div><p class="muted">좌우로 밀어서 더 보기 · 사진을 누르면 확대</p>':'<p class="muted">장소를 기억할 사진을 남겨 보세요.</p>')+
 (full?'<p class="status">10장까지 추가했습니다. 다른 사진을 넣으려면 한 장을 삭제하세요.</p>':'<div class="row photo-actions"><label class="btn photo-picker">사진 촬영<input type="file" accept="image/*" capture="environment" data-photo-target="'+e(key)+'" data-photo-source="camera" aria-label="사진 촬영"></label><label class="btn photo-picker">갤러리에서 추가<input type="file" accept="image/*" multiple data-photo-target="'+e(key)+'" data-photo-source="gallery" aria-label="갤러리에서 사진 여러 장 선택"></label></div>')+
 '<p class="status photo-status" role="status">'+(photos.length?'기존 사진은 유지됩니다. 직접 촬영한 원본은 자동 다운로드를 요청합니다.':'직접 촬영 시 원본 자동 다운로드를 요청합니다. 갤러리 또는 다운로드 폴더를 확인하세요.')+'</p>';
}
function photoStatus(slot,message){const status=slot?.querySelector('.photo-status');if(status)status.textContent=message;toast(message)}
function previewWaypointPhoto(button){const slot=button.closest('.photo-slot'),item=findPhotoEntry(slot.dataset.photoSlot),photos=item?item.photos:newPhotos,p=photos.find(x=>x.id===button.dataset.photoView);if(!p)return;const dialog=document.createElement('dialog');dialog.className='photo-dialog';dialog.innerHTML='<div class="photo-dialog-head"><strong>'+e(p.photoName||'기억용 사진')+'</strong><button type="button" class="btn" aria-label="확대 닫기">닫기</button></div><img src="'+e(p.thumb)+'" alt="확대한 기억용 사진"><p class="muted">저장된 썸네일 확대 보기 · 고화질 원본은 갤러리에서 확인하세요.</p>';document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('click',ev=>{if(ev.target===dialog)dialog.close()});dialog.addEventListener('close',()=>{dialog.remove();button.focus()},{once:true});dialog.showModal()}
async function makeThumbnail(file){
 if(!file||file.size>40*1024*1024)throw Error('사진이 너무 큽니다. 40MB 이하 사진을 선택하세요.');
 if(file.type&&!file.type.startsWith('image/'))throw Error('이미지 파일을 선택하세요.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('이 사진 형식을 읽을 수 없습니다. JPG 또는 PNG로 선택하세요.'));img.src=url});
  if(!img.naturalWidth||!img.naturalHeight)throw Error('사진을 읽을 수 없습니다.');
  const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');if(!ctx)throw Error('사진 변환을 사용할 수 없습니다.');
  for(const max of [360,280,200,144]){const ratio=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);for(const quality of [.77,.60,.44]){const data=canvas.toDataURL('image/jpeg',quality);if(validThumb(data))return data}}
  throw Error('썸네일을 만들 수 없습니다.');
 }finally{URL.revokeObjectURL(url)}
}
async function chooseWaypointPhoto(input){
 const slot=input.closest('.photo-slot'),key=input.dataset.photoTarget,source=input.dataset.photoSource,files=Array.from(input.files||[]);if(!slot||!files.length||slot.dataset.busy)return;
 const item=findPhotoEntry(key);if(key&&!item)return;const photos=item?item.photos:newPhotos;
 const available=PHOTO_LIMIT-photos.length;if(available<=0){photoStatus(slot,'최대 10장까지 저장할 수 있습니다.');return}
 const request=Symbol();slot._photoRequest=request;slot.dataset.busy='true';slot.querySelectorAll('input,button').forEach(x=>x.disabled=true);photoStatus(slot,'사진을 준비하는 중…');
 const added=[],errors=[];let downloadRequested=0,downloadFailed=0;
 try{
  for(const file of files.slice(0,available)){
   try{
    const id=uid(),extension=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'})[file.type]||(/\.([a-zA-Z0-9]{1,5})$/.exec(file.name||'')?.[1])||'jpg';
    const photoName=source==='camera'?'morocco-'+day().date+'-'+Date.now()+'-'+id.slice(0,6)+'.'+extension:String(file.name||'경유지 사진').slice(0,250);
    if(source==='camera'&&(!file.type||file.type.startsWith('image/'))){if(requestOriginalDownload(file,photoName))downloadRequested++;else downloadFailed++}
    const thumb=await makeThumbnail(file);if(!slot.isConnected||slot._photoRequest!==request)return;
    added.push({id,thumb,photoName});
   }catch(err){errors.push(err.message)}
  }
  if(!added.length){photoStatus(slot,'사진 추가 실패: '+(errors[0]||'사진을 읽을 수 없습니다.')+(downloadRequested?' · 원본 다운로드 요청은 진행되었습니다. 다운로드 폴더를 확인하세요.':''));return}
  if(!slot.isConnected||slot._photoRequest!==request)return;
  const next=[...photos,...added];
  if(item){item.photos=next;if(!await save()){item.photos=photos;photoStatus(slot,'사진 저장 실패: 기존 사진은 유지됩니다. 저장공간을 확인하세요.');return}}
  else newPhotos=next;
  if(!slot.isConnected)return;
  slot.innerHTML=photoSlotContent(item,key);
  photoStatus(slot,added.length+'장 추가 완료 · 총 '+next.length+'장'+(files.length>available?' · 10장 초과 선택분은 제외했습니다.':'')+(errors.length?' · '+errors.length+'장 읽기 실패.':'')+(source==='camera'?(downloadRequested?' · 원본 자동 다운로드 요청 · 갤러리 또는 다운로드 폴더 확인':'')+(downloadFailed?' · 원본 다운로드 요청 실패. 기본 카메라로 촬영 후 갤러리에서 추가하세요.':'')+(item?'':' · 경유지 저장을 누르세요.'):item?'':' · 경유지 저장을 누르세요.'));
 }catch(err){photoStatus(slot,'사진 추가 실패: '+err.message)}
 finally{if(slot.isConnected&&slot._photoRequest===request){delete slot.dataset.busy;input.value='';slot.querySelectorAll('input,button').forEach(x=>x.disabled=false)}}
}
function removeWaypointPhoto(button){
 const slot=button.closest('.photo-slot'),key=slot.dataset.photoSlot,id=button.dataset.photoRemove;
 confirmAction('이 사진의 썸네일만 삭제할까요? 휴대폰 갤러리 원본과 다른 사진은 유지됩니다.',async()=>{
  if(!slot.isConnected||slot.dataset.busy)return;
  const item=findPhotoEntry(key);if(key&&!item)return;const photos=item?item.photos:newPhotos;
  const next=photos.filter(p=>p.id!==id);if(next.length===photos.length)return;
  slot.dataset.busy='true';slot.querySelectorAll('input,button').forEach(x=>x.disabled=true);
  try{if(item){item.photos=next;if(!await save()){item.photos=photos;photoStatus(slot,'삭제 실패: 기존 사진을 유지했습니다.');return}}else newPhotos=next;
   slot.innerHTML=photoSlotContent(item,key);photoStatus(slot,'사진 삭제 완료 · 나머지 '+next.length+'장 유지');
  }finally{delete slot.dataset.busy;slot.querySelectorAll('input,button').forEach(x=>x.disabled=false)}
 })
}
function prepareFile(name,body,mime,target='#record-result'){
 const panel=$(target);if(!panel){toast('파일을 준비할 화면이 없습니다.');return}
 try{
  if(exportFile)URL.revokeObjectURL(exportFile.url);
  const blob=new Blob([body],{type:mime});const url=URL.createObjectURL(blob);exportFile={name,body,mime,url,blob};
  panel.innerHTML='<div class="file-result"><strong>'+e(name)+'</strong><p class="status">파일이 준비되었습니다. 다운로드 후 저장 여부를 확인하세요.</p><div class="row"><a class="btn primary" id="file-download" href="'+e(url)+'" download="'+e(name)+'">파일 다운로드</a><button class="btn" id="file-share">파일 공유·저장</button><button class="btn" id="file-copy">내용 복사</button></div><details><summary>다운로드가 안 될 때 내용 직접 복사</summary><textarea id="file-text" readonly aria-label="내보내기 파일 내용"></textarea></details><p class="action-status" id="file-status" role="status">파일 준비 완료 · 저장 버튼을 이용하세요.</p></div>';
  $('#file-text').value=body;
  if(target==='#record-result')recordStatus('파일 준비 완료: '+name);else toast('공동 일정 변경 파일 준비 완료 · 아직 게시되지 않았습니다.');
  // A real visible link remains available even if the embedded browser blocks downloads.
 }catch(err){toast('파일 준비 실패: '+err.message)}
}
function fileStatus(message){const el=$('#file-status');if(el)el.textContent=message;toast(message)}
function restorePicker(){pendingRestore=null;$('#record-result').innerHTML='<div class="file-result"><label for="restore-file-visible">백업 JSON 파일 선택</label><input type="file" id="restore-file-visible" accept=".json,application/json"><p class="muted">파일을 선택한 다음 내용을 확인하고 복원하세요.</p><div id="restore-confirm"></div><button class="btn" id="restore-cancel">취소</button></div>';recordStatus('복원 준비: 백업 JSON 파일을 선택하세요.')}
async function readRestore(f){pendingRestore=null;const el=$('#restore-confirm');if(!f){recordStatus('파일 선택이 취소되었습니다.');return}try{if(f.size>100*1024*1024)throw Error('백업 파일이 너무 큽니다.');const n=validateBackup(JSON.parse(await f.text()));if(!el?.isConnected)return;pendingRestore=n;const notes=Object.values(n.notes).filter(x=>x.trim()).length,entries=Object.values(n.entries).reduce((a,x)=>a+x.length,0),photos=Object.values(n.entries).flat().reduce((a,x)=>a+x.photos.length,0);el.innerHTML='<p class="action-status">파일 확인 완료: 일일 메모 '+notes+'개 · 경유지 '+entries+'곳 · 사진 '+photos+'장 · 준비물 '+n.checklist.length+'개</p><p>현재 개인 기록을 이 백업으로 교체할까요?</p><button class="btn primary" id="restore-confirm-btn">복원 실행</button>';recordStatus('백업 파일 확인 완료 · 복원 실행을 눌러 주세요.')}catch(err){if(el?.isConnected)el.textContent='복원 실패: '+err.message;recordStatus('복원 실패: '+err.message)}}
function confirmAction(message,action){
 const el=$('#action-confirm'),yes=el.querySelector('#action-yes'),no=el.querySelector('#action-no'),previous=document.activeElement,background=[main,$('.top'),$('.nav')].filter(Boolean);
 el.querySelector('p').textContent=message;el.hidden=false;background.forEach(x=>x.inert=true);
 function close(){el.hidden=true;background.forEach(x=>x.inert=false);yes.onclick=no.onclick=el.onkeydown=null;if(previous?.isConnected)previous.focus()}
 yes.onclick=()=>{close();action()};no.onclick=()=>{close();toast('삭제를 취소했습니다. 기존 기록은 유지됩니다.')};
 el.onkeydown=ev=>{if(ev.key==='Escape'){ev.preventDefault();no.click()}else if(ev.key==='Tab'){ev.preventDefault();(document.activeElement===no?yes:no).focus()}};
 no.focus();
}
function isInstalled(){return installedThisSession||navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches===true}
function embedded(){try{return window.self!==window.top}catch{return true}}
function updateInstallState(message){const el=$('#install-status'),b=$('#install');if(!el||!b)return;const done=isInstalled();b.textContent=done?'설치 상태 확인':installPrompt?'홈 화면 설치':'홈 화면 설치 안내';el.textContent=message||(done?'홈 화면 앱으로 설치되었거나 실행 중입니다.':installPrompt?'설치 가능 · 버튼을 눌러 설치하세요.':embedded()?'앱 내 화면에서는 설치가 제한될 수 있습니다.':'설치 창을 사용할 수 없으면 브라우저 메뉴에서 설치하세요.')}
function installGuide(message){const el=$('#install-help');if(!el)return;const url=new URL('./',location.href).href;
 el.hidden=false;el.innerHTML='<div class="file-result install-guide"><h3>휴대폰 홈 화면에 추가하는 방법</h3><p>먼저 아래 주소를 일반 브라우저에서 직접 열어 주세요. ChatGPT·카카오톡 내부 화면에서는 설치가 제한될 수 있습니다.</p><div class="row"><a class="btn primary" href="'+e(url)+'" target="_blank" rel="noopener noreferrer" id="install-open">새 브라우저 탭에서 열기</a><button class="btn" id="install-copy">앱 주소 복사</button></div><label for="install-url">앱 주소</label><input id="install-url" type="text" readonly value="'+e(url)+'"><div class="entry"><h3>갤럭시 · Android (Chrome)</h3><ol><li>Chrome에서 위 주소를 엽니다.</li><li>오른쪽 위 점 세 개 메뉴를 누릅니다.</li><li>앱 설치 또는 홈 화면에 추가를 선택합니다.</li></ol><h3>iPhone (Safari)</h3><ol><li>Safari에서 위 주소를 엽니다.</li><li>공유 메뉴에서 홈 화면에 추가를 선택합니다.</li><li>웹 앱으로 열기 옵션이 보이면 선택하고 추가합니다.</li></ol><p class="muted">홈 화면에서 열어 오프라인 준비 상태를 확인하세요. 개인 기록이 이미 있다면 먼저 백업하세요. 브라우저마다 개인 기록 저장 공간이 다를 수 있습니다.</p></div></div>';
 updateInstallState(message);el.scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function requestInstall(){
 if(isInstalled()){updateInstallState('이미 설치되었거나 홈 화면 앱에서 실행 중입니다.');toast('이미 설치되었거나 홈 화면 앱에서 실행 중입니다.');return}
 if(!installPrompt){installGuide('설치 방법을 아래에 표시했습니다. 일반 브라우저 메뉴를 이용하세요.');toast('설치 방법을 확인하세요.');return}
 const p=installPrompt;installPrompt=null;updateInstallState('브라우저 설치 창을 여는 중…');
 try{await p.prompt();const choice=await p.userChoice;if(choice.outcome==='accepted'){updateInstallState('설치 요청이 수락되었습니다. 홈 화면에 아이콘이 추가되는지 확인하세요.');toast('설치 요청이 수락되었습니다.')}else{installGuide('설치를 취소했습니다. 필요할 때 다시 설치하세요.');toast('설치를 취소했습니다.')}}catch{installGuide('설치 창을 열 수 없습니다. 아래 브라우저별 안내를 이용하세요.');toast('설치 창을 열 수 없습니다.')}
}

function asText(){return trip.title+' — 나의 여행수첩\n\n'+trip.days.map(d=>d.date+' '+d.title+'\n'+(state.notes[d.date]||'')+'\n'+(state.entries[d.date]||[]).map(x=>'• '+x.name+'\n'+x.memo+(x.photos.length?'\n기억용 사진: '+x.photos.map(p=>p.photoName||'첨부 사진').join(', '):'')+(x.lat!==null?'\nGPS: '+x.lat+','+x.lon:'')).join('\n')+'\n').join('\n')}
function asCSV(){const quote=x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';let rows=[['날짜','여행 지역','구분','장소','기록','방문 시각','위도','경도','기억용 사진 파일명']];for(const d of trip.days){if(state.notes[d.date])rows.push([d.date,d.title,'일일 메모','',state.notes[d.date],'','','','']);for(const x of state.entries[d.date]||[])rows.push([d.date,d.title,'경유지',x.name,x.memo,x.time,x.lat,x.lon,x.photos.map(p=>p.photoName||'첨부 사진').join('; ')])}return '\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n')}
async function refresh(){await liveCheck(true)}
function updateAppStatus(message){appUpdateMessage=message;const el=$('#app-update-status');if(el)el.textContent=message;const b=$('#app-update');if(b)b.disabled=appUpdating}
async function updateApp(){
 if(appUpdating)return;
 if(!navigator.onLine){updateAppStatus('오프라인 상태입니다. 인터넷 연결 후 다시 시도하세요. 기존 기록은 유지됩니다.');toast('인터넷 연결 후 업데이트하세요.');return}
 appUpdating=true;updateAppStatus('최신 앱 파일을 확인하는 중…');toast('앱 업데이트 확인 중…');
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),30000);
 try{
  const stamp=Date.now();
  // Unique requests bypass the HTTP cache; the worker must not return an offline fallback to a probe.
  let done=0;
  await Promise.all(UPDATE_FILES.map(async name=>{
   const url=new URL(name,new URL('./',location.href));url.searchParams.set('app-update',stamp);
   const response=await fetch(url,{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('파일 확인 실패: '+name);
   if(name==='trip.json'){const n=await response.json();if(n.tripId!==trip.tripId||!Array.isArray(n.days)||n.days.length!==16)throw Error('공동 일정 확인 실패')}else await response.arrayBuffer();
   updateAppStatus('최신 앱 파일 확인 중 · '+(++done)+'/'+UPDATE_FILES.length);
  }));
  if('serviceWorker' in navigator){
   const registration=await navigator.serviceWorker.getRegistration();
   if(registration){await Promise.race([registration.update(),new Promise((_,reject)=>setTimeout(()=>reject(Error('서비스 워커 확인 시간 초과')),10000))]);}
  }
  updateAppStatus('최신 파일 확인 완료 · 앱을 다시 불러옵니다.');toast('앱 업데이트 확인 완료 · 다시 시작합니다.');
  const url=new URL(location.href);url.searchParams.set('app-reload',stamp);location.replace(url.href);
 }catch(err){controller.abort();appUpdating=false;updateAppStatus('업데이트 실패: 인터넷 연결을 확인하고 다시 시도하세요. 개인 기록은 유지됩니다.');toast('업데이트 실패 · 기존 기록 유지')}
 finally{clearTimeout(timeout)}
}
function showDraft(){draft=JSON.parse(JSON.stringify(trip));$('#draft-editor').innerHTML='<div class="field"><label for="draft-day">수정할 날짜</label><select id="draft-day">'+draft.days.map((d,i)=>'<option value="'+i+'">'+e(d.date+' '+d.title)+'</option>').join('')+'</select></div><div id="draft-fields"></div><details class="flight-editor"><summary>왕복 항공편 수정</summary><p class="muted">각 구간의 항공편, 출발·도착 현지 시각과 터미널, 환승 시간, 수하물 등을 수정할 수 있습니다. 날짜 또는 시간이 바뀌면 위 날짜별 확정 일정에도 반영하세요.</p><div id="draft-flights"></div></details><div class="field"><label>새 공지 제목<input type="text" id="draft-title"></label></div><div class="field"><label>새 공지 내용<textarea id="draft-notice"></textarea></label></div><button class="btn primary" id="draft-download">수정된 trip.json 다운로드</button><p class="muted">이 파일은 본인만 다운로드합니다. 게시하려면 관리자 계정에서 배포해야 합니다.</p><div id="draft-file-result"></div>';draftFields(0);draftFlights();toast('관리자 변경 초안 편집을 시작합니다.')}
function flightInput(fi,li,key,label,value){return '<div class="field"><label>'+e(label)+'<input type="text" data-flight-index="'+fi+'" data-leg-index="'+li+'" data-flight-field="'+key+'" value="'+e(value)+'"></label></div>'}
function draftFlights(){$('#draft-flights').innerHTML=draft.flights.map((f,fi)=>'<div class="card flight"><h3>'+e(f.label)+'</h3>'+flightInput(fi,-1,'airline','항공사',f.airline??defaultAirline)+flightInput(fi,-1,'total','총 소요시간 · 환승 정보',f.total)+f.legs.map((l,li)=>'<div class="entry"><h3>'+(li+1)+'번째 비행 구간</h3>'+flightInput(fi,li,'flight','항공편 번호',l.flight)+flightInput(fi,li,'departure','출발 날짜·시각·공항·터미널',l.departure)+flightInput(fi,li,'arrival','도착 날짜·시각·공항·터미널',l.arrival)+flightInput(fi,li,'duration','비행시간',l.duration)+flightInput(fi,li,'cabin','좌석 등급',l.cabin??defaultCabin)+flightInput(fi,li,'baggage','수하물 허용량',l.baggage??defaultBaggage)+'</div>').join('')+'</div>').join('')}
function draftFields(i){const d=draft.days[i];$('#draft-fields').innerHTML='<div class="field"><label>확정 일정 (한 줄씩)<textarea data-draft="events">'+e(d.events.join('\n'))+'</textarea></label></div><div class="field"><label>호텔 이름·주소<input type="text" data-draft="hotel" value="'+e(d.hotel)+'"></label></div><div class="field"><label>집합 정보<input type="text" data-draft="meeting" value="'+e(d.meeting)+'"></label></div><div class="field"><label>당일 공지<textarea data-draft="notice">'+e(d.notice)+'</textarea></label></div>'}
document.addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b){if(ev.target.closest('#file-download'))fileStatus('다운로드를 요청했습니다. 기기의 다운로드 폴더를 확인하세요.');else if(ev.target.closest('#install-open'))toast('새 탭을 엽니다. 설치가 제한되면 주소를 일반 브라우저에 붙여 넣으세요.');else if(ev.target.closest('.maplink'))toast('구글지도를 엽니다.');return}const id=b.id;
 if(b.dataset.ackNotice){await acknowledgeNotice(b.dataset.ackNotice);return}
 if(id==='push-enable'){await enableNoticePush();return}
 if(id==='push-disable'){await disableNoticePush();return}
 if(id==='live-refresh'){await liveCheck(true);return}
 if(b.dataset.tab){pendingGps=null;setView(b.dataset.tab);return}
 if(b.dataset.view){pendingGps=null;setView(b.dataset.view);if(b.dataset.scroll)document.getElementById(b.dataset.scroll)?.scrollIntoView({behavior:'smooth',block:'start'});return}
 if(b.dataset.day!==undefined){pendingGps=null;changeDay(+b.dataset.day);return}
 if(b.dataset.openDay!==undefined){setView('day',+b.dataset.openDay);return}
 if(b.dataset.candidate!==undefined){let l=trip.places[day().city].landmarks[+b.dataset.candidate];setView('notes');$('#entry-name').value=l.name;$('#entry-memo').focus();toast('실제 방문했다면 메모를 넣고 저장하세요.');return}
 if(b.dataset.photoView!==undefined){previewWaypointPhoto(b);return}
 if(b.dataset.photoRemove!==undefined){removeWaypointPhoto(b);return}
 if(b.dataset.delete){const date=day().date,id=b.dataset.delete,item=(state.entries[date]||[]).find(x=>x.id===id);if(!item){toast('삭제할 기록이 없습니다.');return}confirmAction('“'+item.name+'” 경유지 기록을 삭제할까요? 장소, 메모, 썸네일이 함께 삭제됩니다. 갤러리 원본은 유지됩니다.',async()=>{const old=state.entries[date]||[];state.entries[date]=old.filter(x=>x.id!==id);if(await save()){render();toast('경유지 기록이 삭제되었습니다.')}else{state.entries[date]=old;render();toast('삭제 실패: 기존 기록을 유지했습니다.')}});return}
 if(id==='delete-note'){const date=day().date;if(!state.notes[date]){toast('삭제할 메모가 없습니다.');return}confirmAction(dateLabel(date)+' 일일 메모를 삭제할까요? 경유지 기록은 유지됩니다.',async()=>{const old=state.notes[date];delete state.notes[date];if(await save()){render();toast('메모가 삭제되었습니다.')}else{state.notes[date]=old;render();toast('삭제 실패: 기존 메모를 유지했습니다.')}});return}
 if(b.dataset.scroll){document.getElementById(b.dataset.scroll)?.scrollIntoView({behavior:'smooth',block:'start'});return}
 if(b.dataset.checkEdit){editingCheckId=b.dataset.checkEdit;renderChecklist();$('#check-edit-name')?.focus();toast('준비물 수정 중');return}
 if(id==='check-cancel'){editingCheckId=null;renderChecklist();toast('수정을 취소했습니다.');return}
 if(b.dataset.checkRemove){const item=state.checklist.find(x=>x.id===b.dataset.checkRemove);if(item)confirmAction('“'+item.name+'” 항목을 삭제할까요?',async()=>{const old=state.checklist;state.checklist=old.filter(x=>x.id!==item.id);if(await save()){if(editingCheckId===item.id)editingCheckId=null;renderChecklist();toast('준비물 삭제 완료')}else{state.checklist=old;renderChecklist();toast('삭제 실패: 기존 준비물을 유지했습니다.')}});return}
 if(id==='share'){try{if(navigator.share){await navigator.share({title:document.title,url:location.href});toast('공유 요청 완료')}else{await navigator.clipboard.writeText(location.href);toast('앱 주소가 복사되었습니다.')}}catch(err){toast(err.name==='AbortError'?'공유가 취소되었습니다.':'주소창의 링크를 복사해 공유하세요.')}return}
 if(id==='refresh'){toast('공동 일정 확인 중…');await refresh();return}
 if(id==='app-update'){await updateApp();return}
 if(id==='large'){state.large=!state.large;const ok=await save();render();if(ok)toast(state.large?'큰 글씨로 변경했습니다.':'기본 글씨로 변경했습니다.');return}
 if(id==='install'){await requestInstall();return}
 if(id==='install-copy'){const input=$('#install-url');try{await navigator.clipboard.writeText(input.value);updateInstallState('앱 주소 복사 완료 · Chrome 또는 Safari 주소창에 붙여 넣으세요.');toast('앱 주소가 복사되었습니다.')}catch{input.focus();input.select();updateInstallState('자동 복사가 제한되었습니다. 선택한 주소를 직접 복사하세요.');toast('선택한 주소를 직접 복사하세요.')}return}
 if(id==='gps'){if(!navigator.geolocation){toast('이 브라우저는 GPS를 지원하지 않습니다.');return}let stamp=day().date,el=$('#gps-status');el.textContent='현재 위치 확인 중…';navigator.geolocation.getCurrentPosition(p=>{if(view==='notes'&&day().date===stamp&&el.isConnected){pendingGps={lat:p.coords.latitude,lon:p.coords.longitude};el.textContent='GPS 확인: '+pendingGps.lat.toFixed(5)+', '+pendingGps.lon.toFixed(5)+' · 저장 버튼을 누르세요.'}},err=>{if(el.isConnected)el.textContent='위치를 가져오지 못했습니다. 위치 권한과 GPS를 확인하세요.'},{enableHighAccuracy:true,timeout:15000,maximumAge:0});return}
 if(id==='backup'){prepareFile('morocco-2027-backup-'+today()+'.json',JSON.stringify(state,null,2),'application/json');return}
 if(id==='restore'){restorePicker();return}
 if(id==='restore-cancel'){pendingRestore=null;$('#record-result').innerHTML='';recordStatus('복원을 취소했습니다.');return}
 if(id==='restore-confirm-btn'){if(!pendingRestore){recordStatus('먼저 백업 파일을 선택하세요.');return}const old=state;state=pendingRestore;if(await save()){render();recordStatus('개인 기록 복원 완료')}else{state=old;recordStatus('복원 실패: 기존 기록을 유지했습니다.')}return}
 if(id==='export'){prepareFile('morocco-2027-notes.txt',asText(),'text/plain;charset=utf-8');return}
 if(id==='csv'){prepareFile('morocco-2027-notes.csv',asCSV(),'text/csv;charset=utf-8');return}
 if(id==='file-copy'&&exportFile){try{await navigator.clipboard.writeText(exportFile.body);fileStatus('파일 내용이 복사되었습니다.')}catch{const t=$('#file-text');t.closest('details').open=true;t.focus();t.select();fileStatus('자동 복사가 제한되었습니다. 선택된 내용을 직접 복사하세요.')}return}
 if(id==='file-share'&&exportFile){try{const f=new File([exportFile.blob],exportFile.name,{type:exportFile.mime});if(!navigator.canShare?.({files:[f]}))throw Error();await navigator.share({files:[f],title:exportFile.name});fileStatus('파일 공유 요청 완료 · 저장 위치를 확인하세요.')}catch(err){fileStatus(err.name==='AbortError'?'파일 공유가 취소되었습니다.':'이 브라우저는 파일 공유를 지원하지 않습니다. 다운로드 또는 내용 복사를 이용하세요.')}return}
 if(id==='edit-draft'){showDraft();return}
 if(id==='draft-download'){const title=$('#draft-title').value.trim(),txt=$('#draft-notice').value.trim();if(title||txt){if(!title||!txt){toast('공지 제목과 내용을 모두 입력하세요.');return}draft.announcements.push({title,text:txt,date:today()});$('#draft-title').value='';$('#draft-notice').value=''}draft.updated=today();prepareFile('trip.json',JSON.stringify(draft,null,2),'application/json','#draft-file-result');return}
});
document.addEventListener('input',async ev=>{let t=ev.target;if(t.id==='daily-note'){state.notes[day().date]=t.value;if(await save()){const status=$('#saved-status');if(status)status.textContent='자동 저장 완료 · 이 기기에만 보관'}}if(t.dataset.entry){let obj=(state.entries[day().date]||[]).find(x=>x.id===t.dataset.entry);if(obj&&['name','memo'].includes(t.dataset.field)){obj[t.dataset.field]=t.value;if(await save())toast('경유지 기록 자동 저장 완료')}}if(t.dataset.flightField&&draft){const f=draft.flights[+t.dataset.flightIndex],l=+t.dataset.legIndex;(l<0?f:f.legs[l])[t.dataset.flightField]=t.value}if(t.dataset.draft&&draft){let d=draft.days[+$('#draft-day').value];d[t.dataset.draft]=t.dataset.draft==='events'?t.value.split('\n').map(x=>x.trim()).filter(Boolean):t.value}});
document.addEventListener('change',async ev=>{let t=ev.target;if(t.dataset.photoTarget!==undefined){chooseWaypointPhoto(t);return}if(t.dataset.check!==undefined){const item=state.checklist.find(x=>x.id===t.dataset.check);if(item){item.done=t.checked;if(await save())toast(t.checked?'준비 완료로 기록했습니다.':'준비 미완료로 변경했습니다.');updateCheckSummary()}}if(t.id==='draft-day')draftFields(+t.value);if(t.id==='restore-file-visible')readRestore(t.files[0])});
document.addEventListener('submit',async ev=>{
 if(ev.target.id==='check-add-form'){ev.preventDefault();const el=$('#check-add-name'),name=el.value.trim();if(!name){toast('준비물 이름을 입력하세요.');return}if(state.checklist.length>=500){toast('준비물은 최대 500개까지 저장할 수 있습니다.');return}state.checklist.push({id:uid(),name,done:false});const ok=await save();el.value='';renderChecklist();if(ok)toast('새 준비물 추가 완료');return}
 if(ev.target.id==='check-edit-form'){ev.preventDefault();const name=$('#check-edit-name').value.trim(),item=state.checklist.find(x=>x.id===editingCheckId);if(!name||!item){toast('준비물 이름을 입력하세요.');return}item.name=name;editingCheckId=null;const ok=await save();renderChecklist();if(ok)toast('준비물 수정 완료');return}
 if(ev.target.id!=='entry-form')return;ev.preventDefault();let name=$('#entry-name').value.trim();if(!name){toast('장소 이름을 입력하세요.');return}if($('#entry-form .photo-slot')?.dataset.busy){toast('사진을 준비하고 있습니다. 잠시 기다려 주세요.');return}const form=ev.target;if(form.dataset.saving)return;form.dataset.saving='true';const submit=form.querySelector('[type="submit"]');if(submit)submit.disabled=true;const captured=newPhotos.slice();const saved=await addEntry(name,$('#entry-memo').value,pendingGps,captured);if(saved){pendingGps=null;render();toast('경유지를 저장했습니다.')}else{delete form.dataset.saving;if(submit)submit.disabled=false;toast('저장하지 못했습니다. 메모와 사진을 유지하고 있으니 저장공간을 확인하세요.')}});
window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();installPrompt=ev;updateInstallState()});window.addEventListener('appinstalled',()=>{installedThisSession=true;installPrompt=null;const el=$('#install-help');if(el)el.hidden=true;updateInstallState('홈 화면 설치 완료');toast('홈 화면 설치 완료')});window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change',()=>updateInstallState());window.addEventListener('online',updateOffline);window.addEventListener('offline',updateOffline);

const LIVE_SERVER="https://morocco-2027-travel-notices.magneticsaffron512.chatgpt.site",LIVE_KEY='morocco-2027:shared-live:v1',DEVICE_KEY='morocco-2027:notice-device:v1',ACK_KEY='morocco-2027:notice-ack:v1';
let liveRevision=-1,liveBusy=false,liveState='공동 일정 연결 확인 중…',pushState='알림 상태 확인 중…',pushRegistered=false,deviceId='',acknowledged=new Set(),vapidKey=null;
function readLocal(key){try{return localStorage.getItem(key)}catch{return null}}
function writeLocal(key,value){try{localStorage.setItem(key,value)}catch{}}
function getDevice(){if(!deviceId){deviceId=readLocal(DEVICE_KEY)||uid();writeLocal(DEVICE_KEY,deviceId)}return deviceId}
function validLive(d){return d&&Number.isInteger(d.revision)&&d.revision>=0&&d.trip?.tripId==='morocco-2027'&&Array.isArray(d.trip.days)&&d.trip.days.length===16&&Array.isArray(d.trip.announcements)&&Array.isArray(d.trip.flights)}
function loadLiveCache(){try{const c=JSON.parse(readLocal(LIVE_KEY));if(validLive(c)&&c.revision>0){trip=c.trip;liveRevision=c.revision;liveState='지난번 받은 공동 일정 · 최신 확인 중…'}}catch{}try{acknowledged=new Set(JSON.parse(readLocal(ACK_KEY)||'[]'))}catch{}}
function noticeCard(a){return '<article class="card '+(a.urgent?'urgent-card':'notice')+'"><strong>'+e(a.urgent?'긴급 공지 · ':'')+e(a.title)+'</strong><p class="notice-text">'+e(a.text)+'</p>'+(a.location?mapLink(a.location,'변경 집합 장소 지도'):'')+'<small>'+e(a.date||'')+'</small>'+(a.id?'<button type="button" class="btn '+(acknowledged.has(a.id)?'':'primary')+'" data-ack-notice="'+e(a.id)+'" '+(acknowledged.has(a.id)?'disabled':'')+'>'+(acknowledged.has(a.id)?'확인 완료':'공지 확인')+'</button>':'')+'</article>'}
function livePanel(){const urgent=[...trip.announcements].reverse().filter(a=>a.urgent&&a.id&&!acknowledged.has(a.id)).slice(0,3);return (urgent.length?'<div class="urgent-panel"><h2>집합 변경 · 긴급 공지</h2>'+urgent.map(noticeCard).join('')+'</div>':'')+'<div class="card live-status"><div class="row between"><strong>공동 공지</strong><button class="btn" id="live-refresh">최신 확인</button></div><p class="muted" id="live-status-text" role="status">'+e(liveState)+'</p><div class="row"><button class="btn '+(pushRegistered?'':'primary')+'" id="'+(pushRegistered?'push-disable':'push-enable')+'">'+(pushRegistered?'알림 끄기':'긴급 알림 받기')+'</button><span class="muted" id="push-status" role="status">'+e(pushState)+'</span></div></div>'}
function updateLivePanel(){const el=$('#live-panel');if(el)el.innerHTML=livePanel();const homeEl=$('#live-announcements');if(homeEl)homeEl.innerHTML=heading('공지사항','<span class="muted">업데이트 '+e(trip.updated)+'</span>')+announcements()}
function patchLiveSections(){if(view==='day'){const template=document.createElement('template');template.innerHTML=dayView();for(const id of ['live-day-data','live-day-flights']){let dest=document.getElementById(id),src=template.content.querySelector('#'+id);if(dest&&src)dest.innerHTML=src.innerHTML}}if(view==='info'){const el=$('#flights');if(el)el.innerHTML=heading('왕복 항공편')+flightCards()}}
async function liveApi(path,options={}){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);try{const r=await fetch(LIVE_SERVER+path,{cache:'no-store',...options,signal:controller.signal});const d=await r.json();if(!r.ok)throw Error(d.error||'연결 실패');return d}finally{clearTimeout(timeout)}}
async function liveCheck(manual=false){if(liveBusy)return;liveBusy=true;try{const data=await liveApi('/api/trip');if(!validLive(data))throw Error('일정 자료 오류');const changed=data.revision!==liveRevision;if(changed){if(data.revision>0){trip=data.trip;writeLocal(LIVE_KEY,JSON.stringify(data))}liveRevision=data.revision;patchLiveSections()}const stamp=new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});liveState='온라인 · 최종 확인 '+stamp;if(changed){updateLivePanel();if(data.revision>0)toast('공동 일정과 공지를 갱신했습니다.')}else{const el=$('#live-status-text');if(el)el.textContent=liveState}if(manual)toast('최신 공동 일정 확인 완료')}catch{liveState='연결 안 됨 · 저장된 일정 표시 중';const el=$('#live-status-text');if(el)el.textContent=liveState;if(manual)toast('인터넷 연결을 확인하세요. 저장된 일정은 유지됩니다.')}finally{liveBusy=false}}
async function acknowledgeNotice(id){if(acknowledged.has(id))return;try{await liveApi('/api/ack',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device:getDevice(),notice:id})});acknowledged.add(id);writeLocal(ACK_KEY,JSON.stringify([...acknowledged]));updateLivePanel();toast('공지 확인이 관리자에게 전달되었습니다.')}catch{toast('확인 전송 실패 · 인터넷 연결 후 다시 눌러 주세요.')}}
function keyBytes(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
async function getVapid(){if(!vapidKey){const c=await liveApi('/api/config');if(!c.vapidPublicKey)throw Error('알림 서버 준비 중');vapidKey=keyBytes(c.vapidPublicKey)}return vapidKey}
async function registerSub(sub){await liveApi('/api/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device:getDevice(),subscription:sub.toJSON()})})}
async function checkPushStatus(){try{if(!('Notification' in window)||!('PushManager' in window)||!navigator.serviceWorker){pushState='이 브라우저는 푸시 알림을 지원하지 않습니다.';return}const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager.getSubscription();if(sub&&Notification.permission==='granted'){await registerSub(sub);pushRegistered=true;pushState='긴급 공지 알림 수신 중'}else{pushRegistered=false;pushState=Notification.permission==='denied'?'알림 차단됨 · 휴대폰 설정에서 허용하세요.':'알림 받기를 눌러 허용하세요.'}}catch{pushRegistered=false;pushState='알림 서버 연결 실패 · 다시 시도하세요.'}finally{updateLivePanel()}}
async function enableNoticePush(){if(!('Notification' in window)||!('PushManager' in window)||!navigator.serviceWorker){toast('일반 브라우저 또는 설치한 홈 화면 앱에서 알림을 허용하세요.');return}try{const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('알림이 허용되지 않았습니다. 휴대폰 설정을 확인하세요.');pushState='알림 등록 중…';updateLivePanel();const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:await getVapid()});await registerSub(sub);pushRegistered=true;pushState='등록 완료 · 긴급 공지 알림 수신 중';toast(pushState)}catch(err){pushRegistered=false;pushState='등록 실패 · '+err.message;toast(pushState)}finally{updateLivePanel()}}
async function disableNoticePush(){try{const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager.getSubscription();if(sub){await liveApi('/api/unsubscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device:getDevice(),subscription:sub.toJSON()})});await sub.unsubscribe()}pushRegistered=false;pushState='긴급 푸시 알림을 끈 상태';toast(pushState)}catch{toast('알림 해제 실패 · 인터넷 연결 후 다시 시도하세요.')}finally{updateLivePanel()}}
function startLiveNotices(){liveCheck();getVapid().catch(()=>{});setInterval(()=>{if(document.visibilityState==='visible')liveCheck()},10000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')liveCheck()});window.addEventListener('online',()=>liveCheck());navigator.serviceWorker?.addEventListener('message',ev=>{if(ev.data?.type==='travel-notice')liveCheck()})}
async function boot(){try{const res=await fetch('./trip.json');if(!res.ok)throw Error();trip=await res.json();loadLiveCache();state=await loadPersonal();selected=todayIdx();const reloadUrl=new URL(location.href);const afterUpdate=reloadUrl.searchParams.has('app-reload');if(reloadUrl.searchParams.has('notice'))view='home';if(afterUpdate){view='info';appUpdateMessage='최신 앱 파일 확인 및 다시 불러오기 완료 · 버전 '+APP_VERSION;reloadUrl.searchParams.delete('app-reload');history.replaceState(null,'',reloadUrl.href)}render();if(afterUpdate)toast(appUpdateMessage);if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{updateOffline();checkPushStatus()}).catch(()=>{});startLiveNotices()}catch(err){main.innerHTML='<div class="card"><h2>앱을 불러올 수 없습니다.</h2><p>'+e(err.message||'처음 실행할 때 인터넷 연결이 필요합니다.')+'</p><button class="btn" onclick="location.reload()">다시 시도</button></div>'}}
boot();
