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

- Poznámka má volitelný nadpis a tělo. Dlouhý nadpis se v otevřené poznámce zalomí na víc řádků, nikdy se neusekne.
- Formátování těla: tučné, kurzíva, odkazy, odrážky (i číslované) a checklisty (`- [ ]`). Nic dalšího, žádné tabulky ani nadpisy uvnitř poznámky.
- Editor je WYSIWYG, ne surový Markdown. Ukládá ale do Markdownu.
- Editor nesmí nic ztratit: Markdown, který nepodporuje (např. nadpis, tabulka nebo kód z ručně upraveného souboru), nechá beze změny jako obyčejný text. Samotné otevření poznámky nikdy nic neuloží.
- Obrázky jdou vložit kamkoli do textu: vložením ze schránky, přetažením nebo tlačítkem. Na mobilu to tlačítko nabídne i fotoaparát. Když kliknu na fotku otevře se na fullscreen. Mezi fotkami poznámky se tam listuje tahem prstu nebo šipkami. Dvěma prsty se zvětší jen fotka, ne celá stránka. Zvětšená se jedním prstem posouvá a na další se přejde až po oddálení. Klepnutí na zvětšenou ji vrátí na celou.
- Položky checklistu jde v otevřené poznámce přesouvat tažením: na počítači za úchyt, který se objeví po najetí myší, na telefonu po podržení prstu na položce. Při psaní na telefonu má úchyt položka s kurzorem, protože podržení tam vybírá text. Z klávesnice Alt a šipky. Položka se přesouvá v rámci svého seznamu a bere s sebou vnořené.
- Zaškrtnuté položky checklistu jsou přeškrtnuté a automaticky se přesunou po 3 vteřinách na konec seznamu. Odškrtnutá položka se po stejné době vrátí nad první zaškrtnutou.
- Otevřená poznámka má formátování nahoře nad textem. Kliknutí na štítek ji zavře a ukáže poznámky s ním, křížek vedle něj ho odebere. Dole je historie a akce s poznámkou (připnout, barva, štítky, archiv, koš).
- Na telefonu je nahoře Text format, checklist, obrázek, foťák a zavření. Text format na stejném místě ukáže tučné, kurzívu, odkaz a seznamy, takže jsou všechna tlačítka velká. Spodní lišta a plovoucí tlačítka mají odstup od zakulacených rohů a okrajů, které telefon hlásí. Nadpis se posouvá s textem. Dlouhý text se u okrajů ztrácí do ztracena, na počítači jen dole. Nad klávesnicí poznámka zabírá jen viditelnou část, takže horní lišta zůstává na místě a roluje jen text. Spodní lišta a štítky se při psaní na telefonu schovají, aby bylo víc místa.
- Na dotykové obrazovce jde otevřenou poznámku zavřít tahem dolů za horní lištu. Za text jde táhnout jen v krátké poznámce, která nemá kam rolovat, a jen když se zrovna nepíše. Stránka pod otevřeným oknem se neposouvá. Na počítači je navíc ztmavená a mírně rozmazaná, aby nerušila.
- Štítek jde z otevřené poznámky odebrat křížkem.
- Poznámka se ukládá automaticky (debounce zhruba 1 s), tlačítko Uložit není.
- Otevřená poznámka ukazuje, že se ukládá, a čas posledního uložení. Mimo ni je vidět jen problém s uložením.
- Dokud server uložení nepotvrdí, zůstává rozepsaný text i v prohlížeči. Přežije zavření záložky, výpadek serveru i vypršení session.

### Přehled poznámek

