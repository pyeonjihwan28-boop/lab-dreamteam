// closeups-list.js - the close-ups of the players (game/closeups/): per player and mood one sheet of n pictures, `cols` a row, each w x h px, shown at `fps` a second. The shirt is grey; the mask says what of it is
// cloth (red) and what trim (green): beside the pictures in the same file ('side') or in one of its own. head = the middle of his head in the first picture and its height, px of the sheet;
// move = how everything goes from each picture to the next (32 x 32 places a step, red right, green down, 128 stays, 127 more = `reach` px of the sheet; maker/flow.py).
// look = to which side of the picture he looks. Written by work/closeups/maker/pack.py, never by hand; view/closeup.js shows them.
export const CLOSEUPS = Object.freeze({
  KH2: {
    joy: { src: 'closeups/KH2-joy-369afed3.webp', mask: 'closeups/KH2-joy-m-ff2aa51f.webp', move: 'closeups/KH2-joy-f-2d5815b7.webp', reach: 16.5, n: 27, cols: 5, w: 768, h: 758, fps: 15, head: [402, 219, 394], look: 1 },
    regret: { src: 'closeups/KH2-regret-f08ed011.webp', mask: 'closeups/KH2-regret-m-9a21df82.webp', move: 'closeups/KH2-regret-f-f6efecca.webp', reach: 11.75, n: 27, cols: 5, w: 760, h: 752, fps: 15, head: [401, 202, 386], look: 1 },
    focus: { src: 'closeups/KH2-focus-ccf40398.webp', mask: 'closeups/KH2-focus-m-f1e77e77.webp', move: 'closeups/KH2-focus-f-999aa402.webp', reach: 15.25, n: 27, cols: 6, w: 754, h: 756, fps: 15, head: [395, 206, 389], look: 1 },
  },
  KL1: {
    joy: { src: 'closeups/KL1-joy-dcb66e61.webp', mask: 'closeups/KL1-joy-m-dc16f039.webp', move: 'closeups/KL1-joy-f-1d656221.webp', reach: 18.75, n: 27, cols: 5, w: 760, h: 754, fps: 15, head: [407, 218, 393], look: 1 },
    regret: { src: 'closeups/KL1-regret-e44147be.webp', mask: 'closeups/KL1-regret-m-fbf3b1ea.webp', move: 'closeups/KL1-regret-f-c2fe4516.webp', reach: 12.25, n: 27, cols: 5, w: 752, h: 750, fps: 15, head: [393, 203, 382], look: 1 },
    focus: { src: 'closeups/KL1-focus-9a8d5ba4.webp', mask: 'closeups/KL1-focus-m-b5a22ec9.webp', move: 'closeups/KL1-focus-f-27d61093.webp', reach: 12.5, n: 27, cols: 6, w: 750, h: 752, fps: 15, head: [392, 206, 387], look: 1 },
  },
});
