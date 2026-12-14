import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {content,buildPaper,studentView,strategy} from '../flow.mjs';
import {freezeQuestion} from '../flow-snapshot.mjs';
import {quotaPreview,selectionPreview,independentQuestionKeys,missingPrerequisites,questionReadinessDiagnostics} from '../public/flow-selection.js';
import {questionDiagnostics,questionPublishable,sha256,stableJSON,isMethodTaught,methodReferences} from '../public/flow-contract.js';
import {taughtProfile} from './teaching-fixture.mjs';
const state=(c=content.terms)=>taughtProfile(c);
const request=(mid='13-18',stage='immediate',count=1)=>({year:'2026',purpose:'check',maxLevel:4,checkStage:stage,quotaRows:[{term:'7a',chapterIds:[Number(mid.split('-')[0])],methodIds:[mid],version:'mixed',count}]});
const clone=()=>structuredClone(content.terms);
const fresh=q=>({...structuredClone(q),id:'SYN-'+q.id,verification:{...q.verification,status:'verified',formulaTranscriptionChecked:true,figureTranscriptionChecked:true}});
test('cross-term strings unblock real 13-18 immediately and delayed only after every prerequisite is taught',()=>{
 for(const stage of ['immediate','delayed']){
  const p=state(),opts=request('13-18',stage);assert.equal(quotaPreview(content.terms,opts,p).canGenerate,true);assert.equal(buildPaper(opts,p).items.length,1);
  p.taught['2026:7b']=p.taught['2026:7b'].filter(id=>id!=='15-05');assert.equal(quotaPreview(content.terms,opts,p).canGenerate,false);
  p.taught['2026:7b'].push('15-05');p.taught['2026:6a']=p.taught['2026:6a'].filter(id=>id!=='3-04');assert.equal(quotaPreview(content.terms,opts,p).canGenerate,false);
 }
 const method=content.terms['7a'].methods.find(m=>m.id==='13-18');
 const asStrings={...method,prerequisiteRefs:method.prerequisiteRefs.map(r=>`${r.term}:${r.id}`)};
 assert.deepEqual(methodReferences(asStrings,'7a'),methodReferences(method,'7a'));
 const opts=request();opts.quotaRows[0].methodIds=[];assert.ok(!quotaPreview(content.terms,opts,state()).rows[0].methodIds.includes('13-18'));
});
test('full-bank teacher-only bridge keeps one capacity through both selection interfaces',()=>{
 const c=clone(),base={methodId:'10-01',prompt:'x+1, x=2',answer:'3',level:1,verified:true,
  source:{term:'7a',book:'normal',kind:'original'},
  verification:{status:'verified',mathIndependent:true,sourceVisual:true,publisherAnswerChecked:true,formulaTranscriptionChecked:true}};
 const q=(id,sourceKey,parent,more={})=>({...base,id,sourceKey,exposureGroup:parent,sourceIdentity:id,sourceAliases:[],parentQuestionKey:null,familyId:null,role:'practice',checkStage:'immediate',...more});
 c['7a'].questions=[q('A','source-a','parent-a'),q('B','source-b','parent-b',{sourceAliases:['source-a'],teacherOnly:true}),q('C','source-c','parent-b')];
 const preview=quotaPreview(c,request('10-01','immediate',2),state(c));assert.deepEqual(preview.rows[0].eligible.map(q=>q.id),['A','C']);assert.equal(preview.available,1);assert.equal(preview.allocated,1);assert.equal(preview.canGenerate,false);
 const legacy=selectionPreview(c['7a'],{term:'7a',year:'2026',purpose:'check',methodIds:['10-01'],maxLevel:4,count:2,checkStage:'immediate'},state(c),c);assert.equal(legacy.available,1);assert.equal(legacy.canGenerate,false);
});
test('all source aliases, same-as, same-source, family and cross-term bridge edges are retained',()=>{
 const qs=[{id:'A',sourceKey:'sa',familyId:'family'},{id:'B',sourceKey:'sb',familyId:'family',teacherOnly:true,relations:[{type:'same-as',targetId:'C'}]},{id:'C',sourceKey:'sc',relations:[{type:'same-source',targetId:'sd'}]},{id:'D',sourceKey:'sd'}];
 assert.equal(new Set(independentQuestionKeys(qs).values()).size,1);
});
test('malformed or unresolved references diagnose their exact method/question field and never disappear',()=>{
 const c=clone(),m=c['7a'].methods.find(m=>m.id==='10-01');delete m.prerequisiteRefs;m.prerequisites=['missing-method'];
 const v=quotaPreview(c,request('10-01'),state(c));assert.equal(v.canGenerate,false);assert.ok(v.blockers.some(x=>x.includes('prerequisites[0]')));
 m.prerequisites=[];
 const q=fresh(c['7a'].questions.find(q=>q.methodId==='10-01'&&q.role==='practice'&&q.checkStage!=='delayed'));
 q.requiredMethods=[{term:'7b'}];c['7a'].questions.push(q);
 const x=quotaPreview(c,request('10-01'),state(c));assert.equal(x.canGenerate,true);
 assert.ok(x.rows[0].contentDiagnostics.some(d=>d.questionId===q.id&&d.path.includes('requiredMethods[0]')));
 assert.ok(!x.selected.some(chosen=>chosen.id===q.id));
 c['7a'].questions=[q];assert.equal(quotaPreview(c,request('10-01'),state(c)).canGenerate,false);
 q.requiredMethods=['7b:15-05'];const p=state(c);p.taught['2026:7b']=[];assert.ok(questionReadinessDiagnostics(q,c,'7a',p,'2026').length>0);
 m.prerequisites=['can read text'];m.foundationRequirements=['can read text'];assert.equal(methodReferences(m,'7a').length,0);
});
test('strict publication checks reject changed legacy, unknown status, detail contradictions, malformed difficulty, and partial publisher scope',()=>{
 const old=structuredClone(content.terms['6a'].questions[0]);assert.equal(questionPublishable(old,'6a'),true);old.prompt+=' changed';assert.equal(questionPublishable(old,'6a'),false);
 const q=fresh(content.terms['7a'].questions[0]);assert.equal(questionPublishable(q,'7a'),true);
 for(const mutate of [q=>q.verification.status='banana',q=>q.verification.formulaTranscriptionChecked=false,q=>delete q.verification.formulaTranscriptionChecked,q=>q.verification.publisherComparison='conflict',q=>q.level='基础',q=>{q.verification.publisherComparison='partially-matched';delete q.verification.publisherMatchScope;},q=>{q.verification.publisherComparison='partially-matched';delete q.verification.independentlyDerivedScope;},q=>q.contractVersion=2&&delete q.verification,q=>q.publicationStatus='quarantined',q=>q.publicationStatus='banana',q=>q.source.number={},q=>q.chapter=-1]){
  const x=structuredClone(q);mutate(x);assert.ok(questionDiagnostics(x,'7a').length>0);
 }
 assert.equal(sha256(stableJSON(q)),crypto.createHash('sha256').update(stableJSON(q)).digest('hex'));
});
test('hidden grade 9 remains a blocking prerequisite even when its taught marks are forged',()=>{
 const c=clone();c['9a']={id:'9a',chapters:[{id:27}],methods:[{id:'27-01',title:'deferred',chapter:27}],questions:[]};
 c['7a'].methods.find(m=>m.id==='10-01').prerequisiteRefs.push({term:'9a',id:'27-01'});
 const p=state(c),v=quotaPreview(c,request('10-01'),p);assert.equal(v.canGenerate,false);assert.ok(v.blockers.some(x=>x.includes('暂不开放')));
 assert.throws(()=>quotaPreview(c,{...request(),quotaRows:[{term:'9a',chapterIds:[27],methodIds:[],version:'mixed',count:1}]},p),/暂不开放/);
});
test('substantial revision requires explicit current teaching confirmation and split IDs never inherit parents',()=>{
 const c=clone(),m=c['7a'].methods.find(m=>m.id==='10-01'),p=state(c);m.methodRevision='v2';m.requiresRetaught=true;
 assert.equal(isMethodTaught(c,'7a',m,p,'2026'),false);p.taughtRevisions={'2026:7a':{'10-01':'v2'}};assert.equal(isMethodTaught(c,'7a',m,p,'2026'),true);
 m.id='new-child';m.splitFrom='10-01';assert.equal(isMethodTaught(c,'7a',m,p,'2026'),false);
});
test('path diagrams and method snapshots stay immutable after source replacements; bad assets fail before saving',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'momo-assets-test-'));fs.mkdirSync(path.join(root,'diagrams'));const file=path.join(root,'diagrams/a.svg');
 try{
  fs.writeFileSync(file,'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>');
  const q={...structuredClone(content.terms['7a'].questions[0]),diagram:'/diagrams/a.svg'},frozen=freezeQuestion(q,content.terms,{assetRoot:root});
  const p={id:'saved',createdAt:'2026-12-01',options:{term:'7a',year:'2026'},items:[frozen]},before=JSON.stringify(studentView(p));
  fs.writeFileSync(file,'replacement');q.prompt='new';q.answer='new';assert.equal(JSON.stringify(studentView(p)),before);assert.ok(frozen.resourceSnapshot.diagram.sha256);assert.ok(frozen.methodSnapshot.title);
  const m=content.terms['7a'].methods.find(m=>m.id===q.methodId),title=m.title;try{m.title='changed';assert.equal(strategy({...state(),papers:[p]},'7a','2026').methods[0].title,frozen.methodSnapshot.title);}finally{m.title=title;}
  assert.throws(()=>freezeQuestion({...q,diagram:'/diagrams/missing.svg'},content.terms,{assetRoot:root}),/不存在/);
  assert.throws(()=>freezeQuestion({...q,diagram:'/book-pages/answers.svg'},content.terms,{assetRoot:root}),/学生图形/);
  assert.throws(()=>freezeQuestion({...q,diagramSha256:'incorrect'},content.terms,{assetRoot:root}),/SHA-256/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('legacy foundation prose is exempt only for the exact application-owned method record',()=>{
 const old=JSON.parse(fs.readFileSync(new URL('./fixtures/pre-grade7-content.json',import.meta.url))).terms['6a'].methods[0];assert.equal(methodReferences(old,'6a').length,0);
 old.title+=' revised';const refs=methodReferences(old,'6a');assert.ok(refs.length>0);assert.ok(refs.some(r=>r.unresolved));
 old.foundationRequirements=[...old.prerequisites];assert.equal(methodReferences(old,'6a').length,0);
});
