# -*- coding: utf-8 -*-
"""Contrato abstrato para provedores de armazenamento de mídia (SOLID - DIP / OCP)."""

from typing import Protocol, Tuple, runtime_checkable


@runtime_checkable
class MediaStorageProvider(Protocol):
    """Interface mínima para armazenamento de fotos fora do banco relacional."""

    def is_configured(self) -> bool:
        """Indica se as credenciais do provedor estão configuradas."""
        ...

    def upload_storage_object(
        self, storage_key: str, data: bytes, content_type: str = "image/jpeg"
    ) -> str:
        """Envia bytes para o provedor e retorna a chave/referência persistível."""
        ...

    def download_storage_object(self, storage_key: str) -> Tuple[bytes, str]:
        """Baixa os bytes e o Content-Type do objeto armazenado."""
        ...

    def delete_storage_objects(self, storage_keys: list[str]) -> None:
        """Remove uma lista de objetos armazenados (idempotente)."""
        ...
