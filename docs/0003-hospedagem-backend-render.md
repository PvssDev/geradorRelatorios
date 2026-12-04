# ADR 3: Migração da Hospedagem do Backend FastAPI para o Render (Plano Gratuito + Keep-Alive)

* **Status:** Aceito (Planejado)
* **Data:** 2026-12-04
* **Contexto:** Superação do limite de payload (4,5 MB) do Vercel Serverless para upload e geração de relatórios regulatórios (`.docx` + memoriais fotográficos).

---

## 1. Problema e Contexto

Na arquitetura atual ([ADR 0002](./0002-migracao-para-react-fastapi.md)), tanto o frontend React (`frontend/dist`) quanto o backend FastAPI (`api/index.py` -> `backend/src/server/main.py`) estavam publicados no **Vercel**.

Com o uso em produção (especialmente em **Monitoramento**, que exige upload do relatório `.docx` anterior, e em **Fiscalizações** com grande volume de fotos), identificou-se um gargalo crítico:
- O **Vercel Serverless Functions** impõe um limite rígido de **4,5 MB** para corpo de requisição e resposta HTTP.
- Relatórios reais exigem margem segura de **30 MB ou mais** (tanto no envio de fotos/documentos quanto no retorno dos arquivos `.docx` gerados), além de processamento contínuo em memória (`python-docx`, `Pillow`, `pandas`).

---

## 2. Opções Avaliadas (Critério: Plano 100% Gratuito)

| Plataforma | Limite de Payload | Cold Start / Velocidade | Cota / Cartão de Crédito | Motivo da Decisão |
| :--- | :--- | :--- | :--- | :--- |
| **Vercel Serverless** *(atual)* | **4,5 MB** ❌ | Rápido, porém timeout curto | Grátis, sem cartão | Inviável pelo teto de 4,5 MB. |
| **Railway / Fly.io** | 100 MB+ | 0 s / ~0,5 s | Não possuem mais plano gratuito permanente | Descartados por exigirem plano pago após trial. |
| **Google Cloud Run** | 32 MB | ~1–3 s (São Paulo) | Grátis na cota, mas exige cartão de crédito na conta | Ótima alternativa técnica, porém preterida pela exigência de cartão e maior complexidade de IAM/GCP. |
| **Hugging Face Spaces** | 30 MB+ | 0 s (dorme após 48h) | Grátis, 16 GB RAM, sem cartão | Menos convencional para APIs corporativas tradicionais e exige cuidados extras para não expor código em Space público. |
| **Render (Web Service Free)** | **100 MB+** ✅ | ~30–50 s se hibernar (mitigado para **0 s** com ping de 10 min) | **750 h/mês grátis, sem cartão de crédito** | **Escolhido.** |

---

## 3. Decisão Arquitetural e Motivos da Escolha pelo Render

Decidiu-se manter o **Frontend SPA no Vercel** e migrar o **Backend FastAPI para o Render (Web Service — Plano Free)** pelos seguintes motivos:

1. **Eliminação do limite de 4,5 MB (Folga acima de 30 MB):**
   - O Render executa o `uvicorn` em container contínuo (PaaS), sem o teto de 4,5 MB das funções serverless do Vercel, suportando uploads e downloads de **30 MB+** com segurança (alinhado ao `max_part_size=50MB` configurado no parser multipart em `backend/src/server/main.py`).
2. **Custo Zero Real (Sem Cartão de Crédito):**
   - O plano Free do Render oferece **750 horas/mês** gratuitas (suficientes para manter 1 serviço ativo durante todo o mês, ~720–744h) sem exigir cadastro de cartão de crédito.
3. **Simplicidade Operacional e Deploy Contínuo:**
   - Integração nativa com GitHub via `render.yaml` / `Dockerfile`, variáveis de ambiente centralizadas no painel e logs em tempo real para depuração da API.
4. **Mitigação de Cold Start via Ping de 10 Minutos:**
   - Como instâncias gratuitas do Render hibernam após 15 minutos de inatividade, será configurado um **health check externo a cada 10 minutos** (via *UptimeRobot* ou *cron-job.org*) apontando para uma rota leve da API, mantendo a instância aquecida e com resposta imediata durante o uso da equipe.

---

## 4. Consequências e Requisitos Técnicos

- **Separação de domínios (Cross-Origin):** Com frontend em `*.vercel.app` e backend em `*.onrender.com`, será obrigatório:
  1. Configurar `VITE_API_URL` no Vercel apontando para a URL do Render e remover o rewrite `/api/(.*)` do `vercel.json`.
  2. Incluir a URL do Vercel em `ALLOWED_ORIGINS` no Render.
  3. Ajustar os cookies de autenticação (`backend/src/server/routers/auth_router.py`) para `samesite="none"` e `secure=True` quando atrás de proxy HTTPS (`--proxy-headers` no Uvicorn).
- **Observação de Memória:** O plano Free do Render possui **512 MB de RAM**; portanto, mantém-se a compressão client-side de imagens (`imageCompressor.ts`) e a limpeza explícita (`gc.collect()`) após a geração de cada relatório.
