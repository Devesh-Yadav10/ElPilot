"""Run through TestBrowserClose. Never log the private launch URL."""
import os
import sys

from playwright.sync_api import expect, sync_playwright


def check(ok, message):
    """Like assert, but it also runs under python -O and PYTHONOPTIMIZE."""
    if not ok:
        raise AssertionError(message)


def exercise(browser, url):
    context = browser.new_context()
    page = context.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def connect(load):
        """Load the page and return the number of its new session."""
        with page.expect_response(lambda r: r.url.endswith("/api") and r.request.post_data_json["op"] == "hello") as hello:
            load()
        session = hello.value.json()["session"]
        expect(page.locator("#pages")).to_have_text("1 / 3")
        expect(page.locator("#desktopPanel")).to_be_enabled()
        return session

    first = connect(lambda: page.goto(url))
    second = connect(page.reload)
    check(second == first + 1, f"session {second} after session {first}")
    check(not errors, errors)
    # Close the window the way a person does, so the page can send its last request.
    with page.expect_event("close"):
        page.close(run_before_unload=True)
    check(not context.pages, "the page is still open")
    print("PASS closed the last page after a reload", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            exercise(browser, sys.stdin.readline().strip())
            # Keep the browser running until the server has seen the session end.
            sys.stdin.read()
        finally:
            browser.close()
