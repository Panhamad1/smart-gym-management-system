import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

let modules = [];
await build({
  root: fileURLToPath(new URL('..', import.meta.url)),
  configFile: false,
  logLevel: 'error',
  plugins: [{
    name: 'verify-browser-dependency-boundary',
    generateBundle() { modules = [...this.getModuleIds()]; }
  }],
  build: { write: false }
});

const nodeModules = modules.filter(id => /@grpc[\\/]|index\.node\.|node:tls|node:http2/.test(id));
assert.deepEqual(nodeModules, [], 'Node-only transport entered the browser bundle');
const firestoreBrowser = modules.filter(id => /firestore.*index\.esm/.test(id));
assert.ok(firestoreBrowser.length > 0, 'Firestore browser entry was not verified');
console.log(JSON.stringify({ moduleCount: modules.length, grpcModules: nodeModules, firestoreBrowser }));
