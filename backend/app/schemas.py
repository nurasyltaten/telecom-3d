from pydantic import BaseModel, Field, field_validator
import re

PHONE_RE = re.compile(r"^\+7\s?\d{3}\s?\d{3}\s?\d{2}\s?\d{2}$")


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=200)


class SubscriberCreate(BaseModel):
    full_name: str = Field(min_length=3, max_length=120)
    phone_number: str = Field(min_length=10, max_length=20)
    tariff_id: int = Field(gt=0)
    reg_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    address: str = Field(min_length=3, max_length=200)
    balance: int = Field(ge=0)

    @field_validator("phone_number")
    @classmethod
    def valid_phone(cls, value: str) -> str:
        normalized = re.sub(r"[()]", "", value.strip())
        if not PHONE_RE.match(normalized):
            raise ValueError("Телефон +7 XXX XXX XX XX форматында болуы керек")
        return normalized


class TariffCreate(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    monthly_fee: int = Field(ge=0)
    description: str = Field(min_length=2, max_length=300)


class PaymentCreate(BaseModel):
    subscriber_id: int = Field(gt=0)
    amount: int = Field(gt=0, le=10000000)
    method: str

    @field_validator("method")
    @classmethod
    def valid_method(cls, value: str) -> str:
        if value not in {"Kaspi", "Карта", "Қолма-қол"}:
            raise ValueError("Төлем тәсілі Kaspi, Карта немесе Қолма-қол болуы керек")
        return value


class CallCreate(BaseModel):
    subscriber_id: int = Field(gt=0)
    duration_sec: int = Field(gt=0, le=86400)
    destination: str = Field(min_length=5, max_length=40)
    call_date: str | None = None
