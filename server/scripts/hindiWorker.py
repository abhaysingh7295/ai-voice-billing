"""One in-memory recognition session per line of 16 kHz mono PCM."""
import base64
import json
from pathlib import Path
import sys

from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
model = Model(str(Path(__file__).resolve().parents[1] / ".voice-hi" / "vosk-model-small-hi-0.22"))


def recognize(line):
    audio = base64.b64decode(line.strip(), validate=True)
    decoder = KaldiRecognizer(model, 16000)
    decoder.SetWords(True)
    segments = []
    for offset in range(0, len(audio), 8000):
        if decoder.AcceptWaveform(audio[offset:offset + 8000]):
            segments.append(json.loads(decoder.Result()))
    segments.append(json.loads(decoder.FinalResult()))
    return {
        "text": " ".join(s["text"] for s in segments if s.get("text")),
        "uncertain": any(w["conf"] < 0.7 for s in segments for w in s.get("result", [])),
    }


for request in sys.stdin.buffer:
    try:
        print(json.dumps(recognize(request)), flush=True)
    except Exception:
        print("{}", flush=True)
    finally:
        del request
