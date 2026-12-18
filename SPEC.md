# Zadání: self-hosted poznámky ve stylu Google Keep

Dec 18, 2026 @Michal Puchel

## Cíl a principy

Cílem je noteep, jednoduchá open-source webová appka na poznámky ve stylu Google Keep. Bude self-hosted v jednom Docker kontejneru, pro více uživatelů, bude fungovat offline a poznámky bude ukládat jako obyčejné soubory na disku. Vzorem je Papyra, jen bez všeho navíc.

- **Jednoduchost má přednost před funkcemi.** Novou funkci přidat jen tehdy, když je v tomto zadání.
- **Data patří uživateli.** Každá poznámka je čitelný Markdown soubor, záloha je obyčejná kopie složky `/data`.
- **Jeden kontejner, jeden port.** Bez externí databáze, Redisu a fronty.
- **Rychlé zapsání.** Od otevření appky k psaní nové poznámky stačí jeden klik nebo klávesa.
- **Text a obrázky v jedné poznámce.** Obrázky jsou vložené přímo v textu, ne jen jako příloha nahoře.
- Nevypadá to jako AI appka. Nepoužíváme tečky u prvků, pouze jeden font.

## Funkce

MVP tvoří poznámky v mřížce kartiček, editor s formátováním a obrázky, levé menu se štítky a barvami, archiv a košem, hledání, historie úprav a import z Google Keepu.

### Poznámky a editor

- Poznámka má volitelný nadpis a tělo.
- Formátování těla: tučné, kurzíva, odkazy, odrážky (i číslované) a checklisty (`- [ ]`). Nic dalšího, žádné tabulky ani nadpisy uvnitř poznámky.
- Editor je WYSIWYG, ne surový Markdown. Ukládá ale do Markdownu.
- Obrázky jdou vložit kamkoli do textu: vložením ze schránky, přetažením nebo tlačítkem. Na mobilu to tlačítko nabídne i fotoaparát. Když kliknu na fotku otevře se na fullscreen.
- Zaškrtnuté položky checklistu jsou přeškrtnuté a auatomaticky se přesunou po 3 vteřinách na konec seznamu.
- Poznámka se ukládá automaticky (debounce zhruba 1 s), tlačítko Uložit není.

### Přehled poznámek

- Mřížka kartiček (masonry) jako v Keepu. Připnuté poznámky jsou nahoře ve vlastní sekci.
- Kartička ukazuje nadpis, začátek textu, první obrázek jako náhled, štítky a barvu pozadí.
- Na kartě jsou akce: připnout, barva, štítky, archivovat a smazat.
- Řazení podle poslední úpravy, nejnovější nahoře.

### Levé menu

- Poznámky, Archiv a Koš
- Seznam štítků: kliknutí na štítek filtruje. Štítky jde přejmenovat a smazat.
- Barvy: kliknutí na barvu filtruje. Paleta je pevná, zhruba 10 barev jako v Keepu, a musí fungovat ve světlém i tmavém režimu.
- Nastavení
- Na mobilu se menu skrývá za hamburger.

### Archiv a koš

- Archivované poznámky nejsou v hlavním přehledu.
- Smazaná poznámka jde do koše a po 30 dnech se trvale smaže, včetně svých obrázků a historie.

### Hledání

- Jedno pole nahoře, fulltext v nadpisu i těle a výsledky během psaní.
- Hledání nerozlišuje diakritiku ani velikost písmen („zitra“ najde „zítra“).
- Jde kombinovat s filtrem štítku nebo barvy.

### Historie úprav

- U každé poznámky je seznam verzí s časem. Verzi jde zobrazit, porovnat s aktuální (diff) a obnovit.
- Nová verze vznikne nejvýš jednou za minutu úprav, ne při každém auto-save.
- Uchovává se posledních 20 verzí a k tomu poslední verze z každého z 5 předchozích dnů úpravy (obojí lze nastavit).

### Import a export

