// Gemeinsame Beispieldaten und Verhalten der drei Entwürfe. Alle Mails sind erfunden.
const ICONS = {
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8l-6.2 3.3L7 14.2 2 9.3l6.9-1z"/>',
  clip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
  reply: '<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  back: '<path d="m12 19-7-7 7-7M19 12H5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  news: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9h4M18 14h-8M15 18h-5M10 6h8v4h-8z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  gear: '<path d="M20 7h-9M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};
const icon = (n) => `<svg class="i i-${n}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const FOLDERS = [
  ["eingang", "Eingang", "inbox"], ["entwuerfe", "Entwürfe", "file"], ["gesendet", "Gesendet", "send"],
  ["archiv", "Archiv", "archive"], ["spam", "Spam", "ban"], ["papierkorb", "Papierkorb", "trash"],
];
// Die eigenen Adressen, wie sie docker-mailserver als Postfach und Aliase kennt.
const ADDR = { mira: "mira@lindenhof.example", post: "post@lindenhof.example", shop: "shop@lindenhof.example", admin: "admin@lindenhof.example" };
const KINDS = {
  menschen: ["Menschen", "inbox"], einkauf: ["Einkäufe", "bag"], hinweis: ["Hinweise", "bell"],
  server: ["Dein Server", "server"], rundbrief: ["Newsletter", "news"],
};

const foto = (sky, art) => `<svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="110" fill="${sky}"/>${art}</svg>`;
const FOTOS = [
  ["baum.jpg", foto("#5b2f3a", '<rect y="84" width="160" height="26" fill="#8a5a44"/><path d="M80 12 104 46H94l18 26H98l16 20H46l16-20H48l18-26H56z" fill="#2f6b52"/><path d="M80 12 104 46H94l18 26H98l16 20H80z" fill="#25563f"/><g fill="#ffd873"><circle cx="80" cy="12" r="5"/><circle cx="70" cy="44" r="3"/><circle cx="92" cy="58" r="3"/><circle cx="66" cy="72" r="3"/><circle cx="98" cy="82" r="3"/><circle cx="76" cy="60" r="3"/></g><path d="M22 78h26v20H22z" fill="#d9574a"/><path d="M33 78h4v20h-4z" fill="#ffe9c7"/>')],
  ["tisch.jpg", foto("#2d3350", '<rect y="66" width="160" height="44" fill="#f3e6d3"/><path d="M0 66h160v7H0z" fill="#dcc7a8"/><g fill="#fff7e8"><path d="M44 34h9v34h-9zM76 24h9v44h-9zM108 34h9v34h-9z"/></g><g fill="#ffc14d"><ellipse cx="48.5" cy="27" rx="4" ry="7"/><ellipse cx="80.5" cy="17" rx="4" ry="7"/><ellipse cx="112.5" cy="27" rx="4" ry="7"/></g><ellipse cx="34" cy="92" rx="22" ry="8" fill="#fff"/><ellipse cx="124" cy="92" rx="22" ry="8" fill="#fff"/><path d="M62 82h38l-5 14H67z" fill="#b5462f"/>')],
  ["garten.jpg", foto("#a9c9dd", '<circle cx="128" cy="24" r="11" fill="#fff3cf"/><path d="M0 72c40-18 70-8 160-4v42H0z" fill="#e4eef4"/><path d="M46 46h50v34H46z" fill="#a8513d"/><path d="M38 50 71 24l33 26z" fill="#fff"/><path d="M56 56h11v11H56zM76 56h11v11H76z" fill="#ffd873"/><path d="M0 88c50-12 100-2 160-10v32H0z" fill="#fff"/>')],
];

const p = (...t) => t.map((x) => `<p>${x}</p>`).join("");
const MAILS = [
  { id: 1, name: "Theo Brandt", mail: "theo@brandt.example", to: "mira", kind: "menschen", when: "09:42", day: "Heute", unread: 1, subj: "Silvester: wer bringt was mit?",
    pre: "Ich übernehme das Raclette. Könntest du dich um Brot und Salat kümmern?",
    thread: [
      { me: 1, when: "Do., 24. Dez., 11:20", body: p("Hallo ihr, wir feiern bei uns ab 19 Uhr. Schreibt kurz, ob ihr kommt und was ihr mitbringt.") },
      { from: "Lea Okafor", when: "Fr., 25. Dez., 18:05", body: p("Wir sind zu dritt. Ich bringe den Nachtisch mit und eine Kiste Saft.") },
      { when: "Heute, 09:42", body: p("Moin Mira,", "wir kommen gern! Ich übernehme das Raclette, zwei Geräte und den Käse. Könntest du dich um Brot und Salat kümmern?", "Und noch eine Frage: Passt es, wenn wir den Hund mitbringen? Er verschläft das Feuerwerk am liebsten unter einem fremden Sofa.", "Bis Donnerstag<br>Theo") },
    ] },
  { id: 2, name: "Ruth Lindner", mail: "ruth@lindner.example", to: "post", kind: "menschen", when: "09:15", day: "Heute", unread: 1, subj: "Fotos von Heiligabend",
    pre: "Hier sind die drei schönsten. Magst du mir das vom Garten in groß schicken?", files: FOTOS.map((f) => [f[0], "2,4 MB", f[1]]),
    thread: [{ when: "Heute, 09:15", body: p("Liebe Mira,", "hier sind die drei schönsten. Das vom Garten möchte ich gern für den Flur abziehen lassen. Magst du mir das Original in groß schicken?", "Danke für den schönen Abend.<br>Ruth") }] },
  { id: 3, name: "Paketdienst Nordweg", mail: "sendung@nordweg.example", to: "shop", kind: "einkauf", when: "08:03", day: "Heute", unread: 1, subj: "Dein Paket kommt am Montag",
    pre: "Zwischen 10 und 13 Uhr. Du kannst den Ablageort noch bis Sonntag ändern.",
    thread: [{ when: "Heute, 08:03", body: p("Dein Paket von Buchladen Sperling kommt am Montag, 28. Dezember, zwischen 10 und 13 Uhr.", "Den Ablageort kannst du noch bis Sonntag, 20 Uhr ändern.") }] },
  { id: 4, name: "DMARC-Bericht", mail: "postmaster@lindenhof.example", to: "admin", kind: "server", when: "06:00", day: "Heute", unread: 1, subj: "Wochenbericht: 212 Mails, alle bestanden",
    pre: "SPF und DKIM waren bei allen Mails deiner Domain gültig.", files: [["bericht-kw52.xml", "18 KB"]],
    thread: [{ when: "Heute, 06:00", body: p("In der Woche vom 19. bis 25. Dezember haben andere Server 212 Mails von lindenhof.example gemeldet.", "SPF und DKIM waren bei allen gültig. Es gibt nichts zu tun.") }] },
  { id: 5, name: "Buchladen Sperling", mail: "laden@sperling.example", to: "shop", kind: "einkauf", when: "16:31", day: "Gestern", subj: "Rechnung 2026-4471",
    pre: "Vielen Dank für deine Bestellung. Die Rechnung über 42,80 € hängt an.", files: [["Rechnung-2026-4471.pdf", "96 KB"]],
    thread: [{ when: "Fr., 25. Dez., 16:31", body: p("Vielen Dank für deine Bestellung.", "Die Rechnung über 42,80 € hängt an. Sie ist bereits bezahlt, du musst nichts weiter tun.") }] },
  { id: 6, name: "Fail2ban", mail: "root@mail.lindenhof.example", to: "admin", kind: "server", when: "03:12", day: "Gestern", subj: "4 Adressen für 7 Tage gesperrt",
    pre: "Zu viele falsche Anmeldungen am Postausgang.",
    thread: [{ when: "Fr., 25. Dez., 03:12", body: p("Vier Adressen haben zu oft ein falsches Passwort am Postausgang probiert. Sie sind für 7 Tage gesperrt:", "203.0.113.18<br>203.0.113.44<br>198.51.100.7<br>198.51.100.90") }] },
  { id: 7, name: "Kleine Serverpost", mail: "hallo@serverpost.example", to: "mira", kind: "rundbrief", when: "07:00", day: "Gestern", unread: 1, blocked: 6, subj: "Ausgabe 118: Backups, die man zurückspielen kann",
    pre: "Ein Backup, das nie getestet wurde, ist nur eine Hoffnung.",
    thread: [{ when: "Fr., 25. Dez., 07:00", body: p("Ein Backup, das nie getestet wurde, ist nur eine Hoffnung. In dieser Ausgabe spielen wir eines zurück, mit Stoppuhr.", "Außerdem: Was ein Volume von einem Ordner unterscheidet, und warum das beim Umzug wichtig wird.") }] },
  { id: 8, name: "Jana Vogt", mail: "vogt@kanzlei-vogt.example", to: "mira", kind: "menschen", when: "24. Dez.", day: "Diese Woche", star: 1, subj: "Mietvertrag Werkstatt, Entwurf zur Durchsicht",
    pre: "Bitte schau dir vor allem § 4 an. Eine Antwort bis zum 5. Januar reicht.", files: [["Mietvertrag-Entwurf.pdf", "310 KB"]],
    thread: [{ when: "Do., 24. Dez., 10:08", body: p("Guten Tag Mira,", "anbei der Entwurf für die Werkstatt. Bitte schau dir vor allem § 4 zur Nebenkostenabrechnung an, dort habe ich die Pauschale durch eine jährliche Abrechnung ersetzt.", "Eine Antwort bis zum 5. Januar reicht völlig. Schöne Feiertage!", "Jana Vogt") }] },
  { id: 9, name: "Stadtbibliothek", mail: "ausleihe@bibliothek.example", to: "mira", kind: "hinweis", when: "24. Dez.", day: "Diese Woche", subj: "Zwei Medien sind am 30. Dezember fällig",
    pre: "Verlängern ist einmal möglich, für vier Wochen.",
    thread: [{ when: "Do., 24. Dez., 08:00", body: p("Diese Medien sind am Mittwoch, 30. Dezember fällig:", "Brot backen mit Sauerteig<br>Der Garten im Winter", "Verlängern ist einmal möglich, für vier Wochen.") }] },
  { id: 10, name: "Radverein Nordlicht", mail: "touren@nordlicht.example", to: "post", kind: "rundbrief", when: "23. Dez.", day: "Diese Woche", subj: "Winterrunde am 3. Januar",
    pre: "Treffpunkt ist um 10 Uhr am Bootshaus, 38 Kilometer, danach Suppe.",
    thread: [{ when: "Mi., 23. Dez., 19:40", body: p("Am Sonntag, 3. Januar starten wir ins neue Jahr. Treffpunkt ist um 10 Uhr am Bootshaus.", "38 Kilometer, gemütliches Tempo, danach gibt es Suppe.") }] },
  { id: 11, name: "Lea Okafor", mail: "lea@okafor.example", to: "mira", kind: "menschen", when: "22. Dez.", day: "Diese Woche", done: 1, subj: "Schlüssel für den Keller",
    pre: "Du: Liegt im blauen Topf neben der Tür.",
    thread: [
      { when: "Di., 22. Dez., 17:12", body: p("Hey Mira, hast du noch den Kellerschlüssel? Ich möchte morgen den Schlitten holen.") },
      { me: 1, when: "Di., 22. Dez., 17:40", body: p("Liegt im blauen Topf neben der Tür. Viel Spaß im Schnee!") },
    ] },
  { id: 12, name: "Töpferei am Wall", mail: "kurse@toepferei.example", to: "mira", kind: "hinweis", when: "21. Dez.", day: "Diese Woche", subj: "Deine Anmeldung zum Drehkurs",
    pre: "Dein Platz ist reserviert, Beginn ist am 16. Januar um 14 Uhr.",
    thread: [{ when: "Mo., 21. Dez., 12:25", body: p("Dein Platz ist reserviert. Der Kurs beginnt am Samstag, 16. Januar um 14 Uhr.", "Bring eine Schürze und ein altes Handtuch mit.") }] },
  { id: 20, name: "Jana Vogt", mail: "vogt@kanzlei-vogt.example", to: "mira", folder: "entwuerfe", kind: "menschen", when: "gestern", day: "Gestern", done: 1, subj: "Re: Mietvertrag Werkstatt", pre: "Guten Tag Jana, danke für den Entwurf. Zu § 4 habe ich",
    thread: [{ me: 1, when: "Entwurf von gestern", body: p("Guten Tag Jana,", "danke für den Entwurf. Zu § 4 habe ich") }] },
  { id: 21, name: "Ruth Lindner", mail: "ruth@lindner.example", to: "post", folder: "gesendet", kind: "menschen", when: "23. Dez.", day: "Diese Woche", done: 1, subj: "Heiligabend um fünf", pre: "Kommt gern schon um vier, dann schmücken wir zusammen.",
    thread: [{ me: 1, when: "Mi., 23. Dez., 20:14", body: p("Kommt gern schon um vier, dann schmücken wir zusammen.") }] },
  { id: 22, name: "Stadtwerke Altmark", mail: "service@altmark.example", to: "post", folder: "archiv", kind: "hinweis", when: "15. Dez.", day: "Älter", subj: "Dein Zählerstand ist angekommen", pre: "Danke, wir haben 3.418 kWh eingetragen.",
    thread: [{ when: "Di., 15. Dez., 09:30", body: p("Danke, wir haben 3.418 kWh eingetragen. Die Abrechnung kommt im Februar.") }] },
  { id: 23, name: "Gewinnzentrale", mail: "win@gluecksfee.example", to: "shop", folder: "spam", kind: "hinweis", when: "08:51", day: "Heute", subj: "Sie wurden ausgewählt!!!", pre: "Bestätigen Sie jetzt Ihre Daten.",
    thread: [{ when: "Heute, 08:51", body: p("Bestätigen Sie jetzt Ihre Daten.") }] },
];
// Ältere Mails in Kurzform, damit die Listen so voll sind wie im Alltag.
[
  ["Holger Lindner", "holger@lindner.example", "mira", "menschen", "20. Dez.", "Skier sind gewachst", "Du: Super, ich hole sie am Montag ab."],
  ["Garnmanufaktur Ost", "versand@garn-ost.example", "shop", "einkauf", "19. Dez.", "Deine Bestellung ist unterwegs", "Sechs Knäuel Schurwolle, Farbe Moos."],
  ["DMARC-Bericht", "postmaster@lindenhof.example", "admin", "server", "19. Dez.", "Wochenbericht: 187 Mails, alle bestanden", "SPF und DKIM waren bei allen Mails deiner Domain gültig."],
  ["Zertifikat", "root@mail.lindenhof.example", "admin", "server", "18. Dez.", "mail.lindenhof.example verlängert", "Das neue Zertifikat gilt bis zum 18. März 2027."],
  ["Kleine Serverpost", "hallo@serverpost.example", "mira", "rundbrief", "18. Dez.", "Ausgabe 117: Logs lesen ohne Frust", "Drei Filter, die fast immer reichen."],
  ["Hofladen Eichen", "bestellung@hofladen.example", "shop", "einkauf", "17. Dez.", "Gemüsekiste: Pause bis 7. Januar", "Zwischen den Jahren liefern wir nicht."],
  ["Nils Aydin", "nils@aydin.example", "post", "menschen", "16. Dez.", "Danke fürs Leihen der Leiter", "Du: Gern, behalte sie ruhig bis Januar."],
  ["Zahnarztpraxis Kern", "termin@praxis-kern.example", "mira", "hinweis", "14. Dez.", "Dein Termin am 12. Januar um 8:30 Uhr", "Bitte sag spätestens einen Tag vorher ab."],
].forEach(([name, mail, to, kind, when, subj, pre], i) => MAILS.push({ id: 30 + i, name, mail, to, kind, when, day: "Älter", done: kind === "menschen", subj, pre, thread: [{ me: pre.startsWith("Du: "), when, body: `<p>${pre.replace("Du: ", "")}</p>` }] }));
MAILS.forEach((m) => (m.folder ??= "eingang"));

const S = { folder: "eingang", addr: null, sel: null, reading: false, q: "", marked: new Set(), last: null };
const $ = (s, r = document) => r.querySelector(s);
const byId = (id) => MAILS.find((m) => m.id === +id);
const hit = (m, q) => `${m.name} ${m.mail} ${m.subj} ${m.pre}`.toLowerCase().includes(q.toLowerCase());
// Eine Suche geht über alle Ordner, sonst zählt der gewählte.
const visible = () => MAILS.filter((m) => (S.q ? hit(m, S.q) : m.folder === S.folder) && (!S.addr || m.to === S.addr));
const unread = (f) => MAILS.filter((m) => m.folder === f && m.unread).length;
const initials = (n) => n.split(/[\s-]+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const folderName = (f) => FOLDERS.find((x) => x[0] === f)[1];

function toast(text, undo) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-undo>Rückgängig</button>' : ""}`;
  t.hidden = false; S.last = undo; clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 7000);
}
function openMail(id) {
  S.sel = +id; S.reading = true; byId(id).unread = 0; render(); $("#reader")?.scrollTo?.(0, 0);
}
function move(ids, folder) {
  const list = visible(), old = ids.map((id) => [id, byId(id).folder]);
  const at = list.findIndex((m) => m.id === ids[0]);
  ids.forEach((id) => (byId(id).folder = folder));
  const rest = visible(), was = S.sel, reading = S.reading;
  if (ids.includes(S.sel)) { S.sel = rest[Math.min(Math.max(at, 0), rest.length - 1)]?.id ?? null; if (matchMedia("(max-width:760px)").matches || window.CLOSE_ON_MOVE) S.reading = false; }
  S.marked.clear(); render();
  const n = ids.length > 1 ? `${ids.length} Mails` : "Mail";
  const into = { archiv: "ins Archiv", papierkorb: "in den Papierkorb", spam: "in den Spam-Ordner", eingang: "in den Eingang" }[folder];
  toast(`${n} ${into} verschoben`, () => { old.forEach(([id, f]) => (byId(id).folder = f)); S.sel = was; S.reading = reading; render(); });
}
const composer = (m) => `<form class="composer" data-to="${m ? m.id : ""}">
  <label><span>Von</span><select name="von" id="c-von">${Object.entries(ADDR).map(([k, a]) => `<option ${m && m.to === k ? "selected" : ""}>${a}</option>`).join("")}</select></label>
  <label><span>An</span><input name="an" id="c-an" type="email" required value="${m ? esc(m.mail) : ""}" autocomplete="off"></label>
  <label><span>Betreff</span><input name="betreff" id="c-betreff" value="${m ? esc("Re: " + m.subj.replace(/^Re: /, "")) : ""}" autocomplete="off"></label>
  <textarea name="text" id="c-text" aria-label="Nachricht" placeholder="Nachricht schreiben"></textarea>
  <div class="row"><button class="primary">${icon("send")}Senden</button><button type="button" class="ghost" data-close>Verwerfen</button></div></form>`;
