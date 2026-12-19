// Schematic test fixtures. These are deliberately outside the kit catalogue.
// They show the required free space below the tyres, not a rated stand design.
import { THREE, box, mk, place } from './util.js';
import { CART } from './dims.js';

export const LIFT = 0.028;

export function makeSupports(materials) {
  const fixtures = new THREE.Group();
  const pairs = [];
  for (const cart of [true, false]) for (const side of ['L', 'R']) {
    const g = new THREE.Group();
    const h = LIFT + (cart ? CART.tubeY - CART.tubeR : 0.042525);
    const w = cart ? 0.044 : 0.036;
    const d = cart ? 0.144 : 0.043;
    const pad = materials.get('rubberBlack');
    const body = materials.variant('plasticGrey', { color: 0x607487, roughness: 0.6, metalness: 0.3 });
    const stripe = materials.variant('plasticWhite', { color: 0xf2a531 });
    const slab = (a, b, y, thick, m) => g.add(mk(place(box(a, thick, b, 0.0015), 0, y + thick / 2, 0), m));
    slab(w + 0.036, d + 0.04, 0, 0.008, pad);
    slab(w + 0.028, d + 0.032, 0.008, 0.01, body);
    slab(w, d, 0.018, h - 0.031, body);
    slab(w + 0.001, d + 0.001, h - 0.013, 0.006, stripe);
    slab(w + 0.002, d + 0.002, h - 0.007, 0.007, pad);
    g.name = 'Test support ' + side;
    g.visible = false;
    fixtures.add(g);
    pairs.push({ g, cart, side });
  }
  fixtures.visible = false;
  fixtures.userData.pose = (rig, variant) => {
    fixtures.visible = !!variant;
    if (!variant) return;
    for (const { g, cart, side } of pairs) {
      g.visible = cart === (variant === 'cart');
      if (!g.visible) continue;
      const sign = side === 'L' ? 1 : -1;
      if (cart) g.position.set(sign * CART.frameHalfX, 0, -0.017).applyMatrix4(rig.frameWorld.get('cart'));
      else {
        const motor = 'W' + side + (side === 'L' ? '.s9' : '.s10');
        const { pos } = rig.anchorWorld(motor + ':socket0');
        g.position.set(pos.x + sign * 0.016, 0, pos.z + 0.012);
      }
      g.position.y = 0;
    }
  };
  return fixtures;
}
