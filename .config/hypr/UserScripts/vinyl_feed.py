#!/usr/bin/env python3
"""Feeder de fondo para la escena 'Vinilo' del widget Widget.

Bucle infinito (~1s) que NO depende de la escena: consulta el reproductor
activo via playerctl, resuelve la caratula a un archivo local, busca la letra
sincronizada en LRCLIB y vuelca todo a 'widget/feed/now.js' como una
asignacion de global (window.__VINYL) que la escena lee inyectando el script.

Solo stdlib. Tolera cualquier fallo sin morir (try/except en el loop).
"""
import os
import sys
import json
import time
import hashlib
import subprocess
import urllib.parse
import urllib.request

# Rutas base. El feed vive dentro del propio widget para que la ruta relativa
# 'feed/now.js' funcione desde index.html.
HOME = os.path.expanduser("~")
WIDGET = os.path.join(HOME, ".config/hypr/UserScripts/widget")
FEED = os.path.join(WIDGET, "feed")
LYRICS_DIR = os.path.join(FEED, "lyrics")
ART_PATH = os.path.join(FEED, "art.jpg")
NOW_PATH = os.path.join(FEED, "now.js")

# Separador improbable para partir la salida multi-campo de playerctl.
SEP = "@@@SW@@@"
# User-Agent propio: LRCLIB pide identificarse.
UA = "widget-vinyl-widget/1.0 (+https://github.com/danielmf31)"


def ensure_dirs():
    """Crea feed/ y feed/lyrics/ si no existen."""
    os.makedirs(LYRICS_DIR, exist_ok=True)


def pctl_metadata():
    """Devuelve dict con status, title, artist, album, length (seg), arturl.

    Si no hay reproductor o falla, status='Stopped' y campos vacios.
    """
    fmt = SEP.join([
        "{{status}}",
        "{{title}}",
        "{{artist}}",
        "{{album}}",
        "{{mpris:length}}",
        "{{mpris:artUrl}}",
    ])
    out = ""
    try:
        out = subprocess.run(
            ["playerctl", "metadata", "--format", fmt],
            capture_output=True, text=True, timeout=2,
        ).stdout.strip()
    except Exception:
        out = ""
    if not out:
        return {"status": "Stopped", "title": "", "artist": "",
                "album": "", "length": 0.0, "arturl": ""}
    # Rellena por si faltan campos.
    parts = (out.split(SEP) + ["", "", "", "", "", ""])[:6]
    status, title, artist, album, length_us, arturl = parts
    # mpris:length viene en microsegundos.
    try:
        length = float(length_us) / 1_000_000.0
    except (ValueError, TypeError):
        length = 0.0
    return {"status": status or "Stopped", "title": title, "artist": artist,
            "album": album, "length": length, "arturl": arturl}


def pctl_position():
    """Posicion de reproduccion en segundos (float). 0.0 si falla."""
    try:
        out = subprocess.run(
            ["playerctl", "position"],
            capture_output=True, text=True, timeout=2,
        ).stdout.strip()
        return float(out)
    except Exception:
        return 0.0


def resolve_art(arturl, cur_url):
    """Resuelve mpris:artUrl a un archivo local en FEED/art.jpg.

    Solo re-descarga/copia si la URL cambio respecto a cur_url.
    Devuelve la nueva 'cur_url' (la procesada) para cachear.
    """
    if not arturl:
        return cur_url
    if arturl == cur_url:
        return cur_url
    try:
        if arturl.startswith("file://"):
            src = urllib.request.url2pathname(arturl[7:])
            # Copia binaria sencilla con stdlib.
            with open(src, "rb") as fi, open(ART_PATH, "wb") as fo:
                fo.write(fi.read())
        elif arturl.startswith("http://") or arturl.startswith("https://"):
            req = urllib.request.Request(arturl, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=8) as resp, \
                    open(ART_PATH, "wb") as fo:
                fo.write(resp.read())
        else:
            # Esquema desconocido: no tocamos la caratula previa.
            return cur_url
        return arturl
    except Exception:
        # Fallo de copia/descarga: mantenemos la URL previa.
        return cur_url


def track_hash(artist, title):
    """Hash estable por pista (artist+title) para cachear letra."""
    key = (artist + "\x00" + title).encode("utf-8", "replace")
    return hashlib.sha1(key).hexdigest()


