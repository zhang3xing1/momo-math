import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {content,buildPaper,studentView,normalizeOptions,strategy} from '../flow.mjs';
import {createApp} from '../server.mjs';
import {quotaPreview,selectionPreview,missingPrerequisites,exposureHistory,questionSeen} from '../public/flow-selection.js';
import {source,sourcePageImages} from '../public/flow-common.js';

const state=()=>({taught:Object.fromEntries(Object.entries(content.terms).map(([term,t])=>['2026:'+term,t.methods.map(m=>m.id)])),papers:[],results:{},imports:[]});
const options=(term='7a',methodIds=['10-01'],count=1)=>({year:'2026',purpose:'check',maxLevel:4,repeatPolicy:'new-only',checkStage:'immediate',quotaRows:[{term,chapterIds:[Number(methodIds[0].split('-')[0])],methodIds,version:'mixed',count}]});

test('grade-seven release preserves inherited question objects and fixed route, with no source-review inflation',()=>{
 const baseline=JSON.parse(fs.readFileSync(new URL('./fixtures/pre-grade7-flow-content.json',import.meta.url)));
 assert.deepEqual(content.terms['6a'],baseline.terms['6a']);
 for(const q of baseline.terms['6b'].questions)assert.deepEqual(content.terms['6b'].questions.find(item=>item.id===q.id),q);
 const oldIds=new Set(baseline.terms['6b'].questions.map(q=>q.id));
 const additions=content.terms['6b'].questions.filter(q=>!oldIds.has(q.id));
 assert.equal(additions.length,25);
 for(const q of additions){assert.equal(q.source.kind,'adapted');assert.equal(q.source.pdf,null);assert.equal(q.checkStage,'delayed');assert.equal(q.verification.publisherAnswerChecked,false);assert.equal(q.verification.inheritedSourcesRechecked,false);}
 for(const m of baseline.terms['6b'].methods)if(![8,9].includes(m.chapter))assert.deepEqual(content.terms['6b'].methods.find(item=>item.id===m.id),m);
 assert.deepEqual(content.teachingRoute.map(x=>x.chapter),[8,9,10,11,12,13,15]);
 assert.deepEqual(content.terms['7a'].chapterOrder,[10,11,12,13]);
 assert.deepEqual(content.terms['7b'].chapterOrder,[15]);
 for(const term of ['7a','7b'])for(const m of content.terms[term].methods){
  assert.equal(m.fullBookReviewed,false);assert.equal(m.taught,null);assert.equal(m.mastered,null);
  assert.equal(missingPrerequisites(content.terms,term,m,state(),'2026').length,0);
  if(m.enabled!==false){
   const primary=content.terms[term].questions.filter(q=>Object.values(m.primaryPairing).includes(q.id));
   assert.equal(primary.length,3,m.id);assert.equal(new Set(primary.map(q=>q.exposureGroup)).size,3,m.id);
   assert.equal(new Set(primary.map(q=>q.sourceKey)).size,3,m.id);
  }
 }
 for(const term of ['7a','7b'])for(const q of content.terms[term].questions){
  assert.equal(q.verification.mathIndependent,true);
  if(q.source.kind==='original')assert.equal(q.verification.sourceVisual,true);
  else assert.equal(q.source.referenceOnly,true);
  assert.ok(q.difficultyReason);assert.equal(q.inventoryOnly,undefined);
 }
});

test('six-lower delayed checks extend every inherited route method without consuming the immediate pool',()=>{
 const p=state(),methods=content.terms['6b'].methods.filter(m=>[8,9].includes(m.chapter));
 for(const method of methods){
  const request={year:'2026',purpose:'check',maxLevel:4,repeatPolicy:'new-only',checkStage:'delayed',quotaRows:[{term:'6b',chapterIds:[method.chapter],methodIds:[method.id],version:'mixed',count:1}]};
  const paper=buildPaper(request,p);
  assert.equal(paper.items.length,1);assert.equal(paper.items[0].checkStage,'delayed');
  assert.equal(paper.items[0].id,method.delayedCheck[0]);
  p.papers.push(paper);
  assert.throws(()=>buildPaper(request,p),/缺/);
  const immediate=buildPaper({...request,checkStage:'immediate'},p);
  assert.ok(immediate.items.every(q=>q.checkStage!=='delayed'));
 }
});

