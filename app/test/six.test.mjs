import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {content} from '../flow.mjs';
import {bankRows,basketBody,createBasket} from '../public/flow-six-bank.js';
import {questionBody} from '../public/flow-common.js';
import {independentQuestionKeys,quotaPreview} from '../public/flow-selection.js';
import {taughtProfile} from './teaching-fixture.mjs';

const inventory=JSON.parse(readFileSync(new URL('../flow-inventory.json',import.meta.url)));
const terms=['6a','6b'];
const questions=terms.flatMap(term=>content.terms[term].questions);

test('手选讲解题可重复用于练习，练习只呈现相同题面',()=>{
 const basket=createBasket();
 assert.deepEqual(Object.keys(basket),['teach','practice']);
 const question=questions.find(q=>q.role==='teach');
 basket.teach.add(question.id);
 basket.practice.add(question.id).add(question.id);
 assert.equal(basket.practice.size,1);
 assert.match(basketBody({question},'teach'),/答案与解法/);
 assert.equal(basketBody({question},'practice'),questionBody(question));
 basket.teach.delete(question.id);
 assert.ok(basket.practice.has(question.id));
 assert.equal(createBasket().practice.size,0);
});

test('题库视图按原书大题合并所有已有题，缺页与检索文字不进入自动出卷',()=>{
 const cards=inventory.pages.flatMap(page=>(page.sourceExercises||[])
  .filter(row=>row.pdfPages[0]===page.pdf)
  .map(row=>({...row,book:page.book,sectionTitle:page.sectionTitle})));
 const rows=bankRows(cards,content.terms);
 assert.equal(new Set(rows.map(row=>row.id)).size,rows.length);
 assert.deepEqual(new Set(rows.flatMap(row=>row.items)),new Set(questions));
 assert.equal(rows.filter(row=>row.state==='accepted').length,149);
 assert.equal(rows.filter(row=>row.state==='missing').length,11);
 assert.equal(rows.filter(row=>row.state==='ready').length,274);
 assert.equal(rows.filter(row=>row.state==='scan').length,1613);
 for(const row of rows){
  if(row.state==='adapted')continue;
  if(row.state==='missing'){
   assert.equal(row.scans,undefined);
   assert.deepEqual(row.items,[]);
   continue;
  }
  assert.deepEqual(row.scans.map(scan=>scan.pdf),row.pdfPages);
  for(const scan of row.scans){
   assert.ok(scan.top>=0&&scan.top<scan.bottom&&scan.bottom<=1600);
   assert.equal(scan.image,`/book-pages/${row.book}-${scan.pdf}.webp`);
  }
  if(row.state==='scan')assert.deepEqual(row.items,[]);
 }
 assert.ok(rows.find(row=>row.id==='6a-enhanced-15-11').key.includes('绝对值'));
});

test('六年级三版逐页定位、续页、缺页和参考答案',()=>{
 const answers=new Set();
 let sections=0,totalPages=0;
 for(const [id,count,missing] of [['6a-enhanced',618,0],['6b-normal',836,11],['6b-enhanced',593,0]]){
  const book=inventory.books.find(book=>book.id===id);
  const pages=inventory.pages.filter(page=>page.book===id);
  sections+=book.sections.length;
  totalPages+=pages.length;
  const starts=[];
  for(const page of pages){
   assert.ok(page.sourceExercises.length);
   for(const row of page.sourceExercises){
    assert.ok(row.pdfPages.includes(page.pdf));
    if(row.pdfPages[0]!==page.pdf)continue;
    starts.push(row);
    for(const pdf of row.pdfPages.slice(1)){
     const continuation=pages.find(other=>other.pdf===pdf);
     assert.deepEqual(continuation.sourceExercises.find(other=>other.number===row.number),row);
    }
    if(row.missingSource){
     assert.equal(page.pdf,22);
     assert.deepEqual(row.relatedIds,[]);
     assert.equal(row.marker,undefined);
    }else assert.equal(row.marker.length,2);
    assert.ok(row.answers.length);
    for(const answer of row.answers)answers.add(answer.image);
   }
  }
  assert.equal(starts.length,count);
  assert.equal(starts.filter(row=>row.missingSource).length,missing);
  for(const section of book.sections){
   const numbers=pages.filter(page=>page.sectionTitle===section.title).flatMap(page=>page.sourceExercises.filter(row=>row.pdfPages[0]===page.pdf).map(row=>row.number));
   assert.deepEqual(numbers.sort((left,right)=>left-right),Array.from({length:section.count},(_,index)=>index+1));
  }
 }
 assert.equal(sections,98);
 assert.equal(totalPages,360);
 assert.equal(answers.size,75);
 for(const image of answers)assert.ok(existsSync(new URL('../public'+image,import.meta.url)));
});

test('六年级新录原题与旧题同源互排，自编检查不占原题号',()=>{
 const added=questions.filter(question=>question.id.startsWith('S6-'));
 const originals=added.filter(question=>question.source.kind==='original');
 const variants=added.filter(question=>question.source.kind==='adapted');
 assert.ok(originals.length>=75 && variants.length>=99);
 assert.equal(originals.find(question=>question.id==='S6-6b-normal-9-13').studentWorkspace,'drawing');
 for(const id of ['S6-6b-normal-8-10','S6-6b-normal-9-13']){
  assert.match(originals.find(question=>question.id===id).diagram,/^data:image\/webp;base64,/);
 }
 assert.ok(variants.every(question=>!question.source.pdf&&!question.source.number));
 const families=independentQuestionKeys(questions);
 assert.equal(families.get('S6-6b-normal-8-2'),families.get('R26-6b-ratio-variation-1'));
 for(const question of originals){
  const {term,book,pdf,number}=question.source;
  const page=inventory.pages.find(page=>page.book===term+'-'+book&&page.pdf===pdf);
  const row=page.sourceExercises.find(row=>row.number===Number(number));
  assert.ok(row.relatedIds.includes(question.id));
  for(const id of row.relatedIds)assert.equal(families.get(id),families.get(question.id));
 }
});

test('六年级全部方法在即时和隔次检查都有独立候选',()=>{
 const profile=taughtProfile(content.terms);
 assert.equal(terms.reduce((sum,term)=>sum+content.terms[term].methods.length,0),153);
 for(const term of terms){
  const methods=content.terms[term].methods;
  const methodIds=methods.map(method=>method.id);
  const chapterIds=[...new Set(methods.map(method=>method.chapter))];
  for(const checkStage of ['immediate','delayed']){
   const preview=quotaPreview(content.terms,{year:'2026',purpose:'check',checkStage,maxLevel:4,repeatPolicy:'new-only',
    quotaRows:[{term,chapterIds,methodIds,version:term==='6a'?'enhanced':'mixed',count:1}]},profile);
   assert.deepEqual(new Set(preview.rows[0].eligible.map(question=>question.methodId)),new Set(methodIds));
  }
 }
});
