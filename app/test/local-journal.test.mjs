import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('offline import is all-or-nothing on invalid content or storage failure; a retry merges once', async () => {
  const elements = new Map(), source = fs.readFileSync(new URL('../public/upper6.js',import.meta.url),'utf8');
  const getElementById = id => {if(!elements.has(id))elements.set(id,{});return elements.get(id);};
  let full = true, disk = '[]';
  const context = vm.createContext({document:{getElementById,querySelectorAll:()=>[]},localStorage:{
    getItem:()=>disk,setItem:(_key,value)=>{if(full)throw Error('storage full'); disk=value;},
  }});
  vm.runInContext(source,context);
  const version=vm.runInContext('DATA.version',context);
  const event={methodId:'4-01',type:'teaching',note:'observed'};
  const upload=events=>getElementById('import-log').onchange({target:{files:[{text:async()=>JSON.stringify({schema:1,version,events})}]}});
  const size=()=>vm.runInContext('journal.length',context);
  await upload([event]);assert.equal(size(),0);assert.equal(disk,'[]');
  full=false;await upload([event,{...event,note:''}]);assert.equal(size(),0);assert.equal(disk,'[]');
  await upload([event,event]);await upload([event]);assert.equal(size(),1);assert.deepEqual(JSON.parse(disk),[event]);
});
