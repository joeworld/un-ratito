# Private web edition

Un Ratito also runs at **https://playground.opsbrain.io/ur/**. It reuses the existing interface, phrase collection, player, dictionary, document library and speech engine. The desktop and Android entry points are unchanged.

## Using it

Enter the shared access password once per device. The Secure, HttpOnly cookie remembers the device for one year; clearing website data, signing out or revoking sessions requires signing in again. Everyone with this password accesses the same personal library. This is not a multi-user service.

On iPhone/iPad, open the address in Safari, then **Share → Add to Home Screen**. The manifest and service worker are scoped to `/ur/`. The domain root and all unrelated paths return 404.

Notes, imported documents, favourites and learning settings are stored on the private server and shared between signed-in devices. Existing desktop/APK libraries are not uploaded automatically. Favourites and preferences merge between devices; note edits retain the existing conflict protection. Unsaved drafts are separate per device. Returning to an open tab synchronises progress; reopen a note or document to see its latest saved text.

In **Ajustes → Tu biblioteca, contigo**, download the phrase audio and dictionary for offline use. Visited readings and their played audio are cached on the device. The browser can evict downloaded data when space is scarce. Importing/editing documents, generating new audio and AI assistance need a connection. Microphone recordings are sent only to this private server for word comparison, processed in a temporary directory and deleted afterwards; the replay stays in browser memory.

The existing player uses HTML audio and Media Session controls. Web playback with the iPhone screen locked remains subject to Safari/iOS background policies; installing a web app does not give it Android foreground-service privileges. MP3 versions of the existing recordings are served for Safari compatibility. The native apps retain their Ogg assets.

## Architecture and isolation

- A separate Docker Compose project, `un-ratito`, under `/opt/un-ratito`.
- Its only published port is `127.0.0.1:8787` → container `8000`.
- Host Nginx proxies `/ur/` in a dedicated `playground.opsbrain.io` virtual host; no existing OpsBrain project is restarted or modified.
- Gunicorn uses one process and four threads, retaining the existing in-process upload registry and library locks.
- The container runs as UID/GID 10001 with a read-only root, temporary `/tmp`, no Linux capabilities and bounded CPU, memory, process count and log storage.
- Persistent data lives in `/opt/un-ratito/data`. `/opt/un-ratito/secrets.json`, readable only by the service UID, contains a scrypt password hash and a random encryption key. It is never committed or included in an image.
- An optional Anthropic key is encrypted at rest using that key. Only explicit AI actions contact Anthropic. Configure it from Ayuda; no desktop key is transferred automatically.
- Authentication covers the shell, static content, APIs and audio. Origin checks, custom request headers, a restrictive CSP and login rate limiting protect the shared workspace. TLS certificates renew through Certbot webroot validation.

## Continuous delivery

`.github/workflows/web.yml` runs on `main` and manual dispatch:

1. Run the hosted security/state tests and existing JavaScript tests.
2. Build the private image `ghcr.io/joeworld/un-ratito` with pinned, checksum-verified speech models and Safari audio assets.
3. Exercise voice generation, Word extraction and recognition model loading inside the built image.
4. Deploy the immutable image digest through a dedicated restricted SSH key.
5. Check HTTPS, authentication and the domain root restriction.

Repository secrets: `WEB_DEPLOY_KEY` and `WEB_KNOWN_HOSTS`. The deployment key is restricted to a forced command, cannot open a shell or forward ports, and does not belong to the general server administrator. A job-scoped GitHub token is sent over SSH standard input to pull the private image; its temporary Docker credentials are removed afterwards.

The root-owned scripts in `deployment/web/` operate only on `/opt/un-ratito`. They save the prior digest, back up the application's data (excluding regenerable audio), wait for health and restore the prior image if startup fails. They never prune Docker or stop another Compose project. Changes to the host proxy/Compose configuration require a deliberate server configuration update; routine application changes deploy automatically.

## Operations

```sh
cd /opt/un-ratito
sudo docker compose --env-file image.env -f compose.yml ps
sudo docker compose --env-file image.env -f compose.yml logs --tail=100 web
curl --fail http://127.0.0.1:8787/healthz
```

Back up `data` and, separately and securely, `secrets.json`; the latter is needed to decrypt a remembered Anthropic key. Keep backups private. To revoke remembered devices, stop only this Compose project and delete rows from `data/sessions.sqlite3`, then start it again. Change the password by generating a new Werkzeug scrypt hash in `secrets.json`, revoking sessions, and recreating only this service. Never put a plaintext password or API key in the repository or workflow.

Before changing Nginx, run `sudo nginx -t`; use a graceful reload. Certbot's dedicated renewal hook validates and reloads Nginx without restarting the existing applications.

## Local verification

```sh
python -m pip install -r requirements-web.txt
python -m unittest discover -s tests -p test_web_host.py
node --test tests/*.test.cjs
```

Supply a local JSON configuration via `RATITO_CONFIG` and run `gunicorn 'web_host:create_app()'`. Set its `origin` to the exact local address, and use a separate `data_dir`. The production configuration always uses HTTPS. Do not run `tools/prepare_web.py` against the native source tree: Docker runs it on a staged copy where Ogg files are converted to MP3.
