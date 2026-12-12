# TODO · P43

Ce a rămas de făcut, în ordine. Starea fiecărei cerințe: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).
Termene: [docs/PLAN-P43.md](docs/PLAN-P43.md). Actualizat: 2026-12-12.

## Acum
- [ ] Auto-deploy-ul nu merge încă: Render nu primește evenimente de la GitHub, deci un merge în `main` nu ajunge singur pe live
- [x] Manual Deploy pentru PR 5–8 (`97b4a4a`), smoke pe live și dovezile în REQUIREMENTS.md
- [ ] Manual Deploy pentru PR 9, apoi dovada în REQUIREMENTS.md

## Q&A pentru pilot (twist, partea A)
Pilotul de 2 săptămâni trebuie să pornească cel târziu pe 26 decembrie.
- [x] PR 1–4: decizii, machete, cursuri și membri, conturi prin link de invitație
- [x] PR 5: întrebări pe server, regula „cine vede autorul”, markdown, testul de ne-scurgere pe toate rutele
- [x] PR 6: paginile curs, întrebare nouă, întrebare
- [x] PR 7: răspunsuri (profesor și asistenți / studenți), răspuns validat
- [ ] Cursul pilot și linkul profesorului, apoi linkul pentru colegi (după PR 7, D-012)
- [ ] PILOT.md, din ziua în care pornește pilotul
- [x] PR 8: comentarii, voturi „și eu vreau să știu”
- [x] PR 9: modificarea postărilor proprii

## După pornirea pilotului (câte un plan pentru fiecare)
- [ ] PR 10: întrebări similare la scriere (D-018); machetele așteaptă confirmarea
- [ ] PR 11: fuziunea duplicatelor (D-019); machetele așteaptă confirmarea
- [ ] După ce pilotul are destule întrebări: calibrarea pragului ([Q-005](docs/agents/OPEN-QUESTIONS.md)), cu duplicatele reale prinse și cele ratate, și de ce
- [ ] Căutare cu filtre; pagina „întrebări fără răspuns” cu SLA ([Q-004](docs/agents/OPEN-QUESTIONS.md))
- [ ] Coada de consultații, twist partea B ([Q-003](docs/agents/OPEN-QUESTIONS.md)), și o sesiune reală
- [ ] Notificări și digest ([Q-010](docs/agents/OPEN-QUESTIONS.md), [Q-013](docs/agents/OPEN-QUESTIONS.md)); de ales un serviciu de email
- [ ] Statistici pentru profesor, validate de el (demo înainte de 10 ianuarie, D-009)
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
| Q-003 | Regula de prioritate din coadă (răspuns parțial) | profesorul | coada |
| Q-004 | SLA-ul de răspuns | profesorul | pagina „întrebări fără răspuns” |
| Q-005 | Pragul de similaritate | eu, pe întrebările din pilot | întrebările similare |
| Q-009 | Limita de mărime a atașamentelor | eu | atașamentele |
| Q-010 | Contează GitHub Actions ca „job pe server”? | cadrul de la laborator | digest-ul |
| Q-013 | Cine primește digest-ul | eu | digest-ul |
| Q-014 | Cine e staff pe curs, în afară de profesor | profesorul | rolul de asistent în pilot |
| Q-015 | Login-ul trimite la „Acasă” pe cineva deja intrat în cont? | eu | pagina de login |
