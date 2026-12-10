# Plan Proiect II · P43 · Q&A de curs + coadă de office hours

Construit **doar** din: fișa P43 din catalog, secțiunile generale ale catalogului (§2, §4, §5, §6, §7), Lab 1, Lab 2 și raportul AI pentru Proiectul I (P27).
Sursa fiecărei cerințe e trecută în paranteze: **[Fișă]**, **[Catalog §n]**, **[Lab 2 · X]**, **[Raport P1]**.
Ce e marcat **(sugestie)** e propunerea mea, nu o cerință. O decizi tu și o treci ca PROPOSAL → D- în DECISIONS.md.

> Validare alegere: P1 a fost P27 (categoria F, ★★★★). P43 e categoria C, ★★★. E altă categorie și, cum P1 nu a fost ★★★, regula de dificultate nu se aplică. Alegerea respectă regulile Rundei 2 [Lab 2 · Runda 2].

---

## 0. Unde ești azi (luni, 7 decembrie 2026)

| Termen | Ce | Sursa |
|---|---|---|
| 6 dec (trecut!) | A (live „hello + login”) și B (CI) ar fi trebuit să fie gata | [Lab 2 · Ce facem] |
| **joi 10 dec** | Interviul făcut. La laborator se verifică live, CI și interviul | [Lab 2 · C, Calendar] |
| **dum 13 dec, 23:59** | **Checkpoint P2** (lista din §2 mai jos) | [Lab 2 · Checkpoint] |
| joi 17 dec | Review pe URL-ul live la laborator | [Lab 2 · Calendar] |
| **20 dec** | Gate-uri + twist terminate; demo pe live cu clientul (profesorul) | [Lab 2 · C, Calendar] |
| 21 dec – 10 ian | Vacanță, fără laborator: doar finisaje | [Lab 2 · Calendar] |
| 7 ian | Rulezi prompt-ul „evaluator AI” pe SUBMISSION.md | [Lab 2 · H] |
| **dum 10 ian, 23:59** | **Livrare finală**. Repo-ul se îngheață | [Lab 2 · Calendar] |
| mar 12 ian / mie 13 ian | Raportul AI / RESPONSE.md | [Lab 2 · Calendar] |
| joi 14 sau 21 ian | Susținerea (12 min) | [Lab 2 · Calendar] |

**Ești deja în urmă cu A și B.** Le faci mâine, înaintea oricărei funcționalități.

### Cel mai mare risc specific P43: pilotul
DoD cere **pilot de minim 2 săptămâni, cu minim 15 colegi și minim 20 de întrebări reale** [Fișă · DoD]. Dacă pornește pe 14 decembrie, se termină pe 28 decembrie, în vacanță, când colegii pun mai puține întrebări.
→ **Partea de Q&A trebuie să fie live și folosibilă până pe ~11–12 decembrie.** Coada, digest-ul și statisticile vin după, în timpul pilotului.
→ Acordul profesorului îl ceri **mâine**. Fără un curs real și un profesor, nu ai proiect [Fișă · Input uman].

---

## 1. Lecții din raportul P1 → reguli pentru P2

Raportul P1 ți-a dat 52/100. Codul a fost bun, dar ai pierdut puncte pe livrabile [Raport P1]. Fiecare problemă devine o regulă din prima zi (pune-le în `docs/REQUIREMENTS.md` / checklist) [Lab 2 · Raportul AI]:

| Problemă în P1 | Regula pentru P2 |
|---|---|
| SUBMISSION.md lipsă (−1) | Creezi SUBMISSION.md **în ziua 1** cu tabelul DoD gol și îl actualizezi pe parcurs |
| INTERVIEW.md lipsă (gate la risc) | INTERVIEW.md + PILOT.md, ambele cerute de fișă, cu persoană, rol, dată, canal, acord |
| Un singur rol (admin din env) | 4 roluri reale în DB: student, asistent, profesor, admin [Fișă]. Test pe matricea rol × rută (401/403) [Lab 2 · F] |
| ledger-lint nu rula în CI | `python3 docs/agents/tools/ledger-lint.py` e pas în `ci.yml` din ziua 1 [Lab 2 · B] |
| README „Online” depășit | README ținut la zi. Fără afirmații care nu se confirmă |
| Un singur `schema.sql`, fără migrări versionate | Migrări versionate, rulate automat la deploy [Catalog §2, Lab 2 · A] |
| 71% din commit-uri în 3 zile | Commit-uri în fiecare zi lucrată. Minim 25, pe minim 8 zile [Catalog §2] |
| Must-uri tăiate fără aprobare (Q-009 deschis) | Ce tai din scope devine decizie D- aprobată [Lab 2 · G] |
| Fără screenshot-uri/verificare a designului | Verifici UI-ul pe live după fiecare merge |
| Fără conturi de test | Un cont de test per rol, în seed-ul de producție, verificate cu `scripts/smoke.sh` [Lab 2 · A, H] |

