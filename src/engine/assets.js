// Loads the quantised mesh pack (assets/meshes.bin + meshes.json) and cad.json.
import * as THREE from '../../vendor/three/three.module.min.js';

// The downloadable guide embeds exactly these files. The repository uses
// ordinary requests and falls back to text on sites that reject binary packs.
function reader(base) {
  const bundled = document.getElementById('packed-guide');
  const files = bundled ? JSON.parse(bundled.textContent) : null;
  const request = async (name) => {
    const res = await fetch(base + name);
    if (!res.ok) throw new Error(`Could not load ${name} (HTTP ${res.status})`);
    return res;
  };
  const json = async (name) => files ? files[name] : (await request(name)).json();
  const binary = async (stem, bytes) => {
    const name = stem + '.bin';
    if (!files) {
      try {
        const buf = await (await request(name)).arrayBuffer();
        if (buf.byteLength === bytes) return buf;
      } catch { /* try the text file */ }
    }
    const encoded = files ? files[name] : await (await request(stem + '.b64.txt')).text();
    const bin = atob(encoded.trim());
    if (bin.length !== bytes) throw new Error(`Incomplete geometry file ${name}`);
    const view = new Uint8Array(bytes);
    for (let i = 0; i < bytes; i++) view[i] = bin.charCodeAt(i);
    return view.buffer;
  };
  return { json, binary };
}

export async function loadAssets(base = 'assets/', onProgress = () => {}) {
  const { json, binary } = reader(base);
  onProgress(0.05, 'Reading part list');
  const [manifest, cad] = await Promise.all([json('meshes.json'), json('cad.json')]);
  onProgress(0.2, 'Downloading geometry');
  const buf = await binary('meshes', manifest.bytes);
  onProgress(0.7, 'Building meshes');
  const assets = parseAssets(manifest, cad, buf);
  assets.motion = async () => {
    const index = await json('motion.json');
    if (index.originalBytes !== manifest.bytes) throw new Error('Different geometry revision');
    return { index, buf: await binary('motion', index.bytes) };
  };
  onProgress(1, 'Ready');
  return assets;
}

// Turns the downloaded pack into geometries. Separate from the fetching so that a script
// outside the browser (tools/check.mjs) can build the same robot from the files on disk.
export function parseAssets(manifest, cad, buf) {
  const meshes = new Map();
  for (const [name, m] of Object.entries(manifest.meshes)) {
    const q = new Int16Array(buf, m.pos, m.v * 3);
    const pos = new Float32Array(m.v * 3);
    const s = m.scale / 32767;
    for (let i = 0; i < q.length; i++) pos[i] = q[i] * s;
    const nrm = new Int8Array(buf, m.nrm, m.v * 3);
    const idx = m.idxType === 'u16'
      ? new Uint16Array(buf, m.idx, m.tris * 3)
      : new Uint32Array(buf, m.idx, m.tris * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const half = new THREE.Vector3(...m.half);
    g.boundingBox = new THREE.Box3(half.clone().negate(), half.clone());
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), half.length());
    meshes.set(name, {
      name,
      geometry: g,
      center: new THREE.Vector3(...m.center), // bbox centre in the mesh's native frame
      half,
      tris: m.tris,
      source: m.source,
    });
  }
  return { meshes, cad, manifest };
}
