import {legacyQuestionHashes,legacyFoundationLabels,baselineQuestionHashes,baselineMethodHashes} from './legacy-content-manifest.js';
export const visibleTerm = (term,bank={}) => !['9a','9b'].includes(term)&&bank.hidden!==true&&bank.publicationStatus!=='deferred';
export const CURRENT_ROUTE = [{term:'6b',chapter:8},{term:'6b',chapter:9},{term:'7a',chapter:10},{term:'7a',chapter:11},{term:'7a',chapter:12},{term:'7a',chapter:13},{term:'7b',chapter:15}];
export const stableJSON=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
// Synchronous SHA-256 keeps the same exact-record gate in browsers and Node.
export function sha256(text){
 const bytes=new TextEncoder().encode(text),len=bytes.length,padded=new Uint8Array(((len+9+63)>>6)<<6);padded.set(bytes);padded[len]=128;
 const view=new DataView(padded.buffer);view.setUint32(padded.length-4,len*8);view.setUint32(padded.length-8,Math.floor(len/0x20000000));
 const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],w=new Uint32Array(64),ro=(x,n)=>(x>>>n)|(x<<(32-n));
 for(let pos=0;pos<padded.length;pos+=64){for(let i=0;i<16;i++)w[i]=view.getUint32(pos+i*4);for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=w[i-16]+(ro(a,7)^ro(a,18)^(a>>>3))+w[i-7]+(ro(b,17)^ro(b,19)^(b>>>10));}
  let [a,b,c,d,e,f,g,j]=h;for(let i=0;i<64;i++){const t1=(j+(ro(e,6)^ro(e,11)^ro(e,25))+((e&f)^(~e&g))+K[i]+w[i])|0,t2=((ro(a,2)^ro(a,13)^ro(a,22))+((a&b)^(a&c)^(b&c)))|0;j=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;}[a,b,c,d,e,f,g,j].forEach((x,i)=>h[i]=(h[i]+x)|0);
 }return h.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
}
export function parseMethodReference(value,term,path='reference'){
 let ref=value;
 if(ref&&typeof ref==='object'&&!Array.isArray(ref)){if(ref.id!==undefined&&ref.methodId!==undefined&&ref.id!==ref.methodId)return {term,id:String(ref.id),path,unresolved:true,reason:'id与methodId不一致'};ref={term:ref.term??term,id:ref.id??ref.methodId};}
 if(typeof value==='string'){const parts=value.split(':');ref=parts.length===1?{term,id:value}:parts.length===2?{term:parts[0],id:parts[1]}:null;}
 if(!ref||Array.isArray(ref)||typeof ref!=='object'||typeof ref.term!=='string'||!/^([6-9])[ab]$/.test(ref.term)||typeof ref.id!=='string'||!ref.id.trim()||!(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/).test(ref.id))return {term:term||'?',id:String(value?.id??value??'?'),unresolved:true,path,reason:'方法引用必须为册别＋稳定ID'};
 return {term:ref.term,id:ref.id,path};
}
function referenceFields(record,fields,term,path){
 const result=[];for(const field of fields)if(Object.hasOwn(record,field)){const values=record[field];if(!Array.isArray(values)){result.push({term,id:'?',path:path+'.'+field,unresolved:true,reason:'引用字段必须为数组'});continue;}values.forEach((r,i)=>result.push(parseMethodReference(r,term,`${path}.${field}[${i}]`)));}return result;
}
export function methodReferences(method,term){
 const path=`terms.${term}.methods[${method.id}]`,refs=referenceFields(method,['prerequisiteRefs','methodPrerequisites','requiredMethods'],term,path);
 if(!Number.isInteger(method.chapter)||method.chapter<=0)refs.push({term,id:method.id,path:path+'.chapter',unresolved:true,reason:'方法章节必须为正整数'});
 if(method.publicationStatus!==undefined&&!['enabled','active','ready','published','verified'].includes(method.publicationStatus))refs.push({term,id:method.id,path:path+'.publicationStatus',unresolved:true,reason:'方法发布状态未开放或未知'});
 for(const field of ['foundationRequirements','prerequisiteLabels'])if(method[field]!==undefined&&(!Array.isArray(method[field])||method[field].some(x=>typeof x!=='string')))refs.push({term,id:'?',path:path+'.'+field,unresolved:true,reason:'文字基础要求必须为文本数组'});
 const declared=new Set([...(Array.isArray(method.foundationRequirements)?method.foundationRequirements:[]),...(Array.isArray(method.prerequisiteLabels)?method.prerequisiteLabels:[])]),legacy=method.contractVersion!==2&&baselineMethodHashes[`${term}:${method.id}`]===sha256(stableJSON(method))?legacyFoundationLabels[`${term}:${method.id}`]||[]:[];
 if(Object.hasOwn(method,'prerequisites')){
  if(!Array.isArray(method.prerequisites))refs.push({term,id:'?',path:path+'.prerequisites',unresolved:true,reason:'先修必须为数组'});
  else method.prerequisites.forEach((r,i)=>{if(typeof r==='string'&&(declared.has(r)||legacy.includes(r)))return;let parsed=parseMethodReference(r,term,`${path}.prerequisites[${i}]`);if(typeof r==='string'&&!r.includes(':')){const owners=[...new Set(refs.filter(x=>!x.unresolved&&x.id===r).map(x=>x.term))];if(owners.length===1)parsed={...parsed,term:owners[0]};else if(owners.length>1)parsed={...parsed,unresolved:true,reason:'短ID有多个册别，请写明册别'};}refs.push(parsed);});
 }
 return [...new Map(refs.map(r=>[r.unresolved?r.path:`${r.term}:${r.id}`,r])).values()];
}
export function questionReferences(question,term){
 const path=`terms.${term}.questions[${question.id}]`,refs=[parseMethodReference(question.methodId,term,path+'.methodId'),...referenceFields(question,['methodIds','requiredMethods','requires','additionalPrerequisites','prerequisiteRefs'],term,path)];
 return [...new Map(refs.map(r=>[r.unresolved?r.path:`${r.term}:${r.id}`,r])).values()];
}
export function isMethodTaught(catalogs,term,method,profile,year){
 if(!visibleTerm(term,catalogs[term])||!(profile.taught?.[`${year}:${term}`]||[]).includes(method.id))return false;
 const revision=method.methodRevision??method.revision;
 if(method.requiresRetaught===true||(method.changeType==='split'&&revision!==undefined))return revision!==undefined&&profile.taughtRevisions?.[`${year}:${term}`]?.[method.id]===revision;
 return true;
}
const POSITIVE=new Set(['verified','approved','math-verified','verified-original','verified-adapted','verified_adapted','reviewed-original','reviewed-adaptation','adapted-independently-derived','source-math-publisher-matched','原页目视、独立推导、出版社答案一致','明确改编，独立推导；无对应出版社答案']);
const AUTHORED=new Set(['authored-math-verified','new-authored-delayed-check']);
const baselineMatch=(q,term)=>Object.hasOwn(baselineQuestionHashes,`${term}:${q.id}`)&&baselineQuestionHashes[`${term}:${q.id}`]===sha256(stableJSON({term,question:Object.fromEntries(Object.entries(q).filter(([k])=>k!=='_term'))}));
export function isBaselineQuestion(q,term){
 if(baselineMatch(q,term))return true;
 const raw=q.baselineSourceRecord;if(!raw||!baselineMatch(raw,term))return false;
 const expected=structuredClone(raw);expected.contractVersion=2;
 const refs=questionReferences(raw,term);if(refs.some(r=>r.unresolved))return false;
 expected.requiredMethods=refs.map(({term,id})=>({term,id}));
 const v=expected.verification;if(v&&AUTHORED.has(v.status)&&expected.verified===true&&v.mathIndependent===true&&v.publisherAnswerChecked===false){expected.sourceVerificationStatus=v.status;v.status='verified-adapted';}
 if(v?.publisherComparison==='original-count-matched;listed-values-independently-derived'){v.sourcePublisherComparison=v.publisherComparison;v.publisherComparison='partially-matched';v.publisherMatchScope='original-count';v.independentlyDerivedScope='listed-values-and-proof';}
 expected.baselineSourceDigest=sha256(stableJSON({term,question:raw}));expected.baselineSourceRecord=raw;
 if(q.publicationStatus==='quarantined'&&q.enabled===false&&Array.isArray(q.externalDiagnostics)&&q.externalDiagnostics.length&&q.externalDiagnostics.every(d=>d&&typeof d==='object'&&typeof d.message==='string'))for(const key of ['externalDiagnostics','publicationStatus','enabled'])if(!Object.hasOwn(expected,key))expected[key]=q[key];
 return stableJSON(q)===stableJSON(expected);
}
export function questionDiagnostics(question,term){
 const at=`terms.${term}.questions[${question.id??'?'}]`,out=[],add=(field,message)=>out.push({path:at+'.'+field,message,questionId:question.id,term});
 if(question.chapter!==undefined&&(!Number.isInteger(question.chapter)||question.chapter<=0))add('chapter','章节必须为正整数');
 if(question.publicationStatus!==undefined&&!['enabled','active','ready','published','verified','disabled','pending','draft','rejected','failed','quarantined','unverified','blocked','deferred'].includes(question.publicationStatus))add('publicationStatus','未知发布状态');
 if(question.enabled!==undefined&&typeof question.enabled!=='boolean')add('enabled','启用状态必须为boolean');
 for(const field of ['number','part','subquestion']){const v=question.source?.[field];if(v!==undefined&&v!==null&&!(typeof v==='string'&&v.trim())&&!(Number.isInteger(v)&&v>0))add('source.'+field,'来源题号或小问必须为空、非空文本或正整数');}
 for(const field of ['page','pdf']){const v=question.source?.[field];if(v!==undefined&&v!==null&&!(Number.isInteger(v)&&v>0))add('source.'+field,'来源页码必须为空或正整数');}
 if(typeof question.id!=='string'||!question.id.trim())add('id','题目稳定ID必须为非空文本');
 if(typeof question.prompt!=='string'||!question.prompt.trim())add('prompt','题文必须为非空文本');
 if(typeof question.answer!=='string'||!question.answer.trim())add('answer','教师答案必须为非空文本');
 if(!question.source||typeof question.source!=='object'||!['normal','enhanced','adapted'].includes(question.source.book)||question.source.term!==term||!['original','adapted','authored'].includes(question.source.kind))add('source','来源册别、版本或原题/改编标识无效');
 if(!['teach','practice','diagnostic'].includes(question.role))add('role','题目角色无效');
 if(question.steps!==undefined&&(!Array.isArray(question.steps)||question.steps.some(s=>typeof s!=='string')))add('steps','解答步骤必须为文本数组');
 if(question.table&&(!Array.isArray(question.table.headers)||!Array.isArray(question.table.rows)||question.table.rows.some(r=>!Array.isArray(r)||r.some(v=>!['string','number'].includes(typeof v)))||question.table.headers.some(v=>!['string','number'].includes(typeof v))))add('table','表格必须为标量标题和二维内容数组');
 if(question.options!=null&&(!Array.isArray(question.options)||!question.options.length||!question.options.every(option=>typeof option==='string'&&option.trim())))add('options','选择题选项必须是非空文字数组');
 if(question.studentContext!=null&&typeof question.studentContext!=='string')add('studentContext','前问题面必须是文字');
 if(question.studentWorkspace!=null&&!['drawing','proof'].includes(question.studentWorkspace))add('studentWorkspace','作答区域须为 drawing 或 proof');
 for(const k of ['sourceAliases','relations','externalDiagnostics'])if(question[k]!==undefined&&!Array.isArray(question[k]))add(k,'字段必须为数组');
 if(question.verified!==true)add('verified','内容尚未核验通过');
 if(typeof question.level!=='number'||!Number.isFinite(question.level)||question.level<1||question.level>4)add('level','难度必须是1至4的有限数值；文字说明请使用levelLabel');
 if(question.levelLabel!==undefined&&typeof question.levelLabel!=='string')add('levelLabel','难度标签必须为文本');
 if(question.enabled===false||['disabled','pending','draft','rejected','failed','quarantined','unverified','blocked','deferred'].includes(question.publicationStatus))add('publicationStatus','内容未获准发布或已隔离');
 for(const d of Array.isArray(question.externalDiagnostics)?question.externalDiagnostics:[])if(d?.severity!=='warning')add('externalDiagnostics',typeof d==='string'?d:d?.message||d?.code||'外部审核待处理');
 const v=question.verification,legacy=legacyQuestionHashes[`${term}:${question.id}`];
 if(!v||typeof v!=='object'||Array.isArray(v)){
  if(!legacy||sha256(stableJSON(question))!==legacy)add('verification','新内容或已变更旧内容缺少独立核验记录');
  return out;
 }
 const inherited=isBaselineQuestion(question,term),adapted=['adapted','authored'].includes(question.source?.kind)||question.source?.book==='adapted'||['adapted','authored'].includes(question.kind)||Boolean(question.adaptationReason);
 if(!POSITIVE.has(v.status)&&!(inherited&&AUTHORED.has(v.status)&&v.mathIndependent===true&&v.publisherAnswerChecked===false))add('verification.status','核验状态未获准或无可识别的明确结论');
 if(v.mathIndependent!==true)add('verification.mathIndependent','数学独立核验未通过');
 if(!adapted){
  for(const key of ['sourceVisual','publisherAnswerChecked'])if(v[key]!==true)add('verification.'+key,'原题来源或出版社对照未完成');
  if(!inherited&&v.formulaTranscriptionChecked!==true)add('verification.formulaTranscriptionChecked','新原题必须提供公式转写核验');
  if(!inherited&&(question.diagram||question.figure||question.table)&&v.figureTranscriptionChecked!==true)add('verification.figureTranscriptionChecked','新原题图表必须核验转写与条件');
 }
 const checkKeys=['sourceVisual','mathIndependent','formulaTranscriptionChecked','figureTranscriptionChecked','geometryConditionsChecked','conditionsChecked','domainRestrictionsChecked','answerChecked','formulaAndMathChecked','domainChecked'];
 for(const owner of [question,v])for(const key of checkKeys)if(Object.hasOwn(owner,key)){
  const value=owner[key],field=(owner===v?'verification.':'')+key;
  if(value!==null&&typeof value!=='boolean')add(field,'核验细项必须为boolean或明确待核null');
  if(value===false&&!(key==='sourceVisual'&&adapted))add(field,'核验总状态与明确未通过的细项矛盾');
 }
 if(v.checks&&typeof v.checks==='object')for(const [key,value] of Object.entries(v.checks))if(value===false)add('verification.checks.'+key,'核验细项未通过');
 const flags=[question,v].filter(o=>Object.hasOwn(o,'publisherAnswerChecked')).map(o=>o.publisherAnswerChecked),checked=flags[0];
 if(flags.some(f=>typeof f!=='boolean')||new Set(flags).size>1)add('verification.publisherAnswerChecked','出版社核对标志类型不正确或相互矛盾');
 const statuses=[question,v].flatMap(o=>['publisherComparison','publisherAgreement','publisherAnswerStatus'].filter(k=>Object.hasOwn(o,k)).map(k=>o[k]));
 for(const status of statuses)if(['conflict','disagrees','mismatch','disputed'].includes(status)||(['matched','agrees','match','consistent','partially-matched'].includes(status)&&checked!==true)||(['not-checked','not-applicable','not-applicable-adapted','not-applicable-adaptation','not_applicable_adapted','not-applicable-authored-adaptation'].includes(status)&&checked!==false))add('verification.publisherAnswerStatus','出版社核对结论与核对标志矛盾');
 if(statuses.includes('partially-matched'))for(const key of ['publisherMatchScope','independentlyDerivedScope'])if(typeof v[key]!=='string'||!v[key].trim())add('verification.'+key,'部分出版社核对必须明确原书核对和独立推导范围');
 return out;
}
export const questionPublishable=(question,term=question.source?.term)=>questionDiagnostics(question,term).length===0;