Ce a mers bine în P1 și poți refolosi ca experiență (nu cod copiat): scrypt + `timingSafeEqual`, cookie HttpOnly/Secure/SameSite, rate limit la login, SQL parametrizat, fără `innerHTML`, SSE, teste cu aserțiuni reale [Raport P1].

---

## 2. Săptămâna asta (7–13 dec): gate-urile + checkpoint

### Luni 7 – Marți 8 dec · Setup, deploy, CI (A + B)
1. Repo nou, `git init -b main`, `/graffino-agentic-code-setup`, repo public creat cu `gh` [Lab 1 · B].
2. Citește raportul P1 cu prompt-ul din Lab 2 (verifici fiecare punct în cod și îl transformi în regulă) [Lab 2 · Raportul AI].
3. `docs/REQUIREMENTS.md`: o linie per must, cerință tehnică, regulă de twist și item DoD. Coloane: ID, cerință, status, cod (fișier:linie), test, dovadă live [Lab 2 · D]. Ai lista completă în §6.
4. Deploy skeleton: login + `/health` care verifică și DB-ul, HTTPS, build de producție, secrete doar în env, DB persistentă, migrări la deploy, deploy automat la merge pe `main` [Lab 2 · A]. Scrii pașii în `docs/DEPLOY.md`.
   - Ai nevoie și de **un job pentru digest-uri** [Fișă]. Job-ul trebuie să ruleze pe server [Lab 2 · A, regula 6]. Alege un hosting care suportă worker sau cron, sau verifică explicit cum îl rulezi. Lab 2 notează că Render pe plan gratuit adoarme și are disc efemer, iar Vercel nu are worker permanent [Lab 2 · A].
   - **Atașamentele** merg într-un volum sau în S3, nu pe disc efemer [Lab 2 · A, regula 5].
5. `.github/workflows/ci.yml`: install, lint, teste pe Postgres real (service container), `ledger-lint.py`, `npm audit` [Lab 2 · B].
6. `scripts/smoke.sh <url>` (health 200, login 200, rută protejată 401, login pe fiecare cont de test) [Lab 2 · A].
7. Primele PROPOSAL-uri: stack, hosting [Lab 2 · A].

**(sugestie) Stack:** Node + PostgreSQL + SSE, pentru că le-ai folosit deja în P1. În plus, Postgres are full-text search și extensia `pg_trgm` pentru trigrame, utile pentru căutare și similaritate (verifică-le înainte să le pui în D-).

### Marți 8 – Joi 10 dec · Input uman (C, gate)
Fișa cere [Fișă · Input uman]:
- **Interviu cu profesorul**: ce întrebări primește pe email, de ce nu răspunde pe grupuri.
- **Interviu cu 5 colegi**: de ce nu întreabă la curs.
- Acordul cadrului didactic pentru pilot.

Pregătire: prompt-ul din Lab 2 · C („Propose 12 open questions…”). Agentul propune **doar întrebările**, nu răspunsurile [Lab 2 · C]. Ce trebuie să afli de la profesor (variabilele tale [Fișă]):
- cursul real și profesorul;
- **regula de prioritate din coadă**: cât contează timpul de așteptare, a câta oară vine studentul, întrebare scurtă/lungă, subiect marcat prioritar;
- **SLA-ul de răspuns** (fișa dă 48h doar ca exemplu);
- **pragul de similaritate**, pe care îl calibrezi apoi pe datele din pilot;
- dacă ține consultații și când (pentru sesiunea reală a cozii);
- ce statistici vrea să vadă;
- foldere/etichete pentru cursul lui (teme, examen, logistică);
- digest zilnic sau săptămânal.

