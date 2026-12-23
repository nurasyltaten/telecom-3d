package live.nexora.monitor

/** An incoming transfer read from a notification. Never proof of payment. */
data class Incoming(val amountMinor: Long, val sender: String, val song: String = "")

/**
 * Decides whether a Kaspi notification speaks of incoming money.
 *
 * Kaspi publishes no format, so these rules are built on general wording and are strict on
 * purpose: when in doubt the answer is null and the streamer enters the donation by hand.
 */
object Parser {
  private val incoming = Regex(
    "пополнен|поступил|поступлен|зачислен|вам перев[её]л|вы получили|получен перевод|перевод от |входящий перевод|" +
      "толықтыр|түсті|сізге аудар|аударым алды",
    RegexOption.IGNORE_CASE,
  )
  private val other = Regex(
    "спис|оплат|покуп|вы перевели|вы отправили|отправлен|исходящ|снят|комисси|бонус|акци[яию]|скидк|кэшб|кешб|рассроч|кредит|" +
      "погаш|задолж|запрос|запрашива|просит|напомин|ожида|отклон|отмен|не удал|не прош|возврат|(?<!\\p{L})кода?(?!\\p{L})|парол|вход в|выигра|розыгрыш|" +
      "получите|можете|успейте|" +
      "төлем|төледі|төлеңіз|сатып|несие|жеңілдік|шешіл|сұрай|қайтар|құпия|кезінде аударып",
    RegexOption.IGNORE_CASE,
  )
  private val amount = Regex("(?<![\\d.,])(\\d{1,3}(?:[ .,]\\d{3})+|\\d{1,9})(?:[.,](\\d{2}))?\\s?(?:₸|тенге|теңге|(?:тг|kzt)(?!\\p{L}))", RegexOption.IGNORE_CASE)
  private val balance = Regex("(доступно|баланс|остаток|осталось|қалдық|қолжетімді)[^\\d]{0,20}$", RegexOption.IGNORE_CASE)
  private const val WORD = "[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ][\\p{L}'-]*"
  private val sender = Regex("(?:(?<!\\p{L})[Оо]т(?:правитель)?:? |[Жж]іберуші:? )($WORD(?: $WORD){0,2}(?<= \\p{L})\\.|$WORD(?: $WORD){0,2})")
  private const val MAX_MINOR = 10_000_000_000L

  // Only a complete link counts: Kaspi or Android may cut a long text.
  private val song = Regex("(?<![\\p{L}\\d_.-])(?:https?://)?(?:[a-z]+\\.)?(?:(?:youtu\\.be/|youtube\\.com/(?:shorts/|live/|watch\\?(?:[^\\s]*&)?v=))[A-Za-z0-9_-]{11}(?![A-Za-z0-9_…-])|soundcloud\\.com/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+(?![A-Za-z0-9_…-]))", RegexOption.IGNORE_CASE)
  private val link = Regex("(?:https?://|www\\.)\\S+|(?:[a-z]+\\.)?(?:youtube\\.com|youtu\\.be|soundcloud\\.com)/\\S+", RegexOption.IGNORE_CASE)

  fun parse(title: String, text: String): Incoming? {
    val all = "$title\n$text".replace(Regex("[\\u00a0\\u202f\\u2009]"), " ")
    // Digits and words inside links must not confuse the rules below.
    val s = link.replace(all, " ")
    if (!incoming.containsMatchIn(s) || other.containsMatchIn(s)) return null
    val sums = amount.findAll(s).filterNot { balance.containsMatchIn(s.substring(0, it.range.first)) }.mapNotNull(::minor).toSet()
    val value = sums.singleOrNull()?.takeIf { it in 1..MAX_MINOR } ?: return null
    return Incoming(value, sender.find(s)?.groupValues?.get(1)?.trim()?.take(60) ?: "", song.find(all)?.value ?: "")
  }

  private fun minor(m: MatchResult): Long? {
    val whole = m.groupValues[1].filter(Char::isDigit).toLongOrNull() ?: return null
    return whole * 100 + (m.groupValues[2].toLongOrNull() ?: 0)
  }
}
