# 🛡️ IntLista — Współdzielony System Notatek o Graczach LoL (Reveal Companion)

Lekka aplikacja desktopowa (~4 MB, **Tauri v2 + Rust + React**) działająca w tle obok **Reveala (`lobbyreveal.app`)**. Automatycznie skanuje ukryte lobby w Champ Selecie oraz mecze po **stałym, niezaszyfrowanym `PUUID`**, ostrzegając Waszą ekipę wyskakującym okienkiem **Always-on-Top** i dźwiękiem alarmowym, gdy traficie na osobę ze wspólnej czarnej listy — nawet jeśli zmieniła nick!

---

## ✨ Najważniejsze funkcje
- **Zero-click w Champ Selecie (i w grze):** Wykrywa wszystkich 5 graczy w lobby (w tym w anonimowym Ranked Solo/Duo przez lokalne Riot Client API) oraz wszystkich 10 graczy po starcie meczu.
- **Odporność na zmianę nicku (`PUUID`):** Rozpoznaje graczy po globalnym `PUUID` konta Riot bez używania wygasającego co 24h klucza Riot Developer API. Gdy ktoś zmieni `RiotID#TAG`, aplikacja sama aktualizuje jego nick i zapisuje stary w historii aliasów (*„Dawniej: xXxYasuo#EUNE”*).
- **Dodawanie 1 kliknięciem po meczu (`Alt + I`):** Lista graczy z obecnego lobby oraz ostatniego meczu (sojusznicy + przeciwnicy z ikonami postaci) — bez ręcznego przepisywania dziwnych znaczków.
- **Hurtowy import starej listy:** Wklej Waszą dotychczasową listę tekstową i zaimportuj ją jednym przyciskiem.
- **1-klikowy Kod Ekipy (`INTLIST1:...`):** Znajomi nie muszą zakładać żadnych kont ani kopiować kluczy API — wklejają jeden kod zaproszenia z Discorda i wpisują swoją ksywkę.
- **Opcjonalny Discord Webhook:** Automatycznie wrzuca elegancki raport na Wasz kanał Discord po dodaniu nowego intera.

---

## 🚀 Konfiguracja krok po kroku (zrobisz to prosto z Linuxa w 3 minuty!)

### Krok 1: Darmowa baza Supabase (60 sekund)
1. Załóż darmowy projekt na [supabase.com](https://supabase.com).
2. Wejdź w lewym menu w **SQL Editor** → **New query**.
3. Wklej zawartość pliku [`supabase/schema.sql`](supabase/schema.sql), zmień w linijce 23 hasło `'twoje-tajne-haslo-ekipy'` na własne hasło dla Waszej paczki i kliknij **Run**.
4. W **Project Settings → API** skopiuj sobie **Project URL** oraz klucz **anon / public**.

### Krok 2: Wrzucenie na GitHuba i automatyczne zbudowanie `.exe` dla Windowsa
Ponieważ jesteś na Linuxie, instalator Windows `.exe` zbuduje za Ciebie automatycznie **GitHub Actions**:

1. Utwórz nowe repozytorium na GitHubie (może być prywatne lub publiczne).
2. Wypchnij ten folder do swojego repozytorium:
   ```bash
   cd /home/Vaxer/.gemini/antigravity/scratch/lol-intlist
   git init -b main
   git add .
   git commit -m "Initial release: IntLista Reveal Companion"
   git remote add origin https://github.com/TWOJ_NICK/lol-intlist.git
   git push -u origin main
   ```
3. (Opcjonalnie — aby utworzyć oficjalną zakładkę **Releases** do wygodnego linkowania znajomym):
   ```bash
   git tag v1.0.0
   git push --tags
   ```
4. Wejdź na GitHubie w zakładkę **Actions** (lub **Releases** po ~3 minutach) i pobierz gotowy instalator **`IntLista_1.0.0_x64-setup.exe`**!

### Krok 3: Jak udostępnić znajomym?
1. Na Windowsie zainstaluj `IntLista_1.0.0_x64-setup.exe`, wejdź w **Ustawienia & Ekipa**, wpisz URL Supabase, Anon Key i Wasze Hasło Ekipy, a potem kliknij **„Wygeneruj i skopiuj Kod Ekipy”**.
2. Wyślij znajomym na Discordzie:
   - link do pobrania `IntLista_1.0.0_x64-setup.exe`
   - skopiowany kod `INTLIST1:...`
3. Każdy znajomy wkleja kod w Ustawieniach, wpisuje swoją ksywkę i gotowe — aplikacja chowa się w zasobniku obok Reveala!
