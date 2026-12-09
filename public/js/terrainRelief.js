'use strict';

// Sample in board coordinates so adjoining ridge tiles have identical seams.
function ridgeHeight(row, col, isRidge) {
  var centerRow = Math.round(row), centerCol = Math.round(col);
  var distance = 0.8;
  for (var r = centerRow - 1; r <= centerRow + 1; r++) {
    for (var c = centerCol - 1; c <= centerCol + 1; c++) {
      if (isRidge(r, c)) continue;
      distance = Math.min(distance, Math.hypot(
        Math.max(0, Math.abs(row - r) - 0.5), Math.max(0, Math.abs(col - c) - 0.5)));
    }
  }
  var t = Math.min(1, distance / 0.8);
  var mass = 0.87 + 0.18 * Math.sin(row * 1.58 + col * 0.93) +
    0.10 * Math.cos(col * 2.66 - row * 0.74);
  return mass * t * t * (3 - 2 * t);
}

if (typeof module !== 'undefined' && module.exports) module.exports = { ridgeHeight };
