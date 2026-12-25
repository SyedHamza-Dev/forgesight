from argon2 import PasswordHasher

MIN_LENGTH = 12
MAX_LENGTH = 128

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    if not MIN_LENGTH <= len(password) <= MAX_LENGTH:
        raise ValueError(f"Password must be {MIN_LENGTH} to {MAX_LENGTH} characters.")
    return _hasher.hash(password)
