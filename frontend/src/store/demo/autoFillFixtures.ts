import {
  FiscalizacaoItem,
  RegistroNcItem,
  UploadedPhotoItem,
} from "../../types/report.types";
import { getStateKey } from "../domain/reportCodingRules";
import type { ReportStore } from "../types";
import demoCapaDataUrl from "../../assets/demo_capa.jpeg?inline";

function criarFotosTesteDaCapa(qtd: number): UploadedPhotoItem[] {
  const bstr = atob((demoCapaDataUrl.split(",")[1] || "").trim());
  const bytes = new Uint8Array(bstr.length);
  for (let i = 0; i < bstr.length; i++) bytes[i] = bstr.charCodeAt(i);
  const ts = Date.now();
  return Array.from({ length: qtd }, (_, i) => {
    const name = `foto_teste_${String(i + 1).padStart(2, "0")}.jpg`;
    const file = new File([bytes], name, { type: "image/jpeg" });
    return {
      id: `demo_photo_${ts}_${i + 1}`,
      name,
      file,
      previewUrl: URL.createObjectURL(file),
      uploadOrder: i + 1,
    };
  });
}

/**
 * Gera massa de dados de teste/demonstração para a modalidade ativa.
 */
export function buildAutoFillPatch(state: ReportStore) {
  const key = getStateKey(state.tipoRelatorio, state.categoriaRelatorio);
  const ws = state.workspaces[key];
  const tipoRel = state.tipoRelatorio;
  const isMon = state.categoriaRelatorio === "Monitoramento";

  const contrato = state.contratosPadrao[tipoRel];
  const respNomes =
    state.responsaveis.length > 0
      ? state.responsaveis.map((r) => r.nome).join(", ")
      : "=Pessoal Responsável=";
  const coordNome =
    state.coordenadores.length > 0 ? state.coordenadores[0].nome : "=Coordenador=";

  const todayBr = new Date().toLocaleDateString("pt-BR");
  const year = new Date().getFullYear();
  const idPadrao = `${isMon ? "MON" : "FISC"}-${tipoRel}-${year}-001`;
  const cidadePadrao =
    tipoRel === "CRA"
      ? "Cabo de Santo Agostinho / Ipojuca"
      : tipoRel === "CRC"
      ? "Cabo de Santo Agostinho (Reserva do Paiva)"
      : "Recife";
  const localReal =
    tipoRel === "CRA"
      ? "Rota do Atlântico"
      : tipoRel === "CRC"
      ? "Sistema Viário do Paiva"
      : state.locaisSocicam[5] || "TIP Recife";

  const nextFisc = [...ws.fiscalizacoes];
  let idVinculo = "";
  let terminalNc = localReal;

  if (nextFisc.length === 0 || !nextFisc[0]["ID da Fiscalização"].trim()) {
    idVinculo = idPadrao;
    const headerObj: FiscalizacaoItem = {
      "ID da Fiscalização": idVinculo,
      Data: todayBr,
      Hora: tipoRel === "CRA" ? "09:30" : "",
      Cidade: tipoRel === "CRA" ? cidadePadrao : "",
      Local: localReal,
      "Pessoal Responsável": respNomes,
      Coordenador: coordNome,
      Contrato: contrato,
      Período: todayBr,
      "Relatório Gerado": false,
    };
    if (nextFisc.length === 0) {
      nextFisc.push(headerObj);
    } else {
      nextFisc[0] = headerObj;
    }
  } else {
    const activeIdx = Math.max(
      0,
      Math.min(ws.activeFiscalizacaoIndex, nextFisc.length - 1)
    );
    idVinculo = nextFisc[activeIdx]["ID da Fiscalização"];
    terminalNc = nextFisc[activeIdx].Local || localReal;
  }

  const nextNcs: RegistroNcItem[] = [];
  let nextPhotos = ws.photos;
  const nextPhotosByFisc = { ...(ws.photosByFiscalizacao || {}) };

  if (isMon && ws.oldPhotosToMatch.length > 0) {
    ws.oldPhotosToMatch.forEach((item, idx) => {
      const fotoNova =
        ws.photos.length > 0 ? ws.photos[idx % ws.photos.length].name : "";
      const posLabel =
        tipoRel === "SOCICAM"
          ? "=INFORMAÇÃO SOCICAM="
          : tipoRel === "CRA"
          ? "=POSICIONAMENTO CRA="
          : "=POSICIONAMENTO CRC=";

      nextNcs.push({
        "ID da Fiscalização": idVinculo,
        "Nº": idx + 1,
        Terminal: terminalNc,
        Pista: item.pista || (tipoRel === "SOCICAM" ? "" : "=Pista="),
        Trecho: item.trecho || (tipoRel === "SOCICAM" ? "" : "=Trecho="),
        "Não Conformidade": item.id_nc || `=Identificação ${idx + 1}=`,
        "Ponto de Atenção": "",
        Foto: fotoNova,
        "Foto Anterior": item.old_photo_path || "",
        "Legenda Anterior": item.old_legend || "",
        "Legenda da Foto": "=legenda da foto atual=",
        Observações: item.constatacao || "=CONSTATAÇÃO=",
        Identificação: item.id_nc || `=Identificação ${idx + 1}=`,
        "Direção (faixa)": "",
        "Fundamento da infração": "",
        Determinação: posLabel,
        Situação: "Pendente",
        "Análise ARPE": "=ANÁLISE ARPE=",
        is_relacionado: false,
        grupo_relacao: `grp_auto_${idx + 1}`,
      });
    });
  } else {
    // Garante 5 fotos de teste reutilizando a foto da capa (ou mantém as já enviadas)
    if (nextPhotos.length < 5) {
      const geradas = criarFotosTesteDaCapa(5);
      const existentesNomes = new Set(nextPhotos.map((p) => p.name));
      const extras = geradas.filter((g) => !existentesNomes.has(g.name));
      nextPhotos = [...nextPhotos, ...extras].slice(0, Math.max(5, nextPhotos.length));
      nextPhotosByFisc[idVinculo] = nextPhotos;
    }

    const fotosParaCenarios = nextPhotos.slice(0, 5);
    const isSocicam = tipoRel === "SOCICAM";
    const isCra = tipoRel === "CRA";

    const cenarios: Array<{
      nc: string;
      direcao: string;
      isRelacionado: boolean;
      grupo: string;
      seqCod: string;
      obs: string;
    }> = [
      // 1) 1 foto sozinha com NC
      {
        nc: isSocicam ? "Extintores vencidos ou ausentes." : "FI",
        direcao: isCra ? "Direita" : "",
        isRelacionado: false,
        grupo: "grp_auto_isolada_1",
        seqCod: "001",
        obs: isSocicam
          ? "Extintores vencidos ou ausentes."
          : "FI (fissuras)",
      },
      // 2) 2 fotos relacionadas com direção igual e mesma NC
      {
        nc: isSocicam ? "Corrosão em estruturas metálicas." : "TTC",
        direcao: isCra ? "Direita" : "",
        isRelacionado: false,
        grupo: "grp_auto_rel_igual",
        seqCod: "002",
        obs: isSocicam
          ? "Corrosão em estruturas metálicas."
          : "TTC (trincas isoladas transversais curtas)",
      },
      {
        nc: isSocicam ? "Corrosão em estruturas metálicas." : "TTC",
        direcao: isCra ? "Direita" : "",
        isRelacionado: true,
        grupo: "grp_auto_rel_igual",
        seqCod: "002",
        obs: isSocicam
          ? "Corrosão em estruturas metálicas."
          : "TTC (trincas isoladas transversais curtas)",
      },
      // 3) 2 fotos relacionadas com direção diferente e NCs diferentes
      {
        nc: isSocicam ? "Telha estrutura com trinca ou quebrada." : "P",
        direcao: isCra ? "Direita" : "",
        isRelacionado: false,
        grupo: "grp_auto_rel_dif",
        seqCod: "003",
        obs: isSocicam
          ? "Telha estrutura com trinca ou quebrada."
          : "P (buracos decorrentes da desagregação do revestimento)",
      },
      {
        nc: isSocicam ? "Hidrantes externos ou internos sem pressão." : "D",
        direcao: isCra ? "Esquerda" : "",
        isRelacionado: true,
        grupo: "grp_auto_rel_dif",
        seqCod: "004",
        obs: isSocicam
          ? "Hidrantes externos ou internos sem pressão."
          : "D (desgaste acentuado na superfície do revestimento)",
      },
    ];

    cenarios.forEach((cen, idx) => {
      const photo = fotosParaCenarios[idx];
      const codPadrao = isCra
        ? `CRA.ST601.2794-2834/${year}.${cen.seqCod}`
        : tipoRel === "CRC"
        ? `CRC.SH015.0646+0648/${year}.${cen.seqCod}`
        : `SOCICAM/${year}.${cen.seqCod}`;

      nextNcs.push({
        "ID da Fiscalização": idVinculo,
        "Nº": idx + 1,
        Terminal: terminalNc,
        Pista: isCra ? "Sul" : "",
        Trecho: isCra ? "KM 29,08 - 29,14" : "",
        "Não Conformidade": cen.nc,
        "Ponto de Atenção": "",
        Foto: photo?.name || "",
        "Foto Anterior": "",
        "Legenda Anterior": "",
        "Legenda da Foto": isMon ? "=legenda da foto atual=" : undefined,
        Observações: cen.obs,
        Identificação: codPadrao,
        "Direção (faixa)": cen.direcao,
        "Fundamento da infração": `Enquadramento contratual (${contrato})`,
        Determinação: isMon
          ? isSocicam
            ? "=INFORMAÇÃO SOCICAM="
            : `=POSICIONAMENTO ${tipoRel}=`
          : "Promover o saneamento da irregularidade no prazo regulamentar.",
        Situação: "Pendente",
        "Análise ARPE": isMon ? "=ANÁLISE ARPE=" : "",
        is_relacionado: cen.isRelacionado,
        grupo_relacao: cen.grupo,
      });
    });
  }

  return {
    workspaces: {
      ...state.workspaces,
      [key]: {
        ...ws,
        fiscalizacoes: nextFisc,
        photos: nextPhotos,
        photosByFiscalizacao: nextPhotosByFisc,
        registrosNc: nextNcs,
        relatoriosGerados: [],
      },
    },
  };
}

