import { CategoriaRelatorio, TipoRelatorio } from "../types/report.types";

export interface ConcessionTheme {
  primary: string;
  secondary: string;
  accentGlow: string;
  badgeBg: string;
  textPrimary: string;
  borderLeft: string;
  lightBg: string;
  lightBorder: string;
  pastelBg: string;
  stripeColors: [string, string, string];
}

export function isPerformanceModeActive(): boolean {
  try {
    return localStorage.getItem("arpe_perf_mode") === "true";
  } catch {
    return false;
  }
}

export function getConcessionTheme(
  tipo: TipoRelatorio,
  categoria: CategoriaRelatorio = "Fiscalização",
  forceDynamic: boolean = false
): ConcessionTheme {
  // No Modo Desempenho, usa fundo cinza neutro, faixas discretas e azul escuro padrão dos botões
  if (!forceDynamic && isPerformanceModeActive()) {
    return {
      primary: "#071d36", // Azul escuro padrão dos botões
      secondary: "#0f2b4c", // Azul escuro secundário
      accentGlow: "#1e3a5f",
      badgeBg: "bg-[#071d36]",
      textPrimary: "text-[#071d36]",
      borderLeft: "border-l-[#071d36]",
      lightBg: "#f8fafc",
      lightBorder: "#cbd5e1",
      pastelBg: "#dde5ef",
      stripeColors: ["#e2e8f0", "#cbd5e1", "#071d36"],
    };
  }
  const isMonitoring = categoria === "Monitoramento";

  if (isMonitoring) {
    switch (tipo) {
      case "SOCICAM":
        return {
          primary: "#c95b2b", // Terracota suave
          secondary: "#d9822b",
          accentGlow: "#b86b24",
          badgeBg: "bg-[#c95b2b]",
          textPrimary: "text-[#c95b2b]",
          borderLeft: "border-l-[#c95b2b]",
          lightBg: "#fdf8f4",
          lightBorder: "#f1d7c4",
          pastelBg: "#efe0d3",
          stripeColors: ["#ecc3a5", "#df8c56", "#a84a20"],
        };
      case "CRC":
        return {
          primary: "#c43b5a", // Rose sóbrio
          secondary: "#d65a74",
          accentGlow: "#de6d84",
          badgeBg: "bg-[#c43b5a]",
          textPrimary: "text-[#c43b5a]",
          borderLeft: "border-l-[#c43b5a]",
          lightBg: "#fdf6f8",
          lightBorder: "#f2cfd7",
          pastelBg: "#f0dce2",
          stripeColors: ["#eab8c4", "#da6b85", "#9e2b46"],
        };
      case "CRA":
      default:
        return {
          primary: "#be3e3e", // Carmim moderado
          secondary: "#cf623a",
          accentGlow: "#d45368",
          badgeBg: "bg-[#be3e3e]",
          textPrimary: "text-[#be3e3e]",
          borderLeft: "border-l-[#be3e3e]",
          lightBg: "#fdf6f6",
          lightBorder: "#f0cccc",
          pastelBg: "#f0dcdc",
          stripeColors: ["#e8b5b5", "#d46666", "#9a2f2f"],
        };
    }
  }

  // Modo Fiscalização (Tons frios corporativos suavizados)
  switch (tipo) {
    case "CRC":
      return {
        primary: "#1882a6", // Ciano sóbrio
        secondary: "#2b9cb8",
        accentGlow: "#1c7aa3",
        badgeBg: "bg-[#1882a6]",
        textPrimary: "text-[#1882a6]",
        borderLeft: "border-l-[#1882a6]",
        lightBg: "#f4fafe",
        lightBorder: "#c5e4f2",
        pastelBg: "#d9ebf5",
        stripeColors: ["#9ed5e8", "#3aa2c4", "#156385"],
      };
    case "SOCICAM":
      return {
        primary: "#5b53b0", // Índigo / Púrpura suave
        secondary: "#7a6fd1",
        accentGlow: "#635bc2",
        badgeBg: "bg-[#5b53b0]",
        textPrimary: "text-[#5b53b0]",
        borderLeft: "border-l-[#5b53b0]",
        lightBg: "#f7f6fd",
        lightBorder: "#dcd9f5",
        pastelBg: "#e0dcf3",
        stripeColors: ["#c5bff0", "#7c72cf", "#453d91"],
      };
    case "CRA":
    default:
      return {
        primary: "#2e5eb8", // Azul corporativo moderado
        secondary: "#2b8ac4",
        accentGlow: "#5568c7",
        badgeBg: "bg-[#2e5eb8]",
        textPrimary: "text-[#2e5eb8]",
        borderLeft: "border-l-[#2e5eb8]",
        lightBg: "#f4f7fc",
        lightBorder: "#c7d7f0",
        pastelBg: "#dae4f4",
        stripeColors: ["#a8c3eb", "#4c7bd1", "#22468f"],
      };
  }
}
