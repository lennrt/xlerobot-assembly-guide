// A small index buffer for distant parts. Keep the original positions,
// normals, pivots, animation and hit targets. Swap only during a draw.
import * as T from '../../vendor/three/three.module.min.js';

function indexed(source, indices) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', source.attributes.position);
  geometry.setAttribute('normal', source.attributes.normal);
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  geometry.boundingSphere = source.boundingSphere;
  geometry.boundingBox = source.boundingBox;
  return geometry;
}

export function distantMeshes(assets, index, buf) {
  if (buf.byteLength !== index.bytes) throw new Error('Incomplete motion data');
  const meshes = new Map();
  for (const [name, item] of Object.entries(index.meshes)) {
    const base = assets.meshes.get(name).geometry;
    const ids = new Uint16Array(buf, item.start * 2, item.count);
    if (!ids.length || ids.length % 3 || ids.some((i) => i >= base.attributes.position.count)) {
      throw new Error('Invalid motion mesh ' + name);
    }
    meshes.set(base, indexed(base, ids));
  }
  return meshes;
}

// A screw below reading size needs a head and a shaft. Close-ups always
// use the detailed recess and thread, even in Fast mode.
function tinyFixing([diameter, length, head, height, style]) {
  const r = diameter / 2, R = head / 2;
  const nut = style === 'nut';
  const profile = nut
    ? [[r, 0], [R, 0], [R, height], [r, height], [r, 0]]
    : [[0, -length], [r, -length], [r, 0], [R, 0], [R, height], [0, height]];
  return new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), nut ? 6 : 10);
}

// Reuse the tube rings, including both ends. A lead being connected or
// removed retains all its segments so the moving endpoint stays exact.
function lightTube(g) {
  const { tubularSegments: n, radialSegments: sides } = g.parameters;
  const ids = [];
  for (let s = 0; s < n; s += 3) {
    const end = Math.min(s + 3, n);
    for (let j = 0; j < sides; j += 2) {
      const a = s * (sides + 1) + j;
      const b = end * (sides + 1) + j;
      ids.push(a, b, a + 2, b, b + 2, a + 2);
    }
  }
  const lite = indexed(g, Uint16Array.from(ids));
  g.addEventListener('dispose', () => lite.dispose());
  return lite;
}

export class MotionDetail {
  constructor(assets) {
    this.assets = assets;
    this.meshes = new Map();
    this.tubes = new WeakMap();
    this.fixings = new Map();
    this.ready = false;
    this.drawn = 0;
  }

  prepare() {
    this.loading ??= this.assets.motion().then(({ index, buf }) => {
      this.meshes = distantMeshes(this.assets, index, buf);
      this.ready = true;
    }).catch(() => { /* Optional. Full geometry works if this pack is absent. */ });
    return this.loading;
  }

  draw(view, render) {
    const { scene, camera, controls, renderer } = view;
    const pixels = renderer.domElement.height * camera.projectionMatrix.elements[5] / 2;
    const scale = pixels / camera.position.distanceTo(controls.target);
    const position = new T.Vector3();
    const swaps = [];
    try {
      scene.traverseVisible((object) => {
        if (!object.isMesh) return;
        const base = object.geometry;
        const dims = object.userData.dims;
        let next;
        if (this.meshes.has(base)) {
          // The rig stores the current world transform on each part.
          const d = position.setFromMatrixPosition(object.matrix).distanceTo(camera.position);
          const r = base.boundingSphere.radius;
          if (d > r && 2 * r * pixels / (d - r) < 215) next = this.meshes.get(base);
        } else if (object.isInstancedMesh && dims && scale * dims[2] < 14) {
          if (!this.fixings.has(dims)) this.fixings.set(dims, tinyFixing(dims));
          next = this.fixings.get(dims);
        } else if (base.type === 'TubeGeometry' && object.name.startsWith('cable:') &&
                   base.parameters.radialSegments % 2 === 0 && scale * base.parameters.radius < 3 &&
                   base.drawRange.start === 0 && base.drawRange.count >= base.index.count) {
          if (!this.tubes.has(base)) this.tubes.set(base, lightTube(base));
          next = this.tubes.get(base);
        }
        if (!next) return;
        swaps.push([object, base]);
        object.geometry = next;
      });
      this.drawn = swaps.length;
      render();
    } finally {
      for (const [object, geometry] of swaps) object.geometry = geometry;
    }
  }
}