function compose(m) {
  const d = $("#compose");
  $(".c-body", d).innerHTML = composer(m); $(".c-title", d).textContent = m ? "Antworten" : "Neue Mail";
  if (!d.open) window.MODELESS ? d.show() : d.showModal();
  $(m ? "#c-text" : "#c-an", d).focus();
}
function step(n) {
  const l = visible(); if (!l.length) return;
  const i = l.findIndex((m) => m.id === S.sel);
  const next = l[Math.min(Math.max(i + n, 0), l.length - 1)];
  if (window.CLOSE_ON_MOVE && !S.reading) { S.sel = next.id; render(); } else openMail(next.id);
  $(`[data-open="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
}
const target = (b) => (b?.dataset.id ? [+b.dataset.id] : S.marked.size ? [...S.marked] : S.sel ? [S.sel] : []);

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-move],[data-star],[data-mark],[data-reply],[data-compose],[data-close],[data-undo],[data-folder],[data-addr],[data-back],[data-images],[data-open],[data-clear]");
  if (!b) return;
  const d = b.dataset;
  if ("move" in d) { const t = target(b); if (t.length) move(t, d.move); }
  else if ("star" in d) { const m = byId(d.star); m.star = !m.star; render(); }
  else if ("mark" in d) { const id = +d.mark; S.marked.has(id) ? S.marked.delete(id) : S.marked.add(id); render(); }
  else if ("reply" in d) compose(byId(d.reply));
  else if ("compose" in d) compose();
  else if ("close" in d) $("#compose").close();
  else if ("undo" in d) { $("#toast").hidden = true; S.last?.(); }
  else if ("folder" in d) { S.folder = d.folder; S.addr = null; S.q = ""; $("#q").value = ""; S.marked.clear(); S.reading = false; S.sel = window.CLOSE_ON_MOVE ? null : visible()[0]?.id ?? null; render(); }
  else if ("addr" in d) { S.addr = S.addr === d.addr ? null : d.addr; S.reading = false; render(); }
  else if ("back" in d) { S.reading = false; render(); }
  else if ("images" in d) { byId(d.images).blocked = 0; render(); }
  else if ("clear" in d) { S.q = ""; $("#q").value = ""; render(); }
  else openMail(d.open);
});
document.addEventListener("submit", (e) => {
  e.preventDefault(); const f = e.target; if (!f.matches(".composer")) return;
  const text = f.text.value.trim(), m = byId(f.dataset.to);
  $("#compose").close();
  if (m) {
    const old = m.pre, done = m.done, msg = { me: 1, when: "Gerade eben", body: `<p>${esc(text).replace(/\n/g, "<br>")}</p>` };
    m.thread.push(msg); m.pre = "Du: " + text; m.done = 1; render();
    toast("Antwort gesendet", () => { m.thread.pop(); m.pre = old; m.done = done; render(); });
  } else {
    const n = { id: Date.now(), name: f.an.value, mail: f.an.value, to: Object.keys(ADDR).find((k) => ADDR[k] === f.von.value), folder: "gesendet", kind: "menschen", when: "jetzt", day: "Heute", done: 1, subj: f.betreff.value || "Ohne Betreff", pre: text, thread: [{ me: 1, when: "Gerade eben", body: `<p>${esc(text).replace(/\n/g, "<br>")}</p>` }] };
    MAILS.unshift(n); render(); toast("Mail gesendet", () => { MAILS.splice(MAILS.indexOf(n), 1); render(); });
  }
});
document.addEventListener("input", (e) => { if (e.target.id === "q") { S.q = e.target.value.trim(); render(); } });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#compose").open) {
    if (e.target.id === "q") { S.q = ""; e.target.value = ""; e.target.blur(); } else S.reading = false;
    return render();
  }
  if (e.target.matches("input,textarea,select") || e.ctrlKey || e.metaKey || e.altKey || $("#compose").open) return;
  const one = S.sel && byId(S.sel);
  const act = { j: () => step(1), k: () => step(-1), ArrowDown: () => step(1), ArrowUp: () => step(-1), "/": () => $("#q").focus(), c: () => compose(),
    r: () => one && compose(one), e: () => target().length && move(target(), "archiv"), "#": () => target().length && move(target(), "papierkorb"),
    s: () => { if (one) { one.star = !one.star; render(); } }, x: () => { if (one) { S.marked.has(one.id) ? S.marked.delete(one.id) : S.marked.add(one.id); render(); } },
    z: () => { if (!$("#toast").hidden && S.last) { $("#toast").hidden = true; S.last(); } } }[e.key];
  if (act) { e.preventDefault(); act(); }
});
// Hell und Dunkel gibt die Übersichtsseite vor.
addEventListener("message", (e) => { if (e.source === parent && /^(light|dark)$/.test(e.data?.theme)) document.documentElement.dataset.theme = e.data.theme; });

const files = (m) => !m.files ? "" : `<ul class="files">${m.files.map(([n, s, pic]) => `<li class="${pic ? "pic" : ""}"><button>${pic || icon("file")}<span><b>${n}</b><small>${s}</small></span></button></li>`).join("")}</ul>`;
const blocked = (m) => m.blocked ? `<div class="blocked">${icon("image")}<span>${m.blocked} Bilder von anderen Servern sind blockiert, damit der Absender nicht sieht, dass du liest.</span><button data-images="${m.id}">Bilder laden</button></div>` : "";
const empty = () => S.q ? `<div class="empty"><b>Nichts gefunden für „${esc(S.q)}“</b><span>Gesucht wurde in Absender, Betreff und Text.</span><button data-clear>Suche leeren</button></div>` : `<div class="empty"><b>${S.folder === "eingang" ? "Alles erledigt" : `${folderName(S.folder)} ist leer`}</b><span>${S.folder === "eingang" ? "Neue Mails erscheinen hier von selbst." : "Hier liegt gerade nichts."}</span></div>`;
