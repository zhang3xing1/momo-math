import {esc,questionBody,teacherMaterials} from './flow-common.js';
import {questionPublishable} from './flow-contract.js';

const editions={'6a-enhanced':'六上增强','6b-normal':'六下普通','6b-enhanced':'六下增强'};
const labels={ready:'已录原题',accepted:'旧题通过',scan:'原图题',missing:'原页缺失',adapted:'改编与自编'};
const uses={teach:'课堂讲解',practice:'练习'};
export const createBasket=()=>({teach:new Set(),practice:new Set()});
const normalize=value=>value.normalize('NFKC').toLowerCase().replace(/\s/g,'');

export function bankRows(cards,catalogs){
 const methods=new Map(),questions=new Map();
 for(const term of ['6a','6b']){
  for(const method of catalogs[term].methods)methods.set(term+method.id,method.title);
  for(const q of catalogs[term].questions)questions.set(term+q.id,q);
 }
 const rows=cards.map(card=>{
  const term=card.book.slice(0,2);
  const state=card.missingSource?'missing':card.acceptedIds?'accepted':card.relatedIds.length?'ready':'scan';
  return {...card,term,state,id:`${card.book}-${card.pdfPages[0]}-${card.number}`,
   items:card.relatedIds.map(id=>questions.get(term+id)),title:`${card.sectionTitle} · 第 ${card.number} 题`,
   origin:`${editions[card.book]} · 书页 ${card.printedPages.join('、')} · PDF ${card.pdfPages.join('、')}`};
 });
 for(const q of questions.values())if(q.source.kind!=='original'){
  const term=q.source.term;
  rows.push({term,id:q.id,items:[q],chapter:q.chapter,state:'adapted',title:methods.get(term+q.methodId),
   origin:`${term==='6a'?'六上':'六下'} · 第 ${q.chapter} 章 · ${q.id}`});
 }
 for(const row of rows){
  row.methodNames=row.items.map(q=>methods.get(row.term+q.methodId));
  row.key=normalize([row.title,row.origin,row.id,...row.methodNames,...row.items.flatMap(q=>[q.prompt,q.id]),
   ...(row.scans||[]).map(scan=>scan.search)].join(' '));
 }
 return rows;
}

function solution(q){
 return `<details><summary>答案与解法</summary><strong>${esc(q.answer)}</strong>${teacherMaterials(q)}<ol>${(q.steps||[]).map(step=>`<li>${esc(step)}</li>`).join('')}</ol></details>`;
}

export function basketBody(entry,use){
 const {question,scans}=entry;
 if(!question)return scans.map(scan=>`<canvas role="img" aria-label="原题 PDF ${scan.pdf}"></canvas>`).join('');
 return questionBody(question)+(use==='teach'?solution(question):'');
}

function pickButton(basket,id,use){
 const picked=basket[use].has(id);
 return `<button type="button" data-pick="${use}" data-key="${esc(id)}" aria-pressed="${picked}">${picked?'已加入':'加入'}${uses[use]}</button>`;
}

function details(row,basket){
 const picks=id=>`<div class="row">${Object.keys(uses).map(use=>pickButton(basket,id,use)).join('')}</div>`;
 const originals=(row.scans||[]).map((s,i)=>`<div class="bank-scan"><a href="${esc(s.image)}" target="_blank" rel="noopener">${i?'续页':'完整原页'} · PDF ${s.pdf} ↗</a>
  <canvas role="img" aria-label="${esc(row.title)} PDF ${s.pdf}"></canvas></div>`).join('');
 const items=row.items.map((q,i)=>`<article><p class="muted">${esc(row.methodNames[i])} · ${esc(q.id)}</p>${questionBody(q)}
  ${questionPublishable(q,row.term)?picks(q.id):''}${solution(q)}</article>`).join('');
 return `<div class="row"><span class="tag">${labels[row.state]}</span><small>${esc(row.origin)}</small></div>
  <h3>${esc(row.title)}</h3>${row.missingSource?`<p class="notice">${esc(row.missingSource)}</p>`:''}
  ${row.state==='scan'?'<p class="muted">备课用原图，尚未进入自动出卷。图形或题干不全时请查看完整原页。</p>':''}
  ${row.state==='accepted'?'<p class="muted">沿用已有记录，按约定通过。原书小问请对照原图。</p>':''}
  ${originals}${row.state==='scan'?picks(row.id):''}${items}<div class="row">${(row.answers||[]).map(a=>`<a target="_blank" rel="noopener" href="${esc(a.image)}">书后答案 · PDF ${a.pdf} ↗</a>`).join('')}</div>`;
}

function drawScans(root,row){
 root.querySelectorAll('canvas').forEach((canvas,index)=>{
  const scan=row.scans[index],image=new Image();
  image.onload=()=>{
   if(!canvas.isConnected)return;
   canvas.width=image.naturalWidth;
   canvas.height=scan.bottom-scan.top;
   canvas.getContext('2d').drawImage(image,0,-scan.top);
  };
  image.onerror=()=>canvas.replaceWith('无法加载预览，请打开原页。');
  image.src=scan.image;
 });
}

