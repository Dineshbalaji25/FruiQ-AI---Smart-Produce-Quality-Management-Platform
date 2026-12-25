import io
import os
from pathlib import Path

import pytest
from PIL import Image, ImageDraw, ImageFont

from app import create_app
from app.config import TestingConfig
from app.services import receipts
from app.services.receipts import group_lines, parse_receipt


def test_receipt_rows_group_by_position_and_ignore_headers_and_totals():
    rows = group_lines([
        ('2', .90, [250, 90, 280, 112]), ('42.00', .95, [350, 87, 430, 110]),
        ('FRUIT MART', .97, [0, 6, 70, 26]), ('Banana', .98, [20, 86, 150, 110]),
        ('Apple', .91, [20, 126, 150, 154]), ('99.50', .97, [350, 128, 420, 151]),
        ('TOTAL 141.50', .96, [40, 168, 290, 188]),
        ('Not read', .1, [100, 220, 290, 240]),
    ])
    assert rows[1] == 'Banana 2 42.00'
    assert parse_receipt(rows) == [
        dict(name='Banana', quantity=2, price='42.00', measure=''),
        dict(name='Apple', quantity=1, price='99.50', measure=''),
    ]


def test_indian_bill_formats_do_not_turn_weights_or_unit_prices_into_counts():
    result = parse_receipt(['GSTIN 01129224', 'Item Qty Rate Amount', '2 x MILK 34.00 68.00',
                            'Tomato 0.750 kg 40.00 Rs. 30.00', 'Mango 3 pcs 50 150',
                            'Banana 4 x 5.00 20.00', 'Chips 50g 10.00', 'CGST 2.50',
                            'Discount 5.00', 'Paid by UPI 278.00', 'Phone 9999999999',
                            'Grand total ₹278.00', '12/06/2026 10:00', 'Rice ₹1,200.00'])
    assert [(r['name'], r['quantity'], r['price'], r['measure']) for r in result] == [
        ('MILK', 2, '68.00', ''), ('Tomato', 1, '30.00', '0.750 kg'),
        ('Mango', 3, '150.00', ''), ('Banana', 4, '20.00', ''),
        ('Chips', 1, '10.00', '50g'), ('Rice', 1, '1200.00', ''),
    ]


def test_unit_price_columns_and_common_quantity_formats():
    rows = parse_receipt(['Beans 3 22 66', 'Carrot 2 @ 50.00 100.00', 'Pear 2.00 19.50 39.00',
                          'Potatoes 0.750 kg @ 40.00 30.00', 'shopper@example.org 275.00'])
    assert [(item['name'], item['quantity']) for item in rows] == [
        ('Beans', 3), ('Carrot', 2), ('Pear', 2), ('Potatoes', 1)]


def test_worker_receives_image_without_server_credentials(tmp_path, monkeypatch):
    monkeypatch.setattr(receipts, 'BASE', tmp_path)
    python = tmp_path / 'venv/receipt' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    python.parent.mkdir(parents=True)
    python.touch()
    monkeypatch.setenv('Groq', 'sensitive')
    monkeypatch.setenv('JWT_SECRET_KEY', 'sensitive')

    def run(args, **kwargs):
        assert args[0] == str(python)
        assert kwargs['input'] == b'image'
        assert 'sensitive' not in kwargs['env'].values()
        return receipts.subprocess.CompletedProcess(args, 0, stdout=b'[]')

    monkeypatch.setattr(receipts.subprocess, 'run', run)
    assert receipts.recognize(b'image') == []


@pytest.fixture
def client():
    return create_app(TestingConfig).test_client()


def photo():
    buffer = io.BytesIO()
    Image.new('RGB', (80, 100), 'white').save(buffer, 'PNG')
    buffer.seek(0)
    return {'image': (buffer, 'bill.png')}


def test_local_only_and_no_raw_text_or_personal_data_returned(client, monkeypatch):
    def recognize(image):
        assert image.startswith(b'\x89PNG')
        return ['Tel: 9988776655', 'Email shopper@example.org', 'Pear 18.00', 'GST 0.50']
    monkeypatch.setattr('app.routes.kitchen_routes.recognize', recognize)
    monkeypatch.setattr('requests.sessions.Session.request', lambda *a, **k: pytest.fail('External request'))
    response = client.post('/api/v1/kitchen/receipt', data=photo())
    assert response.status_code == 200
    assert response.json == {'items': [dict(name='Pear', quantity=1, price='18.00', measure='')]}


def test_invalid_image_and_empty_results_handled(client, monkeypatch):
    url = '/api/v1/kitchen/receipt'
    assert client.post(url, data={}).status_code == 400
    assert client.post(url, data={'image': (io.BytesIO(b'junk'), 'fake.png')}).status_code == 400
    monkeypatch.setattr('app.routes.kitchen_routes.recognize', lambda image: ['Credit card', 'Subtotal 5.00'])
    assert client.post(url, data=photo()).status_code == 422


@pytest.mark.skipif(os.environ.get('FRUIQ_TEST_OCR') != '1', reason='Requires local PaddleOCR models')
def test_paddleocr_photo_to_review_rows(client):
    image = Image.new('RGB', (900, 640), 'white')
    draw = ImageDraw.Draw(image)
    windows_font = Path(os.environ.get('SystemRoot', 'C:/Windows')) / 'Fonts' / 'consola.ttf'
    font = ImageFont.truetype(windows_font if windows_font.is_file() else 'DejaVuSansMono.ttf', 34)
    rows = ['FRESH MARKET', 'Item               Qty     Amount',
            'Banana              2       42.00', 'Tomato              3       55.00',
            'Apple               1       99.50', 'Milk                1       24.00',
            'Total                      220.50']
    for index, row in enumerate(rows):
        draw.text((56, 40 + index * 78), row, font=font, fill='black')
    buffer = io.BytesIO()
    image.save(buffer, 'PNG')
    buffer.seek(0)
    result = client.post('/api/v1/kitchen/receipt', data={'image': (buffer, 'sample.png')})
    assert result.status_code == 200, result.json
    assert [(r['name'], r['quantity']) for r in result.json['items']] == [
        ('Banana', 2), ('Tomato', 3), ('Apple', 1), ('Milk', 1)]