După interviu: prompt-ul „Here are my notes…”. Fiecare răspuns care schimbă o cerință devine PROPOSAL care citează linia din interviu. Ce rămâne neclar devine Q- [Lab 2 · C]. Template INTERVIEW.md: [Lab 2 · C].

### Miercuri 9 – Duminică 13 dec · Schema, auth, primul /plan pe twist
- `/plan` schema DB + migrări (minim 6 tabele cu relații reale [Catalog §2]).
  **(sugestie)** tabele: `users`, `courses`, `course_members` (rol per curs), `folders`, `questions`, `answers`, `comments`, `votes` („și eu vreau să știu”), `follows`, `attachments`, `announcements`, `oh_sessions`, `queue_entries`, `notifications` / `digest_log`.
- `/plan` auth cu cele 4 roluri. Rolul îl stabilește serverul, nu corpul cererii [Lab 2 · F].
- Design: tokens + listă ecrane DS- + mock-uri confirmate pentru ecranele din pilot [Lab 1 · D].
- Primul `/plan` aprobat pentru twist [Lab 2 · Checkpoint].

### Checklist checkpoint 13 dec [Lab 2 · Checkpoint + Catalog §5]
- [ ] Proiect rezervat, fișa citită, `docs/REQUIREMENTS.md` creat
- [ ] Live, cu HTTPS, `/health` și login; deploy automat la merge pe `main`
- [ ] `ci.yml` cu teste pe Postgres real + `ledger-lint.py`, verde
- [ ] Interviul făcut, în INTERVIEW.md
- [ ] Schema DB + migrări inițiale (diagramă), DB pornită din `docker compose up`
- [ ] Minim 3 D-, cel puțin una care citează interviul
- [ ] Primul `/plan` aprobat pentru twist
- [ ] Commit-uri în minim 3 zile diferite, primele intrări în AI_LOG.md
- [ ] Listă de task-uri (Issues / TODO.md), punctele neclare ca Q-

---

## 3. 11–20 dec: MVP pentru pilot, apoi twist

Ordinea e dictată de pilot: întâi tot ce le trebuie colegilor ca să pună întrebări, apoi restul.

### Bucata 1 · Q&A minim pentru pilot (țintă: live ~11–12 dec)
- Cursuri cu membri, foldere/etichete, anunțuri [Fișă].
- Întrebări cu editor markdown + cod, **nivel de anonimat** (public / anonim pentru colegi / anonim și pentru profesor), urmărire [Fișă].
- Răspunsuri de la studenți și de la staff, separate vizual; „răspuns validat”; comentarii; voturi „și eu vreau să știu” [Fișă].
- Markdown randat sanitizat (XSS) [Catalog §2].
- **Anonimatul aplicat pe server de la prima linie de cod** (vezi twist). Nu îl adaugi după pilot.
- Pornește pilotul, apoi înregistrează în PILOT.md data de start, cursul și numărul de participanți.

### Bucata 2 · Twist A: anonimatul care ține [Fișă · Twist + Cerințe tehnice]
Regulile din fișă:
- Anonimatul e aplicat pe server **în toate căile**: API, export, notificări, căutare.
- Un răspuns anonim **editat, citat în alt thread, exportat sau trimis în digest** nu dezvăluie autorul.
- Staff-ul vede autorul doar la nivelul permis.
- Fuziunea duplicatelor păstrează nivelul de anonimat al fiecărei întrebări.
- **Test care demonstrează că nicio rută nu scurge autorul. Lista rutelor e în README** [Fișă · DoD].

**(sugestie)** de implementare: o funcție pură `presentAuthor(viewer, post)` prin care trece *orice* serializare. Testul de ne-scurgere parcurge lista de rute din README, cu un post anonim seed-uit și fiecare rol, și verifică că răspunsul nu conține id-ul, numele sau email-ul autorului. Același test acoperă exportul, digest-ul și notificările.
Întrebare de susținere de pregătit: *student anonim răspunde, staff-ul îl citează într-un anunț. Ce se întâmplă cu numele?* [Fișă].

