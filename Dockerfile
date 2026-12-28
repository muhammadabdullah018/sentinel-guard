# The scoring API only. The dashboard in web/ is hosted on its own.
FROM python:3.11-slim-trixie

# One thread per maths library and two memory pools: the free host has 0.1 of a processor and 512 MB.
ENV PYTHONUTF8=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MALLOC_ARENA_MAX=2

RUN useradd --system app
WORKDIR /app
COPY requirements-api.txt ./
# Ready-made wheels only, so no package runs its own build script here.
RUN pip install --no-cache-dir --only-binary :all: -r requirements-api.txt

COPY api/*.py api/
COPY ml/*.py ml/
COPY models/ models/
# The files belong to root, so the service cannot change its own code or models.
USER app

HEALTHCHECK --interval=30s --timeout=5s --start-period=120s \
    CMD ["python", "-c", "import os, urllib.request as u; u.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/health', timeout=4)"]

# No access log: it would hold search words from the address. api/app.py writes its own log without them.
CMD ["sh", "-c", "exec uvicorn api.app:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log --no-server-header --no-proxy-headers --timeout-graceful-shutdown 20"]
