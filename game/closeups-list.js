// closeups-list.js - the close-ups of the players (game/closeups/): per player and mood one sheet of n pictures, `cols` a row, each w x h px, shown at `fps` a second. The shirt is grey; the mask says what of it is
// cloth (red) and what trim (green): beside the pictures in the same file ('side') or in one of its own. head = the middle of his head in the first picture and its height, px of the sheet;
// move = how everything goes from each picture to the next (32 x 32 places a step, red right, green down, 128 stays, 127 more = `reach` px of the sheet; maker/flow.py).
// look = to which side of the picture he looks. Written by work/closeups/maker/pack.py, never by hand; view/closeup.js shows them.
export const CLOSEUPS = Object.freeze({
  KH0: {
    joy: { src: 'closeups/KH0-joy-e9e4d0d8.webp', mask: 'closeups/KH0-joy-m-7bad8204.webp', move: 'closeups/KH0-joy-f-b764845f.webp', reach: 17, n: 27, cols: 5, w: 768, h: 758, fps: 15, head: [402, 218, 396], look: 1 },
    regret: { src: 'closeups/KH0-regret-3ce7b336.webp', mask: 'closeups/KH0-regret-m-0e0fb8c9.webp', move: 'closeups/KH0-regret-f-5a8a72a1.webp', reach: 14, n: 27, cols: 5, w: 760, h: 754, fps: 15, head: [402, 204, 384], look: 1 },
    focus: { src: 'closeups/KH0-focus-7ae4fe44.webp', mask: 'closeups/KH0-focus-m-fcbb5ff3.webp', move: 'closeups/KH0-focus-f-4153d060.webp', reach: 11, n: 27, cols: 6, w: 756, h: 758, fps: 15, head: [398, 210, 388], look: 1 },
  },
  KH1: {
    joy: { src: 'closeups/KH1-joy-d4c1f52d.webp', mask: 'closeups/KH1-joy-m-fc460692.webp', move: 'closeups/KH1-joy-f-3738ab6d.webp', reach: 21, n: 27, cols: 5, w: 788, h: 756, fps: 15, head: [426, 219, 394], look: 1 },
    regret: { src: 'closeups/KH1-regret-eb50d7b0.webp', mask: 'closeups/KH1-regret-m-6025cbeb.webp', move: 'closeups/KH1-regret-f-d61be32d.webp', reach: 12.75, n: 27, cols: 5, w: 776, h: 752, fps: 15, head: [411, 203, 385], look: 1 },
    focus: { src: 'closeups/KH1-focus-1c0d1895.webp', mask: 'closeups/KH1-focus-m-9aed5dd8.webp', move: 'closeups/KH1-focus-f-c44bb300.webp', reach: 9.5, n: 27, cols: 5, w: 774, h: 756, fps: 15, head: [406, 209, 389], look: 1 },
  },
  KH2: {
    joy: { src: 'closeups/KH2-joy-369afed3.webp', mask: 'closeups/KH2-joy-m-ff2aa51f.webp', move: 'closeups/KH2-joy-f-2d5815b7.webp', reach: 16.5, n: 27, cols: 5, w: 768, h: 758, fps: 15, head: [402, 219, 394], look: 1 },
    regret: { src: 'closeups/KH2-regret-f08ed011.webp', mask: 'closeups/KH2-regret-m-9a21df82.webp', move: 'closeups/KH2-regret-f-f6efecca.webp', reach: 11.75, n: 27, cols: 5, w: 760, h: 752, fps: 15, head: [401, 202, 386], look: 1 },
    focus: { src: 'closeups/KH2-focus-ccf40398.webp', mask: 'closeups/KH2-focus-m-f1e77e77.webp', move: 'closeups/KH2-focus-f-999aa402.webp', reach: 15.25, n: 27, cols: 6, w: 754, h: 756, fps: 15, head: [395, 206, 389], look: 1 },
  },
  KH3: {
    joy: { src: 'closeups/KH3-joy-31dfcebf.webp', mask: 'closeups/KH3-joy-m-3d02f3ef.webp', move: 'closeups/KH3-joy-f-f2728231.webp', reach: 20.75, n: 27, cols: 5, w: 758, h: 750, fps: 15, head: [406, 215, 392], look: 1 },
    regret: { src: 'closeups/KH3-regret-db0b287b.webp', mask: 'closeups/KH3-regret-m-86749c09.webp', move: 'closeups/KH3-regret-f-3064dbba.webp', reach: 13.75, n: 27, cols: 5, w: 750, h: 750, fps: 15, head: [394, 204, 383], look: 1 },
    focus: { src: 'closeups/KH3-focus-4c9964cd.webp', mask: 'closeups/KH3-focus-m-166964bb.webp', move: 'closeups/KH3-focus-f-b4fd6f68.webp', reach: 10.25, n: 27, cols: 6, w: 748, h: 754, fps: 15, head: [389, 209, 386], look: 1 },
  },
  KH4: {
    joy: { src: 'closeups/KH4-joy-3e67c6de.webp', mask: 'closeups/KH4-joy-m-af26c5dc.webp', move: 'closeups/KH4-joy-f-00357642.webp', reach: 18.25, n: 27, cols: 5, w: 776, h: 758, fps: 15, head: [405, 220, 396], look: 1 },
    regret: { src: 'closeups/KH4-regret-d7c87b04.webp', mask: 'closeups/KH4-regret-m-8830530e.webp', move: 'closeups/KH4-regret-f-517e787a.webp', reach: 14.25, n: 27, cols: 5, w: 770, h: 752, fps: 15, head: [408, 203, 385], look: 1 },
    focus: { src: 'closeups/KH4-focus-cfdc0cbc.webp', mask: 'closeups/KH4-focus-m-e865a299.webp', move: 'closeups/KH4-focus-f-0924212d.webp', reach: 13.25, n: 27, cols: 5, w: 764, h: 754, fps: 15, head: [401, 207, 391], look: 1 },
  },
  KH5: {
    joy: { src: 'closeups/KH5-joy-976a9f51.webp', mask: 'closeups/KH5-joy-m-e7eedeca.webp', move: 'closeups/KH5-joy-f-40a46e20.webp', reach: 20.25, n: 27, cols: 5, w: 792, h: 752, fps: 15, head: [426, 218, 396], look: 1 },
    regret: { src: 'closeups/KH5-regret-bfd34c4c.webp', mask: 'closeups/KH5-regret-m-1c075a8b.webp', move: 'closeups/KH5-regret-f-a1690b11.webp', reach: 13.75, n: 27, cols: 5, w: 784, h: 750, fps: 15, head: [411, 203, 387], look: 1 },
    focus: { src: 'closeups/KH5-focus-7fdf5d2a.webp', mask: 'closeups/KH5-focus-m-aca14158.webp', move: 'closeups/KH5-focus-f-4cfd32f4.webp', reach: 8.5, n: 27, cols: 5, w: 782, h: 754, fps: 15, head: [409, 208, 388], look: 1 },
  },
  KH6: {
    joy: { src: 'closeups/KH6-joy-de13670e.webp', mask: 'closeups/KH6-joy-m-72f12466.webp', move: 'closeups/KH6-joy-f-398ef2c1.webp', reach: 21.5, n: 27, cols: 5, w: 792, h: 752, fps: 15, head: [417, 219, 392], look: 1 },
    regret: { src: 'closeups/KH6-regret-ba8e5550.webp', mask: 'closeups/KH6-regret-m-13f439e2.webp', move: 'closeups/KH6-regret-f-a6387a02.webp', reach: 12.5, n: 27, cols: 5, w: 784, h: 748, fps: 15, head: [406, 202, 382], look: 1 },
    focus: { src: 'closeups/KH6-focus-7b856b68.webp', mask: 'closeups/KH6-focus-m-1adc0d08.webp', move: 'closeups/KH6-focus-f-548fa570.webp', reach: 9.25, n: 27, cols: 5, w: 782, h: 750, fps: 15, head: [402, 206, 387], look: 1 },
  },
  KL0: {
    joy: { src: 'closeups/KL0-joy-26b5d0dd.webp', mask: 'closeups/KL0-joy-m-18b1acb1.webp', move: 'closeups/KL0-joy-f-820efa22.webp', reach: 18.75, n: 27, cols: 5, w: 762, h: 758, fps: 15, head: [411, 222, 390], look: 1 },
    regret: { src: 'closeups/KL0-regret-a5c9ebf8.webp', mask: 'closeups/KL0-regret-m-d705f00a.webp', move: 'closeups/KL0-regret-f-602cd06e.webp', reach: 16.25, n: 27, cols: 5, w: 756, h: 750, fps: 15, head: [397, 201, 381], look: 1 },
    focus: { src: 'closeups/KL0-focus-c81dc724.webp', mask: 'closeups/KL0-focus-m-a440f7fe.webp', move: 'closeups/KL0-focus-f-dfcd3874.webp', reach: 13.75, n: 27, cols: 6, w: 750, h: 752, fps: 15, head: [394, 207, 385], look: 1 },
  },
  KL1: {
    joy: { src: 'closeups/KL1-joy-dcb66e61.webp', mask: 'closeups/KL1-joy-m-dc16f039.webp', move: 'closeups/KL1-joy-f-1d656221.webp', reach: 18.75, n: 27, cols: 5, w: 760, h: 754, fps: 15, head: [407, 218, 393], look: 1 },
    regret: { src: 'closeups/KL1-regret-e44147be.webp', mask: 'closeups/KL1-regret-m-fbf3b1ea.webp', move: 'closeups/KL1-regret-f-c2fe4516.webp', reach: 12.25, n: 27, cols: 5, w: 752, h: 750, fps: 15, head: [393, 203, 382], look: 1 },
    focus: { src: 'closeups/KL1-focus-9a8d5ba4.webp', mask: 'closeups/KL1-focus-m-b5a22ec9.webp', move: 'closeups/KL1-focus-f-27d61093.webp', reach: 12.5, n: 27, cols: 6, w: 750, h: 752, fps: 15, head: [392, 206, 387], look: 1 },
  },
  KL2: {
    joy: { src: 'closeups/KL2-joy-a3cb603f.webp', mask: 'closeups/KL2-joy-m-d3bb83ab.webp', move: 'closeups/KL2-joy-f-8b1b9472.webp', reach: 19.5, n: 27, cols: 5, w: 782, h: 752, fps: 15, head: [411, 217, 394], look: 1 },
    regret: { src: 'closeups/KL2-regret-8f318c45.webp', mask: 'closeups/KL2-regret-m-d178f686.webp', move: 'closeups/KL2-regret-f-3d49a2a9.webp', reach: 14.75, n: 27, cols: 5, w: 772, h: 748, fps: 15, head: [394, 199, 383], look: 1 },
    focus: { src: 'closeups/KL2-focus-d5bd947a.webp', mask: 'closeups/KL2-focus-m-d8b4563b.webp', move: 'closeups/KL2-focus-f-ff16524c.webp', reach: 14.5, n: 27, cols: 5, w: 768, h: 752, fps: 15, head: [390, 207, 388], look: 1 },
  },
  KL3: {
    joy: { src: 'closeups/KL3-joy-cc177eed.webp', mask: 'closeups/KL3-joy-m-80461a31.webp', move: 'closeups/KL3-joy-f-e397c64d.webp', reach: 17.75, n: 27, cols: 6, w: 756, h: 760, fps: 15, head: [394, 221, 393], look: 1 },
    regret: { src: 'closeups/KL3-regret-144da366.webp', mask: 'closeups/KL3-regret-m-6a87c7f8.webp', move: 'closeups/KL3-regret-f-19f33a8c.webp', reach: 13.75, n: 27, cols: 6, w: 748, h: 754, fps: 15, head: [394, 205, 383], look: 1 },
    focus: { src: 'closeups/KL3-focus-e43f9bd3.webp', mask: 'closeups/KL3-focus-m-da5ce2ee.webp', move: 'closeups/KL3-focus-f-88db8c18.webp', reach: 19, n: 27, cols: 6, w: 744, h: 758, fps: 15, head: [389, 210, 384], look: 1 },
  },
  KL4: {
    joy: { src: 'closeups/KL4-joy-3a47a40e.webp', mask: 'closeups/KL4-joy-m-5c495b7f.webp', move: 'closeups/KL4-joy-f-8382f2ff.webp', reach: 18.75, n: 27, cols: 6, w: 756, h: 760, fps: 15, head: [408, 221, 396], look: 1 },
    regret: { src: 'closeups/KL4-regret-6fdbd170.webp', mask: 'closeups/KL4-regret-m-119dee32.webp', move: 'closeups/KL4-regret-f-ba3dd8ce.webp', reach: 12.5, n: 27, cols: 6, w: 750, h: 756, fps: 15, head: [394, 205, 387], look: 1 },
    focus: { src: 'closeups/KL4-focus-b195b389.webp', mask: 'closeups/KL4-focus-m-fa501bca.webp', move: 'closeups/KL4-focus-f-6ea8a7da.webp', reach: 13.5, n: 27, cols: 6, w: 742, h: 760, fps: 15, head: [388, 211, 391], look: 1 },
  },
  KL5: {
    joy: { src: 'closeups/KL5-joy-32f6c239.webp', mask: 'closeups/KL5-joy-m-e15180a5.webp', move: 'closeups/KL5-joy-f-d49b966a.webp', reach: 19, n: 27, cols: 5, w: 760, h: 758, fps: 15, head: [420, 222, 394], look: 1 },
    regret: { src: 'closeups/KL5-regret-c7257651.webp', mask: 'closeups/KL5-regret-m-5c130f8b.webp', move: 'closeups/KL5-regret-f-97d6f830.webp', reach: 13.25, n: 27, cols: 5, w: 754, h: 754, fps: 15, head: [406, 206, 384], look: 1 },
    focus: { src: 'closeups/KL5-focus-a754cac2.webp', mask: 'closeups/KL5-focus-m-27e47e48.webp', move: 'closeups/KL5-focus-f-fc2eb731.webp', reach: 12.5, n: 27, cols: 6, w: 750, h: 758, fps: 15, head: [404, 211, 389], look: 1 },
  },
  KL6: {
    joy: { src: 'closeups/KL6-joy-e0898ee1.webp', mask: 'closeups/KL6-joy-m-b4d56db2.webp', move: 'closeups/KL6-joy-f-1ad44e90.webp', reach: 19, n: 27, cols: 5, w: 776, h: 760, fps: 15, head: [399, 222, 393], look: 1 },
    regret: { src: 'closeups/KL6-regret-4a03e4f7.webp', mask: 'closeups/KL6-regret-m-649df774.webp', move: 'closeups/KL6-regret-f-eadb31ff.webp', reach: 15.25, n: 27, cols: 5, w: 766, h: 752, fps: 15, head: [402, 202, 386], look: 1 },
    focus: { src: 'closeups/KL6-focus-69099eab.webp', mask: 'closeups/KL6-focus-m-d1b9177a.webp', move: 'closeups/KL6-focus-f-ccc12bc6.webp', reach: 9, n: 27, cols: 5, w: 762, h: 756, fps: 15, head: [398, 209, 388], look: 1 },
  },
  PP0: {
    joy: { src: 'closeups/PP0-joy-7ce898e7.webp', mask: 'closeups/PP0-joy-m-24ef5ed3.webp', move: 'closeups/PP0-joy-f-55f5cbd8.webp', reach: 16.5, n: 27, cols: 6, w: 748, h: 762, fps: 15, head: [390, 222, 396], look: 1 },
    regret: { src: 'closeups/PP0-regret-9425c78b.webp', mask: 'closeups/PP0-regret-m-3024275c.webp', move: 'closeups/PP0-regret-f-c6639001.webp', reach: 35, n: 27, cols: 6, w: 742, h: 756, fps: 15, head: [393, 205, 388], look: 1 },
    focus: { src: 'closeups/PP0-focus-31c21539.webp', mask: 'closeups/PP0-focus-m-e644df52.webp', move: 'closeups/PP0-focus-f-e3ff072a.webp', reach: 13, n: 27, cols: 6, w: 736, h: 760, fps: 15, head: [388, 212, 391], look: 1 },
  },
  PP1: {
    joy: { src: 'closeups/PP1-joy-6431fe22.webp', mask: 'closeups/PP1-joy-m-c4c80964.webp', move: 'closeups/PP1-joy-f-b4154938.webp', reach: 18, n: 27, cols: 6, w: 746, h: 762, fps: 15, head: [392, 222, 394], look: 1 },
    regret: { src: 'closeups/PP1-regret-9c35146d.webp', mask: 'closeups/PP1-regret-m-5908efe5.webp', move: 'closeups/PP1-regret-f-9f617c98.webp', reach: 13, n: 27, cols: 6, w: 740, h: 756, fps: 15, head: [396, 205, 385], look: 1 },
    focus: { src: 'closeups/PP1-focus-6e66c5ba.webp', mask: 'closeups/PP1-focus-m-9a07996f.webp', move: 'closeups/PP1-focus-f-93c4705b.webp', reach: 14.75, n: 27, cols: 6, w: 736, h: 760, fps: 15, head: [390, 211, 389], look: 1 },
  },
  PP2: {
    joy: { src: 'closeups/PP2-joy-bb3c2b5d.webp', mask: 'closeups/PP2-joy-m-0e6f2d7a.webp', move: 'closeups/PP2-joy-f-0bc8f704.webp', reach: 21.25, n: 27, cols: 5, w: 762, h: 754, fps: 15, head: [412, 217, 392], look: 1 },
    regret: { src: 'closeups/PP2-regret-1d997911.webp', mask: 'closeups/PP2-regret-m-288bfc15.webp', move: 'closeups/PP2-regret-f-58b15940.webp', reach: 16.5, n: 27, cols: 5, w: 758, h: 750, fps: 15, head: [400, 200, 383], look: 1 },
    focus: { src: 'closeups/PP2-focus-940aa3a9.webp', mask: 'closeups/PP2-focus-m-07db17a1.webp', move: 'closeups/PP2-focus-f-f61deeb5.webp', reach: 14.75, n: 27, cols: 6, w: 752, h: 754, fps: 15, head: [395, 206, 385], look: 1 },
  },
  PP3: {
    joy: { src: 'closeups/PP3-joy-f974f62b.webp', mask: 'closeups/PP3-joy-m-b5fde397.webp', move: 'closeups/PP3-joy-f-a053206f.webp', reach: 21, n: 27, cols: 5, w: 758, h: 752, fps: 15, head: [394, 216, 390], look: 1 },
    regret: { src: 'closeups/PP3-regret-dd60364d.webp', mask: 'closeups/PP3-regret-m-87641a87.webp', move: 'closeups/PP3-regret-f-1c5f7691.webp', reach: 14.25, n: 27, cols: 6, w: 748, h: 752, fps: 15, head: [393, 206, 381], look: 1 },
    focus: { src: 'closeups/PP3-focus-a6b593af.webp', mask: 'closeups/PP3-focus-m-6c686e01.webp', move: 'closeups/PP3-focus-f-4b65f040.webp', reach: 12.5, n: 27, cols: 6, w: 746, h: 754, fps: 15, head: [389, 208, 386], look: 1 },
  },
  PP4: {
    joy: { src: 'closeups/PP4-joy-c2df5fc9.webp', mask: 'closeups/PP4-joy-m-6b6e032c.webp', move: 'closeups/PP4-joy-f-9d67f619.webp', reach: 18, n: 27, cols: 5, w: 762, h: 752, fps: 15, head: [408, 216, 394], look: 1 },
    regret: { src: 'closeups/PP4-regret-b6fbb47c.webp', mask: 'closeups/PP4-regret-m-7dbe1907.webp', move: 'closeups/PP4-regret-f-ca0cd029.webp', reach: 17, n: 27, cols: 5, w: 758, h: 750, fps: 15, head: [396, 203, 383], look: 1 },
    focus: { src: 'closeups/PP4-focus-b212e85f.webp', mask: 'closeups/PP4-focus-m-e5c08256.webp', move: 'closeups/PP4-focus-f-e6161c43.webp', reach: 13.25, n: 27, cols: 6, w: 752, h: 754, fps: 15, head: [390, 209, 387], look: 1 },
  },
  PP5: {
    joy: { src: 'closeups/PP5-joy-82331c85.webp', mask: 'closeups/PP5-joy-m-e357524c.webp', move: 'closeups/PP5-joy-f-50e6584d.webp', reach: 18.25, n: 27, cols: 5, w: 758, h: 752, fps: 15, head: [406, 217, 393], look: 1 },
    regret: { src: 'closeups/PP5-regret-e4f14c23.webp', mask: 'closeups/PP5-regret-m-b3829407.webp', move: 'closeups/PP5-regret-f-54f2daf5.webp', reach: 16.5, n: 27, cols: 6, w: 748, h: 750, fps: 15, head: [394, 204, 381], look: 1 },
    focus: { src: 'closeups/PP5-focus-a2b64903.webp', mask: 'closeups/PP5-focus-m-f604465c.webp', move: 'closeups/PP5-focus-f-46c5584b.webp', reach: 18, n: 27, cols: 6, w: 746, h: 752, fps: 15, head: [390, 207, 386], look: 1 },
  },
  PP6: {
    joy: { src: 'closeups/PP6-joy-f44da356.webp', mask: 'closeups/PP6-joy-m-3213fe63.webp', move: 'closeups/PP6-joy-f-acd1c89b.webp', reach: 17, n: 27, cols: 5, w: 772, h: 758, fps: 15, head: [399, 221, 394], look: 1 },
    regret: { src: 'closeups/PP6-regret-47fe06b8.webp', mask: 'closeups/PP6-regret-m-fd1ad6ba.webp', move: 'closeups/PP6-regret-f-fc496768.webp', reach: 13.75, n: 27, cols: 5, w: 764, h: 752, fps: 15, head: [400, 204, 387], look: 1 },
    focus: { src: 'closeups/PP6-focus-2d745c43.webp', mask: 'closeups/PP6-focus-m-088e345a.webp', move: 'closeups/PP6-focus-f-7d449eb5.webp', reach: 14, n: 27, cols: 5, w: 760, h: 754, fps: 15, head: [396, 208, 390], look: 1 },
  },
  SY0: {
    joy: { src: 'closeups/SY0-joy-2722d8f7.webp', mask: 'closeups/SY0-joy-m-54aa6bc0.webp', move: 'closeups/SY0-joy-f-4703bc6d.webp', reach: 24.25, n: 27, cols: 5, w: 778, h: 758, fps: 15, head: [420, 219, 394], look: 1 },
    regret: { src: 'closeups/SY0-regret-d773f4cb.webp', mask: 'closeups/SY0-regret-m-4bef00f7.webp', move: 'closeups/SY0-regret-f-e6b3e971.webp', reach: 13.25, n: 27, cols: 5, w: 768, h: 756, fps: 15, head: [404, 204, 388], look: 1 },
    focus: { src: 'closeups/SY0-focus-c45b6037.webp', mask: 'closeups/SY0-focus-m-e477f02a.webp', move: 'closeups/SY0-focus-f-4d75d7b8.webp', reach: 16.25, n: 27, cols: 5, w: 766, h: 760, fps: 15, head: [399, 211, 390], look: 1 },
  },
  SY1: {
    joy: { src: 'closeups/SY1-joy-0aa34b2d.webp', mask: 'closeups/SY1-joy-m-22c28cb2.webp', move: 'closeups/SY1-joy-f-45b1f191.webp', reach: 18.25, n: 27, cols: 5, w: 772, h: 750, fps: 15, head: [416, 216, 393], look: 1 },
    regret: { src: 'closeups/SY1-regret-cbf4d57b.webp', mask: 'closeups/SY1-regret-m-ca3c41de.webp', move: 'closeups/SY1-regret-f-60572518.webp', reach: 14, n: 27, cols: 5, w: 764, h: 748, fps: 15, head: [403, 203, 381], look: 1 },
    focus: { src: 'closeups/SY1-focus-a9f9828c.webp', mask: 'closeups/SY1-focus-m-f2345fbb.webp', move: 'closeups/SY1-focus-f-475f0e3a.webp', reach: 16.25, n: 27, cols: 5, w: 758, h: 750, fps: 15, head: [399, 207, 385], look: 1 },
  },
  SY2: {
    joy: { src: 'closeups/SY2-joy-91d40df2.webp', mask: 'closeups/SY2-joy-m-f290ede2.webp', move: 'closeups/SY2-joy-f-92c7292c.webp', reach: 17.5, n: 27, cols: 5, w: 762, h: 760, fps: 15, head: [403, 222, 393], look: 1 },
    regret: { src: 'closeups/SY2-regret-9ea09a8d.webp', mask: 'closeups/SY2-regret-m-8680590f.webp', move: 'closeups/SY2-regret-f-f4b6372c.webp', reach: 15.5, n: 27, cols: 5, w: 754, h: 752, fps: 15, head: [404, 202, 387], look: 1 },
    focus: { src: 'closeups/SY2-focus-7e2eec5e.webp', mask: 'closeups/SY2-focus-m-53a0baa4.webp', move: 'closeups/SY2-focus-f-8e353cc0.webp', reach: 13, n: 27, cols: 6, w: 748, h: 756, fps: 15, head: [398, 209, 388], look: 1 },
  },
  SY3: {
    joy: { src: 'closeups/SY3-joy-58576ba4.webp', mask: 'closeups/SY3-joy-m-ac57bc45.webp', move: 'closeups/SY3-joy-f-bbb22e80.webp', reach: 22.75, n: 27, cols: 5, w: 788, h: 756, fps: 15, head: [423, 221, 396], look: 1 },
    regret: { src: 'closeups/SY3-regret-3b742b4d.webp', mask: 'closeups/SY3-regret-m-3bef15db.webp', move: 'closeups/SY3-regret-f-87341458.webp', reach: 13.75, n: 27, cols: 5, w: 780, h: 750, fps: 15, head: [407, 202, 388], look: 1 },
    focus: { src: 'closeups/SY3-focus-b3fa7132.webp', mask: 'closeups/SY3-focus-m-5cd2061e.webp', move: 'closeups/SY3-focus-f-30663af5.webp', reach: 12, n: 27, cols: 5, w: 774, h: 754, fps: 15, head: [401, 208, 390], look: 1 },
  },
  SY4: {
    joy: { src: 'closeups/SY4-joy-6e2920ac.webp', mask: 'closeups/SY4-joy-m-4613a35d.webp', move: 'closeups/SY4-joy-f-5455ef31.webp', reach: 18.25, n: 27, cols: 5, w: 768, h: 752, fps: 15, head: [414, 217, 392], look: 1 },
    regret: { src: 'closeups/SY4-regret-b4ba1f2e.webp', mask: 'closeups/SY4-regret-m-9e3f2723.webp', move: 'closeups/SY4-regret-f-1ff61e42.webp', reach: 12.5, n: 27, cols: 5, w: 760, h: 750, fps: 15, head: [400, 203, 382], look: 1 },
    focus: { src: 'closeups/SY4-focus-2d67945e.webp', mask: 'closeups/SY4-focus-m-f8b628b7.webp', move: 'closeups/SY4-focus-f-69347818.webp', reach: 15.75, n: 27, cols: 5, w: 754, h: 754, fps: 15, head: [397, 209, 387], look: 1 },
  },
  SY5: {
    joy: { src: 'closeups/SY5-joy-cb7f8ed5.webp', mask: 'closeups/SY5-joy-m-2e8b3a57.webp', move: 'closeups/SY5-joy-f-6c63b554.webp', reach: 18.25, n: 27, cols: 6, w: 752, h: 754, fps: 15, head: [412, 219, 386], look: 1 },
    regret: { src: 'closeups/SY5-regret-9a9d5d15.webp', mask: 'closeups/SY5-regret-m-63f4277e.webp', move: 'closeups/SY5-regret-f-f3833f2b.webp', reach: 12.75, n: 27, cols: 6, w: 746, h: 752, fps: 15, head: [396, 206, 378], look: 1 },
    focus: { src: 'closeups/SY5-focus-a2e54566.webp', mask: 'closeups/SY5-focus-m-1c7a3470.webp', move: 'closeups/SY5-focus-f-03ac57ba.webp', reach: 26.25, n: 27, cols: 6, w: 744, h: 756, fps: 15, head: [397, 211, 383], look: 1 },
  },
  SY6: {
    joy: { src: 'closeups/SY6-joy-bbeae888.webp', mask: 'closeups/SY6-joy-m-3fe7c669.webp', move: 'closeups/SY6-joy-f-73a271f6.webp', reach: 18.25, n: 27, cols: 5, w: 772, h: 756, fps: 15, head: [416, 220, 391], look: 1 },
    regret: { src: 'closeups/SY6-regret-283b2b0e.webp', mask: 'closeups/SY6-regret-m-6f68a7f6.webp', move: 'closeups/SY6-regret-f-fbacf85a.webp', reach: 13.25, n: 27, cols: 5, w: 764, h: 754, fps: 15, head: [403, 205, 384], look: 1 },
    focus: { src: 'closeups/SY6-focus-8a0b1785.webp', mask: 'closeups/SY6-focus-m-e0f51eeb.webp', move: 'closeups/SY6-focus-f-bd90f195.webp', reach: 12.5, n: 27, cols: 5, w: 758, h: 758, fps: 15, head: [400, 211, 387], look: 1 },
  },
});
