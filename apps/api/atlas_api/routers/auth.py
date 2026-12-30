import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.config import get_settings
from atlas_api.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    decrypt_secret,
    encrypt_secret,
    get_current_user,
    hash_password,
    mask_secret,
    verify_password,
)
from atlas_infra.database.models import BrokerCredential, Portfolio, RefreshTokenRecord, User
from atlas_infra.database.session import get_db
from atlas_infra.monitoring.audit import record_audit
from atlas_providers.broker.adapters import fyers_adapter, groww_adapter, upstox_adapter
from atlas_providers.broker.provider import SUPPORTED_PRIVATE_BROKERS

router = APIRouter(prefix="/api/v1", tags=["auth-and-broker"])


class RegisterReq(BaseModel):
    email: str = Field(min_length=4, max_length=255)
    fullName: str = Field(min_length=2, max_length=128)
    password: str = Field(min_length=8, max_length=128)
    depthPreference: Literal["beginner", "pro"] = "beginner"


class LoginReq(BaseModel):
    email: str
    password: str


class RecoverReq(BaseModel):
    email: str
    recoveryCode: str
    newPassword: str = Field(min_length=8, max_length=128)


class PrefReq(BaseModel):
    depthPreference: Literal["beginner", "pro"]
    publicModePref: bool = False


class RefreshReq(BaseModel):
    refreshToken: str


class BrokerCredReq(BaseModel):
    brokerName: str
    label: str = "Primary Private Account"
    apiKey: str = Field(min_length=4)
    accessToken: str = Field(min_length=4)
    privateUseConfirmed: bool = True


@router.post("/auth/register", status_code=201)
async def register(req: RegisterReq, request: Request, db: AsyncSession = Depends(get_db)):
    email = req.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    recovery_plain = f"ATLAS-{secrets.token_hex(4).upper()}-{secrets.token_hex(4).upper()}"
    user = User(
        email=email,
        full_name=req.fullName.strip(),
        password_hash=hash_password(req.password),
        recovery_code_hash=hash_password(recovery_plain),
        depth_preference=req.depthPreference,
    )
    db.add(user)
    await db.flush()

    db.add(Portfolio(user_id=user.id, name="Primary Research Portfolio", cash_inr=1_000_000.0))
    jti = str(uuid4())
    settings = get_settings()
    db.add(
        RefreshTokenRecord(
            user_id=user.id,
            jti=jti,
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
        )
    )
    await db.commit()
    await record_audit(db, user_id=user.id, action="USER_REGISTER", resource="users", ip_address=request.client.host if request.client else "local")

    return {
        "user": {"id": user.id, "email": user.email, "fullName": user.full_name, "depthPreference": user.depth_preference},
        "recoveryCode": recovery_plain,
        "accessToken": create_access_token(user.id, user.email),
        "refreshToken": create_refresh_token(user.id, jti),
    }


@router.post("/auth/login")
async def login(req: LoginReq, request: Request, db: AsyncSession = Depends(get_db)):
    email = req.email.strip().lower()
    res = await db.execute(select(User).where(User.email == email))
    user = res.scalar_one_or_none()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    jti = str(uuid4())
    settings = get_settings()
    db.add(
        RefreshTokenRecord(
            user_id=user.id,
            jti=jti,
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
        )
    )
    await db.commit()
    await record_audit(db, user_id=user.id, action="USER_LOGIN", resource="auth", ip_address=request.client.host if request.client else "local")

    return {
        "user": {"id": user.id, "email": user.email, "fullName": user.full_name, "depthPreference": user.depth_preference},
        "accessToken": create_access_token(user.id, user.email),
        "refreshToken": create_refresh_token(user.id, jti),
    }


