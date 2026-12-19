# Cerințe · P43

O linie pentru fiecare cerință din fișă (README.md) și din partea comună a catalogului.
ID-urile vin din scheletul din [PLAN-P43.md](PLAN-P43.md) §6; rândul `C-*` de acolo e
împărțit aici în `COM-01` … `COM-17`, ca să nu se confunde cu contractele `C-001`.

**Status:** `done` = există cod, test (unde se poate testa) și dovadă reală. Orice altceva
e `todo`, chiar dacă o parte e deja scrisă; coloana „Cod” spune ce există.
**Dovadă live:** verificat pe https://web2-p43.onrender.com; `–` = nu se vede pe live.
**Pe live rulează `c0ea950`** (2026-12-19): `main` până la PR #48 inclusiv, adus pe live de auto-deploy
(verificat: `/js/ask-text.js` de pe live are textul schimbat în PR #48). Până la `a6e9166` (2026-12-13),
prin auto-deploy. **Auto-deploy-ul merge** (Render GitHub App instalat pe repo; nimeni nu a apăsat
Manual Deploy), verificat cu o cerere care răspunde altfel în versiunea nouă:
- PR 10 (#20): merge la 05:46:13Z; ruta nouă `POST …/questions/similar` răspunde 200 ca
  studentul de test la 05:56:53Z (prima verificare valabilă; ora exactă a deploy-ului nu e
  cunoscută, a fost cel târziu atunci).
- PR 11 (#22): merge la 06:01:45Z; aceeași rută refuză `"before": 0` cu 400 între 06:04:21Z
  și 06:04:44Z (înainte răspundea 200), adică pe live în cel mult 3 minute.
- PR #24 (coada, Q1): merge la 06:49:50Z; ruta nouă `GET …/queue` răspundea 404 la 06:52:31Z și
  200 `{"session":null}` ca studentul de test la 06:52:53Z, adică pe live în cel mult 3 minute.
- PR #25 (coada, Q2): merge la 07:20:07Z; ruta nouă `GET …/queue/events` răspundea 404 la 07:23:04Z
  și 200 la 07:23:32Z, adică pe live în cel mult 3 minute și jumătate.
- `scripts/smoke.sh` trece după fiecare.
Modificarea postărilor (PR 9), întrebările similare (PR 10) și fuziunea (PR 11) sunt pe live,
dar nu au fost încă verificate în browser; rândurile lor spun „pe live, neverificat în browser”.

**Verificat pe live de proprietar, 2026-12-12 (`97b4a4a`):** `scripts/smoke.sh` trece; în cursul
de test merg o întrebare, un răspuns, validarea lui, un comentariu și un vot; profesorul și
asistentul nu au primit numele sau emailul autorului anonim. Rândurile de mai jos citează
această verificare ca „verificarea din 2026-12-12”.

Actualizat: 2026-12-13.

## Cerințe funcționale (must)
| ID | Cerință | Status | Cod | Test | Dovadă live |
|---|---|---|---|---|---|
| M-01 | Cursuri cu membri (student, asistent, profesor), foldere / etichete, anunțuri | done | Cursuri, membri, foldere: `src/routes/courses.js:8`, `src/auth/require-member.js:16`; înscriere prin link: `src/routes/register.js:65`; pagina cursului, cu filtru pe folder: `public/js/course.js`; anunțurile (D-031): `src/routes/announcements.js`, `public/js/announcements.js` | `test/courses.test.js:27`, `:67`, `:80`; `test/register.test.js:44`; `test/announcements.test.js` | `GET /api/courses` pe live, cu contul de student: cursul de test și rolul, 2026-12-12; `/join.html` 200. 2026-12-19 (Claude, conturile de test): pagina cursului în browser, ca studentul, cu folderele și un anunț publicat de profesor; studentul nu poate publica (403); profesorul îl modifică (204) și îl șterge (204) |
| M-02 | Întrebări: markdown + cod, atașamente, 3 niveluri de anonimat, urmărire | done | Întrebări cu markdown și cele 3 niveluri: `src/routes/questions.js`, `src/markdown.js`; paginile: `public/ask.html`, `public/question.html`. Urmărirea: `src/routes/follows.js`, `src/notify.js`, butonul din `public/question.html` (D-030). Atașamentele (D-029): `src/files.js`, `src/routes/attachments.js`, `public/js/attach.js` | `test/questions.test.js`, `test/follows.test.js`, `test/files.test.js`, `test/attachments.test.js`, `test/notify.test.js`, `test/markdown.test.js`, `test/page-scripts.test.js`, `test/pages.test.js` | o întrebare în cursul de test: verificarea din 2026-12-12; atașamentele (o imagine, un PDF cu autorul șters, un PDF refuzat) și anunțurile (publicat, văzut de student, modificat, șters) în cursul de test: verificarea din 2026-12-19 (PR #47); urmărirea, 2026-12-19 (API, conturile de test): studentul urmărește întrebarea profesorului (200, `following: true`) și renunță (200), profesorul nu poate urmări (403) |
| M-03 | Răspunsuri student și staff separate vizual, „răspuns validat”, comentarii, voturi „și eu vreau să știu” | todo | Răspunsuri separate (staff / studenți), validate de profesor: `src/routes/answers.js`; comentarii: `src/routes/comments.js`; voturi: `src/routes/votes.js`; paginile: `public/js/question.js`, `public/js/answers.js` | `test/answers.test.js`, `test/comments.test.js`, `test/votes.test.js` | un răspuns, validarea lui, un comentariu și un vot în cursul de test: verificarea din 2026-12-12 |
| M-04 | Întrebări similare la scriere + fuziune de duplicate, cu păstrarea răspunsurilor | todo | Similare: `src/similar.js`, `src/routes/similar.js`, `public/js/ask.js` (D-018). Fuziune: `src/routes/merge.js`, `src/merged.js`, `public/js/merge.js` (D-019) | `test/similar.test.js`, `test/merge.test.js` | pe live, neverificat în browser |
| M-05 | Căutare full-text cu filtre; pagina „întrebări fără răspuns” cu SLA și indicator | done | Căutarea (S1, D-025), pe live din 2026-12-14 (PR #30): în română, fără diacritice, în titluri, texte și răspunsuri, cu toate cuvintele sau, dacă nu e niciun rezultat, cu o parte din ele; filtrele folder și stare: `src/routes/questions.js`, `src/unanswered.js`, `public/js/course.js`. Pagina „fără răspuns” pentru profesor și asistenți, cu termenul de 48 de ore și indicatorul (S2, D-024): `src/routes/unanswered.js`, `public/js/unanswered.js`, pe live din 2026-12-14 (PR #31) | `test/search.test.js`, `test/unanswered.test.js`, `test/page-scripts.test.js` | Căutarea, pe live în cursul de test, ca studentul de test, 2026-12-14: „cum pornesc baza de date” → `words: all`, întrebarea din seed; „nu pornesc baza de date” → `words: some`, întâi „Nu pornește baza de date în Docker la laboratorul 5”; „porneste” găsește și o întrebare doar prin răspuns (`foundInAnswer`). Pagina „fără răspuns”, pe live în cursul de test, 2026-12-14: profesorul de test primește 200, `slaHours: 48`, 3 întrebări, cea mai veche cu `overdue: true`, celelalte cu minutele rămase; studentul de test primește 403; `/unanswered.html` 200. În browser, pe live, 2026-12-17 (Claude, Playwright, la 1440 și 360 px): ca studentul de test, căutarea dă aceleași rezultate ca mai sus, cu „găsit într-un răspuns” la „porneste” și, pentru „zzzqqq inexistent”, „Nicio întrebare pentru „zzzqqq inexistent”.” cu „Șterge căutarea”; linkul „fără răspuns” nu apare, iar `/unanswered.html` arată pagina „acces interzis”. Ca profesorul de test: linkul duce la pagină, cu termenul de 48 de ore explicat, „3 fără răspuns · 3 peste termen” și cele 3 întrebări, cea anonimă afișată „Anonim”; la 360 px, fără derulare pe orizontală |
| M-06 | Coada de office hours: sesiune fizică / online, înscriere cu subiect, poziție și timp estimat, chemare cu notificare, coada live, durata | todo | Parțial. Pe live (API): sesiunea, înscrierea cu subiect, poziția, chemarea, durata: `src/routes/queue.js`. Pe live: pagina `public/queue.html`, coada live (SSE, D-020) și anunțul în pagină (sunet, titlu, notificare, D-022): `public/js/queue.js`. Pe live din 2026-12-14 (PR #27): timpul estimat din duratele reale ale cursului (media ultimelor 10 pe tip, 5 / 15 minute până există, o durată contează cel mult 60 de minute; D-023): `src/eta.js` | `test/queue.test.js`, `test/queue-events.test.js`, `test/eta.test.js` | `GET …/queue` 200 ca studentul de test, 2026-12-13 |
| M-07 | Digest zilnic / săptămânal configurabil + notificări la răspuns | todo | Parțial (N1, D-027, D-028): emailul la răspuns, către autorul întrebării, student, fără niciun nume, prin outbox: `src/notify.js`, `src/mail.js`, `src/routes/answers.js`; setările: `src/routes/notifications.js`. Digest-ul zilnic sau săptămânal (N2), doar pentru studenții care îl cer, o dată pe perioadă, din job-ul `POST /api/jobs/digest` declanșat de `.github/workflows/digest.yml`: `src/digest.js`, `src/routes/jobs.js`. Pagina „Notificări prin email” (N3, DS-p43-settings), cu linkul de pe pagina „Acasă”: `public/settings.html`, `public/js/settings.js`, `public/js/settings-text.js` | `test/notify.test.js`, `test/digest.test.js`, `test/mail.test.js`, `test/config.test.js`, `test/no-leak.test.js`, `test/pages.test.js`, `test/page-scripts.test.js` | – (Brevo nu e încă configurat pe Render) |
| M-08 | Statistici pentru profesor: teme, timp mediu de răspuns, participare | todo | Construit (D-026): API-ul, doar pentru profesor, cu numere agregate, niciodată câți autori diferiți: `src/routes/stats.js`; pagina `public/stats.html`, `public/js/stats.js`, `public/js/stats-text.js`, cu linkul „Statistici” pe pagina cursului, doar pentru profesor. Lipsește validarea profesorului, pe datele reale din pilot (DoD-5) | `test/stats.test.js`, `test/no-leak.test.js`, `test/page-scripts.test.js` (texte), `test/pages.test.js` | Pe live, în cursul de test, 2026-12-15 08:58 (verificat de mine): `GET …/stats` 200 ca profesorul de test (6 întrebări, 3 cu răspuns, 3 fără, media 560 de minute; în răspuns niciun nume sau email), 403 ca asistentul de test și ca studentul de test, `/stats.html` 200. În browser, 2026-12-15 09:05 (Claude, ca profesorul de test): linkul „Statistici” pe pagina cursului, pagina arată „9 ore și 20 de minute”, „Media pe 3 întrebări cu răspuns; 3 încă fără răspuns.”, folderele (Teme și laborator 3, Examen 1, Logistică 1, Proiect 1, Altele 0) și participarea (2 studenți, 6 întrebări, 3 răspunsuri de la colegi, 1 comentariu), fără alertă; la 360 px, fără derulare pe orizontală |
| M-09 | Roluri: student, asistent, profesor, admin | todo | Parțial: rolurile de curs `migrations/1797055519137_courses.js:31`, admin `src/auth/require-role.js`. Adminul nu are încă nicio funcție proprie | `test/roles.test.js` (matrice rol × rută) | login pe cele 4 conturi, cu rolurile pe curs: `scripts/smoke.sh`, 2026-12-12 |

## Cerințe tehnice specifice
| ID | Cerință | Status | Cod | Test | Dovadă live |
|---|---|---|---|---|---|
| T-01 | Anonimat pe server în API, export, notificări, căutare + test de ne-scurgere pe toate rutele | todo | Parțial, API-ul de acum: `src/authorship.js` (D-010, D-013). Căutarea (pe live din 2026-12-14): nu caută în nume și dă doar rezumate (D-025); pagina „fără răspuns”: autorii ca în listă. Emailurile și digestul nu numesc pe nimeni (D-028): `src/notify.js`, `src/digest.js`; citatele nu au nume (D-032). Lipsește exportul | `test/no-leak.test.js` (toate rutele de acum, și căutarea după fiecare nume), `test/search.test.js`, `test/authorship.test.js`, `test/edit.test.js` (modificarea nu arată autorul), `test/notify.test.js`, `test/digest.test.js` | profesorul și asistentul nu au primit numele sau emailul autorului anonim: verificarea din 2026-12-12. Modificarea postărilor: pe live, neverificat în browser |
| T-02 | Similaritate pe text normalizat, cu prag, testată pe întrebările reale din pilot | todo | Parțial: trigrame pe titlul normalizat, prag provizoriu 0,3: `src/similar.js` (D-018, Q-005). Lipsește calibrarea pe întrebările din pilot | `test/similar.test.js` | pe live, neverificat în browser |
| T-03 | Coada în timp real (SSE / WebSocket), corectă la înscrieri / retrageri simultane | done | Corectă la înscrieri, retrageri și chemări simultane (blocarea sesiunii): `src/routes/queue.js`. Timpul real prin SSE (D-020): `src/live.js`, `public/js/queue.js`; verificat local în două browsere, și după ce legătura cade | `test/queue.test.js`, `test/queue-events.test.js` | Pe live, în cursul de test, 2026-12-13 07:23–07:26Z: fluxul studentului de test răspunde 200 `text/event-stream`; profesorul de test deschide o sesiune și `data: changed` ajunge la student după 68 ms; fluxul rămâne deschis 150 s, cu linia de menținere la 23, 48, 73, 98, 123 și 148 s (proxy-ul Render nu îl oprește și nu îl ține în buffer); sesiunea închisă la final (204, `changed` după 258 ms) |
| T-04 | Digest dintr-un job, cu grupare, fără duplicate | todo | Construit (D-004): job-ul `POST /api/jobs/digest`, cu secret, chemat zilnic de `.github/workflows/digest.yml`; grupat pe curs, o singură dată pe persoană și perioadă (`digest_log`, unic), fără întrebările unite cu altele: `src/digest.js`, `src/routes/jobs.js` | `test/digest.test.js` | – (de rulat pe live după ce Brevo și secretul sunt setate) |

## Twist
| ID | Cerință | Status | Cod | Test | Dovadă live |
|---|---|---|---|---|---|
| W-01 | Prioritate non-FIFO: așteptare, a câta vizită, scurtă / lungă, subiect prioritar (regula stabilită cu profesorul) | todo | Pe live: `src/queue-rule.js` (D-021), cu valorile din Q-003 | `test/queue-rule.test.js`, `test/queue.test.js` | – |
| W-02 | Poziție stabilă și explicabilă | todo | Pe live (API): ordinea nu depinde de ceas, nimeni nu e depășit de mai mult de 2 ori, iar API-ul spune poziția și de câte ori a fost depășit: `src/queue-rule.js` (D-021). Pe live: pagina explică locul fiecăruia: `public/js/queue-text.js` | `test/queue-rule.test.js`, `test/page-scripts.test.js` | – |
| W-03 | Timp estimat învățat din duratele reale | todo | Pe live din 2026-12-14 (PR #27): media ultimelor 10 durate reale pe tip (scurtă / lungă) din curs, 5 / 15 minute până există, o durată contează cel mult 60 de minute (D-023): `src/eta.js`, folosit de `src/routes/queue.js`; pagina: `public/js/queue-text.js` | `test/eta.test.js`, `test/queue.test.js` | – (nicio sesiune reală încă, deci nicio durată reală din care să învețe; neverificat pe live) |
| W-04 | O postare anonimă editată, citată, exportată sau trimisă în digest nu dezvăluie autorul | todo | Parțial. Modificarea: `src/routes/questions.js`, `answers.js`, `comments.js`. Citarea (D-032): un citat nu are niciodată numele, la niciun nivel, oricine citează: `public/js/question-text.js`, `public/js/answers.js`. Digestul și emailurile nu numesc pe nimeni (D-028): `src/digest.js`, `src/notify.js`. Lipsește exportul (D-033) | `test/edit.test.js`, `test/no-leak.test.js`, `test/page-scripts.test.js` (citatul: dus prin parserul serverului dă aceeași postare; fără nume pentru fiecare nivel), `test/digest.test.js`, `test/notify.test.js` | modificarea: pe live, neverificat în browser; citarea: de verificat pe live după PR |
| W-05 | Staff-ul vede autorul doar la nivelul permis | todo | Pentru întrebări, răspunsuri și comentarii: `src/authorship.js` (D-013) | `test/authorship.test.js`, `test/no-leak.test.js` | profesorul și asistentul nu au primit numele sau emailul autorului anonim: verificarea din 2026-12-12 |
| W-06 | Fuziunea păstrează anonimatul fiecărei întrebări | todo | `src/routes/merge.js`, `src/authorship.js` (D-019) | `test/merge.test.js`, `test/no-leak.test.js` | pe live, neverificat în browser |

## Definition of Done
| ID | Cerință | Status | Dovadă |
|---|---|---|---|
| DoD-1 | Pilot ≥ 2 săptămâni, ≥ 20 de întrebări reale, ≥ 15 colegi (PILOT.md) | todo | – (pilotul nu a pornit) |
| DoD-2 | Testul de ne-scurgere acoperă toate rutele (lista în README) | todo | Parțial: rutele de acum sunt acoperite (`test/no-leak.test.js`) și listate în README |
| DoD-3 | Detecția de similare prinde ≥ 3 duplicate reale din pilot | todo | – |
| DoD-4 | Coada stabilă și explicabilă (teste), rulată la o sesiune reală, dacă a existat | todo | – |
| DoD-5 | Profesorul a validat statisticile; feedback în INTERVIEW.md | todo | – (interviul inițial: 2026-12-11). Demo-ul de joi, 17 decembrie, nu mai are loc (vacanța a început mai devreme); validarea se mută la susținerea din ianuarie, iar dacă nu are loc, PILOT.md o spune |

## Cerințe comune (catalog §2)
| ID | Cerință | Status | Cod / document | Test | Dovadă |
|---|---|---|---|---|---|
| COM-01 | API documentat + contract C- | done | `docs/API.md`; C-001 în `docs/agents/CONTRACTS.md` | testele HTTP din `test/` | – |
| COM-02 | ≥ 6 tabele cu relații reale | done | 17 tabele ale aplicației, fără `session` și `pgmigrations`: `migrations/`; diagrama: `docs/agents/ARCHITECTURE.md` | `test/migrations.test.js:18` | toate pe live: migrările rulează înainte de start, `GET /api/courses` răspunde din tabelele cursurilor, iar întrebarea, răspunsul, comentariul și votul din verificarea din 2026-12-12 folosesc celelalte 4 |
| COM-03 | Migrări versionate, rulate la deploy | done | `migrations/`, `scripts/migrate.js` | `test/migrations.test.js:18`, `:45` | login-ul pe live merge pe schema creată de prima migrare (2026-12-11) |
| COM-04 | Seed real | todo | Doar conturile și cursul de test: `scripts/seed-test-accounts.js` | `test/seed.test.js` | – |
| COM-05 | Docker Compose | done | `docker-compose.yml` (baza de date locală) | rulează sub toate testele locale | – |
| COM-06 | ≥ 2 roluri | done | `src/auth/require-role.js` | `test/roles.test.js` | `scripts/smoke.sh`, login cu 4 roluri, 2026-12-12 |
| COM-07 | Validarea datelor de intrare | todo | Pentru rutele de acum: `src/routes/auth.js:34`, `src/routes/register.js:14`, `src/posts.js` | `test/auth.test.js:55`; `test/register.test.js:138` | – |
| COM-08 | ≥ 10 teste, ≥ 4 pe twist | done | 751 de teste (2026-12-19); pe twist, partea A: `test/authorship.test.js`, `test/no-leak.test.js`; partea B: `test/queue-rule.test.js`, `test/queue.test.js`, `test/queue-events.test.js`, `test/queue-mock.test.js`, `test/eta.test.js`; atașamentele fără autor: `test/files.test.js`, `test/attachments.test.js` | `npm test` | CI pe fiecare PR (PR #47, #48: verde) |
| COM-09 | CI pe Postgres real | done | `.github/workflows/ci.yml` | – | [rularea de pe `main`, 2026-12-12](https://github.com/Edward628/web2-p43/actions/runs/48941270110) |
| COM-10 | Live, cu HTTPS | done | `docs/DEPLOY.md` | `test/health.test.js` | https://web2-p43.onrender.com/health: 200 |
| COM-11 | ≥ 25 de commit-uri pe ≥ 8 zile | done | 158 de commit-uri (fără merge-uri) pe 10 zile | – | `git log` pe `main`, 2026-12-19 |
| COM-12 | README | todo | `README.md`; lista rutelor din testul de anonimat există; starea proiectului se completează la livrare | – | – |
| COM-13 | SUBMISSION.md | todo | – | – | – |
| COM-14 | ≥ 8 decizii D- | done | 19 aprobate: `docs/agents/DECISIONS.md` | `ledger-lint.py` în CI | – |
| COM-15 | ≥ 10 intrări în AI_LOG.md | done | 10 intrări, scrise de proprietar (2026-12-10 – 2026-12-18) | – | `AI_LOG.md` pe `main`, 2026-12-19 |
| COM-16 | Accesibilitate | todo | Regulile: `docs/design/DESIGN.md`; fără un audit încă | – | – |
| COM-17 | Secretele doar în `.env` | done | `.gitignore`, `.env.example`, `src/config.js:5` | `test/config.test.js` | istoricul git conține doar `.env.example` |
