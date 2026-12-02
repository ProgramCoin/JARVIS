# Exceptions shared across service.py and retrieval.py, translated into
# HTTP responses in routes.py.


class ProfileNotFoundError(Exception):
    pass


class ProfileNotReadyError(Exception):
    pass


class ResearchInProgressError(Exception):
    pass
