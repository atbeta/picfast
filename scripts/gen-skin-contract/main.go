package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"github.com/atbeta/picfast/internal/skin"
)

func main() {
	out := flag.String("out", filepath.Join("web", "skins", "default", "kit-boot.generated.ts"), "output TS file")
	check := flag.Bool("check", false, "fail instead of writing if file is stale")
	flag.Parse()

	content, err := skin.GenerateBootTypeScript()
	if err != nil {
		fmt.Fprintln(os.Stderr, "generate skin boot TS:", err)
		os.Exit(1)
	}
	if *check {
		raw, err := os.ReadFile(*out)
		if err != nil || string(raw) != content {
			fmt.Fprintf(os.Stderr, "%s is stale; run `go run ./scripts/gen-skin-contract`\n", *out)
			os.Exit(1)
		}
		return
	}
	if err := os.MkdirAll(filepath.Dir(*out), 0o755); err != nil {
		fmt.Fprintln(os.Stderr, "mkdir:", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*out, []byte(content), 0o644); err != nil {
		fmt.Fprintln(os.Stderr, "write:", err)
		os.Exit(1)
	}
}
