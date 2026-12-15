import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createApp} from '../server.mjs';
import {content,buildPaper,strategy,studentView} from '../flow.mjs';
import {questionHistory} from '../public/flow-selection.js';

// All fixtures in this file are synthetic. No real learner archive is read or copied.
const year='2026';
const taught=Object.fromEntries(Object.entries(content.terms).map(([term,c])=>[`${year}:${term}`,c.methods.map(m=>m.id)]));
const options=()=>({year,purpose:'check',maxLevel:4,quotaRows:[
 {term:'6a',chapterIds:[1,3],methodIds:[],version:'enhanced',count:7,taughtOnly:true},
 {term:'6b',chapterIds:[5,6],methodIds:[],version:'normal',count:3,taughtOnly:true}
],repeatPolicy:'new-only',order:'easy',includeAdapted:true});
const empty=()=>({taught:structuredClone(taught),papers:[],results:{},imports:[],requests:{}});
function legacyFixture(){
 const p=empty();
 const qs=[...new Map(content.terms['6a'].questions.map(q=>[q.sourceKey,q])).values()].slice(0,50);
 for(let n=0;n<5;n++){
  const oldOptions={term:'6a',year,purpose:'check',count:10,maxLevel:4,methodIds:['1-01'],selectionMode:'methods',chapterIds:[],taughtOnly:true};
  const paper={id:'F-'+String(n+1).padStart(16,'0'),createdAt:`2026-11-${String(n+1).padStart(2,'0')}T00:00:00.000Z`,contentVersion:'synthetic-legacy-fixture',rulesVersion:'method-scope-2',options:oldOptions,scopeTitle:'合成历史卷',purposeTitle:'学完检查',items:structuredClone(qs.slice(n*10,n*10+10)),coverage:[],warnings:[]};
  p.papers.push(paper);
  const entries=Object.fromEntries(paper.items.map((q,i)=>[q.id,{status:n*10+i<40?'correct':n*10+i<42?'partial':'wrong',evidence:n===4?'合成错因记录':''}]));
  p.results[paper.id]={revision:2,entries,history:[{at:paper.createdAt,before:{},after:entries},{at:'2026-11-29T00:00:00.000Z',before:entries,after:entries}]};
  p.requests['legacy-'+n]={id:paper.id,fingerprint:JSON.stringify(oldOptions)};
 }
 return p;
}
async function harness(t,fixture=empty()){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'momo-mixed-api-'));
 let server=createApp({dataDir:dir});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let base=`http://127.0.0.1:${server.address().port}`;
 t.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});});
 let auth;
 const api=async(route='',method='GET',data,who=auth)=>{
  const r=await fetch(base+'/api/flow'+route,{method,headers:{'Content-Type':'application/json',...(who?{Authorization:`Bearer ${who.key}`}:{})},...(data===undefined?{}:{body:JSON.stringify(data)})});
  return {status:r.status,data:await r.json()};
 };
 const created=await api('/profiles','POST',{name:'synthetic API verification'});assert.equal(created.status,201);auth=created.data;
 const file=path.join(dir,auth.id+'.json');const stored=JSON.parse(fs.readFileSync(file));fs.writeFileSync(file,JSON.stringify({...stored,...fixture}));
 return {api,auth,file,route:'/profiles/'+auth.id,restart:async()=>{await new Promise(r=>server.close(r));server=createApp({dataDir:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`;}};
}
function assertStudentOnly(p){
 const forbidden=['answer','steps','hint','teacherNote','methodId','methodIds','coverage','purpose','misconception','alternative','discuss'];
 for(const q of p.items)for(const key of forbidden)assert.equal(Object.hasOwn(q,key),false,`student contains ${key}`);
 assert.equal(Object.hasOwn(p,'coverage'),false);
 assert.ok(p.items.every(q=>q.prompt&&q.source));
}

test('配卷刷新只在档案变化时回传历史卷，版本检查仍需教师授权',async t=>{
 const {api,route,file}=await harness(t,legacyFixture());
 const initial=(await api(route)).data;
 const refresh=route+'?sinceRevision='+initial.revision;
 const before=fs.readFileSync(file,'utf8');
 assert.equal((await api(refresh,'GET',undefined,{key:'invalid'})).status,401);
 assert.deepEqual(await api(refresh),{status:200,data:{unchanged:true}});
 assert.equal(fs.readFileSync(file,'utf8'),before);
 const saved=await api(route+'/papers','POST',{...options(),requestId:'refresh'});
 assert.equal(saved.status,201);
 const updated=(await api(refresh)).data;
 assert.deepEqual(updated,(await api(route)).data);
 assert.equal(updated.papers.at(-1).id,saved.data.id);
 assert.equal(Object.hasOwn(updated,'key'),false);
 assert.deepEqual((await api(route+'?sinceRevision='+updated.revision)).data,{unchanged:true});
});

test('mixed API: exact 7+3, read-only preview, archived five synthetic legacy papers and results remain intact',async t=>{
 const fixture=legacyFixture(),h=await harness(t,fixture),before=fs.readFileSync(h.file,'utf8');
 for(const p of fixture.papers){
  assert.deepEqual((await h.api(h.route+'/papers/'+p.id)).data,p);
  assertStudentOnly((await h.api(h.route+'/papers/'+p.id+'/student')).data);
 }
 const summary=(await h.api(h.route+'/strategy?term=6a&year=2026')).data;
 assert.equal(summary.papers,5);assert.equal(summary.total,50);assert.equal(summary.recorded,50);
 assert.equal(summary.correct,40);assert.equal(summary.partial,2);assert.equal(summary.wrong,8);assert.equal(summary.unrecorded,0);
 const preview=await h.api(h.route+'/preview','POST',options());assert.equal(preview.status,200);assert.equal(preview.data.canGenerate,true);
 assert.equal(fs.readFileSync(h.file,'utf8'),before,'read endpoints must not rewrite historical snapshots');
 const generated=await h.api(h.route+'/papers','POST',{...options(),requestId:'mixed-7-3'});assert.equal(generated.status,201);
 const paper=generated.data;
 assert.equal(paper.items.length,10);assert.equal(paper.options.count,10);assert.equal(paper.options.term,'mixed');
 assert.deepEqual(paper.items.map(q=>q.sourceKey).sort(),preview.data.selected.map(q=>q.sourceKey).sort());
 assert.equal(new Set(paper.items.map(q=>q.sourceKey)).size,10);
 assert.equal(paper.items.filter(q=>q.quotaRowIndex===0&&q.source.term==='6a'&&q.source.book==='enhanced').length,7);
 assert.equal(paper.items.filter(q=>q.quotaRowIndex===1&&q.source.term==='6b'&&q.source.book==='normal').length,3);
 const entries=Object.fromEntries(paper.items.map(q=>[q.id,{status:'correct',evidence:''}]));
 assert.equal((await h.api(h.route+'/results/'+paper.id,'PATCH',{entries,revision:0})).status,200);
 const a=(await h.api(h.route+'/strategy?term=6a&year=2026')).data,b=(await h.api(h.route+'/strategy?term=6b&year=2026')).data;
 assert.equal(a.total,57);assert.equal(a.papers,6);assert.equal(a.recorded,57);
 assert.equal(b.total,3);assert.equal(b.papers,1);assert.equal(b.recorded,3);
 assert.equal(a.chapters.reduce((s,c)=>s+c.total,0),57);assert.equal(b.chapters.reduce((s,c)=>s+c.total,0),3);
 assert.ok(b.methods.every(m=>content.terms['6b'].methods.some(x=>x.id===m.id)));
 const state=(await h.api(h.route)).data;
 assert.deepEqual(state.papers.slice(0,5),fixture.papers);for(const [id,r] of Object.entries(fixture.results))assert.deepEqual(state.results[id],r);
 assert.equal(questionHistory(state,'6a',year).size,new Set([...fixture.papers.flatMap(p=>p.items),...paper.items.filter(q=>q.source.term==='6a')].map(q=>q.sourceKey)).size);
 assert.equal(questionHistory(state,'6b',year).size,3);
 const oldRetry=await h.api(h.route+'/papers','POST',{...fixture.papers[0].options,requestId:'legacy-0'});assert.equal(oldRetry.status,200);assert.deepEqual(oldRetry.data,fixture.papers[0]);
 await h.restart();assert.deepEqual((await h.api(h.route+'/papers/'+paper.id)).data,paper);
 assert.deepEqual((await h.api(h.route+'/papers','POST',{...options(),requestId:'mixed-7-3'})).data,paper);
});

test('mixed API: shuffle snapshot and request retry are stable; student projection omits teacher fields',async t=>{
 const h=await harness(t),opts={...options(),order:'shuffle'},request={...opts,requestId:'__proto__'};
 const simultaneous=await Promise.all([h.api(h.route+'/papers','POST',request),h.api(h.route+'/papers','POST',request)]);
 assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,201]);assert.deepEqual(simultaneous[0].data,simultaneous[1].data);
 const first=simultaneous.find(r=>r.status===201);
 assert.deepEqual((await h.api(h.route+'/papers','POST',request)).data,first.data);
 await h.restart();assert.deepEqual((await h.api(h.route+'/papers/'+first.data.id)).data,first.data);
 assert.deepEqual((await h.api(h.route+'/papers','POST',request)).data,first.data);
 assert.equal((await h.api(h.route+'/papers','POST',{...request,order:'easy'})).status,409);
 const student=(await h.api(h.route+'/papers/'+first.data.id+'/student')).data;assertStudentOnly(student);assert.equal(student.term,'mixed');
 assert.deepEqual(student.items.map(q=>q.id),first.data.items.map(q=>q.id));
 const state=(await h.api(h.route)).data;assert.equal(state.papers.length,1);
});

test('mixed API: template conditions reload against current history, revisions protect edits and old papers survive deletion',async t=>{
 const h=await harness(t),opts=options();
 const created=await h.api(h.route+'/templates','POST',{name:'7+3 reusable',options:opts});assert.equal(created.status,201);
 const template=created.data;assert.ok(template.id);assert.ok(template.revision);assert.equal(template.options.count,10);
 assert.equal(template.items,undefined,'templates save conditions, never selected items');
 const list=(await h.api(h.route+'/templates')).data;assert.equal(list.length,1);assert.equal(list[0].id,template.id);
 const first=(await h.api(h.route+'/papers','POST',{...template.options,requestId:'template-first'})).data;
 const second=(await h.api(h.route+'/papers','POST',{...template.options,requestId:'template-second'})).data;
 assert.equal(first.items.length,10);assert.equal(second.items.length,10);
 const keys=new Set(first.items.map(q=>q.sourceKey));assert.ok(second.items.every(q=>!keys.has(q.sourceKey)));
 const changed={...opts,quotaRows:opts.quotaRows.map((r,i)=>({...r,count:i?4:6}))};
 const update=await h.api(h.route+'/templates/'+template.id,'PATCH',{name:'6+4 revised',options:changed,revision:template.revision});assert.equal(update.status,200);assert.equal(update.data.revision,template.revision+1);
 assert.equal((await h.api(h.route+'/templates/'+template.id,'PATCH',{name:'stale',options:opts,revision:template.revision})).status,409);
 assert.equal((await h.api(h.route+'/templates/'+template.id,'DELETE')).status,200);
 assert.deepEqual((await h.api(h.route+'/templates')).data,[]);
 assert.deepEqual((await h.api(h.route+'/papers/'+first.id)).data,first);assert.deepEqual((await h.api(h.route+'/papers/'+second.id)).data,second);
 await h.restart();assert.deepEqual((await h.api(h.route+'/templates')).data,[]);
});

test('mixed API: shortage and overlapping rows fail atomically without a partial paper or request reservation',async t=>{
 const h=await harness(t),base=options(),one={term:'6a',chapterIds:[4],methodIds:['4-06'],version:'enhanced',count:2,taughtOnly:true};
 const opts={...base,quotaRows:[one,{...one}]};
 const before=(await h.api(h.route)).data;
 const preview=await h.api(h.route+'/preview','POST',opts);assert.equal(preview.status,200);assert.equal(preview.data.canGenerate,false);
 assert.ok(preview.data.rows.reduce((s,r)=>s+r.shortfall,0)>0);
 const fail=await h.api(h.route+'/papers','POST',{...opts,requestId:'shortage'});assert.equal(fail.status,409);
 assert.deepEqual((await h.api(h.route)).data,before);
 const retry=await h.api(h.route+'/papers','POST',{...base,requestId:'shortage'});assert.equal(retry.status,201,'failed generation must not reserve idempotency key');
});

test('mixed API: both terms require teaching before generation and failed attempts leave no paper or request reservation',async t=>{
 const h=await harness(t),opts=options();
 for(const term of ['6a','6b']){
  const row=opts.quotaRows.find(r=>r.term===term),method=content.terms[term].methods.find(m=>row.chapterIds.includes(m.chapter));
  let profile=(await h.api(h.route)).data;
  const unmark=await h.api(h.route+'/taught','PATCH',{term,year,methodId:method.id,taught:false,revision:profile.revision});
  assert.equal(unmark.status,200);profile=unmark.data;
  const request={...opts,quotaRows:opts.quotaRows.map(r=>({...r,taughtOnly:false})),requestId:'teaching-gate-'+term};
  const preview=(await h.api(h.route+'/preview','POST',request)).data;
  assert.equal(preview.canGenerate,false);assert.ok(preview.rows.find(r=>r.term===term).teachingGaps.some(c=>c.methods.some(m=>m.id===method.id)));
  assert.equal((await h.api(h.route+'/papers','POST',request)).status,409);
  assert.deepEqual((await h.api(h.route)).data,profile);
  assert.equal((await h.api(h.route+'/taught','PATCH',{term,year,methodId:method.id,taught:true,revision:profile.revision})).status,200);
  assert.equal((await h.api(h.route+'/papers','POST',request)).status,201);
 }
});

test('mixed repeat rules include legacy imports across terms and isolate year and learner',()=>{
 const p=empty(),base=options();
 const seed=buildPaper(base,p),used=new Set(seed.items.map(q=>q.sourceKey));
 p.imports=['6a','6b'].map(term=>({term,year,sourceKeys:seed.items.filter(q=>q.source.term===term).map(q=>q.sourceKey)}));
 const fresh=buildPaper(base,p);assert.ok(fresh.items.every(q=>!used.has(q.sourceKey)));
 for(const term of ['6a','6b'])p.taught['2027:'+term]=[...p.taught['2026:'+term]];
 const future=buildPaper({...base,year:'2027',quotaRows:base.quotaRows.map(r=>({...r,taughtOnly:false}))},p);
 assert.ok(future.items.every(q=>!used.has(q.sourceKey)));
 assert.deepEqual(buildPaper(base,empty()).items.map(q=>q.sourceKey),seed.items.map(q=>q.sourceKey));
 const limited={...base,quotaRows:[{...base.quotaRows[0],chapterIds:[4],methodIds:['4-06'],count:2}]};
 const original=buildPaper(limited,empty()),old=empty();old.papers=[original];
 assert.throws(()=>buildPaper(limited,old));
 for(const repeatPolicy of ['prefer-new','allow'])assert.equal(buildPaper({...limited,repeatPolicy},old).items.length,2);
 const importedOnly=empty();importedOnly.imports=[{term:'6a',year,sourceKeys:[original.items[0].sourceKey]}];
 const preferred=buildPaper({...limited,repeatPolicy:'prefer-new'},importedOnly);assert.equal(preferred.items.length,2);
 assert.ok(preferred.items.some(q=>q.sourceKey!==original.items[0].sourceKey));
});

test('mixed results: repeated same source retains attempts without inflating independent-question evidence',()=>{
 const p=empty(),base=options(),one={...base,repeatPolicy:'allow',quotaRows:[{...base.quotaRows[0],chapterIds:[1],methodIds:['1-01'],count:1}]};
 const first=buildPaper(one,p);p.papers.push(first);const second=buildPaper(one,p);p.papers.push(second);
 assert.equal(first.items[0].sourceKey,second.items[0].sourceKey);
 for(const paper of p.papers)p.results[paper.id]={entries:{[paper.items[0].id]:{status:'wrong',evidence:'合成具体错因'}}};
 const report=strategy(p,'6a',year),method=report.methods.find(m=>m.id==='1-01');
 assert.equal(method.total,2);assert.equal(method.recorded,2);assert.equal(method.distinctQuestions,1);assert.equal(method.teachingDiscussion,false);
 assert.equal(questionHistory(p,'6a',year).get(first.items[0].sourceKey).appearances.length,2);
 assertStudentOnly(studentView(second));
});

test('mixed API: invalid conditions and foreign profile credentials are rejected without writes',async t=>{
 const h=await harness(t),opts=options(),before=fs.readFileSync(h.file,'utf8');
 const invalid=[
  {...opts,quotaRows:[]},
  ...[null,[],'6a',42].map(row=>({...opts,quotaRows:[row]})),
  ...[['6a'],['6b'],{toString:'6a'},null,6,'6c'].map(term=>({...opts,quotaRows:[{...opts.quotaRows[0],term,version:'mixed',count:1,taughtOnly:false}]})),
  {...opts,quotaRows:[{...opts.quotaRows[0],version:'normal'}]},
  {...opts,quotaRows:[{...opts.quotaRows[0],count:0}]},
  {...opts,quotaRows:[{...opts.quotaRows[0],count:1.5}]},
  {...opts,quotaRows:[{...opts.quotaRows[0],chapterIds:[]}]},
  {...opts,quotaRows:[{...opts.quotaRows[0],chapterIds:[1],methodIds:['4-01']}]},
  {...opts,quotaRows:[{...opts.quotaRows[0],taughtOnly:'false'}]},
  {...opts,repeatPolicy:'other'},
  {...opts,order:'other'},
  {...opts,includeAdapted:'false'},
  {...opts,maxLevel:5}
 ];
 for(const [i,bad] of invalid.entries()){
  assert.equal((await h.api(h.route+'/preview','POST',bad)).status,400);
  assert.equal((await h.api(h.route+'/papers','POST',{...bad,requestId:'invalid-'+i})).status,400);
  assert.equal(fs.readFileSync(h.file,'utf8'),before,'invalid preview and generation must not write the profile');
 }
 assert.equal(fs.readFileSync(h.file,'utf8'),before);
 const other=(await h.api('/profiles','POST',{name:'another synthetic learner'})).data;
 for(const [suffix,method,data] of [['/preview','POST',opts],['/templates','GET'],['/templates','POST',{name:'unauthorized',options:opts}],['/strategy?term=all&year=2026','GET']])assert.equal((await h.api(h.route+suffix,method,data,other)).status,401);
 assert.equal(fs.readFileSync(h.file,'utf8'),before);
 const foreign=(await h.api('/profiles/'+other.id+'/preview','POST',{...opts,quotaRows:opts.quotaRows.map(r=>({...r,taughtOnly:false}))},other)).data;
 assert.equal(foreign.canGenerate,false);assert.ok(foreign.rows.some(r=>r.teachingGaps.length));
 const generated=(await h.api(h.route+'/papers','POST',{...opts,requestId:'owner-only'})).data;
 assert.equal((await h.api(h.route+'/papers/'+generated.id+'/student','GET',undefined,other)).status,401);
 const remaining=(await h.api('/profiles/'+other.id+'/preview','POST',{...opts,quotaRows:opts.quotaRows.map(r=>({...r,taughtOnly:false}))},other)).data;
 assert.deepEqual(remaining.selected.map(q=>q.sourceKey),foreign.selected.map(q=>q.sourceKey));
});
