from pathlib import Path


def resolve_mdb_path(mdb_path, app_root):
    source = Path(mdb_path) if mdb_path is not None else (
        Path(app_root).resolve().parent / "mantis-old/Mantis/Mantis.mdb"
    )
    source = source.expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(
            f"MDB legacy non trovato: {source}. Specifica un percorso valido con --mdb."
        )
    return source
