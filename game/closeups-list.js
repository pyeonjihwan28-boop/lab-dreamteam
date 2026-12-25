// closeups-list.js - the close-ups of the players (game/closeups/): per player and mood one sheet of n pictures, `cols` a row, each w x h px, shown at `fps` a second. The shirt is grey; the mask says what of it is
// cloth (red) and what trim (green): beside the pictures in the same file ('side') or in one of its own. head = the middle of his head in the first picture and its height, px of the sheet;
// move = how everything goes from each picture to the next (32 x 32 places a step, red right, green down, 128 stays, 127 more = `reach` px of the sheet; maker/flow.py).
// look = to which side of the picture he looks. Written by work/closeups/maker/pack.py, never by hand; view/closeup.js shows them.
// 2026-12-25: the owner had all these pictures taken out of the game and the repository ("그냥 그 고퀄리티 표정 안나오게 하고 깃허브에서도 지워", then "2" = all of them). The list is empty:
// nobody is shown from near with a photo, a scorer keeps his drawn head, and no hands are raised in a close-up. The code that showed them is still there and does nothing without entries.
export const CLOSEUPS = Object.freeze({
});
