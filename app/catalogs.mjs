import fs from 'node:fs';
import { groups as lowerGroups, questions as lowerQuestions, levels, publicQuestion } from './curriculum.mjs';

const upper=JSON.parse(fs.readFileSync(new URL('./upper-bank.json',import.meta.url),'utf8'));
const sourceMap=new Map(upper.questions.map(q=>[q.id,q]));
const upperGroups=upper.methods.map(m=>({...m,title:m.name,summary:'具体方法 · '+m.id,method:m.teachingConcept,goal:m.purpose}));
const upperQuestions=[];
for(const m of upper.methods){
  for(const [role,ids] of [['diagnostic',m.initialCheck],['teach',m.teach],['practice',m.test]]){
    for(const [index,id] of ids.entries()){
      const q=sourceMap.get(id);
      upperQuestions.push({id,groupId:m.id,methodId:m.id,level:m.difficulty,role,title:role==='diagnostic'?'先独立试一题':role==='teach'?'一起看这道题':'换一道，自己试试',
        source:{book:'enhanced',term:'六上',page:q.source.printedPage,pdf:q.source.pdfPage,number:q.source.question},
        prompt:q.prompt+(q.options.length?'\n'+q.options.join('\n'):'')+(id==='U069-14'?'\n本题按20题均已作答处理。':''),
        hint:q.steps[0],steps:q.steps,answer:q.answer,purpose:m.purpose,misconception:m.commonErrors.join('；'),
        teachingConcept:m.teachingConcept,prerequisites:m.prerequisites,testType:m.testType,
        teacherNote:q.note,diagram:q.diagramData||null,sourceKey:`6a-${id}`,questionOrdinal:index+1});
    }
  }
}
const catalogs={
  '6b':{id:'6b',title:'六年级下',subtitle:'一课一练普通版 × 增强版',chapterOrder:[5,7,6],chapters:[{id:5,title:'比与比例'},{id:7,title:'可能性与统计'},{id:6,title:'圆与扇形'}],groups:lowerGroups,questions:lowerQuestions,levels},
  '6a':{id:'6a',title:'六年级上',subtitle:'一课一练增强版 · 4→1→2→3',chapterOrder:[4,1,2,3],chapters:[{id:4,title:'线段与角'},{id:1,title:'有理数'},{id:2,title:'简单的代数式'},{id:3,title:'一元一次方程'}],groups:upperGroups,questions:upperQuestions,levels:['','单一关系','转换与多步','迁移与分类'],version:upper.version,gaps:upper.gaps},
};
export function getCatalog(id='6b'){
  if(!Object.hasOwn(catalogs,id))throw Object.assign(Error('请选择六上或六下。'),{status:400});
  return catalogs[id];
}
export const roomCatalog=room=>getCatalog(room.curriculumId||'6b');
export const roomQuestion=(room,id=room.questionId)=>roomCatalog(room).questions.find(q=>q.id===id);
export const roomMethod=(room,id)=>roomCatalog(room).groups.find(m=>m.id===id);
export function methodReady(room,id){
  if((room.curriculumId||'6b')!=='6a')return true;
  const m=roomMethod(room,id),events=(room.methodJournal||[]).filter(e=>e.methodId===id);
  if(events.some(e=>e.type==='teaching'))return true;
  const latest=events.filter(e=>e.type==='observation'&&e.basis==='初始检查').at(-1);
  return m?.chapter===1 && latest?.support==='无提示' && ['selection','execution','explanation'].every(k=>latest[k]==='本次独立完成') && !!latest.evidence?.trim();
}
export function catalogView(roomOrId='6b',teacher=true){
  const room=typeof roomOrId==='string'?{curriculumId:roomOrId}:roomOrId,c=roomCatalog(room);
  return {id:c.id,title:c.title,subtitle:c.subtitle,chapterOrder:c.chapterOrder,chapters:c.chapters,levels:c.levels,
    groups:teacher||c.id==='6b'?c.groups:c.groups.map(g=>({id:g.id,chapter:g.chapter,title:'课堂题目',summary:'',method:''})),
    questions:c.questions.map(q=>({id:q.id,groupId:q.groupId,title:q.title,source:q.source,level:teacher?q.level:undefined,role:q.role})),gaps:teacher?c.gaps:undefined};
}
export function visibleQuestion(room,teacher){
  const q=roomQuestion(room);
  if((room.curriculumId||'6b')==='6b')return publicQuestion(q,room.revealed,room.hintVisible,teacher);
  const {steps,answer,hint,purpose,misconception,teachingConcept,prerequisites,testType,teacherNote,methodId,level,...safe}=q;
  return {...safe,steps:steps.slice(0,room.revealed),stepCount:steps.length,answer:room.revealed>=steps.length?answer:null,hint:room.hintVisible?hint:null,
    ...(teacher?{purpose,methodId,level,guide:{steps,answer,hint,misconception,teachingConcept,prerequisites,testType,teacherNote}}:{})};
}
export function methodState(room){
  const q=roomQuestion(room),m=roomMethod(room,q.groupId);
  return {id:m.id,ready:methodReady(room,m.id),gap:m.gap||null,concept:m.teachingConcept,prerequisites:m.prerequisites||[],events:(room.methodJournal||[]).filter(e=>e.methodId===m.id)};
}
