# Ejecutar desde la raíz: python -m PyInstaller packaging/un-ratito.spec
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_dynamic_libs, copy_metadata

root = Path(SPECPATH).parent
vosk_data, vosk_bins, vosk_hidden = collect_all('vosk')
port_data, port_bins, port_hidden = collect_all('_sounddevice_data')
datas = [(str(root / path), destination) for path, destination in [
    ('web', 'web'), ('catalogo.json', '.'), ('modelos.json', '.'),
    ('models/vosk-model-small-es-0.42', 'models/vosk-model-small-es-0.42'),
    ('third_party', 'third_party'), ('LICENSE', '.'), ('README.md', '.'),
    ('build/resources/licenses', 'third_party/python-packages'),
]] + vosk_data + port_data + copy_metadata('vosk')
a = Analysis([str(root / 'app_windows.py')], pathex=[str(root)],
    binaries=vosk_bins + port_bins + collect_dynamic_libs('vosk'), datas=datas,
    hiddenimports=vosk_hidden + port_hidden + ['_cffi_backend', 'webview.platforms.edgechromium', 'webview.platforms.winforms'],
    excludes=['tkinter', 'PyQt5', 'PyQt6', 'PySide2', 'PySide6', 'gi'], noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='UnRatito',
    debug=False, strip=False, upx=False, console=False,
    icon=str(root / 'packaging/icon.ico'))
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name='UnRatito')
