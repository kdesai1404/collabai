import { useState } from "react";

export default function CardModal({ card, onClose, onSave, onDelete }) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description || "");

  function handleSave() {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    onSave(card.id, { title: trimmedTitle, description: description.trim() });
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <label className="field-label">Title</label>
        <input
          className="modal-title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />

        <label className="field-label">Description</label>
        <textarea
          className="modal-desc-input"
          rows={5}
          placeholder="Add a more detailed description…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <div className="modal-actions">
          <button
            type="button"
            className="btn-danger-plain"
            onClick={() => {
              onDelete(card.id);
              onClose();
            }}
          >
            Delete card
          </button>
          <div className="modal-actions-right">
            <button type="button" className="btn-plain" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={handleSave}>
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
