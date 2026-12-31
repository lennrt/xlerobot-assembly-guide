// Pick a bench check, never a verdict. Keep the questions here, and reuse the
// selected build's actual instructions, warnings and step IDs wherever possible.
import { SOURCES } from '../../tutorial/kit.js';

function topicFor(step, text) {
  // Explicit symptoms take precedence over the page the builder happens to be on.
  if (/\b(hot|smoke|smoking|sparks?|overheat\w*|burn\w*|unexpected (motion|movement)|runaway|jerk\w*|moved (by itself|unexpectedly))\b/.test(text)) return 'fault';
  if (/\b(volts?|voltage|polarity|power suppl\w*|adapter rating|mains|psu|\d+\s*v)\b/.test(text)) return 'ratings';
  if (/\b(clips?|clamps?|35\.6|33\.6)\b/.test(text) && !/\b(tray|spoke|cap)\b/.test(text)) return 'clamp';
  if (/^c\.(fit|wheel)/.test(step.id) && /\b(holes?|drill|spacing|fit|align)\b/.test(text)) return 'clamp';
  const camera = /\b(cam|camera|lens|video|feed|focus|stream)s?\b/.test(text);
  if (/\b(dropouts?|blurr?y|streams?|feeds?|focus|bandwidth)\b/.test(text) ||
      (camera && /\b(usb|blank|black|missing|detected|image|respond\w*|response|disconnect\w*|cuts? out|drops? out)\b/.test(text) && !/\b(nuts?|screws?)\b/.test(text))) return 'video';
  if (/\b(ids?|bus(?:es)?|baud\w*|jumper\w*|readback|timeouts?|serial|respond\w*|responses?|detected|communication|offline)\b/.test(text)) return 'bus';
  if (/\b([hlrw]\d+|motor|servo|controller|board)\b/.test(text) && /\b(missing|silent|scan|port|found|connect|seen|shows? up)\b/.test(text)) return 'bus';
  if (/\b(wires?|leads?|cables?|snag\w*|pinch\w*|slack|connectors?)\b/.test(text)) return 'cables';
  if (camera && /\b(head|rgb|depth)\b/.test(text)) return 'head';
  if (camera && /\b(wrist|jaw|gripper|nuts?)\b/.test(text)) return 'wrist';
  if (/\b(which (side|way)|orientation|left (or|and|vs) right|front or back|mirrored|backwards)\b/.test(text)) return 'orientation';
  if (/\busb hub\b/.test(text)) return 'video';
  if (/\b(bearings?|wheels?|spokes?|hubs?|tyres?|tires?)\b/.test(text)) return 'wheel';
  if (/\b(turntables?|arm (feet|foot))\b/.test(text)) return 'platform';
  if (/\b(gimbal|pan link|tilt|head camera)\b/.test(text)) return 'head';
  if (/\b(shoulder|elbow|gripper|idler|jaw|joint|wrist roll)\b/.test(text)) return 'arm';
  if (/\barm\b/.test(text) && /\b(bind\w*|stiff|stuck)\b/.test(text)) return 'arm';

  const { id, chapter } = step;
  if (/^c\.(fit|wheel)/.test(id)) return 'clamp';
  if (/^p\.(label|ids|isolate|bus)$/.test(id) || ['x.usb', 'x.axle', 'x.wheels', 'x.head', 'f.read'].includes(id)) return 'bus';
  if (['p.rating', 'x.power', 'm.power'].includes(id)) return 'ratings';
  if (['x.cams', 'x.hub', 'f.focus'].includes(id)) return 'video';
  if (step.source?.key === 'wrist' || (chapter === 'arms' && id !== 'a.check')) return 'wrist';
  if (chapter === 'head') return 'head';
  if (chapter === 'wheels') return 'wheel';
  if (/^t\.(tables|index|arm|lock|turn)/.test(id)) return 'platform';
  if (/^arm[LRs]$/.test(chapter)) return 'arm';
  if (id === 'x.clear') return 'cables';
  return 'compare';
}

