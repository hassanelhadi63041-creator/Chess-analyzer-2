const ENGINE='https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
const $=id=>document.getElementById(id);
const T={brilliant:['رائعة جدًا','!!','#1baca6'],great:['عظيمة','!','#5c8bb0'],best:['الأفضل','★','#81b64c'],excellent:['ممتازة','👍','#96bc4b'],good:['جيدة','✓','#77915f'],book:['افتتاحية','📖','#a88865'],inaccuracy:['غير دقيقة','?!','#d9a520'],mistake:['خطأ','?','#e6802e'],blunder:['خطأ فادح','??','#ca3431'],miss:['فرصة ضائعة','✗','#e0605c']};
const BOOK=['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6','e4 e5 Nf3 Nc6 d4 exd4 Nxd4','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6','e4 c5 Nf3 Nc6 d4 cxd4 Nxd4','e4 c5 Nc3 Nc6','e4 e6 d4 d5 Nc3 Nf6','e4 c6 d4 d5 Nc3 dxe4 Nxe4','e4 d5 exd5 Qxd5 Nc3 Qa5','d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7','d4 d5 c4 c6 Nf3 Nf6 Nc3','d4 Nf6 c4 g6 Nc3 Bg7 e4 d6','d4 Nf6 c4 e6 Nc3 Bb4','d4 d5 Bf4 Nf6 e3','c4 e5 Nc3 Nf6','Nf3 d5 g3 Nf6'];
const VAL={p:1,n:3,b:3,r:5,q:9,k:99};
let fens=[new Chess().fen()],moves=[],evals=[],tags=[],cur=0,flip=false,run=0,worker;

function parse(text){
  const head={};
  text=text.replace(/^\uFEFF/,'').replace(/\[\s*(\w+)\s+"((?:\\.|[^"\\])*)"\s*\]/g,(_,k,v)=>(head[k]=v,' '));
  text=text.replace(/\{[^}]*\}/g,' ').replace(/;.*$/gm,' ').replace(/\$\d+/g,' ');
  let prev;do{prev=text;text=text.replace(/\([^()]*\)/g,' ')}while(prev!==text);
  const g=head.FEN?new Chess(head.FEN):new Chess(),f=[g.fen()],m=[];
  for(let t of text.replace(/\d+\.+/g,' ').split(/\s+/)){
    if(!t||/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))continue;
    t=t.replace(/[!?]+$/,'').replace(/^0-0-0/,'O-O-O').replace(/^0-0/,'O-O');
    const r=g.move(t,{sloppy:true});
    if(!r)throw new Error('تعذرت قراءة النقلة: '+t);
    m.push(r);f.push(g.fen());
  }
  if(!m.length)throw new Error('لم أجد أي نقلات في النص.');
  return{head,f,m};
}

