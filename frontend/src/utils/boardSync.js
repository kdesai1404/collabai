// Pure state-merge helpers used by KanbanBoard when a remote socket event
// arrives. Kept separate from the component so the merge logic (sort order,
// "remove from wherever it was, then insert where it belongs now") is
// testable and shared with how optimistic local updates already shape state.

export function sortByPosition(items) {
  return [...items].sort((a, b) => a.position - b.position || a.id - b.id);
}

export function upsertList(lists, incomingList) {
  const existing = lists.find((l) => l.id === incomingList.id);
  const cards = existing ? existing.cards : incomingList.cards || [];
  const withoutIt = lists.filter((l) => l.id !== incomingList.id);
  return sortByPosition([...withoutIt, { ...incomingList, cards }]);
}

export function removeList(lists, listId) {
  return lists.filter((l) => l.id !== listId);
}

export function upsertCard(lists, incomingCard) {
  // Pull the card out of whichever list currently holds it (it may be
  // moving lists), then insert it into its target list in position order.
  const withoutCard = lists.map((l) => ({
    ...l,
    cards: l.cards.filter((c) => c.id !== incomingCard.id),
  }));
  return withoutCard.map((l) =>
    l.id === incomingCard.list_id
      ? { ...l, cards: sortByPosition([...l.cards, incomingCard]) }
      : l
  );
}

export function removeCard(lists, cardId) {
  return lists.map((l) => ({ ...l, cards: l.cards.filter((c) => c.id !== cardId) }));
}