test('all generation contracts block untaught selected methods, transitive and cross-term prerequisites',()=>{
 for(const [term,mid] of [['7a','10-01'],['7a','12-04'],['7b','15-05']]){
  const p=state();p.taught['2026:'+term]=p.taught['2026:'+term].filter(id=>id!==mid);
  assert.throws(()=>buildPaper(options(term,[mid]),p),/尚未标记已讲/);
 }
 const p=state();p.taught['2026:7a']=p.taught['2026:7a'].filter(id=>id!=='10-08');
 const preview=quotaPreview(content.terms,options('7b',['15-05']),p);
 assert.equal(preview.canGenerate,false);
 assert.ok(preview.rows[0].prerequisiteGaps.flatMap(g=>g.missing).some(m=>m.term==='7a'&&m.id==='10-08'));
 assert.throws(()=>buildPaper({term:'7a',year:'2026',purpose:'check',count:6,maxLevel:4,methodIds:['10-01'],taughtOnly:false},{...state(),taught:{}}),/尚未标记/);
});

test('mixed six/seven quota honors exact stock and reserved delayed checks',()=>{
 const p=state(),opts=options();
 opts.quotaRows.push({term:'6b',chapterIds:[8],methodIds:['cylinder-side'],version:'mixed',count:1});
 opts.quotaRows.push({term:'7b',chapterIds:[15],methodIds:['15-01'],version:'mixed',count:1});
 const paper=buildPaper(opts,p);assert.equal(paper.items.length,3);
 assert.deepEqual(paper.items.map(q=>q.source.term).sort(),['6b','7a','7b']);
 assert.ok(paper.items.every(q=>q.checkStage!=='delayed'));
 const delayed=buildPaper({...options(),checkStage:'delayed'},p);
 assert.ok(delayed.items.every(q=>q.checkStage==='delayed'));
 const tooMany=options('7a',['10-01'],100),before=JSON.stringify(p);
 assert.throws(()=>buildPaper(tooMany,p),/缺/);assert.equal(JSON.stringify(p),before);
 assert.throws(()=>buildPaper({term:'7a',year:'2026',purpose:'check',count:6,maxLevel:4,methodIds:['10-01']},p),/库存不足/);
});

test('seen questions, parent groups, pages and prior years cannot become fresh inventory',()=>{
 const p=state(),q=content.terms['7a'].questions.find(q=>q.source.kind==='original');
 for(const sourceKey of [q.sourceKey,'group:'+q.exposureGroup,`page:7a-${q.source.book}:${q.source.pdf}`]){
  p.exposures=[{sourceKey,year:'2025',kind:'solution'}];
  assert.equal(questionSeen(exposureHistory(p),q),true);
 }
 const opts=options(),paper=buildPaper(opts,p);p.papers=[paper];
 p.taught['2027:7a']=p.taught['2026:7a'];p.taught['2027:6a']=p.taught['2026:6a'];
 const view=quotaPreview(content.terms,{...opts,year:'2027'},p);
 assert.ok(view.rows[0].eligible.every(q=>q.sourceKey!==paper.items[0].sourceKey));
});

test('student projection recursively strips teacher source metadata and source-page images',()=>{
 const p=buildPaper(options(),state()),q=p.items[0];
 q.source.answer='SECRET';q.source.methodIds=['SECRET'];q.source.publisherAnswerRef={answer:'SECRET'};
 q.source.image='/book-pages/answer.webp';q.diagram='/book-pages/full-page.webp';
 q.table={headers:['x'],rows:[['1']],answer:'SECRET'};q.figure={answer:'SECRET'};
 p.scopeTitle='SECRET method label';
 const view=studentView(p),serialized=JSON.stringify(view);
 assert.ok(!serialized.includes('SECRET'));assert.ok(!serialized.includes('book-pages'));
 assert.equal(view.items[0].diagram,null);assert.equal(view.items[0].figure,null);
 assert.deepEqual(view.items[0].table,{headers:['x'],rows:[['1']]});
 assert.ok(!('verification' in view.items[0]));
});

test('teacher-only source ambiguities and solved readings never fill assessment stock',()=>{
 for(const [mid,qid] of [['12-23','7a-enhanced-pdf53-q5'],['13-33','7a-normal-pdf87-q10'],['12-11','7a-enhanced-pdf55-q28']]){
  const q=content.terms['7a'].questions.find(q=>q.id===qid);assert.equal(q.teacherOnly,true);
  for(const purpose of ['check','retest','review']){
   const opts={...options('7a',[mid],3),purpose,checkStage:'any'};
   const preview=quotaPreview(content.terms,opts,state());
   assert.equal(preview.rows[0].available,2);assert.equal(preview.canGenerate,false);
   assert.ok(!preview.rows[0].eligible.some(item=>item.id===qid));
   assert.throws(()=>buildPaper(opts,state()),/缺/);
   const legacy=selectionPreview(content.terms['7a'],{term:'7a',year:'2026',methodIds:[mid],purpose,count:6,maxLevel:4,checkStage:'any'},state(),content.terms);
   assert.ok(!legacy.eligible.some(item=>item.id===qid));
  }
 }
});