@router.post("/auth/recover")
async def recover_password(req: RecoverReq, request: Request, db: AsyncSession = Depends(get_db)):
    email = req.email.strip().lower()
    res = await db.execute(select(User).where(User.email == email))
    user = res.scalar_one_or_none()
    if not user or not user.recovery_code_hash or not verify_password(req.recoveryCode.strip(), user.recovery_code_hash):
        raise HTTPException(status_code=401, detail="Invalid email or recovery code")
    user.password_hash = hash_password(req.newPassword)
    new_recovery = f"ATLAS-{secrets.token_hex(4).upper()}-{secrets.token_hex(4).upper()}"
    user.recovery_code_hash = hash_password(new_recovery)
    await db.commit()
    await record_audit(db, user_id=user.id, action="PASSWORD_RECOVERED", resource="auth", ip_address=request.client.host if request.client else "local")
    return {"recovered": True, "newRecoveryCode": new_recovery}


@router.post("/auth/refresh")
async def refresh(req: RefreshReq, db: AsyncSession = Depends(get_db)):
    payload = decode_token(req.refreshToken, expected_type="refresh")
    jti = payload.get("jti")
    user_id = payload.get("sub")
    res = await db.execute(select(RefreshTokenRecord).where(RefreshTokenRecord.jti == jti))
    rec = res.scalar_one_or_none()
    if not rec or rec.revoked:
        raise HTTPException(status_code=401, detail="Refresh token revoked or invalid")
    rec.revoked = True
    u_res = await db.execute(select(User).where(User.id == user_id))
    user = u_res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    new_jti = str(uuid4())
    settings = get_settings()
    db.add(
        RefreshTokenRecord(
            user_id=user.id,
            jti=new_jti,
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
        )
    )
    await db.commit()
    return {
        "accessToken": create_access_token(user.id, user.email),
        "refreshToken": create_refresh_token(user.id, new_jti),
    }


@router.get("/auth/me")
async def me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "fullName": user.full_name,
        "depthPreference": user.depth_preference,
        "publicModePref": user.public_mode_pref,
    }


