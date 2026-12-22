"""Prove that the actual orbit controls affect the rendered image and settle."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--enable-unsafe-swiftshader'])
    page = b.new_page(offline=True, viewport={'width': 1080, 'height': 740})
    page.goto((Path(__file__).resolve().parents[1] / "TextureMapTesterPro.html").as_uri())
    page.wait_for_selector('html[data-ready=true]')
    canvas = page.locator('#container canvas')
    box = canvas.bounding_box()
    x = box['x'] + box['width'] * .5
    y = box['y'] + box['height'] * .5
    def capture():
        page.wait_for_timeout(200)
        return canvas.screenshot()
    initial = capture()
    assert capture() == initial
    print('PASS Static viewport stable across captures')
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+80, y+11, steps=4)
    page.mouse.up()
    orbited = capture()
    assert orbited != initial
    print('PASS Left drag changes the rendered view')
    # A reset on a fresh scene avoids comparing against a still-damping orbit.
    for mode in ['pan','zoom']:
        page.reload()
        page.wait_for_selector('html[data-ready=true]')
        current = capture()
        page.mouse.move(x, y)
        if mode == 'pan':
            page.mouse.down(button='right')
            page.mouse.move(x-42, y+35, steps=3)
            page.mouse.up(button='right')
        else:
            page.mouse.wheel(0, 130)
        assert capture() != current
        print('PASS', mode, 'changes the rendered view')
    b.close()
