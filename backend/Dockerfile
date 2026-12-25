FROM python:3.10-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY requirements-ocr.txt .
COPY scripts/receipt_worker.py scripts/
RUN python -m venv venv/receipt \
    && venv/receipt/bin/python -m pip install --no-cache-dir -r requirements-ocr.txt \
    && venv/receipt/bin/python scripts/receipt_worker.py --setup
COPY . .
EXPOSE 5000
CMD ["gunicorn", "-w", "1", "--threads", "4", "--timeout", "120", "-b", "0.0.0.0:5000", "wsgi:app"]
