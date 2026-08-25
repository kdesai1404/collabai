const COLORS = ["#3d5afe", "#00897b", "#e65100", "#8e24aa", "#c2185b", "#43a047"];

function colorFor(userId) {
  return COLORS[userId % COLORS.length];
}

function initials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return parts.length === 1 ? parts[0].slice(0, 2).toUpperCase() : (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function PresenceBar({ presence }) {
  // The same account viewing from two tabs shows up as two socket entries;
  // collapse to one avatar per person for a viewer count that matches what
  // a person would expect ("who's here" not "how many tabs are open").
  const uniqueByUser = Array.from(new Map(presence.map((p) => [p.userId, p])).values());

  if (uniqueByUser.length === 0) return null;

  return (
    <div className="presence-bar" title="Also viewing this board">
      {uniqueByUser.map((p) => (
        <div
          key={p.userId}
          className="presence-avatar"
          style={{ backgroundColor: colorFor(p.userId) }}
          title={p.name}
        >
          {initials(p.name)}
        </div>
      ))}
    </div>
  );
}