@router.patch("/auth/preferences")
async def update_preferences(req: PrefReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    user.depth_preference = req.depthPreference
    user.public_mode_pref = req.publicModePref
    await db.commit()
    return {"depthPreference": user.depth_preference, "publicModePref": user.public_mode_pref}


@router.get("/broker/oauth-url")
async def get_broker_oauth_url(broker: str, client_id: str, redirect_uri: str = "http://127.0.0.1:3010/app"):
    b = broker.strip().lower()
    if b == "upstox":
        return {"broker": "upstox", "authorizeUrl": upstox_adapter.get_authorize_url(client_id=client_id, redirect_uri=redirect_uri)}
    if b == "fyers":
        return {"broker": "fyers", "authorizeUrl": fyers_adapter.get_authorize_url(client_id=client_id, redirect_uri=redirect_uri)}
    raise HTTPException(status_code=400, detail="OAuth dialog helper supports 'upstox' or 'fyers'")


@router.post("/broker/credentials", status_code=201)
async def add_broker_credential(
    req: BrokerCredReq,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    key = req.brokerName.strip().lower()
    if key not in SUPPORTED_PRIVATE_BROKERS:
        raise HTTPException(status_code=400, detail=f"Unsupported broker. Permitted: {list(SUPPORTED_PRIVATE_BROKERS.keys())}")
    if not req.privateUseConfirmed:
        raise HTTPException(status_code=400, detail="Must confirm private single-user use per SOURCES.md")

    cred = BrokerCredential(
        user_id=user.id,
        broker_name=key,
        label=req.label,
        encrypted_api_key=encrypt_secret(req.apiKey),
        encrypted_access_token=encrypt_secret(req.accessToken),
        masked_key=mask_secret(req.apiKey),
        private_use_confirmed=True,
    )
    db.add(cred)
    await db.commit()
    await record_audit(db, user_id=user.id, action="BROKER_CRED_ATTACHED", resource=key, ip_address=request.client.host if request.client else "local")
    return {
        "id": cred.id,
        "brokerName": cred.broker_name,
        "label": cred.label,
        "maskedKey": cred.masked_key,
        "policy": "PRIVATE_USE_ONLY_READ_ONLY",
    }


@router.get("/broker/credentials")
async def list_broker_credentials(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(BrokerCredential).where(BrokerCredential.user_id == user.id))
    rows = res.scalars().all()
    return [
        {
            "id": r.id,
            "brokerName": r.broker_name,
            "label": r.label,
            "maskedKey": r.masked_key,
            "policy": "PRIVATE_USE_ONLY_READ_ONLY",
            "createdAt": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/broker/holdings/{cred_id}")
async def sync_broker_holdings(cred_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(BrokerCredential).where(BrokerCredential.id == cred_id, BrokerCredential.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Broker credential not found")
    token = decrypt_secret(row.encrypted_access_token)
    api_key = decrypt_secret(row.encrypted_api_key)
    try:
        if row.broker_name == "groww":
            return await groww_adapter.get_holdings(token)
        if row.broker_name == "upstox":
            return await upstox_adapter.get_holdings(token)
        if row.broker_name == "fyers":
            return await fyers_adapter.get_holdings(f"{api_key}:{token}")
        return {"status": "needs_connection", "requiresReconnect": False, "detail": f"Live holdings sync not yet enabled for {row.broker_name}"}
    except Exception as exc:
        return {"status": "connection_error", "requiresReconnect": True, "detail": str(exc), "holdings": []}


@router.get("/privacy/export")
async def export_my_data(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """DPDP Act Data Portability export: returns all user records excluding hashed secrets & encrypted tokens."""
    from atlas_infra.database.models import Holding, JournalEntry, Portfolio, PriceAlert, ResearchTrail, ThesisRecord, WatchlistItem
    pfs = (await db.execute(select(Portfolio).where(Portfolio.user_id == user.id))).scalars().all()
    hlds = (await db.execute(select(Holding).where(Holding.user_id == user.id))).scalars().all()
    jrn = (await db.execute(select(JournalEntry).where(JournalEntry.user_id == user.id))).scalars().all()
    ths = (await db.execute(select(ThesisRecord).where(ThesisRecord.user_id == user.id))).scalars().all()
    wls = (await db.execute(select(WatchlistItem).where(WatchlistItem.user_id == user.id))).scalars().all()
    alr = (await db.execute(select(PriceAlert).where(PriceAlert.user_id == user.id))).scalars().all()
    trl = (await db.execute(select(ResearchTrail).where(ResearchTrail.user_id == user.id))).scalars().all()
    return {
        "exportedAt": datetime.now(timezone.utc).isoformat(),
        "profile": {"id": user.id, "email": user.email, "fullName": user.full_name, "depthPreference": user.depth_preference},
        "portfolios": [{"id": p.id, "name": p.name, "cashInr": p.cash_inr} for p in pfs],
        "holdings": [{"instrumentId": h.instrument_id, "quantity": h.quantity, "averagePrice": h.average_price} for h in hlds],
        "journalTrades": [{"instrumentId": j.instrument_id, "setupTag": j.setup_tag, "pnlInr": j.pnl_inr, "notes": j.thesis} for j in jrn],
        "theses": [{"instrumentId": t.instrument_id, "title": t.title, "rationale": t.rationale, "status": t.status} for t in ths],
        "watchlist": [{"instrumentId": w.instrument_id, "note": w.note} for w in wls],
        "alerts": [{"instrumentId": a.instrument_id, "condition": a.condition, "targetPrice": a.target_price} for a in alr],
        "trails": [{"id": tr.id, "title": tr.title} for tr in trl],
    }


@router.delete("/privacy/delete-account")
async def delete_my_account(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """DPDP Act Right to Erasure: permanently removes user account and cascading child records."""
    await db.delete(user)
    await db.commit()
    return {"deleted": True, "userId": user.id}


@router.delete("/broker/credentials/{cred_id}")
async def delete_broker_credential(cred_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(BrokerCredential).where(BrokerCredential.id == cred_id, BrokerCredential.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Broker credential not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}
