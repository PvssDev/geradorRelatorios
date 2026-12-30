import React, { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Toaster } from "sonner";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import {
  APP_ROUTE_DEFINITIONS,
  ROUTES,
  canAccessTab,
  resolvePathFromTab,
  resolveTabFromPathname,
} from "./routes/routesConfig";
import { Sidebar, SidebarTab } from "./components/Sidebar";
import { SidebarToggleButton } from "./components/ui/SidebarToggleButton";
import { TopHeader } from "./components/TopHeader";
import { FiscalizacaoForm } from "./components/FiscalizacaoForm";
import { UploadPanel } from "./components/UploadPanel";
import { RegistroNcForm } from "./components/RegistroNcForm";
import { RecomendacaoGeralPanel } from "./components/RecomendacaoGeralPanel";
import { SummaryAndActionsPanel } from "./components/SummaryAndActionsPanel";
import {
  ContratosManagerModal,
  CustomNcModal,
  EditRecordsModal,
  PhotoGalleryModal,
  RelacionarFotoModal,
  StaffManagerModal,
} from "./components/Modals";
import { fetchBootstrapConfig } from "./services/api";
import { verificarStatusConexaoPasta } from "./services/localDirectoryStorage";
import { useReportStore } from "./store/useReportStore";
import { getConcessionTheme } from "./utils/concessionTheme";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useLockBodyScroll } from "./hooks/useLockBodyScroll";
import { useAuthStore } from "./store/useAuthStore";
import { LoginPage } from "./components/auth/LoginPage";
import { AdminView } from "./components/admin/AdminView";
import { GestionamentoView } from "./components/gestionamento/GestionamentoView";
import { VistoriasView } from "./components/vistorias/VistoriasView";
import { VistoriasFechadasView } from "./components/vistorias/VistoriasFechadasView";
import { PainelView } from "./components/painel/PainelView";
import { sendHeartbeatWebApi } from "./services/authApi";
import { useAutoBackupScheduler } from "./hooks/useAutoBackupScheduler";

