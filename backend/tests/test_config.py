"""Exercise the same import-time configuration as python wsgi.py with fake keys."""
from pathlib import Path
import runpy
import shutil

import pytest

from app import config


@pytest.fixture
def load_config(tmp_path, monkeypatch):
    for name in ('SECRET_KEY', 'JWT_SECRET_KEY', 'DATABASE_URL'):
        monkeypatch.delenv(name, raising=False)
    path = tmp_path / 'backend' / 'app' / 'config.py'
    path.parent.mkdir(parents=True)
    shutil.copyfile(config.__file__, path)
    monkeypatch.chdir(tmp_path / 'backend')
    return lambda: runpy.run_path(str(path))['Config']


def test_direct_start_reads_root_signing_keys_only(load_config, tmp_path):
    (tmp_path / '.env').write_text(
        'SECRET_KEY=local-session\nJWT_SECRET_KEY=local-token\nDATABASE_URL=unrelated')
    settings = load_config()
    assert settings.SECRET_KEY == 'local-session'
    assert settings.JWT_SECRET_KEY == 'local-token'
    assert settings.SQLALCHEMY_DATABASE_URI == 'sqlite:///fruiq.db'


def test_deployment_secrets_override_local_files(load_config, tmp_path, monkeypatch):
    (tmp_path / '.env').write_text('SECRET_KEY=root-session\nJWT_SECRET_KEY=root-token')
    (tmp_path / 'backend' / '.env').write_text('SECRET_KEY=backend-session\nJWT_SECRET_KEY=backend-token')
    settings = load_config()
    assert settings.SECRET_KEY == 'backend-session'
    assert settings.JWT_SECRET_KEY == 'backend-token'
    monkeypatch.setenv('SECRET_KEY', 'host-session')
    monkeypatch.setenv('JWT_SECRET_KEY', 'host-token')
    settings = load_config()
    assert settings.SECRET_KEY == 'host-session'
    assert settings.JWT_SECRET_KEY == 'host-token'


def test_missing_or_blank_signing_keys_get_independent_temporary_values(load_config, tmp_path):
    (tmp_path / '.env').write_text('SECRET_KEY=\nJWT_SECRET_KEY=\n')
    first, second = load_config(), load_config()
    assert first.SECRET_KEY and first.JWT_SECRET_KEY
    assert first.SECRET_KEY != first.JWT_SECRET_KEY
    assert first.SECRET_KEY != second.SECRET_KEY
    assert first.JWT_SECRET_KEY != second.JWT_SECRET_KEY
