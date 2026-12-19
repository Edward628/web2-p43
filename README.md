# P43 · Q&A de curs + coadă de office hours

Proiectul II, Web Avansat, anul 3 · Suciu Eduard-Raul · Categoria C · Universitate · ★★★

Platformă de întrebări și răspunsuri per curs, cu răspunsuri validate de profesor, niveluri de anonimat și detecție de întrebări similare, plus o coadă live pentru consultații, cu poziție în timp real și prioritizare corectă.

> Stare: serverul scheletului de deploy (health, autentificare, sesiuni, roluri), CI, cursuri și conturi prin link de invitație, live pe Render (pașii: docs/DEPLOY.md). Întrebările și răspunsurile sunt scrise și testate, dar nu sunt încă pe live (docs/REQUIREMENTS.md).

## Live
- URL: https://web2-p43.onrender.com (Render Free + Neon Free, D-003)
- Health: https://web2-p43.onrender.com/health
- Primul deploy reușit: 2026-12-11; `scripts/smoke.sh` a trecut pe URL-ul live (health, 401 fără sesiune, login pentru toate cele 4 roluri).
- Pe planul Free serverul se oprește după 15 minute fără trafic; prima cerere după aceea durează aproximativ un minut.

## Scope (fișa P43)

### Cerințe funcționale (must)
- Cursuri cu membri (studenți, asistenți, profesor), foldere / etichete (teme, examen, logistică), anunțuri.
- Întrebări cu editor markdown + cod, atașamente, nivel de anonimat (public / anonim pentru colegi / anonim și pentru profesor), urmărire.
- Răspunsuri de la studenți și de la staff, separate vizual; profesorul poate marca „răspuns validat”; comentarii pe răspunsuri; voturi „și eu vreau să știu”.
- Detecție de întrebări similare la scriere („există deja: …”) și fuziune de duplicate de către staff, cu păstrarea răspunsurilor.
- Căutare full-text cu filtre; pagina „întrebări fără răspuns” pentru staff, cu SLA și indicator.
- Coada de office hours: profesorul deschide o sesiune (fizică sau online), studenții se înscriu cu subiectul, văd poziția și timpul estimat, sunt chemați cu notificare; profesorul vede coada live și notează durata.
- Digest zilnic / săptămânal pe email (configurabil) și notificări la răspuns.
- Statistici pentru profesor: ce teme generează cele mai multe întrebări, timp mediu de răspuns, participare.
- Roluri: student, asistent, profesor, admin.

### Cerințe tehnice specifice
- Anonimatul e aplicat pe server în toate căile (API, export, notificări, căutare); test care demonstrează că nicio rută nu scurge autorul.
- Similaritatea e calculată pe text normalizat (TF-IDF / embeddings locale / trigrame) cu prag; testată pe întrebările reale din pilot.
- Coada e în timp real (SSE / WebSocket) și corectă la înscrieri / retrageri simultane (test).
- Digest-urile pleacă dintr-un job, cu grupare și fără duplicate.

### Twist: coada corectă și anonimatul care ține
- Coada nu e FIFO: regula de prioritate, stabilită cu profesorul, combină timpul de așteptare, de câte ori a venit studentul în sesiune, întrebare „scurtă” sau „lungă” și dacă profesorul a marcat un subiect ca prioritar.
- Poziția afișată e stabilă (nu sare înainte și înapoi la fiecare recalculare) și explicabilă. Timpul estimat se învață din duratele reale.
- Un răspuns anonim editat, citat în alt thread, exportat sau trimis în digest nu dezvăluie autorul. Staff-ul vede autorul doar la nivelul permis. Fuziunea duplicatelor păstrează nivelurile de anonimat ale fiecărei întrebări.

### Definition of Done
- Pilotul a rulat minim 2 săptămâni: minim 20 de întrebări reale, minim 15 colegi (PILOT.md).
- Testul de ne-scurgere a anonimatului acoperă toate rutele (lista în README).
- Detecția de similare prinde minim 3 duplicate reale din pilot.
- Coada e stabilă și explicabilă (teste pe regula de prioritate) și a rulat la o sesiune reală, dacă a existat.
- Profesorul a validat statisticile; feedback-ul e în INTERVIEW.md.

## Variabilele mele
| Variabilă | Valoare | Unde se decide |
|---|---|---|
| Cursul real și profesorul | Ingineria sistemelor de programare, prof. Alex Dorobantiu (ULBS); consultații miercuri și joi, 9:00–13:00, fizic și online | D-009 |
| Regula de prioritate din coadă | forma, de la profesor: întrebările scurte trec în față, fără să-i întârzie pe cei din urmă; valorile au fost propuse de asistent (Claude) și acceptate de mine, pe baza interviurilor (nimeni nu e depășit de mai mult de 2 ori; „Nu a venit” marcat de profesor sau asistent după 5 minute) | Q-003, D-021, D-023 |
| Pragul de similaritate | se calibrează pe întrebările din pilot | Q-005 |
| SLA-ul de răspuns | 48 de ore calendaristice de la întrebare, la fel pentru toate; după exemplul din fișă, propus de asistent (Claude) și acceptat de mine (profesorul: „Depinde de intrebare”) | Q-004, D-024 |

## Input uman
- INTERVIEW.md: 5 colegi (2026-12-07 – 2026-12-10) și profesorul (2026-12-11), care a acceptat pilotul pe cursul lui (D-009). Feedback-ul după demo urmează.
- PILOT.md: va fi creat la pornirea pilotului.

