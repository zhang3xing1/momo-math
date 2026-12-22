import {teacherPanel,teacherSummary,printExercises} from './dungeon-teacher.js';
import {bankRows,mountBank,createBasket} from './flow-six-bank.js';
import {entryPanel,learnerSession,profileNav,learningPanel} from './teacher-learning.js';
let sixBasket=createBasket();
let sixRows;
import {inventoryAvailability} from './flow-inventory-status.js';
import {methodReferences,questionDiagnostics,questionPublishable,isMethodTaught} from './flow-contract.js';
import {esc,questionBody,source,isAdapted,sourcePageImages,teacherMaterials,loadEntries,remember,requestId} from './flow-common.js';
import {quotaPreview,profileQuestionKeys,independentQuestionKeys,questionHistory,methodQuality,missingPrerequisites as prerequisitesFor,exposureHistory,questionSeen} from './flow-selection.js';
import {quotaEditor,termLabel} from './flow-quota-ui.js';
const $=s=>document.querySelector(s),app=$('#app');
let auth=null,profile=null,catalog=null,term=location.pathname==='/upper6.html'?'6a':'6b',year=String(new Date().getFullYear()),step='teach',methodId=null,search='',chapter='all',currentPaper=null,inventory=null,pageData=null,report=null,dirty=false;
let teachingRoute=[],catalogs={},quotaRows=[],purpose='check',checkStage='immediate',maxLevel=3,repeatPolicy='new-only',paperOrder='easy',includeAdapted=true,templateId='',templateName='',resultTerm='all',generationRequest=null,practiceMethods=new Set();
let teacherPrep=false,revealedSolutions=new Set();
let learningMap=null,teacherDungeon=null;
let renderedHistory,catalogIdentities;
const qualitiesByMethod=new WeakMap();
const profileIndexes=new WeakMap();
function selectionIndexes(){
 if(!profileIndexes.has(profile)){
  const history=exposureHistory(profile,Object.values(catalogs).flatMap(book=>book.questions));
  profileIndexes.set(profile,{history});
 }
 return profileIndexes.get(profile);
}
function catalogQuality(method){
 if(qualitiesByMethod.has(method))return qualitiesByMethod.get(method);
 catalogIdentities??=independentQuestionKeys(Object.values(catalogs).flatMap(book=>book.questions));
 const questions=catalog.questions.filter(q=>q.methodId===method.id||method.lessonQuestionIds?.includes(q.id));
 const quality=methodQuality(method,questions,catalogIdentities);
 qualitiesByMethod.set(method,quality);
 return quality;
}
const paperOptions=()=>({year,purpose,maxLevel,quotaRows:structuredClone(quotaRows),checkStage,repeatPolicy,order:paperOrder,includeAdapted});
const newQuota=(targetTerm=term)=>({term:targetTerm,chapterIds:catalogs[targetTerm].phaseChapterIds??teachingRoute.filter(r=>r.term===targetTerm).map(r=>r.chapter),methodIds:[],version:targetTerm==='6a'?'enhanced':'mixed',count:8,taughtOnly:true});
function resetSelection(){quotaRows=[newQuota()];purpose='check';checkStage='immediate';maxLevel=3;repeatPolicy='new-only';paperOrder='easy';includeAdapted=true;templateId='';templateName='';generationRequest=null;}
function changedScope(){currentPaper=null;render();}
const actualTerm=(q,p)=>q.source?.term||p.options.term;
const paperInTerm=(p,t)=>t==='all'||p.items.some(q=>actualTerm(q,p)===t);
const methodFor=(q,p)=>q.methodSnapshot||catalogs[actualTerm(q,p)]?.methods.find(m=>m.id===q.methodId);
function applyOptions(o){quotaRows=structuredClone(o.quotaRows);purpose=o.purpose;checkStage=o.checkStage||'immediate';maxLevel=o.maxLevel;repeatPolicy=o.repeatPolicy;paperOrder=o.order;includeAdapted=o.includeAdapted;currentPaper=null;generationRequest=null;}
const notices=s=>{$('#notice').textContent=s;clearTimeout(notices.timer);notices.timer=setTimeout(()=>$('#notice').textContent='',6500);};
async function api(route,method='GET',data,signal,credentials=auth){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 const cancel=()=>controller.abort();
 signal?.addEventListener('abort',cancel,{once:true});
 try{const r=await fetch('/api/flow'+route,{method,signal:controller.signal,headers:{'Content-Type':'application/json',...(credentials?{Authorization:`Bearer ${credentials.key}`}:{})},...(data?{body:JSON.stringify(data)}:{})});const v=await r.json();if(!r.ok)throw Error(v.error||'读取失败');return v;}
 catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('连接中断，内容仍保留，请重试。');throw e;}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
