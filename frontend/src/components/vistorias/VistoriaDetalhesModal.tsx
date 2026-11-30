import React from "react";
import {
  AlertTriangle,
  Calendar,
  Camera,
  FileText,
  MapPin,
  ShieldAlert,
  User,
} from "lucide-react";
import { ThemedModalShell } from "../modals/ThemedModalShell";
import { getConcessionTheme } from "../../utils/concessionTheme";
import { formatarDataHoraPt } from "../admin/adminFormatters";
import { FiscalizacaoItem, RegistroNcItem } from "../../types/report.types";
import { VistoriaUnificadaItem } from "./vistoriaTypes";

interface VistoriaDetalhesModalProps {
  item: VistoriaUnificadaItem;
  cabecalhoDetalhe?: FiscalizacaoItem | null;
  registrosDetalhe?: RegistroNcItem[];
  onClose: () => void;
}

export const VistoriaDetalhesModal: React.FC<VistoriaDetalhesModalProps> = ({
  item,
  cabecalhoDetalhe,
  registrosDetalhe,
  onClose,
}) => {
  const theme = getConcessionTheme(item.concessao, item.modalidade);
  const cab =
    cabecalhoDetalhe ||
    item.rawNuvem?.payload_json?.cabecalho ||
    item.rawNuvem?.payload_json?.fiscalizacoes?.[0];

  const registros: RegistroNcItem[] =
    registrosDetalhe ||
    item.rawNuvem?.payload_json?.registros_nc ||
    [];

  return (
    <ThemedModalShell
      icon={<FileText className="h-4 w-4 text-white" />}
      title={`Vistoria · ${item.idFiscalizacao}`}
      subtitle={`${item.concessao} · ${item.modalidade} · ${
        item.origemTipo === "local" ? "Armazenamento Local" : "Nuvem"
      }`}
      maxWidthClass="max-w-2xl"
      accentColor={theme.primary}
      onClose={onClose}
    >
      <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-5 text-xs">
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-[#f8fbff] p-4 sm:grid-cols-2">
          <div className="flex items-start gap-2">
            <User className="mt-0.5 h-4 w-4 shrink-0 text-navy" />
            <div>
              <div className="text-[10px] font-bold uppercase text-muted-foreground">
                Autor / Responsável
              </div>
              <div className="font-bold text-foreground">
                {item.autorNome} (@{item.autorUsuario})
              </div>
              {cab?.["Responsável Técnico"] && (
                <div className="text-[11px] text-muted-foreground">
                  Técnico: {cab["Responsável Técnico"]}
                </div>
              )}
              {cab?.Coordenador && (
                <div className="text-[11px] text-muted-foreground">
                  Coord.: {cab.Coordenador}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-navy" />
            <div>
              <div className="text-[10px] font-bold uppercase text-muted-foreground">
                Data & Horário
              </div>
              <div className="font-semibold text-foreground">
                {cab?.["Data da Fiscalização"] || item.dataVistoria || "—"}
                {cab?.["Hora da Fiscalização"]
                  ? ` às ${cab["Hora da Fiscalização"]}`
                  : ""}
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">
                Atualizada: {formatarDataHoraPt(item.atualizadoEm)}
              </div>
            </div>
          </div>

          {(item.localOuTrecho || cab?.Cidade || cab?.Contrato) && (
            <div className="flex items-start gap-2 sm:col-span-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-navy" />
              <div>
                <div className="text-[10px] font-bold uppercase text-muted-foreground">
                  Localidade / Trecho / Contrato
                </div>
                <div className="font-semibold text-foreground">
                  {[cab?.Cidade, cab?.Local, cab?.Trecho]
                    .filter(Boolean)
                    .join(" · ") || item.localOuTrecho}
                </div>
                {cab?.Contrato && (
                  <div className="text-[11px] text-muted-foreground">
                    Contrato: {cab.Contrato}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-border bg-white p-3 text-center">
            <Camera className="mx-auto h-4 w-4 text-accent" />
            <div className="mt-1 text-lg font-extrabold text-navy">
              {item.totalFotos}
            </div>
            <div className="text-[10px] font-bold uppercase text-muted-foreground">
              Fotos
            </div>
          </div>

          <div className="rounded-2xl border border-nc/25 bg-nc-soft p-3 text-center">
            <ShieldAlert className="mx-auto h-4 w-4 text-nc" />
            <div className="mt-1 text-lg font-extrabold text-nc">
              {item.totalNcs}
            </div>
            <div className="text-[10px] font-bold uppercase text-nc/80">
              Não Conformidades
            </div>
          </div>

          <div className="rounded-2xl border border-pa/25 bg-pa-soft p-3 text-center">
            <AlertTriangle className="mx-auto h-4 w-4 text-pa" />
            <div className="mt-1 text-lg font-extrabold text-pa">
              {item.totalPas}
            </div>
            <div className="text-[10px] font-bold uppercase text-pa/80">
              Pontos de Atenção
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Ocorrências Registradas ({registros.length})
          </h4>
          {registros.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-4 text-center text-muted-foreground">
              Nenhuma ocorrência detalhada disponível na visualização rápida.
            </div>
          ) : (
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {registros.map((r, idx) => {
                const isNc = Boolean((r["Não Conformidade"] || "").trim());
                return (
                  <div
                    key={`${r["Nº"] || idx}-${idx}`}
                    className="rounded-2xl border border-border bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isNc ? "bg-nc-soft text-nc" : "bg-pa-soft text-pa"
                        }`}
                      >
                        {isNc ? "Não Conformidade" : "Ponto de Atenção"} · Nº{" "}
                        {r["Nº"] || idx + 1}
                      </span>
                      {r.Foto && (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          Foto: {r.Foto}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 font-semibold text-foreground">
                      {r["Não Conformidade"] || r["Ponto de Atenção"] || "—"}
                    </p>
                    {r.Observações && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {r.Observações}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ThemedModalShell>
  );
};
