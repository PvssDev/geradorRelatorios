import React from "react";
import { Skeleton } from "@heroui/react";
import { GENERATOR_CARD_CLS } from "../admin/adminFormatters";

interface VistoriaCardSkeletonProps {
  count?: number;
}

export const VistoriaCardSkeleton: React.FC<VistoriaCardSkeletonProps> = ({
  count = 3,
}) => {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Carregando vistorias">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`relative overflow-hidden rounded-2xl p-4 pl-5 ${GENERATOR_CARD_CLS}`}
        >
          <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-slate-200/80" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-36 rounded-md" />
                <Skeleton className="h-4 w-16 rounded-full" />
              </div>
              <Skeleton className="h-3 w-48 rounded-md" />
            </div>

            <div className="flex shrink-0 flex-col items-end gap-2">
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-5 w-10 rounded-full" />
                <Skeleton className="h-5 w-10 rounded-full" />
                <Skeleton className="h-5 w-10 rounded-full" />
              </div>
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-7 w-7 rounded-lg" />
                <Skeleton className="h-7 w-7 rounded-lg" />
                <Skeleton className="h-7 w-7 rounded-lg" />
                <Skeleton className="h-7 w-7 rounded-lg" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