export function mountBank(root,rows,term,basket){
 const options=entries=>entries.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
 root.innerHTML=`<section class="card six-bank"><h2>六年级题库</h2>
  <div class="row bank-tools"><strong>选题篮</strong><button data-open="teach"></button><button data-open="practice"></button></div>
  <p class="muted">同一道题可以先讲再练。手选清单仅在本次打开档案期间保留，不写入出卷记录。原图题请核对题面。</p>
  <dialog class="bank-dialog" aria-labelledby="basket-title"><div class="row"><h2 id="basket-title"></h2><button data-close>返回题库</button></div><div class="basket-content"></div></dialog>
  <div class="row"><label>范围<select id="bank-term"><option value="">六上和六下</option><option value="6a">六上</option><option value="6b">六下</option>${options(Object.entries(editions))}</select></label>
  <label>章节<select id="bank-chapter"></select></label><label>分节<select id="bank-section"></select></label>
  <label>题目状态<select id="bank-state"><option value="">全部状态</option>${options(Object.entries(labels))}</select></label>
  <label>查找题目<input type="search" id="bank-search" placeholder="题文、题号、方法或 ID"></label></div>
  <div class="bank-body"><div><p aria-live="polite" class="bank-summary"></p><div class="bank-list" role="group" aria-label="题目列表"></div>
  <div class="row bank-pager"></div></div><section class="bank-detail" aria-label="当前题目"></section></div></section>`;
 const get=s=>root.querySelector(s),scope=get('#bank-term'),chapter=get('#bank-chapter'),section=get('#bank-section'),state=get('#bank-state'),search=get('#bank-search');
 const list=get('.bank-list'),detail=get('.bank-detail'),pager=get('.bank-pager');
 const entries=new Map(),dialog=get('.bank-dialog'),body=get('.basket-content');
 for(const row of rows){
  if(row.state==='scan')entries.set(row.id,row);
  for(const question of row.items)entries.set(question.id,{question});
 }
 function updateBasket(){
  for(const [use,title] of Object.entries(uses))get(`[data-open="${use}"]`).textContent=`${title}（${basket[use].size}）`;
  for(const button of root.querySelectorAll('[data-pick]')){
   const {key,pick}=button.dataset;
   const picked=basket[pick].has(key);
   button.setAttribute('aria-pressed',String(picked));
   button.textContent=(picked?'已加入':'加入')+uses[pick];
  }
 }
 function openBasket(use){
  get('#basket-title').textContent=uses[use];
  body.replaceChildren();
  if(!basket[use].size)body.textContent=`还没有选题。返回题库，点击「加入${uses[use]}」。`;
  for(const key of basket[use]){
   const entry=entries.get(key),article=document.createElement('article');
   article.innerHTML=`<div class="row"><b>第 ${body.childElementCount+1} 题</b>${use==='teach'?pickButton(basket,key,'practice'):''}<button data-remove="${use}" data-key="${esc(key)}">移除</button></div>${basketBody(entry,use)}`;
   body.append(article);
   if(entry.scans)drawScans(article,entry);
  }
  if(!dialog.open)dialog.showModal();
 }
 get('.six-bank').onclick=event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const {open,pick,remove,key}=button.dataset;
  if(open)openBasket(open);
  if('close' in button.dataset)dialog.close();
  if(pick){
   const selected=basket[pick];
   if(selected.has(key))selected.delete(key);else selected.add(key);
   updateBasket();
  }
  if(remove){basket[remove].delete(key);updateBasket();openBasket(remove);}
 };
 updateBasket();
 scope.value=term;
 const matchesScope=r=>!scope.value||[r.term,r.book].includes(scope.value);
 const matchesChapter=r=>!chapter.value||String(r.chapter)===chapter.value;
 let matches=[],offset=0;
 const size=12;
 function select(i){
  for(const button of list.children)button.setAttribute('aria-pressed',String(Number(button.dataset.index)===i));
  detail.innerHTML=details(matches[i],basket);
  drawScans(detail,matches[i]);
 }
 function show(){
  list.innerHTML=matches.slice(offset,offset+size).map((row,i)=>`<button type="button" data-index="${offset+i}"><small>${labels[row.state]} · ${esc(row.origin)}</small><b>${esc(row.title)}</b></button>`).join('');
  pager.innerHTML=matches.length?`${offset?'<button data-page="-1">上一组</button>':''}<small>${offset+1}–${Math.min(offset+size,matches.length)} / ${matches.length}</small>${offset+size<matches.length?'<button data-page="1">下一组</button>':''}`:'';
  if(matches.length)select(offset);else detail.textContent='没有符合条件的题目，可清空搜索或放宽筛选。';
 }
 function filter(){
  const key=normalize(search.value);
  const pool=rows.filter(r=>matchesScope(r)&&matchesChapter(r)&&(!section.value||section.value===r.sectionTitle)&&r.key.includes(key));
  for(const option of state.options){
   const n=option.value?pool.filter(r=>r.state===option.value).length:pool.length;
   option.textContent=`${labels[option.value]||'全部状态'}（${n}）`;
  }
  matches=pool.filter(r=>!state.value||state.value===r.state);
  get('.bank-summary').textContent=`共 ${matches.length} 项 · 原书 ${matches.filter(r=>r.book).length} 题 · 改编与自编 ${matches.filter(r=>!r.book).length} 条`;
  offset=0;show();
 }
 function sections(){
  const titles=new Set(rows.filter(r=>r.book&&matchesScope(r)&&matchesChapter(r)).map(r=>r.sectionTitle));
  section.innerHTML='<option value="">全部分节</option>'+options([...titles].map(t=>[t,t]));filter();
 }
 function chapters(){
  const ids=new Set(rows.filter(matchesScope).map(r=>r.chapter));
  chapter.innerHTML='<option value="">全部章节</option>'+options([...ids].sort((a,b)=>a-b).map(n=>[n,n?`第 ${n} 章`:'跨章综合卷']));sections();
 }
 scope.onchange=chapters;chapter.onchange=sections;section.onchange=state.onchange=search.oninput=filter;
 list.onclick=e=>{const b=e.target.closest('button');if(b){select(Number(b.dataset.index));if(innerWidth<760)detail.scrollIntoView();}};
 pager.onclick=e=>{if(e.target.dataset.page){offset+=size*Number(e.target.dataset.page);show();list.scrollIntoView({block:'nearest'});}};
 chapters();
}