const AppContent: React.FC = () => {
  const perfil = useAuthStore((s) => s.perfil);
  useAutoBackupScheduler(perfil?.usuario);

  // Heartbeat discreto de presença online (Web) a cada 60s enquanto a aba estiver visível
  useEffect(() => {
    if (!perfil) return;
    void sendHeartbeatWebApi();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void sendHeartbeatWebApi();
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [perfil]);

  const { hydrateBootstrapConfig, tipoRelatorio, categoriaRelatorio } =
    useReportStore();

  const activeWorkspace = useReportStore((state) => {
    const key = `${state.tipoRelatorio}_${state.categoriaRelatorio}` as const;
    return state.workspaces[key];
  });
  const hasFiscalizacao = Boolean(
    activeWorkspace?.fiscalizacoes?.length &&
      activeWorkspace.fiscalizacoes.some((f) => Boolean(f["ID da Fiscalização"]?.trim()))
  );
  const activeFiscId =
    activeWorkspace?.fiscalizacoes[activeWorkspace.activeFiscalizacaoIndex]?.["ID da Fiscalização"]?.trim() || "";
  const hasPhotos = Boolean(activeWorkspace?.photos?.length);
  const canOpenRegistro =
    categoriaRelatorio === "Monitoramento"
      ? hasPhotos &&
        Boolean(
          activeWorkspace?.oldPhotosToMatch?.length ||
            activeWorkspace?.documentoAnteriorFile
        )
      : hasPhotos;
  const hasRegistros = Boolean(
    activeWorkspace?.registrosNc?.some(
      (r) => !activeFiscId || (r["ID da Fiscalização"] || "").trim() === activeFiscId
    )
  );

  const [performanceMode, setPerformanceMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("arpe_perf_mode") === "true";
    } catch {
      return false;
    }
  });

  const theme = getConcessionTheme(tipoRelatorio, categoriaRelatorio);
  const craDefaultTheme = getConcessionTheme("CRA", "Fiscalização");
  const activeBgTheme = performanceMode ? craDefaultTheme : theme;

  // No desktop, alterna entre a barra estreita de ícones (false = 76px) e o card expandido (true = 288px)
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(false);
  // No mobile (< lg), controla o drawer flutuante
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [dense, setDense] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = resolveTabFromPathname(location.pathname);

  const [visitedTabs, setVisitedTabs] = useState<Set<SidebarTab>>(
    () => new Set<SidebarTab>([activeTab])
  );

  useEffect(() => {
    if (!canAccessTab(activeTab, perfil?.role)) {
      navigate(ROUTES.GERADOR, { replace: true });
      return;
    }
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
    const def = APP_ROUTE_DEFINITIONS.find((d) => d.tab === activeTab);
    document.title = def ? `${def.title} · Gerador ARPE` : "Gerador ARPE";
  }, [activeTab, perfil?.role, navigate]);

  const navigateTab = useCallback(
    (tab: SidebarTab) => {
      const target = resolvePathFromTab(tab);
      if (location.pathname !== target) {
        navigate(target);
      }
    },
    [location.pathname, navigate]
  );

  const handleTogglePerformanceMode = (val: boolean) => {
    setPerformanceMode(val);
    try {
      localStorage.setItem("arpe_perf_mode", String(val));
    } catch {}
    // Dispara evento customizado para que os componentes inscritos no tema atualizem instantaneamente
    window.dispatchEvent(new Event("storage"));
  };

  // Garante que o App re-renderize quando o modo mudar
  const [, setRerenderKey] = useState(0);
  useEffect(() => {
    document.documentElement.classList.toggle("perf-mode", performanceMode);
  }, [performanceMode]);

  useEffect(() => {
    const handleStorage = () => setRerenderKey((k) => k + 1);
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const [staffModalMode, setStaffModalMode] = useState<
    "responsaveis" | "coordenadores" | null
  >(null);
  const [contratosCallback, setContratosCallback] = useState<
    ((val: string) => void) | null
  >(null);
  const [showContratosModal, setShowContratosModal] = useState(false);

  const [customNcCallback, setCustomNcCallback] = useState<
    ((val: string) => void) | null
  >(null);
  const [showCustomNcModal, setShowCustomNcModal] = useState(false);

  const [showGalleryModal, setShowGalleryModal] = useState(false);

  const [relacionarPhotoName, setRelacionarPhotoName] = useState<
    string | undefined
  >(undefined);
  const [showRelacionarModal, setShowRelacionarModal] = useState(false);

  const [editModalTab, setEditModalTab] = useState<"fisc" | "nc">("nc");
  const [showEditModal, setShowEditModal] = useState(false);

  const hasAnyModalOpen = Boolean(
    staffModalMode ||
    showContratosModal ||
    showCustomNcModal ||
    showGalleryModal ||
    showRelacionarModal ||
    showEditModal
  );
  useLockBodyScroll(hasAnyModalOpen);

  useEffect(() => {
    fetchBootstrapConfig()
      .then((cfg) => {
        hydrateBootstrapConfig(cfg);
      })
      .catch(() => {
        // Mantém listas padrão da ARPE pré-carregadas silenciosamente
      });
  }, [hydrateBootstrapConfig]);

  // Busca automática da pasta rastreada do usuário (.arpe-tracker.json) ao logar
  useEffect(() => {
    if (!perfil?.usuario) return;
    verificarStatusConexaoPasta(perfil.usuario).then(({ conectado, nomePasta }) => {
      useReportStore.getState().setPastaLocalStatus(conectado, nomePasta);
    });
  }, [perfil?.usuario]);

  return (
    <div
      className={`relative min-h-screen ${performanceMode ? "perf-mode" : "transition-colors duration-300 ease-in-out"}`}
      style={{
        backgroundColor: activeBgTheme.pastelBg,
      }}
    >
      {/* Fundo Pastel Temático + Faixas Diagonais (estilo Login, da metade esquerda até ~80% da base direita) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-0 overflow-hidden ${performanceMode ? "" : "transition-colors duration-300 ease-in-out"}`}
        style={{
          backgroundColor: activeBgTheme.pastelBg,
        }}
      >
        {[
          { points: "0,495 800,1000 0,1300", color: activeBgTheme.stripeColors[0], z: 1, shadow: "drop-shadow(0px -2px 6px rgba(4, 14, 28, 0.07))" },
          { points: "0,585 800,1000 0,1300", color: activeBgTheme.stripeColors[1], z: 2, shadow: "drop-shadow(0px -2px 6px rgba(4, 14, 28, 0.08))" },
          { points: "0,675 800,1000 0,1300", color: activeBgTheme.stripeColors[2], z: 3, shadow: "drop-shadow(0px -2px 6px rgba(4, 14, 28, 0.09))" },
        ].map((stripe, idx) => (
          <svg
            key={idx}
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
            style={{
              zIndex: stripe.z,
              filter: performanceMode ? undefined : stripe.shadow,
            }}
          >
            <polygon
              points={stripe.points}
              fill={stripe.color}
              className={performanceMode ? undefined : "transition-[fill] duration-700 ease-in-out"}
            />
          </svg>
        ))}
      </div>

      {/* Sidebar Desktop Infinita (Topo, Base e Esquerda colados na tela): Alterna entre 76px e 288px com Animação Fluida */}
      <div
        className={`fixed inset-y-0 left-0 z-40 hidden lg:block transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarExpanded
            ? "w-72"
            : activeTab === "relatorio"
              ? "w-[92px]"
              : "w-[76px]"
        }`}
      >
        <Sidebar
          expanded={sidebarExpanded}
          onToggleExpand={() => setSidebarExpanded((prev) => !prev)}
          performanceMode={performanceMode}
          onTogglePerformanceMode={handleTogglePerformanceMode}
          activeTab={activeTab}
          onSelectTab={navigateTab}
        />
      </div>

      {/* Botão Desktop fixo bem próximo ao menu lateral */}
      <div
        className={`fixed top-[18px] z-40 hidden lg:block transition-[left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarExpanded
            ? "left-[298px]"
            : activeTab === "relatorio"
              ? "left-[102px]"
              : "left-[86px]"
        }`}
      >
        <SidebarToggleButton
          desktopFloating
          sidebarExpanded={sidebarExpanded}
          onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
        />
      </div>

      {/* Drawer Mobile Infinito com Animação Fluida de Slide */}
      <div
        className={`fixed inset-0 z-50 flex lg:hidden transition-opacity duration-300 ${
          mobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 bg-foreground/50 backdrop-blur-[2px] transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
        />
        <div
          className={`relative z-10 h-full transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <Sidebar
            expanded={true}
            onToggleExpand={() => setMobileMenuOpen(false)}
            onNavigate={() => setMobileMenuOpen(false)}
            performanceMode={performanceMode}
            onTogglePerformanceMode={handleTogglePerformanceMode}
            activeTab={activeTab}
            onSelectTab={navigateTab}
          />
        </div>
      </div>

      {/* Área Principal com Transição Fluida no Padding e Fundo Transparente para Atmosfera */}
      <main
        className={`relative z-10 min-h-screen bg-transparent transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarExpanded
            ? "lg:pl-72"
            : activeTab === "relatorio"
              ? "lg:pl-[92px]"
              : "lg:pl-[76px]"
        }`}
      >
        {visitedTabs.has("vistorias") && (
          <div className={activeTab === "vistorias" ? "block" : "hidden"}>
            <VistoriasView
              isActive={activeTab === "vistorias"}
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
              onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
              onOpenInGenerator={() => navigateTab("relatorio")}
            />
          </div>
        )}

        {visitedTabs.has("vistorias_fechadas") && (
          <div className={activeTab === "vistorias_fechadas" ? "block" : "hidden"}>
            <VistoriasFechadasView
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
              onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
            />
          </div>
        )}

        {visitedTabs.has("painel") && (
          <div className={activeTab === "painel" ? "block" : "hidden"}>
            <PainelView
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
              onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
            />
          </div>
        )}

        {visitedTabs.has("admin") && perfil?.role === "adm" && (
          <div className={activeTab === "admin" ? "block" : "hidden"}>
            <AdminView
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
              onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
            />
          </div>
        )}

        {visitedTabs.has("gestionamento") &&
          (perfil?.role === "coordenador" || perfil?.role === "adm") && (
            <div className={activeTab === "gestionamento" ? "block" : "hidden"}>
              <GestionamentoView
                sidebarExpanded={sidebarExpanded}
                onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
                onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
                onOpenResponsaveisModal={() => setStaffModalMode("responsaveis")}
                onOpenCoordenadoresModal={() => setStaffModalMode("coordenadores")}
                onOpenContratosModal={() => {
                  setContratosCallback(null);
                  setShowContratosModal(true);
                }}
              />
            </div>
          )}

        {visitedTabs.has("relatorio") && (
          <div className={activeTab === "relatorio" ? "block" : "hidden"}>
            <TopHeader
              sidebarExpanded={sidebarExpanded}
              onToggleDesktopMenu={() => setSidebarExpanded((prev) => !prev)}
              onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
              dense={dense}
              onToggleDense={setDense}
            />

            <div
              className={`mx-auto px-6 py-10 transition-all duration-300 ${
                dense
                  ? "max-w-[1480px] grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch"
                  : "max-w-5xl space-y-10"
              }`}
            >
          {/* 01 · Informações da Fiscalização / Monitoramento */}
          <div
            className={`animate-reveal ${
              dense && !hasFiscalizacao
                ? "xl:col-span-2 xl:max-w-3xl xl:mx-auto w-full"
                : "w-full min-w-0 h-full"
            }`}
          >
            <FiscalizacaoForm
              onOpenResponsaveisModal={() => setStaffModalMode("responsaveis")}
              onOpenCoordenadoresModal={() => setStaffModalMode("coordenadores")}
              onOpenContratosModal={(cb) => {
                setContratosCallback(() => cb || null);
                setShowContratosModal(true);
              }}
            />
          </div>

          {/* 02 · Fotos da Vistoria em Campo */}
          {hasFiscalizacao && (
            <div className="animate-reveal w-full min-w-0 h-full">
              <UploadPanel onOpenGalleryModal={() => setShowGalleryModal(true)} />
            </div>
          )}

          {/* 03 · Registro de Não Conformidade ou Ponto de Atenção */}
          {hasFiscalizacao && canOpenRegistro && (
            <div
              className={`animate-reveal w-full min-w-0 ${
                dense ? "xl:col-span-2" : ""
              }`}
            >
              <RegistroNcForm
                dense={dense}
                onOpenCustomNcModal={(cb) => {
                  setCustomNcCallback(() => cb);
                  setShowCustomNcModal(true);
                }}
                onOpenRelacionarModal={(photoName) => {
                  setRelacionarPhotoName(photoName);
                  setShowRelacionarModal(true);
                }}
                onOpenGalleryModal={() => setShowGalleryModal(true)}
                onOpenEditModal={(tab = "nc") => {
                  setEditModalTab(tab);
                  setShowEditModal(true);
                }}
              />
            </div>
          )}

          {/* 04 · Recomendação Geral (SOCICAM Monitoramento) */}
          {tipoRelatorio === "SOCICAM" &&
            categoriaRelatorio === "Monitoramento" &&
            hasFiscalizacao &&
            canOpenRegistro &&
            hasRegistros && (
              <div
                className={`animate-reveal w-full min-w-0 ${
                  dense ? "xl:col-span-2" : ""
                }`}
              >
                <RecomendacaoGeralPanel />
              </div>
            )}

          {/* 04 / 05 · Emissão e Exportação do Relatório */}
          {hasFiscalizacao && canOpenRegistro && hasRegistros && (
            <div
              className={`animate-reveal w-full min-w-0 ${
                dense ? "xl:col-span-2" : ""
              }`}
            >
              <SummaryAndActionsPanel
                stepNumber={
                  tipoRelatorio === "SOCICAM" &&
                  categoriaRelatorio === "Monitoramento"
                    ? 5
                    : 4
                }
                onOpenVistoriasTab={() => navigateTab("vistorias")}
                onOpenEditModal={(tab = "nc") => {
                  setEditModalTab(tab);
                  setShowEditModal(true);
                }}
              />
            </div>
          )}
            </div>
          </div>
        )}
      </main>

      {staffModalMode && (
        <StaffManagerModal
          mode={staffModalMode}
          onClose={() => setStaffModalMode(null)}
        />
      )}

      {showContratosModal && (
        <ContratosManagerModal
          onSelectContrato={contratosCallback || undefined}
          onClose={() => {
            setShowContratosModal(false);
            setContratosCallback(null);
          }}
        />
      )}

      {showCustomNcModal && (
        <CustomNcModal
          onSelectCallback={customNcCallback || undefined}
          onClose={() => {
            setShowCustomNcModal(false);
            setCustomNcCallback(null);
          }}
        />
      )}

      {showGalleryModal && (
        <PhotoGalleryModal onClose={() => setShowGalleryModal(false)} />
      )}

      {showRelacionarModal && (
        <RelacionarFotoModal
          initialPhotoName={relacionarPhotoName}
          onClose={() => {
            setShowRelacionarModal(false);
            setRelacionarPhotoName(undefined);
          }}
        />
      )}

      {showEditModal && (
        <EditRecordsModal
          initialTab={editModalTab}
          onClose={() => setShowEditModal(false)}
        />
      )}
    </div>
  );
};

export const App: React.FC = () => {
  const perfil = useAuthStore((s) => s.perfil);
  const checkingSession = useAuthStore((s) => s.checkingSession);
  const bootstrapSession = useAuthStore((s) => s.bootstrapSession);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  return (
    <ErrorBoundary>
      <Toaster position="top-right" richColors closeButton />
      <Routes>
        <Route
          path={ROUTES.LOGIN}
          element={
            checkingSession ? (
              <div className="min-h-screen w-full bg-[#eaf1f8]" aria-hidden="true" />
            ) : perfil ? (
              <Navigate to={ROUTES.GERADOR} replace />
            ) : (
              <LoginPage />
            )
          }
        />
        <Route path={ROUTES.ROOT} element={<Navigate to={ROUTES.GERADOR} replace />} />
        <Route
          element={
            <ProtectedRoute>
              <AppContent />
            </ProtectedRoute>
          }
        >
          {APP_ROUTE_DEFINITIONS.map((def) => (
            <Route key={def.path} path={def.path} element={null} />
          ))}
        </Route>
        <Route
          path="*"
          element={
            <Navigate to={perfil ? ROUTES.GERADOR : ROUTES.LOGIN} replace />
          }
        />
      </Routes>
    </ErrorBoundary>
  );
};

export default App;
