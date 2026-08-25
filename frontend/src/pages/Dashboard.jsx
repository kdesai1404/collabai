import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import KanbanBoard from "../components/kanban/KanbanBoard";
import { listBoards, createBoard } from "../api/boards";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [boards, setBoards] = useState(null); // null = loading
  const [activeBoardId, setActiveBoardId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [addingBoard, setAddingBoard] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");

  const loadBoards = useCallback(async () => {
    try {
      const result = await listBoards();
      // First-run convenience: a brand-new account has zero boards, and an
      // empty dashboard with no obvious next step is a bad first impression.
      // Give them one starter board instead of an empty state.
      if (result.length === 0) {
        const board = await createBoard("My First Board");
        setBoards([board]);
        setActiveBoardId(board.id);
      } else {
        setBoards(result);
        setActiveBoardId((prev) => prev ?? result[0].id);
      }
    } catch {
      setError("Couldn't load your boards. Try refreshing.");
    }
  }, []);

  useEffect(() => {
    loadBoards();
  }, [loadBoards]);

  // Fires when the current user leaves a board themselves, or is removed
  // from one by its owner while viewing it. Either way, the board drops out
  // of their board switcher immediately — it's the same "you're not a
  // member anymore" outcome, just with different phrasing.
  function handleLeftOrKicked(removedBoardId, reason) {
    setNotice(
      reason === "kicked"
        ? "You were removed from that board by its owner."
        : "You left that board."
    );
    setBoards((prev) => {
      const remaining = prev.filter((b) => b.id !== removedBoardId);
      setActiveBoardId((prevActive) =>
        prevActive === removedBoardId ? remaining[0]?.id ?? null : prevActive
      );
      return remaining;
    });
  }

  function handleLogout() {
    logout();
    navigate("/login");
  }

  async function handleAddBoard(e) {
    e.preventDefault();
    const name = newBoardName.trim();
    if (!name) return;
    setNewBoardName("");
    setAddingBoard(false);
    try {
      const board = await createBoard(name);
      setBoards((prev) => [...prev, board]);
      setActiveBoardId(board.id);
    } catch {
      setError("Couldn't create the board.");
    }
  }

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div className="brand">Collab<span>AI</span></div>
        <div className="dashboard-header-right">
          <span className="dashboard-user">{user?.name}</span>
          <button className="logout-btn" onClick={handleLogout}>Log out</button>
        </div>
      </div>

      {error ? <div className="kboard-error">{error}</div> : null}
      {notice ? (
        <div className="kboard-notice">
          {notice}
          <button type="button" className="kboard-notice-dismiss" onClick={() => setNotice("")} aria-label="Dismiss">
            ×
          </button>
        </div>
      ) : null}

      {boards === null ? (
        <div className="kboard-loading">Loading your boards…</div>
      ) : (
        <>
          <div className="board-switcher">
            {boards.map((board) => (
              <button
                key={board.id}
                className={`board-tab${board.id === activeBoardId ? " board-tab-active" : ""}`}
                onClick={() => setActiveBoardId(board.id)}
              >
                {board.name}
              </button>
            ))}

            {addingBoard ? (
              <form className="board-tab-add-form" onSubmit={handleAddBoard}>
                <input
                  autoFocus
                  placeholder="Board name"
                  value={newBoardName}
                  onChange={(e) => setNewBoardName(e.target.value)}
                  onBlur={() => {
                    if (!newBoardName.trim()) setAddingBoard(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setAddingBoard(false);
                      setNewBoardName("");
                    }
                  }}
                />
              </form>
            ) : (
              <button className="board-tab board-tab-new" onClick={() => setAddingBoard(true)}>
                + New board
              </button>
            )}
          </div>

          {activeBoardId ? (
            <KanbanBoard
              key={activeBoardId}
              boardId={activeBoardId}
              onBoardDeleted={(deletedId) => {
                setBoards((prev) => prev.filter((b) => b.id !== deletedId));
                setActiveBoardId((prev) => {
                  if (prev !== deletedId) return prev;
                  const remaining = boards.filter((b) => b.id !== deletedId);
                  return remaining[0]?.id ?? null;
                });
              }}
              onKicked={handleLeftOrKicked}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
