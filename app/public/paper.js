import {esc,questionBody,source,loadEntries} from './flow-common.js';
import {termLabel} from './flow-selection.js';
document.querySelector('#print').onclick=()=>window.print();
const params=new URLSearchParams(location.search),entry=loadEntries().find(e=>e.id===params.get('profile'));
try{
 if(!entry)throw Error('请先从本浏览器的教师档案打开这份纸卷。');
 const response=await fetch(`/api/flow/profiles/${encodeURIComponent(entry.id)}/papers/${encodeURIComponent(params.get('paper'))}/student`,{headers:{Authorization:`Bearer ${entry.key}`}});
 const paper=await response.json();if(!response.ok)throw Error(paper.error);
 document.title=`数学纸卷 ${paper.id}`;
 document.querySelector('#paper').innerHTML=`<h1>数学学习检查</h1><p>${termLabel(paper.term)} · ${esc(paper.scopeTitle||'历史纸卷')}</p><p class="muted">卷号 ${esc(paper.id)} · 共 ${paper.count} 题</p><p>姓名：____________　日期：____________</p><p>在纸上独立完成，保留算式、图示与思考过程。不会的题可以写下卡住的步骤。</p>${paper.items.map((q,i)=>`<article class="question"><h2>第 ${i+1} 题</h2><div class="source">${esc(source(q))}</div>${questionBody(q)}<div class="space ${['drawing','proof'].includes(q.studentWorkspace)?q.studentWorkspace:''}" aria-label="纸上作答区"></div></article>`).join('')}`;
}catch(e){document.querySelector('#paper').textContent=e.message;document.querySelector('#print').disabled=true;}
