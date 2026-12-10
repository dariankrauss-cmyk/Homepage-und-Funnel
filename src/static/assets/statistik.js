/* Darian Krauß · Besucherstatistik ohne Cookies
   Meldet Schritte im Funnel an /api/schritt, zum Beispiel „Formular begonnen“
   oder „Frage 1 beantwortet“. Gesendet wird nur der Name des Schritts, jeder
   höchstens einmal pro Seitenaufruf. Das Skript speichert nichts im Browser,
   liest nichts aus und vergibt keine Kennung. Seitenaufrufe zählt der Server,
   Anfragen zählt /api/lead. Andere Skripte melden über window.statistik("name"). */
(function () {
  "use strict";

  var gemeldet = {};

  function melden(name) {
    if (!name || gemeldet[name]) return;
    gemeldet[name] = true;
    var daten = JSON.stringify({ e: name });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/schritt", daten)) return;
    } catch (e) { /* weiter mit fetch */ }
    if (window.fetch) {
      fetch("/api/schritt", { method: "POST", body: daten, keepalive: true }).catch(function () {});
    }
  }

  window.statistik = melden;

  /* Markierte Knöpfe (data-statistik) sowie WhatsApp- und E-Mail-Links */
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-statistik], a[href]") : null;
    if (!el) return;
    var name = el.getAttribute("data-statistik");
    if (!name) {
      var href = el.getAttribute("href") || "";
      if (href.indexOf("https://wa.me/") === 0) name = "kontakt:whatsapp";
      else if (href.indexOf("mailto:") === 0) name = "kontakt:email";
    }
    melden(name);
  });
})();