const SF18='stockfish-18-lite-single';
let engineName='';
function ready(w){return new Promise((res,rej)=>{
  const t=setTimeout(rej,30000);
  w.onerror=()=>{clearTimeout(t);rej()};
  w.onmessage=e=>{if(String(e.data)==='uciok'){clearTimeout(t);res(w)}};
  w.postMessage('uci');
})}
async function engine(){
  if(worker)return worker;
  let w;
  try{
    for(const ext of ['.js','.wasm'])if(!(await fetch(SF18+ext)).ok)throw 0;
    w=new Worker(SF18+'.js');await ready(w);engineName='Stockfish 18';
  }catch{
    if(w)w.terminate();
    const src=await(await fetch(ENGINE)).text();
    w=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));
    await ready(w);engineName='Stockfish 10 (لم يعمل Stockfish 18)';
  }
  return worker=w;
}
function search(fen,depth){
  const g=new Chess(fen),white=g.turn()==='w';
  if(g.game_over())return Promise.resolve({cp:g.in_checkmate()?(white?-10000:10000):0});
  return new Promise(res=>{
    const lines={};
    worker.onmessage=e=>{
      const s=String(e.data);
      let x=s.match(/multipv (\d) score (cp|mate) (-?\d+)/);
      if(x)lines[x[1]]=x[2]==='cp'?+x[3]:Math.sign(+x[3]||-1)*10000;
      if(s.startsWith('bestmove')){
        const k=white?1:-1;
        res({cp:k*lines[1],cp2:2 in lines?k*lines[2]:null,best:s.split(' ')[1]});
      }
    };
    worker.postMessage('position fen '+fen);
    worker.postMessage('go depth '+depth);
  });
}
const win=cp=>100/(1+Math.exp(-0.00368208*cp));
function classify(i){
  const m=moves[i],a=evals[i],b=evals[i+1],s=m.color==='w'?1:-1;
  const before=win(s*a.cp),after=win(s*b.cp),loss=Math.max(0,before-after);
  const san=moves.slice(0,i+1).map(x=>x.san).join(' ')+' ';
  const best=a.best===m.from+m.to+(m.promotion||'');
  let c;
  if(fens[0]===new Chess().fen()&&BOOK.some(l=>(l+' ').startsWith(san)))c='book';
  else if(best||loss<2){
    const g=new Chess(fens[i+1]);
    const takers=g.moves({verbose:true}).filter(x=>x.to===m.to);
    const hangs=takers.some(x=>VAL[x.piece]<VAL[m.piece]);
    const sac=m.piece!=='p'&&hangs&&VAL[m.piece]-(VAL[m.captured]||0)>=2;
    if(sac&&after>=45&&before<95)c='brilliant';
    else if(best&&a.cp2!=null&&before-win(s*a.cp2)>=12&&!(i&&moves[i-1].captured&&moves[i-1].to===m.to))c='great';
    else c=best?'best':'excellent';
  }else{
    const chance=i&&tags[i-1]&&tags[i-1].loss>=10;
    if(chance&&loss>=10&&after>=40)c='miss';
    else c=loss<2?'excellent':loss<5?'good':loss<10?'inaccuracy':loss<20?'mistake':'blunder';
  }
  return{c,loss,acc:Math.max(0,Math.min(100,103.1668*Math.exp(-0.04354*loss)-3.1669))};
}

async function analyze(depth){
  const id=++run;
  try{
    const p=parse($('pgn').value);
    fens=p.f;moves=p.m;evals=[];tags=[];cur=0;
    $('top').textContent=(p.head.Black||'الأسود')+' '+(p.head.BlackElo||'');
    $('bottom').textContent=(p.head.White||'الأبيض')+' '+(p.head.WhiteElo||'');
    draw();$('status').textContent='جارٍ تحميل المحرك…';
    if(worker){worker.terminate();worker=null}
    await engine();
    if(id!==run)return;
    worker.postMessage('setoption name MultiPV value 2');
    for(let i=0;i<fens.length;i++){
      const r=await search(fens[i],depth);
      if(id!==run)return;
      evals[i]=r;
      if(i)tags[i-1]=classify(i-1);
      $('status').textContent=`${engineName}: تم تحليل ${i+1} من ${fens.length} موقفًا`;
      draw();
    }
    saveOwn();$('status').textContent='اكتمل التحليل بمحرك '+engineName;
  }catch(e){
    $('status').textContent=e.message.startsWith('تعذرت')||e.message.startsWith('لم أجد')?e.message:'تعذر تشغيل المحرك. تأكد من الاتصال عند أول استعمال ومن فتح التطبيق عبر خادم.';
  }
}

