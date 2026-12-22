"""Offline regression checks. Run python tests/inspector.py with Playwright Chromium
installed, or set CHROMIUM to a local Chromium executable.
"""
import base64
import math
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

SRC = Path(__file__).resolve().parents[1] / "src"
# Full-size conversion crosses strip boundaries at y=256 and y=512.
W, H = 2048, 513
PROBES = [(x, y) for y in (0, 1, 127, 255, 256, 257, 511, 512)
          for x in (0, 1, 14, 311, 1023, 2046, 2047)]


def normal_at(x, y, strength, flip):
    """Independent wrapped gradient for the green channel of the test pattern."""
    def green(u, v):
        return (17 * (u % W) + 23 * (v % H)) % 251

    nx = (green(x - 1, y) - green(x + 1, y)) * strength / 510
    ny = (green(x, y + 1) - green(x, y - 1)) * strength / 510
    if flip:
        ny = -ny
    scale = 127.5 / math.sqrt(1 + nx * nx + ny * ny)
    return [127.5 + scale * component for component in (nx, ny, 1)] + [255]


def read_png(page, selector):
    # Decode the actual download in Chromium. Playwright removes its temporary
    # downloads when the context closes. No imaging library is required.
    with page.expect_download() as capture:
        page.locator(selector).click()
    data = capture.value.path().read_bytes()
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    return page.evaluate("""async ([data, points]) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        return sample(img, points);
    }""", [base64.b64encode(data).decode("ascii"), PROBES])


def run(page):
    page.set_content('<!doctype html><meta charset="utf-8"><body></body>')
    for style in ("style.css", "inspector.css"):
        page.add_style_tag(path=str(SRC / style))
    page.add_script_tag(path=str(SRC / "inspector.js"))
    page.evaluate("""([w, h]) => {
        window.closes = 0;
        window.launch = image => openMapInspector({
            key: 'map', label: 'Base colour', image, name: '<img alt="sample">.png',
            commit: (key, canvas) => { window.result = {key, canvas}; },
            close: () => { window.closes++; }
        });
        window.sample = (image, points) => {
            const c = document.createElement('canvas');
            c.width = image.width; c.height = image.height;
            const ctx = c.getContext('2d', {willReadFrequently: true});
            ctx.drawImage(image, 0, 0);
            return [c.width,c.height,points.map(([x,y]) => [...ctx.getImageData(x,y,1,1).data])];
        };
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        const pixels = ctx.createImageData(w, h);
        for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
            const i = 4 * (x + y*w);
            pixels.data[i] = 30;
            pixels.data[i+1] = (17*x + 23*y) % 251;
            pixels.data[i+2] = 66;
            pixels.data[i+3] = 255;
        }
        ctx.putImageData(pixels, 0, 0);
        launch(c);
    }""", [W, H])
    modal = page.locator("dialog.inspector-modal")
    assert modal.is_visible() and modal.locator("img").count() == 0
    assert page.locator(".inspector-apply").is_disabled()
    page.locator("[data-channel=g]").click()
    page.locator("#inspector-operation").select_option("normal")
    assert page.locator("#inspector-target").input_value() == "normalMap"
    page.locator("#inspector-strength").fill("7.5")
    page.locator(".inspector-flip input").check()
    original = read_png(page, ".inspector-save-source")
    assert original == [W, H, [[30, (17*x + 23*y) % 251, 66, 255] for x, y in PROBES]]
    converted = read_png(page, ".inspector-save")
    assert converted[:2] == [W, H]
    for point, pixel in zip(PROBES, converted[2]):
        expected = normal_at(*point, 7.5, True)
        assert max(abs(a-b) for a, b in zip(pixel, expected)) <= 0.501, (point, pixel, expected)
    page.locator(".inspector-apply").click()
    modal.wait_for(state="detached")
    assert page.evaluate("result.key") == "normalMap"
    assert page.evaluate("points => sample(result.canvas, points)", PROBES) == converted
    print(f"PASS  Original and normal PNGs, full-resolution apply, {len(PROBES)} wrapped-gradient probes")

    page.set_viewport_size({"width": 320, "height": 640})
    page.evaluate("""async () => {
        const c = document.createElement('canvas');
        c.width = 2; c.height = 1;
        const ctx = c.getContext('2d');
        ctx.fillStyle = 'rgb(22,66,123)'; ctx.fillRect(0,0,1,1);
        ctx.fillStyle = 'rgb(27,43,174)'; ctx.fillRect(1,0,1,1);
        window.tiny = new Image(); tiny.src = c.toDataURL();
        await tiny.decode(); launch(tiny);
    }""")
    page.locator('[data-tile="3"]').click()
    page.locator(".inspector-guides").click()
    assert page.locator(".inspector-overlay").is_visible()
    assert modal.evaluate("el => el.scrollWidth <= el.clientWidth")
    for channel, left, right in (("r", 22, 27), ("g", 66, 43), ("b", 123, 174), ("a", 255, 255)):
        page.locator(f"[data-channel={channel}]").click()
        # Wait for the preview's scheduled render without a fixed wall-clock delay.
        page.evaluate("() => new Promise(done => requestAnimationFrame(() => done()))")
        pixels = modal.locator("canvas").evaluate(
            "c => [...c.getContext('2d').getImageData(0,0,6,3).data]")
        assert pixels == [left, left, left, 255, right, right, right, 255] * 9, channel
    page.locator("#inspector-operation").select_option("invert")
    page.locator("#inspector-target").select_option("alphaMap")
    page.locator(".inspector-apply").click()
    modal.wait_for(state="detached")
    assert page.evaluate("result.key") == "alphaMap"
    assert page.evaluate("sample(result.canvas, [[0,0]])") == [2, 1, [[0, 0, 0, 255]]]
    page.evaluate("launch(tiny)")
    page.keyboard.press("Escape")
    modal.wait_for(state="detached")
    assert page.evaluate("closes") == 3
    print("PASS  RGBA extraction, 3×3 tiles, guides, alpha inversion, 320px layout and Escape")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
        context = browser.new_context(offline=True, viewport={"width": 1280, "height": 800})
        try:
            errors = []
            tab = context.new_page()
            tab.on("pageerror", lambda error: errors.append(str(error)))
            tab.set_default_timeout(8000)
            run(tab)
            assert not errors, errors
        finally:
            context.close()
            browser.close()
