# Kalória – személyes kalóriaszámláló (PWA)

Egyszerű, telefonra telepíthető kalória- és makrószámláló. Sima HTML/CSS/JavaScript, külső
könyvtár és szerver nélkül. Az adatok az eszközön maradnak; ha beállítod, egy **privát**
GitHub-repón keresztül szinkronizálódnak a telefonod, a tableted és a géped között.

**Funkciók:** vonalkód-olvasás (Android Chrome) vagy kézi beírás · tápérték az Open Food Facts-ből
(először mindig a helyi adatbázisban keres, és a lekért termékeket megjegyzi) · kb. 115 beépített
alapanyag · saját ételek · receptek tervrajzként, főzésenként módosítható összetevőkkel ·
5 étkezés, grammra vagy adagra · napi kalória- és makrócél a maradékkal · előzmények
· testsúlynapló · mentés és visszatöltés fájlból.

---

## Telepítés lépésenként

### 1. GitHub-fiók
1. Nyisd meg a <https://github.com/signup> oldalt, és regisztrálj (e-mail, jelszó, felhasználónév).
   A felhasználónév benne lesz az app címében, pl. `kovacsrobi` → `https://kovacsrobi.github.io/kaloria/`.
2. Erősítsd meg az e-mail-címedet.

### 2. Az app repója (nyilvános – csak a kód kerül bele, adat nem)
1. Jobb felül **+** → **New repository**.
2. Repository name: `kaloria` · **Public** · a többit hagyd üresen → **Create repository**.
3. Töltsd fel a fájlokat. Két lehetőséged van:
   - **Böngészőből (legegyszerűbb):** a repó oldalán kattints az **uploading an existing file**
     linkre, és húzd be ennek a mappának a *tartalmát* (`index.html`, `style.css`, `sw.js`,
     `manifest.webmanifest`, `README.md`, valamint az `icons`, `js` és `tests` mappát). Alul
     **Commit changes**.
   - **Paranccsal (git):** ebben a mappában:
     ```bash
     git init -b main
     git add .
     git commit -m "Kalória app"
     git remote add origin https://github.com/FELHASZNALONEV/kaloria.git
     git push -u origin main
     ```
     (A push jelszóként egy tokent kér; a 4. lépéshez hasonlóan készíthetsz egyet,
     vagy használd a `gh auth login` parancsot.)

### 3. GitHub Pages bekapcsolása
1. A `kaloria` repóban: **Settings** → bal oldalt **Pages**.
2. *Build and deployment* → Source: **Deploy from a branch** · Branch: **main**, mappa: **/ (root)** → **Save**.
3. 1–2 perc múlva felül megjelenik a cím: `https://FELHASZNALONEV.github.io/kaloria/`.

### 4. Telepítés a telefonra
1. Nyisd meg a címet **Chrome**-ban az Androidos telefonon.
2. Menü (⋮) → **Alkalmazás telepítése** (vagy **Hozzáadás a kezdőképernyőhöz**).
3. Az első vonalkód-beolvasáskor engedélyezd a kamerát.

Ezzel az app már használható. A szinkron (5–7. lépés) opcionális, akkor kell, ha több eszközt
használsz.

### 5. Adat-repó a szinkronhoz (PRIVÁT!)
1. **+** → **New repository** → név: `kaloria-adatok` · **Private** ·
   pipáld be: *Add a README file* → **Create repository**.

### 6. Hozzáférési token (csak ehhez az egy repóhoz)
1. Jobb felül a profilképed → **Settings** → bal alul **Developer settings** →
   **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Beállítások:
   - Token name: `kaloria-app`
   - Expiration: válassz hosszú lejáratot (ha lejár, újat kell készíteni és beírni)
   - Repository access: **Only select repositories** → `kaloria-adatok`
   - Permissions → Repository permissions → **Contents: Read and write**
     (a *Metadata: Read* automatikusan bekerül)
3. **Generate token**, majd másold ki a `github_pat_…` kezdetű szöveget. Csak egyszer látod!

> A token csak a `kaloria-adatok` repót éri el, mást nem. Az app csak azon az eszközön tárolja,
> ahol beírtad. Ha elveszted a telefont, a GitHubon töröld a tokent (ugyanitt: **Delete**).

### 7. Szinkron bekapcsolása az appban
1. Az appban: **Beállítások** → **Szinkron (GitHub)**.
2. Privát repó: `FELHASZNALONEV/kaloria-adatok` · Token: a kimásolt `github_pat_…`
3. **Kapcsolódás**. Ugyanezt csináld meg a tableten (ugyanaz a token is jó).

Szinkron akkor történik, amikor megnyitod az appot, néhány másodperccel minden módosítás
után, és a fejlécben lévő szinkron ikonra koppintva. Net nélkül is működik minden, a változások
a következő kapcsolatnál kerülnek fel. Az adat a repóban a `data.json` fájlban van, a GitHub
minden szinkront megőriz az előzményekben, így régebbi állapot is visszakereshető.

---

## Használat röviden
- **Napló:** a **+** gomb (vagy egy étkezés melletti +) → keresés / **Vonalkód** / **Új étel**.
  Vízszintes húzással napot válthatsz, egy bejegyzésre koppintva szerkesztheted vagy törölheted.
- **Recept = tervrajz:** *Ételek → Receptek → +*. Főzéskor a recept másolatát szerkeszted:
  koppints egy hozzávalóra a cseréhez, írd át a grammokat, add meg a kész étel súlyát.
  A recept csak a **Mentés a receptbe** gombbal változik. A megfőzött étel a Hozzáadásnál
  a *Megfőzött ételek* között marad, amíg el nem fogy (vagy le nem zárod).
- **Mentés:** *Beállítások → Adatok → Mentés fájlba*. Szinkron nélkül érdemes hetente.

## Frissítés (ha módosul a kód)
Töltsd fel újra a megváltozott fájlokat, és a `sw.js` elején emeld a verziót
(`kaloria-v1` → `kaloria-v2`). A telefonon az új verzió a második megnyitáskor jelenik meg.

## Fejlesztés
```bash
python3 -m http.server 8765
```
Utána: <http://localhost:8765> (localhoston a service worker csak `?sw=1`-gyel indul).
Tesztek: `node --test tests/`

Termékadatok: [Open Food Facts](https://world.openfoodfacts.org) (ODbL). Az alapanyagok
átlagos tápértékek (USDA / hazai táblázatok), az appban szerkeszthetők.
