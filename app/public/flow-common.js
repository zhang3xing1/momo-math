import {figure} from './flow-figures.js';
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const frozenImage=s=>typeof s==='string'&&/^\/assets\/[a-f0-9]{64}\.(?:png|jpg|jpeg|gif|webp|svg)$/.test(s);
export const safeImage=s=>typeof s==='string'&&(frozenImage(s)||/^data:image\/(?:png|svg\+xml|webp|jpeg|gif);base64,/.test(s)||(/^\/(?:sources|book-pages|diagrams)\//.test(s)&&!/[\\?#%]/.test(s)&&!s.split('/').some(part=>part==='..'||part==='.')));
const shortTerm=t=>({'6a':'六上','6b':'六下','7a':'七上','7b':'七下','8a':'八上','8b':'八下'}[t]||t);
export const isAdapted=q=>['adapted','authored'].includes(q?.source?.kind)||q?.source?.book==='adapted';
export const source=q=>{
 const s=q.source||{},edition={normal:'普通版',enhanced:'增强版'}[s.book];
 const book=[shortTerm(s.term),edition].filter(Boolean).join('');
 if(isAdapted(q))return '方法配套改编'+(s.pdf&&edition?` · 方法参考：${book} PDF ${s.pdf}`:'');
 const pages=s.pdfPages||q.sourcePages,part=s.subquestion||s.part;
 return [book, s.pdf && `PDF ${Array.isArray(pages)&&pages.length>1?pages.join('、'):s.pdf}`,s.page && `书页 ${s.page}`,s.number && `第 ${s.number} 题`,part && `小问 ${part}`].filter(Boolean).join(' · ');
};
export function sourcePageImages(q){
 if(q.source?.kind!=='original'||!safeImage(q.source.image))return [];
 if(Array.isArray(q.source.pageImages)){
  const pages=q.source.pageImages.filter(p=>Number.isInteger(p?.pdf)&&p.pdf>0&&frozenImage(p.image));
  if(pages.length)return pages.map(({pdf,image})=>({pdf,image}));
 }
 if(/^\/book-pages\/(?:6a|7[ab])-(?:normal|enhanced)-\d+\.webp$/.test(q.source.image)&&Array.isArray(q.sourcePages)){
  return [...new Set(q.sourcePages.filter(Number.isInteger))].map(pdf=>({pdf,image:q.source.image.replace(/-\d+\.webp$/,`-${pdf}.webp`)}));
 }
 return [{pdf:q.source.pdf,image:q.source.image}];
}
function renderTable(headers,rows){
 if(!Array.isArray(headers)||!Array.isArray(rows)||!rows.every(Array.isArray))return '';
 return `<table><thead><tr>${headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
export function teacherMaterials(q){
 const diagram=safeImage(q.teacherDiagram)?`<figure><figcaption>教师完成图</figcaption><img class="diagram" alt="教师完成图" src="${esc(q.teacherDiagram)}"></figure>`:'';
 const table=renderTable(q.teacherTable?.headers??q.teacherTable?.columns,q.teacherTable?.rows);
 return diagram+(table?`<section aria-label="教师完成表"><b>教师完成表</b>${table}</section>`:'');
}
export function questionBody(q){
 const context=typeof q.studentContext==='string'&&q.studentContext.trim()?`<p class="question-context"><b>前问题面</b><br>${esc(q.studentContext)}</p>`:'';
 const options=Array.isArray(q.options)?q.options.filter(option=>typeof option==='string'&&option.trim()&&!q.prompt.includes(option)):[];
 const choices=options.length?`<ul class="question-options">${options.map(option=>`<li>${esc(option)}</li>`).join('')}</ul>`:'';
 return `<p class="prompt">${esc(q.prompt)}</p>${context}${choices}${renderTable(q.table?.headers,q.table?.rows)}${safeImage(q.diagram)?`<img class="diagram" src="${esc(q.diagram)}" alt="题目图形">`:''}${q.figure?figure(q.figure):''}`;
}
export const loadEntries=()=>{try{return JSON.parse(localStorage.getItem('momo-flow-entries')||'[]');}catch{return [];}};
export function remember(e){localStorage.setItem('momo-flow-entries',JSON.stringify([e,...loadEntries().filter(x=>x.id!==e.id)]));localStorage.setItem('momo-flow-active',e.id);}
export const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
