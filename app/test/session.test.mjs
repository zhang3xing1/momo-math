import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
function classroom() {
  const requests = [], listeners = new Map();
  const context = vm.createContext({
    document: { addEventListener: (name, fn) => listeners.set(name, fn), querySelectorAll: () => [], querySelector: () => ({}) },
    location: { pathname: '/legacy.html', hash: '' }, window: { addEventListener() {} },
    history: { replaceState() {} }, localStorage: { getItem: () => '[]', setItem() {} },
    fetch: () => new Promise(() => {}), setInterval() {}, setTimeout() {}, clearTimeout() {}, AbortController,
    requests,
  });
  const evaluate = script => vm.runInContext(script, context);
  evaluate(source);
  evaluate(`renderRoom=()=>{}; toast=()=>{}; api=(route)=>new Promise(resolve=>requests.push({route,resolve}));`);
  const enter = async code => {
    const entering = evaluate(`enter('${code}','fixture',{code:'${code}',role:'teacher',revision:1,question:{id:'same',groupId:'group'}})`);
    requests.pop().resolve({}); await entering;
  };
  return { evaluate, requests, enter, listeners };
}

test('a late PATCH cannot revive an old classroom, even when its revision is higher', async () => {
  const { evaluate, requests, enter } = classroom();
  await enter('AAAAAA');
  evaluate(`methodDrafts.set('same',{note:'old'});`);
  const saving = evaluate(`update({mode:'practice'})`);
  const old = requests.pop();
  await enter('BBBBBB');
  old.resolve({code:'AAAAAA', revision:30});
  assert.equal(await saving, false);
  assert.equal(evaluate('room.code'), 'BBBBBB');
  assert.equal(evaluate('methodDrafts.size'), 0);
});

test('a draft edited while its first submission is pending survives the acknowledgement', async () => {
  const { evaluate, requests, enter, listeners } = classroom();
  await enter('AAAAAA');
  evaluate(`drafts.set('same',{text:'first',feeling:'independent'});`);
  const submit = listeners.get('submit')({target:{id:'response-form',querySelector:()=>({})},preventDefault(){}});
  listeners.get('input')({target:{id:'answer-text',value:'edited',hasAttribute:()=>false}});
  requests.pop().resolve({code:'AAAAAA',revision:2,question:{id:'same'}});
  await submit;
  assert.equal(evaluate(`drafts.get('same').text`),'edited');
  assert.equal(evaluate(`drafts.get('same').requestId`),undefined);
});
