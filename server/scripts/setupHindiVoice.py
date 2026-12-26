"""Optional offline Hindi recognition for the local Node API."""
import hashlib
from pathlib import Path
import subprocess
import sys
import urllib.request
import venv
import zipfile

root = Path(__file__).resolve().parents[1] / ".voice-hi"
model = "vosk-model-small-hi-0.22"
archive = root / (model + ".zip")
root.mkdir(exist_ok=True)
if not archive.exists():
    urllib.request.urlretrieve("https://alphacephei.com/vosk/models/" + archive.name, archive)
if hashlib.sha256(archive.read_bytes()).hexdigest() != "7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48":
    raise SystemExit("Unexpected Hindi model archive. Check the download.")
venv.create(root / "env", with_pip=True)
python = root / "env" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
subprocess.run([python, "-m", "pip", "install", "--disable-pip-version-check", "vosk==0.3.45"], check=True)
with zipfile.ZipFile(archive) as source:
    source.extractall(root)
subprocess.run([python, "-I", "-c", "import vosk; vosk.SetLogLevel(-1); vosk.Model(str(__import__('sys').argv[1]))", root / model], check=True)
(root / "ready").touch()
print("Hindi model ready. Restart the API.")
