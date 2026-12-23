"""Does a Kaspi notification speak of incoming money? The same rules as Parser.kt in the
Android app: Kaspi publishes no format, so when in doubt the answer is None."""
import re
from dataclasses import dataclass

from ..integrations.music.resolver import LINK, split_link

INCOMING = re.compile(r"пополнен|поступил|поступлен|зачислен|вам перев[её]л|вы получили|получен перевод|перевод от |входящий перевод|"
                      r"толықтыр|түсті|сізге аудар|аударым алды", re.I)
OTHER = re.compile(r"спис|оплат|покуп|вы перевели|вы отправили|отправлен|исходящ|снят|комисси|бонус|акци[яию]|скидк|кэшб|кешб|рассроч|кредит|"
                   r"погаш|задолж|запрос|запрашива|просит|напомин|ожида|отклон|отмен|не удал|не прош|возврат|(?<!\w)кода?(?!\w)|парол|вход в|выигра|розыгрыш|"
                   r"получите|можете|успейте|"
                   r"төлем|төледі|төлеңіз|сатып|несие|жеңілдік|шешіл|сұрай|қайтар|құпия|кезінде аударып", re.I)
AMOUNT = re.compile(r"(?<![\d.,])(\d{1,3}(?:[ .,]\d{3})+|\d{1,9})(?:[.,](\d{2}))?\s?(?:₸|тенге|теңге|(?:тг|kzt)(?!\w))", re.I)
BALANCE = re.compile(r"(доступно|баланс|остаток|осталось|қалдық|қолжетімді)\D{0,20}$", re.I)
WORD = r"[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ](?:[^\W\d_]|['-])*"
SENDER = re.compile(rf"(?:(?<!\w)[Оо]т(?:правитель)?:? |[Жж]іберуші:? )({WORD}(?: {WORD}){{0,2}}(?<= [^\W\d_])\.|{WORD}(?: {WORD}){{0,2}})")
MAX_MINOR = 10_000_000_000


@dataclass(frozen=True)
class Incoming:
    amount_minor: int
    sender: str = ""
    song: str | None = None


def parse(text: str) -> Incoming | None:
    text = re.sub("[\u00a0\u202f\u2009]", " ", text)
    # Digits and words inside links must not confuse the rules.
    s = re.sub(r"https?://\S+", " ", LINK.sub(" ", text))
    if not INCOMING.search(s) or OTHER.search(s):
        return None
    sums = {int(re.sub(r"\D", "", m[1])) * 100 + int(m[2] or 0)
            for m in AMOUNT.finditer(s) if not BALANCE.search(s[:m.start()])}
    if len(sums) != 1 or not 1 <= (value := sums.pop()) <= MAX_MINOR:
        return None
    who = SENDER.search(s)
    return Incoming(value, who[1].strip()[:60] if who else "", split_link(text)[1])
