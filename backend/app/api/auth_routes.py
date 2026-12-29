from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api_schemas import LoginRequest, RegisterRequest, TokenResponse, UserPublic
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.db.models import User
from app.db.session import get_db
from app.services.report_service import record_audit_event

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


def _to_public(user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        login_id=user.login_id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,  # type: ignore[arg-type]
        department_slug=user.department_slug,
    )


def _next_citizen_login_id(db: Session) -> str:
    codes = db.scalars(select(User.login_id).where(User.login_id.like("CIT-%"))).all()
    max_num = 1001
    for code in codes:
        m = re.search(r"-(\d+)$", code)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"CIT-{max_num + 1}"


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    req: RegisterRequest,
    db: Annotated[Session, Depends(get_db)],
) -> TokenResponse:
    """Public registration — ALWAYS creates a 'citizen' role account."""
    clean_email = req.email.strip().lower()
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please provide a valid email address.",
        )

    existing = db.scalar(select(User).where(func.lower(User.email) == clean_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    try:
        user = User(
            login_id=_next_citizen_login_id(db),
            email=clean_email,
            password_hash=hash_password(req.password),
            full_name=req.full_name.strip(),
            role="citizen",  # Hard-enforced; client cannot self-assign admin
        )
        db.add(user)
        db.flush()

        record_audit_event(
            db,
            actor=user,
            action="auth.register",
            entity_type="user",
            entity_id=user.id,
            details={"login_id": user.login_id, "role": "citizen"},
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create account.",
        ) from exc

    token, expires_in = create_access_token(subject=user.id, role=user.role)
    return TokenResponse(access_token=token, expires_in=expires_in, user=_to_public(user))


@router.post("/login", response_model=TokenResponse)
def login(
    req: LoginRequest,
    db: Annotated[Session, Depends(get_db)],
) -> TokenResponse:
    """Authenticates via login_id OR email with bcrypt verification."""
    ident = req.identifier.strip().lower()
    user = db.scalar(
        select(User).where(
            or_(func.lower(User.email) == ident, func.lower(User.login_id) == ident),
            User.is_active.is_(True),
        )
    )
    if user is None or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid login credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    record_audit_event(
        db,
        actor=user,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        details={"login_id": user.login_id, "role": user.role},
    )
    db.commit()

    token, expires_in = create_access_token(subject=user.id, role=user.role)
    return TokenResponse(access_token=token, expires_in=expires_in, user=_to_public(user))


@router.get("/me", response_model=UserPublic)
def get_me(current_user: Annotated[User, Depends(get_current_user)]) -> UserPublic:
    return _to_public(current_user)
