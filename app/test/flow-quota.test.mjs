import {test} from 'node:test';
import assert from 'node:assert/strict';
import {content,buildPaper,normalizeOptions,strategy,studentView} from '../flow.mjs';
import {quotaPreview,questionHistory} from '../public/flow-selection.js';
const profile=()=>({taught:Object.fromEntries(Object.entries(content.terms).map(([term,t])=>[`2026:${term}`,t.methods.map(m=>m.id)])),papers:[],results:{},imports:[]});
const input={year:'2026',purpose:'check',maxLevel:4,quotaRows:[{term:'6a',chapterIds:[1,3],methodIds:[],version:'enhanced',count:7,taughtOnly:true},{term:'6b',chapterIds:[5,6],methodIds:[],version:'normal',count:3,taughtOnly:true}],repeatPolicy:'new-only',order:'easy',includeAdapted:true};
test('mixed quota is exactly 7+3, preview agrees with build, versions and independent difficulty hold',()=>{
 const state=profile(),preview=quotaPreview(content.terms,input,state),paper=buildPaper(input,state);
 assert.equal(preview.canGenerate,true);assert.equal(paper.items.length,10);assert.equal(paper.options.term,'mixed');
 for(const [i,count] of [7,3].entries())assert.equal(paper.items.filter(q=>q.quotaRowIndex===i).length,count);
 assert.deepEqual(paper.items.map(q=>q.id).sort(),preview.selected.map(q=>q.id).sort());
 assert.ok(paper.items.every(q=>q.source.term===(q.quotaRowIndex?'6b':'6a')&&q.source.book===(q.quotaRowIndex?'normal':'enhanced')));
 assert.equal(new Set(paper.items.map(q=>q.sourceKey)).size,10);
 assert.ok(paper.items.every((q,i)=>!i||paper.items[i-1].level<=q.level));
 const low=quotaPreview(content.terms,{...input,maxLevel:1},state);assert.ok(low.selected.every(q=>q.level<=1));
 assert.ok(!Object.hasOwn(studentView(paper).items[0],'methodId'));
});
test('taught scope is mandatory per year and term; old opt-out cannot bypass gates',()=>{
 const p=profile();p.taught['2026:6b']=[];
 const view=quotaPreview(content.terms,input,p);assert.equal(view.canGenerate,false);assert.equal(view.rows[1].available,0);
 assert.equal(quotaPreview(content.terms,{...input,quotaRows:input.quotaRows.map(r=>({...r,taughtOnly:false}))},p).canGenerate,false);
 const geometry={...input,quotaRows:[{term:'6a',chapterIds:[4],methodIds:['4-18'],version:'enhanced',count:1,taughtOnly:false}]};
 assert.throws(()=>buildPaper(geometry,{...p,taught:{}}),/先讲完/);
 assert.equal(quotaPreview(content.terms,{...input,year:'2027'},p).canGenerate,false);
});
test('strict versions, adaptation opt-out, positive quotas and hidden methods are validated',()=>{
 const state=profile(),base={...input,quotaRows:[{...input.quotaRows[1],count:5,version:'mixed'}],includeAdapted:false};
 const preview=quotaPreview(content.terms,base,state);assert.ok(preview.selected.every(q=>q.source.kind!=='adapted'));
 assert.ok(preview.rows[0].eligible.some(q=>q.source.book==='normal'));assert.ok(preview.rows[0].eligible.some(q=>q.source.book==='enhanced'));
 for(const row of [{version:'normal'},{version:'mixed'},{count:0},{count:1.5},{chapterIds:[]},{chapterIds:[99]},{methodIds:['4-01']}])assert.throws(()=>normalizeOptions({...input,quotaRows:[{...input.quotaRows[0],...row}]}));
 assert.throws(()=>normalizeOptions({...input,repeatPolicy:'bad'}));
 assert.throws(()=>normalizeOptions({...input,quotaRows:[{...input.quotaRows[0],count:100},{...input.quotaRows[1],count:1}]}));
});
test('both terms block untaught selected chapters despite enough questions elsewhere, then unblock after teaching',()=>{
 for(const term of ['6a','6b']){
  const state=profile(),cat=content.terms[term],missing=cat.methods.find(m=>!m.requiresTaughtPrerequisites),chapters=cat.chapters.map(c=>c.id);
  state.taught[`2026:${term}`]=state.taught[`2026:${term}`].filter(id=>id!==missing.id);
  const options={...input,quotaRows:[{term,chapterIds:chapters,methodIds:[],version:term==='6a'?'enhanced':'normal',count:3,taughtOnly:false}]};
  const before=structuredClone(state),preview=quotaPreview(content.terms,options,state);
  assert.equal(preview.canGenerate,false);assert.equal(preview.rows[0].allocated,3);
  assert.equal(preview.options.quotaRows[0].taughtOnly,true);
  assert.ok(preview.rows[0].teachingGaps.some(c=>c.chapterId===missing.chapter&&c.methods.some(m=>m.id===missing.id)));
  assert.throws(()=>buildPaper(options,state),/尚未标记已讲/);assert.deepEqual(state,before);
  state.taught[`2026:${term}`].push(missing.id);
  assert.equal(quotaPreview(content.terms,options,state).canGenerate,true);
  assert.equal(buildPaper(options,state).items.length,3);
 }
});
test('missing prerequisites block broad and explicit method scopes even when other stock is sufficient',()=>{
 const state=profile(),gate=content.terms['6a'].methods.find(m=>m.id==='4-18');
 assert.deepEqual(gate.prerequisiteRefs.map(r=>[r.term,r.id]),[['6a','4-16']]);
 state.taught['2026:6a']=state.taught['2026:6a'].filter(id=>id!=='4-16');
 for(const methodIds of [[],[gate.id]]){
  const options={...input,quotaRows:[{...input.quotaRows[0],chapterIds:[4],methodIds,count:1}]};
  const preview=quotaPreview(content.terms,options,state);
  assert.equal(preview.canGenerate,false);
  assert.ok(preview.rows[0].prerequisiteGaps.some(g=>g.methodId===gate.id));
  assert.throws(()=>buildPaper(options,state),/先讲完/);
 }
});
test('overlapping rows cannot double-count stock or silently produce a short paper',()=>{
 const row={term:'6a',chapterIds:[4],methodIds:['4-06'],version:'enhanced',count:2,taughtOnly:true};
 const opts={...input,quotaRows:[row,row]},state=profile(),preview=quotaPreview(content.terms,opts,state);
 assert.deepEqual(preview.rows.map(r=>r.available),[2,2]);assert.equal(preview.allocated,2);assert.equal(preview.canGenerate,false);
 assert.equal(preview.rows.reduce((n,r)=>n+r.shortfall,0),2);assert.throws(()=>buildPaper(opts,state),/缺1题/);
 const single=quotaPreview(content.terms,{...opts,quotaRows:[{...row,count:4}]},state);assert.equal(single.rows[0].shortfall,2);
});
test('quota rows require objects and literal supported term strings before catalog lookup',()=>{
 const row={...input.quotaRows[0],chapterIds:[1],version:'mixed',count:1,taughtOnly:false};
 const invalidRows=[null,[],Object.assign([],{...row,term:'6a',version:'enhanced'}),'6a',42,
  ...[['6a'],['6b'],{toString:'6a'},new String('6a'),null,6,'6c'].map(term=>({...row,term}))];
 for(const invalid of invalidRows){
  const options={...input,quotaRows:[invalid]};
  assert.throws(()=>normalizeOptions(options),{status:400});
  assert.throws(()=>quotaPreview(content.terms,options,profile()),{status:400});
  assert.throws(()=>buildPaper(options,profile()),{status:400});
 }
 assert.equal(normalizeOptions({...input,quotaRows:[{...row,term:'6a',version:'enhanced'}]}).term,'6a');
 assert.equal(normalizeOptions({...input,quotaRows:[{...input.quotaRows[1],term:'6b',version:'mixed'}]}).term,'6b');
});
test('repeat rules use same profile/year across old and mixed papers plus imports',()=>{
 const state=profile(),first=buildPaper(input,state);state.papers.push(first);
 const fresh=buildPaper(input,state);assert.ok(fresh.items.every(q=>!first.items.some(p=>p.sourceKey===q.sourceKey)));
 for(const term of ['6a','6b'])assert.equal(questionHistory(state,term,'2026').size,term==='6a'?7:3);
 const only={...input,quotaRows:[{...input.quotaRows[0],chapterIds:[4],methodIds:['4-06'],count:2}]};
 const old=buildPaper({...only,repeatPolicy:'allow'},state);state.papers.push(old);
 assert.throws(()=>buildPaper(only,state),/缺/);
 for(const repeatPolicy of ['prefer-new','allow'])assert.equal(buildPaper({...only,repeatPolicy},state).items.length,2);
 assert.equal(buildPaper(only,profile()).items.length,2);
 state.taught['2027:6a']=[...state.taught['2026:6a']];
 assert.throws(()=>buildPaper({...only,year:'2027',quotaRows:only.quotaRows.map(r=>({...r,taughtOnly:false}))},state),/缺/);
 const imported=profile();imported.imports=[{term:'6a',year:'2026',sourceKeys:old.items.map(q=>q.sourceKey)}];assert.throws(()=>buildPaper(only,imported),/缺/);
});
const tiny=(questions)=>({'6a':{chapters:[{id:1,title:'one'}],methods:['A','B'].map((id,i)=>({id,title:id,chapter:1,routePosition:i,prerequisites:[]})),questions:questions.map(([id,methodId])=>({id,methodId,prompt:'Synthetic test question',answer:'Synthetic test answer',sourceKey:id,methodIds:[methodId],verified:true,verification:{mathIndependent:true,sourceVisual:true,publisherAnswerChecked:true,formulaTranscriptionChecked:true,status:'verified'},level:1,role:'practice',source:{term:'6a',book:'enhanced',kind:'original'}}))}});
const tinyState=()=>({...profile(),taught:{'2026:6a':['A','B']}});
const tinyOpts=(rows)=>({...input,quotaRows:rows.map(r=>({term:'6a',chapterIds:[1],version:'enhanced',count:1,taughtOnly:false,...r}))});
test('a filtered or historical bridge cannot split a source family into two quota slots',()=>{
 const catalogs=tiny([['left','A'],['right','B'],['bridge','A']]);
 const bridge=catalogs['6a'].questions.at(-1);
 Object.assign(bridge,{verified:false,sourceAliases:['left','right']});
 const state=tinyState(),opts={...tinyOpts([{methodIds:['A']},{methodIds:['B']}]),repeatPolicy:'allow'};
 for(const historical of [false,true]){
  if(historical){catalogs['6a'].questions.pop();state.papers.push({items:[bridge],options:{year:'2025'}});}
  const view=quotaPreview(catalogs,opts,state);
  assert.equal(view.available,1);assert.equal(view.allocated,1);assert.equal(view.canGenerate,false);
 }
});
test('residual matching reallocates broad rows to satisfy narrower rows',()=>{
 const catalogs=tiny([['X','A'],['Z','B']]);const view=quotaPreview(catalogs,tinyOpts([{}, {methodIds:['A']}]),tinyState());
 assert.equal(view.canGenerate,true);assert.equal(view.rows[1].allocated,1);assert.equal(view.selected.find(q=>q.quotaRowIndex===1).id,'X');
});
test('prefer-new maximizes fresh count globally before method diversity and role preference',()=>{
 const catalogs=tiny([['X','A'],['Y','A'],['Z','B']]);const state=tinyState();state.imports=[{term:'6a',year:'2026',sourceKeys:['Y']}];
 const view=quotaPreview(catalogs,{...tinyOpts([{methodIds:['A']},{}]),repeatPolicy:'prefer-new'},state);
 assert.equal(view.canGenerate,true);assert.deepEqual(view.selected.map(q=>q.id).sort(),['X','Z']);
 const balanced=quotaPreview(tiny([['X','A'],['Y','A'],['Z','B']]),tinyOpts([{count:2}]),tinyState());assert.deepEqual(new Set(balanced.selected.map(q=>q.methodId)),new Set(['A','B']));
});
test('mixed results are counted by actual item term and chapter; repeated work stays distinct',()=>{
 const state=profile(),first=buildPaper(input,state),again={...structuredClone(first),id:'F-repeat'};state.papers=[first,again];
 for(const p of state.papers)state.results[p.id]={entries:Object.fromEntries(p.items.map(q=>[q.id,{status:'correct',evidence:''}]))};
 for(const [term,total] of [['6a',14],['6b',6],['all',20]]){const report=strategy(state,term,'2026');assert.equal(report.total,total);assert.equal(report.distinctQuestions,total/2);assert.equal(report.chapters.reduce((n,c)=>n+c.total,0),total);}
});