- Import z Google Takeout: nahrání ZIPu se složkou Keep. Převeď text, checklisty, štítky, barvy, připnutí, archiv, obrázky a data vytvoření i úpravy. Poznámky z koše přeskoč.
- Export: ZIP s poznámkami uživatele (Markdown + obrázky).

### Vzhled

- Světlý a tmavý režim podle systému, s možností přepnout.
- Responzivní rozvržení: mobil, tablet, desktop.
- Klávesové zkratky: `c``t``r``l``+``n` nová poznámka, `c``tr``l``+``k` hledání, `Esc` zavřít.

* Rozhraní je v angličtině. Všechny texty UI jsou v souborech překladů (např. `locales/en.json`), takže další jazyk jde přidat jen novým souborem, bez zásahu do kódu. Jazyk se volí v nastavení, výchozí podle prohlížeče.

- Kvůli AGPL-3.0 je v nastavení a v patičce přihlašovací stránky odkaz „Source code“ na veřejný repozitář. Repozitář obsahuje soubor `LICENSE` s plným textem AGPL-3.0.

## Co appka dělat nebude

Co tu není, to se nedělá. Ani jako připravená kostra „pro budoucnost“.

- Připomínky, notifikace, kreslení, hlasové poznámky
- Složky a vnořená hierarchie (organizace jen přes štítky a barvy)
- End-to-end šifrování a zamčené poznámky
- Ukládání odkazů a záložek s náhledy (to dělá Karakeep)
- Pluginy, API pro třetí strany, AI funkce

## Technologie a nasazení

Celá appka běží jako jeden kontejner na jednom portu (výchozí 8090). Funguje přímo na `http://localhost:80``9``0` i za Caddy na vlastní doméně.

### Doporučený stack

Jde o doporučení. Claude Code může navrhnout jiný, pokud zdůvodní, proč je jednodušší.

| Vrstva | Volba | Proč |
| --- | --- | --- |
| Backend | TypeScript, Node.js 22, Hono nebo Fastify | Jeden jazyk pro celý projekt |
| Index a účty | SQLite (better-sqlite3) s FTS5 | Je soubor, není to služba |
| Frontend | Svelte (SvelteKit ve static režimu) nebo Preact + Vite | Malý bundle, žádný SSR server |
| Editor | TipTap s Markdown serializací | Checklisty, obrázky v textu, WYSIWYG |
| Offline | Service worker + IndexedDB (Dexie) | Standardní PWA |
| Obrázky | sharp | Zmenšení a náhledy |
| Testy | Vitest + Playwright | Jednotkové i end-to-end |

### docker-compose.yml

```yaml
services:
  noteep:
    build: .
    restart: unless-stopped
    ports:
      - "8090:8090"
    volumes:
      - ./data:/data
    environment:
      - PUBLIC_URL=https://noteep.example.cz   # volitelné; bez něj funguje localhost
      - TRUST_PROXY=true                         # za Caddy
```

Caddy stačí nastavit takto: `noteep.example.cz { reverse_proxy noteep:8080 }`.

### Požadavky na nasazení

- Multi-stage Dockerfile s cílovou velikostí image pod 200 MB, kontejner běží jako ne-root uživatel.
- Healthcheck endpoint `/healthz`.
- Konfigurace jen přes proměnné prostředí, všechny mají rozumné výchozí hodnoty.
- Pozor: service worker (a tedy offline) funguje jen na HTTPS nebo na `localhost`. Přes `http://192.168.x.x` offline nepoběží. README to musí zmínit.

## Ukládání dat na disku

Zdrojem pravdy pro poznámky jsou soubory. SQLite má dva soubory: app.db s účty a sessions a index.db s vyhledávacím indexem, který se dá kdykoli znovu postavit ze souborů.

### Struktura složky `/data`

```
/data/
  app.db                          # účty, sessions, 2FA (zálohovat!)
  index.db                        # FTS index a cache, lze smazat
  users/<user-id>/
    notes/<note-id>.md            # poznámka
    attachments/<note-id>/<soubor>.webp
    attachments/<note-id>/thumb_<soubor>.webp
    history/<note-id>/<timestamp>.md
```

