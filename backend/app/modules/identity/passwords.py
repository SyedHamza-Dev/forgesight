from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

MIN_LENGTH = 12
MAX_LENGTH = 128

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    if not MIN_LENGTH <= len(password) <= MAX_LENGTH:
        raise ValueError(f"Password must be {MIN_LENGTH} to {MAX_LENGTH} characters.")
    return _hasher.hash(password)


# Verified when the email is unknown, so that both cases take similar time.
_DUMMY_HASH = _hasher.hash("no-user-has-this-password")


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except VerifyMismatchError:
        return False
    return password_hash is not None