### Bucata 3 · Similare, căutare, SLA [Fișă]
- Detecție de similare **la scriere** („există deja: …”), pe text normalizat (TF-IDF / embeddings locale / trigrame) cu prag.
- Fuziune de duplicate de către staff, cu păstrarea răspunsurilor (și a anonimatului).
- Căutare full-text cu filtre.
- Pagina „întrebări fără răspuns” pentru staff, cu SLA și indicator.
- DoD: prinde **minim 3 duplicate reale din pilot**. Pragul se calibrează pe întrebările reale. Notează ce **nu** a prins și de ce (întrebare de susținere) [Fișă].

### Bucata 4 · Twist B: coada de office hours [Fișă]
Funcționalitate:
- Profesorul deschide o sesiune (fizică sau online). Studenții se înscriu cu subiectul, văd poziția și timpul estimat și sunt chemați cu notificare. Profesorul vede coada live și notează durata.
- Timp real (SSE / WebSocket), **corectă la înscrieri / retrageri simultane (test)**.

Regula (twist):
- **Nu e FIFO.** Prioritatea combină: timpul de așteptare, de câte ori a venit studentul în sesiune, întrebare scurtă/lungă, subiect marcat prioritar. **Ponderile le stabilești cu profesorul**, nu le inventezi.
- Poziția afișată e **stabilă** (nu sare înainte și înapoi la fiecare recalculare) și **explicabilă**.
- Timpul estimat **se învață din duratele reale**.

**(sugestie)**:
- regula ca funcție pură, cu parametrii din config (valorile din interviu) [Lab 2 · D];
- stabilitatea definită explicit ca regulă testabilă, aprobată cu profesorul (de exemplu, ce evenimente au voie să mute un student înapoi);
- „explicabil” = UI-ul arată componentele scorului;
- concurența: constrângere unică (o intrare activă per student per sesiune) + `SELECT … FOR UPDATE`, testată cu N cereri paralele (`Promise.all`) pe Postgres real în CI [Lab 2 · E, F].

Edge cases de testat: egalitate de scor, coadă goală, student care iese și revine, subiect prioritar marcat în timpul sesiunii, fără durate istorice pentru estimare [Lab 2 · E]. Testul trebuie să pice întâi.
Întrebare de susținere: *student a doua oară azi, întrebare lungă, așteaptă de 20 min. Ce poziție are?* [Fișă].
Rulezi coada la **minim o sesiune reală**, dacă profesorul ține consultații. Ideal înainte de 18 dec, apoi o notezi în PILOT.md [Fișă].

### Bucata 5 · Notificări, digest, statistici [Fișă]
- Notificări la răspuns; digest zilnic/săptămânal configurabil, **dintr-un job, cu grupare și fără duplicate**. Digest-ul trece și el prin regula de anonimat.
- Statistici pentru profesor: ce teme generează cele mai multe întrebări, timp mediu de răspuns, participare.
- Local, mail-ul de test rulează în Docker [Catalog §2]. În producție ai nevoie de un serviciu real de email (decizie D-).

### 20 dec · Demo pe live cu profesorul
Profesorul **validează statisticile**, iar feedback-ul lui intră în INTERVIEW.md [Fișă · DoD, Lab 2 · C].

---

## 4. Vacanța (21 dec – 10 ian): finisaje, nu funcționalități noi
- Pilotul continuă până la minim 2 săptămâni. PILOT.md: perioada, nr. colegi (≥15), nr. întrebări (≥20), duplicatele găsite, sesiunea de coadă, interogarea SQL care produce cifrele (cum ai făcut în EXPERIMENT.md la P1).
- Edge cases, review de securitate cu sub-agent (checklist-ul din [Lab 2 · F]).
- README: scope, stack, variabile, diagramă de arhitectură, URL live, **lista rutelor acoperite de testul de anonimat**.
- API documentat (OpenAPI sau API.md) + intrare C- în CONTRACTS.md [Catalog §2].
- Minim 8 D-, 10 intrări AI_LOG scrise de tine [Catalog §2, §4].
- Video 3–5 min pe live, cu vocea ta: fluxul principal + twist-ul [Catalog §5].
- **7 ian**: prompt-ul „Act as the AI evaluator…” pe SUBMISSION.md [Lab 2 · H].
- Verificarea finală din [Lab 2 · Verificare finală] (CI verde, ledger-lint, `/health` 200, smoke, ≥8 zile, ≥25 commit-uri, fișierele cu numele exacte, fără `.env`).