const chip=(k,cls='tag')=>`<span class="${cls}" style="background:${T[k][2]}" title="${T[k][0]}">${T[k][1]}</span>`;
function xy(sq){let x=sq.charCodeAt(0)-97,y=8-sq[1];if(flip){x=7-x;y=7-y}return[x*12.5+6.25,y*12.5+6.25]}
function draw(){
  if(pz)return drawPuzzle();
  const g=new Chess(fens[cur]),m=moves[cur-1],tag=tags[cur-1],ev=evals[cur];
  const glyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'},hollow={k:'♔',q:'♕',r:'♖',b:'♗',n:'♘',p:'♙'};
  const style=$('pieces').value;$('board').className=style;
  let h='';
  for(let i=0;i<64;i++){
    const j=flip?63-i:i,f=j%8,r=8-Math.floor(j/8),sq='abcdefgh'[f]+r,p=g.get(sq);
    let c='';
    if(p){
      const ch=style==='letters'?p.type.toUpperCase():(style==='outline'&&p.color==='w'?hollow:glyph)[p.type]+'\uFE0E';
      c=`<span class="pc ${p.color}">${ch}</span>`;
    }
    if(tag&&m.to===sq)c+=chip(tag.c,'badge');
    h+=`<div class="sq${(f+r)%2?' d':''}${m&&(m.from===sq||m.to===sq)?' last':''}">${c}</div>`;
  }
  if(ev&&ev.best){
    const [x1,y1]=xy(ev.best.slice(0,2)),[x2,y2]=xy(ev.best.slice(2,4));
    h+=`<svg class="arrow" viewBox="0 0 100 100"><defs><marker id="h" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0L4 2L0 4z" fill="#e3b04b"/></marker></defs><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#e3b04b" stroke-width="2" opacity=".85" marker-end="url(#h)"/></svg>`;
  }
  $('board').innerHTML=h;
  const pct=ev?win(ev.cp):50;
  $('fill').style.height=pct+'%';$('bar').style.transform=flip?'scaleY(-1)':'';
  let info=ev?'التقييم: '+(Math.abs(ev.cp)>=10000?'كش مات '+(ev.cp>0?'للأبيض':'للأسود'):`<bdi dir="ltr">${(ev.cp/100).toFixed(2)}</bdi>`):'';
  if(tag){
    const b=evals[cur-1].best;let bs='';
    if(b){const x=new Chess(fens[cur-1]).move({from:b.slice(0,2),to:b.slice(2,4),promotion:b[4]});bs=x?x.san:''}
    info+=`<br>${chip(tag.c)} <bdi>${m.san}</bdi> ${T[tag.c][0]}${bs&&bs!==m.san?` | الأفضل كان <bdi>${bs}</bdi>`:''}`;
  }
  $('info').innerHTML=info;
  const n=Math.max(1,fens.length-1);
  $('graph').innerHTML=`<line x1="0" x2="100" y1="50" y2="50" stroke="#48606f" vector-effect="non-scaling-stroke"/><polyline fill="none" stroke="#e3b04b" stroke-width="2" vector-effect="non-scaling-stroke" points="${evals.map((e,i)=>i/n*100+','+(100-win(e.cp))).join(' ')}"/><line x1="${cur/n*100}" x2="${cur/n*100}" y1="0" y2="100" stroke="#fff" vector-effect="non-scaling-stroke"/>`;
  $('moves').innerHTML=moves.map((x,i)=>(x.color==='w'||!i?`<span>${+fens[i].split(' ')[5]}.</span>`+(x.color==='b'?'<span></span>':''):'')+`<button data-i="${i+1}" class="${cur===i+1?'on':''}">${tags[i]?chip(tags[i].c):''}${x.san}</button>`).join('');
  const on=$('moves').querySelector('.on');if(on)$('moves').scrollTop=on.offsetTop-$('moves').offsetTop-100;
  summary();
}
function summary(){
  if(!tags.length){$('summary').innerHTML='';return}
  const side=c=>tags.filter((t,i)=>moves[i].color===c);
  const acc=l=>l.length?(l.reduce((s,t)=>s+t.acc,0)/l.length).toFixed(1)+'%':'-';
  const w=side('w'),b=side('b');
  $('summary').innerHTML=`<table><tr><th></th><th>الأبيض</th><th>الأسود</th></tr><tr><th>الدقة</th><td>${acc(w)}</td><td>${acc(b)}</td></tr>`+Object.keys(T).map(k=>`<tr><td>${chip(k)} ${T[k][0]}</td><td>${w.filter(t=>t.c===k).length}</td><td>${b.filter(t=>t.c===k).length}</td></tr>`).join('')+'</table>';
}
let audio,muted=false;
try{muted=localStorage.getItem('ca-mute')==='1'}catch{}
function knock(freq,delay=0){
  const t=audio.currentTime+delay,n=audio.sampleRate*.08,buf=audio.createBuffer(1,n,audio.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/(n*.12));
  const src=audio.createBufferSource(),f=audio.createBiquadFilter(),g=audio.createGain();
  src.buffer=buf;f.type='bandpass';f.frequency.value=freq;f.Q.value=1.5;g.gain.value=1.4;
  src.connect(f).connect(g).connect(audio.destination);src.start(t);
}
function sound(san){
  if(muted)return;
  audio=audio||new(window.AudioContext||window.webkitAudioContext)();
  audio.resume();
  if(san.includes('x')){knock(2200);knock(900,.05)}
  else if(san.startsWith('O-O')){knock(800);knock(800,.14)}
  else knock(800);
  if(/[+#]/.test(san)){
    const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+.09;
    o.frequency.value=san.includes('#')?440:880;
    g.gain.setValueAtTime(.2,t);g.gain.exponentialRampToValueAtTime(.001,t+.3);
    o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.3);
  }
}
function go(i){
  const next=Math.max(0,Math.min(moves.length,i));
  if(next!==cur&&next)sound(moves[next-1].san);
  cur=next;draw();
}
function muteLabel(){$('mute').textContent=muted?'🔇 الصوت متوقف':'🔊 الصوت مفعّل'}
$('mute').onclick=()=>{muted=!muted;try{localStorage.setItem('ca-mute',muted?'1':'0')}catch{}muteLabel()};
muteLabel();
$('first').onclick=()=>go(0);$('prev').onclick=()=>go(cur-1);$('next').onclick=()=>go(cur+1);$('end').onclick=()=>go(moves.length);
$('flip').onclick=()=>{flip=!flip;const t=$('top').textContent;$('top').textContent=$('bottom').textContent;$('bottom').textContent=t;draw()};
$('moves').onclick=e=>{const b=e.target.closest('button');if(b)go(+b.dataset.i)};
$('graph').onclick=e=>{const r=$('graph').getBoundingClientRect();go(Math.round((e.clientX-r.left)/r.width*moves.length))};
document.onkeydown=e=>{if(e.target.tagName==='TEXTAREA'||e.target.tagName==='SELECT')return;if(e.key==='ArrowLeft')go(cur-1);if(e.key==='ArrowRight')go(cur+1)};
$('quick').onclick=()=>analyze(12);$('deep').onclick=()=>analyze(18);
function prefs(){
  const [l,d]=$('theme').value.split(',');
  document.documentElement.style.setProperty('--l',l);document.documentElement.style.setProperty('--d',d);
  try{localStorage.setItem('ca',JSON.stringify([$('theme').value,$('pieces').value]))}catch{}
  draw();
}
try{const s=JSON.parse(localStorage.getItem('ca'));if(s){$('theme').value=s[0];$('pieces').value=s[1]}}catch{}
$('theme').onchange=$('pieces').onchange=prefs;prefs();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');

