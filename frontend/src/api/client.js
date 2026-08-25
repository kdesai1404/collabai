import axios from "axios";
import socket from "../socket";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Attach the stored JWT to every outgoing request, if present. Also attach
// the current socket id: the server uses it to skip re-broadcasting a
// mutation's result back to the same client that made the REST call (that
// client already has the result from this response) while still notifying
// every other client viewing the same board over the socket.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("collabai_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (socket.connected) {
    config.headers["X-Socket-Id"] = socket.id;
  }
  return config;
});

// If the backend ever says the token is invalid/expired, clear it so the
// app doesn't keep sending a dead token on every request.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("collabai_token");
    }
    return Promise.reject(error);
  }
);

export default api;
