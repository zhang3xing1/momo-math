import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createApp} from '../server.mjs';
import {content} from '../flow.mjs';

// Synthetic fixtures only: all server writes remain in a disposable local directory.
async function harness(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'momo-flow-payload-'));
 const server=createApp({dataDir:dir});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
 const origin=`http://127.0.0.1:${server.address().port}`;
 let auth;
 const api=async(route,method='GET',data)=>{
  const response=await fetch(origin+route,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:`Bearer ${auth.key}`}:{})},...(data===undefined?{}:{body:JSON.stringify(data)})});
  return {status:response.status,data:await response.json()};
 };
 const created=await api('/api/flow/profiles','POST',{name:'Synthetic payload acceptance'});
 assert.equal(created.status,201);auth=created.data;
 const file=path.join(dir,auth.id+'.json'),profile=JSON.parse(fs.readFileSync(file));
 profile.taught=Object.fromEntries(Object.entries(content.terms).map(([term,catalog])=>['2026:'+term,catalog.methods.map(m=>m.id)]));
 fs.writeFileSync(file,JSON.stringify(profile));
 const chunked=(route,data)=>new Promise((resolve,reject)=>{
  const request=http.request(origin+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${auth.key}`,'Transfer-Encoding':'chunked'}},response=>{
   const chunks=[];
   response.on('data',chunk=>chunks.push(chunk));response.on('error',reject);
   response.on('end',()=>{try{resolve({status:response.statusCode,data:JSON.parse(Buffer.concat(chunks).toString('utf8'))});}catch(error){reject(error);}});
  });
  request.on('error',reject);request.setTimeout(5000,()=>request.destroy(Error('Timed out awaiting chunked response')));
  const encoded=Buffer.from(JSON.stringify(data));
  for(let offset=0;offset<encoded.length;offset+=8192)request.write(encoded.subarray(offset,offset+8192));
  request.end();
 });
 return {api,chunked,file,dir,route:'/api/flow/profiles/'+auth.id};
}
const bytes=data=>Buffer.byteLength(JSON.stringify(data));
const row=count=>({term:'6b',chapterIds:content.terms['6b'].chapters.map(c=>c.id),methodIds:content.terms['6b'].methods.map(m=>m.id),version:'mixed',count,taughtOnly:true});
const options=quotaRows=>({year:'2026',purpose:'review',maxLevel:4,repeatPolicy:'allow',order:'easy',includeAdapted:true,quotaRows});

test('flow payload: legal twenty-row explicit-method conditions preview, generate and save as a template',async t=>{
 const h=await harness(t),opts=options(Array.from({length:20},()=>row(1)));
 assert.ok(bytes(opts)>32_768,'fixture must reproduce the original request-size failure');
 assert.ok(bytes(opts)<262_144);
 const original=fs.readFileSync(h.file,'utf8');
 const preview=await h.api(h.route+'/preview','POST',opts);
 assert.equal(preview.status,200);assert.equal(preview.data.canGenerate,true);
 assert.equal(preview.data.rows.length,20);assert.ok(preview.data.rows.every(r=>r.allocated===1));
 assert.equal(fs.readFileSync(h.file,'utf8'),original,'preview must remain read-only');
 const generated=await h.api(h.route+'/papers','POST',{...opts,requestId:'large-quota'});
 assert.equal(generated.status,201);assert.equal(generated.data.items.length,20);
 assert.equal(new Set(generated.data.items.map(q=>q.sourceKey)).size,20);
 const saved=await h.api(h.route+'/templates','POST',{name:'Twenty explicit method groups',options:opts});
 assert.equal(saved.status,201);assert.equal(saved.data.options.quotaRows.length,20);
 assert.ok(saved.data.options.quotaRows.every(r=>r.methodIds.length===content.terms['6b'].methods.length));
});

test('flow payload: one hundred questions each accept five hundred Chinese evidence characters',async t=>{
 const h=await harness(t);
 const generated=await h.api(h.route+'/papers','POST',{...options([row(100)]),requestId:'hundred-items'});
 assert.equal(generated.status,201);assert.equal(generated.data.items.length,100);
 const evidence='验'.repeat(500),entries=Object.fromEntries(generated.data.items.map(q=>[q.id,{status:'wrong',evidence}]));
 const payload={revision:0,entries};
 assert.ok(bytes(payload)>150_000);assert.ok(bytes(payload)<262_144);
 const saved=await h.api(h.route+'/results/'+generated.data.id,'PATCH',payload);
 assert.equal(saved.status,200);assert.equal(Object.keys(saved.data.entries).length,100);
 assert.ok(Object.values(saved.data.entries).every(r=>r.evidence===evidence));
 const readback=await h.api(h.route);
 assert.deepEqual(readback.data.results[generated.data.id].entries,entries);
 assert.equal(readback.data.results[generated.data.id].history.length,1);
});

test('flow payload: over 256KiB rejects before writes while legacy classroom requests retain the 32KiB cap',async t=>{
 const h=await harness(t),opts=options([row(1)]);
 const generated=await h.api(h.route+'/papers','POST',{...opts,requestId:'small-baseline'});
 assert.equal(generated.status,201);
 const original=fs.readFileSync(h.file,'utf8'),padding='x'.repeat(262_144);
 const attempts=[
  ['/preview','POST',{...opts,padding}],
  ['/papers','POST',{...opts,requestId:'too-large',padding}],
  ['/templates','POST',{name:'Too large',options:opts,padding}],
  ['/results/'+generated.data.id,'PATCH',{revision:0,entries:{},padding}],
 ];
 for(const [suffix,method,payload] of attempts){
  assert.ok(bytes(payload)>262_144);
  const response=await h.api(h.route+suffix,method,payload);
  assert.equal(response.status,413,suffix);
  assert.equal(fs.readFileSync(h.file,'utf8'),original,suffix+' must not write the archive');
 }
 const chunked=await h.chunked(h.route+'/preview',{...opts,padding});
 assert.equal(chunked.status,413,'unknown-length chunked requests must also receive 413, not a reset connection');
 assert.equal(fs.readFileSync(h.file,'utf8'),original);
 const files=fs.readdirSync(h.dir).sort();
 const legacy=await h.api('/api/rooms','POST',{title:'Synthetic oversized classroom',padding:'x'.repeat(32_768)});
 assert.equal(legacy.status,413);
 assert.deepEqual(fs.readdirSync(h.dir).sort(),files,'rejected classroom creation must not create a data file');
 assert.equal(fs.readFileSync(h.file,'utf8'),original);
});
