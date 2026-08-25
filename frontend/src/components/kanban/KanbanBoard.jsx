import { useState, useEffect, useCallback, useRef } from "react";
import { DragDropContext, Droppable } from "@hello-pangea/dnd";
import KanbanList from "./KanbanList";
import CardModal from "./CardModal";
import PresenceBar from "./PresenceBar";
import ShareModal from "./ShareModal";
import socket from "../../socket";
import { useAuth } from "../../context/AuthContext";
import {
  getBoard,
  createList,
  updateList,
  deleteList as deleteListApi,
  createCard,
  updateCard,
  deleteCard as deleteCardApi,
} from "../../api/boards";
import { upsertList, removeList, upsertCard, removeCard } from "../../utils/boardSync";

// Given an ordered array of items (each with an `id`) and the index an item
// now sits at, return the ids of its new neighbors. The backend turns these
// into a fractional position — the frontend never computes positions itself.
function neighborIds(orderedItems, index) {
  const before = index > 0 ? orderedItems[index - 1] : null;
  const after = index < orderedItems.length - 1 ? orderedItems[index + 1] : null;
  return { beforeId: before ? before.id : null, afterId: after ? after.id : null };
}

export default function KanbanBoard({ boardId, onBoardDeleted, onKicked }) {
  const { user } = useAuth();
  const [lists, setLists] = useState(null); // null = loading
  const [error, setError] = useState("");
  const [activeCard, setActiveCard] = useState(null);
  const [addingList, setAddingList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [presence, setPresence] = useState([]);
  const [members, setMembers] = useState([]);
  const [viewerRole, setViewerRole] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);

  // Remote events can arrive for a card that's open in the edit modal (e.g.
  // someone else edits it while you're looking at it). Keep a ref so the
  // listener closure can check "is this the card currently open" without
  // having to re-subscribe every time activeCard changes.
  const activeCardRef = useRef(null);
  activeCardRef.current = activeCard;

  // The backend's kickFromBoard() fires the same "board:removed" socket
  // event whether someone was removed by the owner OR just left on their
  // own — a self-leave triggers both our own onLeft callback (from the
  // Share modal's REST call resolving) and, a moment later, this same
  // socket event bouncing back to us. Without this guard we'd navigate
  // away twice with two different ("left" vs "kicked") messages.
  const selfLeavingRef = useRef(false);

  const loadBoard = useCallback(async () => {
    setError("");
    try {
      const board = await getBoard(boardId);
      setLists(board.lists);
      setMembers(board.members || []);
      setViewerRole(board.viewer_role || null);
    } catch {
      setError("Couldn't load this board. Try refreshing.");
    }
  }, [boardId]);

  useEffect(() => {
    setLists(null);
    loadBoard();
  }, [loadBoard]);

  // Join the board's realtime room: emit "join-board", get back who's
  // already here, and listen for everyone else's changes for as long as
  // this component is showing this board.
  useEffect(() => {
    function join() {
      socket.emit("join-board", { boardId, name: user?.name }, (response) => {
        if (response?.presence) setPresence(response.presence);
      });
    }

    function onPresenceJoin(entry) {
      setPresence((prev) => [...prev.filter((p) => p.socketId !== entry.socketId), entry]);
    }
    function onPresenceLeave({ socketId: leftId }) {
      setPresence((prev) => prev.filter((p) => p.socketId !== leftId));
    }

    function onListCreated({ list }) {
      setLists((prev) => (prev ? upsertList(prev, list) : prev));
    }
    function onListUpdated({ list }) {
      setLists((prev) => (prev ? upsertList(prev, list) : prev));
    }
    function onListDeleted({ listId }) {
      setLists((prev) => (prev ? removeList(prev, listId) : prev));
    }
    function onCardCreated({ card }) {
      setLists((prev) => (prev ? upsertCard(prev, card) : prev));
    }
    function onCardUpdated({ card }) {
      setLists((prev) => (prev ? upsertCard(prev, card) : prev));
      // If this card is currently open in the modal, refresh what's shown
      // there too, so an edit from another client doesn't get silently
      // overwritten if you hit Save afterward.
      if (activeCardRef.current?.id === card.id) {
        setActiveCard((prev) => (prev ? { ...prev, ...card } : prev));
      }
    }
    function onCardDeleted({ cardId }) {
      setLists((prev) => (prev ? removeCard(prev, cardId) : prev));
      if (activeCardRef.current?.id === cardId) setActiveCard(null);
    }
    function onBoardDeletedEvent() {
      if (onBoardDeleted) onBoardDeleted(boardId);
    }

    // Someone new was invited while we're looking at the board — update the
    // Share panel's member list live rather than requiring a manual refresh.
    function onMemberAdded({ member }) {
      setMembers((prev) => (prev.some((m) => m.id === member.id) ? prev : [...prev, member]));
    }
    function onMemberRemoved({ userId }) {
      setMembers((prev) => prev.filter((m) => m.id !== userId));
    }

    // The backend force-disconnects our socket room membership the instant
    // we're removed from a board — this is our cue to bail out of the view
    // immediately, rather than sitting on stale data until the next request
    // 404s.
    function onBoardRemoved() {
      if (selfLeavingRef.current) return; // already handled via onLeft
      if (onKicked) onKicked(boardId, "kicked");
    }

    socket.on("connect", join);
    socket.on("presence:join", onPresenceJoin);
    socket.on("presence:leave", onPresenceLeave);
    socket.on("list:created", onListCreated);
    socket.on("list:updated", onListUpdated);
    socket.on("list:deleted", onListDeleted);
    socket.on("card:created", onCardCreated);
    socket.on("card:updated", onCardUpdated);
    socket.on("card:deleted", onCardDeleted);
    socket.on("board:deleted", onBoardDeletedEvent);
    socket.on("member:added", onMemberAdded);
    socket.on("member:removed", onMemberRemoved);
    socket.on("board:removed", onBoardRemoved);

    if (socket.connected) join();

    return () => {
      socket.emit("leave-board");
      socket.off("connect", join);
      socket.off("presence:join", onPresenceJoin);
      socket.off("presence:leave", onPresenceLeave);
      socket.off("list:created", onListCreated);
      socket.off("list:updated", onListUpdated);
      socket.off("list:deleted", onListDeleted);
      socket.off("card:created", onCardCreated);
      socket.off("card:updated", onCardUpdated);
      socket.off("card:deleted", onCardDeleted);
      socket.off("board:deleted", onBoardDeletedEvent);
      socket.off("member:added", onMemberAdded);
      socket.off("member:removed", onMemberRemoved);
      socket.off("board:removed", onBoardRemoved);
      setPresence([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, user?.name]);

  function reportError(message) {
    setError(message);
    // Optimistic updates can drift from the server on failure; re-sync
    // from the source of truth rather than leaving stale local state.
    loadBoard();
  }

  async function handleAddList(e) {
    e.preventDefault();
    const name = newListName.trim();
    if (!name) return;
    setNewListName("");
    setAddingList(false);
    try {
      const list = await createList(boardId, name);
      setLists((prev) => [...prev, list]);
    } catch {
      reportError("Couldn't create the list. Please try again.");
    }
  }

  async function handleRenameList(listId, name) {
    setLists((prev) => prev.map((l) => (l.id === listId ? { ...l, name } : l)));
    try {
      await updateList(listId, { name });
    } catch {
      reportError("Couldn't rename the list.");
    }
  }

  async function handleDeleteList(listId) {
    const previous = lists;
    setLists((prev) => prev.filter((l) => l.id !== listId));
    try {
      await deleteListApi(listId);
    } catch {
      setLists(previous);
      reportError("Couldn't delete the list.");
    }
  }

  async function handleAddCard(listId, title) {
    try {
      const card = await createCard(listId, { title, description: "" });
      setLists((prev) =>
        prev.map((l) => (l.id === listId ? { ...l, cards: [...l.cards, card] } : l))
      );
    } catch {
      reportError("Couldn't add the card.");
    }
  }

  async function handleSaveCard(cardId, { title, description }) {
    setLists((prev) =>
      prev.map((l) => ({
        ...l,
        cards: l.cards.map((c) => (c.id === cardId ? { ...c, title, description } : c)),
      }))
    );
    try {
      await updateCard(cardId, { title, description });
    } catch {
      reportError("Couldn't save the card.");
    }
  }

  async function handleDeleteCard(cardId) {
    const previous = lists;
    setLists((prev) => prev.map((l) => ({ ...l, cards: l.cards.filter((c) => c.id !== cardId) })));
    try {
      await deleteCardApi(cardId);
    } catch {
      setLists(previous);
      reportError("Couldn't delete the card.");
    }
  }

  function handleDragEnd(result) {
    const { source, destination, type } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) {
      return;
    }

    if (type === "LIST") {
      const reordered = Array.from(lists);
      const [moved] = reordered.splice(source.index, 1);
      reordered.splice(destination.index, 0, moved);
      setLists(reordered);

      const { beforeId, afterId } = neighborIds(reordered, destination.index);
      updateList(moved.id, { beforeId, afterId }).catch(() =>
        reportError("Couldn't save the new list order.")
      );
      return;
    }

    // type === "CARD"
    const sourceListId = Number(source.droppableId.replace("list-", ""));
    const destListId = Number(destination.droppableId.replace("list-", ""));

    setLists((prev) => {
      const next = prev.map((l) => ({ ...l, cards: [...l.cards] }));
      const sourceList = next.find((l) => l.id === sourceListId);
      const destList = next.find((l) => l.id === destListId);
      const [moved] = sourceList.cards.splice(source.index, 1);
      destList.cards.splice(destination.index, 0, { ...moved, list_id: destListId });

      const { beforeId, afterId } = neighborIds(destList.cards, destination.index);
      const payload = { beforeId, afterId };
      if (sourceListId !== destListId) payload.listId = destListId;
      updateCard(moved.id, payload).catch(() => reportError("Couldn't save the new card position."));

      return next;
    });
  }

  if (lists === null) {
    return <div className="kboard-loading">Loading board…</div>;
  }

  return (
    <div className="kboard-wrap">
      <div className="kboard-toolbar">
        <PresenceBar presence={presence} />
        <button type="button" className="btn-plain btn-small share-trigger" onClick={() => setShareOpen(true)}>
          Share
        </button>
      </div>

      {error ? <div className="kboard-error">{error}</div> : null}

      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="board" type="LIST" direction="horizontal">
          {(provided) => (
            <div className="kboard" ref={provided.innerRef} {...provided.droppableProps}>
              {lists.map((list, index) => (
                <KanbanList
                  key={list.id}
                  list={list}
                  index={index}
                  onRename={handleRenameList}
                  onDelete={handleDeleteList}
                  onAddCard={handleAddCard}
                  onOpenCard={setActiveCard}
                />
              ))}
              {provided.placeholder}

              <div className="klist klist-add">
                {addingList ? (
                  <form onSubmit={handleAddList}>
                    <input
                      autoFocus
                      className="klist-name-input"
                      placeholder="List name"
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setAddingList(false);
                          setNewListName("");
                        }
                      }}
                      onBlur={() => {
                        if (!newListName.trim()) setAddingList(false);
                      }}
                    />
                    <div className="kcard-add-actions">
                      <button type="submit" className="btn-primary btn-small">
                        Add list
                      </button>
                    </div>
                  </form>
                ) : (
                  <button type="button" className="klist-add-trigger" onClick={() => setAddingList(true)}>
                    + Add another list
                  </button>
                )}
              </div>
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {activeCard ? (
        <CardModal
          card={activeCard}
          onClose={() => setActiveCard(null)}
          onSave={handleSaveCard}
          onDelete={handleDeleteCard}
        />
      ) : null}

      {shareOpen ? (
        <ShareModal
          boardId={boardId}
          members={members}
          viewerRole={viewerRole}
          currentUserId={user?.id}
          onClose={() => setShareOpen(false)}
          onMemberAdded={(member) =>
            setMembers((prev) => (prev.some((m) => m.id === member.id) ? prev : [...prev, member]))
          }
          onMemberRemoved={(userId) => setMembers((prev) => prev.filter((m) => m.id !== userId))}
          onLeft={() => {
            selfLeavingRef.current = true;
            setShareOpen(false);
            if (onKicked) onKicked(boardId, "left");
          }}
        />
      ) : null}
    </div>
  );
}
