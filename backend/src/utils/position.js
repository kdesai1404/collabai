// Fractional positioning helpers shared by lists and cards.
//
// Each row has a floating-point `position`. To append, use max+1. To insert
// between two neighbors, use the midpoint of their positions. This means
// reordering one item is a single UPDATE, never a bulk renumber of siblings
// — important once real-time sync (Phase 3) means concurrent clients could
// be reordering the same list at once.

const APPEND_GAP = 1024; // generous gap so many inserts can happen before precision matters

function nextAppendPosition(maxPosition) {
  if (maxPosition === null || maxPosition === undefined) return 0;
  return maxPosition + APPEND_GAP;
}

// Given the position of the item immediately before and after the target
// slot (either may be null/undefined for "start of list" / "end of list"),
// return a position that sits between them.
function positionBetween(beforePosition, afterPosition) {
  const hasBefore = beforePosition !== null && beforePosition !== undefined;
  const hasAfter = afterPosition !== null && afterPosition !== undefined;

  if (!hasBefore && !hasAfter) return 0;
  if (!hasBefore) return afterPosition - APPEND_GAP;
  if (!hasAfter) return beforePosition + APPEND_GAP;
  return (beforePosition + afterPosition) / 2;
}

module.exports = { nextAppendPosition, positionBetween };
