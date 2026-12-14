import fs from 'node:fs';
import path from 'node:path';
import { fail } from './flow-domain.mjs';
export function profileStore(dataDir) {
  const file = (id) => {
    if (!/^FLOW-[a-f0-9]{16}$/.test(id)) throw fail('学习档案不存在。', 404);
    return path.join(dataDir, id + '.json');
  };
  const read = (id) => {
    try {
      return JSON.parse(fs.readFileSync(file(id), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') throw fail('学习档案不存在。', 404);
      throw e;
    }
  };
  const save = (p) => {
    const dest = file(p.id),
      tmp = dest + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(p), { mode: 0o600 });
    fs.renameSync(tmp, dest);
  };
  const remove = (id) => fs.unlinkSync(file(id));
  function readRoom(code) {
    if (typeof code !== 'string' || !/^[A-Z2-9]{6}$/.test(code)) throw fail('旧课堂入口无效。');
    let room;
    try {
      room = JSON.parse(fs.readFileSync(path.join(dataDir, code + '.json'), 'utf8'));
    } catch {
      throw fail('旧课堂不存在。', 404);
    }
    return room;
  }
  return { read, save, remove, readRoom };
}