Složky jsou pojmenované podle neměnného `user-id`, ne podle jména, aby přejmenování uživatele nic nerozbilo.

### Formát poznámky

```markdown
---
id: 01JF8Z3K9Q4R5S6T7V8W9X0Y1Z
title: Nákup na víkend
color: yellow
labels: [domov, nákup]
pinned: true
archived: false
trashed_at: null
created: 2026-12-18T10:15:00Z
updated: 2026-12-18T11:02:00Z
revision: 7
---

- [x] mléko
- [ ] chleba

Recept, který chci zkusit:

![](attachments/01JF8Z3K9Q4R5S6T7V8W9X0Y1Z/a1b2c3.webp)
```

- ID poznámek jsou ULID generované klientem. To je nutné kvůli offline tvorbě.
- Odkaz na obrázek je relativní cesta, takže soubor dává smysl i mimo appku.
- Zápis je atomický: zapsat do dočasného souboru a pak přejmenovat.
- Štítky jsou jen řetězce ve frontmatteru. Seznam štítků v menu vzniká z indexu.

### Obrázky

- Při nahrání převést do WebP, zmenšit na max. 2560 px delší strany a vytvořit náhled 400 px.
- Respektovat EXIF orientaci, ostatní EXIF zachovat.
- Limit 20 MB na soubor. Povolené formáty JPEG, PNG, WebP, GIF a HEIC (pokud ho sharp zvládne).
- Obrázky, na které žádná poznámka ani verze historie neodkazuje, maže denní úklid.

### Reindex

- Při startu porovnat soubory s indexem (podle mtime) a dorovnat rozdíly.
- Příkaz `docker compose exec noteep reindex` postaví index celý znovu.
- Soubor s poškozeným frontmatterem se nepřeskočí potichu: zaloguje se a v UI se ukáže jako poznámka s varováním.

## Offline a synchronizace

Offline je nejsilnější zdroj složitosti v celé appce, proto se dělá jednoduše: klient má kopii všech poznámek a frontu změn. Souběžné úpravy se slučují automaticky. Když to nejde, poznámka na konflikt výrazně upozorní a nic se neztratí.

### Klient

- Service worker kešuje aplikační shell, takže appka se otevře i bez sítě.
- IndexedDB drží všechny poznámky přihlášeného uživatele a náhledy obrázků. Plné obrázky se kešují, až když je uživatel jednou otevře.
- Každá změna jde nejdřív do IndexedDB a do fronty odchozích změn (outbox). UI tedy nikdy nečeká na server.
- Obrázek vložený offline se uloží jako blob do IndexedDB a nahraje se při synchronizaci.
- Offline hledání probíhá v prohlížeči nad IndexedDB (např. MiniSearch), se stejným chováním k diakritice.
- Viditelný stav synchronizace: „uloženo“, „čeká na odeslání (3)“, „offline“.

### Protokol

- `GET /api/sync?since=<cursor>` vrátí poznámky změněné od daného kurzoru, včetně smazaných. Kurzor je monotónní pořadové číslo změny na serveru.
- `PUT /api/notes/:id` posílá `baseRevision`. Server změnu přijme, jen když `baseRevision` odpovídá aktuální `revision`, a pak ji zvýší.
- Synchronizace se spouští při startu, při návratu online, po každé změně (s debounce) a každých 60 s, když je okno aktivní.

### Konflikty

