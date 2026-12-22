const $ = s => document.querySelector(s);
const pack=JSON.parse($('#data').textContent), levels=pack.stages;
const key='momo-design:equations:1';
const empty=()=>({taught:true,at:0, last:{}, marks:{}, help:{}, open:{}});
let state=empty(),view='map',i=0,j=1,teacher=false,project=false,answer=false,help='',feedback=false;
try{let old=JSON.parse(localStorage.getItem(key));if(old&&levels[old.at]){state={...empty(),...old};view=state.taught?'quest':'map';i=state.at}}catch{}
function save(){try{localStorage.setItem(key,JSON.stringify(state))}catch{$('footer span').textContent='演示记录仅在当前页面保留'}}
const names=['例题','跟练','关底挑战'];
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const status=k=>state.marks[k]||'';
const tasks=n=>levels[n].tasks.slice(1);
const count=n=>tasks(n).filter(q=>status(q.id)==='learn').length;
const done=n=>count(n)===2;
const total=()=>levels.filter((_,n)=>done(n)).length;
const flag=n=>tasks(n).some(q=>status(q.id)==='retry');
const retry=()=>levels.flatMap((l,n)=>tasks(n).map((q,p)=>({q,n,p:p+1}))).filter(x=>status(x.q.id)==='retry');
const num=n=>String(n+1).padStart(2,'0');
const button=(text,action,cls='')=>`<button class="${cls}" data-do="${action}">${text}</button>`;
const tag=(k)=>({learn:'✓ 我学会了',retry:'⚑ 先留着'}[status(k)]|| (state.open[k]?'继续练习':'未开始'));
function next(n){let last=state.last[n];if(last&&!status(levels[n].tasks[last].id))return last;
  for(const want of ['','retry']){let p=tasks(n).findIndex(q=>status(q.id)===want);if(p>=0)return p+1}return 1}
function go(v){view=teacher||state.taught?v:'map';answer=false;help='';feedback=false;render();$('main').focus({preventScroll:true});window.scrollTo(0,0)}
function play(n,p){i=n;j=p;state.at=i;state.last[i]=j;state.open[levels[i].tasks[j].id]=true;save();go('play')}
function progress(){return `<div class="line"><span>已点亮　<b>${total()} / 12</b> 关</span><span class="orange">⚑　${retry().length} 题待练</span></div><div class="meter" aria-hidden="true">${levels.map((l,n)=>`<i class="${done(n)?'lit':flag(n)?'waiting':''}"></i>`).join('')}</div>`}
function topics(){
  const choices=levels.map((level,n)=>{
    const marker=flag(n)?'⚑':done(n)?'✓':'';
    return `<button data-do="topic:${n}" aria-pressed="${n===i}"><span>${num(n)}</span>${level.title}${marker?`<b class="${flag(n)?'retry':'complete'}">${marker}</b>`:''}</button>`;
  });
  return `<section class="topics" aria-label="选择专题">
    <div class="line"><h1>一元一次方程</h1><span>学完本章后挑战 · 12 个专题</span></div>
    <div class="choices">${choices.join('')}</div>
  </section>`;
}
function scene(isMain){
  let markers=isMain?(state.taught?button('专题副本　→','quest','gate'):''):levels.map((l,n)=>{
    const [x,y]=points[n];
    return `<button class="pin ${done(n)?'lit':''} ${n===i?'current':''}" style="left:${x/7.6}%;top:${y/6.2}%" data-do="stage:${n}" aria-label="第${n+1}关 ${l.title}" aria-pressed="${n===i}">${n+1}${flag(n)?'<sup>⚑</sup>':done(n)?'<sup>✓</sup>':''}</button>`
  }).join('');
  const [x,y]=points[isMain?1:i];
  return `<div class="scene">${landscape(isMain)}<img alt="" class="pet" style="left:${(x-60)/7.6}%;top:${(y+1)/6.2}%" src="${pack.pet}">${markers}<div class="stamp">${isMain?'学习地图　·　入口示意':'第 '+num(i)+' 关　·　'+levels[i].title}</div></div>`
}
function stageCard(){let l=levels[i];return `<div class="selected"><small>第 ${num(i)} 关　 ·　${count(i)}/2 已学会</small><h2>${l.title}</h2><p>${l.aim}</p>
  ${button(done(i)?'复习本关 →':state.last[i]?'继续挑战 →':'开始挑战 →','start','gold full')}
  <div class="stack">${l.tasks.map((q,p)=>button(`<span>${names[p]}</span><span>${p?tag(q.id):'看讲解'}　›</span>`,p?'play:'+p:'example','task')).join('')}</div></div>`}
