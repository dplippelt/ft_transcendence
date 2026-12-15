FROM python:3.13-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY ruff.toml .

COPY ./app ./app

COPY ./tests ./tests

# --root-path matches the /api prefix that the reverse proxy strips. A single
# worker on purpose: chat connections and game sessions live in process memory.
# `make dev` overrides this with `fastapi dev --reload` (docker-compose.dev.yml).
CMD ["fastapi", "run", "app/main.py", "--host", "0.0.0.0", "--port", "8000", "--root-path", "/api"]
