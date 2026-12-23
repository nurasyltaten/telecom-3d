const q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s);
$("#a").value = q.get("server") || "";
if (q.get("problem") === "offline") { $("#title").textContent = "Нет связи с сервером"; $("#text").textContent = "Пробуем подключиться снова каждые несколько секунд. Проверьте интернет или адрес сервера."; }
$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("button").disabled = true; $("#error").textContent = "";
  $("#error").textContent = (await window.setup.connect($("#a").value)) || "";
  $("button").disabled = false;
});
