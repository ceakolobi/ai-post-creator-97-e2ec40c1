"""Monta o config.toml pelas variáveis de ambiente e liga só a API do motor."""
import os
import pathlib
import sys

import toml

chave = os.environ.get("MOTOR_VIDEO_KEY", "")
pixabay = os.environ.get("PIXABAY_API_KEY", "")
if len(chave) < 32:
    sys.exit("MOTOR_VIDEO_KEY precisa ter pelo menos 32 caracteres.")
if not pixabay:
    sys.exit("PIXABAY_API_KEY ausente.")

raiz = pathlib.Path(__file__).resolve().parent
cfg = toml.loads((raiz / "config.example.toml").read_text(encoding="utf-8"))
cfg["listen_host"] = "0.0.0.0"
cfg["listen_port"] = 8080
cfg["app"].update(
    api_key=chave,
    video_source="pixabay",
    pixabay_api_keys=[pixabay],
    max_concurrent_tasks=int(os.environ.get("MAX_VIDEOS_SIMULTANEOS", "1")),
    upload_post_enabled=False,
    upload_post_auto_upload=False,
)
destino = raiz / "config.toml"
destino.write_text(toml.dumps(cfg), encoding="utf-8")
destino.chmod(0o600)
os.execv(sys.executable, [sys.executable, "main.py"])
