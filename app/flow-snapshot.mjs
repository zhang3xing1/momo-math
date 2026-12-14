import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const defaultRoot=fileURLToPath(new URL('./public/',import.meta.url));
const fail=message=>Object.assign(Error(message),{status:409});
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
// Resolve only student diagram assets; original source pages are teacher material.
export function freezeQuestion(question,catalogs,{assetRoot=defaultRoot}={}){
 const q=structuredClone(question),term=q.source?.term,m=catalogs[term]?.methods.find(m=>m.id===q.methodId);
 if(m)q.methodSnapshot=structuredClone(m);
 const chapter=catalogs[term]?.chapters.find(c=>c.id===m?.chapter);if(chapter)q.chapterSnapshot=structuredClone(chapter);
 if(q.diagram){
  if(typeof q.diagram!=='string')throw fail(`${q.id}.diagram：题图必须是路径或嵌入图片。`);
  const inline=q.diagram.match(/^data:(image\/(?:png|webp|svg\+xml|jpeg|gif));base64,([A-Za-z0-9+/=\r\n]+)$/);
  let bytes,mime;
  if(inline){mime=inline[1];bytes=Buffer.from(inline[2],'base64');}
  else {
   if(!/^\/(?:sources|diagrams|assets)\//.test(q.diagram)||q.diagram.includes('..')||/[?#\\]/.test(q.diagram))throw fail(`${q.id}.diagram：题图必须来自学生图形资源目录，不能使用来源整页或外部URL。`);
   const root=fs.realpathSync(assetRoot),requested=path.resolve(root,'.'+q.diagram);let real;
   try{real=fs.realpathSync(requested);}catch{throw fail(`${q.id}.diagram：题图资源不存在：${q.diagram}`);}
   if(!real.startsWith(root+path.sep))throw fail(`${q.id}.diagram：题图超出资源目录。`);
   mime={'.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif'}[path.extname(real).toLowerCase()];
   if(!mime)throw fail(`${q.id}.diagram：不支持的题图类型。`);bytes=fs.readFileSync(real);
  }
  const sha256=digest(bytes),expected=q.diagramSha256||q.assets?.diagram?.sha256;
  if(expected&&expected!==sha256)throw fail(`${q.id}.diagram：题图SHA-256与内容包不符。`);
  q.resourceSnapshot={diagram:{sha256,mime,bytes:bytes.length}};
  q.diagram=`data:${mime};base64,${bytes.toString('base64')}`;
 }
 return q;
}
