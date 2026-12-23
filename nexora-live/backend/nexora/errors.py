class DomainError(Exception):
    """A rule of the product was broken. The API layer turns it into a response."""

    status = 400

    def __init__(self, code: str, message: str, status: int | None = None):
        super().__init__(message)
        self.code, self.message = code, message
        if status:
            self.status = status


class NotFound(DomainError):
    def __init__(self, message: str = "Не найдено"):
        super().__init__("not_found", message, 404)


class Conflict(DomainError):
    def __init__(self, code: str, message: str):
        super().__init__(code, message, 409)
