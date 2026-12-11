FROM python:3.12-slim-bookworm

ENV OPENCV_IO_MAX_IMAGE_PIXELS=1048576 PYTHONDONTWRITEBYTECODE=1

RUN pip install --no-cache-dir --only-binary=:all: "numpy==2.5.5" "opencv-python-headless==4.13.0.92"
WORKDIR /app
COPY descargar_modelos.py ./descargar_modelos.py
RUN python descargar_modelos.py
COPY servidor.py ./servidor.py
USER 65532:65532
CMD ["python", "-u", "servidor.py"]
