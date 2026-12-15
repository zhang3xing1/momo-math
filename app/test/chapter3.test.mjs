import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {content,buildPaper,studentView} from '../flow.mjs';
import {sourcePageImages} from '../public/flow-common.js';
import {independentQuestionKeys,selectionPreview} from '../public/flow-selection.js';
import {taughtProfile} from './teaching-fixture.mjs';

const book=content.terms['6a'];
const questions=new Map(book.questions.map(question=>[question.id,question]));
const additions=book.questions.filter(question=>question.id.startsWith('C3-'));

test('六上第3章：按周和原题号核对跨页、分录小问和合题',()=>{
 const inventory=JSON.parse(readFileSync(new URL('../flow-inventory.json',import.meta.url)));
 const starts=[56,59,64,68,72,77];
 const sections=starts.map(()=>new Set());
 const seen=new Set();
 let units=0;
 for(const page of inventory.pages.filter(page=>page.book==='6a-enhanced'&&page.pdf>=56&&page.pdf<=81)){
  assert.ok(page.reviewedLocations.length);
  for(const row of page.reviewedLocations){
   assert.ok(row.pdfPages.includes(page.pdf));
   const question=questions.get(row.id);
   assert.equal(question.source.kind,'original');
   assert.equal(row.sourceKey,question.sourceKey);
   if(seen.has(row.id))continue;
   seen.add(row.id);
   sections[starts.findLastIndex(start=>start<=page.pdf)].add(Number(row.number));
   units+=row.id==='AX-4-16-1'?2:question.answer.match(/（\d）(?!班)/g)?.length||1;
  }
 }
 sections.forEach((numbers,index)=>assert.deepEqual([...numbers],Array.from({length:index===5?28:26},(_,offset)=>offset+1)));
 assert.equal(seen.size,164);
 assert.equal(units,188);
 assert.ok(additions.every(question=>seen.has(question.id)));
});

test('六上第3章：原选项、题图及教师跨页材料',()=>{
 const choices=additions.filter(question=>question.prompt.includes('A.'));
 assert.equal(choices.length,31);
 for(const question of choices){
  assert.match(question.prompt,/A\..*B\..*C\..*D\./s);
  assert.match(question.answer,/^[ABCD]$/);
 }
 assert.ok(questions.get('C3-68-2').prompt.includes('B. 3×4+x=25.2'));
 const view=studentView({items:additions,options:{},studentPresentationVersion:2});
 assert.equal(view.items.filter(item=>item.diagram?.startsWith('data:image/webp;base64,')).length,10);
 assert.doesNotMatch(JSON.stringify(view),/book-pages|"answer"|"steps"/);
 for(const id of ['C3-56-13','C3-72-12','C3-74-24']){
  const question=questions.get(id),pdf=question.source.pdf;
  assert.deepEqual(sourcePageImages(question),[pdf,pdf+1].map(page=>({pdf:page,image:`/book-pages/6a-enhanced-${page}.webp`})));
 }
});

test('六上第3章：同源互排与模拟检查',()=>{
 const families=independentQuestionKeys(book.questions);
 for(const [original,related] of [['AX-3-10-1','59-3'],['AX-3-13-1','64-3'],['R26-6a-3-18-2','69-17'],
  ['U060-21-1','60-21-2'],['U060-21-1','61-21-3'],['U060-21-1','61-21-4'],['U073-21-2','73-21-1'],['U073-21-2','74-21-3']]){
  assert.ok(families.has(original));
  assert.equal(families.get(original),families.get('C3-'+related));
 }
 const profile=taughtProfile(content.terms);
 for(const [checkStage,capacity] of [['immediate',100],['delayed',60],['any',159]]){
  const options={term:'6a',year:'2026',purpose:'check',count:6,maxLevel:4,methodIds:[],selectionMode:'chapter',chapterIds:[3],taughtOnly:true,checkStage};
  assert.equal(selectionPreview(book,options,profile,content.terms).available,capacity);
  const paper=buildPaper(options,profile);
  assert.equal(new Set(paper.items.map(item=>families.get(item.id))).size,6);
 }
});
