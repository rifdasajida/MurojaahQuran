#!/usr/bin/env python3
"""Ambil arti dan penjelasan untuk daftar ayat di js/tadabbur.js, simpan ke data/tadabbur.

Sumber: QuranEnc.com (boleh diterbitkan ulang tanpa mengubah teksnya, dengan menyebut penerbit, sumber, dan versi).
Jalankan dari folder proyek: python3 alat/ambil-tadabbur.py
Kalau versinya berubah, sesuaikan juga TADABBUR_SOURCE di js/tadabbur.js.
"""
import json, re, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parent.parent
listing = re.search(r"const TADABBUR = \{(.*?)\n\};", (root / "js/tadabbur.js").read_text(), re.S).group(1)
passages = {int(s): r.split() for s, r in re.findall(r"(\d+): '([^']+)'", listing)}
out = root / "data/tadabbur"


def fetch(url):
    request = urllib.request.Request("https://quranenc.com/" + url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(request, timeout=30).read().decode()


def surah(item):
    number, ranges = item
    get = lambda key: {int(a["aya"]): a for a in json.loads(fetch(f"api/v1/translation/sura/{key}/{number}"))["result"]}
    meaning, tafsir, data = get("indonesian_affairs"), get("indonesian_mokhtasar"), {}
    for part in ranges:
        first, last = (list(map(int, part.split("-"))) * 2)[:2]
        for n in range(first, last + 1):
            data[n] = {"arti": meaning[n]["translation"], "tafsir": tafsir[n]["translation"]}
            if meaning[n].get("footnotes"):
                data[n]["kaki"] = meaning[n]["footnotes"]
    (out / f"{number}.json").write_text(json.dumps(data, ensure_ascii=False))
    return len(data)


with ThreadPoolExecutor(6) as pool:
    print(sum(pool.map(surah, passages.items())), "ayat dari", len(passages), "surah")
for key in ("indonesian_affairs", "indonesian_mokhtasar"):
    print(key, "versi", re.search(r'"version":"([\d.]+)"', fetch(f"en/browse/{key}")).group(1))
