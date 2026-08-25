import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) return null; // avoid a flash-redirect while the token check is in flight
  if (!user) return <Navigate to="/login" replace />;

  return children;
}
