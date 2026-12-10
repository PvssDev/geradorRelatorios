// Gerado a partir de ref/Análise_NC_Padrão_CTR_AF_PS_19nov26.xlsx (aba NCP)
export interface SocicamNcPadraoItem {
  readonly texto: string;
  readonly subgrupoOriginal: string;
  readonly referencia: string;
  readonly criticidade: string;
  readonly prazoDias: string;
}

export interface SocicamSubgrupoNcs {
  readonly subgrupo: string;
  readonly ncs: readonly SocicamNcPadraoItem[];
}

export const SOCICAM_SUBGRUPOS_NCS: readonly SocicamSubgrupoNcs[] = [
  {
    "subgrupo": "1.1 Rede Contra Incêndio",
    "ncs": [
      {
        "texto": "Ausência de Auto de Vistoria do Corpo de Bombeiros (AVCB) válido.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.11",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Hidrantes externos ou internos sem pressão.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.10",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Hidrante com mangueira danificada, incompleta ou sem esguicho.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.11",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Extintores vencidos ou ausentes.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.11",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Extintores com tipo inadequado para o risco.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.11.2",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Instalação de extintores de incêndio em desacordo com as normas da ABNT.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.B.4.6.2",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Sistema de alarme contra incêndio (sonoro/visual) com falhas.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.11.1",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Ausência de detectores de fumaça em áreas críticas.",
        "subgrupoOriginal": "1.1 Rede Contra Incêndio",
        "referencia": "1.A.11",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "2.1 Coberturas e teto",
    "ncs": [
      {
        "texto": "Corrosão em estruturas metálicas.",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.A.1.1",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Telha estrutura com trinca ou quebrada.",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.A.1",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Cobertura com desgaste (buracos, fissuras, etc).",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.A.1",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Cobertura com peças soltas ou risco de desprendimento.",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.A.1",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Infiltrações no teto.",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.B.1.1",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Rachaduras ou trincas no teto.",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.B.1.1",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Pintura desgastada no teto (interior dos edfícios)",
        "subgrupoOriginal": "2.1 Coberturas e teto",
        "referencia": "1.B.1.2",
        "criticidade": "Leve",
        "prazoDias": "60-90"
      }
    ]
  },
  {
    "subgrupo": "3.4 Sistema de controle e informações ao usuário",
    "ncs": [
      {
        "texto": "Placas de informação ao usuário desatualizadas (ilegível, desgastada).",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Painéis eletrônicos quebrados ou com falhas.",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Informações de horários de ônibus ausentes ou inconsistentes.",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Numeração de plataformas apagada, confusa ou ausente.",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5.2",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Sinalização horizontal e vertical insuficiente ou inexistente.",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Acúmulo de veículos impedindo circulação.",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Falta de controle de acesso a plataformas.",
        "subgrupoOriginal": "3.4 Sistema de controle e informações ao usuário",
        "referencia": "1.B.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "4.2 Instalações elétricas normal e de emergência",
    "ncs": [
      {
        "texto": "Iluminação de emergência insuficiente ou inoperante.",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Painéis elétricos sem proteção ou com fiação exposta.",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Painéis elétricos abertos ou sem identificação.",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Fiação exposta, improvisada ou danificada.",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Iluminação insuficiente nas plataformas, salas de embarque e acessos.",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Luminárias inoperantes em áreas críticas (banheiro, rampa, escada).",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Falta de iluminação de emergência em locais obrigatórios.",
        "subgrupoOriginal": "4.2 Instalações elétricas normal e de emergência",
        "referencia": "1.B.4.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      }
    ]
  },
  {
    "subgrupo": "3.2 Acessos e Circulação (área externa)",
    "ncs": [
      {
        "texto": "Desníveis (meio-fio) com pintura desgastada ou sem sinalização.",
        "subgrupoOriginal": "3.2 Acessos e Circulação (área externa)",
        "referencia": "1.A.5",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Ausência de faixa de pedestre, lombadas ou sinalização.",
        "subgrupoOriginal": "3.2 Acessos e Circulação (área externa)",
        "referencia": "1.A.5.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Estacionamento sem marcação ou fora do padrão.",
        "subgrupoOriginal": "3.2 Acessos e Circulação (área externa)",
        "referencia": "1.A.5",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Rampas fora da inclinação normativa (NBR 9050).",
        "subgrupoOriginal": "3.2 Acessos e Circulação (área externa)",
        "referencia": "1.A.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Falta de manutenção (ou ausência) de sinalização tátil (NBR 9050) e visual.",
        "subgrupoOriginal": "3.2 Acessos e Circulação (área externa)",
        "referencia": "1.A.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Falta de vagas reservadas para PCD ou vaga sem dimensão regulamentar no estacionamento (NBR 9050).",
        "subgrupoOriginal": "3.2 Acessos e Circulação (área externa)",
        "referencia": "1.A.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
    "ncs": [
      {
        "texto": "Falta de áudio/vídeo nos painéis de informação.",
        "subgrupoOriginal": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
        "referencia": "1.B.4.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Painéis de informação inoperantes.",
        "subgrupoOriginal": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
        "referencia": "1.B.4.4",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Áreas criticas sem cobertura de câmeras de vigilância.",
        "subgrupoOriginal": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
        "referencia": "1.B.4.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Monitoramento por CFTV insuficiente (Câmeras com ângulo ruim, inoperantes ou sem gravação).",
        "subgrupoOriginal": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
        "referencia": "1.B.4.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Roteadores expostos ou sem proteção.",
        "subgrupoOriginal": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
        "referencia": "1.B.4.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Sistema de som inoperante ou inaudível.",
        "subgrupoOriginal": "4.4 Comunicação, planta telefônica, monitoração e CFTV",
        "referencia": "1.B.4.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "3.1 Instalações sanitárias",
    "ncs": [
      {
        "texto": "Sanitários danificados ou sem manutenção",
        "subgrupoOriginal": "3.1 Instalações sanitárias",
        "referencia": "1.B.4.1",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Sanitários sujos ou sem abastecimento de água.",
        "subgrupoOriginal": "3.1 Instalações sanitárias",
        "referencia": "1.B.4.1",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Banheiro acessível fora das normas da ABNT 9040 (sem barras, espaço de giro insuficiente ou louças inadequadas).",
        "subgrupoOriginal": "3.1 Instalações sanitárias",
        "referencia": "1.B.4.1",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Sanitários sujos ou sem materiais (sabonete, papel, etc.).",
        "subgrupoOriginal": "3.1 Instalações sanitárias",
        "referencia": "1.B.4.1.3",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Espelho Oxidado",
        "subgrupoOriginal": "3.1 Instalações sanitárias",
        "referencia": "1.B.4.1.3",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "2.2 Fachadas e Muros",
    "ncs": [
      {
        "texto": "Fachada ou muro com revestimento ou pintura desgastados",
        "subgrupoOriginal": "2.2 Fachadas e Muros",
        "referencia": "1.A.2",
        "criticidade": "Moderada",
        "prazoDias": "60-90"
      },
      {
        "texto": "Vidraça de Fachada suja, quebrada ou ausente",
        "subgrupoOriginal": "2.2 Fachadas e Muros",
        "referencia": "1.A.2",
        "criticidade": "Leve",
        "prazoDias": "60-90"
      },
      {
        "texto": "Infiltrações nas colunas ou revestimentos (fachada).",
        "subgrupoOriginal": "2.2 Fachadas e Muros",
        "referencia": "1.A.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Pintura desgastada de muros (interior dos edfícios)",
        "subgrupoOriginal": "2.2 Fachadas e Muros",
        "referencia": "1.B.2.2",
        "criticidade": "Leve",
        "prazoDias": "60-90"
      }
    ]
  },
  {
    "subgrupo": "2.3 Pavimento/Piso",
    "ncs": [
      {
        "texto": "Desgaste ou má conservação de pisos.",
        "subgrupoOriginal": "2.3 Pavimento/Piso",
        "referencia": "1.B.3",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Pavimento com buracos ou irregularidades.",
        "subgrupoOriginal": "2.3 Pavimento/Piso",
        "referencia": "1.A.3.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Desgaste do pavimento e/ou afundamentos e/ou pavimento desagregando",
        "subgrupoOriginal": "2.3 Pavimento/Piso",
        "referencia": "1.A.3.2",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Piso/pavimento da plataforma com trincas e fissuras.",
        "subgrupoOriginal": "2.3 Pavimento/Piso",
        "referencia": "1.A.3",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "2.10 Coleta de Resíduos",
    "ncs": [
      {
        "texto": "Presença de entulho ou resto de obra",
        "subgrupoOriginal": "2.10 Coleta de Resíduos",
        "referencia": "1.A.13",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Acúmulo de lixo ou ausência de coleta regular.",
        "subgrupoOriginal": "2.10 Coleta de Resíduos",
        "referencia": "1.A.13.1",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Abrigo de resíduos inadequado, sem piso ou tampa.",
        "subgrupoOriginal": "2.10 Coleta de Resíduos",
        "referencia": "1.A.13.1",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "2.5 Revestimento",
    "ncs": [
      {
        "texto": "Deslocamento de revestimentos.",
        "subgrupoOriginal": "2.5 Revestimento",
        "referencia": "1.B.2.4",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Desgaste do Revestimento. (Pilares, Vigas, Paredes, etc.)",
        "subgrupoOriginal": "2.5 Revestimento",
        "referencia": "1.B.2.4",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Revestimento deteriorado com ferragem com exposta.",
        "subgrupoOriginal": "2.5 Revestimento",
        "referencia": "1.B.2.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "2.6 Acessos e circulação interna",
    "ncs": [
      {
        "texto": "Oxidação dos corrimãos e gradis",
        "subgrupoOriginal": "2.6 Acessos e circulação interna",
        "referencia": "1.B.2.4",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Vidraças precisando de limpeza",
        "subgrupoOriginal": "2.6 Acessos e circulação interna",
        "referencia": "1.B.2.5",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Portas, janelas e/ou grades internas danificadas.",
        "subgrupoOriginal": "2.6 Acessos e circulação interna",
        "referencia": "1.B.2.5",
        "criticidade": "Leve",
        "prazoDias": "60-90"
      }
    ]
  },
  {
    "subgrupo": "4.3 Instalações Sanitárias Exteriores (Esgoto)",
    "ncs": [
      {
        "texto": "Falta de manutenção da rede de esgoto.",
        "subgrupoOriginal": "4.3 Instalações Sanitárias Exteriores (Esgoto)",
        "referencia": "1.A.8.2",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Mau cheiro em instalações sanitárias.",
        "subgrupoOriginal": "4.3 Instalações Sanitárias Exteriores (Esgoto)",
        "referencia": "1.A.8.2",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Descarga irregular de esgoto ou efluentes.",
        "subgrupoOriginal": "4.3 Instalações Sanitárias Exteriores (Esgoto)",
        "referencia": "1.A.8.2",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      }
    ]
  },
  {
    "subgrupo": "6.1 Gestão do Terminal Concedido",
    "ncs": [
      {
        "texto": "Ausência de responsávelou encarregado da Concessionária no Terminal.",
        "subgrupoOriginal": "6.1 Gestão do Terminal Concedido",
        "referencia": "Anexo VI",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Falta de registro de manutenção preventiva no Terminal.",
        "subgrupoOriginal": "6.1 Gestão do Terminal Concedido",
        "referencia": "Anexo VI",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Indicadores operacionais não monitorados pela Concessionária.",
        "subgrupoOriginal": "6.1 Gestão do Terminal Concedido",
        "referencia": "Anexo VI",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "1.2 Sistema de controle e informações ao usuário",
    "ncs": [
      {
        "texto": "Sinalização de rotas de fuga inadequada ou ausente.",
        "subgrupoOriginal": "1.2 Sistema de controle e informações ao usuário",
        "referencia": "1.B.4.6",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Sinalização de segurança não atende aos padrões da ABNT (NBR 13434).",
        "subgrupoOriginal": "1.2 Sistema de controle e informações ao usuário",
        "referencia": "1.B.4.6",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      }
    ]
  },
  {
    "subgrupo": "2.4 Manutenção de jardins",
    "ncs": [
      {
        "texto": "Presença de pragas (baratas, pombos, roedores).",
        "subgrupoOriginal": "2.4 Manutenção de jardins",
        "referencia": "1.A.4.6",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Áreas externas com vegetação mato alto.",
        "subgrupoOriginal": "2.4 Manutenção de jardins",
        "referencia": "1.A.4.1",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "2.9 Águas chuva e de superfície",
    "ncs": [
      {
        "texto": "Poças de água acumulada.",
        "subgrupoOriginal": "2.9 Águas chuva e de superfície",
        "referencia": "1.A.12",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Bueiros (canaletas, câmaras, valetas, etc.) obstruídos.",
        "subgrupoOriginal": "2.9 Águas chuva e de superfície",
        "referencia": "1.A.12",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      }
    ]
  },
  {
    "subgrupo": "3.3 Instalação de climatização/exaustores",
    "ncs": [
      {
        "texto": "Salas de espera sem climatização ou ventilação inadequada.",
        "subgrupoOriginal": "3.3 Instalação de climatização/exaustores",
        "referencia": "1.B.4.3",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Ar-condicionado com filtro sem manutenção.",
        "subgrupoOriginal": "3.3 Instalação de climatização/exaustores",
        "referencia": "1.B.4.3",
        "criticidade": "Leve",
        "prazoDias": "60-90"
      }
    ]
  },
  {
    "subgrupo": "Outros",
    "ncs": [
      {
        "texto": "Ausência de laudo para sistema de proteção contra descargas elétricas (SPDA)",
        "subgrupoOriginal": "1.1 Instalações Elétricas Exteriores",
        "referencia": "1.A.9",
        "criticidade": "Crítico",
        "prazoDias": "0-3"
      },
      {
        "texto": "Iluminação externa deficitária.",
        "subgrupoOriginal": "2.6 Iluminação Exterior",
        "referencia": "1.A.6",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Mobiliário danificado (bancos, cadeiras, balcões, Portas).",
        "subgrupoOriginal": "2.7 Mobiliário",
        "referencia": "1.B.6",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Gradis sujos e/ou apresentando desgastes",
        "subgrupoOriginal": "2.8 Cercas perimetrais",
        "referencia": "1.A.7",
        "criticidade": "",
        "prazoDias": ""
      },
      {
        "texto": "Aterramento inadequado ou inexistente.",
        "subgrupoOriginal": "3.1 Instalações elétricas exteriores",
        "referencia": "1.A.9",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Elevadores, especialmente para PCD, e plataformas inoperantes ou sem manutenção.",
        "subgrupoOriginal": "3.5 Equipamentos de deslocamento (horizontal e vertical)",
        "referencia": "1.B.4.5",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Caixa d’água sem limpeza ou tampa.",
        "subgrupoOriginal": "4.1 Instalações Sanitárias Exteriores (Água)",
        "referencia": "1.A.8.1",
        "criticidade": "Grave",
        "prazoDias": "7-15"
      },
      {
        "texto": "Ausência de guarda-volumes ou funcionamento irregular.",
        "subgrupoOriginal": "5.1 Guarda-Volumes",
        "referencia": "art. 67 a  72",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Falta de serviço de achados e perdidos.",
        "subgrupoOriginal": "5.2 Serviço de Informação",
        "referencia": "art. 98 a 101",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Bebedouros ausentes ou quebrados.",
        "subgrupoOriginal": "5.3 Bebedouros",
        "referencia": "art. 17",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Área de alimentação desorganizada ou não regularizada.",
        "subgrupoOriginal": "5.4 Alimentação e Conveniência",
        "referencia": "art. 17",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      },
      {
        "texto": "Falta de espaço adequado para idosos, gestantes e PCD.",
        "subgrupoOriginal": "5.5 Estacionamento e acessibilidade",
        "referencia": "art. 53",
        "criticidade": "Moderada",
        "prazoDias": "30-45"
      }
    ]
  }
];

export interface SocicamGrupoPaiNcs {
  readonly nome: string;
  readonly semSubgrupos?: boolean;
  readonly subgrupos: readonly SocicamSubgrupoNcs[];
}

export function limparPrefixoNumericoSubgrupo(nome: string): string {
  return nome.replace(/^\d+(?:\.\d+)*\s+/, "").trim();
}

const SUBGRUPOS_POR_NOME = new Map<string, SocicamSubgrupoNcs>(
  SOCICAM_SUBGRUPOS_NCS.map((s) => [s.subgrupo, s])
);

const coletarSubgrupos = (nomes: readonly string[]): SocicamSubgrupoNcs[] =>
  nomes
    .map((n) => SUBGRUPOS_POR_NOME.get(n))
    .filter((s): s is SocicamSubgrupoNcs => Boolean(s));

export const SOCICAM_GRUPOS_PAIS: readonly SocicamGrupoPaiNcs[] = [
  {
    nome: "Estrutura Física",
    subgrupos: coletarSubgrupos([
      "2.1 Coberturas e teto",
      "2.2 Fachadas e Muros",
      "2.3 Pavimento/Piso",
      "2.5 Revestimento",
      "2.4 Manutenção de jardins",
    ]),
  },
  {
    nome: "Acessibilidade",
    subgrupos: coletarSubgrupos([
      "2.6 Acessos e circulação interna",
      "3.2 Acessos e Circulação (área externa)",
    ]),
  },
  {
    nome: "Sistemas Técnicos",
    subgrupos: coletarSubgrupos([
      "4.2 Instalações elétricas normal e de emergência",
      "3.3 Instalação de climatização/exaustores",
      "4.4 Comunicação, planta telefônica, monitoração e CFTV",
      "1.2 Sistema de controle e informações ao usuário",
      "3.4 Sistema de controle e informações ao usuário",
    ]),
  },
  {
    nome: "Saneamento",
    subgrupos: coletarSubgrupos([
      "3.1 Instalações sanitárias",
      "4.3 Instalações Sanitárias Exteriores (Esgoto)",
      "2.9 Águas chuva e de superfície",
      "2.10 Coleta de Resíduos",
    ]),
  },
  {
    nome: "Segurança Operacional",
    subgrupos: coletarSubgrupos([
      "1.1 Rede Contra Incêndio",
      "6.1 Gestão do Terminal Concedido",
    ]),
  },
  {
    nome: "Outros",
    semSubgrupos: true,
    subgrupos: coletarSubgrupos(["Outros"]),
  },
];
