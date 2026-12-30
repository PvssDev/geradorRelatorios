import {
  FiscalizacaoItem,
  MonitoramentoAnteriorItem,
  MonitoramentoAnteriorMeta,
  RegistroNcItem,
  UploadedPhotoItem,
} from "../types/report.types";
import { InspectionSessionSnapshot } from "../store/types";
import { VistoriaNuvemItem } from "../services/vistoriasCloudApi";

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function extrairSiglasDeRegistro(r: RegistroNcItem): string[] {
  const raw = [
    r.Codificação || "",
    r["Não Conformidade"] || "",
    r["Ponto de Atenção"] || "",
  ]
    .join(" ")
    .trim();
  if (!raw) return [];
  const tokens = raw
    .split(/[\s,;()\-/]+/)
    .map((t) => t.trim().toUpperCase())
    .filter((t) => /^[A-Z]{1,4}\d{0,2}$/.test(t));
  return Array.from(new Set(tokens));
}

export async function converterVistoriaFechadaParaMonitoramento(dados: {
  vistoria: VistoriaNuvemItem;
  cabecalho: FiscalizacaoItem;
  snapshot: InspectionSessionSnapshot;
}): Promise<{
  items: MonitoramentoAnteriorItem[];
  meta: MonitoramentoAnteriorMeta;
}> {
  const { vistoria, snapshot } = dados;
  const photoByName = new Map<string, UploadedPhotoItem>();
  for (const p of snapshot.photos || []) {
    photoByName.set(p.name.trim().toLowerCase(), p);
  }

  const b64Cache = new Map<string, string>();
  const getB64 = async (fotoName: string): Promise<string> => {
    const key = fotoName.trim().toLowerCase();
    if (!key) return "";
    if (b64Cache.has(key)) return b64Cache.get(key) || "";
    const photo = photoByName.get(key);
    if (!photo) return "";
    const dataUrl = await fileToDataUrl(photo.file);
    b64Cache.set(key, dataUrl);
    return dataUrl;
  };

  const registrosPrincipais = (snapshot.registrosNc || []).filter(
    (r) => !r.is_relacionado
  );

  const items: MonitoramentoAnteriorItem[] = [];
  for (let i = 0; i < registrosPrincipais.length; i++) {
    const r = registrosPrincipais[i];
    const fotoName = String(r.Foto || "").trim();
    const b64 = await getB64(fotoName);
    const idNc =
      String(r.Identificação || r.Codificação || "").trim() ||
      `Item ${String(r["Nº"] || i + 1).padStart(2, "0")}`;
    const constatacao =
      String(r.Observações || r["Não Conformidade"] || r["Ponto de Atenção"] || "").trim();
    items.push({
      id_nc: idNc,
      constatacao,
      pista: String(r.Pista || "").trim(),
      trecho: String(r.Trecho || "").trim(),
      old_legend: String(r["Legenda da Foto"] || r.Observações || "").trim(),
      old_photo_path: fotoName,
      old_photo_b64: b64,
      display_label: String(r.Codificação || r.Identificação || fotoName || idNc).trim(),
      nao_conformidade: String(r["Não Conformidade"] || "").trim(),
      ponto_atencao: String(r["Ponto de Atenção"] || "").trim(),
      siglas: extrairSiglasDeRegistro(r),
    });
  }

  // Caso a vistoria tenha fotos sem registro vinculado, inclui para não perder mídia na comparação
  if (items.length === 0 && (snapshot.photos || []).length > 0) {
    for (let i = 0; i < snapshot.photos.length; i++) {
      const p = snapshot.photos[i];
      const b64 = await getB64(p.name);
      const base = p.name.replace(/\.[^.]+$/, "").trim() || `Foto ${i + 1}`;
      items.push({
        id_nc: base,
        constatacao: "",
        pista: "",
        trecho: "",
        old_legend: base,
        old_photo_path: p.name,
        old_photo_b64: b64,
        display_label: base,
      });
    }
  }

  const fech = vistoria.payload_json?.fechamento;
  const isFisc = vistoria.modalidade === "Fiscalização";
  const nPrev = isFisc ? 0 : Number(fech?.ciclo || 1);
  const origem =
    fech?.fiscalizacao_origem ||
    (fech?.ano && fech?.numero_seq ? `${fech.ano}-${fech.numero_seq}` : "");

  const meta: MonitoramentoAnteriorMeta = {
    tipo_documento: vistoria.modalidade,
    is_fiscalizacao: isFisc,
    N_prev: nPrev,
    N_curr: nPrev + 1,
    vistoria_fechada_origem_id: vistoria.id,
    vistoria_fechada_nome: vistoria.id_fiscalizacao,
    fiscalizacao_origem: origem,
    total_registros_encontrados: registrosPrincipais.length,
    total_pendencias_extraidas: items.length,
    total_fotos_extraidas: items.filter((it) => Boolean(it.old_photo_b64)).length,
  };

  return { items, meta };
}
