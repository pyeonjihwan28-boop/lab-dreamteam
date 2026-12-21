// The tests of the rules were written with the first coin amounts (a draft's base 40, 출석 100 ...). Imported
// before the game, this keeps those amounts (logic.js COIN_SCALE = 1); tests/coin-scale.test.js checks the
// amounts the game really pays (ten times, 2026-12-21).
globalThis.__LAB_COIN_LEGACY__ = true;
