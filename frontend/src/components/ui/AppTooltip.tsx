import React from "react";
import { Tooltip } from "@heroui/react";

export type AppTooltipSpeed = "fast" | "normal";

interface AppTooltipProps {
  content?: React.ReactNode;
  speed?: AppTooltipSpeed;
  placement?: "top" | "bottom" | "left" | "right";
  children: React.ReactElement;
}

const SPEED_CONFIG: Record<AppTooltipSpeed, { delay: number; closeDelay: number }> = {
  fast: { delay: 110, closeDelay: 50 },
  normal: { delay: 420, closeDelay: 80 },
};

/**
 * Tooltip discreto e padronizado do sistema:
 * - "fast" (110ms) para NCs/PAs no gerador e cards.
 * - "normal" (420ms) para botões de ação e ícones auxiliares.
 */
export const AppTooltip: React.FC<AppTooltipProps> = ({
  content,
  speed = "normal",
  placement = "top",
  children,
}) => {
  if (!content) {
    return children;
  }

  const timing = SPEED_CONFIG[speed];

  return (
    <Tooltip
      content={content}
      delay={timing.delay}
      closeDelay={timing.closeDelay}
      placement={placement}
      offset={6}
      classNames={{
        content:
          "rounded-lg bg-[#0f172a]/95 px-2.5 py-1 text-[11px] font-medium text-white shadow-md backdrop-blur-sm border border-white/10 max-w-[260px]",
      }}
    >
      {children}
    </Tooltip>
  );
};
