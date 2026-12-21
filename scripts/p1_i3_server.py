"""Test-only HTTP adapters for the isolated P1-I3 harness. Never deploy this module."""
import os
from pathlib import Path

from fastapi import Depends
from sqlalchemy.orm import Session


def require_isolation():
    root = Path(os.environ.get('P1_ISOLATED_ROOT', '/')).resolve()
    if not root.name.startswith('shade-p1-i3-'):
        raise RuntimeError('The P1-I3 adapter requires a disposable test directory')
    for name in ('DB_DIR', 'KINBOTE_DATABASE_PATH', 'KINBOTE_CREDENTIAL_FILE', 'KINBOTE_CONFIG_FILE'):
        if name not in os.environ or not Path(os.environ[name]).resolve().is_relative_to(root):
            raise RuntimeError('P1-I3 paths must remain within the disposable test directory')


def shade_app():
    require_isolation()
    from auth import require_shade_admin
    from db import get_db
    from kinbote import probe_shelf
    from main import app

    @app.post('/library/__integration__/probe/{shelf_id}')
    async def probe(shelf_id: str, tenant: str = Depends(require_shade_admin), db: Session = Depends(get_db)):
        return await probe_shelf(db, shelf_id, authorized_tenant=tenant)

    return app


def kinbote_app():
    require_isolation()
    from kinbote.api import create_app
    from starlette.responses import JSONResponse

    app = create_app()
    calls = 0

    @app.middleware('http')
    async def count_private(request, call_next):
        nonlocal calls
        if request.url.path == '/__integration__/count':
            return JSONResponse({'calls': calls})
        if request.url.path.startswith('/v1/shelves/'):
            calls += 1
        return await call_next(request)

    return app


def seed():
    require_isolation()
    from auth import hash_password
    from db.session import session_factories
    from models import Shelf
    from sqlalchemy import text

    for tenant in ('andy', 'jamie'):
        with session_factories[tenant]() as db:
            salt, verifier = hash_password(os.environ['P1_TEST_PASSWORD'])
            db.execute(text(
                'INSERT INTO tenant_admin_auth (id, password_salt, password_verifier, session_version) '
                'VALUES (1, :salt, :verifier, 1)'
            ), {'salt': salt, 'verifier': verifier})
            db.add(Shelf(
                shelf_id='e5ca74fb-c549-4328-b8f5-3a9eff107f29' if tenant == 'andy'
                else 'e5ca74fb-c549-4328-b8f5-3a9eff107f30',
                common_name='study', is_physical_location=True, created_date='now', updated_date='now',
            ))
            db.commit()


if __name__ == '__main__':
    seed()
