import {methodReferences,questionReferences,questionDiagnostics,questionPublishable,isMethodTaught,visibleTerm} from './flow-contract.js';
// Shared by the browser preview and server selection; no profile writes here.
const array=value=>Array.isArray(value)?value:[];
const error=message=>Object.assign(Error(message),{status:400});
export const termLabel=term=>({'6a':'六年级上','6b':'六年级下','7a':'七年级上','7b':'七年级下','8a':'八年级上','8b':'八年级下','9a':'九年级上','9b':'九年级下',mixed:'跨册混合',all:'全部册别'}[term]||term);
// Resolve real method references across books. Descriptive readiness conditions remain
// visible in the guide; they are never converted into fabricated teaching records.
export function missingPrerequisites(catalogs,term,method,profile,year){
 const missing=new Map(),visited=new Set(),active=new Set();
 function visit(t,m){
  const own=`${t}:${m.id}`;if(visited.has(own))return;active.add(own);
  if(!catalogs[t]?.chapters?.some(c=>c.id===m.chapter))missing.set(own+':chapter',{term:t,id:m.id,title:m.title,unresolved:true,path:`terms.${t}.methods[${m.id}].chapter`,reason:'方法章节不在册别目录'});
  for(const ref of methodReferences(m,t)){
   const key=`${ref.term}:${ref.id}`,target=catalogs[ref.term]?.methods.find(x=>x.id===ref.id);
   if(ref.unresolved||!target){missing.set(ref.path,{...ref,title:ref.id,unresolved:true,reason:ref.reason||'显式先修方法不存在'});continue;}
   if(active.has(key)){missing.set(key,{...ref,title:target.title,unresolved:true,reason:'先修引用形成循环'});continue;}
   if(!visibleTerm(ref.term,catalogs[ref.term])||target.enabled===false)missing.set(key,{...ref,title:target.title,unresolved:true,reason:'先修内容暂不开放'});
   else if(!isMethodTaught(catalogs,ref.term,target,profile,year))missing.set(key,{...ref,title:target.title,reason:'先修尚未讲完或实质修订后需要重新确认'});
   visit(ref.term,target);
  }
  active.delete(own);visited.add(own);
 }
 visit(term,method);return [...missing.values()];
}
export function exposureHistory(profile,questions=[]){
 const records=new Map();
 const saved=[...(profile.papers||[]).flatMap(p=>p.items||[]),...(profile.exposures||[]).flatMap(event=>event.question?[event.question]:[])];
 for(const paper of profile.papers||[])for(const q of paper.items||[])if(q.sourceKey){records.set(q.sourceKey,{kind:'paper',year:paper.options.year});for(const key of array(q.sourceAliases))records.set(key,{kind:'paper'});if(q.exposureGroup)records.set('group:'+q.exposureGroup,{kind:'paper'});}
 for(const row of profile.imports||[])for(const key of row.sourceKeys||[])records.set(key,{kind:'import',year:row.year});
 for(const row of profile.exposures||[])records.set(row.sourceKey,row);
 if(!records.size)return records;
 // Expand only known source/parent relationships, including bridges retained in
 // saved snapshots. A source-page exposure remains explicit, never inferred.
 const linked=[...saved,...questions].filter(q=>q.sourceKey),identities=independentQuestionKeys(linked);
 const seen=new Set(linked.filter(q=>questionSeen(records,q)).map(q=>identities.get(q.id)));
 for(const q of linked)if(seen.has(identities.get(q.id))){
  records.set(q.sourceKey,{kind:'related-source'});
  for(const key of array(q.sourceAliases))records.set(key,{kind:'related-source'});
  if(q.exposureGroup)records.set('group:'+q.exposureGroup,{kind:'related-source'});
 }
 return records;
}
export function questionSeen(history,q){
 const pages=Array.isArray(q.sourcePages)?q.sourcePages:[q.source?.pdf];
 return history.has(q.sourceKey)||(array(q.sourceAliases)).some(key=>history.has(key))||Boolean(q.exposureGroup&&history.has('group:'+q.exposureGroup))||array(q.exposurePageKeys).some(key=>history.has(key))||pages.some(page=>q.source&&history.has(`page:${q.source.term}-${q.source.book}:${page}`));
}
// A full source question and its subquestions are one independent exposure unit.
// Union also links duplicate editions so neither shared source nor shared parent
// can be counted twice in the same newly generated paper.
export function independentQuestionKeys(questions){
 const parents=new Map();
 const root=key=>{
  if(!parents.has(key))parents.set(key,key);
  while(parents.get(key)!==key){parents.set(key,parents.get(parents.get(key)));key=parents.get(key);}
  return key;
 };
 const relationTypes={
  duplicate:'id',duplicateOf:'id','same-as':'id',sameAs:'id',alias:'id','cross-page':'id',crossPageOf:'id',
  'adapted-from':'id',adaptedFrom:'id',adaptation:'id','same-source':'source','source-alias':'source',sameSource:'source',
  'same-parent':'group',sameParent:'group',exposure:'group','confirmed-source-group':'review'
 };
 for(const q of questions){
  const keys=[];
  const add=(prefix,value)=>{
   if(prefix==='id'&&value&&typeof value==='object')value=value.id||value.questionId;
   if(typeof value==='string'&&value.trim())keys.push(prefix+':'+value.trim());
  };
  for(const value of [q.id,q.stableId,q.duplicateOf,q.canonicalId,q.originId,q.crossPageOf,q.adaptedFrom,q.adaptation?.from,...array(q.aliases),...array(q.sameAs)])add('id',value);
  for(const value of [q.sourceKey,q.source?.sourceKey,...array(q.sourceAliases)])add('source',value);
  for(const value of [q.sourceIdentity,q.exposureGroup,q.parentId,q.parentQuestionKey,q.sourceQuestionId])add('group',value);
  add('family',q.familyId);
  for(const value of array(q.confirmedSameSourceGroups))add('review',value);
  for(const relation of array(q.relations)){
   const prefix=relation&&relationTypes[relation.type||relation.kind||relation.relation];
   if(prefix)add(prefix,relation.target??relation.targetId??relation.questionId??relation.sourceKey??relation.id);
  }
  if(keys.length){
   const first=root(keys[0]);
   for(const key of keys)parents.set(root(key),first);
  }
 }
 return new Map(questions.map(q=>[q.id,root('id:'+q.id)]));
}
export const profileQuestionKeys=(catalogs,profile)=>independentQuestionKeys([...(profile.papers||[]).flatMap(p=>p.items||[]),...Object.values(catalogs).flatMap(t=>t.questions)]);
export function questionReadinessDiagnostics(q,catalogs,term,profile,year){
 const gaps=[];
 for(const ref of questionReferences(q,term)){
  const m=catalogs[ref.term]?.methods.find(m=>m.id===ref.id);
  if(ref.unresolved||!m){gaps.push({...ref,unresolved:true,reason:ref.reason||'题目必要方法不存在'});continue;}
  if(m.enabled===false||!visibleTerm(ref.term,catalogs[ref.term]))gaps.push({...ref,unresolved:true,reason:'必要方法暂不开放'});
  else if(!isMethodTaught(catalogs,ref.term,m,profile,year))gaps.push({...ref,reason:'必要方法尚未讲完或需要重新确认'});
  gaps.push(...missingPrerequisites(catalogs,ref.term,m,profile,year));
 }
 return gaps;
}
function stageMatches(q,options){
 if(options.checkStage==='any'||options.purpose==='review'&&options.checkStage===undefined)return true;
 return options.checkStage==='delayed'?q.checkStage==='delayed':q.checkStage!=='delayed';
}
function lectureOrigins(methods,identities){
 return new Set(methods.flatMap(m=>m.lectureExclusionIds??m.teach??[]).map(id=>identities.get(id)).filter(Boolean));
}
function paperInventory(catalogs,term,scopeIds,options,profile,identities,excluded,version='mixed',pending){
 const methods=new Set(scopeIds),questions=[],diagnostics=[];
 const paperOff=new Set(profile.bankPolicy?.paperOff);
 for(const q of catalogs[term].questions){
  if(!methods.has(q.methodId)||!stageMatches(q,options)||q.level>options.maxLevel)continue;
  if(version!=='mixed'&&q.source?.book!==version)continue;
  if(options.includeAdapted===false&&(q.source?.book==='adapted'||['adapted','authored'].includes(q.source?.kind)))continue;
  if(options.purpose!=='review'&&q.role==='diagnostic')continue;
  if(paperOff.has(q.id)){
   diagnostics.push({term,questionId:q.id,path:q.id,kind:'paper-off',message:'当前档案已在题库管理中关闭此题的出卷用途。'});
   continue;
  }
  const publication=questionDiagnostics(q,term);
  if(publication.length){diagnostics.push(...publication);continue;}
  if(q.teacherOnly===true||q.notForUniqueChoiceScoring===true)continue;
  if(options.purpose!=='review'&&excluded.has(identities.get(q.id))){
   diagnostics.push({term,questionId:q.id,path:q.id,kind:'lecture-source',message:'所选方法的讲题或同源变体，独立检查不计入库存。'});
   continue;
  }
  const missing=questionReadinessDiagnostics(q,catalogs,term,profile,options.year);
  if(missing.length){
   if(pending && missing.every(gap=>!gap.unresolved)) pending.push({question:q,missing});
   else diagnostics.push(...missing.map(gap=>({term,questionId:q.id,path:gap.path,message:(gap.unresolved?'题库引用待修正：':'')+gap.reason,kind:'required-method'})));
   continue;
  }
  questions.push(q);
 }
 return {questions,diagnostics};
}
export function resolveScope(catalog,options,taught){
 const mode=options.selectionMode||'methods',chapters=options.chapterIds||[],explicit=options.methodIds||[];
 if(!['taught','chapter','chapters','methods'].includes(mode))throw error('出卷范围无效。');
 if(!Array.isArray(chapters)||chapters.some(c=>!catalog.chapters.some(x=>x.id===c)))throw error('章节范围无效。');
 if(mode==='chapter'&&chapters.length!==1)throw error('本章练习请选择一个章节。');
 if(mode==='chapters'&&!chapters.length)throw error('合卷请至少选择一个章节。');
 let targets=catalog.methods.filter(m=>m.enabled!==false&&(explicit.length||(m.defaultInRoute??!m.routeExtension)));
 if(mode==='chapter'||mode==='chapters'){
  targets=targets.filter(m=>chapters.includes(m.chapter));
  if(explicit.some(id=>!targets.some(m=>m.id===id)))throw error('勾选方法超出所选章节，请重新选择。');
  if(explicit.length)targets=targets.filter(m=>explicit.includes(m.id));
 }else if(mode==='taught'){
  if(explicit.length)throw error('已讲内容范围不接受隐藏的方法勾选。');
  targets=targets.filter(m=>taught.includes(m.id));
 }else targets=targets.filter(m=>(explicit.length?explicit:taught).includes(m.id));
 const ids=targets.map(m=>m.id),chapterIds=catalog.chapters.filter(c=>targets.some(m=>m.chapter===c.id)).map(c=>c.id);
 const title=mode==='taught'?'已讲内容':mode==='methods'?'指定方法':(mode==='chapter'?'本章练习':'指定章节合卷')+' · '+catalog.chapters.filter(c=>chapters.includes(c.id)).map(c=>'第'+c.id+'章').join('、');
 return {targets,ids,chapterIds,title};
}
export function questionHistory(profile,term,year){
 const records=new Map();
 for(const p of profile.papers||[]){
  if(p.options.year!==year)continue;
  for(const q of p.items){
   if(term&&term!=='all'&&(q.source?.term||p.options.term)!==term)continue;
   if(!records.has(q.sourceKey))records.set(q.sourceKey,{question:q,appearances:[],imported:false});
   records.get(q.sourceKey).appearances.push({paperId:p.id,createdAt:p.createdAt,purposeTitle:p.purposeTitle,result:profile.results?.[p.id]?.entries?.[q.id]?.status||''});
  }
 }
 for(const i of profile.imports||[])if((!term||term==='all'||i.term===term)&&i.year===year)for(const key of i.sourceKeys){
  if(!records.has(key))records.set(key,{question:null,appearances:[],imported:true});else records.get(key).imported=true;
 }
 return records;
}
export function selectionPreview(catalog,options,profile,catalogs={[options.term]:catalog}){
 const taught=profile.taught?.[`${options.year}:${options.term}`]||[],scope=resolveScope(catalog,options,taught);
 const history=exposureHistory(profile,Object.values(catalogs).flatMap(t=>t.questions)),rows=[],identities=profileQuestionKeys(catalogs,profile);
 const blockers=[];
 const {questions:pool,diagnostics:contentDiagnostics}=paperInventory(catalogs,options.term,scope.ids,options,profile,identities,lectureOrigins(scope.targets,identities));
 if(!scope.ids.length)blockers.push('当前范围没有可选方法。请标记已讲完的方法，或调整章节和范围。');
 for(const m of scope.targets){
  if(!isMethodTaught(catalogs,options.term,m,profile,options.year))blockers.push(`${m.title}尚未标记已讲，请先教学并确认。`);
  const missing=missingPrerequisites(catalogs,options.term,m,profile,options.year);
  if(missing.length)blockers.push(`${m.title}需先讲完以下先修方法：${missing.map(x=>termLabel(x.term)+' '+x.title+(x.unresolved?'（'+x.reason+'；'+x.path+'）':'')).join('、')}。`);
  const methodPool=pool.filter(q=>q.methodId===m.id),fresh=methodPool.filter(q=>q.role!=='diagnostic'&&!questionSeen(history,q));
  rows.push({id:m.id,title:m.title,chapter:m.chapter,available:new Set((options.purpose==='review'?methodPool:fresh).map(q=>identities.get(q.id))).size,newCount:new Set(fresh.map(q=>identities.get(q.id))).size,used:new Set(methodPool.filter(q=>questionSeen(history,q)).map(q=>identities.get(q.id))).size});
 }
 const eligible=pool.filter(q=>options.purpose==='review'||!questionSeen(history,q));
 const available=new Set(eligible.map(q=>identities.get(q.id))).size;
 if(available<options.count)blockers.push(`库存不足：计划${options.count}题，可用${available}题，缺${options.count-available}题。没有足够新题或已核验题；不会生成短卷或跨方法补题。`);
 return {...scope,rows,eligible,contentDiagnostics,available,expected:Math.min(options.count,available),blockers,canGenerate:!blockers.length};
}
export function methodQuality(method,questions,identities=independentQuestionKeys(questions)){
 const published=questions.filter(q=>questionPublishable(q,q.source?.term));
 const teach=published.filter(q=>method.lessonQuestionIds?method.lessonQuestionIds.includes(q.id):q.role==='teach');
 const excluded=lectureOrigins([method],identities);
 const practice=published.filter(q=>q.methodId===method.id&&q.role==='practice'&&q.checkStage!=='delayed'&&!q.teacherOnly&&!q.notForUniqueChoiceScoring&&!excluded.has(identities.get(q.id)));
 const checks=[['适用条件',Boolean(method.guide?.when)],['原理与步骤',Boolean(method.concept&&method.guide?.steps?.length>=2)],['易错与边界',Boolean(method.guide?.pitfalls?.length&&method.guide?.boundary)],['讲题与独立练习',Boolean(teach.length&&practice.length)],['解答与检查目的',Boolean(teach.length&&practice.length&&[...teach,...practice].every(q=>q.answer&&q.steps?.length&&q.purpose))]];
 return {checks,ready:method.enabled!==false&&checks.every(([,ok])=>ok),scopeReviewed:method.fullBookReviewed===true};
}