- Mřížka kartiček (masonry) jako v Keepu. Připnuté poznámky jsou nahoře ve vlastní sekci.
- Kartička ukazuje nadpis, začátek textu, první obrázek jako náhled, štítky a barvu pozadí.
- Na kartě jsou po najetí myší akce: připnout, barva, štítky, archivovat a smazat. Na dotykových zařízeních jsou jen v otevřené poznámce.
- Přesun do archivu nebo koše jde hned vrátit tlačítkem Undo. Hláška zmizí po 6 vteřinách nebo při otevření jiné poznámky, aby nepřekryla její text.
- Víc poznámek jde vybrat a změnit najednou (připnout, barva, štítky, archiv, koš): na počítači čtverečkem v rohu karty, `Ctrl` nebo `Shift` a kliknutím, na telefonu podržením karty. Akce jsou po dobu výběru v horní liště a jde je vrátit jedním krokem.
- Na dotykové obrazovce jde kartu odtáhnout doleva: poznámka se archivuje, nebo smaže. Co z toho se stane, volí uživatel v menu u svého jména a v nastavení, platí to na všech jeho zařízeních.
- Karta ukazuje asi prvních 10 řádků textu nebo položek, na telefonu 8. Delší text končí třemi tečkami hned za posledním slovem, u checklistu je pod nimi tlumeně počet skrytých položek („+ 12“). Nic dalšího, celá karta je klikací.
- Na dotykové obrazovce mají ovládací prvky plochu kolem 44 px, text otevřené poznámky 16 px a karet 14 px, i když jsou dvě vedle sebe. Odškrtnutí položky nikdy neotevře klávesnici.
- Checklist jde odškrtávat přímo na kartě. Karta při tom zůstává na místě.
- Kliknutí na štítek na kartě filtruje. Na telefonu má štítek větší dotykovou plochu, než jak vypadá.
- Prázdná appka nabídne pod textem odkaz na import z Google Keepu, který vede rovnou na tab Data.
- Na telefonu je jedna karta na řádek, ikonou v horní liště jde přepnout na dvě. Mezery mezi kartami jsou v obou případech stejně malé. Volba patří uživateli a platí na všech jeho telefonech. Novou poznámku tam zakládá plovoucí tlačítko.
- Řazení podle poslední úpravy, nejnovější nahoře. Připnuté poznámky jde přetahovat (na dotykovém zařízení po delším podržení, z klávesnice Shift a šipky). Okolní karty při tažení rovnou uhýbají. Po prvním přetažení drží své místo i po úpravě, nově připnutá je první.
- Na počítači se po odrolování objeví stejná plovoucí tlačítka pro novou poznámku a checklist jako na telefonu. Mají stín, aby bylo vidět, že jsou nad poznámkami.
- Víc obrázků v poznámce ukáže kartička jako mřížku nejvýš čtyř, u dalších je jejich počet („+2“).

### Levé menu

- Všechny poznámky (All notes)
- Seznam štítků: kliknutí na štítek filtruje. Štítky jde přejmenovat a smazat. Nový štítek jde založit i bez poznámky rovnou v menu: v místě pod štítky se po najetí myší objeví linka s plusem (na telefonu je vidět stále), klepnutí z ní udělá řádek pro psaní. Takový štítek zůstane v menu, dokud ho uživatel nesmaže.
- Horní lišta a menu vlevo tvoří pevný rám, posouvají se v něm jen poznámky. Těsně pod lištou se poznámky krátce ztrácejí do její barvy, bez stínu a bez linky.
- Pole pro novou poznámku má vpravo ikonu, která založí poznámku rovnou jako checklist. Na telefonu je to menší tlačítko vedle plovoucího „+“.
- Hledání a pole pro novou poznámku jsou stejně vysoká a jejich text začíná ve stejném místě. Hledání je jen naznačené, nová poznámka vypadá jako prázdná karta s rámečkem a plusem a je výraznější. Platí to ve všech stylech.
- Vysoký obrázek zabere na telefonu nejvýš 60 % výšky obrazovky, jinde se ukáže celý.
- Štítky a barvy v menu nemají mezinadpisy. Otevřený štítek se upravuje tužkou u nadpisu nebo klepnutím na jeho ikonu či název: nadpis se změní na políčko a vedle něj je výběr ikony a smazání. Okno se všemi štítky není.
- Barvy: kliknutí na barvu filtruje. Druhé kliknutí na barvu poznámky ji zase odbarví. V menu jsou jen barvy, které nějaká poznámka má, jako jeden řádek malých čtverečků. Paleta je pevná, zhruba 10 barev jako v Keepu, a musí fungovat ve světlém i tmavém režimu.
- Štítku jde při úpravě vybrat ikonu z pevné sady, zhruba 50 podle toho, co si lidé do poznámek nejčastěji ukládají. Ukazuje se v menu, patří uživateli a platí na všech zařízeních.
- Barvu jde pojmenovat stejně, tužkou nebo klepnutím na nadpis, když je otevřená. Pojmenovaná barva je v menu i ve výběru barvy na vlastním řádku se jménem. Jména patří uživateli a platí na všech zařízeních.
- Archiv a Koš
- Nastavení a pod ním úplně dole přihlášený uživatel. Klepnutí na něj nabídne režim, styl, na dotykové obrazovce akci pro tah karty a odhlášení. Správa uživatelů je jen v nastavení.
- Na mobilu se menu skrývá za hamburger. Otevře se i tahem prstu doprava kdekoli na obrazovce a tahem doleva se zavře. Samotný okraj nestačí, telefony ho používají pro krok zpět. Výjimkou je aplikace na ploše iPhonu, kde se historie nepoužívá a tah od okraje otevře menu.

### Nastavení

- Taby General (režim, barva appky, jazyk, na dotykové obrazovce tah karty a přehled gest, jinde přehled zkratek), Account (odhlášení, heslo, 2FA, ostatní zařízení), Data (import a export) a Users (jen admin). Každý má vlastní adresu a jeho obsah je na kartě jako poznámka. Dole je verze, čas sestavení a odkaz na zdrojový kód.
- Barvu appky (tlačítka, zaškrtnutí, vybraná položka) si uživatel může zvolit sám (Select color) a kdykoli vrátit původní (Restore default). Patří účtu a platí na všech zařízeních. Odstíny pro světlý a černý režim se z ní dopočítají tak, aby byl text vždy čitelný. Ikona appky (lístek s ohnutým rohem v původní barvě) zůstává stejná.
- Akce s účtem v tabu Users jsou v nabídce za třemi tečkami, mazání je poslední a červené.
- Odhlášení ostatních zařízení chce potvrzení, protože z nich smaže poznámky.

