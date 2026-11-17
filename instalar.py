#!/usr/bin/env python3
"""Instala únicamente los accesos de esta aplicación para el usuario actual."""
import os
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def desktop_quote(text):
    return '"' + str(text).replace('\\', '\\\\').replace('"', '\\"').replace('`', '\\`').replace('$', '\\$').replace('%', '%%') + '"'


def install():
    (ROOT / 'abrir.sh').chmod(0o755)
    content = ('[Desktop Entry]\nVersion=1.0\nType=Application\nName=Un ratito\n'
               'Comment=Cinco expresiones al día para aprender español\n'
               f'Exec={desktop_quote(ROOT / "abrir.sh")}\n'
               f'Icon={ROOT / "icon.svg"}\nTerminal=false\nCategories=Education;Languages;\n'
               'StartupNotify=true\nStartupWMClass=Un ratito\n')
    local = ROOT / 'Un ratito.desktop'
    local.write_text(content)
    local.chmod(0o755)
    app_dir = Path(os.environ.get('XDG_DATA_HOME', Path.home() / '.local/share')) / 'applications'
    app_dir.mkdir(parents=True, exist_ok=True)
    target = app_dir / 'un-ratito.desktop'
    shutil.copy2(local, target)
    print(f'Acceso instalado: {target}')
    command = shutil.which('xdg-user-dir')
    if command:
        desktop = Path(subprocess.check_output([command, 'DESKTOP'], text=True).strip())
        if desktop != Path.home() and desktop.is_dir():
            shortcut = desktop / 'Un ratito.desktop'
            shutil.copy2(local, shortcut)
            result = subprocess.run(['gio', 'set', str(shortcut), 'metadata::trusted', 'true'], capture_output=True)
            print(f'Acceso de escritorio: {shortcut}')
            if result.returncode:
                print('Si aparece una confirmación del escritorio, selecciona «Permitir lanzar».')
    if shutil.which('update-desktop-database'):
        subprocess.run(['update-desktop-database', str(app_dir)], check=False)


if __name__ == '__main__':
    install()