// Both quota and legacy requests enforce teaching, prerequisites and exact stock.
export function normalizeQuotaOptions(catalogs,input){
 if(!input||typeof input!=='object')throw error('出卷条件无效。');
 if(typeof input.year!=='string'||!/^20\d{2}$/.test(input.year))throw error('学年请填四位年份，如2026。');
 if(!['check','retest','review'].includes(input.purpose))throw error('请选择学完检查、补测或复习。');
 if(![1,2,3,4].includes(input.maxLevel))throw error('难度范围无效。');
 if(!Array.isArray(input.quotaRows)||!input.quotaRows.length||input.quotaRows.length>20)throw error('请配置1至20行配额。');
 const quotaRows=input.quotaRows.map((r,index)=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.term!=='string'||!Object.hasOwn(catalogs,r.term))throw error(`第${index+1}行请选择有效册别。`);
  const t=catalogs[r.term];
  if(!visibleTerm(r.term,t))throw error(`第${index+1}行：${termLabel(r.term)}暂不开放教学或出题。`);
  if(!Array.isArray(r.chapterIds)||!r.chapterIds.length||r.chapterIds.some(id=>!t.chapters.some(c=>c.id===id)))throw error(`第${index+1}行请至少选择一个有效章节。`);
  if(!['enhanced','normal','mixed'].includes(r.version)||r.term==='6a'&&r.version!=='enhanced')throw error(`第${index+1}行版本无效；六上仅提供增强版。`);
  if(!Number.isInteger(r.count)||r.count<1||r.count>100)throw error(`第${index+1}行题数必须为1至100的正整数。`);
  if(r.taughtOnly!==undefined&&typeof r.taughtOnly!=='boolean')throw error(`第${index+1}行已讲限制无效。`);
  const methodIds=r.methodIds??[];
  if(!Array.isArray(methodIds)||methodIds.some(id=>!t.methods.some(m=>m.id===id&&r.chapterIds.includes(m.chapter))))throw error(`第${index+1}行具体方法超出所选章节。`);
  return {term:r.term,chapterIds:t.chapters.filter(c=>r.chapterIds.includes(c.id)).map(c=>c.id),methodIds:t.methods.filter(m=>methodIds.includes(m.id)).map(m=>m.id),version:r.version,count:r.count,taughtOnly:true};
 });
 const count=quotaRows.reduce((sum,r)=>sum+r.count,0);
 if(count>100)throw error('每卷合计最多100题，请减少配额。');
 const repeatPolicy=input.repeatPolicy??'new-only',order=input.order??'easy',includeAdapted=input.includeAdapted??true;
 if(!['new-only','prefer-new','allow'].includes(repeatPolicy))throw error('重复规则无效。');
 if(!['easy','shuffle'].includes(order))throw error('题目顺序无效。');
 if(typeof includeAdapted!=='boolean')throw error('配套改编题选项无效。');
 const checkStage=input.checkStage??(input.purpose==='check'?'immediate':'any');
 if(!['immediate','delayed','any'].includes(checkStage))throw error('检查阶段无效。');
 return {term:quotaRows.every(r=>r.term===quotaRows[0].term)?quotaRows[0].term:'mixed',year:input.year,purpose:input.purpose,count,maxLevel:input.maxLevel,quotaRows,repeatPolicy,order,includeAdapted,checkStage};
}

