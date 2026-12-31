// Shared dimensions, in METRES, Y-up. World axes for the finished robot:
//   +X = robot's left (screen right when facing the robot)
//   +Y = up
//   +Z = FRONT (the long side that carries the two drive wheels and the arms)
//
// IKEA RASKOG numbers are approximations of the real cart (nominal 35 x 45 x 78 cm); the
// frame tube (dia 20 mm) and corner bend radius (42 mm) are taken from the channel in the
// XLeRobot 0.4.0 wheel-mount CAD, which is modelled around that tube.

export const CART = {
  // floor-level tube loop ("base frame"), centreline rectangle
  frameHalfX: 0.218,
  frameHalfZ: 0.160,
  tubeR: 0.010,
  bendR: 0.042,
  tubeY: 0.09615,         // tyre radius 63.5 mm + axle drop 32.65 mm

  // uprights: one pair per short end, rising from the middle of the frame's short side
  postR: 0.011,
  postHalfGap: 0.033,     // posts sit at z = +/- postHalfGap
  postX: 0.218,           // at x = +/- postX
  postTopY: 0.790,

  // trays (three identical stamped-steel trays, perforated floor)
  trayOuterX: 0.410,      // rim, outside
  trayOuterZ: 0.350,
  trayFloorX: 0.394,      // floor, inside
  trayFloorZ: 0.334,
  trayDepth: 0.085,
  trayCornerR: 0.045,
  trayWall: 0.0012,
  trayRimR: 0.004,        // rolled rim radius
  trayFloorY: [0.128, 0.412, 0.695], // inside floor height of bottom / middle / top tray

  // original swivel castors (kept on the two rear corners)
  castorWheelR: 0.030,
  castorHeight: 0.08615,  // floor to underside of frame tube
};

export const WHEEL = {
  radius: 0.0635,         // 5 inch "universal walker" wheel
  tireWidth: 0.028,
  hubWidth: 0.02367,      // space between hub and cap in the wheel STEP
  boreR: 0.015,           // rides on the printed hub's dia 30 boss
};

export const BEARING = { outerR: 0.0185, innerR: 0.015, width: 0.004 }; // 30 x 37 x 4 mm

export const SERVO = { length: 0.0452, width: 0.0247, height: 0.0355, hornR: 0.0096 };

export const SCREWS = {
  // name: [thread diameter, length under head, head diameter, head height, head style]
  M2x6: [0.002, 0.006, 0.0038, 0.0016, 'pan-phillips'],
  M3x6: [0.003, 0.006, 0.0052, 0.0030, 'socket'],
  M3x8: [0.003, 0.008, 0.0052, 0.0030, 'socket'],
  M3x12: [0.003, 0.012, 0.0055, 0.0030, 'socket'],
  M3x16: [0.003, 0.016, 0.0055, 0.0030, 'socket'],
  M3x35: [0.003, 0.035, 0.0055, 0.0030, 'socket'],
  M4x10: [0.004, 0.010, 0.0070, 0.0040, 'socket'],
  M8x20: [0.008, 0.020, 0.0130, 0.0053, 'hex'],
  'M3 nut': [0.003, 0, 0.00635, 0.0024, 'nut'],
  M2camera: [0.002, 0.005, 0.0038, 0.0016, 'pan-phillips'],
  M2board: [0.002, 0.006, 0.0038, 0.0016, 'pan-phillips'],
  M2mount: [0.002, 0.006, 0.0038, 0.0016, 'pan-phillips'],
  // Illustrative lengths for the CAD joints. The guide lists these by location
  // so that a model dimension cannot become a spurious shopping list.
  M3tabs: [0.003, 0.010, 0.0055, 0.003, 'socket'],
  M3shell: [0.003, 0.010, 0.0055, 0.003, 'socket'],
  M3neck: [0.003, 0.016, 0.0055, 0.003, 'socket'],
  M3head: [0.003, 0.012, 0.0055, 0.003, 'socket'],
  M3index: [0.003, 0.016, 0.0055, 0.003, 'socket'],
  M3foot: [0.003, 0.022, 0.0055, 0.003, 'socket'],
  M3hub: [0.003, 0.010, 0.0055, 0.003, 'socket'],
  M3cap: [0.003, 0.035, 0.0055, 0.003, 'socket'],
  clipBolt: [0.003, 0.024, 0.0055, 0.003, 'socket'],
  clipNut: [0.003, 0, 0.00635, 0.0024, 'nut'],
};