def parse_lrc(synced):
    """Parsea texto LRC ('[mm:ss.xx] texto') a [{t: seg, text}] ordenado.

    Una linea puede tener varias marcas de tiempo; se expande cada una.
    """
    out = []
    if not synced:
        return out
    for raw in synced.splitlines():
        line = raw.rstrip("\n")
        if not line:
            continue
        # Extrae todas las marcas [mm:ss.xx] al principio de la linea.
        stamps = []
        rest = line
        while rest.startswith("["):
            close = rest.find("]")
            if close == -1:
                break
            tag = rest[1:close]
            rest = rest[close + 1:]
            # Solo nos interesan etiquetas tipo tiempo (empiezan por digito).
            if tag and tag[0].isdigit():
                try:
                    mm, ss = tag.split(":")
                    t = int(mm) * 60 + float(ss)
                    stamps.append(t)
                except (ValueError, IndexError):
                    pass
            # Etiquetas de metadatos ([ar:...], etc.) se descartan.
        text = rest.strip()
        for t in stamps:
            out.append({"t": t, "text": text})
    out.sort(key=lambda x: x["t"])
    return out


def _http_json(url, timeout=8, headers=None):
    """GET y parsea JSON. Lanza en error de red/HTTP (lo maneja el llamante)."""
    h = {"User-Agent": UA}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def _lrclib_body_to_lists(body):
    """De una respuesta de LRCLIB saca (synced_list, plain_list)."""
    synced_list, plain_list = [], []
    if body.get("syncedLyrics"):
        synced_list = parse_lrc(body["syncedLyrics"])
    if body.get("plainLyrics"):
        plain_list = [{"t": None, "text": ln.strip()}
                      for ln in body["plainLyrics"].splitlines() if ln.strip()]
    return synced_list, plain_list


def ch_lrclib_get(artist, title, album, duration):
    """Canal 1: LRCLIB /api/get (coincidencia exacta)."""
    params = {"artist_name": artist, "track_name": title}
    if album:
        params["album_name"] = album
    if duration and duration > 0:
        params["duration"] = str(int(round(duration)))
    url = "https://lrclib.net/api/get?" + urllib.parse.urlencode(params)
    return _lrclib_body_to_lists(_http_json(url))


def ch_lrclib_search(artist, title, album, duration):
    """Canal 2: LRCLIB /api/search (difuso); prioriza el que tenga sincronizada."""
    url = "https://lrclib.net/api/search?" + urllib.parse.urlencode(
        {"track_name": title, "artist_name": artist})
    arr = _http_json(url)
    if not isinstance(arr, list):
        return [], []
    for it in arr:
        if it.get("syncedLyrics"):
            return _lrclib_body_to_lists(it)
    for it in arr:
        if it.get("plainLyrics"):
            return _lrclib_body_to_lists(it)
    return [], []


def _norm(s):
    """Normaliza para comparar titulos (solo alfanumerico en minusculas)."""
    return "".join(c for c in (s or "").lower() if c.isalnum())


def ch_netease(artist, title, album, duration):
    """Canal 3: NetEase (busca + letra sincronizada), con guarda de coincidencia."""
    headers = {"Referer": "https://music.163.com", "Cookie": "os=pc; appver=2.0.2"}
    q = (artist + " " + title).strip()
    surl = "https://music.163.com/api/search/get/web?" + urllib.parse.urlencode(
        {"s": q, "type": "1", "limit": "5", "offset": "0"})
    body = _http_json(surl, timeout=6, headers=headers)
    songs = (((body or {}).get("result") or {}).get("songs")) or []
    if not songs:
        return [], []
    # Guarda anti-falsos: el resultado debe parecerse al titulo buscado.
    want = _norm(title)
    pick = None
    for s in songs:
        name = _norm(s.get("name", ""))
        if want and name and (want in name or name in want):
            pick = s
            break
    if pick is None:
        return [], []   # nada se parece: mejor no arriesgar letra equivocada
    sid = pick.get("id")
    if not sid:
        return [], []
    lurl = "https://music.163.com/api/song/lyric?" + urllib.parse.urlencode(
        {"id": str(sid), "lv": "1", "kv": "1", "tv": "-1"})
    lb = _http_json(lurl, timeout=6, headers=headers)
    lrc = (((lb or {}).get("lrc") or {}).get("lyric")) or ""
    return (parse_lrc(lrc) if lrc else []), []