// Integral min-cost flow: shared source nodes guarantee same-paper deduplication,
// while residual edges allow an overlapping row to give up a question to a narrower row.
function allocateQuotas(rows,options,history,identities,catalogs){
 const graph=[],node=()=>{graph.push([]);return graph.length-1;},start=node(),end=node();
 const edge=(a,b,capacity,cost)=>{const f={to:b,rev:graph[b].length,capacity,cost},r={to:a,rev:graph[a].length,capacity:0,cost:-cost};graph[a].push(f);graph[b].push(r);return f;};
 const keys=new Map(),choices=[];
 for(const row of rows){
  const rn=node();edge(start,rn,row.count,0);
  for(const method of row.methods){
   const pool=row.eligible.filter(q=>q.methodId===method.id),mn=node();
   // Convex cost encourages different methods after maximizing fresh-question count.
   for(let k=0;k<Math.min(row.count,pool.length);k++)edge(rn,mn,1,k*10000);
   const record=catalogs[row.term].methods.find(m=>m.id===method.id);
   const pair=record?.primaryPairing;
   const designated=options.purpose==='check'&&pair ? pair[options.checkStage==='immediate'?'practice':options.checkStage==='delayed'?'delayed':''] : null;
   for(const q of pool){
    const identity=identities.get(q.id);
    if(!keys.has(identity)){const kn=node();keys.set(identity,kn);edge(kn,end,1,0);}
    const cost=(options.repeatPolicy==='prefer-new'&&questionSeen(history,q)?1e9:0)+(options.purpose==='review'?0:Number(q.role!=='practice')*1000)+(designated&&q.id!==designated?3000:0)+q.level*100;
    const e=edge(mn,keys.get(identity),1,cost);choices.push({edge:e,q,index:row.index});
   }
  }
 }
 let flow=0;
 while(flow<options.count){
  const distance=Array(graph.length).fill(Infinity),previous=Array(graph.length),queue=[start],queued=new Set([start]);distance[start]=0;
  for(let at=0;at<queue.length;at++){
   const u=queue[at];queued.delete(u);
   graph[u].forEach((e,i)=>{if(e.capacity>0&&distance[u]+e.cost<distance[e.to]){distance[e.to]=distance[u]+e.cost;previous[e.to]=[u,i];if(!queued.has(e.to)){queue.push(e.to);queued.add(e.to);}}});
  }
  if(!Number.isFinite(distance[end]))break;
  for(let v=end;v!==start;){const [u,i]=previous[v],e=graph[u][i];e.capacity--;graph[v][e.rev].capacity++;v=u;}flow++;
 }
 return choices.filter(c=>!c.edge.capacity).map(c=>({...c.q,quotaRowIndex:c.index}));
}

