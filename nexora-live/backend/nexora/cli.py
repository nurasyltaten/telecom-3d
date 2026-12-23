"""Operator commands: python -m nexora.cli reset-password user@example.com"""
import argparse
import asyncio
import getpass
import sys

from sqlalchemy import delete, select

from .db import Session, engine
from .models import AuthSession, User
from .services.auth import hash_password


async def reset(email: str, password: str) -> int:
    async with Session() as db:
        user = await db.scalar(select(User).where(User.email == email.lower()))
        if not user:
            print("Пользователь не найден", file=sys.stderr)
            return 1
        user.password_hash = await hash_password(password)
        await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
        await db.commit()
    await engine.dispose()
    print("Пароль изменён, все сессии закрыты")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(prog="nexora")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("reset-password").add_argument("email")
    args = p.parse_args()
    pw = getpass.getpass("Новый пароль (от 10 символов): ")
    if len(pw) < 10:
        print("Слишком короткий пароль", file=sys.stderr)
        return 1
    return asyncio.run(reset(args.email, pw))


if __name__ == "__main__":
    sys.exit(main())
