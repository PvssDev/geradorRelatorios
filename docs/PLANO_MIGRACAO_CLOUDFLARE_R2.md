# Plano — Arquitetura Híbrida: Supabase (Auth + Dados Leves) + Cloudflare R2 (Mídia / Fotos)

> **Objetivo:** Eliminar o consumo de Egress de mídia no Supabase Free Tier (~800 MB/dia atuais) migrando o armazenamento de fotos para o **Cloudflare R2** (**10 GB grátis + Egress 100% gratuito e ilimitado**), mantendo o **Supabase** apenas para autenticação JWT e dados relacionais leves — **sem quebrar o app mobile nem o website**.

---

## 1. Como funciona na prática com "2 Bancos" (Responsabilidades Separadas)

Na verdade, você não duplica o banco relacional — cada serviço faz o que é mais barato e eficiente no Free Tier:

```mermaid
flowchart LR
    M["📱 App Android (geradorCampo)"]
    W["💻 Website (workTree)"]
    API["⚙️ FastAPI (Render)"]
    SB[("🗄️ Supabase\nAuth + PostgreSQL\n(perfis, vistorias_transito,\nvistorias_fotos_temp, push_tokens)")]
    R2[("🪣 Cloudflare R2\nBucket Privado S3\n(Fotos JPEG ~200 KB)\nEgress GRÁTIS Ilimitado")]

    M -- "1. Pede URL assinada\nPOST /api/sync/presign-upload" --> API
    W -- "1. Pede lote URLs\nPOST /api/sync/presign-upload-batch" --> API
    API -- "Gera Presigned PUT/GET\n(boto3 S3, zero tráfego no Render)" --> R2
    M -- "2. PUT direto da foto" --> R2
    W -- "2. PUT direto da foto" --> R2
    M -- "3. Envia JSON leve" --> API
    W -- "3. Envia JSON leve" --> API
    API -- "Grava metadados + storage_key" --> SB
    M -- "4. Baixa fotos via GET assinado" --> R2
    W -- "4. Baixa fotos via GET assinado" --> R2
```

### Divisão exata
| Serviço | O que fica nele | O que NÃO fica nele | Custo / Limite Free |
| :--- | :--- | :--- | :--- |
| **Supabase** | `auth.users`, `perfis`, `solicitacoes_acesso`, `push_tokens`, `audit_logs`, `historico_achados`, `vistorias_transito` (JSON leve) e `vistorias_fotos_temp` (apenas `storage_key` e metadados) | Arquivos JPEG e imagens em Base64 (`old_photo_b64`) | 500 MB DB + 5 GB Egress/mês (sobra folgado sem fotos) |
| **Cloudflare R2** | Todos os arquivos JPEG comprimidos das vistorias abertas, fechadas e backups locais (`{vistoria_id}/{uuid}.jpg`) | Dados de login, permissões ou tabelas SQL | **10 GB Storage + Egress (download) ILIMITADO e R\$ 0** |

> **Observação importante:** Os clientes (**APK** e **Site**) **não** falam direto com as credenciais do R2 nem precisam saber que o bucket mudou. Eles continuam chamando exatamente as mesmas rotas no FastAPI (`/api/sync/presign-upload`, `/presign-upload-batch`, `/vistorias/{id}/fotos-urls`, `/monitoramento/acervo`) e fazem `PUT`/`GET` na `upload_url` / `download_url` devolvida pelo backend.

---

## 2. Impacto nas APIs e Contratos Existentes

### 2.1. O que NÃO precisa mudar no App Android (`geradorCampo`) e no Site (`workTree/frontend`)
- `syncEngine.ts` (Mobile) e `vistoriasCloudApi.ts` (Web) já usam **Presigned URLs** (`PUT` binário com `Content-Type: image/jpeg`) e `download_url` assinadas.
- Nenhuma tela, store ou fluxo de usuário muda no APK — **não exige novo APK**, apenas a atualização no backend (Render).

### 2.2. Único cuidado obrigatório no R2: CORS + Presigned URL
Como o Website (`workTree/frontend` no Vercel) faz `fetch(upload_url, { method: "PUT" })` e `fetch(download_url)` direto do navegador:
- O bucket privado no Cloudflare R2 precisa de uma regra de **CORS** liberando:
  - **Origins:** URL do Vercel (ex.: `https://*.vercel.app` / domínio oficial) e `http://localhost:5173`
  - **Methods:** `GET`, `PUT`, `HEAD`
  - **AllowedHeaders:** `Content-Type`
  - **MaxAgeSeconds:** `3600`