test('cross-page originals preserve their source references and safe diagrams in student papers',()=>{
 const cross=content.terms['7a'].questions.find(q=>q.id==='7a-enhanced-pdf45-q18');
 assert.deepEqual(sourcePageImages(cross).map(p=>p.pdf),[45,46]);
 assert.ok(source(cross).includes('PDF 45、46'));
 const diagram=content.terms['7a'].questions.find(q=>q.id==='7a-enhanced-pdf46-q19');
 const paper={id:'synthetic-diagram',createdAt:'2026-11-30',options:{term:'7a'},items:[cross,diagram]};
 const view=studentView(paper);
 assert.deepEqual(view.items[0].source.pdfPages,[45,46]);
 assert.ok(source(view.items[0]).includes('PDF 45、46'));
 assert.equal(view.items[1].diagram,diagram.diagram);
 assert.ok(view.items[1].diagram.startsWith('data:image/svg+xml;base64,'));
 assert.equal(view.items[1].source.image,undefined);
 assert.ok(!JSON.stringify(view).includes(diagram.answer));
});

test('question-specific prerequisites and duplicate-source pages restrict fresh inventory',()=>{
 const p=state(),opts=options('7a',['13-01'],1);
 const extra=content.terms['7a'].questions.find(q=>q.id==='7a-enhanced-pdf62-q10');
 assert.ok(extra.additionalPrerequisites.includes('13-05'));
 p.taught['2026:7a']=p.taught['2026:7a'].filter(id=>id!=='13-05');
 assert.ok(!quotaPreview(content.terms,opts,p).rows[0].eligible.some(q=>q.id===extra.id));
 const duplicate=content.terms['7a'].questions.find(q=>q.id==='7a-enhanced-pdf67-q13');
 assert.ok(questionSeen(new Map([['page:7a-normal:94',{}]]),duplicate));
 assert.ok(questionSeen(new Map([['7a-normal:pdf94:q8',{}]]),duplicate));
});

test('later-chapter extensions require explicit selection and do not change the default chapter route',()=>{
 const p=state();p.taught['2026:7b']=[];
 const opts=options('7a',['13-18'],1);
 const explicit=quotaPreview(content.terms,opts,p);assert.equal(explicit.canGenerate,false);
 assert.ok(explicit.rows[0].prerequisiteGaps.flatMap(g=>g.missing).some(m=>m.term==='7b'&&m.id==='15-05'));
 opts.quotaRows[0].methodIds=[];
 const chapter=quotaPreview(content.terms,opts,p);assert.equal(chapter.canGenerate,true);
 assert.ok(!chapter.rows[0].methodIds.includes('13-18'));
});

test('a paper cannot inflate independent stock with two subquestions of the same source parent',()=>{
 const opts={...options('7a',['13-03'],2),includeAdapted:false,checkStage:'any'};
 const view=quotaPreview(content.terms,opts,state());
 const siblings=view.rows[0].eligible.filter(q=>q.exposureGroup==='7a-enhanced-pdf63-q21');
 assert.equal(siblings.length,2);
 assert.equal(view.rows[0].available,1);assert.equal(view.canGenerate,false);
 assert.throws(()=>buildPaper(opts,state()),/缺/);
});

test('transitive edition and parent links preserve exposure and do not inflate independent result evidence',()=>{
 const base=structuredClone(content.terms['7a'].questions.find(q=>q.methodId==='13-03'));
 const a={...base,id:'synthetic-A',sourceKey:'edition-A-parent-one',sourceAliases:[],exposureGroup:'parent-A'};
 const bridge={...base,id:'synthetic-bridge',sourceKey:'edition-B-part-one',sourceAliases:[a.sourceKey],exposureGroup:'parent-B'};
 const b={...base,id:'synthetic-B',sourceKey:'edition-B-part-two',sourceAliases:[],exposureGroup:'parent-B'};
 const p=state();p.papers=[{id:'old',options:{term:'7a',year:'2025'},items:[a]}];
 const history=exposureHistory(p,[bridge,b]);
 assert.ok(questionSeen(history,b));
 assert.ok(!history.has('page:7a-enhanced:63'),'a question exposure cannot imply the whole page was shown');
 const isolated=structuredClone(content.terms);isolated['7a'].questions=[bridge,b];
 const view=quotaPreview(isolated,options('7a',['13-03'],1),p);
 assert.equal(view.rows[0].newCount,0);assert.equal(view.canGenerate,false);
 p.papers=[{id:'attempts',options:{term:'7a',year:'2026'},items:[a,bridge,b]}];
 p.results={attempts:{entries:Object.fromEntries([a,bridge,b].map(q=>[q.id,{status:'wrong',evidence:'同源题的合成错因记录'}]))}};
 const report=strategy(p,'7a','2026');
 assert.equal(report.recorded,3);assert.equal(report.distinctQuestions,1);
 assert.equal(report.methods.find(m=>m.id==='13-03').teachingDiscussion,false);
 const before=structuredClone(p.papers);
 strategy(p,'7a','2026');assert.deepEqual(p.papers,before);
});

