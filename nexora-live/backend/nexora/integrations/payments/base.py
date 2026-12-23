"""Contract for automatic payment confirmation.

An adapter translates an official provider protocol into calls to
`services.donations`. It must (1) authenticate the provider, (2) pass a unique
provider transaction id as `external_id`, and (3) report only money the provider
itself has confirmed. Register it in `api/providers.py`.
"""
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class ProviderInfo:
    kind: str
    title: str
    automatic: bool
    requirements: str


class PaymentProvider(Protocol):
    info: ProviderInfo

    def authorize(self, ip: str, config: dict) -> bool: ...
