package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"slices"
	"strings"
)

// The checkout's web folder in place of the embedded copy. The Root refuses
// names and symbolic links that lead out of the folder.
type devSite struct{ *os.Root }

func (d *devSite) Open(name string) (fs.File, error) {
	inside, ok := strings.CutPrefix(name, "web/")
	if !ok {
		return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
	}
	return d.FS().Open(inside)
}

// The checkout is a Root too, so web itself cannot be a link that leads out of it.
func openDevSite(checkout string) (*devSite, error) {
	missing := errors.New("--dev needs the source code. Run it from the root of a Handestro checkout.")
	base, err := os.OpenRoot(checkout)
	if err != nil {
		return nil, err
	}
	defer base.Close()
	for _, name := range []string{"go.mod", "main.go"} {
		if !hasFile(base, name) {
			return nil, missing
		}
	}
	web, err := base.OpenRoot("web")
	if errors.Is(err, fs.ErrNotExist) {
		return nil, missing
	} else if err != nil {
		return nil, fmt.Errorf("--dev cannot use the web folder: %w", err)
	}
	if !hasFile(web, "index.html") {
		web.Close()
		return nil, missing
	}
	return &devSite{web}, nil
}

func hasFile(root *os.Root, name string) bool {
	info, err := root.Stat(name)
	return err == nil && info.Mode().IsRegular()
}

// Takes --dev out of the arguments, so the launch options stay as they are.
func takeDev(args []string) ([]string, bool) {
	rest := slices.DeleteFunc(slices.Clone(args), func(arg string) bool { return arg == "--dev" })
	return rest, len(rest) < len(args)
}
