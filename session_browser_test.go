package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"sync"
	"testing"
	"time"
)

// Run only when the browser test dependencies have been explicitly installed.
// Use the embedded site with a real loopback session and the recording driver.
func TestBrowserSession(t *testing.T) {
	if os.Getenv("HANDESTRO_BROWSER_TEST") != "1" {
		t.Skip("Set HANDESTRO_BROWSER_TEST=1 to run Chromium")
	}
	server := httptest.NewUnstartedServer(nil)
	d := &recorder{}
	h := newHub(d, server.Listener.Addr().String())
	server.Config.Handler = http.HandlerFunc(h.serve)
	server.Start()
	defer server.Close()
	cmd := exec.Command("python", "tests/session_smoke.py")
	cmd.Stdin = strings.NewReader(server.URL + "/#" + h.secret)
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	done := make(chan error, 1)
	go func() { done <- cmd.Run() }()
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-tick.C:
			if h.watch(time.Now()) {
				tick.Stop()
				h.Lock()
				quitting := h.quitting
				h.Unlock()
				if !quitting {
					t.Error("unexpected session expiry")
					server.Close()
				}
			}
		case err := <-done:
			t.Log(strings.ReplaceAll(out.String(), h.secret, "[redacted]"))
			if err != nil {
				t.Fatal(err)
			}
			h.Lock()
			defer h.Unlock()
			if !h.quitting || len(d.log) != 0 || h.s.Mode != "off" {
				t.Fatal("expected explicit exit without desktop input")
			}
			return
		}
	}
}

// Closing the window without Exit must end the session through the browser's
// last request. The idle timeout (20 seconds, or 90 before the first input) is
// only for a browser that crashed.
func TestBrowserClose(t *testing.T) {
	if os.Getenv("HANDESTRO_BROWSER_TEST") != "1" {
		t.Skip("Set HANDESTRO_BROWSER_TEST=1 to run Chromium")
	}
	// A slow runner may need this long to notice the end, on top of reloadGrace.
	// The total stays well below the idle timeout, so that cannot be the reason.
	const slack = 6 * time.Second
	server := httptest.NewUnstartedServer(nil)
	d := &recorder{}
	h := newHub(d, server.Listener.Addr().String())
	var mu sync.Mutex
	ops := map[string]int{}
	var closed time.Time // when the second page said goodbye
	server.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" {
			body, _ := io.ReadAll(r.Body)
			r.Body = io.NopCloser(bytes.NewReader(body))
			var q request
			if json.Unmarshal(body, &q) == nil {
				mu.Lock()
				ops[q.Op]++
				if q.Op == "detach" && q.Session == 2 {
					closed = time.Now()
				}
				mu.Unlock()
			}
		}
		h.serve(w, r)
	})
	server.Start()
	defer server.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "python", "tests/close_smoke.py")
	stdin, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	io.WriteString(stdin, server.URL+"/#"+h.secret+"\n")

	var ended time.Time
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for ended.IsZero() {
		select {
		case <-tick.C:
			if h.watch(time.Now()) {
				ended = time.Now()
			}
			h.Lock()
			mode := h.s.Mode
			h.Unlock()
			if mode != "off" {
				t.Errorf("input mode is %q", mode)
			}
		case err := <-done:
			mu.Lock()
			defer mu.Unlock()
			t.Fatalf("the session did not end (%v, close request received: %t)\n%s", err, !closed.IsZero(), strings.ReplaceAll(out.String(), h.secret, "[redacted]"))
		}
	}
	stdin.Close()
	err = <-done
	t.Log(strings.ReplaceAll(out.String(), h.secret, "[redacted]"))
	if err != nil {
		t.Fatal(err)
	}

	mu.Lock()
	defer mu.Unlock()
	h.Lock()
	defer h.Unlock()
	if closed.IsZero() {
		t.Fatal("the close request never reached the server")
	}
	if took := ended.Sub(closed); took < reloadGrace || took > reloadGrace+slack {
		t.Fatalf("session ended %v after the close request, want %v to %v", took, reloadGrace, reloadGrace+slack)
	}
	if ops["hello"] != 2 || ops["arm"] != 0 || ops["quit"] != 0 || h.quitting {
		t.Fatalf("expected one reload and no arm or Exit, got %v", ops)
	}
	if len(d.log) != 0 || h.s.Mode != "off" || h.s.Session != 2 || h.s.ReasonCode != "closed" {
		t.Fatalf("expected a closed session without desktop input, got %+v", h.s)
	}
}