### Archiv a koš

- Archivované poznámky nejsou v hlavním přehledu.
- Smazaná poznámka jde do koše a po 30 dnech se trvale smaže, včetně svých obrázků a historie.
- V koši jde poznámku obnovit (Restore) nebo hned trvale smazat (Delete forever, s potvrzením). Obě tlačítka jsou slovy, protože ikona koše jinde do koše jen přesouvá. Otevřená poznámka v koši ukazuje, za kolik dní se smaže. Celý koš jde vysypat najednou.

### Hledání

- Jedno pole nahoře, fulltext v nadpisu i těle a výsledky během psaní.
- Hledání nerozlišuje diakritiku ani velikost písmen („zitra“ najde „zítra“).
- Jde kombinovat s filtrem štítku nebo barvy, s archivem i košem. Hledání ve všech poznámkách ukáže i archivované, ve vlastní sekci. Koš se prohledává jen, když je otevřený.
- Víc slov znamená, že poznámka musí obsahovat všechna, na pořadí nezáleží.
- Nalezená slova jsou na kartičkách zvýrazněná. Dlouhá poznámka ukáže část, kde se slovo našlo. V otevřené poznámce se nezvýrazňuje nic.
- Hledá se jen v prohlížeči, nad poznámkami, které má klient stejně načtené. Server žádné hledání nemá, takže je jen jedna implementace, funguje i offline a hledané výrazy nikam neodcházejí.

### Historie úprav

- U každé poznámky je seznam verzí s časem, první je současná. Verzi jde zobrazit a obnovit. Otevírá se kliknutím na čas uložení v otevřené poznámce. Verze se stejným textem, jako má poznámka teď (typicky ta obnovená), je v seznamu tučně.
- Obnovení vrátí nadpis, text a obrázky. Barva, štítky a připnutí zůstanou. Nahrazený text se vždy uloží jako další verze, takže jde vrátit i samotné obnovení.
- Nová verze vznikne nejvýš jednou za minutu úprav, ne při každém auto-save. Ukládá se vždy stav před úpravou.
- Uchovává se posledních 20 verzí a k tomu poslední verze z každého z 5 předchozích dnů úpravy (obojí lze nastavit proměnnou prostředí).

### Import a export

- Import z Google Takeout: nahrání ZIPu se složkou Keep. Převeď text, checklisty, štítky, barvy, připnutí, archiv, obrázky a data vytvoření i úpravy. Poznámky z koše přeskoč. ZIP čte přímo prohlížeč, takže nezáleží na jeho velikosti ani na limitech proxy. Import jde přerušit a zopakovat, co už v appce je, to se přeskočí. Co převést nejde (např. zvuk), import na konci vypíše. Obrázky, které při prvním importu chyběly, opakovaný import doplní do poznámek, které od té doby nikdo neupravil.
- Export: ZIP s poznámkami uživatele (Markdown + obrázky), bez koše a bez historie. Soubory se jmenují podle nadpisu.

### Vzhled

- Světlý a černý režim (pro OLED displeje) podle systému, s možností přepnout. Světlý má skoro bílé teplé pozadí a bílé karty.
- Barva aplikace je rezavá. Má ji hlavní tlačítko, zaškrtnutá políčka a otevřená položka menu.
- Krátké animace: poznámka vyroste ze své karty a vrátí se do ní, karty plynule přejedou na nová místa, zaškrtnutí se nakreslí. Trvají nejvýš 200 ms (přesun položky checklistu 350 ms), nic na ně nečeká a při omezení pohybu v systému jsou vypnuté.
- Tlačítko Zpět zavře vždy jen to, co je navrchu (okno, menu, výběr, poznámka). Aplikace na ploše iPhonu toto tlačítko nemá, a proto se v ní nedá přecházet mezi stránkami ani tahem prstu. Prázdné místo ukáže velkou ikonu a větu, co v něm bude.
- Při načtení stránky jsou karty rovnou na svých místech. Prohlížeč si proto pamatuje rozměry obrázků. Podle nich má obrázek předem své místo i v otevřené poznámce a do stažení je v něm náhled, takže se text nepohne.
- Responzivní rozvržení: mobil, tablet, desktop.
- Klávesové zkratky: `c` nová poznámka (mimo textová pole), `Ctrl/Cmd+K` hledání, `Esc` zavřít, `Ctrl/Cmd+Enter` zavřít poznámku při psaní, `Ctrl/Cmd+Z` vrátit archivaci nebo smazání, `?` přehled zkratek. `Ctrl+N` použít nejde, prohlížeč ho má vyhrazený pro nové okno.

