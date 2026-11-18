#!/usr/bin/env python3
"""Contenedor nativo local; ayuda conectada opcional mediante el puente Python."""
import json
import importlib.util
import os
import signal
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent


def use_local_environment():
    """También al abrir app.py directamente, usa las dependencias instaladas."""
    environment = ROOT / '.venv'
    python = environment / 'bin/python'
    if Path(sys.prefix).resolve() != environment.resolve() and python.is_file() and os.access(python, os.X_OK):
        os.execv(str(python), [str(python), str(ROOT / 'app.py'), *sys.argv[1:]])


if __name__ == '__main__':
    use_local_environment()


import gi
gi.require_version('Gtk', '3.0')
gi.require_version('Gdk', '3.0')
gi.require_version('WebKit2', '4.1')
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit2
from storage import StateStore, clean_state
from recording import Recorder


class NoteApp(Gtk.Application):
    def __init__(self, store=None, testing=False):
        flags = Gio.ApplicationFlags.NON_UNIQUE if testing else Gio.ApplicationFlags.FLAGS_NONE
        super().__init__(application_id='es.unratito.Nota', flags=flags)
        self.store = store or StateStore()
        self.state = self.store.read()
        self.window = None
        self.webview = None
        self.testing = testing
        self.recorder = None
        self.shadowing = None
        self.catalog = {}
        catalog_path = ROOT / "catalogo.json"
        if catalog_path.exists():
            self.catalog = {e["id"]:e for e in json.loads(catalog_path.read_text())["entries"]}

    def do_activate(self):
        if self.window:
            self.window.present()
            return
        window = self.window = Gtk.ApplicationWindow(application=self)
        window.set_title('Un ratito · Español cotidiano')
        window.set_wmclass('un-ratito', 'Un ratito')
        window.set_icon_from_file(str(ROOT / 'icon.svg'))
        geometry = self.state.get('window', {})
        window.set_default_size(geometry.get('width', 420), geometry.get('height', 730))
        window.set_size_request(360, 520)
        display = Gdk.Display.get_default()
        if 'x' in geometry and 'y' in geometry:
            # Solo restaura una posición que siga visible en algún monitor.
            x, y = geometry['x'], geometry['y']
            for i in range(display.get_n_monitors()):
                area = display.get_monitor(i).get_workarea()
                if area.x <= x < area.x + area.width - 100 and area.y <= y < area.y + area.height - 60:
                    window.move(x, y)
                    break
        else:
            area = display.get_monitor(0).get_workarea()
            window.move(area.x + max(0, area.width - 450), area.y + 45)
        header = Gtk.HeaderBar()
        header.set_show_close_button(True)
        header.set_decoration_layout('minimize:close')
        label = Gtk.Label(label='UN RATITO  /  ESPAÑOL COTIDIANO')
        label.get_style_context().add_class('note-title')
        header.set_custom_title(label)
        pin = Gtk.ToggleButton()
        pin.set_image(Gtk.Image.new_from_icon_name('view-pin-symbolic', Gtk.IconSize.BUTTON))
        pin.set_label('Fijar')
        pin.set_always_show_image(True)
        pin.set_tooltip_text('Mantener la nota encima de las demás ventanas')
        pin.set_active(self.state['pinned'])
        pin.connect('toggled', self.on_pin)
        header.pack_end(pin)
        window.set_titlebar(header)
        window.set_keep_above(self.state['pinned'])
        css = Gtk.CssProvider()
        css.load_from_data(b'headerbar {background: #f4efcc; border-bottom: 1px solid #d9d4b2; box-shadow: none; min-height: 34px;} headerbar button {box-shadow: none; background: transparent; border-color: transparent; color: #475747;} headerbar button:checked {background: #dce4c8;} .note-title {font-size: 9px; letter-spacing: 1px; color: #5e644e;}')
        Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        manager = WebKit2.UserContentManager()
        manager.register_script_message_handler('desktop')
        manager.connect('script-message-received::desktop', self.on_message)
        initial = 'window.NATIVE_STATE = ' + json.dumps(self.state, ensure_ascii=False) + ';'
        initial += 'window.NATIVE_WARNING = ' + json.dumps(self.store.warning, ensure_ascii=False) + ';'
        capabilities = {'recording': bool(importlib.util.find_spec('vosk') and (ROOT/'models/vosk-model-small-es-0.42').is_dir())}
        initial += 'window.NATIVE_CAPABILITIES = ' + json.dumps(capabilities) + ';'
        manager.add_script(WebKit2.UserScript.new(initial, WebKit2.UserContentInjectedFrames.TOP_FRAME,
                                                  WebKit2.UserScriptInjectionTime.START, None, None))
        context = WebKit2.WebContext.new_ephemeral()
        self.webview = WebKit2.WebView(web_context=context, user_content_manager=manager)
        self.webview.get_settings().set_enable_developer_extras(self.testing)
        color = Gdk.RGBA()
        color.parse('#fbf7dc')
        self.webview.set_background_color(color)
        self.webview.connect('decide-policy', self.on_navigation)
        self.webview.connect('load-changed', self.on_load_changed)
        window.add(self.webview)
        window.connect('delete-event', self.on_close)
        self.webview.load_uri((ROOT / 'web/index.html').as_uri())
        window.show_all()
        self.persist()
        action = Gio.SimpleAction.new('quit', None)
        action.connect('activate', lambda *_: self.window.close())
        self.add_action(action)
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, self.close_from_signal)

    def close_from_signal(self):
        if self.window: self.window.close()
        return False

    def do_shutdown(self):
        if self.recorder: self.recorder.close()
        if self.shadowing: self.shadowing.close()
        Gtk.Application.do_shutdown(self)

    def on_load_changed(self, _view, event):
        if event == WebKit2.LoadEvent.FINISHED:
            print('Un ratito: interfaz local cargada.', flush=True)

    def on_navigation(self, _view, decision, kind):
        if kind in (WebKit2.PolicyDecisionType.NAVIGATION_ACTION, WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION):
            uri = decision.get_navigation_action().get_request().get_uri()
            parsed = urlparse(uri)
            if parsed.scheme != 'file' or Path(unquote(parsed.path)).resolve() != (ROOT / 'web/index.html').resolve():
                decision.ignore()
                return True
        return False

    def on_message(self, _manager, result):
        try:
            raw = result.get_js_value().to_string()
            if len(raw) > 36 * 1024 * 1024: return
            message = json.loads(raw)
            if not isinstance(message, dict):
                return
            kind = message.get('type')
            if kind == 'shadowing':
                if self.shadowing is None:
                    from shadowing import Bridge
                    def deliver(payload):
                        GLib.idle_add(lambda: (self.notify(payload), False)[1])
                    self.shadowing = Bridge(self.store.path.parent / 'shadowing', deliver)
                self.shadowing.handle(message)
            elif kind == 'state':
                if not isinstance(message.get('state'), dict):
                    return
                content = clean_state(message['state'])
                for key in ('startDate', 'saved', 'words', 'learned', 'level', 'showEnglish', 'viewMode', 'audioSettings', 'dailyCount', 'dailyAnchor', 'dailyPlayback', 'textSize', 'familySettings'):
                    self.state[key] = content[key]
                success = self.persist()
                self.webview.evaluate_javascript('window.nativeSaveResult && window.nativeSaveResult(' + str(success).lower() + ')', -1, None, None, None, None, None)
            elif kind == 'record-start':
                identifier = message.get('id')
                request = message.get('request')
                if type(identifier) is not int or identifier not in self.catalog or not isinstance(request,str) or not request or len(request)>80:
                    return
                if self.recorder is None:
                    self.recorder = Recorder(self.notify)
                self.recorder.start(self.catalog[identifier],request)
            elif kind in ('record-stop', 'record-cancel') and self.recorder:
                if self.recorder.request and self.recorder.request['request'] == message.get('request'):
                    self.recorder.stop() if kind == 'record-stop' else self.recorder.cancel()
        except (ValueError, TypeError, AttributeError):
            return

    def notify(self, payload):
        self.webview.evaluate_javascript('window.onNativeMessage && window.onNativeMessage(' + json.dumps(payload,ensure_ascii=False) + ')', -1, None, None, None, None, None)

    def persist(self):
        try:
            self.store.write(self.state)
            return True
        except OSError as error:
            print(f'No se pudo guardar el estado: {error}', file=sys.stderr)
            return False

    def on_pin(self, button):
        self.state['pinned'] = button.get_active()
        self.window.set_keep_above(self.state['pinned'])
        if not self.persist():
            self.notify_error()

    def notify_error(self):
        if self.webview:
            self.webview.evaluate_javascript('window.nativeSaveResult && window.nativeSaveResult(false)', -1, None, None, None, None, None)

    def on_close(self, _window, _event):
        width, height = self.window.get_size()
        x, y = self.window.get_position()
        self.state['window'] = {'width': width, 'height': height, 'x': x, 'y': y}
        if not self.persist():
            dialog = Gtk.MessageDialog(transient_for=self.window, modal=True, message_type=Gtk.MessageType.WARNING,
                buttons=Gtk.ButtonsType.NONE, text='No se ha podido guardar el progreso.')
            dialog.format_secondary_text('Puedes volver a la nota para intentarlo después o cerrar sin guardar los últimos cambios.')
            dialog.add_button('Volver a la nota', Gtk.ResponseType.CANCEL)
            dialog.add_button('Cerrar sin guardar', Gtk.ResponseType.ACCEPT)
            response = dialog.run()
            dialog.destroy()
            return response != Gtk.ResponseType.ACCEPT
        return False


if __name__ == '__main__':
    raise SystemExit(NoteApp().run(sys.argv))
