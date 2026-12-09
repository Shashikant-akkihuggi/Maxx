"""Server-side persistence: connection/session management and migrations.

Cloud Firestore is the canonical cloud store. This layer holds server-only
metadata (session records, sync bookkeeping); the desktop's SQLite store is
separate and never accessed from here.
"""