* Rozhraní je ve 20 jazycích: angličtina, čeština, slovenština, němčina, polština, francouzština, španělština, italština, portugalština (brazilská), nizozemština, švédština, ukrajinština, ruština, turečtina, indonéština, vietnamština, hindština, čínština (zjednodušená), japonština a korejština. Jazyky psané zprava doleva (arabština, hebrejština, perština) zatím ne, potřebují zrcadlově otočené rozhraní. Všechny texty UI jsou v souborech překladů (např. `locales/en.json`), takže další jazyk jde přidat jen novým souborem, bez zásahu do kódu. Jazyk se volí v nastavení, výchozí podle prohlížeče. Text s počtem může mít víc tvarů množného čísla. Prohlížeč načítá jen zvolený jazyk, a co v něm chybí, ukáže anglicky.

- Kvůli AGPL-3.0 je v nastavení a v patičce přihlašovací stránky odkaz „Source code“ na veřejný repozitář. Repozitář obsahuje soubor `LICENSE` s plným textem AGPL-3.0.

## Co appka dělat nebude

Co tu není, to se nedělá. Ani jako připravená kostra „pro budoucnost“.

- Připomínky, notifikace, kreslení, hlasové poznámky
- Složky a vnořená hierarchie (organizace jen přes štítky a barvy)
- End-to-end šifrování a zamčené poznámky
- Ukládání odkazů a záložek s náhledy (to dělá Karakeep)
- Pluginy, API pro třetí strany, AI funkce

## Technologie a nasazení

Celá appka běží jako jeden kontejner na jednom portu (výchozí 8091). Funguje přímo na `http://localhost:8091` i za Caddy na vlastní doméně.

### Stack

| Vrstva | Volba | Proč |
| --- | --- | --- |
| Backend | TypeScript, Node.js 26 LTS, Hono | Jeden jazyk pro celý projekt, Node spouští TypeScript přímo bez buildu |
| Účty | SQLite (better-sqlite3) | Je soubor, není to služba |
| Frontend | Svelte 5 + Vite, bez SvelteKitu | Malý bundle, žádný SSR server |
| Editor | TipTap s vlastním malým převodníkem Markdownu | Hotové převodníky zahazují syntaxi, kterou editor nezná |
| Offline | Service worker + IndexedDB (Dexie) | Standardní PWA |
| Obrázky | sharp | Zmenšení a náhledy |
| Testy | Vitest + Playwright | Jednotkové i end-to-end |

### docker-compose.yml

```yaml
services:
  noteep:
    image: ghcr.io/mpu3000/noteep:latest
    restart: unless-stopped
    ports:
      - "8091:8091"
    volumes:
      - ./data:/data
    # environment:                               # vše je volitelné
    #   - TRUST_PROXY=true                       # za Caddy
    #   - PUBLIC_URL=https://noteep.example.cz   # jen když proxy mění hlavičku Host
```

Caddy stačí nastavit takto: `noteep.example.cz { reverse_proxy noteep:8091 }`.

### Požadavky na nasazení

- Multi-stage Dockerfile s cílovou velikostí image pod 200 MB, appka běží jako ne-root uživatel. Entrypoint se spustí jako root jen proto, aby opravil vlastníka složky `/data` (Docker ji vytváří pod rootem), a hned se práv vzdá. V image nejsou žádné setuid programy, takže je appka nemůže získat zpátky.
- `docker-compose.yml` zůstává co nejjednodušší, jako u jiných self-hosted aplikací. Co jde zabezpečit v image, to se po uživateli nechce.
- Hotový image pro amd64 a arm64 je v GitHub Container Registry, takže k instalaci stačí `docker-compose.yml` a k aktualizaci `docker compose pull && docker compose up -d`. Sestavuje ho GitHub po změně větve `main`, když projdou všechny testy a v `package.json` je nové číslo verze. Má značku `latest` a to číslo. Vydané číslo se už nikdy nepřepíše, takže se jde vrátit ke starší verzi.
- Healthcheck endpoint `/healthz`.
- Soubory appky se komprimují už při sestavení (Brotli a gzip), server je jen posílá. Komprimovaně chodí i seznam poznámek.
- Konfigurace jen přes proměnné prostředí, všechny mají rozumné výchozí hodnoty.
- Port 8091 je dostupný ze sítě, stejně jako u jiných self-hosted aplikací. README vysvětlí, kdy ho omezit na `127.0.0.1` (veřejný server za reverzní proxy).
- `data/` je v `.gitignore` i `.dockerignore`, aby se poznámky nedostaly do repozitáře ani do image.
- Pozor: service worker (a tedy offline) funguje jen na HTTPS nebo na `localhost`. Přes `http://192.168.x.x` offline nepoběží. README to musí zmínit.

