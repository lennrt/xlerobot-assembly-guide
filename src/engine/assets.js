// Loads the quantised mesh pack (assets/meshes.bin + meshes.json) and cad.json.
import * as THREE from '../../vendor/three/three.module.min.js';

export async function loadAssets(base = 'assets/', onProgress = () => {}) {
  const get = async (name, kind) => {
    const res = await fetch(base + name);
    if (!res.ok) throw new Error(`Could not load ${name} (HTTP ${res.status})`);
    return kind === 'json' ? res.json() : res.arrayBuffer();
  };
  onProgress(0.05, 'Reading part list');
  const [manifest, cad] = await Promise.all([get('meshes.json', 'json'), get('cad.json', 'json')]);
  onProgress(0.2, 'Downloading geometry');
  // Some static hosts only serve a fixed list of file types. For those the pack is also
  // published as base64 text (tools/build_hosted_page.py); fall back to it if the binary is not there.
  let buf;
  try {
    buf = await get('meshes.bin', 'bin');
    if (buf.byteLength !== manifest.bytes) throw new Error('unexpected size');
  } catch (e) {
    const res = await fetch(base + 'meshes.b64.txt');
    if (!res.ok) throw new Error(`Could not load the mesh pack (HTTP ${res.status})`);
    const bin = atob((await res.text()).trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    buf = bytes.buffer;
  }
  onProgress(0.7, 'Building meshes');
  const assets = parseAssets(manifest, cad, buf);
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