// Narrow to one side only when the builder or their selected step identifies it.
function sidesFor(id, text) {
  const left = /\b(left|w9|l[1-6])\b/.test(text);
  const right = /\b(right|w10|r[1-6])\b/.test(text);
  if (left !== right) return [left ? 'L' : 'R'];
  if (left || /\bboth\b/.test(text)) return ['L', 'R'];
  if (id.startsWith('w.')) return [id.startsWith('w.right') ? 'R' : 'L'];
  const side = id.match(/^([LR])\./)?.[1] || id.match(/^[atc]\.\w+([LR])$/)?.[1];
  return side ? [side] : ['L', 'R'];
}

export function diagnose(guide, step, symptom) {
  const text = symptom.toLowerCase().replace(/[-/]/g, ' ');
  const topic = topicFor(step, text);
  const assembled = guide.arms === 'assembled';
  const cart = guide.variant === 'cart';
  const sides = sidesFor(step.id, text);
  const find = id => guide.steps.find(s => s.id === id);
  const action = id => find(id).text;
  const warning = id => find(id).warnings[0];
  const tip = id => find(id).tips[0];
  const orientation = cart ? 'o.done' : 'o.doneKit';

  function result(question, checks, ids) {
    const related = ids.map(find);
    const sources = new Set([SOURCES.bench.href]);
    for (const s of related) if (s.source?.href) sources.add(s.source.href);
    if (topic === 'arm') sources.add(SOURCES.so101.href);
    return {
      build: guide.key, stepId: step.id, topic,
      stop: 'Stop commands and power down on any fault. Disconnect USB and servo power before handling hardware. Never force a fit.',
      question, checks, warnings: step.warnings,
      relatedSteps: related.map(({ id, number, title }) => ({ id, number, title })),
      sources: [...sources],
      report: 'Record the hardware revision, step and observed difference. Include a measurement, photo or official video timestamp. Follow the manufacturer’s instructions for your revision.',
    };
  }

  switch (topic) {
    case 'fault':
      return result('Is power isolated, and what happened immediately before the fault?', [
        'Keep clear of both arms and wheels. Leave power off. Do not repeat the fault for a demonstration.',
        action('p.rating'), warning('p.rating'),
      ], ['f.check', 'p.rating', 'x.clear']);
    case 'ratings':
      return result('What ratings are printed on the motor, controller and supply?', [
        action('p.rating'), warning('p.rating'), tip('p.rating'), warning('x.power'),
        ...(cart ? [warning('m.power')] : []),
      ], ['p.rating', 'x.power', 'f.check']);
    case 'clamp':
      return result('What is the centre-to-centre spacing on each pair of holes, in mm?', [
        cart ? action('c.fit') : 'The bench build leaves both drives separate. Check the clamp comparison in the cart build before mounting.',
        'If the patterns differ, stop and obtain a matched set with its specified hardware. Do not drill, bend the clip or pull the pieces together with bolts.',
        'The fitted drawing assumes a matched clip. It does not show how to modify a part.',
      ], cart ? ['c.fit', 'c.wheelL', 'c.wheelR'] : ['p.kit', 'b.compute']);
    case 'bus':
      return result('Which controller, USB port and IDs appeared in the last readback? Was one motor missing or the entire bus?', [
        warning('f.read'), action('p.bus'), 'Keep the buses separate. Both wheels use the right board, W10 on the right linked to W9 on the left.',
        tip('x.usb'), 'Check jumper positions against your board manual. Assign IDs only with one isolated motor. Verify its ID and baud rate before changing motors.',
        ...(assembled ? [tip('p.ids')] : []),
      ], ['f.read', 'p.bus', 'p.isolate', 'p.ids', 'x.usb', 'x.head', 'x.wheels', 'x.axle']);
    case 'cables':
      return result('Which two sockets does the lead connect, and where does it pull tight or rub?', [
        warning('x.clear'), 'With power off, check the plug orientation, strain relief, edge protection and slack at both extremes. Leave a service loop at moving joints.',
        'Treat the drawn routes as examples. Verify length and pin order against the supplied wiring instructions.',
      ], ['x.clear', ...(assembled ? ['a.check'] : sides.map(s => s + '.chain')), 'x.head', 'x.axle', 'x.cams', ...(cart ? ['m.mesh'] : [])]);
    case 'video':
      return result('Which feed failed? Did the problem appear with one camera or only with all three?', [
        tip('x.hub'), tip('f.focus'), 'Compare the head and wrist cable routes. Confirm the hub has a suitable supply and the wrist leads clear the moving joints.',
      ], ['f.focus', 'x.hub', 'x.cams']);
    case 'wrist':
      return result('Is this the hex-nut wrist mount? Are both captive nuts seated flat, or does a screw spin?', [
        'Stop if the adapter differs. Check the hole spacing, screw reach and lens clearance. A 32 mm board alone does not establish fit.',
        assembled ? 'Skip disassembly if the camera is already fitted. For missing nuts use the power-off release and refit steps below.' : action('L.g.nuts'),
        tip(assembled ? 'a.mountL' : 'L.camMount'),
      ], assembled ? [...sides.flatMap(s => ['a.release' + s, 'a.nuts' + s, 'a.mount' + s, 'a.cam' + s]), 'a.inspect']
        : sides.flatMap(s => [s + '.g.nuts', s + '.camMount', s + '.cam']));
    case 'head':
      return result('Is the camera the RGB version? Where does the bracket or cable meet resistance?', [
        warning('h.bracket'), 'Compare H7 with its horn up and H8 with its shaft horizontal. Check the pan link clears the base and the cables have slack in pan and tilt.',
      ], ['h.seat', 'h.tilt', 'h.bracket', 'h.cam', 'h.link']);
    case 'orientation':
      return result('Are you looking from behind the robot or facing it?', [
        action(orientation), 'W9 is the left wheel. W10 is the right wheel. Both share the right controller.',
      ], [orientation, 'p.label', 'x.axle']);
    case 'wheel':
      return result('Where is the first uneven gap, at the bearing, hub or cap?', [
        tip('w.check'), tip('w.horn'), warning('w.hub'), warning('w.wheel'),
      ], sides.flatMap(s => ['horn', 'hub', 'wheel', 'check'].map(op => (s === 'R' ? 'w.right.' : 'w.') + op)));
    case 'platform':
      return result('Do the four foot holes line up with the inner pockets? Which holes are you using to lock the disc?', [
        warning('t.tables'), 'Check for three outer index positions and four foot fixings on the illustrated disc. Verify the retention method and underside clearance on your hardware.', warning('t.armL'),
      ], ['t.tables', 't.index', ...sides.flatMap(s => ['t.lock' + s, 't.arm' + s])]);
    case 'arm':
      return result('Which arm and joint are affected? Is a lead taut, or is there contact at a horn or holder?', [
        warning('x.clear'), 'Support the unpowered arm. Compare the neutral angle and horn orientation with the SO-101 guide. The drive horn uses the splined shaft. Leave the centre of a free idler empty.',
        assembled ? 'Keep existing calibration files. Inspect both chains before considering a missing loose-arm operation.' : 'Motor 5 uses a single drive horn.',
      ], assembled ? ['a.check', 'x.clear'] : [...sides.flatMap(s => [s + '.done', s + '.chain']), 'x.clear']);
    default:
      return result('What did you expect here, and which part or measurement first differs from the illustration?', [
        'Check the kit revision, arm option and packing list. Compare the part from both sides. Do not infer screw length or torque from the drawing.',
        ...(step.source?.check ? [step.source.title] : []),
      ], [step.id]);
  }
}
