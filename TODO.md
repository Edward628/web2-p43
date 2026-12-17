# TODO · P43

Ce a rămas de făcut, în ordine. Starea fiecărei cerințe: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).
Termene: [docs/PLAN-P43.md](docs/PLAN-P43.md). Actualizat: 2026-12-17.

## Acum
- [x] Auto-deploy la merge în `main` (2026-12-13; dovada, cu orele, în REQUIREMENTS.md)
- [x] Manual Deploy pentru PR 5–8 (`97b4a4a`), smoke pe live și dovezile în REQUIREMENTS.md
- [x] PR 9, 10 și 11 pe live prin auto-deploy (2026-12-13)
- [ ] Verificarea în browser, pe live, a PR 9, 10 și 11, apoi dovada în REQUIREMENTS.md

## Q&A pentru pilot (twist, partea A)
Pilotul de 2 săptămâni trebuie să pornească cel târziu pe 26 decembrie.
- [x] PR 1–4: decizii, machete, cursuri și membri, conturi prin link de invitație
- [x] PR 5: întrebări pe server, regula „cine vede autorul”, markdown, testul de ne-scurgere pe toate rutele
- [x] PR 6: paginile curs, întrebare nouă, întrebare
- [x] PR 7: răspunsuri (profesor și asistenți / studenți), răspuns validat
- [ ] Cursul pilot și linkul profesorului, apoi linkul pentru colegi (după PR 7, D-012); pilotul pornește acum, cu linkul trimis pe grupul colegilor, nu pe Classroom
- [ ] PILOT.md, din ziua în care pornește pilotul
- [x] PR 8: comentarii, voturi „și eu vreau să știu”
- [x] PR 9: modificarea postărilor proprii

## După pornirea pilotului (câte un plan pentru fiecare)
- [x] PR 10: întrebări similare la scriere (D-018)
- [x] PR 11: fuziunea duplicatelor (D-019)
- [ ] După ce pilotul are destule întrebări: calibrarea pragului ([Q-005](docs/agents/OPEN-QUESTIONS.md)), cu duplicatele reale prinse și cele ratate, și de ce
- [x] Căutare cu filtre (S1, D-025); pagina „întrebări fără răspuns” cu SLA de 48 de ore (S2, D-024): pe live din 2026-12-14 (PR #30, #31)
- [ ] Coada de consultații, twist partea B (D-021, D-023): Q1 (sesiuni, înscriere, regula, API) pe live; machetele DS-p43-queue aprobate; Q2 (timp real și pagina) pe live; Q3 (timpul estimat) pe live din 2026-12-14 (PR #27)
- [ ] O sesiune reală de consultații, opțională (fișa: „dacă a existat”): 6 sau 7 ianuarie (D-009), 16–17 decembrie doar dacă e totul pe live la timp; dacă nu are loc, PILOT.md o spune
- [ ] Notificări și digest ([Q-010](docs/agents/OPEN-QUESTIONS.md), [Q-013](docs/agents/OPEN-QUESTIONS.md)); de ales un serviciu de email
- [ ] Statistici pentru profesor: pe live din 2026-12-15 (M-08); validarea lui (DoD-5) se mută la susținerea din ianuarie, fără demo pe 17 decembrie; dacă nu are loc, PILOT.md o spune
- [ ] Atașamente ([Q-009](docs/agents/OPEN-QUESTIONS.md)), anunțuri, urmărirea întrebărilor
- [ ] Pagina de administrare

## Livrare (10 ianuarie)
- [ ] SUBMISSION.md
- [ ] AI_LOG.md: cel puțin 10 intrări, scrise de mine
- [ ] Commit-uri în cel puțin 8 zile diferite
- [ ] Audit de accesibilitate și de securitate
- [ ] Exportul bazei de date live (docs/DEPLOY.md), video

## Întrebări deschise
Textul complet: [docs/agents/OPEN-QUESTIONS.md](docs/agents/OPEN-QUESTIONS.md).

| ID | Întrebarea | Cine răspunde | Blochează |
|---|---|---|---|
| Q-005 | Pragul de similaritate | eu, pe întrebările din pilot | întrebările similare |
| Q-009 | Limita de mărime a atașamentelor | eu | atașamentele |
| Q-010 | Contează GitHub Actions ca „job pe server”? | cadrul de la laborator | digest-ul |
| Q-013 | Cine primește digest-ul | eu | digest-ul |
| Q-014 | Cine e staff pe curs, în afară de profesor | profesorul | rolul de asistent în pilot |
| Q-015 | Login-ul trimite la „Acasă” pe cineva deja intrat în cont? | eu | pagina de login |
