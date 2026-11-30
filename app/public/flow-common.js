import {figure} from './flow-figures.js';
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeImage=s=>typeof s==='string'&&(/^(?:data:image\/(?:png|svg\+xml|webp);base64,|\/(?:sources|book-pages)\/)/.test(s));
export const source=q=>q.source.referenceOnly?`方法配套改编 · 方法参考：${q.source.term==='6a'?'六上':'六下'}${q.source.book==='normal'?'普通版':'增强版'} PDF ${q.source.pdf}（非该页原题）`:`${q.source.term==='6a'?'六上':'六下'}${q.source.book==='normal'?'普通版':'增强版'} · PDF ${q.source.pdf} · 书页 ${q.source.page} · 第 ${q.source.number} 题${q.source.kind==='adapted'?'的方法配套改编':''}`;
export function questionBody(q){return `<p class="prompt">${esc(q.prompt)}</p>${q.table?`<table><thead><tr>${q.table.headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${q.table.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`:''}${safeImage(q.diagram)?`<img class="diagram" src="${esc(q.diagram)}" alt="题目图形">`:''}${q.figure?figure(q.figure):''}`;}
export const loadEntries=()=>{try{return JSON.parse(localStorage.getItem('momo-flow-entries')||'[]');}catch{return [];}};
export function remember(e){localStorage.setItem('momo-flow-entries',JSON.stringify([e,...loadEntries().filter(x=>x.id!==e.id)]));localStorage.setItem('momo-flow-active',e.id);}
export const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
