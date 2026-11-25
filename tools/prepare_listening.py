"""Stage the public optional downloads in the web image, never in native installers."""
import hashlib,json,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent

def main():
 catalog=json.loads((ROOT/'listening-assets.json').read_text())
 for item in catalog['voices']['carlfm']['files'].values():
  target=ROOT/'resources'/item['path'];target.parent.mkdir(parents=True,exist_ok=True)
  if not target.exists(): urllib.request.urlretrieve(item['url'],target)
  if target.stat().st_size!=item['bytes'] or hashlib.sha256(target.read_bytes()).hexdigest()!=item['sha256']:raise ValueError('Invalid voice download')
 print('Optional downloads verified.')
if __name__=='__main__':main()
