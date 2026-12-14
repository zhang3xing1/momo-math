import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {content} from '../flow.mjs';
import {inventoryAvailability,inventoryPageView} from '../public/flow-inventory-status.js';
const inventory=JSON.parse(fs.readFileSync(new URL('../flow-inventory.json',import.meta.url)));
const fixture=(id)=>{
 const catalogs=structuredClone(content.terms),page=inventory.pages.find(p=>p.reviewedLocations?.some(q=>q.id===id));
 assert.ok(page,id);const record=page.reviewedLocations.find(q=>q.id===id),q=catalogs[page.term].questions.find(q=>q.id===id);assert.ok(q,id);
 return {catalogs,page,record,q};
};
test('old positive inventory flags cannot override current quarantine for exponent erratum or metadata conflicts',()=>{
 for(const [id,code] of [['7a-normal-pdf39-q14-s3','known-transcription-error'],['7a-enhanced-pdf67-q20','known-verification-conflict']]){
  const {catalogs,page,record,q}=fixture(id);assert.equal(record.eligibleForApplication,true);assert.equal(record.formulaAndMathChecked,true);const before=JSON.stringify(page);
  q.publicationStatus='quarantined';q.enabled=false;q.externalDiagnostics=[{code,path:`questions.${id}`,message:'必须由内容线依据原页重新审核'}];
  const state=inventoryAvailability(record,page.term,catalogs);assert.equal(state.state,'quarantined');assert.match(state.label,/内容隔离.*不能出题/);assert.ok(state.diagnostics.some(d=>d.path.includes(id)));
  const view=inventoryPageView(page,catalogs),saved=view.reviewedLocations.find(q=>q.id===id);assert.equal(saved.eligibleForApplication,true);assert.equal(saved.formulaAndMathChecked,true);assert.equal(saved.currentAvailability.state,'quarantined');assert.equal(JSON.stringify(page),before);
 }
});
test('stable item mapping never borrows sibling-parent admission and keeps teacher-only separate',()=>{
 const {catalogs,page,record,q}=fixture('7a-normal-pdf39-q14-s3');catalogs[page.term].questions=catalogs[page.term].questions.filter(x=>x.id!==q.id);catalogs[page.term].questions.push({...q,id:'sibling',subquestion:'2',sourceKey:record.sourceKey});
 assert.equal(inventoryAvailability(record,page.term,catalogs).state,'not-published');
 const t=fixture('7a-normal-pdf87-q10');assert.equal(inventoryAvailability(t.record,t.page.term,t.catalogs).state,'teacher-only');
});
test('current content admission and historical inventory assessment remain distinct',()=>{
 const {catalogs,page,record}=fixture('7a-normal-pdf39-q12'),before=JSON.stringify(record);record.eligibleForApplication=false;const status=inventoryAvailability(record,page.term,catalogs);assert.equal(status.state,'admitted');assert.match(status.label,/已讲.*配额/);record.eligibleForApplication=true;assert.equal(JSON.stringify(record),before);
});
