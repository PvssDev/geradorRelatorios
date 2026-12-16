# Plano — Arquitetura Híbrida: Supabase (Auth + Dados Leves) + Backblaze B2 (Mídia / Fotos S3)

> **Objetivo:** Eliminar o consumo de Egress de mídia no Supabase Free Tier migrando o armazenamento de fotos para o **Backblaze B2** (**10 GB grátis + 1 GB/dia (~30 GB/mês) de download grátis, SEM exigir cartão de crédito**), mantendo o **Supabase** apenas para autenticação JWT e dados relacionais leves — **sem quebrar o app mobile nem o website**.

---

## 1. Como funciona na prática com "2 Bancos" (Responsabilidades Separadas)

Você não duplica o banco relacional — cada serviço faz o que é gratuito e mais eficiente:

```mermaid
flowchart LR
    M["📱 App Android (geradorCampo)"]
    W["💻 Website (workTree)"]
    API["⚙️ FastAPI (Render)"]
    SB[("🗄️ Supabase\nAuth + PostgreSQL\n(perfis, vistorias_transito,\nvistorias_fotos_temp, push_tokens)")]
    B2[("🪣 Backblaze B2\nBucket Privado S3\n(Fotos JPEG ~200 KB)\n10 GB + 1 GB/dia Grátis (Sem Cartão)")]

    M -- "1. Pede URL assinada\nPOST /api/sync/presign-upload" --> API
    W -- "1. Pede lote URLs\nPOST /api/sync/presign-upload-batch" --> API
    API -- "Gera Presigned PUT/GET\n(boto3 S3 em ms, zero tráfego no Render)" --> B2
    M -- "2. PUT direto da foto" --> B2
    W -- "2. PUT direto da foto" --> B2
    M -- "3. Envia JSON leve" --> API
    W -- "3. Envia JSON leve" --> API
    API -- "Grava metadados + storage_key" --> SB
    M -- "4. Baixa fotos via GET assinado" --> B2
    W -- "4. Baixa fotos via GET assinado" --> B2
```

### Divisão exata
| Serviço | O que fica nele | O que NÃO fica nele | Custo / Limite Free |
| :--- | :--- | :--- | :--- |
| **Supabase** | `auth.users`, `perfis`, `solicitacoes_acesso`, `push_tokens`, `audit_logs`, `historico_achados`, `vistorias_transito` (JSON leve) e `vistorias_fotos_temp` (apenas `storage_key` e metadados) | Arquivos JPEG e imagens em Base64 (`old_photo_b64`) | 500 MB DB + 5 GB Egress/mês (sobra folgado sem fotos) |
| **Backblaze B2** | Todos os arquivos JPEG comprimidos das vistorias abertas e fechadas (`{vistoria_id}/{uuid}.jpg`) | Dados de login, permissões ou tabelas SQL | **10 GB Storage + 1 GB/dia (~30 GB/mês) Egress — SEM cartão** |

> **Observação importante:** Os clientes (**APK** e **Site**) **não** possuem credenciais do Backblaze B2. Eles continuam chamando exatamente as mesmas rotas no FastAPI (`/api/sync/presign-upload`, `/presign-upload-batch`, `/vistorias/{id}/fotos-urls`, `/monitoramento/acervo`) e fazem `PUT`/`GET` na `upload_url` / `download_url` devolvida pelo backend. **Não exige gerar novo APK.**

---

## 2. Passo a Passo no Painel do Backblaze B2 (Onde Clicar)

### 2.1. Criar Conta e Bucket Privado
1. Acesse **`https://www.backblaze.com/sign-up/cloud-storage`** e crie a conta gratuita (apenas e-mail e senha — **não pede cartão**).
2. Confirme o e-mail e acesse o painel (**B2 Cloud Storage**).
3. No menu lateral esquerdo, clique em **Buckets** → botão **Create a Bucket**.
4. Preencha:
   - **Bucket Unique Name:** `arpe-vistorias-midia` *(se já existir no B2 global, use um sufixo como `arpe-vistorias-midia-pe`)*
   - **Files in Bucket are:** marque **Private** *(obrigatório para LGPD)*
   - **Default Encryption:** **Disable** ou **Enable (SSE-B2)** *(pode habilitar `Enable` para criptografia em repouso AES-256 sem custo)*
   - **Object Lock:** deixe **Disabled**
5. Clique em **Create a Bucket**.
6. Na linha do bucket criado, **anote o campo `Endpoint`** (ex.: `s3.us-west-004.backblazeb2.com`). A região é a parte do meio (ex.: `us-west-004`).

### 2.2. Configurar CORS (Obrigatório para o Site no Vercel)
1. Na linha do bucket criado, clique em **Bucket Settings** (ou **CORS Rules**).
2. Clique em **CORS Rules** → **Share all files with everyone...**? **NÃO!** Selecione **Custom** (ou cole a regra S3 CORS).
3. Cole a regra JSON liberando o Vercel e o `localhost`:

