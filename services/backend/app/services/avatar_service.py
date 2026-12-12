from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image, UnidentifiedImageError

AVATAR_DIR = Path("uploads/avatars")
AVATAR_URL_PREFIX = "/uploads/avatars/"
# Limit decoded pixel memory even for very small compressed uploads.
MAX_AVATAR_DIMENSION = 4096


def is_valid_avatar(contents: bytes, content_type: str | None) -> bool:
    expected_format = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}.get(content_type)
    if expected_format is None:
        return False
    try:
        with Image.open(BytesIO(contents)) as image:
            if image.format != expected_format or max(image.size) > MAX_AVATAR_DIMENSION:
                return False
            image.verify()
        # Verify checks structure; load also rejects truncated pixel data.
        with Image.open(BytesIO(contents)) as image:
            image.load()
        return True
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        return False


def delete_local_avatar(avatar_url: str | None) -> None:
    if avatar_url is None:
        return

    path = urlparse(avatar_url).path

    if not path.startswith((AVATAR_URL_PREFIX, "/api" + AVATAR_URL_PREFIX)):
        # External avatar, e.g. Google.
        return

    filename = Path(path).name
    avatar_path = AVATAR_DIR / filename

    avatar_path.unlink(missing_ok=True)
