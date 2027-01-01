// Handestro 15.1.1. The local panel owns the camera. This process accepts only
// short-lived, authenticated gesture commands from the local panel.
package main

import (
	"compress/gzip"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math"
	"net"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed web
var assets embed.FS

type Event struct {
	Type  string  `json:"type"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Delta int     `json:"delta"`
}
type Monitor struct {
	Combined bool   `json:"combined,omitempty"`
	Primary  bool   `json:"primary,omitempty"`
	Name     string `json:"name"`
	Width    int    `json:"width"`
	Height   int    `json:"height"`
}
type driver interface {
	Monitors() []Monitor
	Apply(Event, int) error
	Release()
	Hotkey() string
}
type request struct {
	Session    uint64  `json:"session"`
	Op         string  `json:"op"`
	Rev        int     `json:"rev"`
	Seq        int64   `json:"seq"`
	Mode       string  `json:"mode"`
	Screen     int     `json:"screen"`
	Extras     bool    `json:"extras,omitempty"`
	Navigation bool    `json:"navigation,omitempty"`
	Ticket     int64   `json:"ticket"`
	Tracking   bool    `json:"tracking"`
	Events     []Event `json:"events"`
}
type state struct {
	ReasonCode string    `json:"reasonCode"`
	Session    uint64    `json:"session"`
	Mode       string    `json:"mode"`
	Reason     string    `json:"reason"`
	Rev        int       `json:"rev"`
	Ticket     int64     `json:"ticket"`
	Screens    []Monitor `json:"screens,omitempty"`
	Preview    bool      `json:"preview"`
}

const reloadGrace = 4 * time.Second

type hub struct {
	site          fs.FS
	detachedUntil time.Time
	sync.Mutex
	d                                                                           driver
	secret, host                                                                string
	started, lastContact, lastFrame, lastHand, lastSlide, lastClick, lastScroll time.Time
	lastZoom, lastWindow, lastNavigation                                        time.Time
	seq                                                                         int64
	s                                                                           state
	screen                                                                      int
	quitting, drag, extras, navigation                                          bool
}

func newHub(d driver, host string) *hub {
	var token [32]byte
	rand.Read(token[:])
	now := time.Now()
	return &hub{site: assets, d: d, host: host, secret: hex.EncodeToString(token[:]), started: now, lastContact: now, s: state{Mode: "off", Rev: 1, Screens: d.Monitors(), Preview: preview}}
}

// Wire codes are stable. The text is a Turkish fallback for local clients.
var stopReasons = map[string]string{
	"streamStopped":   "Kamera akışı durdu.",
	"handTimeout":     "Uzun süre el görülmedi.",
	"hotkey":          "F8 ile durduruldu.",
	"closed":          "Oturum kapandı.",
	"paused":          "Kontrol duraklatıldı.",
	"":                "",
	"stale":           "Gecikmiş veya uyumsuz komut.",
	"trackingLost":    "El takibi kesildi.",
	"navigationBatch": "Gezinme tek başına gönderilmeli.",
	"position":        "Konum geçersiz.",
	"slide":           "Sunum komutu geçersiz.",
	"navigation":      "Geçersiz veya kapalı gezinme komutu.",
	"extras":          "Ek hareketler etkin değil.",
	"zoom":            "Yakınlaştırma adımı geçersiz.",
	"unknown":         "Bilinmeyen komut.",
	"tray":            "Bildirim alanından durduruldu.",
	"driver":          "Girdi uygulanamadı.",
}

func (h *hub) pause(code string) {
	h.d.Release()
	h.drag = false
	h.extras = false
	h.navigation = false
	h.s.Rev++
	h.s.Mode = "off"
	h.s.ReasonCode, h.s.Reason = code, stopReasons[code]
}
func (h *hub) check(now time.Time) {
	if h.s.Mode == "off" {
		return
	}
	if now.Sub(h.lastFrame) > 650*time.Millisecond {
		h.pause("streamStopped")
		return
	}
	timeout := 5 * time.Second
	if h.s.Mode == "slides" {
		timeout = 45 * time.Second
	}
	if now.Sub(h.lastHand) > timeout {
		h.pause("handTimeout")
	}
}
func (h *hub) watch(now time.Time) bool {
	h.Lock()
	defer h.Unlock()
	switch h.d.Hotkey() {
	case "pause":
		h.pause("hotkey")
	case "quit":
		h.quitting = true
	}
	h.check(now)
	if h.s.Mode == "off" {
		h.d.Release()
	}
	idle := 20 * time.Second
	if h.seq == 0 {
		idle = 90 * time.Second
	}
	if h.quitting || (!h.detachedUntil.IsZero() && !now.Before(h.detachedUntil)) || now.Sub(h.lastContact) > idle {
		h.pause("closed")
		return true
	}
	return false
}
func unit(x float64) bool { return x >= 0 && x <= 1 && !math.IsNaN(x) }
func (h *hub) dispatch(q request, now time.Time) {
	h.check(now)
	if h.s.Mode == "off" {
		h.d.Release()
	}
	if h.quitting {
		return
	}
	if q.Op == "quit" {
		h.pause("closed")
		h.quitting = true
		return
	}
	if q.Op == "pause" {
		h.pause("paused")
		return
	}
	// A late pagehide from the previous page must never close a fresh session.
	if q.Op == "detach" {
		if q.Session == h.s.Session && h.detachedUntil.IsZero() {
			h.pause("paused")
			h.lastContact = now
			h.detachedUntil = now.Add(reloadGrace)
		}
		return
	}
	if q.Op == "hello" {
		h.detachedUntil = time.Time{}
		h.s.Session++
		h.pause("")
		h.seq = 0
		h.s.Screens = h.d.Monitors()
		h.lastContact = now
		return
	}
	if !h.detachedUntil.IsZero() || q.Rev != h.s.Rev || q.Seq <= h.seq {
		return
	}
	h.lastContact = now
	age := now.Sub(h.started).Milliseconds() - q.Ticket
	if q.Op == "poll" {
		return
	}
	// Polls may overtake one input in flight. Never discard a button-up for a poll.
	h.seq = q.Seq
	if q.Op == "arm" {
		if h.s.Mode != "off" || age < 0 || age > 1500 || q.Screen < 0 || q.Screen >= len(h.s.Screens) || (q.Mode != "desktop" && q.Mode != "slides") {
			return
		}
		h.s.Mode = q.Mode
		// Opt-in is bound to a single arm revision, never to a frame.
		h.extras = q.Mode == "desktop" && q.Extras
		h.navigation = q.Mode == "desktop" && q.Navigation
		h.screen = q.Screen
		h.s.Rev++
		h.s.ReasonCode, h.s.Reason = "", ""
		h.lastFrame = now
		h.lastHand = now
		return
	}
	if q.Op != "frame" || h.s.Mode == "off" {
		return
	}
	if age < 0 || age > 500 || len(q.Events) > 5 || q.Mode != h.s.Mode {
		h.pause("stale")
		return
	}
	h.lastFrame = now
	if !q.Tracking {
		// Invalidate the whole authorization, not just the drag. No later
		// frame from this revision can resume after the original hand left.
		h.pause("trackingLost")
		return
	}
	h.lastHand = now
	// Check the entire batch before applying even its first event. A release
	// must never turn a queued navigation into an accepted command.
	if len(q.Events) > 1 {
		for _, e := range q.Events {
			if e.Type == "forward" || e.Type == "back" {
				h.pause("navigationBatch")
				return
			}
		}
	}
	for _, e := range q.Events {
		if !unit(e.X) || !unit(e.Y) {
			h.pause("position")
			return
		}
		if h.s.Mode == "slides" {
			if e.Type != "next" && e.Type != "prev" {
				h.pause("slide")
				return
			}
			if now.Sub(h.lastSlide) < 450*time.Millisecond {
				continue
			}
			h.lastSlide = now
		} else {
			switch e.Type {
			case "move":
			case "down":
				if h.drag {
					continue
				}
			case "up":
				if !h.drag {
					continue
				}
			case "click", "right":
				if h.drag || now.Sub(h.lastClick) < 75*time.Millisecond {
					continue
				}
				h.lastClick = now
			case "wheel":
				if h.drag || e.Delta == 0 || e.Delta < -3 || e.Delta > 3 || now.Sub(h.lastScroll) < 35*time.Millisecond {
					continue
				}
				h.lastScroll = now
			case "forward", "back":
				if !h.navigation || e.Delta != 0 {
					h.pause("navigation")
					return
				}
				if h.drag || now.Sub(h.lastNavigation) < 450*time.Millisecond {
					continue
				}
				h.lastNavigation = now
			case "zoom", "taskview", "minimize", "maximize":
				if !h.extras {
					h.pause("extras")
					return
				}
				if h.drag {
					continue
				}
				if e.Type == "zoom" {
					if e.Delta != -1 && e.Delta != 1 {
						h.pause("zoom")
						return
					}
					if now.Sub(h.lastZoom) < 130*time.Millisecond {
						continue
					}
					h.lastZoom = now
				} else {
					if now.Sub(h.lastWindow) < 1100*time.Millisecond {
						continue
					}
					h.lastWindow = now
				}
			default:
				h.pause("unknown")
				return
			}
		}
		if err := h.d.Apply(e, h.screen); err != nil {
			h.pause("driver")
			h.s.Reason = err.Error()
			return
		}
		if e.Type == "down" {
			h.drag = true
		}
		if e.Type == "up" {
			h.drag = false
		}
	}
}
func (h *hub) serve(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
	w.Header().Set("Permissions-Policy", "microphone=(),camera=(self),geolocation=()")
	if r.Host != h.host {
		w.WriteHeader(403)
		return
	}
	if r.URL.Path == "/frame.html" {
		// The slide lives in an opaque sandbox. It never receives the session
		// token or a video frame. This exception applies only to the loader.
		w.Header().Set("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; frame-ancestors http://"+h.host+"; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
		w.Header().Set("Permissions-Policy", "microphone=(),camera=(),geolocation=(),display-capture=(),usb=()")
	}
	if h.deckRequest(w, r) {
		return
	}
	if r.URL.Path == "/api" {
		if r.Method != "POST" || r.Header.Get("Origin") != "http://"+h.host || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-ElPilot")), []byte(h.secret)) != 1 {
			w.WriteHeader(403)
			return
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		decoder.DisallowUnknownFields()
		var q request
		if decoder.Decode(&q) != nil || decoder.Decode(new(any)) != io.EOF {
			w.WriteHeader(400)
			return
		}
		h.Lock()
		now := time.Now()
		h.dispatch(q, now)
		s := h.s
		s.Ticket = now.Sub(h.started).Milliseconds()
		if q.Op != "hello" {
			s.Screens = nil
		}
		h.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(s)
		return
	}
	if r.Method != http.MethodGet && !(r.Method == http.MethodHead && path.Ext(r.URL.Path) == ".task") {
		w.WriteHeader(405)
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/")
	if name == "" {
		name = "index.html"
	}
	serveFile(w, h.site, name, r.Method == http.MethodHead)
}

// Only allow the original public URLs. A release build may store an asset
// as a single gzip member instead. Its storage suffix is never a route.
func serveAsset(w http.ResponseWriter, source fs.FS, name string) {
	serveFile(w, source, name, false)
}

func serveFile(w http.ResponseWriter, source fs.FS, name string, head bool) {
	typ := map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".wasm": "application/wasm", ".task": "application/octet-stream", ".svg": "image/svg+xml", ".webp": "image/webp", ".gz": "application/gzip", ".bcmap": "application/octet-stream", ".pfb": "application/octet-stream", ".icc": "application/octet-stream", ".ttf": "font/ttf", ".bin": "application/octet-stream"}[path.Ext(name)]
	if typ == "" || !fs.ValidPath(name) {
		w.WriteHeader(404)
		return
	}
	pathname := "web/" + name
	f, err := source.Open(pathname)
	packed := errors.Is(err, fs.ErrNotExist)
	if packed {
		f, err = source.Open(pathname + ".epz")
	}
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	var body io.Reader = f
	size := info.Size()
	if packed {
		reader, err := gzip.NewReader(f)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		defer reader.Close()
		reader.Multistream(false)
		body = reader
		// Embedded files support ReaderAt. The build only packs files below
		// 4 GiB, so gzip ISIZE is the exact decoded length, even for WASM.
		var trailer [4]byte
		at, ok := f.(io.ReaderAt)
		if !ok || size < 18 {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		if _, err := at.ReadAt(trailer[:], size-4); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		size = int64(binary.LittleEndian.Uint32(trailer[:]))
	}
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	if head {
		return
	}
	if _, err = io.Copy(w, body); err != nil {
		// No second response can be sent after a partial stream.
		panic(http.ErrAbortHandler)
	}
}

// The tray has no authority to enable input or send a key.
func (h *hub) panelCommand(cmd string) {
	h.Lock()
	defer h.Unlock()
	if h.quitting {
		return
	}
	switch cmd {
	case "pause":
		h.pause("tray")
	case "quit":
		h.quitting = true
		h.pause("closed")
	}
}
func run() error {
	var site fs.FS = assets
	args, dev := takeDev(os.Args[1:])
	if dev {
		web, err := openDevSite(".")
		if err != nil {
			return err
		}
		defer web.Close()
		site = web
		os.Args = append(os.Args[:1], args...)
	}
	d := new(native)
	if err := d.Init(); err != nil {
		return err
	}

	ln, err := net.Listen("tcp4", "127.0.0.1:5187")
	if err != nil {
		return errors.New("Handestro may already be running. Close the previous instance and try again.")
	}
	defer ln.Close()
	h := newHub(d, ln.Addr().String())
	h.site = site
	defer func() { h.Lock(); h.quitting = true; d.Release(); h.Unlock() }()
	if len(h.s.Screens) == 0 {
		return errors.New("No screen detected.")
	}
	srv := &http.Server{Handler: http.HandlerFunc(h.serve), ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 12 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	done := make(chan error, 1)
	go func() { done <- srv.Serve(ln) }()
	defer srv.Close()
	if err := launch("http://"+h.host+"/#"+h.secret, h); err != nil {
		return err
	}
	tick := time.NewTicker(18 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case now := <-tick.C:
			if h.watch(now) {
				return nil
			}
		case err := <-done:
			return fmt.Errorf("Yerel bağlantı kapandı. %w", err)
		}
	}
}
func main() {
	if err := run(); err != nil {
		alert(err.Error())
	}
}

// Allow small positioning differences but yield to a manual override.
func pointerTaken(dx, dy int) bool { return dx*dx+dy*dy > 24*24 }
