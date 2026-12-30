from datetime import datetime, timedelta, timezone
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
    encrypt_secret,
    get_current_user,
    hash_password,
    mask_secret,
    verify_password,
)
from atlas_infra.database.models import BrokerCredential, Portfolio, RefreshTokenRecord, User
from atlas_infra.database.session import get_db
from atlas_infra.monitoring.audit import record_audit
from atlas_providers.broker.provider import SUPPORTED_PRIVATE_BROKERS

router = APIRouter(prefix="/api/v1", tags=["auth-and-broker"])


class RegisterReq(BaseModel):
    email: str = Field(min_length=4, max_length=255)
    fullName: str = Field(min_length=2, max_length=128)
    password: str = Field(min_length=8, max_length=128)


class LoginReq(BaseModel):
    email: str
    password: str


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

    user = User(email=email, full_name=req.fullName.strip(), password_hash=hash_password(req.password))
    db.add(user)
    await db.flush()

    default_pf = Portfolio(user_id=user.id, name="Primary Research Portfolio", cash_inr=1_000_000.0)
    db.add(default_pf)

    jti = str(uuid4())
    settings = get_settings()
    rt = RefreshTokenRecord(
        user_id=user.id,
        jti=jti,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
    )
    db.add(rt)
    await db.commit()
    await record_audit(db, user_id=user.id, action="USER_REGISTER", resource="users", ip_address=request.client.host if request.client else "local")

    return {
        "user": {"id": user.id, "email": user.email, "fullName": user.full_name},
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
        "user": {"id": user.id, "email": user.email, "fullName": user.full_name},
        "accessToken": create_access_token(user.id, user.email),
        "refreshToken": create_refresh_token(user.id, jti),
    }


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
    return {"id": user.id, "email": user.email, "fullName": user.full_name}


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
        raise HTTPException(status_code=400, detail="Must confirm private single-user use per DATA_POLICY.md")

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
        "policy": "PRIVATE_USE_ONLY",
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
            "policy": "PRIVATE_USE_ONLY",
            "createdAt": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.delete("/broker/credentials/{cred_id}")
async def delete_broker_credential(cred_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(BrokerCredential).where(BrokerCredential.id == cred_id, BrokerCredential.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Broker credential not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}
