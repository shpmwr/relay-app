"""
Server-side, at-rest encryption for message text.

This encrypts message content before it's written to Postgres, and decrypts
it when read back out, using a symmetric key the server holds
(app.core.config.settings.ENCRYPTION_KEY). That means: if someone got a raw
copy of the database, message text would not be readable plaintext.

This is NOT end-to-end encryption. The server itself holds the key and can
decrypt every message - that's necessary for search, moderation, and simply
being able to serve messages back to clients at all with this architecture.
True end-to-end encryption (where even the server operator cannot read
messages) requires per-conversation key exchange and client-side encryption,
which is a separate, larger project.
"""
import logging

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

logger = logging.getLogger("relay.crypto")

_fernet = Fernet(settings.ENCRYPTION_KEY.encode())


def encrypt_text(plaintext: str | None) -> str | None:
    if plaintext is None:
        return None
    return _fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_text(stored_value: str | None) -> str | None:
    if stored_value is None:
        return None
    try:
        return _fernet.decrypt(stored_value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        # Falls back to returning the raw value as-is. This covers messages
        # written before encryption was enabled (plain text in the DB) so old
        # conversations don't break - only newly sent messages are encrypted.
        return stored_value