## Stack
- Backend: Node + Express (D-001)
- Bază de date: PostgreSQL; în producție Neon Free (D-001, D-003)
- Interfață: HTML + JS fără framework, servită de același server (D-002)
- Hosting: Render Free (D-003)
- Digest: declanșat de un workflow GitHub Actions programat, logica rulează pe server (D-004)
- Atașamente: în Postgres, cu limită de mărime (D-005)

## Rulare locală
Cerințe: Node 24 (`.nvmrc`), Docker (pentru Postgres 17).

```bash
nvm install 24 && nvm use 24
cp .env.example .env          # completează toate valorile; secrete: openssl rand -hex 32
docker compose up -d --wait   # Postgres pe localhost (POSTGRES_PORT), plus baza <db>_test
npm ci
npm run migrate               # aplică migrațiile pe DATABASE_URL
npm run seed                  # creează / actualizează cursul de test și câte un cont de test pe rol
npm run course-admin -- create-course --name "Curs local" --folder Teme   # un curs; linkurile de invitație: docs/DEPLOY.md
npm run dev                   # http://localhost:3000/health
npm test                      # testele rulează pe TEST_DATABASE_URL (baza e golită)
npm run lint
```

`.env` nu se comite (e ignorat de git). API-ul: [docs/API.md](docs/API.md).
Cookie-ul de sesiune e `Secure`. Pentru login din browser pe http local, pune
`DEV_INSECURE_COOKIE=1` în `.env` (D-008; aplicația refuză să pornească dacă e
setat împreună cu `NODE_ENV=production`). Cu curl, poți trimite `X-Forwarded-Proto: https`.

## Rute acoperite de testul de anonimat
`test/no-leak.test.js` citește rutele din aplicația pornită și le apelează pe fiecare ca
vizitator fără cont, utilizator din afara cursului, alt student, asistent, profesor și
admin, cu cereri bune și greșite. Răspunsul (corp și antete) nu are voie să conțină id-ul
sau emailul autorului, iar numele doar pentru cine are voie să-l vadă (D-013). Testul pică
dacă o rută nouă nu are un caz în test sau lipsește din lista aceasta.

- `GET /health`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/register`
- `GET /api/me`
- `GET /api/me/notifications`
- `PUT /api/me/notifications`
- `POST /api/jobs/digest`
- `GET /api/courses`
- `GET /api/courses/:courseId`
- `GET /api/courses/:courseId/questions`
- `POST /api/courses/:courseId/questions`
- `GET /api/courses/:courseId/questions/:questionId`
- `GET /api/courses/:courseId/questions/:questionId/answers`
- `POST /api/courses/:courseId/questions/:questionId/answers`
- `PUT /api/courses/:courseId/questions/:questionId/answers/:answerId/validation`
- `DELETE /api/courses/:courseId/questions/:questionId/answers/:answerId/validation`
- `GET /api/courses/:courseId/answer-counts`
- `GET /api/courses/:courseId/questions/:questionId/comments`
- `POST /api/courses/:courseId/questions/:questionId/answers/:answerId/comments`
- `PUT /api/courses/:courseId/questions/:questionId/vote`
- `DELETE /api/courses/:courseId/questions/:questionId/vote`
- `POST /api/courses/:courseId/questions/:questionId/attachments`
- `GET /api/courses/:courseId/questions/:questionId/attachments/:number`
- `DELETE /api/courses/:courseId/questions/:questionId/attachments/:number`
- `PUT /api/courses/:courseId/questions/:questionId/follow`
- `DELETE /api/courses/:courseId/questions/:questionId/follow`
- `GET /api/courses/:courseId/queue`
- `GET /api/courses/:courseId/unanswered`
- `GET /api/courses/:courseId/stats`
- `GET /api/courses/:courseId/export`
- `GET /api/courses/:courseId/queue/events`
- `POST /api/courses/:courseId/sessions`
- `DELETE /api/courses/:courseId/sessions/:sessionId`
- `PUT /api/courses/:courseId/sessions/:sessionId/priority`
- `POST /api/courses/:courseId/sessions/:sessionId/entries`
- `DELETE /api/courses/:courseId/sessions/:sessionId/entries/mine`
- `PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/kind`
- `POST /api/courses/:courseId/sessions/:sessionId/next`
- `PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/done`
- `PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/no-show`
- `GET /api/courses/:courseId/vote-counts`
- `GET /api/courses/:courseId/announcements`
- `POST /api/courses/:courseId/announcements`
- `GET /api/courses/:courseId/announcements/:announcementId/source`
- `PUT /api/courses/:courseId/announcements/:announcementId`
- `DELETE /api/courses/:courseId/announcements/:announcementId`
- `PUT /api/courses/:courseId/questions/:questionId`
- `PUT /api/courses/:courseId/questions/:questionId/answers/:answerId`
- `PUT /api/courses/:courseId/questions/:questionId/answers/:answerId/comments/:commentId`
- `GET /api/courses/:courseId/questions/:questionId/source`
- `POST /api/courses/:courseId/questions/similar`
- `GET /api/courses/:courseId/questions/:questionId/duplicates`
- `PUT /api/courses/:courseId/questions/:questionId/merge`
- `DELETE /api/courses/:courseId/questions/:questionId/merge`
- `GET /api/courses/:courseId/questions/:questionId/answers/:answerId/source`

Paginile din `public/` sunt fișiere statice, la fel pentru toți, fără date din baza de date.

## Documente
- Plan: [docs/PLAN-P43.md](docs/PLAN-P43.md)
- Cerințe și stare: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md); ce a rămas: [TODO.md](TODO.md)
- Registrul: [docs/agents/](docs/agents/)
- Design: [docs/design/](docs/design/)