```json
[
  {
    "corsRuleName": "arpeWebUploadDownload",
    "allowedOrigins": [
      "https://SEU-APP.vercel.app",
      "http://localhost:5173"
    ],
    "allowedOperations": [
      "s3_get",
      "s3_put",
      "s3_head"
    ],
    "allowedHeaders": [
      "content-type"
    ],
    "exposeHeaders": [
      "ETag"
    ],
    "maxAgeSeconds": 3600
  }
]
```

4. Clique em **Update CORS Rules** / **Save**.

### 2.3. Gerar a Application Key (Chaves `S3_*`)
1. No menu lateral esquerdo do Backblaze, clique em **App Keys** (ou **Application Keys**).
2. Role até a seção **Your Application Keys** e clique em **Add a New Application Key**.
3. Preencha:
   - **Name of Key:** `arpe-backend-b2`
   - **Allow access to Bucket(s):** selecione apenas **`arpe-vistorias-midia`**
   - **Type of Access:** **Read and Write**
   - **Allow List All Bucket Names:** pode deixar desmarcado
4. Clique em **Create New Key**.
5. **ATENÇÃO (a `applicationKey` só aparece 1 vez!):** copie e guarde:
   - `keyID` → será `S3_ACCESS_KEY_ID`
   - `applicationKey` → será `S3_SECRET_ACCESS_KEY`
   - `S3_ENDPOINT_URL` → `https://` + o Endpoint anotado no Passo 2.1 (ex.: `https://s3.us-west-004.backblazeb2.com`)
   - `S3_REGION` → parte da região do endpoint (ex.: `us-west-004`)
   - `S3_BUCKET_NAME` → nome exato do bucket criado (ex.: `arpe-vistorias-midia`)

---

## 3. Arquitetura no Backend (`S3StorageService` Agnóstico)

Mesmo usando o **Backblaze B2** agora, o serviço no backend (`backend/src/services/s3_storage.py`) usa `boto3` padrão S3 com `S3_ENDPOINT_URL` configurável por variável de ambiente. Se no futuro você quiser migrar para Cloudflare R2 ou AWS S3, **não muda nenhuma linha de código** — apenas as variáveis no Render.

### 3.1. Os 7 Métodos de Storage (`HttpSupabaseGateway` → `S3StorageService`)
1. `create_presigned_upload_url(storage_key)` → `generate_presigned_url("put_object", ...)` em memória
2. `create_presigned_upload_urls_batch(storage_keys)` → gera todas em memória em milissegundos (elimina 15 chamadas HTTP ao Supabase!)
3. `create_presigned_download_url(storage_key, expires_in)` → `generate_presigned_url("get_object", ...)` em memória
4. `download_storage_object(storage_key)` → `s3.get_object(...)` (usado ao gerar `.docx` e ZIP)
5. `upload_storage_object(storage_key, data, content_type)` → `s3.put_object(...)`
6. `list_storage_objects(prefix)` → `s3.list_objects_v2(Prefix=prefix)`
7. `delete_storage_objects(storage_keys)` → `s3.delete_objects(...)`

### 3.2. Transição Segura (Dual-Read + Script de Transferência)
- **Transferência única das fotos existentes:** rodar script Python (`boto3` + `HttpSupabaseGateway`) que lê todas as `storage_key` atuais no Supabase Storage e faz `put_object` para o Backblaze B2 mantendo **exatamente a mesma `storage_key`**. Nenhuma linha da tabela `vistorias_fotos_temp` precisa ser alterada.
- **Dual-Read de segurança:** caso alguma foto antiga ainda não tenha sido migrada, ao tentar ler/gerar URL do B2 e receber `NoSuchKey`/`404`, o backend faz fallback transparente para o Supabase Storage.

---

## 4. Status do Egress no Banco PostgreSQL

### Já aplicado no repositório:
- ✅ **Backup em tempo real desativado** (Web + Backend bloqueando `/backup-local/*` também para o APK).
- ✅ **Projeção leve nas listagens** (`resumir_vistorias_para_listagem` em `GET /vistorias` e `GET /vistorias-fechadas` enviando apenas `resumo_contagens`).
- ✅ **`GZipMiddleware`** ativado no FastAPI.
- ✅ **Polling unificado (`useCloudSyncPolling`)** reduzido de `6s` para `30s` e pausado em aba oculta.
- ✅ **Cache versionado de hidratação** no Web (`obterVistoriaNuvemSomenteLeituraApi`).

### Pendente para aplicar junto com o Backblaze B2:
1. Adicionar `boto3` ao `requirements.txt` e criar `backend/src/services/s3_storage.py`.
2. Plugar `S3StorageService` (com Dual-Read) no `HttpSupabaseGateway`.
3. Remover `old_photo_b64` do `payload_json` ao salvar monitoramento em `frontend/src/services/vistoriasCloudApi.ts`.
4. Rodar o script único de transferência das fotos existentes (Supabase → B2).
5. Cadastrar as 5 variáveis `S3_*` no Render e subir na `main`.
