"""Prepare a private AppSail model configuration from the existing Windows vault."""
import base64
import os
import sys
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import groq_client

def seal(folder):
    if not groq_client.ready():
        raise RuntimeError("No configured Groq credential")
    folder.mkdir(parents=True, exist_ok=True)
    key = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(12)
    wrapped = AESGCM(key).encrypt(nonce, groq_client.credential().encode(), b"ddops-groq-v1")
    # Keep the key and ciphertext in separate private services.
    (folder / "gateway.key").write_bytes(base64.urlsafe_b64encode(key))
    (folder / "provider.bin").write_bytes(nonce + wrapped)

if __name__ == "__main__":
    seal(Path(__file__).resolve().parents[1] / "data/catalyst")
