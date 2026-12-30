"""Windows publisher check. Run in a disposable setup destination, never a real pack."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import uuid
import winreg

root = Path(sys.argv[1]).resolve()
assert re.fullmatch("[0-9a-f]{32}", root.name) and (root / "fixture.exe").is_file()
app = root / "App"
reg = "Software\\BrineSetupFixture-" + root.name
home = root / "Test player"
roaming, local = home / "Roaming", home / "Local"
profile = roaming / "ModrinthApp/profiles/Pack B"
mail = profile / "brine"
mods = profile / "mods"
prefs = local / "brine/companion/settings.json"
env = {k: os.environ[k] for k in ("SYSTEMROOT", "WINDIR", "TEMP", "TMP", "COMSPEC")}
env.update(USERPROFILE=str(home), APPDATA=str(roaming), LOCALAPPDATA=str(local),
           PATH=os.environ["SYSTEMROOT"] + r"\System32")
for path in (local, mods, mail):
    path.mkdir(parents=True, exist_ok=True)


def run(*args):
    return subprocess.run(args, env=env, cwd=root, timeout=50, check=True, capture_output=True,
                          creationflags=subprocess.CREATE_NO_WINDOW).stdout.decode()


def installed():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, reg + "\\Startup") as key:
            return winreg.QueryValueEx(key, "BrineCompanion")[0] == f'"{app / "Brine.exe"}" --login'
    except FileNotFoundError:
        return False


def publish(name, record):
    pending = mail / (name + ".tmp")
    pending.write_text(json.dumps(dict(record, time=int(time.time()*1000))))
    pending.replace(mail / (name + ".json"))


def reply(text=None):
    if text:
        publish("text-request", dict(session=session, id=str(uuid.uuid4()), text=text))
    for _ in range(80):
        assert tray.poll() is None, "Tray stopped"
        publish("heartbeat", beat)
        response = mail / "reply.json"
        if response.exists():
            result = json.loads(response.read_text(encoding="utf8"))
            response.unlink()
            assert result["session"] == session
            return result
        time.sleep(.25)
    raise AssertionError("No reply from packaged listener")


assert not installed() and not app.exists()
setup = root / "fixture.exe"
run(setup, "/S")
assert installed() and (root / "brine companion.lnk").exists()
clients = list((app / "Clients").glob("*.jar"))
assert len(clients) == 8 and not list(app.rglob("*.cs"))
assert not list(app.rglob("*.ps1")) and not list(app.rglob("*.py"))
print("Isolated installation and sign-in registration OK")
speech = json.loads(run(app / "scripts/voice/brine-voice.exe", "--test"))
assert speech["identity"] and speech["transcript"]
print("Offline speech round trip", speech["transcript"])
jar, = (app / "Clients").glob("brine-1.21.1-neoforge-*.jar")
session = str(uuid.uuid4())
beat = dict(pid=os.getpid(), session=session, ready=True, creative=False,
            canGive=False, canControl=False, context=dict(version=jar.stem.split("-")[-1],
            minecraft="1.21.1",loader="neoforge"))
tray = subprocess.Popen([app / "Brine.exe", "--login"], env=env, cwd=root,
                        creationflags=subprocess.CREATE_NO_WINDOW)
try:
    time.sleep(2)
    assert prefs.exists() and json.loads(prefs.read_text()) == {"folders": [], "codex": False}
    (mods / jar.name).write_bytes(jar.read_bytes())
    greeting = reply()["message"]
    print(greeting)
    assert "F8" in greeting
    assert "message" in reply("help")
    assert "Codex" in reply("Tell me a story about a beehive")["message"]
    assert "action" not in reply("clear the weather")
    beat["canControl"] = True
    assert reply("clear the weather")["action"]["kind"] == "weather"
    print("Automatic pickup, chat, local-only mode and permission checks OK")
    disabled = mods / (jar.name + ".disabled")
    (mods / jar.name).rename(disabled)
    for _ in range(34):
        publish("heartbeat", beat)
        time.sleep(.25)
    publish("text-request", dict(session=session, id=str(uuid.uuid4()), text="help"))
    for _ in range(8):
        publish("heartbeat", beat)
        time.sleep(.25)
    assert not (mail / "reply.json").exists() and (mail / "text-request.json").is_file()
    (mail / "text-request.json").unlink()
    disabled.rename(mods / jar.name)
    assert "F8" in reply()["message"]
    print("Disable, automatic disconnection and rediscovery OK")
    run(setup, "/S")
    assert tray.wait(timeout=10) == 0 and prefs.exists() and installed()
    print("In-place reinstall and listener shutdown OK")
finally:
    if tray.poll() is None:
        run(app / "Brine.exe", "--stop")
        tray.wait(timeout=10)
sentinel = app / "personal.txt"
sentinel.write_text("keep")
run(app / "Uninstall.exe", "/S")
for _ in range(80):
    if not installed() and not (app / "Brine.exe").exists() and not (app / "node.exe").exists():
        break
    time.sleep(.25)
assert not installed() and not (root / "brine companion.lnk").exists()
assert prefs.exists() and (mods / jar.name).is_file() and sentinel.read_text() == "keep"
assert not list(app.rglob("*.jar")) and not (app / "Brine.exe").exists() and not (app / "node.exe").exists()
print("Uninstall preserved player files and removed application and registration")