const endpoint=(entry=auth)=>'/profiles/'+encodeURIComponent(entry.id);
const taught=()=> (profile?.taught[`${year}:${term}`]||[]).filter(id=>{const m=catalogs[term]?.methods.find(m=>m.id===id);return m&&isMethodTaught(catalogs,term,m,profile,year);});
const methodBy=id=>catalog.methods.find(m=>m.id===id);
const missingPrerequisites=m=>prerequisitesFor(catalogs,term,m,profile,year);
const level=n=>['','基础关系','转换与多步','迁移与分类','综合拓展'][n];
const paperLink=p=>`/paper.html?profile=${encodeURIComponent(auth.id)}&paper=${encodeURIComponent(p.id)}`;
function welcome(){
 resetView();auth=null;profile=null;learningMap=null;
 app.innerHTML=entryPanel(loadEntries());
}
async function startLearning(id){
 const entry=id?loadEntries().find(item=>item.id===id):auth;
 if(entry?.key){
  const {learnerKey}=await api(endpoint(entry)+'/learner-key','POST',{},undefined,entry);
  if(!learnerKey||learnerKey===entry.key)throw Error('无法打开学习地图，请重新进入档案。');
  try{sessionStorage.setItem('momo-learning',JSON.stringify({id:entry.id,learnerKey}));}
  catch{throw Error('无法保存学习入口，请允许浏览器使用会话存储。');}
 }else if(!id||learnerSession()?.id!==id)throw Error('没有找到这个学习档案，请重新打开入口。');
 location.assign('/learn.html');
}
async function loadCatalog(){
 if(!Object.keys(catalogs).length){
  const progress=writing.progress,index=await api('/terms');
  let completed=0;
  progress('加载教材',completed,index.terms.length);
  const rows=await Promise.all(index.terms.map(async book=>{
   const data=await api('/catalog?assets=linked&term='+book.id);
   progress('加载教材',++completed,index.terms.length);
   return data;
  }));
  teachingRoute=index.route;
  catalogs=Object.fromEntries(rows.map(book=>[book.id,book]));
 }
 if(!catalogs[term])term=Object.hasOwn(catalogs,'6b')?'6b':Object.keys(catalogs)[0];
 catalog=catalogs[term];const first=term==='6b'?catalog.methods.find(m=>m.chapter===8):catalog.methods[0];methodId=first?.id||null;search='';chapter=term==='6b'?'8':'all';if(!quotaRows.length)resetSelection();
}
function resetView(){teacherDungeon=null;sixBasket=createBasket();teacherPrep=false;revealedSolutions.clear();step='teach';currentPaper=null;report=null;pageData=null;resultTerm='all';practiceMethods.clear();dirty=false;}
async function enter(entry,createdProfile){
 if(!entry?.key)throw Error('这台设备没有该档案的教师授权，请打开已保存的教师入口链接。');
 resetView();quotaRows=[];learningMap=null;
 profile=createdProfile??await api(endpoint(entry),'GET',undefined,undefined,entry);
 auth={...entry,name:profile.name};remember(auth);
 history.replaceState(null,'',location.pathname+'#manage='+encodeURIComponent(auth.id));
 await loadCatalog();render();
}
function shell(){return `<header class="top"><div class="brand"><b>m.</b>Momo 数学</div><span class="profile-name">${esc(profile.name)}</span>${profileNav(step==='learning-overview')}</header><main class="wrap"><div class="controls"><label>查看册别 <select id="term" aria-label="教材">${Object.keys(catalogs).map(t=>`<option value="${t}" ${term===t?'selected':''}>${termLabel(t)}</option>`).join('')}</select></label><label>学年 <input id="year" aria-label="学年" value="${esc(year)}" pattern="20[0-9]{2}" maxlength="4"></label><button data-action="settings">档案与导出</button><button data-action="home">切换档案</button></div>
<div class="hero"><div><div class="eyebrow">LESSON → PAPER → REFLECTION</div><h1>${catalog.title} · 教学与练习</h1><p class="muted">${esc(catalog.subtitle)} · 教材目录 ${catalog.chapterOrder.join(' → ')}${teachingRoute.length?' · 本阶段：'+teachingRoute.map(r=>r.chapter).join(' → '):''}</p></div><div class="row"><button data-action="overview">方法总览</button><button data-action="dungeon" title="六上 · 一元一次方程">专题副本</button>${['6a','6b'].includes(term)?'<button data-action="six-bank">题库视图</button>':''}<button data-action="inventory">全书题目盘点</button><button data-action="history">出题记录</button></div></div><div class="row route-links" aria-label="当前教学路线">${teachingRoute.map(r=>`<button data-action="route" data-term="${r.term}" data-chapter="${r.chapter}">第${r.chapter}章 ${esc(r.title)}</button>`).join('')}</div>
<nav class="steps" aria-label="教学流程">${[['teach','1','教学展示','概念与例题，一起讲清楚'],['papers','2','出卷打印','在纸上独立练习'],['results','3','结果整理','录入结果，讨论下一轮策略']].map(([id,n,title,desc])=>`<button data-action="step" data-step="${id}" class="${step===id?'active':''}"><b>${n}　${title}</b><small>${desc}</small></button>`).join('')}</nav><div id="content"></div></main>`;}
function sidebar(){
 const completed=new Set(taught());
 const list=catalog.methods.filter(m=>(chapter==='all'||m.chapter===Number(chapter))&&(!search||`${m.id}${m.title}${m.concept}`.includes(search)));
 return `<aside class="sidebar"><h2>按方法讲解</h2><select id="chapter" aria-label="章节"><option value="all">全部章节</option>${catalog.chapters.map(c=>`<option value="${c.id}" ${String(c.id)===chapter?'selected':''}>第${c.id}章 ${esc(c.title)}</option>`).join('')}</select><input class="search" id="search" aria-label="搜索方法" placeholder="搜索方法或编号（只筛选显示）" value="${esc(search)}">${list.map(m=>`<div class="method"><button data-action="method" data-id="${esc(m.id)}" class="${methodId===m.id?'active':''}">${esc(m.id)} · ${esc(m.title)}<small class="${completed.has(m.id)?'done':''}">第${m.chapter}章 · ${completed.has(m.id)?'已讲完':'尚未教学'} · ${m.counts.teach}讲 / ${m.counts.practice}练${m.enabled===false?' · 概要':m.defaultInRoute===false?' · 显选拓展':teachingRoute.some(r=>r.term===term&&r.chapter===m.chapter)?' · 本阶段':' · 其他目录'}</small></button></div>`).join('')||'<p class="muted">当前范围或搜索下没有方法。</p>'}</aside>`;
}
function historyDetails(q){
 renderedHistory??=questionHistory(profile,term,year);
 const h=renderedHistory.get(q.sourceKey);
 if(!h){
  return questionSeen(selectionIndexes().history,q)?'<p class="muted">已有题目接触记录，只能复练；不作为首次未见题。</p>':'<p class="muted">尚无已保存的接触记录；请按实际情况登记课堂展示或课外见题。</p>';
 }
 const names={correct:'对',partial:'部分对',wrong:'错'};
 return `<details class="question-history"><summary>已出卷 ${h.appearances.length} 次${h.imported?' · 有旧课堂记录':''}</summary>${h.appearances.map(a=>`<p><a href="${paperLink({id:a.paperId})}" target="_blank" rel="noopener">${esc(a.paperId)}</a> · ${new Date(a.createdAt).toLocaleString('zh-CN')} · ${esc(a.purposeTitle)} · ${names[a.result]||'结果未录入'}</p>`).join('')}${h.imported?'<p class="muted">旧课堂导入仅用于避重，不含逐次出题时间。</p>':''}</details>`;
}
function guidePanel(m){
 const g=m.guide,q=catalogQuality(m);
 return `<div class="method-guide"><p><b>什么时候用：</b>${esc(g?.when||'待补充')}</p><p><b>易错点：</b>${esc((g?.pitfalls||[]).join('；'))}</p><p><b>适用边界：</b>${esc(g?.boundary||'待核验')}</p><details><summary>解题路线（结合下方例题）</summary><ol>${(g?.steps||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ol></details><p><b>练习目的：</b>${esc(g?.purpose||m.goal)}</p><p class="muted">${q.ready?'当前方法说明与讲练已配套':'当前方法仍有内容缺口'}；全书变式覆盖尚待逐题核验。</p></div>`;
}
function adaptationBasis(question,lookup){
 const ids=new Set([...(question.basisIds||[]),...(question.basisQuestionIds||[]),...(question.source?.basisQuestionIds||[]),question.adaptedFrom,...(question.relations||[]).filter(r=>['adapted-from','adaptedFrom'].includes(r?.type)).map(r=>r.target)].filter(id=>typeof id==='string'&&id));
 if(!ids.size)return '';
 return '<details><summary>改编依据与参考原题</summary><ul>'+Array.from(ids,id=>{
  const basis=lookup(id),s=basis?.source;
  const label=[id,s?.book==='normal'?'普通版':s?.book==='enhanced'?'增强版':'',s?.pdf?'PDF '+s.pdf:'',s?.number?'第 '+s.number+' 题':''].filter(Boolean).join(' · ');
  const image=s?.image;
  const link=typeof image==='string'&&/^\/assets\/[0-9a-f]{64}\.(?:png|webp|jpe?g|gif|svg)$/.test(image)?` · <a href="${esc(image)}" target="_blank" rel="noopener">查看参考原页</a>`:'';
  return `<li>${esc(label)}${link}</li>`;
 }).join('')+'</ul></details>';
}
function solution(q){return `<div class="answer"><b>解法与参考答案</b><ol>${(Array.isArray(q.steps)?q.steps:[]).map(s=>`<li>${esc(s)}</li>`).join('')}</ol><p>${esc(q.answer)}</p>${teacherPrep?teacherMaterials(q)+(isAdapted(q)?adaptationBasis(q,id=>Object.values(catalogs).flatMap(b=>b.questions).find(x=>x.id===id)):''):''}${q.domainRestrictions?`<p>取值限制：${esc(q.domainRestrictions)}</p>`:''}${q.difficultyReason?`<p>难度依据：${esc(q.difficultyReason)}</p>`:''}${q.verification?`<p>核验：${esc(isAdapted(q)?'配套改编：独立推导，出版社答案不适用':q.verification.publisherSubstantiveAnswerAvailable===false||q.verification.publisherSubstantiveCompared===false?'已核对原书答案页；该小问略答，现有解答为独立推导':q.verification.publisherComparison==='partially-matched'?'原书仅核对部分，补充部分独立推导':q.verification.publisherAnswerChecked?'已对照出版社答案（见核验记录）':'未对照出版社答案')}</p>`:''}<p class="muted">类型：${esc(q.assessmentType||'方法检查')} · 目的：${esc(q.purpose)}</p>${q.teacherNote?`<p class="muted">${esc(q.teacherNote)}</p>`:''}</div>`;}
function question(q,preview=false){
 const pages=teacherPrep?sourcePageImages(q):[],diagnostics=questionDiagnostics(q,term);
 return `<article class="card"><div class="meta"><span class="tag">${!preview?'讲解例题':q.role==='diagnostic'?'诊断题（复习备用）':q.checkStage==='delayed'?'隔次检查预览':'独立练习预览'}</span><span class="tag">${esc(q.levelLabel||level(q.level)||'难度待核')}</span>${isAdapted(q)?'<span class="tag gold">方法配套改编</span>':''}</div><p class="source">${esc(source(q))}${pages.map(p=>` · <a href="${esc(p.image)}" target="_blank" rel="noopener">教师核对原页${pages.length>1?' PDF '+p.pdf:''}</a>`).join('')}</p>${questionBody(q)}${historyDetails(q)}<div class="row"><button data-action="exposure" data-id="${q.id}" data-kind="question">记录：学习者已看过本题</button><button data-action="exposure" data-id="${q.id}" data-kind="solution">记录：已展示解法</button>${pages.map(p=>`<button data-action="exposure" data-id="${q.id}" data-kind="source-page" data-page="${p.pdf}">记录：已展示整张原页${pages.length>1?' PDF '+p.pdf:''}</button>`).join('')}</div>${diagnostics.length?`<p class=notice>待核／隔离：${diagnostics.map(d=>esc(d.path+'：'+d.message)).join('；')}</p>`:''}${teacherPrep?`<details ${preview?'':'open'}><summary>查看解法与测试目的</summary>${solution(q)}</details>`:revealedSolutions.has(q.id)?solution(q):`<button data-action=show-solution data-id="${esc(q.id)}">展示本例解法</button>`}</article>`;
}
function teachPanel(){
 const m=methodBy(methodId);if(!m)return '<section class="card"><p>本册方法内容尚未发布，当前路线保持不变。</p></section>';
 const all=catalog.questions.filter(q=>q.methodId===m.id);
 const lessonIds=m.lessonQuestionIds??all.filter(q=>q.role==='teach').map(q=>q.id);
 const byId=new Map(catalog.questions.map(q=>[q.id,q]));
 const classroomOff=new Set(profile.bankPolicy?.classroomOff??[]);
 const lesson=lessonIds.map(id=>byId.get(id)).filter(q=>q&&(teacherPrep||(m.enabled!==false&&!classroomOff.has(q.id)&&questionPublishable(q,term))));
 const remaining=all.filter(q=>!lessonIds.includes(q.id));
 const pre=methodReferences(m,term).map(r=>{const target=catalogs[r.term]?.methods.find(x=>x.id===r.id);return target?`${termLabel(r.term)} ${target.title}${isMethodTaught(catalogs,r.term,target,profile,year)?'（已讲）':'（未标记）'}`:`${r.term}:${r.id}（未解析或暂不开放）`;});
 const foundation=m.foundationRequirements||m.prerequisiteLabels||[];
 const hiddenLesson=!teacherPrep&&lessonIds.some(id=>classroomOff.has(id));
 return `<section><article class="card"><div class="toolbar" aria-label="教学呈现模式"><button data-action="view-classroom" aria-pressed="${!teacherPrep}">课堂呈现</button><button data-action="view-preparation" aria-pressed="${teacherPrep}">教师备课</button></div><p class="muted">${teacherPrep?'教师备课含练习、隔次题与答案，请勿同屏给学生。':'课堂只展示已核讲题；练习、隔次题和未展开答案不载入课堂内容。'}</p><div class="toolbar"><span class="tag">第 ${m.chapter} 章 · 方法 ${esc(m.id)}</span><button data-action="taught" class="${taught().includes(m.id)?'':'primary'}">${taught().includes(m.id)?'已讲完 · 撤销标记':'标记本方法已讲完'}</button></div><h2>${esc(m.title)}</h2><div class="concept">${esc(m.concept)}</div>${guidePanel(m)}${m.routeExtension?'<p class="notice">先修后回看拓展：本方法依赖后续章节，完成所列先修后再回看，不调整当前章序。</p>':''}${pre.length?`<p class="muted">先修：${esc(pre.join('；'))}</p>`:''}${foundation.length?`<p class="muted">文字基础要求：${esc(foundation.join('；'))}</p>`:''}${m.gap?`<p class="notice">内容缺口：${esc(m.gap)}</p>`:''}<p class="muted">标记“已讲完”只用于授课进度和默认选题，不判断掌握程度。切换呈现或查看答案不自动登记接触史。</p></article>${lesson.map(q=>question(q)).join('')||(hiddenLesson?'<p class="empty">本档案的课堂例题已关闭，可切换至教师备课查阅。</p>':'<p class="empty">原题与解法核验完成后，这里会提供讲解例题。</p>')}${teacherPrep?`<details class="card"><summary>教师预览：练习与诊断题（${remaining.length}）</summary><p class="muted">此处含参考答案。学生练习请进入“出卷打印”。</p>${remaining.map(q=>question(q,true)).join('')}</details>`:''}</section>`;
}
async function showProfileView(view,task){
 step=view;
 render();
 if(writing)return;
 const snapshot=profile;
 const latest=await task.read(endpoint()+'?sinceRevision='+snapshot.revision);
 if(latest.unchanged||profile!==snapshot||dirty)return;
 profile=latest;
 render();
}
function paperPanel(){
 const papers=profile.papers.filter(p=>p.options.year===year).slice().reverse();
 let preview,message='';try{
  const indexes=selectionIndexes();
  indexes.identities??=profileQuestionKeys(catalogs,profile);
  preview=quotaPreview(catalogs,paperOptions(),profile,indexes);
 }catch(e){message=e.message;}
 return `<section>${quotaEditor({catalogs,profile,options:paperOptions(),preview,message,templateId,templateName})}${currentPaper?`<article class="card"><h2>纸卷已保存 · ${currentPaper.items.length} 题</h2><p>${esc(currentPaper.scopeTitle||'历史方法选题')}</p><p class="muted">${esc(currentPaper.id)} · ${esc(currentPaper.purposeTitle)}</p>${(currentPaper.warnings||[]).map(w=>`<p class="notice">${esc(w)}</p>`).join('')}<div class="row"><a href="${paperLink(currentPaper)}" target="_blank" rel="noopener">打开学生卷 / 打印</a><button data-action="record" data-id="${currentPaper.id}">纸卷完成后录入结果</button></div><details><summary>本卷方法覆盖</summary>${(currentPaper.coverage||[]).map(m=>`<p>${m.term?termLabel(m.term)+' · ':''}${esc(m.title)}：${m.count} 题</p>`).join('')}</details></article>`:''}<div class="card"><h2>本档案 · ${year} 学年已保存纸卷</h2><p class="muted">包含各册单册卷及跨册混合卷。</p>${papers.map(p=>`<div class="saved-paper"><div>${esc(p.scopeTitle||'历史方法选题')} · ${esc(p.purposeTitle)} · ${p.items.length} 题<small class="muted">　${new Date(p.createdAt).toLocaleString('zh-CN')}</small></div><div class="row"><a href="${paperLink(p)}" target="_blank" rel="noopener">学生卷</a><button data-action="record" data-id="${p.id}">录入结果</button></div></div>`).join('')||'<p class="empty">还没有生成纸卷。</p>'}</div></section>`;
}
function historyPanel(){
 const history=renderedHistory=questionHistory(profile,term,year);
 const rows=[...history.entries()].map(([key,h])=>({...h,question:h.question||catalog.questions.find(q=>q.sourceKey===key)}));
 return `<section class="card"><h2>出题记录</h2><p>当前档案 · ${year} 学年 · ${esc(catalog.title)}。记录用于避重和复习，不把全部题目用完作为目标。</p><p class="notice">生成并保存即记为已出卷。此记录不能证明已打印或已完成；结果以纸卷后录入为准。</p>${rows.map(h=>h.question?`<article class="history-row"><h3>${esc(methodBy(h.question.methodId)?.title||h.question.methodId)}</h3><p class="prompt">${esc(h.question.prompt)}</p><p class="source">${esc(source(h.question))}</p>${historyDetails(h.question)}</article>`:'<p class="muted">有旧课堂题源记录，当前题库未提供对应题目预览。</p>').join('')||'<p class="empty">本学期还没有出题记录。</p>'}</section>`;
}
function observationFields(q,r={}){
 const choices=[['unobserved','未观察'],['independent','独立完成'],['prompted','提示后完成'],['unable','尚不能完成']];
 return `<div class="row">${[['methodSelection','方法选择'],['execution','执行'],['explanation','解释']].map(([field,title])=>`<label>${title}<select name="${field}-${q.id}" aria-label="${title} ${q.id}">${choices.map(([v,n])=>`<option value="${v}" ${(r[field]||'unobserved')===v?'selected':''}>${n}</option>`).join('')}</select></label>`).join('')}<label>所需提示<select name="support-${q.id}" aria-label="所需提示 ${q.id}">${[['none','无提示'],['question','提问引导'],['hint','方法提示'],['steps','步骤提示'],['answer','已看答案']].map(([v,n])=>`<option value="${v}" ${(r.support||'none')===v?'selected':''}>${n}</option>`).join('')}</select></label></div>`;
}
function resultPanel(){
 const papers=profile.papers.filter(p=>paperInTerm(p,resultTerm)&&p.options.year===year).slice().reverse();
 if(!currentPaper||!papers.some(p=>p.id===currentPaper.id))currentPaper=papers[0]||null;
 const p=currentPaper,result=p?profile.results[p.id]:null;
 return `<section class="card"><h2>纸卷完成后，再整理结果</h2><p class="muted">先录入对、部分对、错。未录入保持空白；具体错因有助于区分计算失误、读题遗漏和方法缺口。</p><div class="toolbar"><label>按题目所属册别查卷<select id="result-term" aria-label="结果册别">${[['all','全部（含混合卷）'],...Object.keys(catalogs).map(t=>[t,termLabel(t)])].map(([v,n])=>`<option value="${v}" ${resultTerm===v?'selected':''}>${n}</option>`).join('')}</select></label><select id="result-paper" aria-label="选择试卷">${papers.map(x=>`<option value="${x.id}" ${p?.id===x.id?'selected':''}>${new Date(x.createdAt).toLocaleDateString('zh-CN')} · ${x.purposeTitle} · ${termLabel(x.options.term)} · ${x.items.length}题 · ${x.id.slice(-6)}</option>`).join('')}</select><button data-action="strategy">查看出题策略整理</button></div>${p?`<p class="muted">当前录入整份纸卷（${p.items.length}题）；册别筛选只查找含该册题目的卷，混合卷可以整体录入。</p><form id="results"><input type="hidden" name="revision" value="${result?.revision||0}">${p.items.map((q,i)=>`<div class="result-row" data-question="${q.id}"><div><b>第 ${i+1} 题 · ${termLabel(actualTerm(q,p))} · ${esc(methodFor(q,p)?.title||q.methodId)}</b><p class="source">${esc(source(q))}</p><p class="prompt">${esc(q.prompt)}</p></div><select aria-label="第${i+1}题结果" name="status-${q.id}">${[['','未录入'],['correct','对'],['partial','部分对'],['wrong','错']].map(([v,s])=>`<option value="${v}" ${(result?.entries[q.id]?.status||'')===v?'selected':''}>${s}</option>`).join('')}</select><textarea aria-label="第${i+1}题错因或证据" name="evidence-${q.id}" maxlength="500" placeholder="可选：实际卡住的步骤、漏写条件、口头解释等">${esc(result?.entries[q.id]?.evidence||'')}</textarea>${observationFields(q,result?.entries[q.id])}<details><summary>核对题目与参考解法</summary>${questionBody(q)}${solution(q)}</details></div>`).join('')}<button class="primary" type="submit">保存纸卷结果</button><span class="muted">　已保存版本 ${result?.revision||0}；支持更正并保留记录。</span></form>${result?.history?.length?`<details class="correction-history"><summary>查看结果保存与更正记录（${result.history.length}次）</summary>${result.history.map((h,n)=>`<div class="history-row"><b>第${n+1}次保存 · ${new Date(h.at).toLocaleString('zh-CN')}</b>${p.items.filter(q=>JSON.stringify(h.before?.[q.id])!==JSON.stringify(h.after?.[q.id])).map(q=>{const names={correct:'对',partial:'部分对',wrong:'错'};return `<p>第${p.items.indexOf(q)+1}题：${names[h.before?.[q.id]?.status]||'未录入'} → ${names[h.after?.[q.id]?.status]||'未录入'}${h.after?.[q.id]?.evidence?`；${esc(h.after[q.id].evidence)}`:''}</p>`;}).join('')}</div>`).join('')}</details>`:''}`:'<p class="empty">先生成纸卷，完成纸上练习后再来录入。</p>'}</section>`;
}
function overview(){
 const qualities=catalog.methods.map(m=>catalogQuality(m));
 return `<section class="card"><h2>方法总览</h2><p>${catalog.methods.filter(m=>m.enabled!==false).length} 个可执行方法 · ${qualities.filter(q=>q.ready).length} 个方法说明与讲练已配套 · ${catalog.methods.filter(m=>m.enabled===false).length} 个概要节点</p><p>验收目标：独立解法不遗漏，条件与步骤讲清楚，例题正确，有练习检验理解。题目是否全部出过不作为完成标准。</p><p class="notice">全书变式覆盖尚未核完。下方“已配套”只说明当前方法的内容齐备，不能当作全书解法覆盖保证。</p><div class="grid">${catalog.methods.map((m,i)=>`<article class="overview-item"><small>顺序 ${m.routePosition} · 第${m.chapter}章 · ${level(m.difficulty)}</small><h3>${esc(m.title)}</h3><p>${esc(m.concept)}</p><p class="quality-status">${qualities[i].ready?'方法内容已配套':'方法内容待补齐'}</p><ul class="quality-list">${qualities[i].checks.map(([name,ok])=>`<li>${ok?'✓':'待补'} ${name}</li>`).join('')}</ul><p class="muted">配组台账：${m.counts.teach} 讲题 · ${m.counts.immediatePractice??m.counts.practice} 当堂练习 · ${m.counts.delayedCheck??0} 隔次检查 · ${m.counts.diagnostic} 诊断</p>${m.gap?`<p class="notice">${esc(m.gap)}</p>`:''}<button data-action="method" data-id="${esc(m.id)}">预览此方法</button></article>`).join('')}</div></section>`;
}
function inventoryDetails(q){
 const plain=v=>typeof v==='string'?v:Array.isArray(v)?v.map(plain).filter(Boolean).join('；'):v?(v.reason||v.issue||v.description||v.note||JSON.stringify(v)):'';
 return '<details><summary>分类依据与核验限制</summary>'+
  '<p>原账本接入标记：'+(q.eligibleForApplication?'曾标记可接入':'当时未启用')+'；原账本核验：'+(q.formulaAndMathChecked?'题文与数学已核验':'公式、条件或数学仍待核验')+'。当前准入以上方内容诊断为准。</p>'+
  (q.printedPages?.length?'<p>印刷页：'+q.printedPages.map(esc).join('、')+'</p>':'')+
  (q.classificationReason?'<p>分类依据：'+esc(q.classificationReason)+'</p>':'')+
  '<p>取值限制：'+esc(plain(q.domainRestrictions)||'尚未逐题核清，不能视为无限制')+'</p>'+
  (q.figureReview?'<p>图形检查：'+esc(plain(q.figureReview))+'</p>':'')+
  (q.classificationGap?'<p class="notice">待核条件：'+esc(plain(q.classificationGap))+'</p>':'')+
  (q.sourceIssue?'<p class="notice">来源问题：'+esc(plain(q.sourceIssue))+'</p>':'')+
  '<p>出版社答案：'+(q.publisherAnswerChecked?'已对照，结论及冲突以逐题记录为准':'尚未对照')+'</p></details>';
}
function inventoryCurrentStatus(q){const a=inventoryAvailability(q,term,catalogs);return `<p class="${a.state==='quarantined'?'notice':'muted'}" data-inventory-question="${esc(q.id)}" data-admission-state="${esc(a.state)}">${esc(a.label)}</p>${a.diagnostics.length?`<details><summary>当前内容未准入原因</summary>${a.diagnostics.map(d=>`<p>${esc(d.path)}：${esc(d.message)}</p>`).join('')}</details>`:''}`;}
function sourceRegister(book,page){
 if(!page?.sourceExercises)return '';
 const options=book.sections.map(s=>`<option value="${s.pdf}" ${s.title===page.sectionTitle?'selected':''}>${esc(s.title)} · ${s.count} 题</option>`);
 const rows=page.sourceExercises.map(row=>{
  const links=row.answers.map(a=>`<a target="_blank" rel="noopener" href="${esc(a.image)}">答案 PDF ${a.pdf}</a>`);
  const ids=row.relatedIds.map(id=>catalog.questions.find(q=>q.id===id)).filter(Boolean);
  const exercises=ids.map(q=>`<details><summary>${esc(q.id)} · ${esc(methodBy(q.methodId)?.title)}</summary>${questionBody(q)}<p>${esc(q.answer)}</p>${q.steps.map(s=>`<p>${esc(s)}</p>`).join('')}</details>`);
  const pages=row.pdfPages.map((pdf,index)=>`<button type="button" data-action="locate-exercise" data-pdf="${pdf}" data-number="${row.number}">${index?'续页':'定位原题'} ${pdf}</button>`);
  return `<div class="book-candidate"><b>第 ${row.number} 题</b> · ${row.missingSource?'原页缺失':pages.join(' / ')} · ${links.join(' / ')}${exercises.length?exercises.join(''):'<small>　无关联题库记录</small>'}</div>`;
 });
 const issue=page.sourceExercises.find(r=>r.missingSource)?.missingSource;
 return `<section class="source-register"><label>按节查原题 <select id="source-section">${options.join('')}</select></label>
 <p>${book.sourceCount} 个大题编号，含单元练习与综合卷。${book.missingSourceCount?`其中 ${book.missingSourceCount} 题缺原页。`:''}同号关联可能只涵盖部分小问，展开可查题文和解法。原页与参考答案供备课查阅。</p>
 ${issue?`<p class="notice">${esc(issue)}</p>`:''}<h3>${esc(page.sectionTitle)} · 印刷第 ${page.sourceExercises[0].printedPages[page.sourceExercises[0].pdfPages.indexOf(page.pdf)]} 页</h3>${rows.join('')}</section>`;
}
function inventoryPanel(){
 const books=inventory.books.filter(b=>b.term===term),book=books.find(b=>b.id===pageData?.book)||books[0];
 if(!book)return `<section class="card"><h2>${esc(catalog.title)} · 全书题目盘点</h2><p>本册尚未提供逐页盘点。可从方法总览进入教师备课查看已有材料。</p></section>`;
 return `<div class="card"><h2>从全书题目出发查方法覆盖</h2><p class="notice">${esc(inventory.status)} OCR 切分可能遗漏题号、小问或跨页内容。候选数量不能作为全书总题数；原页是核对依据。</p><div class="row"><label>来源版本<select id="book" aria-label="来源版本">${books.map(b=>`<option value="${b.id}" ${b.id===book.id?'selected':''}>${b.title}</option>`).join('')}</select></label><label>PDF页码<select id="book-page" aria-label="PDF页码">${Array.from({length:book.pagesIndexed},(_,i)=>i+book.exercisePdfStart).map(n=>`<option ${n===pageData?.pdf?'selected':''}>${n}</option>`).join('')}</select></label><button data-action="page-prev">上一页</button><button data-action="page-next">下一页</button></div><p class="muted">本书 ${book.pagesIndexed} 个习题扫描页已纳入索引，${book.candidateCount} 个题号候选待复核。封面、前言与答案不计为练习。${book.visualLocatedUnits!==undefined?` 人工定位 ${book.visualLocatedUnits} 个题或末级小问${book.completeLocatorIndex?"，已覆盖本书习题区":"，仍有页待定位"}；完整题文与数学核验另计。`:""}</p>${pageData?.sourceExercises?.some(row=>row.missingSource)?sourceRegister(book,pageData):pageData?`<div class="layout"><div>${sourceRegister(book,pageData)}<h3>人工定位条目 ${(pageData.reviewedLocations||[]).length}</h3><p class="muted">已核对题号或小问位置；题文、数学与出版社状态分开记录；冲突或待核条目不能出题。</p>${(pageData.reviewedLocations||[]).map(q=>`<div class="book-candidate"><b>第${esc(q.number)}题${q.subquestion?' · 小问'+esc(q.subquestion):''}</b><p>PDF ${q.pdfPages.join('、')} · ${q.sourceIssue?'原账本已记录来源疑义，见说明':'原账本审核与接入标记保留在下方详情'}</p>${inventoryCurrentStatus(q)}<small>已归类方法：${[...(q.methodIds||[]).map(id=>methodBy(id)?.title||id),...(q.methodTags||[])].map(esc).join('、')||'待逐题归类'}</small>${inventoryDetails(q)}</div>`).join('')}<h3>本页OCR候选 ${pageData.candidates.length}</h3>${pageData.candidates.map(c=>`<div class="book-candidate"><b>题号候选 ${esc(c.numberCandidate)}</b><p>${esc(c.text.slice(0,300))}</p>${c.verifiedMethodIds.length?`<p class="muted">已整理题关联：${c.verifiedMethodIds.map(id=>esc(methodBy(id)?.title||id)).join('、')}</p>`:''}<small>待核对归类：${c.suggestedMethodIds.map(id=>esc(methodBy(id)?.title||id)).join('、')||'尚未匹配'}</small></div>`).join('')}<details><summary>本页完整识别文本</summary><div class="ocr">${esc(pageData.text)}</div></details></div><div><a href="${pageData.image}" target="_blank" rel="noopener">打开原页大图</a><span class="source-image"><img class="source-page" src="${pageData.image}" alt="${book.title} PDF第${pageData.pdf}页原图"></span></div></div>`:''}</div>`;
}
function strategyPanel(){return `<section class="card"><div class="toolbar"><h2>${report.term==='all'?'各册整体':termLabel(report.term)} · 先看结果，再讨论出题</h2><button data-action="step" data-step="results">返回结果录入</button></div><div class="metrics">${[['相关试卷',report.papers],['已录入',report.recorded],['未录入',report.unrecorded],['不同题（已录）',report.distinctQuestions],['对',report.correct],['部分对',report.partial],['错',report.wrong]].map(([s,n])=>`<div><b>${n}</b><small>${s}</small></div>`).join('')}</div><p class="notice">${esc(report.note)}</p><h3>按章节整理</h3><div class="grid">${(report.chapters||[]).map(c=>`<article class="overview-item"><b>${termLabel(c.term||report.term)} · 第${c.id??c.chapter}章 ${esc(c.title||'')}</b><p>${c.recorded}/${c.total}次已录 · 对${c.correct} / 部分对${c.partial} / 错${c.wrong}</p></article>`).join('')}</div><div class="divider"></div><h3>按具体方法整理</h3><p class="muted">勾选需要继续练习的方法，再带入新配卷。重点与题数由教师决定，结果不自动判断掌握。</p><button data-action="practice-selected">将勾选方法带入新配卷</button>${report.methods.map(m=>`<div class="overview-item strategy-method"><label class="checkline"><input type="checkbox" data-practice-method="${esc(m.id)}" data-term="${m.term||report.term}" ${(practiceMethods.has((m.term||report.term)+':'+m.id))?'checked':''}>${termLabel(m.term||report.term)} · 第${m.chapter}章 · ${esc(m.title)}</label><p class="muted">${m.recorded}/${m.total}次已录 · ${m.distinctQuestions}道不同题 · 同题复做${m.recorded-m.distinctQuestions}次 · 对${m.correct} / 部分对${m.partial} / 错${m.wrong}</p><p>${esc(m.suggestion)}</p><button type="button" data-action="method-teach" data-term="${esc(m.term||report.term)}" data-id="${esc(m.id)}">查看对应讲解</button>${m.evidence.map(e=>`<p class="muted">${esc(e.questionId)}：${esc(e.text)}</p>`).join('')}</div>`).join('')}<p class="muted">${esc(report.delivery)}</p><button data-action="export-report">导出结果与策略整理</button></section>`;}
function settings(){
 let legacy=[];try{legacy=JSON.parse(localStorage.getItem('momo-classrooms-v1')||'[]').filter(e=>e.role==='teacher');}catch{}
 return `<section class="card"><h2>档案与历史记录</h2><p>此档案保存在当前服务器。换设备时使用教师入口继续同一档案。</p><button data-action="copy-link">显示本档案教师入口</button><p id="share-link"></p><button data-action="export">导出完整档案</button><div class="divider"></div><h3>导入旧课堂已出题记录</h3><p class="muted">只读取旧卷来源，用于本档案跨学年避重；不修改旧课堂，也不把旧课堂反馈当作本次纸卷结果。</p>${legacy.map(e=>`<div class="saved-paper"><span>${esc(e.title||e.code)}</span><button data-action="import" data-code="${esc(e.code)}">导入已出题记录</button></div>`).join('')||'<p class="muted">本浏览器没有旧课堂教师入口；可先打开旧课堂登录。</p>'}<p><a href="/legacy.html">原六下课堂</a> · <a href="/legacy-upper6.html">原六上课堂</a></p><p class="muted">已导入：${profile.imports.map(i=>`${esc(i.code)}（${i.paperCount}卷、${i.sourceKeys.length}道可匹配题）`).join('、')||'无'}</p></section>`;
}
// The teacher's chapter controls belong to the current profile, independent of the textbook filters.
function dungeonRoute(){return endpoint()+'/dungeon';}
async function previewTopic(task, selected, index=0, project=false){
 const {revision,dungeon}=await task.read(dungeonRoute());
 const level=selected??dungeon.assigned??1;
 const id=dungeon.stages.find(stage=>stage.number===level).tasks[index].id;
 const result=await api(dungeonRoute(),'POST',{action:project?'present':'prepare',id,revision},task.controller.signal);
 task.controller.signal.throwIfAborted();
 const entering=!teacherDungeon||teacherDungeon.project!==project;
 teacherDungeon={...result,selected:level,index,project};
 if(project)notices('');
 render();
 if(entering){window.scrollTo(0,0);$('.dt-view').focus({preventScroll:true});}
 else if(project)$('#dt-level').focus({preventScroll:true});
 else if(innerWidth<790)$('.dt-bar h2').scrollIntoView({block:'start'});
}
async function handleTeacherDungeon(action,control,task){
 if(action==='dungeon')return previewTopic(task);
 const {selected,index,project,revision,dungeon}=teacherDungeon;
 if(action==='dungeon-back'){
  const latest=await task.read(endpoint()+'?sinceRevision='+profile.revision);
  if(!latest.unchanged)profile=latest;
  if(step==='learning-overview')learningMap=await task.read(endpoint()+'/learn');
  teacherDungeon=null;render();$('[data-action="dungeon"]').focus();return;
 }
 if(action==='dungeon-refresh')return previewTopic(task,selected,index);
 if(action==='dungeon-topic')return previewTopic(task,Number(control.dataset.topic),0,project);
 if(action==='dungeon-task')return previewTopic(task,selected,Number(control.dataset.index),project);
 if(action==='dungeon-project')return previewTopic(task,selected,index,!project);
 if(action==='dungeon-print'){
  const stage=dungeon.stages.find(item=>item.number===selected);
  return printExercises(stage,async id=>{
   const result=await api(dungeonRoute(),'POST',{action:'present',id,revision},task.controller.signal);
   return result.question;
  },task.controller.signal);
 }
 if(action==='dungeon-enable'||action==='dungeon-assign'){
  const command=action==='dungeon-enable'?{action:'enable',enabled:!dungeon.enabled}:
   {action:'assign',number:dungeon.assigned===selected?null:selected};
  const saved=await api(dungeonRoute(),'POST',{...command,revision});
  teacherDungeon={...teacherDungeon,...saved};render();
  notices(command.action==='enable'?(saved.dungeon.enabled?'已为这个档案开放 12 关。':'已关闭专题，保留原有进度。'):
   !saved.dungeon.assigned?'已取消指定练习。':saved.dungeon.enabled?'已设为本次练习。':'已指定练习，开放专题后孩子可见。');
 }
}
function render(){
 if(teacherDungeon){
  app.innerHTML=teacherPanel({...teacherDungeon,name:profile.name});
  if(writing)lockWrites();
  return;
 }
 renderedHistory=null;
 app.innerHTML=shell();const target=$('#content');
 if(!catalog.methods.some(method=>method.enabled!==false)){
  const notice=document.createElement('p');
  notice.className='notice';
  notice.textContent=`${catalog.title}正式出卷关闭。可浏览本册目录和教师备课材料。`;
  target.before(notice);
 }
 if(step==='teach')target.innerHTML=`<div class="layout">${sidebar()}${teachPanel()}</div>`;
 if(step==='learning-overview')target.innerHTML=teacherSummary(learningMap.dungeon)+learningPanel(learningMap);
 if(step==='six-bank')mountBank(target,sixRows,term,sixBasket);
 if(step==='papers')target.innerHTML=paperPanel();
 if(step==='history')target.innerHTML=historyPanel();
 if(step==='results'){target.innerHTML=resultPanel();$('#results')?.insertAdjacentHTML('beforeend',' <button type="button" data-action="reload-results">重新载入已保存结果</button>');}if(step==='overview')target.innerHTML=overview();if(step==='inventory')target.innerHTML=inventoryPanel();if(step==='strategy')target.innerHTML=strategyPanel();if(step==='settings')target.innerHTML=settings();
 if(writing)lockWrites();
}
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function loadPage(task,book,page){
 task.progress(`读取原书第 ${page} 页`);
 try{pageData=await task.read(`/inventory?book=${encodeURIComponent(book)}&page=${page}`);}
 catch(error){
  if(!task.controller.signal.aborted&&step==='inventory')render();
  throw error;
 }
 step='inventory';render();
}
async function syncAfterWrite(task,message){
 task.progress(message+'，正在更新档案');
 try{profile=await api(endpoint());}
 catch{throw Error(`${message}，但档案刷新失败。请重新载入档案，不要重复提交。`);}
}
function refreshAfterWrite(){
 if(dirty||!['teach','papers','history','results','settings'].includes(step))return;
 if(document.activeElement.matches('input:not([inert] *),textarea,select'))return;
 render();
}
function leaveGuard(){if(!dirty)return true;notices('纸卷结果尚未保存，请先点击“保存纸卷结果”。');return false;}
const writeLabels={open:'打开学习档案',create:'创建学习档案',generate:'生成并保存纸卷',results:'保存纸卷结果',taught:'保存教学标记',exposure:'记录题目接触情况','template-save':'保存配卷方案','template-update':'更新配卷方案','template-delete':'删除配卷方案',import:'导入旧课堂记录'};
const readLabels={step:'核对最新档案',history:'核对出题记录',overview:'检查方法与讲练配套','six-bank':'加载题库',inventory:'读取全书目录','locate-exercise':'定位原书题目',strategy:'整理出题策略','reload-results':'重新读取已保存结果',export:'导出完整档案'};
const activity=document.createElement('div');
writeLabels.learn='打开学习地图';
writeLabels['dungeon-enable']='保存专题开放状态';
writeLabels['dungeon-assign']='保存本次练习';
readLabels.dungeon='打开一元一次方程专题';
readLabels['dungeon-print']='准备两道练习';
readLabels['learning-overview']='读取学习概览';
activity.className='flow-activity';activity.setAttribute('role','status');document.body.append(activity);
let writing,reading,exporting;
function lockWrites(){
 const selectors=['.dt-view','[data-action="dungeon"]','[data-action="home"]','[data-action="bank"]','[data-action="learning-overview"]','[data-action="reload-results"]','button[type="submit"]',...Object.keys(writeLabels).map(action=>`[data-action="${action}"]`)];
 if(writing.action==='results')selectors.push('#results');
 if(writing.action==='generate'||writing.action.startsWith('template-'))selectors.push('#generate','.template-tools');
 if(writing.action==='create'||writing.action==='open')selectors.push('#create');
 for(const control of app.querySelectorAll(selectors.join(','))){
  if(control.disabled||control.inert)continue;
  control.dataset.saving='';
  if(control.tagName==='BUTTON')control.disabled=true;else control.inert=true;
 }
}
function cancelRead(){
 reading?.controller.abort();
 reading?.status.remove();
 reading=null;
}
async function run(action,fn){
 const write=Object.hasOwn(writeLabels,action),isExport=action==='export';
 if(write&&writing||isExport&&exporting)return;
 if(!isExport)cancelRead();
 const controller=new AbortController(),status=document.createElement('div');
 const task={action,controller,status,
  progress(label,done,total){
   const bar=document.createElement('progress');
   bar.setAttribute('aria-label',label);
   if(total){bar.max=total;bar.value=done;}
   status.replaceChildren(bar,total?`${label} ${done}/${total}`:`${label}…`);
  },
  async read(route){
   controller.signal.throwIfAborted();
   const data=await api(route,'GET',undefined,controller.signal);
   controller.signal.throwIfAborted();
   return data;
  }
 };
 if(write){writing=task;lockWrites();}
 else if(isExport)exporting=task;
 else reading=task;
 const label=writeLabels[action]||readLabels[action];
 if(label)task.progress(label);
 activity.append(status);
 try{await fn(task);}
 catch(error){
  if(!controller.signal.aborted)notices(error.message);
 }finally{
  status.remove();
  if(reading===task)reading=null;
  if(exporting===task)exporting=null;
  if(writing===task){
   writing=null;
   for(const control of app.querySelectorAll('[data-saving]')){
    delete control.dataset.saving;
    if(control.tagName==='BUTTON')control.disabled=false;else control.inert=false;
   }
  }
 }
}
app.addEventListener('submit',e=>{e.preventDefault();const f=e.target,form=new FormData(f);run(f.id,async task=>{
 if(f.id==='create'){const created=await api('/profiles','POST',{name:form.get('name')});await enter({id:created.id,key:created.key},created.profile);}
 if(f.id==='generate'){
  const signature=JSON.stringify(paperOptions());
  if(generationRequest?.signature!==signature)generationRequest={signature,id:requestId()};
  const saved=await api(endpoint()+'/papers','POST',{requestId:generationRequest.id,...paperOptions()});
  generationRequest=null;
  if(!profile.papers.some(paper=>paper.id===saved.id))profile={...profile,papers:[...profile.papers,saved]};
  if(step==='papers'&&signature===JSON.stringify(paperOptions()))currentPaper=saved;
  refreshAfterWrite();
  await syncAfterWrite(task,'纸卷已保存');
  notices('纸卷已保存，可打开学生卷打印。');
 }
 if(f.id==='results'){
  const paperId=currentPaper.id;
  const entries=Object.fromEntries(currentPaper.items.map(q=>[q.id,{status:form.get('status-'+q.id),evidence:form.get('evidence-'+q.id),...Object.fromEntries(['methodSelection','execution','explanation','support'].map(k=>[k,form.get(k+'-'+q.id)]))}]));
  const saved=await api(endpoint()+'/results/'+paperId,'PATCH',{entries,revision:Number(form.get('revision'))});
  profile.results[paperId]=saved;
  if(f.isConnected){dirty=false;render();}
  notices('纸卷结果已保存。');
 }
});});
app.addEventListener('click',e=>{const b=e.target.closest('[data-action],.dt-view [data-topic]');if(!b)return;
 const a=b.dataset.action||'dungeon-topic';
 run(a,async task=>{
 if(a==='reload-results'){if(dirty&&!window.confirm('放弃此页尚未保存的修改，重新读取服务器上的结果？'))return;profile=await task.read(endpoint());dirty=false;render();return;}
 if(a==='view-classroom'||a==='view-preparation'){teacherPrep=a==='view-preparation';revealedSolutions.clear();render();return;}if(a==='show-solution'){revealedSolutions.add(b.dataset.id);render();return;}if(!['taught','copy-link','export','export-report'].includes(a)&&!leaveGuard())return;
 if(a==='dungeon'||a.startsWith('dungeon-'))return handleTeacherDungeon(a,b,task);
 if(a==='open')return enter(loadEntries().find(x=>x.id===b.dataset.id));
 if(a==='learn')return startLearning(b.dataset.id);
 if(a==='bank'){location.assign('/bank/?profile='+encodeURIComponent(auth.id));return;}
 if(a==='learning-overview'){
  const map=await task.read(endpoint()+'/learn');
  if(profile.revision!==map.revision)profile=await task.read(endpoint());
  learningMap=map;step=a;render();
  $('.learning-panel h2').focus();return;
 }
 if(a==='home'){exporting?.controller.abort();history.replaceState(null,'',location.pathname);welcome();return;}
 if(a==='step')return showProfileView(b.dataset.step,task);
 if(a==='route'){term=b.dataset.term;await loadCatalog();chapter=b.dataset.chapter;methodId=catalog.methods.find(m=>m.chapter===Number(chapter)&&m.enabled!==false&&m.defaultInRoute!==false)?.id||null;step='teach';render();}
 if(a==='method'){methodId=b.dataset.id;step='teach';render();}
 if(a==='method-teach'){
  const targetTerm=b.dataset.term,targetMethod=b.dataset.id;
  if(!catalogs[targetTerm]?.methods.some(m=>m.id===targetMethod))throw Error('未找到对应的方法讲解。');
  if(step==='learning-overview'){teacherPrep=false;revealedSolutions.clear();}
  term=targetTerm;await loadCatalog();methodId=targetMethod;chapter=String(methodBy(methodId).chapter);step='teach';render();
  const heading=$('.layout section h2');
  if(heading){heading.tabIndex=-1;heading.focus();}
 }
 if(a==='exposure'){profile=await api(endpoint()+'/exposures','POST',{term,year,questionId:b.dataset.id,kind:b.dataset.kind,...(b.dataset.page?{pdfPage:Number(b.dataset.page)}:{}),revision:profile.revision});refreshAfterWrite();notices('已记录接触情况；后续仅作为复练。');}
 if(a==='taught'){profile=await api(endpoint()+'/taught','PATCH',{term,year,methodId,taught:!taught().includes(methodId),revision:profile.revision});refreshAfterWrite();notices('教学标记已保存。');}
 if(a==='overview'){
  const methods=catalog.methods;
  let lastYield=performance.now();
  for(const [index,method] of methods.entries()){
   if(performance.now()-lastYield>12){
    task.progress('检查方法与讲练配套',index,methods.length);
    await new Promise(resolve=>setTimeout(resolve,0));
    task.controller.signal.throwIfAborted();
    lastYield=performance.now();
   }
   catalogQuality(method);
  }
  step='overview';render();
 }
 if(a==='quota-add'){if(quotaRows.length>=20)throw Error('最多配置20行配额。');quotaRows.push(newQuota(quotaRows.at(-1)?.term));changedScope();}
 if(a==='quota-remove'){if(quotaRows.length>1)quotaRows.splice(Number(b.dataset.row),1);changedScope();}
 if(a==='quota-methods-clear'){quotaRows[Number(b.dataset.row)].methodIds=[];changedScope();}
 if(a==='template-load'){const t=(profile.templates||[]).find(t=>t.id===templateId);if(!t)throw Error('请先选择方案。');applyOptions(t.options);templateName=t.name;render();notices('已载入条件，按当前学年和历史重新预览。');}
 if(a==='template-save'||a==='template-update'){
  if(!templateName.trim())throw Error('请填写方案名称。');
  const t=(profile.templates||[]).find(t=>t.id===templateId);if(a==='template-update'&&!t)throw Error('请先选择方案。');
  const saved=await api(endpoint()+'/templates'+(a==='template-update'?'/'+templateId:''),a==='template-update'?'PATCH':'POST',{name:templateName,options:paperOptions(),...(t&&a==='template-update'?{revision:t.revision}:{})});
  await syncAfterWrite(task,'配卷条件已保存');
  if(b.isConnected){templateId=saved.id;templateName=saved.name;}
  refreshAfterWrite();notices('配卷条件已保存；历史卷保持原样。');
 }
 if(a==='template-delete'){if(!templateId)throw Error('请先选择方案。');await api(endpoint()+'/templates/'+templateId,'DELETE');if(b.isConnected){templateId='';templateName='';}await syncAfterWrite(task,'方案已删除');refreshAfterWrite();notices('方案已删除，历史卷保持原样。');}
 if(a==='practice-selected'){
  if(!practiceMethods.size)throw Error('请先勾选需要继续练习的方法。');
  const rows=[];for(const t of Object.keys(catalogs)){const methods=catalogs[t].methods.filter(m=>practiceMethods.has(t+':'+m.id));if(methods.length)rows.push({...newQuota(t),chapterIds:[...new Set(methods.map(m=>m.chapter))],methodIds:methods.map(m=>m.id),count:methods.length*2});}
  quotaRows=rows;templateId='';templateName='';generationRequest=null;step='papers';changedScope();notices('已带入所选方法，请由教师确认题数、版本、已讲范围和重点。');
 }
 if(a==='history')return showProfileView('history',task);
 if(a==='record'){resultTerm='all';currentPaper=profile.papers.find(p=>p.id===b.dataset.id);step='results';render();}
 if(a==='six-bank'){
  sixRows??=bankRows(await task.read('/six-bank'),catalogs);
  step='six-bank';render();
 }
 if(a==='inventory'){
  inventory??=await task.read('/inventory');
  const book=inventory.books.find(b=>b.term===term);
  if(book)await loadPage(task,book.id,book.exercisePdfStart);
  else{step='inventory';pageData=null;render();}
 }
 if(a==='locate-exercise'){
  const pdf=Number(b.dataset.pdf),number=Number(b.dataset.number);
  if(pdf!==pageData.pdf)await loadPage(task,pageData.book,pdf);
  const row=pageData.sourceExercises.find(row=>row.number===number);
  const image=$('.source-page');
  await image.decode();
  if(!image.isConnected||task.controller.signal.aborted)return;
  $('.source-marker')?.remove();
  if(row.pdfPages[0]!==pdf){image.scrollIntoView({block:'start'});return;}
  const marker=document.createElement('span');
  marker.className='source-marker';
  marker.style.left=100*row.marker[0]/image.naturalWidth+'%';
  marker.style.top=100*row.marker[1]/image.naturalHeight+'%';
  image.parentElement.append(marker);
  marker.scrollIntoView({block:'center'});
 }
 if(a==='page-prev'||a==='page-next'){const book=inventory.books.find(b=>b.id===pageData.book),n=pageData.pdf+(a==='page-prev'?-1:1);if(n>=book.exercisePdfStart&&n<=book.exercisePdfEnd)await loadPage(task,book.id,n);}
 if(a==='strategy'){report=await task.read(endpoint()+`/strategy?term=${resultTerm}&year=${year}`);practiceMethods.clear();step='strategy';render();}
 if(a==='export-report')download(`momo-${year}-${report.term}-results.json`,report);
 if(a==='settings'){step='settings';render();}
 if(a==='export')download(`momo-${profile.name}.json`,await task.read(endpoint()+'/export'));
 if(a==='copy-link'){const link=location.origin+`/#profile=${auth.id}&key=${auth.key}`;$('#share-link').innerHTML=`<label>教师入口（含档案管理权限，请自行保管）<input readonly aria-label="教师入口" value="${esc(link)}"></label>`;$('#share-link input').select();}
 if(a==='import'){const entries=JSON.parse(localStorage.getItem('momo-classrooms-v1')||'[]'),entry=entries.find(x=>x.code===b.dataset.code&&x.role==='teacher');const r=await api(endpoint()+'/import','POST',{code:entry.code,key:entry.key,year});await syncAfterWrite(task,'旧课堂记录已导入');refreshAfterWrite();notices(`已读取${r.paperCount}份旧卷，匹配${r.sourceKeys.length}道题。`);}
});});
app.addEventListener('input',e=>{
 cancelRead();
 if(e.target.closest('#results'))dirty=true;
 if(e.target.id==='template-name')templateName=e.target.value;
 if(e.target.id==='search'){search=e.target.value;const pos=e.target.selectionStart;const side=$('.sidebar');side.outerHTML=sidebar(step==='papers');$('#search').focus();$('#search').setSelectionRange(pos,pos);}
});
app.addEventListener('change',e=>run(e.target.id==='dungeon-release'?'dungeon-enable':'change',async task=>{
 const x=e.target;
 if(x.id==='dungeon-release'){
  try{await handleTeacherDungeon('dungeon-enable',x,task);}
  catch(error){x.checked=teacherDungeon.dungeon.enabled;throw error;}
  return;
 }
 if(x.id==='dt-level'){
  const selected=Number(x.value);x.value=teacherDungeon.selected;
  return previewTopic(task,selected,0,true);
 }
 if(x.dataset.practiceMethod){const id=x.dataset.term+':'+x.dataset.practiceMethod;if(x.checked)practiceMethods.add(id);else practiceMethods.delete(id);return;}
 if(x.dataset.row!==undefined){
  const row=quotaRows[Number(x.dataset.row)],field=x.dataset.field;
  if(field==='term'){row.term=x.value;row.chapterIds=newQuota(x.value).chapterIds;row.methodIds=[];row.version=x.value==='6a'?'enhanced':'mixed';}
  if(field==='version')row.version=x.value;
  if(field==='count')row.count=Number(x.value);
  if(field==='taughtOnly')row.taughtOnly=x.checked;
  if(field==='chapter'){const id=Number(x.value);row.chapterIds=x.checked?[...row.chapterIds,id]:row.chapterIds.filter(c=>c!==id);row.methodIds=[];}
  if(field==='method')row.methodIds=x.checked?[...row.methodIds,x.value]:row.methodIds.filter(id=>id!==x.value);
  changedScope();return;
 }
 if(x.id==='template-select'){templateId=x.value;templateName=(profile.templates||[]).find(t=>t.id===templateId)?.name||'';render();return;}
 if(x.id==='paper-purpose'){purpose=x.value;changedScope();return;}
 if(x.id==='check-stage'){checkStage=x.value;changedScope();return;}
 if(x.id==='paper-level'){maxLevel=Number(x.value);changedScope();return;}
 if(x.id==='repeat-policy'){repeatPolicy=x.value;changedScope();return;}
 if(x.id==='paper-order'){paperOrder=x.value;changedScope();return;}
 if(x.id==='include-adapted'){includeAdapted=x.checked;changedScope();return;}
 if(x.id==='result-term'){if(!leaveGuard()){x.value=resultTerm;return;}resultTerm=x.value;currentPaper=null;render();return;}
 if(['term','year','result-paper'].includes(x.id)&&!leaveGuard()){if(x.id==='term')x.value=term;else if(x.id==='year')x.value=year;else x.value=currentPaper.id;return;}
 if(x.id==='term'){term=x.value;currentPaper=null;step='teach';await loadCatalog();render();}
 if(x.id==='year'){if(!/^20\d{2}$/.test(x.value)){x.value=year;throw Error('请输入四位学年，如2026。');}year=x.value;currentPaper=null;report=null;generationRequest=null;practiceMethods.clear();if(step==='strategy')step='results';render();}
 if(x.id==='chapter'){chapter=x.value;render();}
 if(x.id==='result-paper'){currentPaper=profile.papers.find(p=>p.id===x.value);render();}
 if(x.id==='book'){const b=inventory.books.find(b=>b.id===x.value);await loadPage(task,b.id,b.exercisePdfStart);}
 if(x.id==='book-page')await loadPage(task,pageData.book,Number(x.value));
 if(x.id==='source-section')await loadPage(task,pageData.book,Number(x.value));
}));
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
async function openRoute(){
 const hash=new URLSearchParams(location.hash.slice(1));
 const upper=location.pathname==='/upper6.html';
 if(hash.has('room')||hash.has('join'))return location.replace((upper?'/legacy-upper6.html':'/legacy.html')+location.hash);
 const id=hash.get('profile'),key=hash.get('key');
 if(hash.has('key'))history.replaceState(null,'',location.pathname);
 let entry;
 if(hash.has('manage'))entry=loadEntries().find(item=>item.id===hash.get('manage'));
 else if(id&&key)entry={id,key};
 else if(upper)entry=loadEntries().find(item=>item.id===localStorage.getItem('momo-flow-active'));
 if(!entry&&!hash.has('manage'))return welcome();
 app.innerHTML='<p class="loading" role="status">正在打开学习档案…</p>';
 await run('open',async()=>{
  try{await enter(entry);}
  catch(error){welcome();notices(error.message);}
 });
}
window.addEventListener('hashchange',()=>{
 if(writing||!leaveGuard()){
  history.replaceState(null,'',location.pathname+(auth?'#manage='+encodeURIComponent(auth.id):''));
  return;
 }
 cancelRead();exporting?.controller.abort();openRoute();
});
window.addEventListener('pageshow',event=>{if(event.persisted&&!dirty)location.reload();});
await openRoute();
