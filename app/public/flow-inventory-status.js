import {questionDiagnostics,questionReferences,methodReferences,visibleTerm} from './flow-contract.js';
// The editorial inventory is historical evidence. Current admission is a separate
// derived value, resolved by stable record ID, never by a shared parent/source key.
export function inventoryAvailability(record,term,catalogs){
 const question=catalogs[term]?.questions.find(q=>q.id===record.id);
 const diagnostics=[];
 if(!question)return {state:'not-published',label:'当前内容未接入，不能出题',questionId:record.id,diagnostics:[{path:`inventory.${term}.reviewedLocations[${record.id}].id`,message:'当前题库未找到相同稳定题目ID；原账本接入标记不代表当前可用。'}]};
 diagnostics.push(...questionDiagnostics(question,term));
 const visited=new Set(),active=new Set();
 function visit(ref){
  const key=`${ref.term}:${ref.id}`,m=catalogs[ref.term]?.methods.find(m=>m.id===ref.id);
  if(ref.unresolved||!m){diagnostics.push({path:ref.path,message:ref.reason||'必要方法不存在'});return;}
  if(!visibleTerm(ref.term,catalogs[ref.term])||m.enabled===false){diagnostics.push({path:ref.path,message:'必要方法暂不开放'});return;}
  if(active.has(key)){diagnostics.push({path:ref.path,message:'必要方法先修形成循环'});return;}
  if(visited.has(key))return;active.add(key);
  for(const next of methodReferences(m,ref.term))visit(next);
  active.delete(key);visited.add(key);
 }
 for(const ref of questionReferences(question,term))visit(ref);
 if(!visibleTerm(term,catalogs[term]))diagnostics.push({path:`terms.${term}`,message:'册别暂不开放'});
 if(diagnostics.length)return {state:'quarantined',label:'内容隔离，不能出题',questionId:question.id,diagnostics};
 if(question.teacherOnly===true||question.notForUniqueChoiceScoring===true)return {state:'teacher-only',label:'仅教师讲解，不进入试卷',questionId:question.id,diagnostics:[]};
 return {state:'admitted',label:'当前内容已准入；出题仍需已讲、先修与配额检查',questionId:question.id,diagnostics:[]};
}
export function inventoryPageView(page,catalogs){
 return {...page,reviewedLocations:(page.reviewedLocations||[]).map(record=>({...record,currentAvailability:inventoryAvailability(record,page.term||page.book?.split('-')[0],catalogs)}))};
}
