// Spawned by check.mjs. Never start a server with the application's default data directory.
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';

if (!process.send || !process.env.DATA_DIR) throw Error('Run check.mjs');
const {createApp} = await import(pathToFileURL(join(process.argv[2], 'server.mjs')));
const server = createApp({dataDir: process.env.DATA_DIR});
server.listen(0, '127.0.0.1', () => process.send(server.address().port));
process.on('disconnect', () => server.close());
