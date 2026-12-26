#!/usr/bin/env python3
"""
Cyber Pantheon Pet v1.6.0 Audio Generator
Generates:
1. Dedicated Grok Punk/Metalhead Girl voice assets:
   {,en_,ja_}grok_{pet,feed,play,poke,meow}.mp3
2. Exact-line Joke / Fortune / Cheer voice assets for all 4 characters x 3 languages:
   {,en_,ja_}{hajimi,claude,dragon,grok}_{joke,cheer}.mp3
   {,en_,ja_}hajimi_fortune_{0,1,2}.mp3
   {,en_,ja_}{claude,dragon,grok}_fortune_{0,1}.mp3

Uses edge-tts + ffmpeg (48kbps mono 24kHz MP3) so VSIX stays lightweight & crisp.
"""
import asyncio
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "media" / "audio"
PET_JS = ROOT / "media" / "pet.js"

# Distinct per-character voices & FFmpeg DSP profiles
CHAR_PROFILES = {
    "hajimi": {
        "voices": {
            "zh-TW": "zh-TW-HsiaoChenNeural",
            "en": "en-US-AnaNeural",
            "ja": "ja-JP-NanamiNeural",
        },
        "tts_rate": "+15%",
        "tts_pitch": "+4Hz",
        "ffmpeg_af": "asetrate=24000*1.16,aresample=24000,atempo=0.96,highpass=f=140,equalizer=f=3300:width_type=o:width=2:g=3.0",
    },
    "claude": {
        "voices": {
            "zh-TW": "zh-TW-HsiaoYuNeural",
            "en": "en-US-EmmaNeural",
            "ja": "ja-JP-NanamiNeural",
        },
        "tts_rate": "+10%",
        "tts_pitch": "+1Hz",
        "ffmpeg_af": "asetrate=24000*1.03,aresample=24000,atempo=1.03,highpass=f=120,equalizer=f=2600:width_type=o:width=2:g=2.0,lowpass=f=9500",
    },
    "dragon": {
        "voices": {
            "zh-TW": "zh-CN-XiaoxiaoNeural",
            "en": "en-US-AvaNeural",
            "ja": "ja-JP-NanamiNeural",
        },
        "tts_rate": "+16%",
        "tts_pitch": "+4Hz",
        "ffmpeg_af": "asetrate=24000*1.07,aresample=24000,atempo=1.06,highpass=f=130,equalizer=f=3000:width_type=o:width=2:g=2.6",
    },
    # Dedicated Grok Punky / Lively Metalhead Girl voice!
    "grok": {
        "voices": {
            "zh-TW": "zh-CN-XiaoyiNeural",
            "en": "en-US-AriaNeural",
            "ja": "ja-JP-NanamiNeural",
        },
        "tts_rate": "+20%",
        "tts_pitch": "-4Hz",
        "ffmpeg_af": (
            "asetrate=24000*0.94,aresample=24000,atempo=1.10,"
            "highpass=f=110,"
            "equalizer=f=450:width_type=o:width=1.4:g=2.2,"
            "equalizer=f=2200:width_type=o:width=1.6:g=3.5,"
            "equalizer=f=4800:width_type=o:width=1.5:g=2.5,"
            "acompressor=threshold=-18dB:ratio=3:attack=8:release=80"
        ),
    },
}

LANG_PREFIX = {"zh-TW": "", "en": "en_", "ja": "ja_"}


def extract_characters_from_pet_js() -> dict:
    """Evaluates only the CHARACTERS object from media/pet.js via Node so lines match 100% verbatim."""
    js = PET_JS.read_text("utf-8")
    m = re.search(r"const CHARACTERS = (\{[\s\S]*?\n  \});", js)
    if not m:
        raise RuntimeError("Could not locate CHARACTERS block in media/pet.js")
    node_code = f"const CHARACTERS = {m.group(1)}; console.log(JSON.stringify(CHARACTERS));"
    out = subprocess.check_output(["node", "-e", node_code], text=True)
    return json.loads(out)


def clean_for_tts(text: str) -> str:
    # Strip emojis like 🔮 so TTS reads the spoken words cleanly
    cleaned = re.sub(r"[\U00010000-\U0010ffff\u2600-\u27bf]", "", text).strip()
    return cleaned


async def synth_one(sem: asyncio.Semaphore, char_key: str, lang: str, out_file: Path, text: str):
    profile = CHAR_PROFILES[char_key]
    voice = profile["voices"][lang]
    spoken = clean_for_tts(text)

    async with sem:
        for attempt in range(3):
            raw_mp3 = None
            try:
                with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
                    raw_mp3 = tmp.name
                comm = edge_tts.Communicate(
                    spoken,
                    voice,
                    rate=profile["tts_rate"],
                    pitch=profile["tts_pitch"],
                )
                await comm.save(raw_mp3)
                cmd = [
                    "ffmpeg",
                    "-y",
                    "-i",
                    raw_mp3,
                    "-af",
                    profile["ffmpeg_af"],
                    "-ar",
                    "24000",
                    "-ac",
                    "1",
                    "-b:a",
                    "48k",
                    str(out_file),
                ]
                subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
                if out_file.exists() and out_file.stat().st_size > 1000:
                    return out_file.name, out_file.stat().st_size
                raise RuntimeError("Generated MP3 too small")
            except Exception as exc:
                if attempt == 2:
                    raise RuntimeError(f"Failed to generate {out_file.name}: {exc}") from exc
                await asyncio.sleep(1.2 * (attempt + 1))
            finally:
                if raw_mp3 and os.path.exists(raw_mp3):
                    os.remove(raw_mp3)


async def main():
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    characters = extract_characters_from_pet_js()
    jobs = []

    for char_key in ("hajimi", "claude", "dragon", "grok"):
        c_i18n = characters[char_key]["i18n"]
        for lang in ("zh-TW", "en", "ja"):
            prefix = LANG_PREFIX[lang]
            loc = c_i18n[lang]

            # 1. Grok dedicated interaction voice clips (pet, feed, play, poke, meow)
            if char_key == "grok":
                for act in ("pet", "feed", "play", "poke"):
                    line = loc["dialogues"][act][0]
                    jobs.append((char_key, lang, AUDIO_DIR / f"{prefix}grok_{act}.mp3", line))
                jobs.append((char_key, lang, AUDIO_DIR / f"{prefix}grok_meow.mp3", loc["meowLine"]))

            # 2. Exact-line Joke / Cheer / Fortune clips for ALL 4 characters x 3 languages
            jobs.append((char_key, lang, AUDIO_DIR / f"{prefix}{char_key}_joke.mp3", loc["joke"]))
            jobs.append((char_key, lang, AUDIO_DIR / f"{prefix}{char_key}_cheer.mp3", loc["cheer"]))
            for idx, f_line in enumerate(loc["dialogues"]["fortune"]):
                jobs.append(
                    (char_key, lang, AUDIO_DIR / f"{prefix}{char_key}_fortune_{idx}.mp3", f_line)
                )

    print(f"Generating {len(jobs)} MP3 audio clips (48kbps mono 24kHz)...")
    sem = asyncio.Semaphore(5)
    results = await asyncio.gather(*(synth_one(sem, *j) for j in jobs))
    total_bytes = sum(sz for _, sz in results)
    print(f"[OK] Generated {len(results)} MP3 clips, total={total_bytes / 1024:.1f} KB")


if __name__ == "__main__":
    asyncio.run(main())
