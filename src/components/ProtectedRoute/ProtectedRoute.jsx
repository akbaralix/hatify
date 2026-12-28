import { Navigate, useLocation } from "react-router-dom";
import { useAuthToken } from "../../hooks/useAuth.js";

/**
 * Faqat tizimga kirgan foydalanuvchilar uchun sahifalar.
 * Login qilinmagan bo'lsa /login ga yo'naltiradi va qaytish manzilini saqlaydi.
 */
function ProtectedRoute({ children }) {
  const token = useAuthToken();
  const location = useLocation();

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return children;
}

export default ProtectedRoute;
