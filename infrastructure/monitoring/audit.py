from sqlalchemy.ext.asyncio import AsyncSession
from atlas_infra.database.models import AuditLog


async def record_audit(
    db: AsyncSession,
    *,
    user_id: str,
    action: str,
    resource: str,
    detail: str = "",
    ip_address: str = "local",
) -> None:
    entry = AuditLog(
        user_id=user_id,
        action=action,
        resource=resource,
        detail=detail,
        ip_address=ip_address,
    )
    db.add(entry)
    await db.commit()
