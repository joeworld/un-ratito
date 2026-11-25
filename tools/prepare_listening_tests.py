"""Optional voice fixtures for instrumentation only; excluded from installed APKs."""
from pathlib import Path
import hashlib,json,shutil,urllib.request
ROOT=Path(__file__).resolve().parent.parent
catalog=json.loads((ROOT/'listening-assets.json').read_text())
out=ROOT/'build/android-test-assets';out.mkdir(parents=True,exist_ok=True)
for name in ('android.onnx','tokens.txt','MODEL_CARD'):
 item=catalog['voices']['carlfm']['files'][name];target=out/'carlfm'/name;target.parent.mkdir(exist_ok=True)
 if not target.exists():urllib.request.urlretrieve(item['url'],target)
 if hashlib.sha256(target.read_bytes()).hexdigest()!=item['sha256']:raise ValueError('Invalid voice fixture')
shutil.copy2(ROOT/'resources/ambience/rain.wav',out/'rain.wav')
