import type {
  MonitoramentoAnteriorItem,
  RegistroNcItem,
  UploadedPhotoItem,
} from "../types/report.types";

const norm = (v: unknown): string => String(v ?? "").trim().toLowerCase();

/** Converte a foto antiga (base64 extraída do documento anterior) em src utilizável. */
export function obterSrcFotoAnterior(
  item: MonitoramentoAnteriorItem | null | undefined
): string | null {
  if (!item?.old_photo_b64) return null;
  return item.old_photo_b64.startsWith("data:")
    ? item.old_photo_b64
    : `data:image/jpeg;base64,${item.old_photo_b64}`;
}

/** Localiza o item do documento anterior vinculado ao registro (por caminho da foto, depois por ID da NC). */
export function encontrarItemAnterior(
  reg: Pick<RegistroNcItem, "Foto Anterior" | "Identificação">,
  oldItems: MonitoramentoAnteriorItem[]
): MonitoramentoAnteriorItem | null {
  const path = String(reg["Foto Anterior"] ?? "").trim();
  if (path) {
    const byPath = oldItems.find((o) => o.old_photo_path === path);
    if (byPath) return byPath;
  }
  const ident = String(reg.Identificação ?? "").trim();
  if (!ident) return null;
  return oldItems.find((o) => o.id_nc === ident) ?? null;
}

/** Nomes (minúsculos) das fotos novas já usadas por outros registros. */
export function fotosNovasEmUso(
  registros: RegistroNcItem[],
  ignorar?: RegistroNcItem
): Set<string> {
  const set = new Set<string>();
  for (const r of registros) {
    if (ignorar && r === ignorar) continue;
    const n = norm(r.Foto);
    if (n) set.add(n);
  }
  return set;
}

/** Chaves (path ou id_nc) das fotos antigas já usadas por outros registros. */
export function fotosAntigasEmUso(
  registros: RegistroNcItem[],
  oldItems: MonitoramentoAnteriorItem[],
  ignorar?: RegistroNcItem
): Set<string> {
  const set = new Set<string>();
  for (const r of registros) {
    if (ignorar && r === ignorar) continue;
    if (r.is_relacionado) continue;
    const item = encontrarItemAnterior(r, oldItems);
    if (item) set.add(item.old_photo_path || item.id_nc);
  }
  return set;
}

export function chaveItemAnterior(item: MonitoramentoAnteriorItem): string {
  return item.old_photo_path || item.id_nc;
}

export function encontrarFotoNova(
  nome: string,
  fotos: UploadedPhotoItem[]
): UploadedPhotoItem | undefined {
  const n = norm(nome);
  return n ? fotos.find((f) => norm(f.name) === n) : undefined;
}
