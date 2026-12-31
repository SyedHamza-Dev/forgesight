"""Administration commands. Run from backend/:

python -m app.cli create-admin
python -m app.cli create-ingest-key NAME
python -m app.cli revoke-ingest-key NAME
python -m app.cli import-documents [FOLDER]
python -m app.cli demo [--api-url URL]
python -m app.cli prepare-public-demo
"""

import argparse
import getpass
import sys
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.orm import Session

from app import demo, public_demo
from app.config import get_settings
from app.db import get_engine
from app.modules.identity import service as identity
from app.modules.identity import service_credentials
from app.modules.knowledge import importer
from app.modules.knowledge.embeddings import EmbeddingUnavailable, OllamaEmbedder
from app.replayer import HttpSender, ReplayError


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


def import_documents(folder: Path) -> int:
    try:
        parsed = importer.parse_folder(folder)
    except (importer.DocumentError, OSError) as error:
        print(f"Nothing imported. {error}", file=sys.stderr)
        return 1
    with Session(get_engine()) as db:
        results = importer.import_documents(db, parsed)
        db.commit()
        for result in results:
            print(f"{result.document_id}: {result.status}, {result.passages} passages")
        embedder = OllamaEmbedder()
        try:
            embedded = importer.embed_passages(db, embedder)
        except EmbeddingUnavailable as error:
            db.rollback()
            print(f"No embeddings, search uses keywords only: {error}", file=sys.stderr)
            return 0
        db.commit()
    print(f"Embedded {embedded} passages with {embedder.model}.")
    return 0


def play_demo(api_url: str) -> int:
    """Replay a real leak with a key that lives only as long as the demonstration."""
    name = f"demo-{datetime.now(UTC):%Y%m%d-%H%M%S}"
    with Session(get_engine()) as db:
        key = service_credentials.create(db, name=name, scope="ingest")
        db.commit()
    print("Open ForgeSight in a browser and watch the machine. Ctrl+C stops the demonstration.")
    print("Historical readings of 15 July 2020, not live equipment. It takes under four minutes.")
    try:
        demo.play(HttpSender(api_url, key))
    except ReplayError as error:
        print(error, file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("Stopped. The readings already sent stay stored.")
        return 130
    finally:
        with Session(get_engine()) as db:
            service_credentials.revoke(db, name=name)
            db.commit()
    print("Done. Two minutes from now ForgeSight shows the longest replay again, if there is one.")
    return 0


def prepare_public_demo() -> int:
    # It disables every other account, so it must not run by mistake where people work.
    if not get_settings().public_demo:
        print("Nothing changed: PUBLIC_DEMO is not set for this database.", file=sys.stderr)
        return 1
    with Session(get_engine()) as db:
        public_demo.prepare(db)
        db.commit()
    print("Ready: only the guest can enter, and only to look.")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create-admin", help="create an admin user (prompts)")
    for command in ("create-ingest-key", "revoke-ingest-key"):
        commands.add_parser(command).add_argument("name", help="for example: replayer")
    commands.add_parser("import-documents", help="import Markdown documents").add_argument(
        "folder", nargs="?", type=Path, default=importer.DEMO_DIR
    )
    commands.add_parser("demo", help="replay a real air leak while you watch").add_argument(
        "--api-url", default="http://127.0.0.1:8000"
    )
    commands.add_parser(
        "prepare-public-demo", help="leave only the guest account (needs PUBLIC_DEMO)"
    )
    args = parser.parse_args(argv)

    if args.command == "create-admin":
        return create_admin()
    if args.command == "create-ingest-key":
        return create_ingest_key(args.name)
    if args.command == "import-documents":
        return import_documents(args.folder)
    if args.command == "demo":
        return play_demo(args.api_url)
    if args.command == "prepare-public-demo":
        return prepare_public_demo()
    return revoke_ingest_key(args.name)


if __name__ == "__main__":
    sys.exit(main())
