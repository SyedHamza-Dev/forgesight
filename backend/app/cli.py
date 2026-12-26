"""Administration commands. Run from backend/:

python -m app.cli create-admin
python -m app.cli create-ingest-key NAME
python -m app.cli revoke-ingest-key NAME
"""

import argparse
import getpass
import sys

from sqlalchemy.orm import Session

from app.db import get_engine
from app.modules.identity import service as identity
from app.modules.identity import service_credentials


def create_admin() -> int:
    email = input("Email: ")
    display_name = input("Name: ")
    password = getpass.getpass("Password (not shown): ")
    if getpass.getpass("Repeat password: ") != password:
        print("Passwords do not match.", file=sys.stderr)
        return 1

    with Session(get_engine()) as db:
        try:
            identity.create_user(
                db,
                email=email,
                display_name=display_name,
                password=password,
                role="admin",
                actor_type="cli",
            )
        except ValueError as error:
            print(error, file=sys.stderr)
            return 1
        db.commit()
    print("Admin created.")
    return 0


def create_ingest_key(name: str) -> int:
    with Session(get_engine()) as db:
        try:
            key = service_credentials.create(db, name=name, scope="ingest")
        except ValueError as error:
            print(error, file=sys.stderr)
            return 1
        db.commit()
    print(f"Ingest key for {name!r}. It is shown once and cannot be recovered:")
    print(key)
    return 0


def revoke_ingest_key(name: str) -> int:
    with Session(get_engine()) as db:
        if not service_credentials.revoke(db, name=name):
            print(f"No active credential named {name!r}.", file=sys.stderr)
            return 1
        db.commit()
    print(f"Revoked {name!r}.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create-admin", help="create an admin user (prompts)")
    for command in ("create-ingest-key", "revoke-ingest-key"):
        commands.add_parser(command).add_argument("name", help="for example: replayer")
    args = parser.parse_args()

    if args.command == "create-admin":
        return create_admin()
    if args.command == "create-ingest-key":
        return create_ingest_key(args.name)
    return revoke_ingest_key(args.name)


if __name__ == "__main__":
    sys.exit(main())