## Ukládání dat na disku

Zdrojem pravdy pro poznámky jsou soubory. Server je při startu načte do paměti, žádný index na disku není. V SQLite (`app.db`) jsou jen účty, sessions, názvy barev, štítky založené bez poznámky, ikony štítků a seznam trvale smazaných poznámek.

### Struktura složky `/data`

```
/data/
  app.db                          # účty, sessions, 2FA, názvy barev, štítky a jejich ikony, trvale smazané poznámky
  app.backup.db                   # denní konzistentní kopie app.db
  secret.key                      # klíč k TOTP tajemstvím (od fáze 4)
  deleted/<user-id>/              # data smazaných uživatelů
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

![](../attachments/01JF8Z3K9Q4R5S6T7V8W9X0Y1Z/a1b2c3.webp)
```

- ID poznámek jsou ULID generované klientem. To je nutné kvůli offline tvorbě.
- Odkaz na obrázek je cesta relativní k souboru poznámky, takže soubor dává smysl i mimo appku.
- Zápis je atomický: zapsat do dočasného souboru, fsync a pak přejmenovat. Když dojde místo, původní soubor zůstane nedotčený a klient ukáže, že uloženo není.
- Neznámá pole ve frontmatteru se zachovají.
- `pin_order` je místo mezi připnutými poznámkami. V souboru je, jen když uživatel pořadí změnil.
- Štítky jsou jen řetězce ve frontmatteru. Seznam štítků v menu se skládá z načtených poznámek a ze štítků založených v menu, které jsou v `app.db`.

### Obrázky

- Při nahrání převést do WebP, zmenšit na max. 2560 px delší strany a vytvořit náhled široký 400 px.
- Respektovat EXIF orientaci, ostatní EXIF zachovat.
- Limit 20 MB na soubor. Povolené formáty JPEG, PNG, WebP a GIF. HEIC sharp kvůli patentům neumí, appka ho odmítne se srozumitelnou hláškou. iPhone při výběru tlačítkem převede fotku na JPEG sám.
- Zmenšená verze je jediná, originál se neukládá. Noteep není archiv fotek.
- Obrázky, na které 30 dní neodkazuje žádná poznámka, verze historie ani konflikt, maže denní úklid. Poznámky s poškozeným frontmatterem úklid prohledá jako text.
- Obrázek vložený do jiné poznámky (kopírováním textu) se zkopíruje do její složky, aby nezmizel se smazáním původní poznámky.

### Načtení při startu

- Server při startu načte všechny soubory poznámek. Ruční úpravy na disku se tedy projeví po restartu, žádný příkaz navíc není potřeba.
- Před každým přepsáním server znovu přečte soubor na disku. Když ho mezitím někdo upravil ručně, bere to jako změnu z jiného zařízení a nepřepíše ji.
- Soubor s poškozeným frontmatterem se nepřeskočí potichu: zaloguje se a v UI se ukáže jako poznámka s varováním, jen pro čtení.
- Když `app.db` chybí, ale ve složce jsou data uživatelů nebo `app.backup.db`, server se nespustí a vypíše, jak databázi obnovit. Jinak by nabídl založení nového admina komukoli, kdo přijde první.

## Offline a synchronizace

Offline je nejsilnější zdroj složitosti v celé appce, proto se dělá jednoduše: klient má kopii všech poznámek a frontu změn. Souběžné úpravy se slučují automaticky. Když to nejde, poznámka na konflikt výrazně upozorní a nic se neztratí.

### Klient

- Service worker kešuje aplikační shell, takže appka se otevře i bez sítě.
- Karty se vykreslují postupně při rolování, takže start ani hledání nezpomalí ani stovky poznámek. Délka stránky se odhadne předem, aby posuvník neskákal.
- IndexedDB drží všechny poznámky přihlášeného uživatele a náhledy obrázků. Plné obrázky se kešují, až když je uživatel jednou otevře.
- Každá změna jde nejdřív do fronty odchozích změn (outbox) v prohlížeči. UI tedy nikdy nečeká na server.
- Fronta změn textu je v localStorage, ne v IndexedDB. Zápis je tam okamžitý, takže se neztratí ani písmeno napsané těsně před zavřením okna.
- Se známým uživatelem čeká appka při startu na server nejvýš 0,3 sekundy, pak se otevře z lokální kopie.
- Obrázek vložený offline se uloží jako blob do IndexedDB a nahraje se při synchronizaci.
- Hledání z fáze 3 běží v prohlížeči, takže offline funguje beze změny.
- Viditelný stav synchronizace: „uloženo“, „ukládá se“, „offline, čeká na odeslání (3)“. Obrázek čekající na odeslání se počítá také.

### Protokol

