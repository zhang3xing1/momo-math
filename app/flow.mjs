import {loadFlowContent} from './flow-content.mjs';
import {inventoryPageView} from './public/flow-inventory-status.js';
import {freezeQuestion} from './flow-snapshot.mjs';
import {visibleTerm,CURRENT_ROUTE,isBaselineQuestion} from './public/flow-contract.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
const compressCatalog=promisify(gzip);
const compressedCatalogs=new Map();
import {resolveScope,selectionPreview,normalizeQuotaOptions,quotaPreview,independentQuestionKeys,profileQuestionKeys} from './public/flow-selection.js';
// Catalog navigation may use the same content-addressed student image that is
// embedded in the canonical record. Saved papers keep their original snapshot.
function catalogPayload(term,bank,linked){
 const payload={version:content.version,...bank};
 if(!linked)return payload;
 const mimeExt={'image/jpeg':'.jpg','image/png':'.png','image/svg+xml':'.svg','image/webp':'.webp','image/gif':'.gif'};
 payload.questions=bank.questions.map(question=>{
  if(question.baselineSourceRecord||['6a','6b'].includes(term)||typeof question.diagram!=='string'||!question.diagram.startsWith('data:')||isBaselineQuestion(question,term))return question;
  const [header,body]=question.diagram.split(',',2),ext=mimeExt[header.slice(5,-7)];
  if(!ext||!body)return question;
  const name=crypto.createHash('sha256').update(Buffer.from(body,'base64')).digest('hex')+ext;
  return fs.existsSync(new URL('./public/assets/'+name,import.meta.url))?{...question,diagram:'/assets/'+name}:question;
 });
 return payload;
}
export const content=loadFlowContent();
const inventory=JSON.parse(fs.readFileSync(new URL('./flow-inventory.json',import.meta.url),'utf8'));
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const copy=v=>structuredClone(v);
const scope=(term,year)=>`${year}:${term}`;
const labels={check:'学完检查',retest:'补测',review:'复习'};
function termFor(term){if(typeof term!=='string'||!Object.hasOwn(content.terms,term))throw fail('请选择有效册别。');return content.terms[term];}
function openTerm(term){const t=termFor(term);if(!visibleTerm(term,t))throw fail('该册教学与出题暂不开放。',409);return t;}
function yearFor(year){if(typeof year!=='string'||!/^20\d{2}$/.test(year))throw fail('学年请填四位年份，如2026。');return year;}
export function normalizeOptions(input){
 if(input&&Object.hasOwn(input,'quotaRows'))return normalizeQuotaOptions(content.terms,input);
 const t=openTerm(input.term);yearFor(input.year);
 if(!Object.hasOwn(labels,input.purpose))throw fail('请选择学完检查、补测或复习。');
 if(![6,8,10,12].includes(input.count))throw fail('题量请选择6、8、10或12。');
 if(![1,2,3,4].includes(input.maxLevel))throw fail('难度范围无效。');
 if(input.checkStage!==undefined&&!['immediate','delayed','any'].includes(input.checkStage))throw fail('检查阶段无效。');
 if(!Array.isArray(input.methodIds)||input.methodIds.some(id=>!t.methods.some(m=>m.id===id)))throw fail('方法列表无效。');
 if(input.chapterIds!==undefined&&!Array.isArray(input.chapterIds))throw fail('章节范围无效。');
 const options={term:input.term,year:input.year,purpose:input.purpose,count:input.count,maxLevel:input.maxLevel,methodIds:t.methods.map(m=>m.id).filter(id=>input.methodIds.includes(id)),selectionMode:input.selectionMode||'methods',chapterIds:[...new Set(input.chapterIds||[])],taughtOnly:input.taughtOnly!==false};
 if(input.checkStage!==undefined)options.checkStage=input.checkStage;

 resolveScope(t,options,[]);return options;
}
function buildQuotaPaper(input,profile){
 const preview=quotaPreview(content.terms,input,profile),options=preview.options;
 if(!preview.canGenerate)throw fail(preview.blockers.join(' '),409);
 const selected=preview.selected.map(q=>freezeQuestion(q,content.terms));
 if(options.order==='shuffle')for(let i=selected.length-1;i>0;i--){const j=crypto.randomInt(i+1);[selected[i],selected[j]]=[selected[j],selected[i]];}
 else selected.sort((a,b)=>a.level-b.level||a.quotaRowIndex-b.quotaRowIndex||a.id.localeCompare(b.id));
 const coverage=preview.rows.flatMap(row=>row.methods.map(m=>({...m,term:row.term,quotaRowIndex:row.index,count:selected.filter(q=>q.quotaRowIndex===row.index&&q.methodId===m.id).length,available:row.eligible.filter(q=>q.methodId===m.id).length})));
 const warnings=preview.rows.flatMap(r=>r.warnings.map(w=>`第${r.index+1}行：${w}`));
 if(coverage.some(m=>!m.count))warnings.push(`有${coverage.filter(m=>!m.count).length}个所选方法本卷未抽到题；组内已尽量覆盖不同方法。`);
 if(preview.rows.some(r=>r.methodIds.some(id=>!(profile.taught?.[scope(r.term,options.year)]||[]).includes(id))))warnings.push('本次包含尚未标记已讲完的方法；必要的先修校验仍已执行。');
 if(selected.some(q=>q.source.kind==='adapted'))warnings.push('含明确标注来源的配套改编练习。');
 return {id:'F-'+crypto.randomBytes(8).toString('hex'),createdAt:new Date().toISOString(),contentVersion:content.version,snapshotVersion:2,studentPresentationVersion:2,rulesVersion:'mixed-quota-5',options,scopeTitle:preview.title,purposeTitle:labels[options.purpose],items:selected,coverage,warnings,quotaSummary:preview.rows.map(({index,term,chapterIds,version,count,allocated,methodIds})=>({index,term,chapterIds,version,count,allocated,methodIds}))};
}
export function buildPaper(input,profile){
 if(input&&Object.hasOwn(input,'quotaRows'))return buildQuotaPaper(input,profile);
 const options=normalizeOptions(input),t=termFor(options.term),taught=profile.taught[scope(options.term,options.year)]||[];
 const preview=selectionPreview(t,options,profile,content.terms),{ids,targets}=preview;
 if(preview.blockers.length)throw fail(preview.blockers.join(' '),409);
 const eligible=preview.eligible;
 if(!eligible.length)throw fail(options.purpose==='review'?'所选方法或难度下没有已核验题目。':'所选方法或难度下没有新题（或尚无核验题）。可改选复习、提高难度范围或换一组方法。',409);
 const buckets=new Map(targets.map(m=>[m.id,eligible.filter(q=>q.methodId===m.id).sort((a,b)=>
   (options.purpose==='review'?0:Number(a.role!=='practice')-Number(b.role!=='practice'))||a.level-b.level||a.id.localeCompare(b.id))]));
 const selected=[],counts=new Map(),keys=new Set(),identities=profileQuestionKeys(content.terms,profile);
 while(selected.length<options.count){
  const candidates=targets.map(m=>({m,q:buckets.get(m.id).find(q=>!keys.has(identities.get(q.id)))})).filter(x=>x.q);
  if(!candidates.length)break;
  candidates.sort((a,b)=>(counts.get(a.m.id)||0)-(counts.get(b.m.id)||0)||
   (options.purpose==='review'?0:Number(a.q.role!=='practice')-Number(b.q.role!=='practice'))||a.q.level-b.q.level||a.m.routePosition-b.m.routePosition);
  const {q,m}=candidates[0];selected.push(freezeQuestion(q,content.terms));keys.add(identities.get(q.id));counts.set(m.id,(counts.get(m.id)||0)+1);
 }
 selected.sort((a,b)=>a.level-b.level||targets.findIndex(m=>m.id===a.methodId)-targets.findIndex(m=>m.id===b.methodId));
 const warnings=[];
 if(selected.length<options.count)throw fail(`库存不足：计划${options.count}题，去重后仅${selected.length}题。不会生成短卷或跨方法补题。`,409);
 const coverage=targets.map(m=>({id:m.id,title:m.title,count:counts.get(m.id)||0,available:eligible.filter(q=>q.methodId===m.id).length}));
 if(coverage.some(m=>!m.count))warnings.push(`有${coverage.filter(m=>!m.count).length}个所选方法未抽到题，请查看方法覆盖。`);
 if(ids.some(id=>!taught.includes(id)))warnings.push('当前范围包含尚未标记已讲完的方法，已按本次选择的范围出题。');
 if(selected.some(q=>q.source.kind==='adapted'))warnings.push('含按原题方法改编的配套练习，来源已单独标注。');
 return {id:'F-'+crypto.randomBytes(8).toString('hex'),createdAt:new Date().toISOString(),contentVersion:content.version,snapshotVersion:2,studentPresentationVersion:2,rulesVersion:'method-scope-4',options:{...options,resolvedMethodIds:ids},scopeTitle:preview.title,purposeTitle:labels[options.purpose],items:selected,coverage,warnings};
}
export function studentView(p){
 const source=q=>{
  const safe=Object.fromEntries(['book','term','page','pdf','number','kind','referenceOnly','subquestion','part'].filter(k=>['string','number','boolean'].includes(typeof q.source?.[k])).map(k=>[k,q.source[k]]));
  if(q.source?.kind==='original'&&Array.isArray(q.sourcePages)&&q.sourcePages.length>1)safe.pdfPages=q.sourcePages.filter(Number.isInteger);
  return safe;
 };
 const diagrams=new Set(['spinner','semicut','ringcut','ringarea','squaresectors']);
 const safeMaterial=q=>p.studentPresentationVersion===2?({
  ...(Array.isArray(q.options)&&q.options.length&&q.options.every(option=>typeof option==='string'&&option.trim())?{options:[...q.options]}:{}),
  ...(typeof q.studentContext==='string'&&q.studentContext.trim()?{studentContext:q.studentContext}:{}),
  ...(['drawing','proof'].includes(q.studentWorkspace)?{studentWorkspace:q.studentWorkspace}:{})
 }):{};
 return {id:p.id,createdAt:p.createdAt,count:p.items.length,term:p.options.term,scopeTitle:'数学学习检查',items:p.items.map(q=>({id:q.id,prompt:q.prompt,source:source(q),...safeMaterial(q),diagram:typeof q.diagram==='string'&&/^(?:data:image\/(?:png|webp|svg\+xml|jpeg|gif);base64,|\/sources\/)/.test(q.diagram)?q.diagram:null,figure:diagrams.has(q.figure)?q.figure:null,table:q.table?{headers:q.table.headers.map(String),rows:q.table.rows.map(r=>r.map(String))}:null}))};
}
export function strategy(profile,term,year){
 yearFor(year);
 const terms=term==='all'?Object.keys(content.terms):[term];terms.forEach(termFor);
 const belongs=(q,p)=>terms.includes(q.source?.term||p.options.term);
 const papers=profile.papers.filter(p=>p.options.year===year&&p.items.some(q=>belongs(q,p))),records=[];
 for(const p of papers)for(const q of p.items){if(belongs(q,p)){const result=profile.results?.[p.id]?.entries?.[q.id];records.push({q,paper:p.id,term:q.source?.term||p.options.term,result});}}
 const identities=profileQuestionKeys(content.terms,profile);
 const independent=r=>identities.get(r.q.id)||r.q.sourceKey;
 const totals=rows=>{const marked=rows.filter(r=>r.result?.status);return {total:rows.length,recorded:marked.length,unrecorded:rows.length-marked.length,correct:marked.filter(r=>r.result.status==='correct').length,partial:marked.filter(r=>r.result.status==='partial').length,wrong:marked.filter(r=>r.result.status==='wrong').length,distinctQuestions:new Set(marked.map(independent)).size};};
 const savedMethods=term=>[...new Map([...content.terms[term].methods,...records.filter(r=>r.term===term).map(r=>r.q.methodSnapshot||{id:r.q.methodId,title:r.q.methodTitle||r.q.methodId,chapter:r.q.chapter})].map(m=>[m.id,m])).values()];
 const methods=terms.flatMap(term=>savedMethods(term).filter(m=>records.some(r=>r.term===term&&(r.q.methodIds||[r.q.methodId]).includes(m.id))).map(m=>{
  const rows=records.filter(r=>r.term===term&&(r.q.methodIds||[r.q.methodId]).includes(m.id)),marked=rows.filter(r=>r.result?.status),unique=new Map();
  for(const r of marked)unique.set(independent(r),r);
  const concerns=[...unique.values()].filter(r=>r.result.status!=='correct'&&r.q.methodId===m.id),evidence=concerns.filter(r=>r.result.evidence?.trim());
  const teachingDiscussion=evidence.length>=2;
  return {id:m.id,title:m.title,term,chapter:m.chapter,...totals(rows),teachingDiscussion,
   evidence:evidence.map(r=>({paperId:r.paper,questionId:r.q.id,text:r.result.evidence})),
   suggestion:!marked.length?'尚未录入，暂不调整策略。':teachingDiscussion?'至少两道不同题有具体错因记录：先讨论是否同一思考步骤反复受阻，再决定是否补讲本方法。':concerns.length?'先选本方法的新练习复核；记录卡住步骤，暂不据单题补教。':'安排隔次复习或近迁移练习；本次结果不自动等于掌握。'};
 }));
 const chapters=terms.flatMap(term=>content.terms[term].chapters.map(c=>({id:c.id,title:c.title,term,...totals(records.filter(r=>r.term===term&&(r.q.methodSnapshot?.chapter??r.q.chapter??content.terms[term].methods.find(m=>m.id===r.q.methodId)?.chapter)===c.id))})));
 return {term,year,papers:papers.length,...totals(records),methods,chapters,
  note:'先整理纸卷结果，再讨论出题策略。未录入不算错；综合题的总结果不能定位到每个关联方法；重复题不增加独立题目的证据数量。',delivery:'结果保存在本服务器；尚未配置 Grok 教学评估自动投递。'};
}
export function createFlow({dataDir,body,json}){
 const file=id=>{if(!/^FLOW-[a-f0-9]{16}$/.test(id))throw fail('学习档案不存在。',404);return path.join(dataDir,id+'.json');};
 const read=id=>{try{return JSON.parse(fs.readFileSync(file(id),'utf8'));}catch(e){if(e.code==='ENOENT')throw fail('学习档案不存在。',404);throw e;}};
 const save=p=>{const dest=file(p.id),tmp=dest+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(p),{mode:0o600});fs.renameSync(tmp,dest);};
 const auth=(req,p)=>{const a=Buffer.from((req.headers.authorization||'').replace(/^Bearer /,'')),b=Buffer.from(p.key);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))throw fail('需要该学习档案的教师入口。',401);};
 const view=p=>{const {key,...rest}=p;return rest;};
 return async(req,res,url)=>{
  const pathname=url.pathname;if(!pathname.startsWith('/api/flow/'))return false;
  if(pathname==='/api/flow/terms'&&req.method==='GET'){json(res,200,{terms:Object.values(content.terms).filter(t=>visibleTerm(t.id,t)).map(({id,title})=>({id,title})),route:(content.teachingRoute??CURRENT_ROUTE).map(r=>({...r,title:content.terms[r.term]?.chapters.find(c=>c.id===r.chapter)?.title||''})),deferredTerms:['9a','9b']});return true;}
  if(pathname==='/api/flow/catalog'&&req.method==='GET'){
   const term=url.searchParams.get('term')||'6a',bank=openTerm(term),linked=url.searchParams.get('assets')==='linked',cacheKey=term+':'+linked;
   res.setHeader('Vary','Accept-Encoding');
   if(/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'')){
    if(!compressedCatalogs.has(cacheKey)){
     const pending=compressCatalog(JSON.stringify(catalogPayload(term,bank,linked)),{level:2});
     compressedCatalogs.set(cacheKey,pending);pending.catch(()=>compressedCatalogs.delete(cacheKey));
    }
    const data=await compressedCatalogs.get(cacheKey);
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Encoding':'gzip','Content-Length':data.length});res.end(data);
   }else json(res,200,catalogPayload(term,bank,linked));
   return true;
  }
  if(pathname==='/api/flow/inventory'&&req.method==='GET'){
   const book=url.searchParams.get('book'),page=Number(url.searchParams.get('page'));
   if(book&&page){const p=inventory.pages.find(p=>p.book===book&&p.pdf===page);if(!p)throw fail('该页不在习题范围。',404);json(res,200,inventoryPageView(p,content.terms));}
   else json(res,200,{version:inventory.version,status:inventory.status,books:inventory.books,pages:inventory.pages.map(({text,candidates,...p})=>({...p,candidateCount:candidates.length}))});return true;
  }
  if(pathname==='/api/flow/profiles'&&req.method==='POST'){
   const input=await body(req);if(typeof input.name!=='string'||!input.name.trim()||input.name.length>40)throw fail('请填写40字以内的档案称呼。');
   const p={id:'FLOW-'+crypto.randomBytes(8).toString('hex'),key:crypto.randomBytes(24).toString('hex'),name:input.name.trim(),revision:1,createdAt:new Date().toISOString(),taught:{},papers:[],results:{},requests:{},imports:[],templates:[]};save(p);json(res,201,{id:p.id,key:p.key,profile:view(p)});return true;
  }
  const match=pathname.match(/^\/api\/flow\/profiles\/(FLOW-[a-f0-9]{16})(?:\/(taught|exposures|papers|results|strategy|export|import|preview|templates)(?:\/([FT]-[a-f0-9]{16})(?:\/(student))?)?)?$/);
  if(!match)throw fail('没有找到此接口。',404);
  const [,id,action,paperId,output]=match;
  // Read only after awaiting the body: the remaining transaction is synchronous and atomic in this process.
  const input=['POST','PATCH'].includes(req.method)?await body(req):null,p=read(id);auth(req,p);
  if((output&&action!=='papers')||(paperId&&!(action==='templates'?paperId.startsWith('T-'):['papers','results'].includes(action)&&paperId.startsWith('F-'))))throw fail('没有找到此接口。',404);
  if(!action&&req.method==='GET'){json(res,200,view(p));return true;}
  if(!action&&req.method==='DELETE'){fs.unlinkSync(file(id));json(res,200,{deleted:true});return true;}
  if(action==='preview'&&!paperId&&req.method==='POST'){
   const options=normalizeOptions(input);json(res,200,options.quotaRows?quotaPreview(content.terms,options,p):selectionPreview(termFor(options.term),options,p,content.terms));return true;
  }
  if(action==='templates'){
   const templates=p.templates||[];
   if(req.method==='GET'&&!paperId){json(res,200,templates);return true;}
   if(req.method==='POST'&&!paperId||req.method==='PATCH'&&paperId){
    if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80)throw fail('方案名称请填1至80字。');
    if(!input.options?.quotaRows)throw fail('方案需包含配额条件。');
    const options=normalizeOptions(input.options),prior=templates.find(t=>t.id===paperId),now=new Date().toISOString();
    if(paperId&&!prior)throw fail('配卷方案不存在。',404);
    if(prior&&input.revision!==prior.revision)throw fail('配卷方案已更新，请重新载入后修改。',409);
    if(!prior&&templates.length>=100)throw fail('最多保存100个配卷方案，请先删除不再需要的方案。',409);
    const template={id:prior?.id||'T-'+crypto.randomBytes(8).toString('hex'),name:input.name.trim(),options,revision:(prior?.revision||0)+1,createdAt:prior?.createdAt||now,updatedAt:now};
    p.templates=prior?templates.map(t=>t.id===prior.id?template:t):[...templates,template];p.revision++;save(p);json(res,prior?200:201,template);return true;
   }
   if(req.method==='DELETE'&&paperId){
    if(!templates.some(t=>t.id===paperId))throw fail('配卷方案不存在。',404);
    p.templates=templates.filter(t=>t.id!==paperId);p.revision++;save(p);json(res,200,{deleted:true});return true;
   }
  }
  if(action==='taught'&&req.method==='PATCH'){
   const t=openTerm(input.term);yearFor(input.year);if(!t.methods.some(m=>m.id===input.methodId)||typeof input.taught!=='boolean')throw fail('方法标记无效。');
   if(input.revision!==p.revision)throw fail('档案已被其他页面更新，请刷新后重试。',409);
   const k=scope(input.term,input.year),ids=new Set(p.taught[k]||[]);if(input.taught)ids.add(input.methodId);else ids.delete(input.methodId);p.taught[k]=[...ids];const m=t.methods.find(m=>m.id===input.methodId);p.taughtRevisions||={};p.taughtRevisions[k]||={};if(input.taught)p.taughtRevisions[k][m.id]=m.methodRevision??m.revision??1;else delete p.taughtRevisions[k][m.id];p.revision++;save(p);json(res,200,view(p));return true;
  }
  if(action==='exposures'&&req.method==='POST'){
   const t=openTerm(input.term);yearFor(input.year);
   const q=t.questions.find(q=>q.id===input.questionId);
   if(!q||!['question','solution','source-page','outside'].includes(input.kind))throw fail('题目接触记录无效。');
   if(input.kind==='source-page'&&(q.source.kind!=='original'||!Number.isInteger(q.source.pdf)))throw fail('配套改编没有可登记为原题的整张来源页。');
   const displayedPage=input.pdfPage??q.source.pdf;
   if(input.kind==='source-page'&&(!Number.isInteger(displayedPage)||!(q.sourcePages||[q.source.pdf]).includes(displayedPage)))throw fail('展示页必须属于本题已核验的来源页。');
   if(input.revision!==p.revision)throw fail('档案已更新，请刷新后重试。',409);
   const members=input.kind==='source-page'?t.questions.filter(x=>x.source.kind==='original'&&x.source.book===q.source.book&&(x.sourcePages||[x.source.pdf]).includes(displayedPage)):[q];
   const bank=Object.values(content.terms).flatMap(term=>term.questions);
   const identities=independentQuestionKeys(bank);
   const families=new Set(members.map(member=>identities.get(member.id)));
   const keys=new Set();
   for(const member of bank)if(families.has(identities.get(member.id))){
    keys.add(member.sourceKey);
    if(member.exposureGroup)keys.add('group:'+member.exposureGroup);
   }
   if(input.kind==='source-page')keys.add(`page:${input.term}-${q.source.book}:${displayedPage}`);
   p.exposures||=[];
   for(const sourceKey of keys)if(sourceKey&&!p.exposures.some(x=>x.sourceKey===sourceKey))p.exposures.push({sourceKey,term:input.term,year:input.year,kind:input.kind,at:new Date().toISOString()});
   for(const member of members){
    const record=p.exposures.find(event=>event.sourceKey===member.sourceKey);
    if(record&&!record.question){
     const fields=['id','stableId','sourceKey','familyId','sourceIdentity','exposureGroup','parentId','parentQuestionKey','sourceQuestionId','sourceAliases','confirmedSameSourceGroups','aliases','sameAs','duplicateOf','canonicalId','originId','crossPageOf','adaptedFrom','adaptation','relations'];
     record.question=Object.fromEntries(fields.filter(field=>member[field]!=null).map(field=>[field,member[field]]));
    }
   }
   p.revision++;save(p);json(res,200,view(p));return true;
  }
  if(action==='papers'&&!paperId&&req.method==='POST'){
   if(typeof input.requestId!=='string'||!/^[\w-]{1,80}$/.test(input.requestId))throw fail('组卷请求编号无效。');
   const fingerprint=JSON.stringify(normalizeOptions(input));const prev=Object.hasOwn(p.requests,input.requestId)?p.requests[input.requestId]:null;
   if(prev){
    let compatible=prev.fingerprint===fingerprint;
    // Prior quota requests had no checkStage field. An unchanged retry of that
    // request must still return its saved snapshot, not rebuild or reject it.
    if(!compatible&&input.checkStage===undefined&&Object.hasOwn(input,'quotaRows')){
     const old=JSON.parse(prev.fingerprint),current=JSON.parse(fingerprint);
     if(!Object.hasOwn(old,'checkStage')){delete current.checkStage;compatible=JSON.stringify(old)===JSON.stringify(current);}
    }
    if(!compatible)throw fail('同一组卷请求已使用其他选项，请重新组卷。',409);
    json(res,200,p.papers.find(x=>x.id===prev.id));return true;
   }
   if(p.papers.length>=500)throw fail('本档案已保存500份试卷，请导出后另建档案。',409);
   const paper=buildPaper(input,p);p.papers.push(paper);p.requests={...p.requests,[input.requestId]:{id:paper.id,fingerprint}};p.revision++;save(p);json(res,201,paper);return true;
  }
  if(action==='papers'&&paperId&&req.method==='GET'){
   const paper=p.papers.find(x=>x.id===paperId);if(!paper)throw fail('试卷不存在。',404);json(res,200,output?studentView(paper):paper);return true;
  }
  if(action==='results'&&paperId&&req.method==='PATCH'){
   const paper=p.papers.find(x=>x.id===paperId);if(!paper)throw fail('试卷不存在。',404);
   const prior=p.results[paperId]||{revision:0,entries:{},history:[]};
   if(prior.revision!==input.revision)throw fail('此卷结果已更新，请刷新后核对再保存。',409);
   if(!input.entries||typeof input.entries!=='object'||Array.isArray(input.entries))throw fail('结果格式无效。');
   const entries={...prior.entries};
   for(const [qid,r] of Object.entries(input.entries)){
    if(!paper.items.some(q=>q.id===qid)||!r||!['','correct','partial','wrong'].includes(r.status)||typeof r.evidence!=='string'||r.evidence.length>500)throw fail('请使用对、部分对、错或未录入，错因限500字。');
    const observation={};
    for(const field of ['methodSelection','execution','explanation'])if(r[field]!==undefined){if(!['unobserved','independent','prompted','unable'].includes(r[field]))throw fail('方法观察记录无效。');observation[field]=r[field];}
    if(r.support!==undefined){if(!['none','question','hint','steps','answer'].includes(r.support))throw fail('提示程度无效。');observation.support=r.support;}
    if(r.status)entries[qid]={status:r.status,evidence:r.evidence.trim(),...observation};else delete entries[qid];
   }
   if(prior.history.length>=100)throw fail('该卷修改记录已达100次，请导出归档。',409);
   const result={revision:prior.revision+1,entries,history:[...prior.history,{at:new Date().toISOString(),before:prior.entries,after:entries}]};p.results[paperId]=result;p.revision++;save(p);json(res,200,result);return true;
  }
  if(action==='import'&&req.method==='POST'){
   yearFor(input.year);if(typeof input.code!=='string'||!/^[A-Z2-9]{6}$/.test(input.code)||typeof input.key!=='string'||!input.key)throw fail('旧课堂入口无效。');
   let room;try{room=JSON.parse(fs.readFileSync(path.join(dataDir,input.code+'.json'),'utf8'));}catch{throw fail('旧课堂不存在。',404);}
   const a=Buffer.from(input.key),b=Buffer.from(room.teacherKey||'');if(!b.length||a.length!==b.length||!crypto.timingSafeEqual(a,b))throw fail('需要旧课堂教师身份。',401);
   const term=room.curriculumId||'6b',t=termFor(term),sourceKeys=[];
   for(const paper of room.assessments||[])for(const q of paper.items){const matching=t.questions.find(x=>x.id===q.id||x.id===q.appQuestionId||x.source.book===q.source?.book&&x.source.pdf===q.source?.pdf&&String(x.source.number)===String(q.source?.number));if(matching)sourceKeys.push(matching.sourceKey);}
   const record={code:input.code,year:input.year,term,sourceKeys:[...new Set(sourceKeys)],at:new Date().toISOString(),paperCount:(room.assessments||[]).length};p.imports=p.imports.filter(x=>!(x.code===input.code&&x.year===input.year));p.imports.push(record);p.revision++;save(p);json(res,200,record);return true;
  }
  if(action==='strategy'&&req.method==='GET'){json(res,200,strategy(p,url.searchParams.get('term'),url.searchParams.get('year')));return true;}
  if(action==='export'&&req.method==='GET'){const {requests,...safe}=view(p);json(res,200,{format:'momo-three-step-1',exportedAt:new Date().toISOString(),...safe});return true;}
  throw fail('不支持此操作。历史试卷保持原样。',405);
 };
}
