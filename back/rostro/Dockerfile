FROM python:3.12-slim-bookworm

ENV OPENCV_IO_MAX_IMAGE_PIXELS=1048576 PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt
COPY descargar_modelos.py ./descargar_modelos.py
RUN python descargar_modelos.py
COPY servidor.py ./servidor.py
USER 65532:65532
CMD ["python", "-u", "servidor.py", "--host", "0.0.0.0"]
