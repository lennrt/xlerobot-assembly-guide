// Builds the guide's data model outside a browser, for the command-line tools: the mesh pack
// from disk, then the robot, the rig and the compiled timeline of one build option.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../vendor/three/three.module.min.js';
import { parseAssets } from '../../src/engine/assets.js';
import { Materials } from '../../src/engine/materials.js';
import { buildRobot } from '../../src/engine/robot.js';
import { Rig } from '../../src/engine/rig.js';
import { Cables } from '../../src/engine/cables.js';
import { compileTimeline } from '../../src/engine/timeline.js';
import { buildModel, screwGeometry, cartLayout } from '../../src/models/index.js';
import { SCREWS } from '../../src/models/dims.js';
import { chapters } from '../../tutorial/steps.js';
import { LOOSE_PARTS, SPOTS, cableDefs } from '../../tutorial/kit.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function readPack() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/meshes.json')));
  const cad = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/cad.json')));
  const bin = fs.readFileSync(path.join(ROOT, 'assets/meshes.bin'));
  return { manifest, cad, bin };
}

export function loadAssets({ manifest, cad, bin } = readPack()) {
  return parseAssets(manifest, cad, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
}

// Throws if the steps do not compile at all; lesser mistakes end up in tl.warnings.
// The builds the guide has: each build option, with the arms as loose parts or assembled.
// `key` names a build in file names (cart, kit, cart-assembled, kit-assembled).
export const BUILDS = [
  { key: 'cart', variant: 'cart', arms: 'loose' },
  { key: 'kit', variant: 'kit', arms: 'loose' },
  { key: 'cart-assembled', variant: 'cart', arms: 'assembled' },
  { key: 'kit-assembled', variant: 'kit', arms: 'assembled' },
];

export function compile(assets, variant, arms = 'loose') {
  const robot = buildRobot(assets, cartLayout());
  const materials = new Materials();
  const rig = new Rig({ robot, assets, materials, buildModel, screwGeometry });
  for (const lp of LOOSE_PARTS) rig.addLoosePart({ ...lp, frame: 'world', local: new THREE.Matrix4(), loose: true }, buildModel);
  const defs = cableDefs(variant);
  const cables = new Cables({ rig, materials, defs });
  const tl = compileTimeline({ chapters, variant, have: arms === 'assembled' ? ['arms'] : [], rig, spots: SPOTS, dims: SCREWS });
  return { robot, rig, materials, cables, defs, tl };
}
