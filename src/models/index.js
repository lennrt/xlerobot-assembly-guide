// Procedural models: everything in the tutorial that is not upstream CAD.
//
//   buildModel(name, M, opts)  -> THREE.Group (metres, Y-up; userData.anchors, userData.size)
//   screwGeometry(kind)        -> BufferGeometry for InstancedMesh (origin under the head, shank -Y)
//   cartLayout()               -> assembled world poses of the cart sub-parts
//   MODEL_NAMES                -> every name buildModel accepts
//
// Local-origin conventions are documented beside each builder.
import { buildFrame, buildPosts, buildTray, buildClamp, buildCastor, cartLayout, castorSeats } from './cart.js';
import { buildWalkerWheel, buildBearing, buildNutM3, buildWasherM3, screwGeometry, buildScrew } from './hardware.js';
import { buildBusServoBoard, buildPiCase, buildUsbHub, buildPowerStation, buildAdapter12v } from './electronics.js';
import { buildScrewdriver, buildHexKey, buildCutter, buildMarker, buildWrench, buildShippingBox } from './tools.js';
import { SCREWS } from './dims.js';
import { triCount } from './util.js';

const BUILDERS = {
  'cart.frame': buildFrame,        // world coordinates; origin = floor point under the cart centre
  'cart.posts': buildPosts,        // one pair; origin = floor point under the pair's midpoint, outward face = +X
  'cart.tray': buildTray,          // origin = centre of the inside floor surface, rim at +trayDepth
  'cart.clamp': buildClamp,        // origin = midpoint between the posts on the bolt axis, outward = +X
  'cart.castor': buildCastor,      // origin = top of the stem seat; opts.locking adds the brake pedal
  'wheel.walker': buildWalkerWheel, // origin = wheel centre, axle along X
  'bearing': buildBearing,         // origin = centre, axis along X
  'board.busServo': buildBusServoBoard, // origin = centre of the PCB underside, long side along X
  'pi.case': buildPiCase,          // origin = bottom centre
  'usb.hub': buildUsbHub,          // origin = bottom centre of the body
  'power.station': buildPowerStation, // origin = bottom centre, front panel faces +Z
  'power.adapter12v': buildAdapter12v, // origin = bottom centre of the brick, long side along X
  'tool.screwdriver': buildScrewdriver,
  'tool.hexKey': buildHexKey,
  'tool.cutter': buildCutter,
  'tool.marker': buildMarker,
  'tool.wrench': buildWrench,
  'box.shipping': buildShippingBox, // opts.size = [x, y, z], opts.open = 0..1; userData.setOpen(t)
  'nut.M3': buildNutM3,            // origin = centre, axis Y
  'washer.M3': buildWasherM3,
};

export const MODEL_NAMES = Object.keys(BUILDERS);

export function buildModel(name, M, opts = {}) {
  const b = BUILDERS[name];
  if (!b) throw new Error(`unknown procedural model: ${name}`);
  const g = b(M, opts);
  g.name = name;
  g.userData.model = name;
  g.userData.triangles = triCount(g);
  return g;
}

export const SCREW_KINDS = Object.keys(SCREWS);

export { screwGeometry, buildScrew, cartLayout, castorSeats, triCount };
