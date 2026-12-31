// Depth-based contact shading for the close views. Resolve multisampled
// geometry in linear light before tone mapping. The destination overlays
// have their own depth buffer and are drawn after the opaque workpiece.
import * as THREE from '../../vendor/three/three.module.min.js';

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const fragmentShader = `
  varying vec2 coord;
  uniform sampler2D colour, depth;
  uniform mat4 lens;
  uniform vec2 px;
  uniform float radius;

  vec3 positionAt(vec2 p) {
    // The depth attachment has one level. Explicit LOD avoids undefined
    // screen derivatives when adjacent fragments exit the contact pass early.
    vec4 view = lens * vec4(p * 2. - 1., textureLod(depth, p, 0.).r * 2. - 1., 1.);
    return view.xyz / view.w;
  }
  // Select the nearer neighbour at silhouettes. Crossing the edge for a
  // derivative would smear the dark rim of a hole over the adjacent face.
  vec3 tangentAt(vec3 centre, vec2 offset) {
    vec3 l = centre - positionAt(coord - offset);
    vec3 r = positionAt(coord + offset) - centre;
    return abs(l.z) < abs(r.z) ? l : r;
  }
  float contact() {
    vec3 p = positionAt(coord);
    vec3 x = tangentAt(p, vec2(px.x, 0.));
    vec3 y = tangentAt(p, vec2(0., px.y));
    vec3 crossXY = cross(x, y);
    if (dot(crossXY, crossXY) < 1.e-25) return 1.;
    vec3 n = normalize(crossXY);
    float metre = max(.000001, -2. * p.z * lens[1][1] * px.y);
    float size = clamp(radius / metre, 4., 64.);
    float phase = 6.283185 * fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    vec2 dir = vec2(cos(phase), sin(phase));
    float sum = 0.;
    for (int i = 0; i < 20; ++i) {
      float f = (float(i) + .5) / 20.;
      vec2 at = coord + floor(dir * (1.35 + f*f*size) + .5) * px;
      vec3 delta = positionAt(at) - p;
      float distanceToSample = length(delta);
      float facing = max(0., dot(n, delta) / max(1.e-6, distanceToSample) - .055);
      sum += facing * (1. - smoothstep(.20 * radius, radius, distanceToSample));
      dir = mat2(-.737369, .67549, -.67549, -.737369) * dir;
    }
    return max(.40, 1. - .145 * sum);
  }
  void main() {
    vec4 c = texture2D(colour,coord);
    if (c.a < .001) { gl_FragColor = vec4(0.); return; }
    float visibility = textureLod(depth, coord, 0.).r < 1. ? contact() : 1.;
    gl_FragColor = vec4(c.rgb * visibility / c.a, c.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= c.a;
  }
`;

export class ContactPass {
  constructor(renderer) {
    const gl = renderer.getContext();
    const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      samples: samples.includes(4) ? 4 : samples.includes(2) ? 2 : 0,
      depthTexture: new THREE.DepthTexture(1, 1), type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.uniforms = {
      colour: { value: this.target.texture }, depth: { value: this.target.depthTexture },
      lens: { value: null }, px: { value: new THREE.Vector2() }, radius: { value: .01 },
    };
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, vertexShader, fragmentShader,
    }));
    this.plane.frustumCulled = false;
    this.lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.size = new THREE.Vector2();
  }

  render(renderer, scene, camera, distance, ghosts) {
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    this.target.setSize(x, y);
    // Three recreates the depth attachment when the viewport changes.
    this.uniforms.depth.value = this.target.depthTexture;
    this.uniforms.lens.value = camera.projectionMatrixInverse;
    this.uniforms.px.value.set(1 / x, 1 / y);
    this.uniforms.radius.value = Math.min(.065, Math.max(.0015, .027 * distance));
    renderer.setRenderTarget(this.target);
    camera.layers.set(0);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.plane, this.lens);
    if (ghosts) {
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = false;
      camera.layers.set(1);
      renderer.render(scene, camera);
      camera.layers.enable(0);
      renderer.autoClear = true;
      renderer.shadowMap.autoUpdate = auto;
    }
  }
}

// A hard silhouette behind a detached part can look like an extra part.
// Only the floor uses this wider penumbra. The small socket and thread
// shadows keep Three's full-resolution PCF. Depth is linear in the key's
// orthographic projection, so the shadow broadens with the stand-off.
export function softenFloor(material) {
  material.onBeforeCompile = (shader) => {
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    const start = chunk.indexOf('float getShadow(');
    const begin = chunk.indexOf('if ( frustumTest ) {', start);
    const end = chunk.indexOf('return mix( 1.0, shadow, shadowIntensity );', begin);
    if (start < 0 || begin < 0 || end < 0) return;
    const filter = `
      if (frustumTest) {
        float phase = 6.283185 * fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        vec2 dir = vec2(cos(phase),sin(phase));
        mat2 turn = mat2(-.737369, .67549, -.67549, -.737369);
        float blockers = .01;
        float gap = 0.;
        for (int i=0; i<10; ++i) {
          vec2 p = shadowCoord.xy + dir * .003 * float(i);
          float dz = shadowCoord.z - unpackRGBAToDepth(texture2D(shadowMap, p));
          if (dz > .0001) { gap += dz; blockers += 1.; }
          dir = turn * dir;
        }
        if (blockers > .02) {
          float span = clamp(.94 * gap / blockers, .0035, .044);
          float covered = 0.;
          for (int i=0; i<28; ++i) {
            vec2 p = shadowCoord.xy + dir * span * sqrt((float(i)+.5)/28.);
            float dz = shadowCoord.z - unpackRGBAToDepth(texture2D(shadowMap, p));
            covered += smoothstep(.0, .001, dz);
            dir = turn * dir;
          }
          shadow = 1. - covered / 28.;
        }
      }
    `;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <shadowmap_pars_fragment>', chunk.slice(0, begin) + filter + chunk.slice(end));
  };
}