- `GET /api/sync?since=<cursor>` vrátí poznámky změněné od daného kurzoru, včetně smazaných. Kurzor je `<epoch>.<pořadové číslo změny>`, kde epoch je náhodné ID vygenerované při startu serveru. Když nesedí, server pošle vše znovu s `reset: true`.
- `PUT /api/notes/:id` posílá změnu textu s `baseHash`, tedy otiskem verze, ze které klient vycházel. Server změnu přijme, jen když otisk odpovídá aktuálnímu textu, a pak zvýší `revision`. Otisk na rozdíl od čísla revize pozná i ruční úpravu souboru a obnovu ze zálohy.
- Metadata (barva, štítky, připnutí, archiv, koš) se posílají po jednotlivých polích a otisk nepotřebují.
- **Ztráta dat na serveru se nesmí přenést na klienta.** Klient smaže svou kopii poznámky jen tehdy, když ji server uvede jako trvale smazanou. Poznámku, která na serveru jen chybí nebo je starší (nepřipojený disk, obnova ze starší zálohy), klient pošle znovu. Když byla starší verze na serveru mezitím upravená, vznikne konflikt.
- Každá úprava textu má své ID. Když se ztratí odpověď serveru, klient podle něj pozná, že úprava už uložená je, a nepošle ji podruhé.
- Požadavky nesou ID uživatele, jehož data stránka ukazuje. Když je mezitím přihlášený někdo jiný (jiná záložka), server je odmítne, aby se poznámky dvou lidí nikdy nesmíchaly.
- Synchronizace se spouští při startu, při návratu online, po každé změně (s debounce) a každých 60 s, když je okno aktivní.
- **Změny se na ostatních otevřených zařízeních ukážou hned.** Dokud je stránka vidět, drží spojení `GET /api/events` (server-sent events). Server jím oznámí jen to, že se něco změnilo, nikdy ne co, a klient si změny stáhne přes `sync`. Text se odesílá půl sekundy po posledním úhozu, při souvislém psaní aspoň každé 2 sekundy. Synchronizace každých 60 s je jen záloha pro případ, že spojení nefunguje.
- Stejným spojením se zařízení hned dozví, že ho někdo odhlásil na dálku.

### Konflikty

- Klient si ke každé poznámce pamatuje text poslední verze, kterou dostal od serveru (base). S každou změnou posílá `baseHash`.
- Když `baseHash` nesedí, server vrátí `409`. Klient pošle změnu znovu i s textem base a server udělá třícestné sloučení po řádcích mezi base, serverovou a klientskou verzí. Rozdíly hledá knihovna `node-diff3`.
- Samotný diff3 hlásí konflikt i u změn na sousedních řádcích, což je u checklistů běžné. Změny se proto rozdělí na jednotlivé řádky, které se k původním přiřadí podle podobnosti, a řádky přidané z obou stran na stejné místo se ponechají obojí.
- **Změny se nepřekrývají** (každé zařízení měnilo jiné řádky, odškrtlo jinou položku checklistu, přidalo jiný obrázek): server uloží sloučenou verzi jako novou revizi a klient ji převezme. Uživatel nic řešit nemusí.
- **Změny se překrývají:** server uloží sloučený text, ve kterém sporné místo zůstane v serverové podobě. Celý text s klientskou podobou sporných míst uloží do `history/<note-id>/conflict-<timestamp>.md` a poznámce nastaví ve frontmatteru `conflict: <timestamp>`. Více konfliktů jedné poznámky se řeší postupně od nejstaršího. Odmítnutá verze zůstane v historii.
- Poznámka s konfliktem má na kartičce výraznou výstražnou ikonu a v editoru nahoře barevný pruh „This note has a conflict“. Pruh otevře porovnání obou verzí s krátkým vysvětlením a volbami Keep this version / Keep other version / Keep both. Dokud uživatel konflikt nevyřeší, pruh nezmizí.
- V levém menu je položka Conflicts s počtem, zobrazená jen když nějaký konflikt existuje.
- Změny metadat (barva, štítky, připnutí, archiv) konflikt nevyvolávají: platí poslední zápis, po jednotlivých polích.
- Když jedno zařízení poznámku smazalo a druhé ji upravilo, úprava vyhrává a poznámka se vrátí z koše.

### Odhlášení a bezpečnost

- Při odhlášení se vymaže vše, co po uživateli v prohlížeči zůstalo. Neodeslané změny vyvolají varování před odhlášením.
- Když vyprší session během offline režimu, data zůstanou lokálně a po novém přihlášení stejného uživatele se odešlou. Data jsou v prohlížeči oddělená podle uživatele.
- Když uživatel zařízení odhlásí na dálku („odhlásit ostatní zařízení“), zařízení po připojení lokální kopii poznámek smaže. Neodeslané změny a obrázky si nechá, dokud se stejný uživatel znovu nepřihlásí.
- Session platí 30 dní od posledního použití, cookie ale vydrží 400 dní. Jen díky tomu zařízení po delší době pozná odhlášení na dálku od pouhého vypršení.
- Klient požádá o trvalé úložiště (`navigator.storage.persist()`). Safari na iOS jinak data neinstalované appky po čase maže.
- Odpovědi API se neukládají do sdílené HTTP cache (`Cache-Control: no-store`).

