from django.apps import AppConfig
from django.db.backends.signals import connection_created


def _tune_sqlite(sender, connection, **kwargs):
    """Enable WAL mode on every new SQLite connection."""
    if connection.vendor != "sqlite":
        return
    try:
        with connection.cursor() as cursor:
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
    except Exception:
        pass


class VisualizerConfig(AppConfig):
    name = 'visualizer'

    def ready(self):
        """Perform system-wide optimizations on startup.

        Previously this opened a DB cursor directly inside ready(), which
        Django flags with "Accessing the database during app initialization
        is discouraged" and which only tuned the first connection. Hooking
        the connection_created signal applies the PRAGMAs to every
        connection without touching the DB at import time.
        """
        connection_created.connect(_tune_sqlite, dispatch_uid="visualizer_sqlite_tuning")