def ch_lyricsovh(artist, title, album, duration):
    """Canal 4: lyrics.ovh (solo texto plano)."""
    url = ("https://api.lyrics.ovh/v1/"
           + urllib.parse.quote(artist) + "/" + urllib.parse.quote(title))
    text = ((_http_json(url) or {}).get("lyrics") or "").strip()
    if not text:
        return [], []
    return [], [{"t": None, "text": ln.strip()}
                for ln in text.splitlines() if ln.strip()]


def _cache_lyrics(cache_path, has, lyrics):
    try:
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump({"hasLyrics": has, "lyrics": lyrics}, f, ensure_ascii=False)
    except Exception:
        pass


def fetch_lyrics(artist, title, album, duration):
    """Busca letra en VARIOS canales en cadena, priorizando la sincronizada.

    Orden: LRCLIB get -> LRCLIB search -> NetEase -> lyrics.ovh. Devuelve la
    primera SINCRONIZADA que aparezca; si ninguna lo esta, la primera en texto
    plano. Si todos los canales fallan/no la tienen, (False, []). Cachea el
    resultado por pista en FEED/lyrics/<hash>.json.
    """
    if not artist and not title:
        return (False, [])
    h = track_hash(artist, title)
    cache_path = os.path.join(LYRICS_DIR, h + ".json")
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            return (data.get("hasLyrics", False), data.get("lyrics", []))
        except Exception:
            pass

    channels = (ch_lrclib_get, ch_lrclib_search, ch_netease, ch_lyricsovh)
    first_plain = None
    any_clean = False   # algun canal respondio sin error de red
    for ch in channels:
        try:
            synced, plain = ch(artist, title, album, duration)
            any_clean = True
            if synced:
                _cache_lyrics(cache_path, True, synced)
                return (True, synced)
            if plain and first_plain is None:
                first_plain = plain
        except urllib.error.HTTPError:
            any_clean = True   # respuesta clara (404/4xx): ese canal no la tiene
        except Exception:
            pass               # red/timeout: probamos el siguiente canal

    if first_plain:
        _cache_lyrics(cache_path, True, first_plain)
        return (True, first_plain)
    if any_clean:
        _cache_lyrics(cache_path, False, [])   # confirmado: no hay letra
    return (False, [])


def write_now(payload):
    """Escribe FEED/now.js de forma atomica (tmp + rename)."""
    js = "window.__VINYL = " + json.dumps(payload, ensure_ascii=False) + ";\n"
    tmp = NOW_PATH + ".tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(js)
        os.replace(tmp, NOW_PATH)
    except Exception:
        # Limpia el tmp si quedo a medias.
        try:
            os.remove(tmp)
        except Exception:
            pass


def main():
    ensure_dirs()
    # Estado cacheado entre iteraciones.
    cur_art_url = None          # ultima mpris:artUrl procesada
    cur_track_key = None        # ultimo artist+title para detectar cambio
    cached_has = False
    cached_lyrics = []

    while True:
        try:
            meta = pctl_metadata()
            pos = pctl_position()

            # Caratula: solo re-procesa si cambia la URL.
            cur_art_url = resolve_art(meta["arturl"], cur_art_url)
            art_field = "feed/art.jpg" if os.path.exists(ART_PATH) else ""

            # Letra: solo re-consulta al cambiar de pista.
            track_key = meta["artist"] + "\x00" + meta["title"]
            if track_key != cur_track_key:
                cur_track_key = track_key
                if meta["title"] or meta["artist"]:
                    cached_has, cached_lyrics = fetch_lyrics(
                        meta["artist"], meta["title"],
                        meta["album"], meta["length"])
                else:
                    cached_has, cached_lyrics = (False, [])

            payload = {
                "ts": int(time.time() * 1000),
                "status": meta["status"],
                "title": meta["title"],
                "artist": meta["artist"],
                "album": meta["album"],
                "position": pos,
                "length": meta["length"],
                "art": art_field,
                "hasLyrics": cached_has,
                "lyrics": cached_lyrics,
            }
            write_now(payload)
        except Exception:
            # Nunca morimos por una iteracion fallida.
            pass
        time.sleep(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
