#!/usr/bin/env python3
"""
Cyber Pantheon Pet - 本地 LLM + Edge-TTS + FFmpeg 聲線合成引擎 (支援 中 / 英 / 日 三語)
支援：
1. Local LLM (Ollama http://127.0.0.1:11434) 將長篇 Prompt 回覆轉化為自然圓滑的口語角色摘要 (支援 zh-TW / en / ja)。
2. Edge-TTS 多語言語音選擇 + 自然語速韻律調整。
3. FFmpeg DSP 聲線濾波器：
   - 哈基米 (hajimi): 元氣貓娘聲線（高音甜美、輕快活潑 +16%）
   - 小克 (claude): 溫柔大姊姊聲線（清亮柔和、圓滑順暢 +4%）
   - 龍娘 (dragon): 寵溺大姊姊聲線（清亮甜美、輕快活潑 +7%）
   - Grok (grok): 叛逆搖滾少女聲線（俐落有勁、微低音 + Punk 壓縮濾波）
"""
import asyncio
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
import edge_tts

CHARACTER_TIMBRE_FILTERS = {
    "hajimi": {
        "name": {
            "zh-TW": "元氣貓娘聲線 (清脆甜美)",
            "en": "Energetic Catgirl Timbre (+16% Bright)",
            "ja": "元気猫娘ボイス (+16% キュート)"
        },
        "tts_rate": "+15%",
        "tts_pitch": "+4Hz",
        "ffmpeg_af": "asetrate=24000*1.16,aresample=24000,atempo=0.96,highpass=f=140,equalizer=f=3300:width_type=o:width=2:g=3.0"
    },
    "claude": {
        "name": {
            "zh-TW": "溫柔大姊姊聲線 (柔和圓滑)",
            "en": "Gentle Big-Sis Timbre (+4% Smooth)",
            "ja": "優しいお姉さんボイス (+4% やわらか)"
        },
        "tts_rate": "+12%",
        "tts_pitch": "+2Hz",
        "ffmpeg_af": "asetrate=24000*1.04,aresample=24000,atempo=1.04,highpass=f=120,equalizer=f=2600:width_type=o:width=2:g=2.2,lowpass=f=9500"
    },
    "dragon": {
        "name": {
            "zh-TW": "寵溺大姊姊聲線 (清亮輕快)",
            "en": "Cheerful Dragon-Sis Timbre (+7% Brisk)",
            "ja": "明るい竜お姉さんボイス (+7% 軽快)"
        },
        "tts_rate": "+18%",
        "tts_pitch": "+5Hz",
        "ffmpeg_af": "asetrate=24000*1.07,aresample=24000,atempo=1.06,highpass=f=130,equalizer=f=3000:width_type=o:width=2:g=2.8"
    },
    "grok": {
        "name": {
            "zh-TW": "叛逆搖滾少女聲線 (Punk Metalhead)",
            "en": "Punk Metalhead Girl Timbre (Edgy Crisp)",
            "ja": "パンクロック少女ボイス (エッジィ)"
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
        )
    }
}

DEFAULT_VOICES = {
    "zh-TW": "zh-TW-HsiaoChenNeural",
    "en": "en-US-AvaNeural",
    "ja": "ja-JP-NanamiNeural"
}

def soften_speech_text(text: str, character: str, lang: str = "zh-TW") -> str:
    """將生硬的書面語轉化為自然圓滑的日常口語"""
    if not text:
        return ""
    if lang == "zh-TW":
        replacements = [
            ("因此，", "所以呀，"),
            ("此外，", "還有喔，"),
            ("已經為您", "已經幫你"),
            ("為您", "幫你"),
            ("您", "你"),
            ("請注意", "要記得喔"),
            ("已完成", "做好囉"),
            ("成功", "搞定啦"),
        ]
        for old, new in replacements:
            text = text.replace(old, new)
    return text

