import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";
import { UserRole } from "../types/auth.types";
import { ROUTES } from "./routesConfig";

interface ProtectedRouteProps {
  children: React.ReactElement;
  allowedRoles?: readonly UserRole[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
}) => {
  const perfil = useAuthStore((s) => s.perfil);
  const checkingSession = useAuthStore((s) => s.checkingSession);
  const location = useLocation();

  if (checkingSession) {
    return <div className="min-h-screen w-full bg-[#eaf1f8]" aria-hidden="true" />;
  }

  if (!perfil) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(perfil.role)) {
    return <Navigate to={ROUTES.GERADOR} replace />;
  }

  return children;
};
