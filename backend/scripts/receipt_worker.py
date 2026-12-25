"""Run with the dedicated receipt interpreter. Setup downloads model files once."""
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import tarfile
from urllib.request import urlopen

ROOT = Path(sys.prefix) / 'models'
MODELS = {
    'PP-OCRv5_mobile_det': '50446e5d01ac2a73d5319c89513281f6578414c888c602f9af13f93feefffc58',
    'en_PP-OCRv5_mobile_rec': 'e595b4cf2ffad19fbb5a61ba345d63939577a3ab8717b6e5995642590c9101b4',
}
FILES = ['inference.json', 'inference.pdiparams', 'inference.yml']


def setup():
    base = 'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/'
    for model, checksum in MODELS.items():
        archive = Path(sys.prefix) / (model + '.tar')
        if archive.is_file():
            data = archive.read_bytes()
        else:
            with urlopen(base + model + '_infer.tar', timeout=90) as stream:
                data = stream.read(20_000_000)
        if hashlib.sha256(data).hexdigest() != checksum:
            raise ValueError('Unexpected archive for ' + model)
        directory = ROOT / model
        directory.mkdir(parents=True, exist_ok=True)
        with tarfile.open(fileobj=io.BytesIO(data)) as tar:
            for name in FILES:
                with tar.extractfile(model + '_infer/' + name) as source:
                    (directory / name).write_bytes(source.read())
        print('Prepared', model)


def read(image):
    if not all((ROOT / model / name).is_file() for model in MODELS for name in FILES):
        raise RuntimeError('Run receipt_worker.py --setup first.')
    os.environ['PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK'] = 'True'
    os.environ['PADDLE_PDX_CACHE_HOME'] = str(Path(sys.prefix) / 'paddlex-cache')
    os.environ['HOME'] = sys.prefix
    if os.name == 'nt':
        # Load the venv's OpenMP runtime before Paddle imports its native libraries.
        import ctypes
        os.environ['USERPROFILE'] = sys.prefix
        dll_path = os.add_dll_directory(str(Path(sys.prefix) / 'Lib/site-packages/paddle/libs'))
        ctypes.WinDLL(str(Path(sys.prefix) / 'vcomp140.dll'))
    os.environ['FLAGS_use_mkldnn'] = '0'
    import cv2
    import numpy as np
    from paddleocr import PaddleOCR

    detection, recognition = MODELS
    pipeline = PaddleOCR(
        text_detection_model_name=detection, text_detection_model_dir=str(ROOT / detection),
        text_recognition_model_name=recognition, text_recognition_model_dir=str(ROOT / recognition),
        use_doc_orientation_classify=False, use_doc_unwarping=False, use_textline_orientation=False,
        device='cpu', cpu_threads=2, enable_mkldnn=False, text_det_limit_side_len=1600, text_det_limit_type='max',
    )
    pixels = cv2.imdecode(np.frombuffer(image, dtype=np.uint8), cv2.IMREAD_COLOR)
    page = pipeline.predict(pixels)[0]
    return list(zip(page['rec_texts'], map(float, page['rec_scores']), page['rec_boxes'].tolist()))


if __name__ == '__main__':
    if sys.argv[1:] == ['--setup']:
        setup()
    else:
        print(json.dumps(read(sys.stdin.buffer.read())))