function questionTeachingGaps(row, pending, rows, selected, options, profile, history, identities, catalogs){
 const families=new Set(row.eligible.map(question=>identities.get(question.id)));
 const methods=new Map(), candidates=new Map();
 for(const {question,missing} of pending){
  const family=identities.get(question.id);
  if(families.has(family)||(options.repeatPolicy==='new-only'&&questionSeen(history,question)))continue;
  candidates.set(family,question);
  for(const gap of missing){
   const key=`${gap.term}:${gap.id}`;
   if(!methods.has(key)){
    const method=catalogs[gap.term].methods.find(item=>item.id===gap.id);
    const recorded=profile.taught?.[`${options.year}:${gap.term}`]?.includes(gap.id);
    methods.set(key,{term:gap.term,id:gap.id,chapter:method.chapter,title:method.title,
     status:recorded?'revision':'untaught',questions:new Map()});
   }
   const {term,book,page,pdf,number,kind,part,subquestion}=question.source;
   methods.get(key).questions.set(question.id,{id:question.id,source:{term,book,page,pdf,number,kind,part,subquestion}});
  }
 }
 let expand=false;
 if(row.shortfall && candidates.size){
  const assigned=new Set(selected.map(question=>identities.get(question.id)));
  expand=[...candidates.keys()].some(family=>!assigned.has(family));
  if(!expand){
   const possible=rows.map(other=>other===row?{...row,eligible:[...row.eligible,...candidates.values()]}:other);
   expand=allocateQuotas(possible,options,history,identities,catalogs).length>selected.length;
  }
 }
 return {expand,questionCount:candidates.size,methods:[...methods.values()].map(method=>({...method,questions:[...method.questions.values()]}))};
}

