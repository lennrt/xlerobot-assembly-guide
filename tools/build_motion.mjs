#!/usr/bin/env node
// Optional build dependency only. Run from the project root after updating meshes.bin.
// npm install --prefix build/meshopt13 --no-save --ignore-scripts meshoptimizer@1.3.0
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { MeshoptSimplifier as simplifier } from '../build/meshopt13/node_modules/meshoptimizer/meshopt_simplifier.js';
import { Vector3 } from '../vendor/three/three.module.min.js';
import { readPack } from './lib/build.mjs';

const { manifest, bin } = readPack();
const index = {
  source: createHash('sha256').update(bin).digest('hex'), originalBytes: bin.length,
  bytes: 0, meshes: {},
};
const data = [];
let full = 0;
await simplifier.ready;

for (const [name, src] of Object.entries(manifest.meshes)) {
  if (src.tris < 1800 || src.idxType !== 'u16') continue;
  const p = new Int16Array(bin.buffer, bin.byteOffset + src.pos, src.v * 3);
  const n = new Int8Array(bin.buffer, bin.byteOffset + src.nrm, src.v * 3);
  const ix = new Uint16Array(bin.buffer, bin.byteOffset + src.idx, src.tris * 3);
  // The original file splits vertices at sharp edges. Weld equal positions
  // while reducing topology. Recover the appropriate face normals below.
  const groups = new Map(), splits = [], first = [];
  for (let i = 0; i < src.v; i++) {
    const key = p[3*i] + ',' + p[3*i+1] + ',' + p[3*i+2];
    let group = groups.get(key);
    if (!group) { group = []; groups.set(key, group); }
    group.push(i);
    first[i] = group[0];
    splits[i] = group;
  }
  const original = Uint32Array.from(ix, (i) => first[i]);
  // Preserve the six extreme coordinates of each part exactly. One
  // vertex per plane is sufficient, even on a broad planar flange.
  const lock = new Uint8Array(src.v);
  for (let d = 0; d < 3; d++) {
    let lo = original[0], hi = original[0];
    for (const i of original) {
      if (p[3*i+d] < p[3*lo+d]) lo = i;
      if (p[3*i+d] > p[3*hi+d]) hi = i;
    }
    lock[lo] = lock[hi] = 1;
  }
  const [triangles, error] = simplifier.simplifyWithAttributes(
    original, Float32Array.from(p), 3, new Float32Array(), 0, [], lock,
    Math.floor(src.tris * .045) * 3, .004, ['Permissive', 'PreserveFolds'],
  );
  if (triangles.length > .85 * ix.length) continue;
  const reduced = new Uint16Array(triangles.length);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3();
  for (let j = 0; j < triangles.length; j += 3) {
    a.fromArray(p, 3*triangles[j]);
    b.fromArray(p, 3*triangles[j+1]).sub(a);
    c.fromArray(p, 3*triangles[j+2]).sub(a);
    const face = b.cross(c);
    for (let k = j; k < j+3; k++) {
      let best = -Infinity;
      for (const i of splits[triangles[k]]) {
        const score = face.dot(normal.fromArray(n, 3*i));
        if (score > best) { reduced[k] = i; best = score; }
      }
    }
  }
  index.meshes[name] = { start: index.bytes / 2, count: reduced.length, error: +error.toFixed(7) };
  full += ix.length;
  index.bytes += reduced.byteLength;
  data.push(Buffer.from(reduced.buffer));
  console.log(name, src.tris, reduced.length / 3, error.toFixed(4));
}
fs.writeFileSync('assets/motion.bin', Buffer.concat(data));
fs.writeFileSync('assets/motion.json', JSON.stringify(index, null, 2) + '\n');
console.log(full / 3, 'to', index.bytes / 6, 'triangles,', index.bytes, 'bytes');
