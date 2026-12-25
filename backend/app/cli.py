"""Administration commands. Run from backend/: python -m app.cli create-admin"""

import argparse
import getpass
import sys

from sqlalchemy.orm import Session

from app.db import get_engine
from app.modules.identity import service as identity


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


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    parser.add_argument("command", choices=["create-admin"])
    parser.parse_args()
    return create_admin()


if __name__ == "__main__":
    sys.exit(main())
