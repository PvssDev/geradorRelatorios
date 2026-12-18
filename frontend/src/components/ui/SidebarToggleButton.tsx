import React from "react";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { AppTooltip } from "./AppTooltip";

interface SidebarToggleButtonProps {
  sidebarExpanded?: boolean;
  onToggleDesktopMenu?: () => void;
  onToggleMobileMenu?: () => void;
  desktopFloating?: boolean;
}

export const SidebarToggleButton: React.FC<SidebarToggleButtonProps> = ({
  sidebarExpanded = false,
  onToggleDesktopMenu,
  onToggleMobileMenu,
  desktopFloating = false,
}) => {
  if (desktopFloating && onToggleDesktopMenu) {
    return (
      <AppTooltip
        content={
          sidebarExpanded ? "Recolher menu lateral" : "Abrir menu lateral"
        }
        speed="normal"
      >
        <button
          type="button"
          aria-label={
            sidebarExpanded ? "Recolher menu lateral" : "Abrir menu lateral"
          }
          aria-pressed={sidebarExpanded}
          onClick={onToggleDesktopMenu}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border-0 transition-all duration-200 active:scale-95 ${
            sidebarExpanded
              ? "bg-transparent text-[#071d36] shadow-none hover:bg-[#071d36]/10"
              : "bg-black text-white shadow-md hover:bg-neutral-900"
          }`}
        >
          {sidebarExpanded ? (
            <PanelLeftClose className="h-5 w-5" />
          ) : (
            <PanelLeftOpen className="h-5 w-5" />
          )}
        </button>
      </AppTooltip>
    );
  }

  if (!onToggleMobileMenu) return null;

  return (
    <button
      type="button"
      aria-label="Abrir menu"
      onClick={onToggleMobileMenu}
      className="lg:hidden grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-black text-white shadow-md transition-all hover:bg-neutral-900 active:scale-95"
    >
      <Menu className="h-5 w-5" />
    </button>
  );
};
