# Before you fit a part

This is an independent assembly aid for the **XLeRobot 0.4.0 two-wheel servo build** with two SO-101 follower arms. It covers the bench layout and the RÅSKOG cart. For a brushless drive, an omni-wheel base, a different camera or a different controller, use the documentation for that hardware.

> [!WARNING]
> **Check the clamp before mounting a wheel.** The reference clip has 35.6 mm between hole centres. The mount has 33.6 mm. Measure both pairs on your parts. If the patterns differ, stop and obtain a matched set with its specified hardware. Do not drill the holes out, bend the clip or draw the pieces together with the bolts.

The models and sequence have been checked digitally. A physical kit has not been assembled or electrically tested for this revision. The upstream [two-wheel instructions](https://github.com/Vector-Wangel/XLeRobot/blob/7af6d56384391a04f5e9ec4978639eb59c0bf113/docs/en/source/hardware/getting_started/assemble_2wheel.md) are incomplete. The steps labelled **Check this step** come from CAD or photographs. Compare them with your hardware and the [WowRobo assembly film](https://www.youtube.com/watch?v=4bXCFw57T60) ([Bilibili mirror](https://www.bilibili.com/video/BV1JpiqBfEuf/)). This revision has not been cross-checked against that film. Your manufacturer's instructions take precedence.

## Choose the right build

- **Loose arms** includes motor setup and both arm assemblies. Keep the two sets separate. Left and right are the robot's own sides, as seen from behind it.
- **Assembled arms** assumes each arm arrives with six numbered motors, its controller and its internal cables. The four head and wheel motors still need checking. The example shows loose wrist cameras and mounts. Skip work that is already complete. If a bracket uses captive nuts and they are missing, follow the power-off removal and refitting sequence. Do not dismantle a working camera mount just to match the pictures.
- **Kit only** shows the components on a bench. Secure them with appropriate fixtures before applying power. **With cart** assumes the steel RÅSKOG with three mesh trays. Compare the frame, trays and castors with yours.
- The packing list is an example inherited from the earlier guide's retailer excerpts. It has not been verified against a current shipment. Use your packing list and look for separately packed fasteners, leads and adapters. The computer, host power, hub, fixtures, tools and cart may need to be supplied separately.

## What the drawings assume

| Area | Evidence and checks at the bench |
| --- | --- |
| Arms | Joint locations and part shapes come from the [SO-101 model](https://github.com/TheRobotStudio/SO-ARM100/tree/141aea7bcac2744d92998e30268c413202a56f96/Simulation/SO101). Follow the [follower assembly guide](https://github.com/huggingface/lerobot/blob/7b8becc3678ce997f3ed942d2f46db538642b266/docs/source/so101.mdx) for neutral angles, horn orientation and screw sizes. Verify the particular case holes and holder orientation on your print. A free idler disc has no centre screw. |
| Cameras | The illustrated wrist mount is the [hex-nut adapter](https://github.com/TheRobotStudio/SO-ARM100/tree/141aea7bcac2744d92998e30268c413202a56f96/Optional/SO101_Wrist_Cam_Hex-Nut_Mount_32x32_UVC_Module). Two M3 nuts must be in place before the gripper motor closes the pocket. The example uses two M3 × 8 mount screws and four M2 board screws. Check board hole spacing, screw reach, lens clearance and cable exit. A nominal 32 mm board alone does not establish compatibility. The head uses an RGB camera. |
| Head | The yaw and tilt seats, gimbal, camera direction and wire path are reconstructed from the [XLeRobot models](https://github.com/Vector-Wangel/XLeRobot/tree/7af6d56384391a04f5e9ec4978639eb59c0bf113/hardware/step). The illustrated case fixings are an upper pair at H7 and a rear pair at H8. Check for additional retainers and verify free travel on your parts. |
| Base and turntables | The model uses four base joint positions, three outer index positions per turntable and four captive nuts per arm foot. The M3 through-bolts and nuts are an assumption. Verify inserts, access, head style, thread engagement and clearance below each disc before fitting an arm. |
| Boards and fasteners | Plate, board, spacers, plugs, threads and tools are illustrative. Counts describe the shown operation. Reused hardware stays with the original part. Named fixings such as “M3 neck foot” identify a location. Lengths in [the renderer](../src/models/dims.js) for these fixings are drawing dimensions only. Check each bag and the kit specification before selecting screws. No tightening torque is inferred. |
| Wheel modules | The servo notes specify 5 inch walker wheels, 30 × 37 × 4 mm bearings and extended motor leads. The wheel, hub engagement, bearing seat, spoke clearance and cap stack need a dry fit. The M8 × 20 callout on the upstream page belongs to the brushless version. Verify any stem retainer separately for the servo kit. |
| Tube clips | The loose comparison uses the original STEP hole positions. For fitted views the [viewer](../src/engine/robot.js) shifts the two holes of the **illustrated** clip inwards by about 1 mm each. This shows the intended relationship of a matched pair. It is not a modification procedure or a replacement part file. |
| Cart | The shape follows the nominal 35 × 45 × 78 cm cart and the [stock assembly drawings](https://github.com/Vector-Wangel/XLeRobot/blob/7af6d56384391a04f5e9ec4978639eb59c0bf113/others/Manuals_raskog_utility_cart.pdf). The tube and bends are estimates from the mount profile. The stock cart uses four castors. The illustrated robot substitutes drives at the front. Verify rear castor type, drive retention, wheel heights, tray clearance, top-platform restraint, load limits and stability. A model resting on a tray does not demonstrate safe retention. |
| Leads and supports | The routes show endpoints and example slack. Verify cable lengths, pinout, polarity, strain relief, bend radii, edge protection and clearance over the full allowed motion. Supports, cable ties, computer power, hub power and AC wiring are schematic or omitted. Use rated fixtures and the supplied wiring instructions. |

## Before power or motion

1. Read every motor, board and supply rating. The example uses 12 V motors. **12 V can damage 7.4 V motors.** Stop if voltage, connector, polarity or current requirements are unclear. Use an appropriate separate supply for the computer and any powered hub.
2. Disconnect both USB and servo power before changing connections. Use the jumper setting for your controller. The two jumpers on B are specific to the illustrated Waveshare setup. Connect only one isolated motor when assigning an ID. Read back the ID and bus speed before changing motors.
3. Keep the buses independent. The [two-wheel driver](https://github.com/Vector-Wangel/XLeRobot/blob/7af6d56384391a04f5e9ec4978639eb59c0bf113/software/src/robots/xlerobot_2wheels/xlerobot_2wheels.py) expects left arm 1–6 and head 7–8 on one board, right arm 1–6 and **left wheel 9, right wheel 10** on the other. Letters on the stickers distinguish physical motors. Each numeric ID must be unique on its own bus. Verify both ports before running setup or restoring calibration.
4. Support the arms and secure the base with both tyres clear. Software can enable torque on connection. Keep hands and loose items out of reach. Have a way to disconnect power immediately. Follow the two-wheel calibration procedure for your software version. Stop and power down on unexpected motion, binding, overheating or a communication fault.
5. Use mains adapters only for stationary checks. Never drive with a trailing mains lead. Mobile power design and driving are outside this guide. The wave, exploded view, insertion paths and motion checks are illustrations. The page sends no robot commands and the animations provide no collision or load guarantee.

## Reproduce or correct a view

The [mesh manifest](../assets/meshes.json) records source revisions. The [step definitions](../tutorial/steps.js), [source labels](../tutorial/kit.js) and [film tools](../tools/studio/README.md) explain how a scene is built. The English voice is synthesised locally with Kokoro. See [NOTICE](../NOTICE) for model, font and library credits.

For a correction, include the build option, the step link and the hardware revision. A measured spacing, clear photo or time in an official video helps resolve a discrepancy. See [Contributing](../CONTRIBUTING.md).
