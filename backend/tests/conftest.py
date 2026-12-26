import os

# Desk tests exercise the maths, not sign-in. test_auth.py switches the check back on.
os.environ.setdefault("AUTH_DISABLED", "1")
