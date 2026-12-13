# Multi-stage SliceX AI production build (PRD Section 28.4)
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runtime
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    HOST=0.0.0.0 \
    SLICEX_DB_PATH=/app/data/slicex.db \
    SLICEX_MODELS_DIR=/app/models \
    SLICEX_EXPERIMENTS_DIR=/app/experiments \
    SLICEX_REPORTS_DIR=/app/reports \
    ALLOWED_ORIGINS=http://localhost:8000,http://127.0.0.1:8000

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt pyproject.toml ./
RUN pip install --no-cache-dir -r requirements.txt

COPY slicex/ ./slicex/
COPY benchmarks/ ./benchmarks/
COPY models/ ./models/
COPY experiments/ ./experiments/
COPY run.py ./run.py
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN pip install --no-deps --no-build-isolation -e . && \
    mkdir -p /app/data /app/reports /app/experiments

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:8000/api/status || exit 1

CMD ["python", "run.py"]
