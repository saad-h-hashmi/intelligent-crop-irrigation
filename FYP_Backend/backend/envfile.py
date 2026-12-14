"""Reads private settings (such as the Gemini key) from the file `.env` next to manage.py.

The file holds lines like `GEMINI_API_KEY=...`. It stays on the laptop: .gitignore keeps it off GitHub,
and nothing in it is ever sent to the website. No extra package is needed.

A value already set in Windows (System Properties, `setx`, or `set` in the same window) is kept, so the
file never overrides a setting made on purpose.
"""
import os


def read_env_file(path):
    """{NAME: value} from a .env file; {} if there is no file. Skips blank lines and # comments."""
    try:
        with open(path, encoding="utf-8-sig") as f:   # -sig: Notepad may save a hidden BOM first
            lines = f.read().splitlines()
    except (OSError, UnicodeDecodeError):
        return {}
    values = {}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name, value = name.strip(), value.strip()
        if name.lower().startswith("set "):          # also accept Windows-style "set NAME=value"
            name = name[4:].strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1].strip()
        if name:
            values[name] = value
    return values


def load_env_file(path, environ=None):
    """Put the file's values into the environment where nothing is set yet. Returns the names it set."""
    environ = os.environ if environ is None else environ
    applied = []
    for name, value in read_env_file(path).items():
        if not environ.get(name):
            environ[name] = value
            applied.append(name)
    return applied
