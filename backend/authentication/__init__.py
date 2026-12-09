"""Firebase ID-token verification and request-scoped identity.

The API never trusts the client: every protected request is verified here before
any handler runs (ARCHITECTURE.md §4).
"""
