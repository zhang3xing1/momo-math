// Shared by the browser preview and server selection; no profile writes here.
const error=message=>Object.assign(Error(message),{status:400});
export function resolveScope(catalog,options,taught){
 const mode=options.selectionMode||'methods',chapters=options.chapterIds||[],explicit=options.methodIds||[];
 if(!['taught','chapter','chapters','methods'].includes(mode))throw error('出卷范围无效。');
 if(!Array.isArray(chapters)||chapters.some(c=>!catalog.chapters.some(x=>x.id===c)))throw error('章节范围无效。');
 if(mode==='chapter'&&chapters.length!==1)throw error('本章练习请选择一个章节。');
 if(mode==='chapters'&&!chapters.length)throw error('合卷请至少选择一个章节。');
 let targets=catalog.methods;
 if(mode==='chapter'||mode==='chapters'){
  targets=targets.filter(m=>chapters.includes(m.chapter));
  if(explicit.some(id=>!targets.some(m=>m.id===id)))throw error('勾选方法超出所选章节，请重新选择。');
  if(explicit.length)targets=targets.filter(m=>explicit.includes(m.id));
  if(options.taughtOnly!==false)targets=targets.filter(m=>taught.includes(m.id));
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
export function selectionPreview(catalog,options,profile){
 const taught=profile.taught?.[`${options.year}:${options.term}`]||[],scope=resolveScope(catalog,options,taught);
 const history=questionHistory(profile,options.term,options.year),rows=[];
 const blockers=[];
 if(!scope.ids.length)blockers.push('当前范围没有可选方法。请标记已讲完的方法，或调整章节和范围。');
 for(const m of scope.targets){
  const missing=m.requiresTaughtPrerequisites?m.prerequisites.filter(id=>catalog.methods.some(x=>x.id===id)&&!taught.includes(id)):[];
  if(missing.length)blockers.push(`${m.title}需先讲完以下先修方法：${missing.map(id=>catalog.methods.find(x=>x.id===id).title).join('、')}。`);
  const pool=catalog.questions.filter(q=>q.verified&&q.methodId===m.id&&q.level<=options.maxLevel);
  const fresh=pool.filter(q=>q.role!=='diagnostic'&&!history.has(q.sourceKey));
  rows.push({id:m.id,title:m.title,chapter:m.chapter,available:new Set((options.purpose==='review'?pool:fresh).map(q=>q.sourceKey)).size,newCount:new Set(fresh.map(q=>q.sourceKey)).size,used:new Set(pool.filter(q=>history.has(q.sourceKey)).map(q=>q.sourceKey)).size});
 }
 const eligible=catalog.questions.filter(q=>q.verified&&scope.ids.includes(q.methodId)&&q.level<=options.maxLevel&&(options.purpose==='review'||q.role!=='diagnostic'&&!history.has(q.sourceKey)));
 const available=new Set(eligible.map(q=>q.sourceKey)).size;
 return {...scope,rows,eligible,available,expected:Math.min(options.count,available),blockers};
}
export function methodQuality(method,questions){
 const teach=questions.filter(q=>q.verified&&q.role==='teach'),practice=questions.filter(q=>q.verified&&q.role==='practice');
 const checks=[['适用条件',Boolean(method.guide?.when)],['原理与步骤',Boolean(method.concept&&method.guide?.steps?.length>=2)],['易错与边界',Boolean(method.guide?.pitfalls?.length&&method.guide?.boundary)],['讲题与独立练习',Boolean(teach.length&&practice.length)],['解答与检查目的',Boolean(teach.length&&practice.length&&[...teach,...practice].every(q=>q.answer&&q.steps?.length&&q.purpose))]];
 return {checks,ready:checks.every(([,ok])=>ok),scopeReviewed:method.fullBookReviewed===true};
}

// Quota requests have a separate contract; legacy single-term requests retain their semantics.
export function normalizeQuotaOptions(catalogs,input){
 if(!input||typeof input!=='object')throw error('出卷条件无效。');
 if(typeof input.year!=='string'||!/^20\d{2}$/.test(input.year))throw error('学年请填四位年份，如2026。');
 if(!['check','retest','review'].includes(input.purpose))throw error('请选择学完检查、补测或复习。');
 if(![1,2,3,4].includes(input.maxLevel))throw error('难度范围无效。');
 if(!Array.isArray(input.quotaRows)||!input.quotaRows.length||input.quotaRows.length>20)throw error('请配置1至20行配额。');
 const quotaRows=input.quotaRows.map((r,index)=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.term!=='string'||!['6a','6b'].includes(r.term)||!Object.hasOwn(catalogs,r.term))throw error(`第${index+1}行请选择六上或六下。`);
  const t=catalogs[r.term];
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
 return {term:quotaRows.every(r=>r.term===quotaRows[0].term)?quotaRows[0].term:'mixed',year:input.year,purpose:input.purpose,count,maxLevel:input.maxLevel,quotaRows,repeatPolicy,order,includeAdapted};
}

// Integral min-cost flow: shared source nodes guarantee same-paper deduplication,
// while residual edges allow an overlapping row to give up a question to a narrower row.
function allocateQuotas(rows,options,history){
 const graph=[],node=()=>{graph.push([]);return graph.length-1;},start=node(),end=node();
 const edge=(a,b,capacity,cost)=>{const f={to:b,rev:graph[b].length,capacity,cost},r={to:a,rev:graph[a].length,capacity:0,cost:-cost};graph[a].push(f);graph[b].push(r);return f;};
 const keys=new Map(),choices=[];
 for(const row of rows){
  const rn=node();edge(start,rn,row.count,0);
  for(const method of row.methods){
   const pool=row.eligible.filter(q=>q.methodId===method.id),mn=node();
   // Convex cost encourages different methods after maximizing fresh-question count.
   for(let k=0;k<Math.min(row.count,pool.length);k++)edge(rn,mn,1,k*10000);
   for(const q of pool){
    if(!keys.has(q.sourceKey)){const kn=node();keys.set(q.sourceKey,kn);edge(kn,end,1,0);}
    const cost=(options.repeatPolicy==='prefer-new'&&history.has(q.sourceKey)?1e9:0)+(options.purpose==='review'?0:Number(q.role!=='practice')*1000)+q.level*100;
    const e=edge(mn,keys.get(q.sourceKey),1,cost);choices.push({edge:e,q,index:row.index});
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
export function quotaPreview(catalogs,input,profile){
 const options=normalizeQuotaOptions(catalogs,input),history=questionHistory(profile,'all',options.year),blockers=[];
 const rows=options.quotaRows.map((row,index)=>{
  const t=catalogs[row.term],taught=profile.taught?.[`${options.year}:${row.term}`]||[];
  const scope=resolveScope(t,{...row,taughtOnly:false,selectionMode:'chapters'},taught);
  const rowBlockers=[],warnings=[],excludedMethods=[],prerequisiteGaps=[];
  const teachingGaps=t.chapters.map(c=>({chapterId:c.id,title:c.title,methods:scope.targets.filter(m=>m.chapter===c.id&&!taught.includes(m.id)).map(m=>({id:m.id,title:m.title}))})).filter(c=>c.methods.length);
  for(const c of teachingGaps)rowBlockers.push(`第${c.chapterId}章「${c.title}」有${c.methods.length}个方法尚未标记已讲，请先教学并确认。`);
  for(const m of scope.targets){
   const missing=m.requiresTaughtPrerequisites?(m.prerequisites||[]).filter(id=>t.methods.some(x=>x.id===id)&&!taught.includes(id)):[];
   if(missing.length){
    excludedMethods.push(m.id);
    prerequisiteGaps.push({methodId:m.id,title:m.title,explicit:row.methodIds.includes(m.id),missing:missing.map(id=>({id,title:t.methods.find(x=>x.id===id).title}))});
    const reason=`${m.title}需先讲完：${missing.map(id=>t.methods.find(x=>x.id===id).title).join('、')}。`;
    rowBlockers.push(reason);
   }
  }
  const methods=scope.targets.filter(m=>taught.includes(m.id)&&!excludedMethods.includes(m.id)).map(m=>({id:m.id,title:m.title,chapter:m.chapter})),methodIds=methods.map(m=>m.id);
  if(!methods.length)rowBlockers.push('没有可选方法，请检查已讲内容、先修要求或调整范围。');
  const pool=t.questions.filter(q=>q.verified&&methodIds.includes(q.methodId)&&q.level<=options.maxLevel&&(options.purpose==='review'||q.role!=='diagnostic')&&(row.version==='mixed'||q.source.book===row.version)&&(options.includeAdapted||q.source.kind!=='adapted'));
  const eligible=pool.filter(q=>options.repeatPolicy!=='new-only'||!history.has(q.sourceKey)).sort((a,b)=>a.id.localeCompare(b.id));
  rowBlockers.forEach(s=>blockers.push(`第${index+1}行：${s}`));
  return {...row,index,methods,methodIds,warnings,excludedMethods,prerequisiteGaps,teachingGaps,title:`${row.term==='6a'?'六上':'六下'} · ${row.chapterIds.map(id=>'第'+id+'章').join('、')}`,available:new Set(eligible.map(q=>q.sourceKey)).size,newCount:new Set(pool.filter(q=>!history.has(q.sourceKey)).map(q=>q.sourceKey)).size,eligible,blockers:rowBlockers};
 });
 const selected=allocateQuotas(rows,options,history);
 for(const row of rows){
  row.allocated=selected.filter(q=>q.quotaRowIndex===row.index).length;row.shortfall=row.count-row.allocated;
  if(row.shortfall){const message=`第${row.index+1}行：计划${row.count}题，可用${row.available}题，同卷去重后可分配${row.allocated}题，缺${row.shortfall}题。请调整条件；不会从其他行或版本补题。`;blockers.push(message);row.blockers.push(message);}
 }
 return {options,rows,selected,blockers,available:new Set(rows.flatMap(r=>r.eligible.map(q=>q.sourceKey))).size,total:options.count,count:options.count,allocated:selected.length,canGenerate:!blockers.length&&selected.length===options.count,title:rows.map(r=>`${r.title} ${r.count}题`).join(' + ')};
}
