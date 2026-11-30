import {figure} from './flow-figures.js';
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeImage=s=>typeof s==='string'&&(/^(?:data:image\/(?:png|svg\+xml|webp);base64,|\/(?:sources|book-pages)\/)/.test(s));
const shortTerm=t=>({'6a':'六上','6b':'六下','7a':'七上','7b':'七下'}[t]||t);
export const source=q=>{
 const s=q.source,book=`${shortTerm(s.term)}${s.book==='normal'?'普通版':'增强版'}`;
 if(s.kind==='adapted'&&(!s.pdf||s.referenceOnly))return `方法配套改编${s.pdf?` · 方法参考：${book} PDF ${s.pdf}（非该页原题）`:' · 独立编制，无原题页码'}`;
 const pages=s.pdfPages||q.sourcePages;
 return `${book} · PDF ${Array.isArray(pages)&&pages.length>1?pages.join('、'):s.pdf} · 书页 ${s.page} · 第 ${s.number} 题${s.subquestion?' · 小问 '+s.subquestion:''}${s.kind==='adapted'?'的方法配套改编':''}`;
};
export function sourcePageImages(q){
 if(q.source?.kind!=='original'||!safeImage(q.source.image))return [];
 if(/^\/book-pages\/7[ab]-(?:normal|enhanced)-\d+\.webp$/.test(q.source.image)&&Array.isArray(q.sourcePages)){
  return [...new Set(q.sourcePages.filter(Number.isInteger))].map(pdf=>({pdf,image:q.source.image.replace(/-\d+\.webp$/,`-${pdf}.webp`)}));
 }
 return [{pdf:q.source.pdf,image:q.source.image}];
}
export function questionBody(q){return `<p class="prompt">${esc(q.prompt)}</p>${q.table?`<table><thead><tr>${q.table.headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${q.table.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`:''}${safeImage(q.diagram)?`<img class="diagram" src="${esc(q.diagram)}" alt="题目图形">`:''}${q.figure?figure(q.figure):''}`;}
export const loadEntries=()=>{try{return JSON.parse(localStorage.getItem('momo-flow-entries')||'[]');}catch{return [];}};
export function remember(e){localStorage.setItem('momo-flow-entries',JSON.stringify([e,...loadEntries().filter(x=>x.id!==e.id)]));localStorage.setItem('momo-flow-active',e.id);}
export const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
