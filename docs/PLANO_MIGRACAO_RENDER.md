# Plano de Migração do Backend para o Render (Free + Ping 10 min)

> **Objetivo:** Migrar o backend FastAPI (`backend/src/server/main.py`) do Vercel Serverless para o **Render (Web Service Free)** com keep-alive de 10 minutos, mantendo o frontend React no Vercel e suportando payloads acima de **30 MB**.
> **Decisão arquitetural registrada em:** [ADR 0003 — Hospedagem Backend no Render](./0003-hospedagem-backend-render.md).

---

## Etapa 1 — Adequação do Backend para Execução Contínua e Cross-Origin

1. **Endpoint leve de Health Check (`/api/health`):**
   - Arquivo: `backend/src/server/main.py`
   - Criar rota `GET /api/health` retornando `{"status": "ok"}` (sem acesso a banco/Supabase ou disco) para servir como alvo do ping de 10 minutos sem consumir recursos.
2. **Cookies de Sessão Cross-Origin (`SameSite=None; Secure`):**
   - Arquivo: `backend/src/server/routers/auth_router.py` (`_aplicar_cookies_sessao` e limpeza de cookies no `logout`)
   - Substituir `samesite="strict"` por configuração compatível com domínios distintos (`*.vercel.app` <-> `*.onrender.com`):
     - Quando a requisição vier em HTTPS (inclusive via proxy `x-forwarded-proto == "https"`), usar `secure=True` e `samesite="none"`.
     - Em desenvolvimento local (`http://localhost` / IP da LAN sem HTTPS), manter `secure=False` e `samesite="lax"`.
3. **Configuração de Deploy (`render.yaml` / `Dockerfile`):**
   - Criar `render.yaml` na raiz do repositório definindo:
     - `type: web`, `runtime: python`, `plan: free`
     - `buildCommand: pip install -r requirements.txt`
     - `startCommand: uvicorn server.main:app --app-dir backend/src --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips=* --timeout-keep-alive 120`
     - `healthCheckPath: /api/health`
   - Garantir que `max_part_size=50 * 1024 * 1024` (50 MB) em `/api/relatorios/gerar` permaneça ativo.

---

## Etapa 2 — Adequação do Frontend / Vercel

1. **Remover Proxy `/api/` do Vercel:**
   - Arquivo: `vercel.json`
   - Remover a regra `"source": "/api/(.*)" -> "/api/index.py"`, mantendo apenas o fallback da SPA (`"/((?!api/).*)" -> "/index.html"` ou `"/(.*)" -> "/index.html"`), evitando que o Vercel tente interceptar chamadas de API.
2. **Variável de Ambiente no Painel do Vercel:**
   - Definir `VITE_API_URL=https://<nome-do-servico>.onrender.com` (sem barra no final) nas configurações de Environment Variables (Production e Preview).
   - Os serviços `frontend/src/services/api.ts`, `authApi.ts`, `adminApi.ts` e `vistoriasCloudApi.ts` já consomem `VITE_API_URL` nativamente.

---

## Etapa 3 — Provisionamento no Render e Variáveis de Ambiente

1. Criar um novo **Web Service** no Render conectado ao repositório GitHub.
2. Configurar as variáveis de ambiente no painel do Render:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `STORAGE_BUCKET=vistorias-temp`
   - `ALLOWED_ORIGINS=https://<seu-app>.vercel.app,http://localhost:5173`
   - `PYTHON_VERSION=3.11.x` (ou versão compatível com as dependências do `requirements.txt`)
3. Aguardar o primeiro build e validar `GET https://<nome-do-servico>.onrender.com/api/health`.

---

## Etapa 4 — Configuração do Keep-Alive (Ping a cada 10 minutos)

1. Criar conta gratuita no **UptimeRobot** (ou **cron-job.org**).
2. Cadastrar um monitor HTTP(S):
   - **URL:** `https://<nome-do-servico>.onrender.com/api/health`
   - **Intervalo:** `10 minutos` (menor que os 15 min de hibernação do Render Free).
   - **Método:** `GET` (esperando HTTP `200`).
3. *(Atenção ao consumo de horas)*: O plano Free oferece **750 horas/mês** por conta; mantendo apenas 1 serviço ativo 24/7 (~744h no máximo), ele permanece dentro da cota gratuita mensal. Caso crie outros serviços na mesma conta, configure o cron-job para pausar fora do horário comercial/madrugada.

---

## Etapa 5 — Checklist de Validação Pós-Migração

- [ ] `GET /api/health` retorna `200 {"status": "ok"}` no domínio `.onrender.com`.
- [ ] Login no frontend (`*.vercel.app`) grava cookies de sessão (`SameSite=None; Secure`) e mantém autenticação após refresh (`F5`) e `/api/auth/me`.
- [ ] CORS aceita requisições do Vercel (`ALLOWED_ORIGINS`) sem erros no console do navegador.
- [ ] Upload de `.docx` anterior + fotos com payload **> 5 MB** (testado até ~30 MB) conclui em `/api/monitoramento/parse` e `/api/relatorios/gerar` sem erro `413` ou `1024KB`.
- [ ] Monitor de ping de 10 minutos ativo e registrando `200 OK` contínuo.
