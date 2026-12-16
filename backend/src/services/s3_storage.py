# -*- coding: utf-8 -*-
"""
Serviço de Armazenamento de Objetos S3-Compatível (Backblaze B2 / Cloudflare R2 / AWS S3).
Mantém o armazenamento de mídia desacoplado do Supabase Storage, utilizando URLs pré-assinadas
geradas localmente em memória via boto3 (sem tráfego de mídia pelo backend).
"""
import os
from typing import Any, Dict, List, Optional, Tuple

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError


class S3StorageError(Exception):
    """Erro operacional ao comunicar com o bucket S3."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class S3StorageService:
    """Cliente S3 agnóstico configurado via variáveis S3_* (compatível com Backblaze B2 e R2)."""

    def __init__(
        self,
        endpoint_url: Optional[str] = None,
        region_name: Optional[str] = None,
        access_key_id: Optional[str] = None,
        secret_access_key: Optional[str] = None,
        bucket_name: Optional[str] = None,
    ):
        self.endpoint_url = (endpoint_url or os.environ.get("S3_ENDPOINT_URL", "")).strip().rstrip("/")
        self.region_name = (region_name or os.environ.get("S3_REGION", "us-east-005")).strip()
        self.access_key_id = (access_key_id or os.environ.get("S3_ACCESS_KEY_ID", "")).strip()
        self.secret_access_key = (secret_access_key or os.environ.get("S3_SECRET_ACCESS_KEY", "")).strip()
        self.bucket_name = (bucket_name or os.environ.get("S3_BUCKET_NAME", "")).strip()
        self._client = None

    def is_configured(self) -> bool:
        return bool(
            self.endpoint_url
            and self.access_key_id
            and self.secret_access_key
            and self.bucket_name
        )

    def _get_client(self):
        if self._client is None:
            if not self.is_configured():
                raise S3StorageError("Storage S3 não configurado (variáveis S3_* ausentes).", 503)
            self._client = boto3.client(
                "s3",
                endpoint_url=self.endpoint_url,
                region_name=self.region_name,
                aws_access_key_id=self.access_key_id,
                aws_secret_access_key=self.secret_access_key,
                config=Config(
                    signature_version="s3v4",
                    s3={"addressing_style": "path"},
                ),
            )
        return self._client

    def create_presigned_upload_url(self, storage_key: str, expires_in: int = 3600) -> str:
        client = self._get_client()
        return client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.bucket_name,
                "Key": storage_key,
                "ContentType": "image/jpeg",
            },
            ExpiresIn=expires_in,
        )

    def create_presigned_upload_urls_batch(
        self,
        storage_keys: List[str],
        expires_in: int = 3600,
    ) -> Dict[str, str]:
        return {
            key: self.create_presigned_upload_url(key, expires_in=expires_in)
            for key in storage_keys
            if key
        }

    def create_presigned_download_url(self, storage_key: str, expires_in: int = 3600) -> str:
        client = self._get_client()
        return client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket_name, "Key": storage_key},
            ExpiresIn=expires_in,
        )

    def create_presigned_download_urls_batch(
        self,
        storage_keys: List[str],
        expires_in: int = 3600,
    ) -> Dict[str, str]:
        return {
            key: self.create_presigned_download_url(key, expires_in=expires_in)
            for key in storage_keys
            if key
        }

    def download_storage_object(self, storage_key: str) -> Tuple[bytes, str]:
        client = self._get_client()
        try:
            res = client.get_object(Bucket=self.bucket_name, Key=storage_key)
            data = res["Body"].read()
            content_type = res.get("ContentType") or "image/jpeg"
            return data, content_type
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            status = 404 if code in ("NoSuchKey", "404", "NotFound") else 502
            raise S3StorageError(f"Erro ao baixar objeto '{storage_key}' do S3 ({code}).", status) from exc

    def upload_storage_object(
        self,
        storage_key: str,
        data: bytes,
        content_type: str = "image/jpeg",
    ) -> None:
        client = self._get_client()
        try:
            client.put_object(
                Bucket=self.bucket_name,
                Key=storage_key,
                Body=data,
                ContentType=content_type,
            )
        except ClientError as exc:
            raise S3StorageError(f"Erro ao enviar objeto '{storage_key}' para o S3.", 502) from exc

    def object_exists(self, storage_key: str) -> bool:
        client = self._get_client()
        try:
            client.head_object(Bucket=self.bucket_name, Key=storage_key)
            return True
        except ClientError:
            return False

    def list_storage_objects(self, prefix: str) -> List[Dict[str, Any]]:
        client = self._get_client()
        prefix_limpo = prefix.strip().strip("/")
        try:
            paginator = client.get_paginator("list_objects_v2")
            items: List[Dict[str, Any]] = []
            for page in paginator.paginate(Bucket=self.bucket_name, Prefix=prefix_limpo):
                for obj in page.get("Contents", []):
                    key = obj.get("Key", "")
                    if not key:
                        continue
                    nome = key[len(prefix_limpo):].lstrip("/") if prefix_limpo and key.startswith(prefix_limpo) else key
                    items.append({
                        "name": nome,
                        "id": obj.get("ETag", "").strip('"') or key,
                        "key": key,
                        "size": obj.get("Size", 0),
                    })
            return items
        except ClientError:
            return []

    def delete_storage_objects(self, storage_keys: List[str]) -> None:
        keys = [k for k in storage_keys if k]
        if not keys:
            return
        client = self._get_client()
        try:
            for i in range(0, len(keys), 1000):
                batch = [{"Key": k} for k in keys[i : i + 1000]]
                client.delete_objects(
                    Bucket=self.bucket_name,
                    Delete={"Objects": batch, "Quiet": True},
                )
        except ClientError:
            pass
