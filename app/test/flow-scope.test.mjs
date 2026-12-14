import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPaper,content,createFlow} from '../flow.mjs';
import fs from 'node:fs';
import {taughtProfile} from './teaching-fixture.mjs';
import {methodReferences} from '../public/flow-contract.js';
import {selectionPreview,questionHistory,methodQuality,independentQuestionKeys,missingPrerequisites} from '../public/flow-selection.js';
const profile={taught:Object.fromEntries(Object.entries(content.terms).map(([term,t])=>['2026:'+term,t.methods.map(m=>m.id)])),papers:[],results:{},imports:[]};
const input={term:'6a',year:'2026',purpose:'check',count:6,maxLevel:4,methodIds:['1-01','1-02','1-03','1-04','1-05','1-06'],selectionMode:'chapter',chapterIds:[1],taughtOnly:true};
test('chapter scope restricts defaults and rejects hidden methods, old options still work',()=>{
 const p=buildPaper(input,profile);assert.ok(p.items.every(q=>['1-01','1-02','1-03','1-04','1-05','1-06'].includes(q.methodId)));assert.equal(p.items.length,6);
 assert.deepEqual(p.options.resolvedMethodIds,['1-01','1-02','1-03','1-04','1-05','1-06']);assert.match(p.scopeTitle,/第1章/);
 assert.throws(()=>buildPaper({...input,methodIds:['4-01']},profile),/超出/);
 assert.throws(()=>buildPaper({...input,chapterIds:[]},profile),/一个章节/);
 assert.throws(()=>buildPaper({...input,chapterIds:[1,4]},profile),/一个章节/);
 const old=buildPaper({term:'6a',year:'2026',purpose:'check',count:6,maxLevel:4,methodIds:[]},profile);assert.equal(old.items.length,6);
});
test('lower combined chapters never draw from later chapters; preview equals available selection',()=>{
 const opts={...input,methodIds:[],term:'6b',selectionMode:'chapters',chapterIds:[5,7,6],taughtOnly:false};
 const preview=selectionPreview(content.terms['6b'],opts,profile),p=buildPaper(opts,profile);
 assert.equal(p.items.length,preview.expected);assert.ok(p.items.every(q=>preview.eligible.some(x=>x.id===q.id)));
 assert.ok(p.coverage.every(m=>[5,7,6].includes(content.terms['6b'].methods.find(x=>x.id===m.id).chapter)));
 assert.throws(()=>buildPaper({...opts,chapterIds:[]},profile),/至少/);
});
test('history persists generation, distinguishes repeats and results, and isolates term and year',()=>{
 const p=buildPaper(input,profile),state={...profile,papers:[p]};
 const preview=selectionPreview(content.terms['6a'],input,state);assert.equal(preview.available,0);
 assert.throws(()=>buildPaper(input,state),/新题/);
 const review=buildPaper({...input,purpose:'review',count:12},state);state.papers.push(review);
 const hist=questionHistory(state,'6a','2026');const q=p.items.find(item=>review.items.some(r=>r.id===item.id));assert.ok(q);assert.equal(hist.get(q.sourceKey).appearances.length,2);
 assert.equal(hist.get(q.sourceKey).appearances[0].result,'');assert.equal(questionHistory(state,'6b','2026').size,0);assert.equal(questionHistory(state,'6a','2027').size,0);
 const imported={...profile,imports:[{term:'6a',year:'2026',sourceKeys:[q.sourceKey]}]};assert.equal(questionHistory(imported,'6a','2026').get(q.sourceKey).imported,true);
 assert.ok(!selectionPreview(content.terms['6a'],input,imported).eligible.some(x=>x.sourceKey===q.sourceKey));
});
test('quality cannot become complete simply by having questions or setting reviewed status',()=>{
 const q={verified:true,role:'teach',answer:'1',steps:['explain'],purpose:'check'};
 assert.equal(methodQuality({fullBookReviewed:true},[q,{...q,role:'practice'}]).ready,false);
});
test('content quality is based on guides, conditions and paired verified examples, not paper use',context=>{
 const gaps=JSON.parse(fs.readFileSync(new URL('./fixtures/content-gaps-226cd5681a34.json',import.meta.url)));
 const identities=independentQuestionKeys(Object.values(content.terms).flatMap(t=>t.questions));
 const confirmed=taughtProfile(content.terms);
 for(const t of Object.values(content.terms)){
  const incomplete={};
  for(const m of t.methods){
   const questions=t.questions.filter(q=>q.methodId===m.id||m.lessonQuestionIds?.includes(q.id));
   const quality=methodQuality(m,questions,identities);
   if(!quality.ready){
    const failed=quality.checks.filter(([,ok])=>!ok).map(([name])=>name);
    assert.ok(failed.length,m.id);incomplete[m.id]=failed;
   }
   assert.ok(m.fullBookReviewed===false||m.fullBookReviewed===undefined);
   assert.equal(quality.scopeReviewed,false);
   assert.deepEqual(missingPrerequisites(content.terms,t.id,m,confirmed,'2026'),[],m.id);
   // Display position and prerequisite order differ for the revised 15-12 method.
   for(const ref of methodReferences(m,t.id).filter(r=>r.term===t.id)){
    const target=t.methods.find(x=>x.id===ref.id);
    if(m.routePosition!=null&&target.routePosition>=m.routePosition){
     assert.equal(t.id+':'+m.id,'7b:15-12');assert.ok(['15-13','15-15','15-16'].includes(ref.id));
     const absent=structuredClone(confirmed);
     absent.taught['2026:7b']=absent.taught['2026:7b'].filter(id=>id!==ref.id);
     assert.ok(missingPrerequisites(content.terms,t.id,m,absent,'2026').some(r=>r.id===ref.id));
    }
   }
  }
  if(Object.keys(incomplete).length)context.diagnostic(`${t.id} 有 ${Object.keys(incomplete).length} 个方法尚未通过配套完整性检查。`);
  assert.deepEqual(incomplete,gaps[t.id].methods,`${t.id}: review changes to each incomplete method`);
  for(const q of t.questions.filter(q=>q.id.startsWith('R26-'))){assert.equal(q.source.kind,'adapted');assert.equal(q.source.referenceOnly,true);assert.ok(q.steps.length>=3);}
 }
});
test('invalid scopes reject rather than widening selection or accepting hidden choices',()=>{
 for(const opts of [{chapterIds:[99]},{selectionMode:'bad'},{chapterIds:'1'},{selectionMode:'taught',methodIds:['1-01']}])assert.throws(()=>buildPaper({...input,...opts},profile));
 const unverified=structuredClone(content.terms['6a']);unverified.questions.forEach(q=>{q.verified=false;});assert.equal(selectionPreview(unverified,input,profile).available,0);
 const geometry={...input,chapterIds:[4],methodIds:['4-18'],taughtOnly:false};assert.throws(()=>buildPaper(geometry,{...profile,taught:{}}),/先修/);
});
