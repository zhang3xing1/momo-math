import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildPaper, normalizeOptions, strategy, content, studentView} from '../flow.mjs';
import {taughtProfile} from './teaching-fixture.mjs';
import {parseMethodReference} from '../public/flow-contract.js';
import {createApp} from '../server.mjs';
const input={term:'6a',year:'2026',purpose:'check',count:6,methodIds:['1-01','1-02','1-03','1-04','1-05','1-06'],maxLevel:4};
const profile={taught:{'2026:6a':['1-01','1-02','1-03','1-04','1-05','1-06']},papers:[],results:{},imports:[]};
const allTaught=Object.fromEntries(Object.entries(content.terms).map(([t,c])=>['2026:'+t,c.methods.map(m=>m.id)]));
test('flow allocation balances concrete methods, prefers practice, check/retest identical and excludes diagnostics',()=>{
 const three={...input,term:'7a',methodIds:['10-01','10-02','10-03']};
 const confirmed=taughtProfile(content.terms),balanced=buildPaper(three,confirmed);
 assert.deepEqual(balanced.items.map(q=>q.id),buildPaper({...three,purpose:'retest'},confirmed).items.map(q=>q.id));
 for(const id of three.methodIds)assert.equal(balanced.items.filter(q=>q.methodId===id&&q.role==='practice').length,2);
 assert.throws(()=>buildPaper({...input,methodIds:input.methodIds.slice(0,3)},profile),/可用3题，缺3题/);
 const p=buildPaper(input,profile),r=buildPaper({...input,purpose:'retest'},profile);
 assert.equal(p.items.length,6);assert.deepEqual(p.items.map(q=>q.id),r.items.map(q=>q.id));
 for(const m of input.methodIds){assert.equal(p.items.filter(q=>q.methodId===m).length,1);assert.ok(p.items.some(q=>q.methodId===m&&q.role==='practice'));}
 assert.ok(p.items.every(q=>q.role!=='diagnostic'));assert.ok(p.items.every((q,i)=>!i||q.level>=p.items[i-1].level));
 assert.throws(()=>buildPaper(input,{...profile,papers:[p]}),/新题/);
 const review=buildPaper({...input,purpose:'review',checkStage:'immediate'}, {...profile,papers:[p]});assert.equal(review.items.length,6);
 assert.ok(review.items.some(q=>q.role==='diagnostic'));
 assert.throws(()=>buildPaper({...input,year:'2027'}, {...profile,taught:{'2027:6a':profile.taught['2026:6a']},papers:[p]}),/库存不足/);
});
test('flow defaults only to taught methods, no unselected or unverified fill, shortage visible',()=>{
 assert.throws(()=>buildPaper({...input,methodIds:[]},{...profile,taught:{}}),/已讲完/);
 assert.throws(()=>buildPaper({...input,methodIds:[]},{...profile,taught:{'2026:6a':['1-07']}}),/库存不足/);
 assert.throws(()=>normalizeOptions({...input,count:5}),/题量/);
 assert.throws(()=>buildPaper({...input,methodIds:['1-08']},{...profile,taught:allTaught}),/库存不足/);
 assert.throws(()=>buildPaper({...input,term:'6b',methodIds:[]},{...profile,taught:{'2026:6b':['ratio-value']}}),/库存不足/);
});
test('student payload excludes solutions and strategy does not treat missing as wrong or single error as teaching deficit',()=>{
 const p=buildPaper(input,profile),s=studentView(p);
 assert.ok(!('answer' in s.items[0]));assert.ok(!('steps' in s.items[0]));assert.ok(!('methodId' in s.items[0]));
 let report=strategy({...profile,papers:[p]},'6a','2026');assert.equal(report.recorded,0);assert.equal(report.wrong,0);
 const results={[p.id]:{entries:{[p.items[0].id]:{status:'wrong',evidence:''}}}};
 report=strategy({...profile,papers:[p],results},'6a','2026');assert.equal(report.recorded,1);assert.equal(report.unrecorded,5);assert.ok(report.methods.every(m=>!m.teachingDiscussion));
});
test('content has distinct requested methods, paired measurement, valid references and all exercise-page inventory',()=>{
 for(const t of Object.values(content.terms)){
  assert.equal(new Set(t.methods.map(m=>m.id)).size,t.methods.length);assert.equal(new Set(t.questions.map(q=>q.id)).size,t.questions.length);
  for(const q of t.questions){assert.ok(q.prompt&&q.answer&&q.steps.length);const ref=parseMethodReference(q.methodId,t.id);assert.ok(!ref.unresolved&&content.terms[ref.term]?.methods.some(m=>m.id===ref.id),q.id);assert.ok(q.sourceKey);}
 }
 for(const id of ['2-10','2-11','2-12','3-10','3-11','3-12','3-13','3-14','3-15','4-13','4-14','4-15','4-16']){const m=content.terms['6a'].methods.find(m=>m.id===id);assert.ok(m.teach.length&&m.test.length,id);}
 assert.ok(content.terms['6a'].methods.find(m=>m.id==='4-12').test.length);
 const inv=JSON.parse(fs.readFileSync(new URL('../flow-inventory.json',import.meta.url)));
 assert.equal(inv.pages.filter(p=>p.term==='6a'||p.term==='6b').length,360);for(const p of inv.pages)assert.ok(fs.existsSync(new URL('../public'+p.image,import.meta.url)),p.image);for(const b of inv.books)assert.equal(inv.pages.filter(p=>p.book===b.id).length,b.pagesIndexed);
});
test('flow API persists immutable papers, idempotence, conflicting revisions, auth, result corrections and legacy preservation',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'momo-flow-'));fs.writeFileSync(path.join(dir,'AAAAAA.json'),'unchanged legacy fixture');
 let server=createApp({dataDir:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));let base=`http://127.0.0.1:${server.address().port}`;
 t.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});});
 let key,id;
 const api=async(route,method='GET',data,auth=key)=>{const r=await fetch(base+'/api/flow'+route,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:`Bearer ${auth}`}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,data:await r.json()};};
 const c=await api('/profiles','POST',{name:'test'});assert.equal(c.status,201);({id,key}=c.data);let state=c.data.profile;
 assert.equal((await api('/profiles/'+id,'GET',null,'invalid')).status,401);
 let r=await api('/profiles/'+id+'/taught','PATCH',{term:'6a',year:'2026',methodId:'1-07',taught:true,revision:state.revision});assert.equal(r.status,200);state=r.data;
 for(const methodId of input.methodIds){r=await api('/profiles/'+id+'/taught','PATCH',{term:'6a',year:'2026',methodId,taught:true,revision:state.revision});assert.equal(r.status,200);state=r.data;}
 const req={...input,requestId:'__proto__'};r=await api('/profiles/'+id+'/papers','POST',req);assert.equal(r.status,201);const paper=r.data;
 assert.equal((await api('/profiles/'+id+'/papers','POST',req)).data.id,paper.id);
 assert.equal((await api('/profiles/'+id+'/papers','POST',{...req,count:8})).status,409);
 const original=JSON.stringify(paper);
 const before=(await api('/profiles/'+id)).data;
 assert.equal((await api('/profiles/'+id+'/taught/'+paper.id,'PATCH',{term:'6a',year:'2026',methodId:'1-01',taught:false,revision:before.revision})).status,404);
 assert.equal((await api('/profiles/'+id+'/results/'+paper.id+'/student','PATCH',{revision:0,entries:{}})).status,404);
 assert.deepEqual((await api('/profiles/'+id)).data,before);
 const entries={[paper.items[0].id]:{status:'partial',evidence:'漏写单位'}};
 r=await api('/profiles/'+id+'/results/'+paper.id,'PATCH',{entries,revision:0});assert.equal(r.status,200);assert.equal(r.data.revision,1);
 assert.equal((await api('/profiles/'+id+'/results/'+paper.id,'PATCH',{entries,revision:0})).status,409);
 assert.equal((await api('/profiles/'+id+'/results/'+paper.id,'PATCH',{entries:{bad:{status:'wrong'}},revision:1})).status,400);
 r=await api('/profiles/'+id+'/results/'+paper.id,'PATCH',{entries:{[paper.items[0].id]:{status:'correct',evidence:'核对后修正'}},revision:1});assert.equal(r.data.history.length,2);
 assert.equal(JSON.stringify((await api('/profiles/'+id+'/papers/'+paper.id)).data),original);
 assert.equal(fs.readFileSync(path.join(dir,'AAAAAA.json'),'utf8'),'unchanged legacy fixture');
 await new Promise(r=>server.close(r));server=createApp({dataDir:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`;
 const restored=(await api('/profiles/'+id)).data;assert.equal(restored.papers.length,1);assert.equal(restored.results[paper.id].entries[paper.items[0].id].status,'correct');assert.equal(restored.key,undefined);
});

test('advanced geometry waits for prerequisites and repeated same question does not create independent deficit evidence',()=>{
 assert.throws(()=>buildPaper({...input,methodIds:['4-16']},profile),/先修/);
 const t={...profile,taught:allTaught};
 const options={year:'2026',purpose:'check',maxLevel:4,quotaRows:[{term:'6a',chapterIds:[4],methodIds:['4-16'],version:'enhanced',count:2}]};
 assert.throws(()=>buildPaper(options,t),/可用1题/);
 const p=buildPaper({...options,quotaRows:[{...options.quotaRows[0],count:1}]},t);
 assert.deepEqual(p.items.map(q=>q.id),['AX-4-16-2']);
 const one=copyPaper(p),two=copyPaper(p);two.id='repeated';
 const results={[one.id]:{entries:{[one.items[0].id]:{status:'wrong',evidence:'未正确表示点的位置'}}},[two.id]:{entries:{[two.items[0].id]:{status:'wrong',evidence:'仍未正确表示位置'}}}};
 assert.ok(strategy({...t,papers:[one,two],results},'6a','2026').methods.every(m=>!m.teachingDiscussion));
 // A saved second source is independent even though it is no longer in the current bank.
 two.items.push({...copyPaper(two.items[0]),id:'historical-independent',sourceKey:'historical-independent',exposureGroup:'historical-independent'});
 results[two.id].entries[two.items[1].id]={status:'partial',evidence:'另一题方向符号错误'};
 const report=strategy({...t,papers:[one,two],results},'6a','2026');
 assert.equal(report.methods.find(m=>m.id==='4-16').teachingDiscussion,true);
 assert.ok(report.methods.filter(m=>m.id!=='4-16').every(m=>!m.teachingDiscussion));
});
const copyPaper=p=>structuredClone(p);