test('isolated grade-seven API records exposure/rubric and retains historical snapshots byte-for-byte',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'momo-grade7-'));
 const server=createApp({dataDir:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${server.address().port}`;let key;
 const api=async(route,method='GET',data)=>{const r=await fetch(base+'/api/flow'+route,{method,headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,data:await r.json()};};
 assert.deepEqual((await api('/terms')).data.terms.map(t=>t.id),['6a','6b','7a','7b']);
 const made=(await api('/profiles','POST',{name:'isolated grade-seven verification'})).data;key=made.key;
 const route='/profiles/'+made.id,file=path.join(dir,made.id+'.json');
 const stored=JSON.parse(fs.readFileSync(file));Object.assign(stored,state());fs.writeFileSync(file,JSON.stringify(stored));
 const old=structuredClone(content.terms['6a'].questions.slice(0,2));
 const oldPaper={id:'F-0000000000000001',options:{term:'6a',year:'2025'},items:old,scopeTitle:'synthetic old paper'};
 const oldRequest={...options('6b',['cylinder-side']),quotaRows:[{term:'6b',chapterIds:[8],methodIds:['cylinder-side'],version:'mixed',count:1}]};delete oldRequest.checkStage;
 const oldNormalized=normalizeOptions(oldRequest);delete oldNormalized.checkStage;
 const oldQuotaPaper={...oldPaper,id:'F-0000000000000002',options:oldNormalized};
 stored.papers.push(oldPaper,oldQuotaPaper);stored.requests['prior-quota']={id:oldQuotaPaper.id,fingerprint:JSON.stringify(oldNormalized)};fs.writeFileSync(file,JSON.stringify(stored));
 const original=fs.readFileSync(file,'utf8');await api(route+'/papers/'+oldPaper.id);assert.equal(fs.readFileSync(file,'utf8'),original);
 const replay=await api(route+'/papers','POST',{...oldRequest,requestId:'prior-quota'});assert.equal(replay.status,200);assert.deepEqual(replay.data,oldQuotaPaper);assert.equal(fs.readFileSync(file,'utf8'),original);
 const generated=await api(route+'/papers','POST',{...options(),requestId:'grade7-one'});assert.equal(generated.status,201);
 const paper=generated.data,entries={[paper.items[0].id]:{status:'partial',evidence:'独立选法；解释时需要提问',methodSelection:'independent',execution:'independent',explanation:'prompted',support:'question'}};
 const marked=await api(route+'/results/'+paper.id,'PATCH',{revision:0,entries});assert.equal(marked.status,200);assert.deepEqual(marked.data.entries,entries);
 const latest=(await api(route)).data,q=content.terms['7a'].questions.find(q=>q.source.kind==='original');
 const exposure=await api(route+'/exposures','POST',{term:'7a',year:'2026',questionId:q.id,kind:'source-page',revision:latest.revision});
 assert.equal(exposure.status,200);assert.ok(exposure.data.exposures.some(e=>e.sourceKey===`page:7a-${q.source.book}:${q.source.pdf}`));
 const cross=content.terms['7a'].questions.find(q=>q.id==='7a-enhanced-pdf45-q18');
 const unchanged=fs.readFileSync(file,'utf8');
 const invalidPage=await api(route+'/exposures','POST',{term:'7a',year:'2026',questionId:cross.id,kind:'source-page',pdfPage:47,revision:exposure.data.revision});
 assert.equal(invalidPage.status,400);assert.equal(fs.readFileSync(file,'utf8'),unchanged);
 const continuation=await api(route+'/exposures','POST',{term:'7a',year:'2026',questionId:cross.id,kind:'source-page',pdfPage:46,revision:exposure.data.revision});
 assert.equal(continuation.status,200);
 const pageKeys=continuation.data.exposures.map(e=>e.sourceKey);
 assert.ok(pageKeys.includes('page:7a-enhanced:46'));
 assert.ok(!pageKeys.includes('page:7a-enhanced:45'));
 const samePage=content.terms['7a'].questions.find(q=>q.id==='7a-enhanced-pdf46-q19');
 assert.ok(questionSeen(exposureHistory(continuation.data,content.terms['7a'].questions),samePage));
 assert.deepEqual((await api(route+'/papers/'+oldPaper.id)).data,oldPaper);
 assert.deepEqual((await api(route+'/papers/'+paper.id)).data,paper);
});
