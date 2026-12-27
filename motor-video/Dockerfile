# Motor de vídeo do Hagoth: MoneyPrinterTurbo (MIT, (c) 2024 Harry), versão revisada e fixada.
FROM python:3.11-slim-trixie
COPY --from=ghcr.io/astral-sh/uv:0.12.12 /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends git ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /motor
RUN git init -q . && git remote add origin https://github.com/harry0703/MoneyPrinterTurbo \
 && git fetch -q --depth 1 origin dc8c82c7e6dd0c7c8b1c938ee36e83254861acb1 && git checkout -q FETCH_HEAD && rm -rf .git \
 && uv pip install --system --no-cache --overrides requirements-security.txt -r requirements.txt 'setuptools>=82.0.1' 'wheel>=0.46.2'
COPY iniciar.py /motor/iniciar.py
ENV PYTHONPATH=/motor
EXPOSE 8080
CMD ["python", "iniciar.py"]
