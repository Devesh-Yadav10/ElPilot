package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"
)

func checkout(t *testing.T) (string, func(string, string)) {
	t.Helper()
	dir := t.TempDir()
	put := func(name, text string) {
		t.Helper()
		file := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	put("go.mod", "module elpilot\n")
	put("main.go", "package main\n")
	put("web/index.html", "<p>Fixture</p>")
	put("web/a.css", "one")
	put("web/sub/b.mjs", "one")
	return dir, put
}

func TestDevServesEditedFiles(t *testing.T) {
	dir, put := checkout(t)
	site, err := openDevSite(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { site.Close() }) // Windows cannot delete a folder that is still open
	h, _ := start("slides")
	embedded, _ := start("slides")
	h.site = site
	get := func(h *hub, host, name string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		h.serve(w, httptest.NewRequest("GET", "http://"+host+name, nil))
		return w
	}
	for name, mime := range map[string]string{"/a.css": "text/css; charset=utf-8", "/sub/b.mjs": "text/javascript; charset=utf-8"} {
		for _, text := range []string{"one", "edited text"} {
			put("web"+name, text)
			w := get(h, h.host, name)
			if w.Code != 200 || w.Body.String() != text || w.Header().Get("Content-Type") != mime || w.Header().Get("Content-Length") != strconv.Itoa(len(text)) {
				t.Fatal(name, w.Code, w.Body.String(), w.Header())
			}
		}
		if w := get(embedded, embedded.host, name); w.Code != 404 {
			t.Fatal("the embedded site reads the disk", name, w.Code)
		}
	}
	// The same checks and headers as the embedded site.
	page, original := get(h, h.host, "/"), get(embedded, embedded.host, "/")
	if page.Body.String() != "<p>Fixture</p>" {
		t.Fatal(page.Body.String())
	}
	for name := range original.Header() {
		if name != "Content-Length" && !slices.Equal(page.Header()[name], original.Header()[name]) {
			t.Fatal(name, page.Header()[name], original.Header()[name])
		}
	}
	if w := get(h, "example.com", "/a.css"); w.Code != 403 {
		t.Fatal("host check", w.Code)
	}
	w := httptest.NewRecorder()
	h.serve(w, httptest.NewRequest("POST", "http://"+h.host+"/api", nil))
	if w.Code != 403 {
		t.Fatal("session token", w.Code)
	}
	put("web/note.txt", "private")
	put("web/page.css/inside.txt", "private")
	for _, name := range []string{"/note.txt", "/page.css", "/missing.css", "/sub", "/../main.go", "/../go.mod", "/web/a.css"} {
		if w := get(h, h.host, name); w.Code != 404 || w.Body.Len() != 0 {
			t.Fatal(name, w.Code, w.Body.String())
		}
	}
}

func TestDevStaysInsideWeb(t *testing.T) {
	dir, put := checkout(t)
	put("private.css", "private")
	put("private/file.css", "private")
	links := map[string]string{
		"relative.css": filepath.Join("..", "private.css"),
		"absolute.css": filepath.Join(dir, "private.css"),
		"folder":       filepath.Join("..", "private"),
		"inside.css":   "a.css",
	}
	for name, target := range links {
		if err := os.Symlink(target, filepath.Join(dir, "web", name)); err != nil {
			t.Skip("cannot make symbolic links here:", err)
		}
	}
	site, err := openDevSite(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { site.Close() }) // Windows cannot delete a folder that is still open
	for name, code := range map[string]int{"relative.css": 404, "absolute.css": 404, "folder/file.css": 404, "inside.css": 200} {
		w := httptest.NewRecorder()
		serveAsset(w, site, name)
		if w.Code != code || (code == 404 && w.Body.Len() != 0) {
			t.Fatal(name, w.Code, w.Body.String())
		}
	}
	for _, name := range []string{"private.css", "../private.css", "web/../private.css", "web"} {
		if f, err := site.Open(name); err == nil {
			f.Close()
			t.Fatal("opened", name)
		}
	}
}

func TestDevRefusesAnOutsideWebFolder(t *testing.T) {
	outside, _ := checkout(t)
	move := func(dir, name string) {
		t.Helper()
		if err := os.Rename(filepath.Join(dir, name), filepath.Join(dir, "moved")); err != nil {
			t.Fatal(err)
		}
	}
	link := func(target, dir, name string) {
		t.Helper()
		if err := os.Symlink(target, filepath.Join(dir, name)); err != nil {
			t.Skip("cannot make symbolic links here:", err)
		}
	}
	refused := func(what, dir string) {
		t.Helper()
		if site, err := openDevSite(dir); err == nil {
			site.Close()
			t.Error("accepted", what)
		}
	}
	dir, _ := checkout(t)
	move(dir, "web")
	link(filepath.Join(outside, "web"), dir, "web")
	refused("an absolute link to a folder outside", dir)

	dir, _ = checkout(t)
	move(dir, "web")
	relative, err := filepath.Rel(dir, filepath.Join(outside, "web"))
	if err != nil {
		t.Fatal(err)
	}
	link(relative, dir, "web")
	refused("a relative link to a folder outside", dir)

	dir, _ = checkout(t)
	move(dir, filepath.Join("web", "index.html"))
	link(filepath.Join("..", "moved"), dir, filepath.Join("web", "index.html"))
	refused("an index.html from outside web", dir)

	// A link that stays in the checkout is fine.
	dir, _ = checkout(t)
	move(dir, "web")
	link("moved", dir, "web")
	site, err := openDevSite(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { site.Close() }) // Windows cannot delete a folder that is still open
	w := httptest.NewRecorder()
	serveAsset(w, site, "a.css")
	if w.Code != 200 || w.Body.String() != "one" {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestDevNeedsACheckout(t *testing.T) {
	if _, err := openDevSite(t.TempDir()); err == nil || err.Error() != "--dev needs the source code. Run it from the root of a Handestro checkout." {
		t.Fatal(err)
	}
	for args, want := range map[[2]string][]string{
		{"--dev", ""}: {""}, {"--dev", "--browser"}: {"--browser"}, {"--browser", "--dev"}: {"--browser"},
	} {
		if rest, dev := takeDev(args[:]); !dev || !slices.Equal(rest, want) {
			t.Fatal(args, rest, dev)
		}
	}
	if rest, dev := takeDev([]string{"--browser"}); dev || !slices.Equal(rest, []string{"--browser"}) {
		t.Fatal(rest, dev)
	}
}
