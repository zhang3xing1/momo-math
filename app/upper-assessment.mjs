import crypto from 'node:crypto';
import {getCatalog,methodReady} from './catalogs.mjs';
import {purposes,rubric} from './assessment.mjs';
const c=getCatalog('6a');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const clone=value=>structuredClone(value);
export function upperAssessmentCatalog(room){
  return {curriculumId:'6a',bankVersion:c.version,chapters:c.chapters,purposes,totalCount:c.questions.filter(q=>q.role==='practice').length,
    readyCount:c.questions.filter(q=>q.role==='practice'&&methodReady(room,q.methodId)).length,
    methods:c.groups.map(m=>({id:m.id,title:m.name,chapter:m.chapter,group:m.id,readyCount:methodReady(room,m.id)?m.test.length:0,levels:[m.difficulty],gap:m.gap,teachingReady:methodReady(room,m.id)}))};
}
function normalize(input){
  if(!Array.isArray(input.chapters)||!input.chapters.length||input.chapters.some(id=>!c.chapters.some(x=>x.id===id)))throw fail('请选择本课堂已有的六上章节。');
  if(input.methodIds!==undefined&&!Array.isArray(input.methodIds))throw fail('方法须为列表。');
  const methodIds=[...new Set(input.methodIds||[])];
  if(methodIds.some(id=>!c.groups.some(m=>m.id===id&&input.chapters.includes(m.chapter))))throw fail('方法必须属于所选章节。');
  if(!purposes.some(p=>p.id===input.purpose))throw fail('请选择测试目的。');
  if(input.purpose==='retest'&&!methodIds.length)throw fail('补测请至少选择一个具体方法。');
  if(!Number.isInteger(input.count)||input.count<1||input.count>36||![1,2,3,4].includes(input.maxLevel)||!['avoid','allow'].includes(input.reuse))throw fail('题量、难度或重复策略无效。');
  return {chapters:c.chapterOrder.filter(id=>input.chapters.includes(id)),methodIds:c.groups.map(m=>m.id).filter(id=>methodIds.includes(id)),purpose:input.purpose,count:input.count,maxLevel:input.maxLevel,reuse:input.reuse};
}
export const upperFingerprint=input=>JSON.stringify(normalize(input));
export function buildUpperAssessment(input,room){
  const options=normalize(input),targets=c.groups.filter(m=>options.chapters.includes(m.chapter)&&(!options.methodIds.length||options.methodIds.includes(m.id)));
  let pool=[];
  for(const m of targets){
    if(!methodReady(room,m.id))continue;
    for(const q of c.questions.filter(q=>m.test.includes(q.id)&&q.level<=options.maxLevel)){
      const reasons=[];
      if((room.assessments||[]).some(p=>p.items.some(i=>i.sourceKey===q.sourceKey)))reasons.push('已被本课堂试卷选用');
      if(q.id===room.questionId)reasons.push('当前课堂正在展示本题');
      else if(room.exposureHistory?.[q.id])reasons.push('课堂曾展示本题');
      if(room.responses?.some(r=>r.questionId===q.id))reasons.push('已有课堂作答');
      if(room.exposureHistory?.[q.id]?.hint||room.exposureHistory?.[q.id]?.steps>0)reasons.push('课堂曾展示提示或解法');
      if(room.progress?.[q.id])reasons.push('已有课堂观察记录');
      if(reasons.length&&options.reuse==='avoid')continue;
      pool.push({id:q.id,group:m.id,chapter:m.chapter,title:q.title,source:q.source,type:m.testType,level:q.level,prompt:q.prompt,answer:q.answer,method:q.steps.join('；'),methodId:m.id,methodTitle:m.name,methodEvidence:m.purpose,sourceKey:q.sourceKey,appQuestionId:q.id,ready:true,diagram:q.diagram,note:q.teacherNote,exposure:{reasons,outsideClassroom:'unknown',classroomRecorded:reasons.length>0}});
    }
  }
  if(!pool.length)throw fail('当前没有可用题：先完成对应方法教学或第1章独立初检，并核对接触史；不会跨方法补题。',409);
  const eligible=clone(pool),items=[],counts=new Map();
  pool.sort((a,b)=>a.level-b.level);
  while(pool.length&&items.length<options.count){pool.sort((a,b)=>(counts.get(a.methodId)||0)-(counts.get(b.methodId)||0)||a.level-b.level);const q=pool.shift();items.push(q);counts.set(q.methodId,(counts.get(q.methodId)||0)+1);}
  items.sort((a,b)=>a.level-b.level);
  const warnings=['新内容只从已有教学记录的方法选题；第1章可由完整独立初检开放。','题目接触史仅据本课堂记录，课外接触史仍需询问。','单题检查不等于掌握；隔次保持需要另外的题和实际证据。'];
  if(items.length<options.count)warnings.push(`可用题不足：计划${options.count}题，实际${items.length}题，未跨方法凑数。`);
  if(targets.some(m=>!methodReady(room,m.id)))warnings.push('部分方法尚未教学或缺少独立初检证据，未出题。');
  if(items.some(q=>q.exposure.reasons.length))warnings.push('含重复或已有接触记录的题，应按复练判读。');
  return {id:`T-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,createdAt:new Date().toISOString(),curriculumId:'6a',options,purposeTitle:purposes.find(p=>p.id===options.purpose).title,chapterNames:c.chapters.filter(x=>options.chapters.includes(x.id)),bankVersion:c.version,rulesVersion:'upper-assessment-1',items,coverage:targets.map(m=>({id:m.id,title:m.name,chapter:m.chapter,available:eligible.filter(q=>q.methodId===m.id).length,sampled:items.filter(q=>q.methodId===m.id).length,status:items.some(q=>q.methodId===m.id)?'sampled-once':'not-sampled'})),warnings,rubric:clone(rubric),masteryConclusion:'尚无学习者作答，不判断掌握'};
}
