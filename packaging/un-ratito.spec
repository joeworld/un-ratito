# Ejecutar desde la raíz: python -m PyInstaller packaging/un-ratito.spec
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_dynamic_libs, copy_metadata

root = Path(SPECPATH).parent
vosk_data, vosk_bins, vosk_hidden = collect_all('vosk')
port_data, port_bins, port_hidden = collect_all('_sounddevice_data')
piper_data, piper_bins, piper_hidden = collect_all('piper')
onnx_data, onnx_bins, onnx_hidden = collect_all('onnxruntime')
datas = [(str(root / path), destination) for path, destination in [
    ('listening-assets.json', '.'), ('web', 'web'), ('catalogo.json', '.'), ('historias.json', '.'), ('modelos.json', '.'),
    ('models/davefx', 'models/davefx'),
    ('models/vosk-model-small-es-0.42', 'models/vosk-model-small-es-0.42'),
    ('third_party', 'third_party'), ('LICENSE', '.'), ('README.md', '.'),
    ('build/resources/licenses', 'third_party/python-packages'),
]] + vosk_data + port_data + piper_data + onnx_data + copy_metadata('vosk') + copy_metadata('piper-tts')
a = Analysis([str(root / 'app_windows.py')], pathex=[str(root)],
    binaries=vosk_bins + port_bins + piper_bins + onnx_bins + collect_dynamic_libs('vosk'), datas=datas,
    hiddenimports=vosk_hidden + port_hidden + piper_hidden + onnx_hidden + ['keyring.backends.Windows', '_cffi_backend', 'webview.platforms.edgechromium', 'webview.platforms.winforms'],
    excludes=['tkinter', 'PyQt5', 'PyQt6', 'PySide2', 'PySide6', 'gi'], noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='UnRatito',
    debug=False, strip=False, upx=False, console=False,
    icon=str(root / 'packaging/icon.ico'))
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name='UnRatito')