def clean_markdown_for_speech(text: str, max_len: int = 220, lang: str = "zh-TW") -> str:
    """移除程式碼區塊、網址與 Markdown 符號，提取適合朗讀的純文字"""
    if not text:
        return ""
    code_note = {
        "zh-TW": "（中間的程式碼已經幫你準備好囉）",
        "en": " (code snippet ready for you) ",
        "ja": "（コードは用意してあるよ）"
    }.get(lang, " (code ready) ")

    text = re.sub(r"```[\s\S]*?```", code_note, text)
    text = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"file://\S+", "", text)

    lines = []
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("|") or s.startswith("---") or s.startswith("┌") or s.startswith("│") or s.startswith("├") or s.startswith("└"):
            continue
        s = re.sub(r"^#+\s*", "", s)
        s = re.sub(r"^[\*\-\+]\s+", "", s)
        s = re.sub(r"\*\*([^\*]+)\*\*", r"\1", s)
        lines.append(s)

    sep = " " if lang == "en" else "，"
    cleaned = sep.join(lines)
    cleaned = re.sub(r"[，。！？；：、]{2,}", "，", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    limit = max_len * 2 if lang == "en" else max_len
    if len(cleaned) > limit:
        suffix = {"zh-TW": "～大概就是這樣囉！", "en": "... and that's the main summary!", "ja": "～だいたいこんな感じだよ！"}.get(lang, "...")
        cleaned = cleaned[:limit] + suffix
    return cleaned

def summarize_with_local_llm(raw_text: str, character: str, lang: str = "zh-TW", ollama_url: str = "http://127.0.0.1:11434", model: str = "qwen2.5:1.5b") -> tuple[str, bool]:
    """嘗試呼叫本地 Ollama LLM 將 Prompt 回覆轉為對應語言與角色口吻的簡短摘要"""
    cleaned = clean_markdown_for_speech(raw_text, max_len=600, lang=lang)
    if not cleaned:
        return "", False

    persona_prompts = {
        "zh-TW": {
            "hajimi": "你是活潑可愛的貓娘「哈基米」，句尾喜歡帶「喵～」，稱呼對方為「主人」。請用2句繁體中文、自然可愛的日常聊天口吻，簡短告訴主人這段回覆重點：",
            "claude": "你是溫柔體貼的大姊姊「小克」，說話圓滑柔順、親切自然，多用「呢、喔、呀、囉」。請用2句繁體中文，像在耳邊溫柔聊天一樣告訴搭檔這段回覆重點：",
            "dragon": "你是開朗甜美又寵溺的大姊姊「龍娘」，說話輕快自然，多用「呀、囉、呢、喔～」。請用2句繁體中文，開心地告訴主人這段回覆重點：",
            "grok": "你是叛逆帥氣又毒舌傲嬌的哥德搖滾雙馬尾少女「Grok」，講話節奏俐落有勁、帶點酷炫吐槽感。請用2句繁體中文、自然俐落的口語，簡短講出這段回覆的重點："
        },
        "en": {
            "hajimi": "You are Hajimi, an energetic, cute tsundere anime catgirl (Gemini) who calls the user Master and adds 'nya~'. Summarize the following reply in 2 short, cheerful, natural spoken English sentences:",
            "claude": "You are Claude-chan, a warm, gentle, caring big-sister AI who speaks smoothly and naturally. Summarize the following reply in 2 short, gentle, natural spoken English sentences:",
            "dragon": "You are Dragon-chan (ChatGPT), a bright, cheerful, affectionate big-sister white dragon AI. Summarize the following reply in 2 short, lively, natural spoken English sentences:",
            "grok": "You are Grok, a lively, witty punk-rock gothic twin-tail girl AI with sharp, confident energy. Summarize the following reply in 2 short, punchy, natural spoken English sentences:"
        },
        "ja": {
            "hajimi": "あなたは元気で可愛いツンデレ猫娘「ハジミ（Gemini）」です。語尾に「にゃ〜」をつけて、ご主人様に話すように以下の返答を自然な日本語の話し言葉で2文に短くまとめてください：",
            "claude": "あなたは優しくて穏やかなお姉さん「クロードちゃん（Claude）」です。柔らかく自然な話し言葉で、パートナーに優しく語りかけるように以下の返答を日本語2文で短くまとめてください：",
            "dragon": "あなたは明るくて甘やかしてくれる優しい白竜お姉さん「竜娘（ChatGPT）」です。軽快で親しみやすい日本語の話し言葉で、以下の返答を2文に短くまとめてください：",
            "grok": "あなたはクールで元気なパンクロック系ゴシックツインテ少女「グロック（Grok）」です。キレのあるテンポの良い話し言葉で、以下の返答を日本語2文で短くまとめてください："
        }
    }
    sys_p = persona_prompts.get(lang, persona_prompts["zh-TW"]).get(character, persona_prompts["zh-TW"]["hajimi"])

    try:
        req_data = json.dumps({
            "model": model,
            "prompt": f"{sys_p}\n\n{cleaned}",
            "stream": False,
            "options": {"temperature": 0.65, "num_predict": 130}
        }).encode("utf-8")
        req = urllib.request.Request(
            f"{ollama_url.rstrip('/')}/api/generate",
            data=req_data,
            headers={"Content-Type": "application/json"},
            method="POST"
        )
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            ans = body.get("response", "").strip()
            if ans:
                return soften_speech_text(clean_markdown_for_speech(ans, max_len=220, lang=lang), character, lang), True
    except Exception:
        pass

    short_text = soften_speech_text(clean_markdown_for_speech(raw_text, max_len=170, lang=lang), character, lang)
    if lang == "en":
        if character == "claude":
            return f"Hey there, here is a quick summary for you: {short_text}", False
        elif character == "dragon":
            return f"Hey Master! Big sister got this ready for you: {short_text}", False
        elif character == "grok":
            return f"Yo, listen up! Here is the sharp takeaway: {short_text}", False
        else:
            return f"Meow! Listen up, Master: {short_text} nya!", False
    elif lang == "ja":
        if character == "claude":
            return f"ねえ、ポイントを優しくまとめておいたよ。{short_text}", False
        elif character == "dragon":
            return f"ご主人様〜、お姉さんがまとめてあげたよ！{short_text}", False
        elif character == "grok":
            return f"よっ、要点だけズバッとまとめたよ！{short_text}", False
        else:
            return f"にゃーん！ご主人様、聞いて聞いて！{short_text}にゃ〜！", False
    else:
        if character == "claude":
            return f"嗯～跟你說喔，{short_text}，有需要我的地方再隨時叫我一聲呢～", False
        elif character == "dragon":
            return f"主人主人～姊姊幫你整理好囉，{short_text}，是不是超棒的呀～", False
        elif character == "grok":
            return f"喂，重點直接幫你抓出來啦：{short_text}，俐落吧！", False
        else:
            if "喵" not in short_text[:10]:
                return f"喵嗚～主人快聽！{short_text}喵～", False
            return short_text, False

async def synthesize_speech(text: str, voice: str, character: str, output_mp3: str):
    """使用 Edge-TTS 生成語音，並透過 FFmpeg 套用圓滑聲線濾波器"""
    timbre = CHARACTER_TIMBRE_FILTERS.get(character, CHARACTER_TIMBRE_FILTERS["hajimi"])
    af_filter = timbre["ffmpeg_af"]
    tts_rate = timbre.get("tts_rate", "+15%")
    tts_pitch = timbre.get("tts_pitch", "+2Hz")

    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        raw_mp3 = tmp.name

    try:
        communicate = edge_tts.Communicate(text, voice, rate=tts_rate, pitch=tts_pitch)
        await communicate.save(raw_mp3)

        cmd = [
            "ffmpeg", "-y", "-i", raw_mp3,
            "-af", af_filter,
            "-ar", "24000", "-ac", "1", "-b:a", "64k",
            output_mp3
        ]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    finally:
        if os.path.exists(raw_mp3):
            os.remove(raw_mp3)

async def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing JSON payload"}))
        return

    payload = json.loads(sys.argv[1])
    text = payload.get("text", "")
    lang = payload.get("lang", "zh-TW")
    if lang not in ("zh-TW", "en", "ja"):
        lang = "zh-TW"
    voice = payload.get("voice") or DEFAULT_VOICES.get(lang, "zh-TW-HsiaoChenNeural")
    character = payload.get("character", "hajimi")
    use_llm = payload.get("use_llm", False)
    ollama_url = payload.get("ollama_url", "http://127.0.0.1:11434")
    ollama_model = payload.get("ollama_model", "qwen2.5:1.5b")

    used_local_llm = False
    if use_llm:
        spoken_text, used_local_llm = summarize_with_local_llm(text, character, lang, ollama_url, ollama_model)
    else:
        spoken_text = soften_speech_text(clean_markdown_for_speech(text, max_len=220, lang=lang), character, lang)

    if not spoken_text:
        print(json.dumps({"error": "Empty text"}))
        return

    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as out_tmp:
        out_mp3 = out_tmp.name

    try:
        await synthesize_speech(spoken_text, voice, character, out_mp3)
        with open(out_mp3, "rb") as f:
            b64_audio = base64.b64encode(f.read()).decode("ascii")
        timbre_info = CHARACTER_TIMBRE_FILTERS.get(character, CHARACTER_TIMBRE_FILTERS["hajimi"])
        print(json.dumps({
            "ok": True,
            "spokenText": spoken_text,
            "usedLocalLlm": used_local_llm,
            "timbreName": timbre_info["name"].get(lang, timbre_info["name"]["zh-TW"]),
            "voice": voice,
            "lang": lang,
            "audioDataUri": f"data:audio/mp3;base64,{b64_audio}"
        }, ensure_ascii=False))
    finally:
        if os.path.exists(out_mp3):
            os.remove(out_mp3)

if __name__ == "__main__":
    asyncio.run(main())