## Účty, 2FA a bezpečnost

Každý uživatel má vlastní účet a vidí jen svoje poznámky. 2FA přes TOTP je volitelné.

### Účty

- Při prvním spuštění appka nabídne vytvoření admin účtu. Další registrace jsou ve výchozím stavu vypnuté.
- Admin v nastavení zakládá uživatele (jméno + dočasné heslo, které je nutné při prvním přihlášení změnit), resetuje hesla, vypíná 2FA a maže účty. Dočasné heslo vygeneruje server a ukáže ho jen jednou. Reset hesla, vypnutí 2FA i smazání účtu potvrzuje admin svým heslem. Svůj vlastní účet takto měnit nemůže. Soubory smazaného uživatele se nemažou, ale přesunou do /data/deleted/\<user-id>/.
- Přihlašování uživatelským jménem a heslem. E-mail není potřeba.
- Uživatel si může změnit heslo, zapnout nebo vypnout 2FA a odhlásit ostatní zařízení. Změna hesla i 2FA vyžaduje současné heslo, odhlásí ostatní zařízení a zruší důvěryhodná. Vypnutí 2FA chce navíc kód z aplikace nebo záložní kód.
- Zapomenuté heslo admina řeší příkaz na serveru: `docker compose exec noteep reset-password <jméno>` vypíše nové heslo, vypne 2FA a odhlásí všechna zařízení.
- Posledního admina nejde smazat.

### 2FA

- TOTP kompatibilní s Google Authenticator, Aegis, 1Password apod. Zapnutí přes QR kód a ověření jednoho kódu. Na telefonu je místo QR kódu napřed odkaz, který otevře ověřovací aplikaci, protože vlastní displej telefon nenaskenuje.
- Při zapnutí vznikne 10 jednorázových záložních kódů.
- „Důvěřovat tomuto zařízení 30 dní“ je volitelné zaškrtávítko.
- Passkeys nejsou v MVP.

### Bezpečnost

- Hesla hashovat argon2id, TOTP tajemství v databázi šifrovat klíčem vygenerovaným při prvním startu (uloženým v `/data`).
- Session je httpOnly cookie se `SameSite=Lax`. Příznak `Secure` se nastaví automaticky, když požadavek přišel přes HTTPS (s `TRUST_PROXY` podle `X-Forwarded-Proto`). Díky tomu funguje i `http://localhost`.
- Ochrana proti CSRF: kontrola hlavičky `Origin` u všech zapisujících požadavků.
- Omezení pokusů o přihlášení: 5 neúspěšných za 15 minut na dvojici účet a IP, 20 za 15 minut na IP a 100 za hodinu na účet. Platí i pro 2FA a záložní kódy. TOTP kód jde použít jen jednou. Síť IPv6 (/64) se počítá jako jedna adresa.
- Zařízení, na kterém se uživatel už přihlásil, má vlastní limit 5 neúspěšných pokusů za 15 minut. Cizí pokusy ho proto nezablokují. Pozná se podle cookie, která sama k přihlášení nestačí a při změně hesla nebo odhlášení ostatních zařízení na nich přestane platit.
- Když požadavky přicházejí přes proxy a `TRUST_PROXY` není nastavené, server na to jednou upozorní v logu.
- Žádná poznámka nesmí server zablokovat. Hledání názvu souboru pro export i slučování verzí mají strop, za kterým se porovnává jen přibližně.
- Přihlášení neprozradí, zda uživatelské jméno existuje.
- Obrázky se servírují přes API s kontrolou vlastníka, ne jako statická složka.
- Markdown se při vykreslení sanitizuje (žádné HTML ani `javascript:` odkazy).
- Přísná Content-Security-Policy: skripty, styly, obrázky i spojení jen z vlastní domény. Externí obrázky se nenačítají.
- Server nikam sám nevolá: žádná telemetrie, CDN ani kontrola aktualizací. Obsah poznámek, hesla ani hledané výrazy se nelogují.
- Poznámky na disku nejsou šifrované. README to musí zmínit.
- Cesty k souborům se skládají jen z ověřených ID, aby nebyl možný path traversal.

## Fáze vývoje

Appka vzniká v šesti fázích. Po každé musí jít spustit přes `docker compose up` a být použitelná. Offline je až poslední fáze, ale datový model (ULID z klienta, `revision`, otisk textu, kurzor změn) se navrhne pro něj už ve fázi 1.