---

## 5. Pregătirea susținerii (fără agent) [Lab 2 · I, Catalog §7]
- De două ori pe săptămână faci singur o modificare mică în twist, cu test (de exemplu: o pondere nouă în regula de prioritate, un nivel nou de anonimat, un câmp nou cu migrare + UI).
- Demonstrezi protecția la SQL injection și XSS (markdown-ul e locul evident).
- Răspunsurile la cele 3 întrebări din fișă (§3 de mai sus).

---

## 6. Schelet pentru `docs/REQUIREMENTS.md` (toate rândurile din fișă)

| ID | Cerință | Sursa |
|---|---|---|
| M-01 | Cursuri cu membri (student, asistent, profesor), foldere/etichete, anunțuri | Fișă must |
| M-02 | Întrebări: markdown + cod, atașamente, 3 niveluri de anonimat, urmărire | Fișă must |
| M-03 | Răspunsuri student vs. staff separate vizual, „validat”, comentarii, voturi „și eu” | Fișă must |
| M-04 | Similare la scriere + fuziune duplicate de staff, cu păstrarea răspunsurilor | Fișă must |
| M-05 | Căutare full-text cu filtre; pagina „fără răspuns” cu SLA și indicator | Fișă must |
| M-06 | Coada OH: sesiune fizică/online, înscriere cu subiect, poziție + ETA, chemare cu notificare, profesorul vede coada live și notează durata | Fișă must |
| M-07 | Digest zilnic/săptămânal configurabil + notificări la răspuns | Fișă must |
| M-08 | Statistici profesor: teme, timp mediu de răspuns, participare | Fișă must |
| M-09 | Roluri: student, asistent, profesor, admin | Fișă must |
| T-01 | Anonimat pe server în API, export, notificări, căutare + test de ne-scurgere pe toate rutele | Fișă tehnic |
| T-02 | Similaritate pe text normalizat cu prag, testată pe întrebări reale din pilot | Fișă tehnic |
| T-03 | Coadă în timp real (SSE/WS), corectă la înscrieri/retrageri simultane (test) | Fișă tehnic |
| T-04 | Digest din job, cu grupare, fără duplicate | Fișă tehnic |
| W-01 | Prioritate non-FIFO: așteptare, a câta vizită, scurtă/lungă, subiect prioritar (regulă negociată) | Fișă twist |
| W-02 | Poziție stabilă și explicabilă | Fișă twist |
| W-03 | ETA învățat din durate reale | Fișă twist |
| W-04 | Anonim editat / citat / exportat / în digest nu dezvăluie autorul | Fișă twist |
| W-05 | Staff vede autorul doar la nivelul permis | Fișă twist |
| W-06 | Fuziunea păstrează anonimatul fiecărei întrebări | Fișă twist |
| DoD-1 | Pilot ≥2 săptămâni, ≥20 întrebări reale, ≥15 colegi (PILOT.md) | Fișă DoD |
| DoD-2 | Testul de anonimat acoperă toate rutele (listă în README) | Fișă DoD |
| DoD-3 | Similare: ≥3 duplicate reale din pilot | Fișă DoD |
| DoD-4 | Coadă stabilă și explicabilă (teste), rulată la o sesiune reală dacă a existat | Fișă DoD |
| DoD-5 | Profesorul a validat statisticile, feedback în INTERVIEW.md | Fișă DoD |
| C-* | Comune: API documentat + C-, ≥6 tabele, migrări, seed real, Docker Compose, ≥2 roluri, validare, ≥10 teste (≥4 pe twist), CI, HTTPS live, ≥25 commit-uri / ≥8 zile, README, SUBMISSION.md, ≥8 D-, ≥10 AI_LOG, accesibilitate, secrete în .env | Catalog §2 |

---

## 7. Ce nu face agentul (niciodată)
Interviul, răspunsurile din interviu, datele pilotului, AI_LOG-ul, RESPONSE.md și rândurile OK din SUBMISSION.md fără dovadă [Lab 2 · Tips]. Un interviu inventat înseamnă proiect anulat [Catalog §4].