### 2.3. Interface de Storage no Backend (`workTree/backend`)
Hoje `HttpSupabaseGateway` (`backend/src/services/supabase_gateway.py`) centraliza **7 métodos** de storage usados pelas rotas em `sync_fotos_router.py`, `sync_router.py` e `sync_vistorias_service.py`:
1. `create_presigned_upload_url(storage_key)` → `generate_presigned_url("put_object", ...)` no `boto3` (R2)
2. `create_presigned_upload_urls_batch(storage_keys)` → gera todas em memória em milissegundos (sem precisar de 15 chamadas HTTP ao Supabase!)
3. `create_presigned_download_url(storage_key, expires_in)` → `generate_presigned_url("get_object", ...)` no `boto3` (R2)
4. `download_storage_object(storage_key)` → `s3.get_object(...)` (usado ao gerar `.docx` no Web)
5. `upload_storage_object(storage_key, data, content_type)` → `s3.put_object(...)`
6. `list_storage_objects(prefix)` → `s3.list_objects_v2(Prefix=prefix)`
7. `delete_storage_objects(storage_keys)` → `s3.delete_objects(...)`

> **Dica de transição sem perda de dados (Dual-Read):**
> Se você já tem vistorias antigas com fotos no bucket do Supabase, o backend pode usar um prefixo na `storage_key` (ex.: `r2/<vistoria_id>/<uuid>.jpg` para novas fotos) ou tentar ler do R2 primeiro e, se der `NoSuchKey`, fazer fallback transparente para o bucket do Supabase durante 15 dias até todas as antigas serem concluídas/migradas.

---

## 3. Como evitar que o Banco PostgreSQL do Supabase continue gastando Egress

Migrar só as fotos resolve o **Storage Egress**, mas durante a auditoria vimos **3 pontos no código que geram Database Egress alto no PostgreSQL do Supabase** e precisam ir junto na implementação:

1. **Remover `old_photo_b64` do `payload_json` (Web):**
   - Em `workTree/frontend/src/services/vistoriasCloudApi.ts`, `old_photos_to_match` envia imagens inteiras em Base64 para dentro da coluna `payload_json` no Postgres.
   - **Correção:** limpar `old_photo_b64` ao serializar para a nuvem (guardar apenas metadados/referência ou enviar a imagem como arquivo para o R2).
2. **Listagens leves nas rotas de tabela:**
   - Em `supabase_gateway.py`, `list_vistorias_transito` e `list_vistorias_para_acervo` buscam o `payload_json` inteiro de todas as vistorias em toda abertura de aba ou *polling* de 6s.
   - **Correção:** na listagem (`/api/sync/vistorias` e `/vistorias-fechadas`), retornar apenas resumo (`id`, `id_fiscalizacao`, `concessao`, `modalidade`, `status_handoff`, `total_fotos`, `atualizado_em`, autor e `fechamento`), deixando o `payload_json` completo apenas para `GET /api/sync/vistorias/{id}` quando alguém abrir uma vistoria.
3. **Cache oculto do APK só baixar quando houver mudança:**
   - Antes de chamar `/api/sync/monitoramento/acervo`, o app consulta `/api/sync/vistorias/versao` (alguns bytes) e só baixa o acervo/fotos novas se a assinatura mudou.
4. **Backup local silencioso no Web:**
   - Evitar reupload completo de fotos já enviadas em `enviarBackupLocalSilenciosoApi` (enviar apenas se o hash/lista de fotos mudou).

---

## 4. Checklist de Execução (Quando quiser aplicar)

1. **Infra Cloudflare (5 min):**
   - Criar conta/bucket privado `arpe-vistorias-midia` no Cloudflare R2 (pede cartão apenas para verificação, plano free tem 10 GB + egress grátis).
   - Configurar regra de CORS no bucket e gerar `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`.
2. **Backend (`workTree/backend`):**
   - Adicionar `boto3` no `requirements.txt`.
   - Criar `R2StorageService` (`backend/src/services/r2_storage.py`) e plugar no `HttpSupabaseGateway` com fallback opcional para chaves antigas do Supabase.
   - Aplicar as otimizações de listagem leve e remoção de `old_photo_b64`.
   - Configurar as variáveis `R2_*` no Render e subir para `origin/main`.
3. **Website (`workTree/frontend`) e APK (`geradorCampo`):**
   - Remover `old_photo_b64` do payload de nuvem no Web.
   - Adicionar checagem de versão antes de `sincronizarCacheOculto()` no APK (via OTA, sem novo `.apk`).