- Klient si ke každé poznámce pamatuje text poslední verze, kterou dostal od serveru (base). S každou změnou posílá `baseRevision` i tento base text.
- Když `baseRevision` nesedí, server udělá třícestné sloučení po řádcích (diff3, např. knihovna `node-diff3`) mezi base, serverovou a klientskou verzí.
- **Změny se nepřekrývají** (každé zařízení měnilo jiné řádky, odškrtlo jinou položku checklistu, přidalo jiný obrázek): server uloží sloučenou verzi jako novou revizi a klient ji převezme. Uživatel nic řešit nemusí.
- **Změny se překrývají:** server uloží sloučený text, ve kterém sporné místo zůstane v serverové podobě. Klientskou podobu sporných částí uloží do `history/<note-id>/conflict-<timestamp>.md` a poznámce nastaví ve frontmatteru `conflict: <timestamp>`.
- Poznámka s konfliktem má na kartičce výraznou výstražnou ikonu a v editoru nahoře barevný pruh „This note has a conflict“. Pruh otevře porovnání obou verzí s volbami Keep this / Use other / Keep both. Dokud uživatel konflikt nevyřeší, pruh nezmizí.
- V levém menu je položka Conflicts s počtem, zobrazená jen když nějaký konflikt existuje.
- Změny metadat (barva, štítky, připnutí, archiv) konflikt nevyvolávají: platí poslední zápis, po jednotlivých polích.
- Když jedno zařízení poznámku smazalo a druhé ji upravilo, úprava vyhrává a poznámka se vrátí z koše.

### Odhlášení a bezpečnost

- Při odhlášení se IndexedDB vymaže. Neodeslané změny vyvolají varování před odhlášením.
- Když vyprší session během offline režimu, data zůstanou lokálně a po novém přihlášení se odešlou.

## Účty, 2FA a bezpečnost

Každý uživatel má vlastní účet a vidí jen svoje poznámky. 2FA přes TOTP je volitelné.

### Účty

- Při prvním spuštění appka nabídne vytvoření admin účtu. Další registrace jsou ve výchozím stavu vypnuté.
- Admin v nastavení zakládá uživatele (jméno + dočasné heslo, které je nutné při prvním přihlášení změnit), resetuje hesla, vypíná 2FA a maže účty. Soubory smazaného uživatele se nemažou, ale přesunou do /data/deleted/\<user-id>/.
- Přihlašování uživatelským jménem a heslem. E-mail není potřeba.
- Uživatel si může změnit heslo, zapnout nebo vypnout 2FA a odhlásit ostatní zařízení.

### 2FA

- TOTP kompatibilní s Google Authenticator, Aegis, 1Password apod. Zapnutí přes QR kód a ověření jednoho kódu.
- Při zapnutí vznikne 10 jednorázových záložních kódů.
- „Důvěřovat tomuto zařízení 30 dní“ je volitelné zaškrtávítko.
- Passkeys nejsou v MVP.

### Bezpečnost

- Hesla hashovat argon2id, TOTP tajemství v databázi šifrovat klíčem vygenerovaným při prvním startu (uloženým v `/data`).
- Session je httpOnly cookie se `SameSite=Lax`. Příznak `Secure` se nastaví automaticky, když požadavek přišel přes HTTPS (s `TRUST_PROXY` podle `X-Forwarded-Proto`). Díky tomu funguje i `http://localhost`.
- Ochrana proti CSRF: kontrola hlavičky `Origin` u všech zapisujících požadavků.
- Omezení pokusů o přihlášení: 5 neúspěšných za 15 minut na účet a IP.
- Obrázky se servírují přes API s kontrolou vlastníka, ne jako statická složka.
- Markdown se při vykreslení sanitizuje (žádné HTML ani `javascript:` odkazy).
- Cesty k souborům se skládají jen z ověřených ID, aby nebyl možný path traversal.

## Fáze vývoje

Appka vzniká v šesti fázích. Po každé musí jít spustit přes `docker compose up` a být použitelná. Offline je až poslední fáze, ale datový model (ULID z klienta, `revision`, kurzor změn) se navrhne pro něj už ve fázi 1.

1. **Kostra:** Dockerfile, compose, první admin, přihlášení, vytvoření, úprava a smazání poznámky, zápis do `.md` souborů, mřížka kartiček, editor s formátováním a checklisty.
2. **Organizace a obrázky:** obrázky v textu, štítky, barvy, připnutí, archiv, koš, levé menu, tmavý režim, mobilní rozvržení.
3. **Hledání a historie:** FTS5 index s reindexem, hledání bez diakritiky, historie verzí s diffem a obnovou.
4. **Účty:** správa uživatelů adminem, změna hesla, TOTP 2FA se záložními kódy, omezení pokusů o přihlášení.
5. **Import a export:** Google Takeout ZIP, export do ZIPu.
6. **PWA a offline:** manifest, service worker, IndexedDB, outbox, synchronizace, slučování a označování konfliktů, offline hledání.