export function quotaPreview(catalogs,input,profile,indexes){
 const options=normalizeQuotaOptions(catalogs,input),blockers=[];
 const history=indexes?.history??exposureHistory(profile,Object.values(catalogs).flatMap(t=>t.questions));
 const identities=indexes?.identities??profileQuestionKeys(catalogs,profile);
 const scopes=options.quotaRows.map(row=>resolveScope(catalogs[row.term],{...row,selectionMode:'chapters'},[]));
 const excluded=lectureOrigins(scopes.flatMap(scope=>scope.targets),identities);
 const pendingByRow=options.quotaRows.map(()=>[]);
 const rows=options.quotaRows.map((row,index)=>{
  const t=catalogs[row.term],scope=scopes[index];
  const rowBlockers=[],warnings=[],excludedMethods=[],prerequisiteGaps=[];
  const teachingGaps=t.chapters.map(c=>({chapterId:c.id,title:c.title,methods:scope.targets.filter(m=>m.chapter===c.id&&!isMethodTaught(catalogs,row.term,m,profile,options.year)).map(m=>({id:m.id,title:m.title}))})).filter(c=>c.methods.length);
  for(const c of teachingGaps)rowBlockers.push(`第${c.chapterId}章「${c.title}」有${c.methods.length}个方法尚未标记已讲，请先教学并确认。`);
  for(const m of scope.targets){
   const missing=missingPrerequisites(catalogs,row.term,m,profile,options.year);
   if(missing.length){
    excludedMethods.push(m.id);
    prerequisiteGaps.push({methodId:m.id,title:m.title,explicit:row.methodIds.includes(m.id),missing});
    const reason=`${m.title}需先讲完：${missing.map(x=>termLabel(x.term)+' '+x.title+(x.unresolved?'（'+x.reason+'；'+x.path+'）':'')).join('、')}。`;
    rowBlockers.push(reason);
   }
  }
  const methods=scope.targets.filter(m=>isMethodTaught(catalogs,row.term,m,profile,options.year)&&!excludedMethods.includes(m.id)).map(m=>({id:m.id,title:m.title,chapter:m.chapter})),methodIds=methods.map(m=>m.id);
  if(!methods.length)rowBlockers.push('没有可选方法，请检查已讲内容、先修要求或调整范围。');
  const {questions:pool,diagnostics:contentDiagnostics}=paperInventory(catalogs,row.term,methodIds,options,profile,identities,excluded,row.version,pendingByRow[index]);
  const eligible=pool.filter(q=>options.repeatPolicy!=='new-only'||!questionSeen(history,q)).sort((a,b)=>a.id.localeCompare(b.id));
  rowBlockers.forEach(s=>blockers.push(`第${index+1}行：${s}`));
  return {...row,index,scopeMethods:scope.targets.map(({id,title,chapter})=>({id,title,chapter})),methods,methodIds,contentDiagnostics,warnings,excludedMethods,prerequisiteGaps,teachingGaps,title:`${termLabel(row.term)} · ${row.chapterIds.map(id=>'第'+id+'章').join('、')}`,available:new Set(eligible.map(q=>identities.get(q.id))).size,newCount:new Set(pool.filter(q=>!questionSeen(history,q)).map(q=>identities.get(q.id))).size,eligible,blockers:rowBlockers};
 });
 const selected=allocateQuotas(rows,options,history,identities,catalogs);
 for(const row of rows){
  row.allocated=selected.filter(q=>q.quotaRowIndex===row.index).length;row.shortfall=row.count-row.allocated;
  row.questionTeachingGaps=questionTeachingGaps(row,pendingByRow[row.index],rows,selected,options,profile,history,identities,catalogs);
  if(row.shortfall){const message=`第${row.index+1}行：计划${row.count}题，可用${row.available}题，同卷去重后可分配${row.allocated}题，缺${row.shortfall}题。请调整条件；不会从其他行或版本补题。`;blockers.push(message);row.blockers.push(message);}
 }
 return {options,rows,selected,blockers,available:new Set(rows.flatMap(r=>r.eligible.map(q=>identities.get(q.id)))).size,total:options.count,count:options.count,allocated:selected.length,canGenerate:!blockers.length&&selected.length===options.count,title:rows.map(r=>`${r.title} ${r.count}题`).join(' + ')};
}
