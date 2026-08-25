import { useState } from "react";
import { inviteMember, removeMember } from "../../api/boards";

// The Share panel is deliberately dumb about state: it receives the current
// `members` array as a prop and calls back up to KanbanBoard on success,
// rather than keeping its own copy. That keeps a single source of truth —
// KanbanBoard already has to merge in live `member:added`/`member:removed`
// socket events, so this modal would otherwise risk showing a stale list
// the moment a teammate's browser does something.
export default function ShareModal({
  boardId,
  members,
  viewerRole,
  currentUserId,
  onClose,
  onMemberAdded,
  onMemberRemoved,
  onLeft,
}) {
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState("");
  const [removingId, setRemovingId] = useState(null);

  const isOwner = viewerRole === "owner";

  async function handleInvite(e) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setError("");
    setInviting(true);
    try {
      const member = await inviteMember(boardId, trimmed);
      onMemberAdded(member);
      setEmail("");
    } catch (err) {
      const message =
        err.response?.data?.error ||
        "Couldn't send that invite. Check the email and try again.";
      setError(message);
    } finally {
      setInviting(false);
    }
  }

  async function handleRemove(userId) {
    setError("");
    setRemovingId(userId);
    try {
      await removeMember(boardId, userId);
      if (userId === currentUserId) {
        onLeft();
      } else {
        onMemberRemoved(userId);
      }
    } catch (err) {
      const message = err.response?.data?.error || "Couldn't remove that member.";
      setError(message);
      setRemovingId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card share-modal" onClick={(e) => e.stopPropagation()}>
        <div className="share-modal-header">
          <h2 className="share-modal-title">Share this board</h2>
          <button type="button" className="share-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {isOwner ? (
          <form className="share-invite-form" onSubmit={handleInvite}>
            <label className="field-label">Invite by email</label>
            <div className="share-invite-row">
              <input
                type="email"
                placeholder="teammate@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={inviting}
                autoFocus
              />
              <button type="submit" className="btn-primary btn-small" disabled={inviting || !email.trim()}>
                {inviting ? "Inviting…" : "Invite"}
              </button>
            </div>
            <p className="share-hint">
              They need an existing CollabAI account — no invite email is sent.
            </p>
          </form>
        ) : (
          <p className="share-hint">Only the board owner can invite new members.</p>
        )}

        {error ? <div className="auth-error share-error">{error}</div> : null}

        <label className="field-label">Members ({members.length})</label>
        <ul className="share-member-list">
          {members.map((member) => {
            const isSelf = member.id === currentUserId;
            const canRemove = !isSelf && isOwner && member.role !== "owner";
            const canLeave = isSelf && member.role !== "owner";
            return (
              <li key={member.id} className="share-member-row">
                <div className="share-member-info">
                  <span className="share-member-name">
                    {member.name}
                    {isSelf ? " (you)" : ""}
                  </span>
                  <span className="share-member-email">{member.email}</span>
                </div>
                <div className="share-member-actions">
                  <span className={`share-role-badge share-role-${member.role}`}>{member.role}</span>
                  {canRemove ? (
                    <button
                      type="button"
                      className="btn-danger-plain btn-small"
                      disabled={removingId === member.id}
                      onClick={() => handleRemove(member.id)}
                    >
                      Remove
                    </button>
                  ) : null}
                  {canLeave ? (
                    <button
                      type="button"
                      className="btn-danger-plain btn-small"
                      disabled={removingId === member.id}
                      onClick={() => handleRemove(member.id)}
                    >
                      Leave
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
