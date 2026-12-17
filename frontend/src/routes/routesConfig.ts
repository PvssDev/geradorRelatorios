import { SidebarTab } from "../components/Sidebar";
import { UserRole } from "../types/auth.types";

export const ROUTES = {
  ROOT: "/",
  LOGIN: "/login",
  GERADOR: "/gerador",
  VISTORIAS: "/vistorias",
  VISTORIAS_FECHADAS: "/vistorias-fechadas",
  PAINEL: "/painel",
  GESTIONAMENTO: "/gestionamento",
  ADMIN: "/admin",
} as const;

export interface RouteDefinition {
  readonly path: string;
  readonly tab: SidebarTab;
  readonly title: string;
  readonly allowedRoles?: readonly UserRole[];
}

export const APP_ROUTE_DEFINITIONS: readonly RouteDefinition[] = [
  {
    path: ROUTES.GERADOR,
    tab: "relatorio",
    title: "Gerador de Relatórios",
  },
  {
    path: ROUTES.VISTORIAS,
    tab: "vistorias",
    title: "Vistorias Abertas",
  },
  {
    path: ROUTES.VISTORIAS_FECHADAS,
    tab: "vistorias_fechadas",
    title: "Vistorias Fechadas",
  },
  {
    path: ROUTES.PAINEL,
    tab: "painel",
    title: "Painel de Desempenho",
  },
  {
    path: ROUTES.GESTIONAMENTO,
    tab: "gestionamento",
    title: "Gestionamento",
    allowedRoles: ["adm", "coordenador"],
  },
  {
    path: ROUTES.ADMIN,
    tab: "admin",
    title: "Administração",
    allowedRoles: ["adm"],
  },
];

const TAB_TO_PATH: Record<SidebarTab, string> = {
  relatorio: ROUTES.GERADOR,
  vistorias: ROUTES.VISTORIAS,
  vistorias_fechadas: ROUTES.VISTORIAS_FECHADAS,
  painel: ROUTES.PAINEL,
  quadro: ROUTES.GERADOR,
  gestionamento: ROUTES.GESTIONAMENTO,
  admin: ROUTES.ADMIN,
};

export function resolvePathFromTab(tab: SidebarTab): string {
  return TAB_TO_PATH[tab] || ROUTES.GERADOR;
}

export function resolveTabFromPathname(pathname: string): SidebarTab {
  const normalizado = (pathname || "").toLowerCase().replace(/\/+$/, "") || "/";
  const match = APP_ROUTE_DEFINITIONS.find((def) => def.path === normalizado);
  return match ? match.tab : "relatorio";
}

export function canAccessTab(tab: SidebarTab, role?: UserRole | null): boolean {
  const def = APP_ROUTE_DEFINITIONS.find((d) => d.tab === tab);
  if (!def?.allowedRoles) return true;
  return Boolean(role && def.allowedRoles.includes(role));
}
