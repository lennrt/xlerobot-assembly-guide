// Material library. Everything in the scene pulls from here so the look stays coherent and
// the filament colour can be swapped at runtime.
import * as THREE from '../../vendor/three/three.module.min.js';

// Filament colours offered in the UI. The kit's actual colour is not known from here, so it
// is a viewer preference, not a statement about the hardware.
export const FILAMENTS = {
  frost: { label: 'Frost & slate', color: 0xbed0de, secondary: 0x425d76, accent: 0xff791f },
  graphite: { label: 'Graphite', color: 0x2b2e33, accent: 0xf2a33a },
  white: { label: 'White', color: 0xe9e7e2, accent: 0xe8590c },
  orange: { label: 'Orange', color: 0xe8701a, accent: 0x1f6feb },
  blue: { label: 'Blue', color: 0x2f62c9, accent: 0xf2a33a },
};

const PRESETS = {
  // 3D-printed PLA: matte, slight sheen. Colour is replaced by setFilament().
  pla: { color: 0x2b2e33, roughness: 0.62, metalness: 0.0 },
  plaAlt: { color: 0x3a3e45, roughness: 0.62, metalness: 0.0 }, // second tone for contrast between mating prints
  tpu: { color: 0x1c1d20, roughness: 0.85, metalness: 0.0 },
  servoBody: { color: 0x17181b, roughness: 0.42, metalness: 0.05 },
  servoCase: { color: 0x202227, roughness: 0.5, metalness: 0.05 },
  brass: { color: 0xc9a14a, roughness: 0.32, metalness: 0.95 },
  steel: { color: 0xb9bdc4, roughness: 0.28, metalness: 1.0 },
  steelDark: { color: 0x3a3c41, roughness: 0.38, metalness: 0.9 }, // black-oxide fasteners
  zinc: { color: 0xa9adb3, roughness: 0.45, metalness: 0.85 },
  aluminium: { color: 0xd4d7dc, roughness: 0.35, metalness: 0.9 },
  chrome: { color: 0xe6e8eb, roughness: 0.12, metalness: 1.0 },
  rubberBlack: { color: 0x151516, roughness: 0.92, metalness: 0.0 },
  rubberGrey: { color: 0x6f747b, roughness: 0.88, metalness: 0.0 },
  plasticBlack: { color: 0x1a1b1e, roughness: 0.55, metalness: 0.0 },
  plasticGrey: { color: 0x8a8f96, roughness: 0.6, metalness: 0.0 },
  plasticWhite: { color: 0xeceae6, roughness: 0.5, metalness: 0.0 },
  plasticClear: { color: 0xdfe6ea, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.35 },
  pcbGreen: { color: 0x14633f, roughness: 0.5, metalness: 0.1 },
  pcbBlack: { color: 0x16181a, roughness: 0.5, metalness: 0.1 },
  pcbBlue: { color: 0x18408f, roughness: 0.5, metalness: 0.1 },
  gold: { color: 0xd9b35b, roughness: 0.3, metalness: 1.0 },
  chip: { color: 0x0e0f10, roughness: 0.35, metalness: 0.2 },
  lens: { color: 0x0a0d12, roughness: 0.05, metalness: 0.6 },
  ledRed: { color: 0xff3b30, roughness: 0.4, metalness: 0, emissive: 0xff2a1f, emissiveIntensity: 1.2 },
  ledGreen: { color: 0x34c759, roughness: 0.4, metalness: 0, emissive: 0x2bd65a, emissiveIntensity: 1.2 },
  cartPaint: { color: 0xe7e5df, roughness: 0.48, metalness: 0.15 }, // powder-coated steel (cart)
  cartMesh: { color: 0xe7e5df, roughness: 0.5, metalness: 0.15 },
  cableBlack: { color: 0x121314, roughness: 0.7, metalness: 0 },
  cableRed: { color: 0xb3261e, roughness: 0.7, metalness: 0 },
  cableWhite: { color: 0xdedcd6, roughness: 0.7, metalness: 0 },
  cableBlue: { color: 0x2463c4, roughness: 0.7, metalness: 0 },
  label: { color: 0xf4f2ec, roughness: 0.7, metalness: 0 },
  anodizedOrange: { color: 0xd9601a, roughness: 0.4, metalness: 0.6 },
  toolHandle: { color: 0xd23a2a, roughness: 0.45, metalness: 0.0 },
  toolHandleBlue: { color: 0x1f5fbf, roughness: 0.45, metalness: 0.0 },
};

export class Materials {
  constructor() {
    this.cache = new Map();
    this.filament = 'frost';
  }

  // Shared, cached MeshStandardMaterial by preset name. Do not mutate the returned material;
  // use variant() when a model needs its own colour.
  get(name) {
    let m = this.cache.get(name);
    if (!m) {
      const p = PRESETS[name];
      if (!p) throw new Error(`unknown material preset: ${name}`);
      m = new THREE.MeshStandardMaterial(p);
      m.name = name;
      this.cache.set(name, m);
    }
    return m;
  }

  // A cached one-off: preset parameters with overrides, keyed so repeated calls share it.
  variant(name, overrides) {
    const key = name + ':' + JSON.stringify(overrides);
    let m = this.cache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ ...PRESETS[name], ...overrides });
      m.name = key;
      this.cache.set(key, m);
    }
    return m;
  }

  paint(hex, extra = {}) {
    return this.variant('cartPaint', { color: hex, ...extra });
  }

  setFilament(key) {
    const f = FILAMENTS[key] || FILAMENTS.graphite;
    this.filament = key in FILAMENTS ? key : 'graphite';
    const base = new THREE.Color(f.color);
    this.get('pla').color.copy(base);
    // second tone: nudge lightness so adjacent prints separate visually
    const hsl = {};
    base.getHSL(hsl);
    const l2 = hsl.l < 0.5 ? Math.min(1, hsl.l + 0.07) : Math.max(0, hsl.l - 0.08);
    if (f.secondary) this.get('plaAlt').color.set(f.secondary);
    else this.get('plaAlt').color.setHSL(hsl.h, hsl.s * 0.92, l2);
    return f;
  }
}

export const PRESET_NAMES = Object.keys(PRESETS);