## Kritéria hotovosti

Appka je hotová, když projdou všechny tyto scénáře. Každý má mít Playwright test, pokud to jde.

- [ ] `git clone && docker compose up -d` a na `http://localhost:8080` se založí admin. Další kroky nejsou potřeba.
- [ ] Stejný kontejner za Caddy na HTTPS doméně funguje bez změny kódu.
- [ ] Poznámka s nadpisem, tučným textem, odkazem, checklistem a dvěma obrázky mezi odstavci se uloží. Její `.md` soubor je čitelný v textovém editoru a po restartu kontejneru vypadá stejně.
- [ ] Ruční úprava `.md` souboru na disku se po restartu projeví v appce.
- [ ] Smazání `index.db` a restart obnoví hledání i štítky.
- [ ] Hledání „zitra“ najde poznámku s textem „Zítra“.
- [ ] Dva uživatelé navzájem nevidí poznámky ani obrázky, ani při hádání URL.
- [ ] Přihlášení s 2FA funguje s kódem z aplikace i se záložním kódem. Uživatel bez 2FA se přihlásí jen heslem.
- [ ] Obnovení starší verze z historie vrátí text i obrázky.
- [ ] Import reálného Takeout ZIPu přenese text, checklisty, štítky, barvy a obrázky.
- [ ] Offline (DevTools → Offline): appka se otevře, jde vytvořit poznámku s obrázkem a hledat. Po návratu online se vše odešle.
- [ ] Souběžné úpravy různých řádků téže poznámky na dvou zařízeních (jedno offline) se sloučí samy. Úpravy stejného řádku skončí výrazně označeným konfliktem, ne ztrátou textu.
- [ ] Appka jde nainstalovat jako PWA na Android i iOS.
- [ ] README popisuje instalaci, Caddy, zálohování (kopie `/data`), reindex, omezení offline režimu na HTTPS a licenci AGPL-3.0.

## Rozhodnutí

Všechny otázky ze zadání jsou rozhodnuté a zapracované v textu.

| Otázka | Rozhodnutí |
| --- | --- |
| Název | noteep |
| Licence | AGPL-3.0, veřejný repozitář na GitHubu |
| Jazyk UI | angličtina, další jazyky přes soubory překladů |
| Koš | 30 dní |
| Historie | posledních 20 verzí (nejvýš 1 za minutu) + 1 verze z každého z 5 předchozích dnů |
| Smazání uživatele | data se přesunou do /data/deleted/\<user-id>/ |
| Konflikty | automatické sloučení; když nejde, výrazné označení v poznámce |

## Jak spustit v Claude Code

Toto zadání ulož jako `SPEC.md` do prázdného repozitáře a nech Claude Code pracovat fázi po fázi.

1. Exportuj tento dokument do Markdownu a ulož ho jako `SPEC.md`.
2. Spusť Claude Code v plan mode s promptem: „Prostuduj SPEC.md. Navrhni architekturu, strukturu repozitáře a plán fáze 1. Zatím nic nepiš. Pokud je něco ve specifikaci rozporuplné nebo zbytečně složité, zeptej se.“
3. Po schválení plánu nech Claude Code založit `CLAUDE.md` s konvencemi projektu (příkazy pro build a testy, struktura) a odkaz na `SPEC.md`.
4. Každou fázi dělej jako samostatnou session: plán, implementace, testy, `docker compose up`, ruční proklik, commit.
5. Na konci každé fáze si nech odškrtat odpovídající kritéria hotovosti.
6. Fázi 6 (offline) začni až po několika dnech reálného používání fází 1 až 5. Do té doby se ukáže, co v základu chybí.