function side(){
  if(view==='map'&&!state.taught)return '<small>六年级上册</small><h1>学习地图</h1><p>继续学习本章内容。</p>';
  if(view==='map')return `<small>六年级上册</small><h1>学习地图</h1><p>学完一元一次方程，就可以去城堡挑战压轴题了。</p><div class="selected"><small>提高练习　/　12 个专题</small><h2>一元一次方程</h2>${progress()}<p>${state.last[state.at]?'上次':'推荐'}　${num(state.at)}　${levels[state.at].title}</p>${button('进入副本 →','quest','gold full')}</div>`;
  if(view==='quest')return `<h2>闯关进度</h2>${progress()}${stageCard()}`;
  if(view==='retry')return `<h1>再次探索</h1><p>${retry().length?'先试一遍，想不起来再看提示。':'还没有插橙旗的题。遇到想重做的题，点「先留着」。'}</p>${retry().map(({q,n,p})=>button(`⚑　${num(n)}　${levels[n].title} · ${names[p]}　›`,'retryTask:'+n+':'+p,'full')).join('')}${button('回到副本','quest','gold full')}`;
  return `<h1>我的成长</h1><p>一元一次方程 · 自评进度</p>${progress()}<div class="selected"><h2>${total()===12?'★ 方程探险家':'已学会 '+levels.reduce((a,_,n)=>a+count(n),0)+' / 24 题'}</h2><p>两道练习都选「我学会了」，就能点亮这一关。</p></div>${levelList()}`
}
function levelList(){return levels.map((l,n)=>button(`<span>${num(n)}　${l.title}</span><span>${flag(n)?'⚑ ':''}${done(n)?'✓':count(n)+'/2'}</span>`,'stage:'+n,'task '+(n===i?'here':''))).join('')}
const pic=(q,sol=false)=>`<button class="pic" data-do="zoom:${q.id}:${sol?1:0}" aria-label="放大${sol?'解答':'题目'}"><img src="${sol?q.answer:q.pic}" alt="${q.id} ${sol?'解答':'原题'}"></button>`;
const solution=q=>`<div class="note"><b>关键步骤</b><p>${esc(q.check)}</p>${q.note?'<p class="alert">'+esc(q.note)+'</p>':''}</div><details><summary>完整解答</summary>${pic(q,true)}</details>`;
function exercise(){const l=levels[i],q=l.tasks[j];
  const box=help==='hint'?esc(q.first):'';
  let acts=`<div class="line tools">${button('给我提示','hint')}${button('回看例题','example')}${button('写好了，核对答案','answer','primary')}</div>${box?'<div class="note" role="status">'+box+'</div>':''}`;
  if(answer)acts=`${solution(q)}<p>${esc(j===2&&l.challengeCheck||l.check)}</p><div class="line tools">${button('⚑ 先留着','rate:retry')}${button('我学会了 ✓','rate:learn','primary')}</div>`;
  if(feedback){const other=3-j;let another=!status(l.tasks[other].id);
    acts=`<div class="note"><h2>${done(i)?'★ 第 '+num(i)+' 关已点亮':status(q.id)==='retry'?'⚑ 已放到「再次探索」':'这道题已学会'}</h2><p>${done(i)?'你已经点亮了 '+total()+' 关。':another?'再试试本关另一题。':'插旗的题，随时可以回来重试。'}</p></div><div class="line tools">${button('返回副本','quest')}${another?button('继续做'+names[other],'play:'+other,'primary'):button(i<11?'看看下一关 →':'看看我的成长',i<11?'stage:'+(i+1):'growth','primary')}</div>`}
  return `<section class="paper"><div class="line">${button('← 返回副本','quest','link')}<small>一元一次方程　/　第 ${num(i)} 关</small></div><h1>${l.title} · ${names[j]}</h1><p>请在纸上写下步骤。点题图可以放大。</p>${pic(q)}<div id="response">${acts}</div></section>`
}
function teaching(){
  const l=levels[i],q=l.tasks[j];
  const prep=project?'':`<div class="note"><b>先问孩子</b>　${esc(q.first)}</div>
    <details open><summary>备课与自评记录</summary>
    <p><b>讲法　</b>${esc(l.guide)}</p><p><b>易错　</b>${esc(q.trap)}</p>
    <p><b>过关观察　</b>${esc(l.goal)}</p>
    ${tasks(i).map((x,k)=>`<p>${names[k+1]}　${x.id}　${tag(x.id)}　<small>${(state.help[x.id]||[]).filter(label=>['看过提示','看过例题'].includes(label)).join('、')||'暂无帮助记录'}</small></p>`).join('')}</details>
    ${solution(q)}`;
  const picker=project?`<select aria-label="选择专题" id="level">
    ${levels.map((a,n)=>`<option value="${n}" ${n===i?'selected':''}>${num(n)}　${a.title}</option>`).join('')}</select>`:`<label class="release"><input type="checkbox" id="taught" ${state.taught?'checked':''}>
    <span>本章已讲完<small role="status">${state.taught?'孩子可以进入本副本':'仅供老师备课，孩子看不到入口'}</small></span></label>`;
  return `<section class="paper"><div class="line">${picker}
    ${button(project?'返回备课':'课堂展示','project')}</div>
    <h1>第 ${num(i)} 关　${l.title}</h1>
    <p>${project?'课堂展示 · 仅显示题目':l.aim}</p>
    <div class="tools line">${l.tasks.map((x,k)=>button(names[k]+'　'+x.id,'teach:'+k,k===j?'primary':'')).join('')}
    ${project?'':button('打印两道练习','print')}</div>${pic(q)}${prep}</section>`
}
function render(){
  $('#logo').src=pack.logo;
  $('nav').innerHTML=teacher?'<b>教师工作区　 /　 专题副本</b>':[['map','学习地图'],['quest','专题副本'],['retry','再次探索'],['growth','我的成长']].filter(([k])=>state.taught||k==='map').map(([k,t])=>button(t,k,k===view||view==='play'&&k==='quest'?'primary':'')).join('');
  $('#mode').textContent=teacher?'回到孩子端':'老师讲题';
  $('main').innerHTML=teacher?teaching():view==='play'?exercise():`<section class="game">${scene(view==='map')}<aside>${side()}</aside></section>`;
  if(view==='quest'&&!project)$('main').insertAdjacentHTML('afterbegin',topics());
  if(teacher&&!project)$('#taught').onchange=e=>{
    state.taught=e.target.checked;
    save();
    $('.release small').textContent=state.taught?'孩子可以进入本副本':'仅供老师备课，孩子看不到入口';
  };
  if(teacher&&project)$('#level').onchange=e=>{i=+e.target.value;j=0;render();$('#level').focus()};
}
function logHelp(name){if(view!=='play'||teacher||feedback)return;const k=levels[i].tasks[j].id;const list=state.help[k]??=[];if(!list.includes(name))list.push(name);save()}
function modal(title,content){$('#caption').textContent=title;$('#dialogBody').innerHTML=content;if(!$('dialog').open)$('dialog').showModal();$('dialog').scrollTop=0;$('#dialogBody').scrollLeft=0}
async function printSheet(){
  $('#print').innerHTML=tasks(i).map((q,p)=>`<article><h2>第 ${num(i)} 关 · ${levels[i].title}　练习 ${p+1}　姓名 ________</h2><img src="${q.pic}"></article>`).join('');
  await Promise.all([...document.querySelectorAll('#print img')].map(im=>im.decode()));window.print();
}
$('#close').onclick=()=>$('dialog').close();
$('#mode').onclick=()=>{teacher=!teacher;project=false;j=teacher?0:1;go('quest')};
$('#reset').onclick=()=>{if(confirm('只清空这份副本原型的演示记录？')){state=empty();try{localStorage.removeItem(key)}catch{}i=0;j=1;teacher=project=false;go('map')}};
document.addEventListener('click',event=>{
  const command=event.target.closest('[data-do]')?.dataset.do;if(!command)return;
  const [a,b,c]=command.split(':');
  if(!teacher&&!state.taught)return;
  if(['map','quest','growth','retry'].includes(a)){if(view==='map')i=state.at;go(a)}
  if(a==='stage'||a==='topic'){
    i=+b;
    if(teacher)j=0;
    const scrollY=window.scrollY;
    const inMap=!!event.target.closest('.pin');
    go('quest');
    const control=inMap?$('.pin.current'):$('.choices [aria-pressed=true]');
    control.focus({preventScroll:true});
    if(inMap)window.scrollTo(0,scrollY);
    if(innerWidth<790||a==='stage'&&!inMap){
      const target=teacher?$('.paper'):$('aside .gold');
      target.scrollIntoView({block:teacher?'start':'nearest'});
    }
  }
  if(a==='start')play(i,next(i));
  if(a==='play')play(i,+b);
  if(a==='retryTask')play(+b,+c);
  if(a==='teach'){j=+b;render();$('.tools .primary').focus()}
  if(a==='project'){project=!project;render();$('[data-do=project]').focus()}
  if(a==='print')printSheet();
  if(a==='zoom'){
    if($('dialog').open){event.target.closest('button').classList.toggle('big');return}
    const q=levels[i].tasks.find(x=>x.id===b);modal('点图片可切换大小',pic(q,c==='1'));$('#dialogBody button').classList.add('big')
  }
  if(a==='example'){logHelp('看过例题');const q=levels[i].tasks[0];modal('例题 · '+levels[i].title,pic(q)+solution(q))}
  if(['hint','answer'].includes(a)){
    if(a==='answer')answer=true;else{help=a;logHelp('看过提示')}
    render();$('#response').scrollIntoView({block:'nearest'})
  }
  if(a==='rate'){state.marks[levels[i].tasks[j].id]=b;save();feedback=true;render();$('#response').scrollIntoView({block:'nearest'})}
});
render();
