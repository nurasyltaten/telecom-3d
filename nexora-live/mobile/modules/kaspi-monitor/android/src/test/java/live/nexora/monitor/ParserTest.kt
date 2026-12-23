package live.nexora.monitor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The texts are invented examples: Kaspi does not publish the real ones. */
class ParserTest {
  private fun p(text: String, title: String = "Kaspi.kz") = Parser.parse(title, text)

  @Test fun readsIncomingTransfers() {
    assertEquals(Incoming(500_000, "Нурасыл Т."), p("Пополнение 5 000 ₸. Перевод от Нурасыл Т."))
    assertEquals(Incoming(500_000, "Нурасыл Т."), p("Пополнение: 5\u00a0000\u00a0₸ от Нурасыл Т. Доступно: 12 345,67 ₸"))
    assertEquals(Incoming(150_050, ""), p("На счёт поступило 1 500,50 ₸"))
    assertEquals(Incoming(1_234_567_00, "Әлия Қ."), p("Вам перевели 1 234 567 тг. Отправитель: Әлия Қ."))
    assertEquals(Incoming(200_000, ""), p("2 000 ₸", "Пополнение Kaspi Gold"))
    assertEquals(Incoming(300_000, ""), p("Шотыңызға 3 000 ₸ түсті"))
    // Names must not trip the filter words.
    assertEquals(Incoming(100_000, "Төлеген К."), p("Пополнение 1 000 ₸ от Төлеген К."))
    assertEquals(Incoming(100_000, "Кодиров А."), p("Пополнение 1 000 ₸ от Кодиров А."))
  }

  @Test fun ignoresEverythingElse() {
    listOf(
      "Покупка 5 000 ₸. Magnum", "Вы перевели 5 000 ₸ Нурасыл Т.", "Списание 1 000 ₸", "Перевод 500 ₸ отправлен",
      "Получите бонусы до 10 000 ₸ при пополнении", "Напоминание: внесите платёж 20 000 ₸ по кредиту", "Акция! Пополнение от 5 000 ₸ со скидкой",
      "Айгерим просит перевести 5 000 ₸", "Ожидается поступление 5 000 ₸", "Пополнение 5 000 ₸ отклонено", "Код 1234 для входа", "Возврат 5 000 ₸ зачислен",
      "Новое сообщение от магазина", "Пополнение прошло успешно", "",
    ).forEach { assertNull(it, p(it)) }
  }

  @Test fun findsTheSong() {
    val yt = "https://youtu.be/dQw4w9WgXcQ"
    assertEquals(Incoming(10_000, "Айгерим С.", yt), p("Пополнение 100 ₸ от Айгерим С.\n$yt"))
    assertEquals(Incoming(10_000, "", "youtube.com/watch?v=dQw4w9WgXcQ"), p("Пополнение 100 ₸. Сообщение: youtube.com/watch?v=dQw4w9WgXcQ&t=10"))
    assertEquals(Incoming(10_000, "", "https://soundcloud.com/artist/song"), p("Пополнение 100 ₸ https://soundcloud.com/artist/song?si=5000"))
    // A cut or foreign link is not a song, but the transfer still counts as a hint.
    assertEquals(Incoming(10_000, ""), p("Пополнение 100 ₸ https://youtu.be/dQw4w9…"))
    assertEquals(Incoming(10_000, ""), p("Пополнение 100 ₸ https://example.com/акция"))
  }

  @Test fun refusesAmbiguousSums() {
    assertNull(p("Пополнение 5 000 ₸ и 7 000 ₸"))
    assertNull(p("Пополнение 0 ₸"))
    assertNull(p("Пополнение 999 999 999 999 ₸"))
  }
}
