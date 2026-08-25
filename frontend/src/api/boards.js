import api from "./client";

// Thin wrappers around the Phase 2 kanban endpoints. Kept in one place so
// components never construct URLs themselves — if a route shape changes,
// this is the only file that needs to know.

export function listBoards() {
  return api.get("/boards").then((res) => res.data.boards);
}

export function createBoard(name) {
  return api.post("/boards", { name }).then((res) => res.data.board);
}

export function getBoard(boardId) {
  return api.get(`/boards/${boardId}`).then((res) => res.data.board);
}

export function renameBoard(boardId, name) {
  return api.patch(`/boards/${boardId}`, { name }).then((res) => res.data.board);
}

export function deleteBoard(boardId) {
  return api.delete(`/boards/${boardId}`);
}

export function createList(boardId, name) {
  return api.post(`/boards/${boardId}/lists`, { name }).then((res) => res.data.list);
}

// `beforeId`/`afterId` are the ids of the lists that should end up on
// either side after the move — pass null for "start of board"/"end of board".
export function updateList(listId, { name, beforeId, afterId } = {}) {
  const payload = {};
  if (name !== undefined) payload.name = name;
  if (beforeId !== undefined) payload.beforeId = beforeId;
  if (afterId !== undefined) payload.afterId = afterId;
  return api.patch(`/lists/${listId}`, payload).then((res) => res.data.list);
}

export function deleteList(listId) {
  return api.delete(`/lists/${listId}`);
}

export function createCard(listId, { title, description }) {
  return api.post(`/lists/${listId}/cards`, { title, description }).then((res) => res.data.card);
}

// `listId` moves the card to a different list; `beforeId`/`afterId` place it
// within that list's (possibly new) neighbors.
export function updateCard(cardId, { title, description, listId, beforeId, afterId } = {}) {
  const payload = {};
  if (title !== undefined) payload.title = title;
  if (description !== undefined) payload.description = description;
  if (listId !== undefined) payload.listId = listId;
  if (beforeId !== undefined) payload.beforeId = beforeId;
  if (afterId !== undefined) payload.afterId = afterId;
  return api.patch(`/cards/${cardId}`, payload).then((res) => res.data.card);
}

export function deleteCard(cardId) {
  return api.delete(`/cards/${cardId}`);
}

// Phase 3.5 — team boards / membership endpoints.

export function listMembers(boardId) {
  return api.get(`/boards/${boardId}/members`).then((res) => res.data.members);
}

export function inviteMember(boardId, email) {
  return api.post(`/boards/${boardId}/members`, { email }).then((res) => res.data.member);
}

// `userId` here is the target member's user id, not the caller's — passing
// your own id removes yourself (leave); the backend enforces who's allowed
// to remove whom.
export function removeMember(boardId, userId) {
  return api.delete(`/boards/${boardId}/members/${userId}`);
}