var pz=null,kind='own';
const load=k=>{try{return JSON.parse(localStorage.getItem(k))||[]}catch{return[]}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const move=u=>({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'});
function saveOwn(){
  const list=load('ca-own');
  tags.forEach((t,i)=>{if(t.loss>=10&&evals[i].best&&!list.some(p=>p.fen===fens[i]))list.push({fen:fens[i],sol:[evals[i].best]})});
  save('ca-own',list);
}
function showMap(){
  pz=null;document.body.classList.remove('solving');
  $('stage').hidden=$('side').hidden=true;$('map').hidden=false;
  $('own').className=kind==='own'?'go':'';$('gen').className=kind==='gen'?'go':'';
  const list=load('ca-'+kind),open=list.findIndex(p=>!p.done);
  const total=kind==='gen'?list.length+(open<0?1:0):list.length;
  $('mapmsg').textContent=total?'':'حلّل مباراة أولًا لتظهر ألغاز أخطائك هنا.';
  $('levels').innerHTML=Array.from({length:total},(_,i)=>`<button data-i="${i}" class="${list[i]&&list[i].done?'done':''}" style="transform:translateX(${[0,45,70,45,0,-45,-70,-45][i%8]}px)"${open>=0&&i>open?' disabled':''}>${list[i]&&list[i].done?'✓':i+1}</button>`).join('');
}
async function fetchPuzzle(){
  const d=await(await fetch('https://lichess.org/api/puzzle/next',{cache:'no-store'})).json();
  const g=new Chess();
  for(const t of d.game.pgn.split(' '))g.move(t,{sloppy:true});
  return{fen:g.fen(),sol:d.puzzle.solution};
}
let busy=false;
async function openPuzzle(i){
  if(busy)return;busy=true;
  const list=load('ca-'+kind);
  try{
    if(!list[i]&&kind==='gen'){$('mapmsg').textContent='جارٍ جلب لغز…';list[i]=await fetchPuzzle();save('ca-gen',list)}
    if(list[i]){
      const g=new Chess(list[i].fen);
      pz={i,g,sol:list[i].sol,k:0,sel:null,side:g.turn(),msg:'دورك: '+(g.turn()==='w'?'الأبيض':'الأسود')+'، جد أفضل نقلة'};
      document.body.classList.add('solving');$('map').hidden=true;$('stage').hidden=$('side').hidden=$('solve').hidden=false;
      drawPuzzle();
    }else showMap();
  }catch{$('mapmsg').textContent='تعذر جلب اللغز. تأكد من الاتصال بالإنترنت.'}
  busy=false;
}
function drawPuzzle(){
  const glyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'},hollow={k:'♔',q:'♕',r:'♖',b:'♗',n:'♘',p:'♙'};
  const style=$('pieces').value,targets=pz.sel?pz.g.moves({square:pz.sel,verbose:true}).map(m=>m.to):[];
  $('board').className=style;let h='';
  for(let n=0;n<64;n++){
    const x=pz.side==='b'?63-n:n,f=x%8,r=8-Math.floor(x/8),sq='abcdefgh'[f]+r,p=pz.g.get(sq);
    const ch=p?(style==='letters'?p.type.toUpperCase():(style==='outline'&&p.color==='w'?hollow:glyph)[p.type]+'\uFE0E'):'';
    h+=`<div data-sq="${sq}" class="sq${(f+r)%2?' d':''}${pz.sel===sq||pz.hint===sq?' sel':''}${targets.includes(sq)?' dot':''}">${p?`<span class="pc ${p.color}">${ch}</span>`:''}</div>`;
  }
  $('board').innerHTML=h;$('info').textContent=pz.msg;
}
function play(u){const m=pz.g.move(move(u));sound(m.san);pz.k++;pz.sel=pz.hint=null}
$('board').onclick=e=>{
  const c=e.target.closest('[data-sq]');
  if(!pz||!c||pz.k>=pz.sol.length||pz.g.turn()!==pz.side)return;
  const sq=c.dataset.sq,p=pz.g.get(sq);
  if(p&&p.color===pz.side){pz.sel=sq;return drawPuzzle()}
  if(!pz.sel)return;
  const from=pz.sel,want=pz.sol[pz.k],t=new Chess(pz.g.fen()),m=t.move({from,to:sq,promotion:want[4]||'q'});
  pz.sel=null;
  if(!m)return drawPuzzle();
  const mate=t.in_checkmate();
  if(from+sq!==want.slice(0,4)&&!mate){pz.msg='ليست الأفضل، حاول مرة أخرى';return drawPuzzle()}
  play(from+sq+(want[4]||''));
  if(mate||pz.k>=pz.sol.length){
    pz.k=pz.sol.length;pz.msg='أحسنت! حللت اللغز ✓';
    const list=load('ca-'+kind);list[pz.i].done=true;save('ca-'+kind,list);
  }else{
    pz.msg='صحيح، واصل';const now=pz;
    setTimeout(()=>{if(pz===now){play(now.sol[now.k]);drawPuzzle()}},500);
  }
  drawPuzzle();
};
$('levels').onclick=e=>{const b=e.target.closest('button');if(b)openPuzzle(+b.dataset.i)};
$('own').onclick=()=>{kind='own';showMap()};$('gen').onclick=()=>{kind='gen';showMap()};
$('back').onclick=showMap;
$('nextpz').onclick=()=>{const l=load('ca-'+kind),i=l.findIndex(p=>!p.done);if(i>=0)openPuzzle(i);else if(kind==='gen')openPuzzle(l.length);else showMap()};
$('hint').onclick=()=>{if(pz&&pz.k<pz.sol.length){pz.hint=pz.sol[pz.k].slice(0,2);drawPuzzle()}};
$('tabP').onclick=()=>{$('tabP').className='on';$('tabA').className='';showMap()};
$('tabA').onclick=()=>{$('tabA').className='on';$('tabP').className='';pz=null;document.body.classList.remove('solving');$('map').hidden=$('solve').hidden=true;$('stage').hidden=$('side').hidden=false;draw()};
$('gear').onclick=()=>$('settings').showModal();$('close').onclick=()=>$('settings').close();

$('paste').onclick=async()=>{try{$('pgn').value=await navigator.clipboard.readText();save('ca-pgn',$('pgn').value)}catch{$('status').textContent='تعذر اللصق التلقائي، الصق يدويًا.'}};
$('pgn').oninput=()=>save('ca-pgn',$('pgn').value);
try{$('pgn').value=JSON.parse(localStorage.getItem('ca-pgn'))||''}catch{}
let timer=null;
function stop(){clearInterval(timer);timer=null}
$('auto').onclick=()=>{if(timer)return stop();if(cur>=moves.length)go(0);timer=setInterval(()=>{if(pz||cur>=moves.length)stop();else go(cur+1)},1000)};
