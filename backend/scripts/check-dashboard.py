"""End-to-end browser check against the actual local DDopS server. Requires Playwright and Chromium."""
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
from playwright.sync_api import sync_playwright

home = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    store = ".verify-" + secrets.token_hex(8)
    env = {k: os.environ[k] for k in ("PATH","SYSTEMROOT","TEMP","TMP","HOME") if k in os.environ}
    env.update(PORT=str(port), DDOPS_STORE=store)
    shutil.copytree(home / "drizzle", Path(folder) / "drizzle")
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True)
    server = subprocess.Popen(["node", "-r", str(home/"scripts/preload.cjs"), str(home/"scripts/server.mjs")],
        env=env, cwd=folder, stdout=subprocess.PIPE, text=True)
    try:
        while "listening" not in server.stdout.readline():
            assert server.poll() is None
        page = browser.new_page(viewport={"width":1380,"height":925})
        errors=[]
        page.on("pageerror",lambda e:errors.append(type(e).__name__))
        # Use the native session exchange. Never put a login token into browser diagnostics.
        key = (Path(folder)/"data/sign-in.txt").read_text().strip().split("#login=")[1]
        assert page.request.post(origin+"/api/session",headers={"Origin":origin,"Authorization":"Bearer "+key}).status==204
        page.goto(origin,wait_until="domcontentloaded")
        page.get_by_text("FedEx disabled",exact=True).first.wait_for()
        page.locator('#rail [data-a="nav:9"]').click()
        page.wait_for_selector('[data-a^="evidence:"]')
        page.wait_for_timeout(5500)
        page.locator('[data-a="observe"]').click()
        page.wait_for_function("() => /^\\d+$/.test(document.querySelector('.metric strong')?.innerText)")
        count = int(page.locator('.metric strong').first.inner_text())
        response = page.request.get(origin+"/readyz")
        trace = response.headers["x-request-id"]
        assert response.status == 200
        page.wait_for_timeout(5500)
        page.locator('[data-a="observe"]').click()
        row = page.locator('[data-a="evidence:'+trace+'"]')
        row.wait_for(timeout=10000)
        assert int(page.locator('.metric strong').first.inner_text()) == count+1
        row.click()
        modal = page.locator("#modal")
        modal.get_by_text(trace,exact=True).wait_for()
        assert "request.finished" in modal.inner_text() and "sqlite.read" in modal.inner_text()
        assert "readyz" in modal.inner_text()
        print(json.dumps(dict(browser=browser.version, trace=trace, requests=[count,count+1], drilldown="HTTP + log + SQLite")))
        page.locator('[data-a="close"]').click()
        page.locator('[data-a="investigate"]').click()
        modal.get_by_text("Website investigation",exact=True).wait_for()
        page.locator('[data-a="close"]').click()
        page.locator('#rail [data-a="nav:10"]').click()
        assert page.get_by_role("switch",name="FedEx").get_attribute("aria-checked")=="false"
        page.locator('#rail [data-a="nav:1"]').click()
        page.get_by_text("No deliveries to show",exact=True).wait_for()
        page.locator('#rail [data-a="nav:9"]').click()
        page.wait_for_selector('[data-a^="evidence:"]')
        page.set_viewport_size({"width":390,"height":844})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        server.terminate()
        server.wait(timeout=8)
        page.locator('[data-a="observe"]').click()
        page.locator('#observations').get_by_text("Disconnected",exact=True).wait_for(timeout=10000)
        assert not errors,errors
        print("Verified investigation, off switch, empty deliveries, mobile width, backend stopped and disconnected UI.")
    finally:
        browser.close()
        if server.poll() is None:
            server.terminate()
            server.wait(timeout=8)
        shutil.rmtree(home/"observer"/store,ignore_errors=True)
