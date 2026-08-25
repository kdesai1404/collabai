import { useState } from "react";
import { Droppable, Draggable } from "@hello-pangea/dnd";
import KanbanCard from "./KanbanCard";

export default function KanbanList({
  list,
  index,
  onRename,
  onDelete,
  onAddCard,
  onOpenCard,
}) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(list.name);
  const [addingCard, setAddingCard] = useState(false);
  const [cardTitleDraft, setCardTitleDraft] = useState("");

  function commitRename() {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== list.name) {
      onRename(list.id, trimmed);
    } else {
      setNameDraft(list.name);
    }
  }

  function submitNewCard(e) {
    e.preventDefault();
    const title = cardTitleDraft.trim();
    if (!title) return;
    onAddCard(list.id, title);
    setCardTitleDraft("");
    setAddingCard(false);
  }

  return (
    <Draggable draggableId={`list-${list.id}`} index={index}>
      {(provided) => (
        <div className="klist" ref={provided.innerRef} {...provided.draggableProps}>
          <div className="klist-header" {...provided.dragHandleProps}>
            {editingName ? (
              <input
                className="klist-name-input"
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setNameDraft(list.name);
                    setEditingName(false);
                  }
                }}
              />
            ) : (
              <h3 className="klist-name" onClick={() => setEditingName(true)}>
                {list.name}
              </h3>
            )}
            <span className="klist-count">{list.cards.length}</span>
            <button
              type="button"
              className="klist-delete"
              title="Delete list"
              onClick={() => onDelete(list.id)}
            >
              ×
            </button>
          </div>

          <Droppable droppableId={`list-${list.id}`} type="CARD">
            {(dropProvided, dropSnapshot) => (
              <div
                className={`klist-cards${dropSnapshot.isDraggingOver ? " klist-cards-over" : ""}`}
                ref={dropProvided.innerRef}
                {...dropProvided.droppableProps}
              >
                {list.cards.map((card, cardIndex) => (
                  <KanbanCard key={card.id} card={card} index={cardIndex} onOpen={onOpenCard} />
                ))}
                {dropProvided.placeholder}
              </div>
            )}
          </Droppable>

          {addingCard ? (
            <form className="kcard-add-form" onSubmit={submitNewCard}>
              <textarea
                autoFocus
                placeholder="Card title"
                value={cardTitleDraft}
                onChange={(e) => setCardTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitNewCard(e);
                  }
                  if (e.key === "Escape") {
                    setAddingCard(false);
                    setCardTitleDraft("");
                  }
                }}
              />
              <div className="kcard-add-actions">
                <button type="submit" className="btn-primary btn-small">
                  Add card
                </button>
                <button
                  type="button"
                  className="btn-plain btn-small"
                  onClick={() => {
                    setAddingCard(false);
                    setCardTitleDraft("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="kcard-add-trigger" onClick={() => setAddingCard(true)}>
              + Add a card
            </button>
          )}
        </div>
      )}
    </Draggable>
  );
}