1. **Kostra:** Dockerfile, compose, první admin, přihlášení, vytvoření, úprava a smazání poznámky, zápis do `.md` souborů, mřížka kartiček, editor s formátováním a checklisty. Kvůli bezpečí dat a účtů už i ukládání verzí do historie (bez zobrazení), omezení pokusů o přihlášení, příkaz `reset-password` a denní kopie `app.db`.
2. **Organizace a obrázky:** obrázky v textu, štítky, barvy, připnutí, archiv, koš, levé menu, tmavý režim, mobilní rozvržení, nastavení s volbou vzhledu a jazyka.
3. **Hledání a historie:** hledání v prohlížeči bez diakritiky s polem v hlavičce, historie verzí s obnovou. K tomu drobnosti v UI: plná ikona připnuté poznámky a výběr jazyka.
4. **Účty:** správa uživatelů adminem, změna hesla, TOTP 2FA se záložními kódy.
5. **Import a export:** Google Takeout ZIP, export do ZIPu.
6. **PWA a offline:** manifest, service worker, IndexedDB, outbox, synchronizace, slučování a označování konfliktů.

## Kritéria hotovosti

Appka je hotová, když projdou všechny tyto scénáře. Každý má mít Playwright test, pokud to jde.

- [x] `git clone && docker compose up -d` a na `http://localhost:8091` se založí admin. Další kroky nejsou potřeba.
- [x] Stejný kontejner za Caddy na HTTPS doméně funguje bez změny kódu.
- [x] Poznámka s nadpisem, tučným textem, odkazem, checklistem a dvěma obrázky mezi odstavci se uloží. Její `.md` soubor je čitelný v textovém editoru a po restartu kontejneru vypadá stejně.
- [x] Ruční úprava `.md` souboru na disku se po restartu projeví v appce.
- [x] Markdown, který editor nepodporuje (nadpis, tabulka, kód), zůstane po otevření a úpravě poznámky v souboru zachovaný.
- [x] Text napsaný při výpadku serveru se po jeho návratu uloží, i když se mezitím záložka zavřela.
- [x] Hledání „zitra“ najde poznámku s textem „Zítra“.
- [x] Dva uživatelé navzájem nevidí poznámky ani obrázky, ani při hádání URL.
- [x] Přihlášení s 2FA funguje s kódem z aplikace i se záložním kódem. Uživatel bez 2FA se přihlásí jen heslem.
- [x] Obnovení starší verze z historie vrátí text i obrázky.
- [x] Import reálného Takeout ZIPu přenese text, checklisty, štítky, barvy a obrázky.
- [x] Offline (DevTools → Offline): appka se otevře, jde vytvořit poznámku s obrázkem a hledat. Po návratu online se vše odešle.
- [x] Souběžné úpravy různých řádků téže poznámky na dvou zařízeních (jedno offline) se sloučí samy. Úpravy stejného řádku skončí výrazně označeným konfliktem, ne ztrátou textu.
- [ ] Appka jde nainstalovat jako PWA na Android i iOS.
- [x] README popisuje instalaci, Caddy, zálohování (kopie `/data`) a obnovu, `reset-password`, vystavení portu, omezení offline režimu na HTTPS a licenci AGPL-3.0.

## Rozhodnutí

Všechny otázky ze zadání jsou rozhodnuté a zapracované v textu.

| Otázka | Rozhodnutí |
| --- | --- |
| Název | noteep |
| Licence | AGPL-3.0, veřejný repozitář na GitHubu |
| Jazyk UI | angličtina, čeština a 18 dalších, ostatní přes soubory překladů |
| Koš | 30 dní |
| Historie | posledních 20 verzí (nejvýš 1 za minutu) + 1 verze z každého z 5 předchozích dnů |
| Smazání uživatele | data se přesunou do /data/deleted/\<user-id>/ |
| Konflikty | automatické sloučení; když nejde, výrazné označení v poznámce |
| Port | 8091, dostupný ze sítě |
| Hledání | jen v prohlížeči, bez FTS5, `index.db` a příkazu `reindex` |
| Originály fotek | neukládají se, stačí verze do 2560 px |

## Jak spustit v Claude Code

Toto zadání ulož jako `SPEC.md` do prázdného repozitáře a nech Claude Code pracovat fázi po fázi.

1. Exportuj tento dokument do Markdownu a ulož ho jako `SPEC.md`.
2. Spusť Claude Code v plan mode s promptem: „Prostuduj SPEC.md. Navrhni architekturu, strukturu repozitáře a plán fáze 1. Zatím nic nepiš. Pokud je něco ve specifikaci rozporuplné nebo zbytečně složité, zeptej se.“
3. Po schválení plánu nech Claude Code založit `CLAUDE.md` s konvencemi projektu (příkazy pro build a testy, struktura) a odkaz na `SPEC.md`.
4. Každou fázi dělej jako samostatnou session: plán, implementace, testy, `docker compose up`, ruční proklik, commit.
5. Na konci každé fáze si nech odškrtat odpovídající kritéria hotovosti.
6. Fázi 6 (offline) začni až po několika dnech reálného používání fází 1 až 5. Do té doby se ukáže, co v základu chybí.
