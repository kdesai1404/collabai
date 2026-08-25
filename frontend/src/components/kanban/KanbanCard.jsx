import { Draggable } from "@hello-pangea/dnd";

export default function KanbanCard({ card, index, onOpen }) {
  return (
    <Draggable draggableId={`card-${card.id}`} index={index}>
      {(provided, snapshot) => (
        <div
          className={`kcard${snapshot.isDragging ? " kcard-dragging" : ""}`}
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          onClick={() => onOpen(card)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onOpen(card);
          }}
        >
          <p className="kcard-title">{card.title}</p>
          {card.description ? <p className="kcard-desc">{card.description}</p> : null}
        </div>
      )}
    </Draggable>
  );
}
