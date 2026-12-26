// Written by the face intake (work/faces-in, work/facs): the players who have a face, and its pictures. calm, joy, small: faces.js. turn: 71 heads, nine in a row,
// 128 x 128 each (0 to 53: once round to the right, every 5 degrees while the face is seen and every 10 behind; 54 to 70: in joy, from 80 left to 80 right every 10). turnBig: the same, 384 each, for
// the camera close by. ways: how each point goes from one of them to the next, for every degree in between (view/between.js). skin: his own skin in even light, in light, in shadow, and a tile of it.
// act, actBig: four faces more (0 effort, 1 shout, 2 regret, 3 lids shut), each from 80 left to 80 right every 10: cell = face * 17 + view, as turn and turnBig. actWays: as ways. actMove: how each
// point goes from the calm face to that one at the same view, 64 x 64 points a cell, and in 17 cells more from the calm face to the joy.
export const FACES = Object.freeze({
});
