"""Local receipt recognition and conservative item extraction."""
import io
import json
import os
from pathlib import Path
import re
import subprocess
import threading

from PIL import Image, ImageOps, UnidentifiedImageError

BASE = Path(__file__).resolve().parents[2]
MAX_BYTES = 8 * 1024 * 1024
_SLOT = threading.BoundedSemaphore(1)

# An amount at the end of the row is required. Never infer a quantity from a weight.
_AMOUNT = re.compile(r'(?:^|\s|[₹$])(?:rs\.?\s*|inr\s*|[₹$]\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*$', re.I)
_MEASURE = re.compile(r'\b\d+(?:\.\d+)?\s*(?:kg|gms?|grams?|g|ml|litres?|ltr|l)\b', re.I)
_SKIP = re.compile(
    r'\b(?:sub\s*total|total|subtotal|gst\w*|[ics]gst|tax|vat|cash|card|credit|debit|change|'
    r'amount|price|balance|round\s*off|discount|saving[s]?|bill|invoice|receipt|upi|payment|'
    r'paid|net|due|tender|date|order|mobile|phone|tel|email|address|store|mart|cashier|'
    r'customer|member|refund|delivery|charges?|loyalty|thank|points)\b|[@:₹]?\d{8,}|@|https?://', re.I)


def group_lines(tokens):
    """Group neighbouring OCR boxes on the same baseline, then read left to right."""
    rows = []
    for text, score, (left, top, _, bottom) in sorted(tokens, key=lambda token: sum(token[2][1::2])):
        if score < 0.45 or not text.strip():
            continue
        center, height = (top + bottom) / 2, max(1, bottom - top)
        if not rows or center - rows[-1][0] > min(height, rows[-1][1]) * .60:
            rows.append((center, height, []))
        rows[-1][2].append((left, text.strip()))
    return [' '.join(word for _, word in sorted(words)) for _, _, words in rows]


def parse_receipt(lines):
    items = []
    for raw in lines:
        line = ' '.join(raw.split())
        # Strip a rate separator only between a numeric quantity/weight and a price.
        line = re.sub(r'(\d(?:\.\d+)?(?:\s*(?:kg|g|ml|l))?)\s+@\s*(?=\d)', r'\1 ', line, flags=re.I)
        amount = _AMOUNT.search(line)
        if not amount or _SKIP.search(line):
            continue
        price = amount[1].replace(',', '')
        if not 0 < float(price) < 1e7:
            continue
        name = line[:amount.start()].strip()
        weight = _MEASURE.search(name)
        measure = weight[0] if weight else ''
        name = _MEASURE.sub(' ', name).strip()
        count = re.search(r'^(\d{1,3})\s*[x×]\s*|\s+(\d{1,3})\s*(?:pcs?|nos?|units?|[x×])(?=\s|\d|$)', name, re.I)
        quantity = 1
        if count:
            quantity = int(count[1] or count[2])
            name = name[:count.start()] + ' ' + name[count.end():]
        else:
            column = re.search(r'\s+(\d{1,3})(?:\.0{1,3})?(?:\s+\d+(?:\.\d{1,2})?)?$', name)
            if column and not weight:
                quantity = int(column[1])
                name = name[:column.start()]
        name = re.sub(r'(?:\s+\d+(?:\.\d+)?)+$', '', name.strip())
        name = re.sub(r'^\d+[\s.)-]+', '', name).strip(' .-:|')
        if not quantity or not 2 <= len(name) <= 60 or sum(c.isalpha() for c in name) < 2:
            continue
        items.append(dict(name=name, quantity=quantity, price=f'{float(price):.2f}', measure=measure))
        if len(items) == 80:
            break
    return items


def clean_image(upload):
    raw = upload.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('Upload a receipt smaller than 8 MB.')
    try:
        with Image.open(io.BytesIO(raw), formats=['JPEG', 'PNG', 'WEBP']) as source:
            if source.width * source.height > 25_000_000:
                raise ValueError('Use a receipt photo under 25 megapixels.')
            image = ImageOps.exif_transpose(source).convert('RGB')
            image.thumbnail((1800, 2500))
            output = io.BytesIO()
            image.save(output, format='PNG')
            return output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError('Choose a readable JPG, PNG or WebP receipt.') from exc


class ReceiptUnavailable(Exception):
    pass


def recognize(image):
    python = BASE / 'venv' / 'receipt' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    if not python.is_file():
        raise ReceiptUnavailable('PaddleOCR is not installed on this server.')
    if not _SLOT.acquire(blocking=False):
        raise ReceiptUnavailable('Another receipt is being read. Try again shortly.')
    try:
        # Only image bytes cross the process boundary. Keep the provider keys out of the worker.
        env = {k: os.environ[k] for k in ('PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TEMP', 'TMP',
                                         'APPDATA', 'LOCALAPPDATA', 'LD_LIBRARY_PATH') if k in os.environ}
        result = subprocess.run([str(python), str(BASE / 'scripts' / 'receipt_worker.py')],
                                env=env, input=image, capture_output=True, timeout=85, check=True)
        return group_lines(json.loads(result.stdout.splitlines()[-1]))
    except (OSError, subprocess.SubprocessError, IndexError, ValueError) as exc:
        raise ReceiptUnavailable('PaddleOCR could not process this image. Check the server setup or try a clearer photo.') from exc
    finally:
        _SLOT.release()
