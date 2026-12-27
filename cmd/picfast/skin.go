package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/atbeta/picfast/internal/skin"
)

func runSkinCommand(args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 {
		printSkinUsage(stderr)
		return 2
	}
	switch args[0] {
	case "validate":
		return runSkinValidate(args[1:], stdout, stderr)
	case "pack":
		return runSkinPack(args[1:], stdout, stderr)
	case "init":
		return runSkinInit(args[1:], stdout, stderr)
	case "help", "-h", "--help":
		printSkinUsage(stdout)
		return 0
	default:
		_, _ = fmt.Fprintf(stderr, "unknown skin command: %s\n\n", args[0])
		printSkinUsage(stderr)
		return 2
	}
}

func printSkinUsage(w io.Writer) {
	_, _ = fmt.Fprintln(w, `Usage:
  picfast skin validate <dir> [--json]
  picfast skin pack <dir> [-o output.zip]
  picfast skin init <dir> [--id skin-id]

Commands:
  validate   Audit skin.yaml and source files (manifest, zip limits, CSP rules, asset paths)
  pack       Validate then write a deterministic zip archive with skin.yaml at zip root
  init       Scaffold the embedded starter template (all 6 routes via skin-kit) into a new directory`)
}

func writeSkinReport(w io.Writer, r *skin.AuditReport, asJSON bool) {
	if asJSON {
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		_ = enc.Encode(r)
		return
	}
	for _, f := range r.Findings {
		loc := ""
		if f.File != "" {
			loc = f.File
			if f.Line > 0 {
				loc = fmt.Sprintf("%s:%d", f.File, f.Line)
			}
			loc = " (" + loc + ")"
		}
		_, _ = fmt.Fprintf(w, "%-7s [%s]%s %s\n", strings.ToUpper(string(f.Severity)), f.Rule, loc, f.Message)
		if f.Hint != "" {
			_, _ = fmt.Fprintf(w, "        hint: %s\n", f.Hint)
		}
	}
	warns := len(r.Findings) - r.ErrorCount()
	if r.OK {
		_, _ = fmt.Fprintf(w, "OK: %s (%s), %d files, %d warning(s)\n", r.SkinID, r.Version, r.Files, warns)
	} else {
		_, _ = fmt.Fprintf(w, "FAIL: %s, %d files, %d error(s), %d warning(s)\n", r.SkinID, r.Files, r.ErrorCount(), warns)
	}
}

// splitFlags allows flags to appear before or after positional arguments.
func splitFlags(args []string, valueFlags map[string]bool) (flagArgs, posArgs []string) {
	for i := 0; i < len(args); i++ {
		a := args[i]
		if strings.HasPrefix(a, "-") && a != "-" {
			flagArgs = append(flagArgs, a)
			name := strings.SplitN(a, "=", 2)[0]
			if valueFlags[name] && !strings.Contains(a, "=") && i+1 < len(args) {
				i++
				flagArgs = append(flagArgs, args[i])
			}
		} else {
			posArgs = append(posArgs, a)
		}
	}
	return flagArgs, posArgs
}

func runSkinValidate(args []string, stdout, stderr io.Writer) int {
	flagArgs, posArgs := splitFlags(args, nil)
	fs := flag.NewFlagSet("skin validate", flag.ContinueOnError)
	fs.SetOutput(stderr)
	asJSON := fs.Bool("json", false, "output JSON report")
	if err := fs.Parse(flagArgs); err != nil {
		return 2
	}
	if len(posArgs) != 1 {
		_, _ = fmt.Fprintln(stderr, "usage: picfast skin validate <dir> [--json]")
		return 2
	}
	r := skin.AuditDir(posArgs[0])
	writeSkinReport(stdout, r, *asJSON)
	if !r.OK {
		return 1
	}
	return 0
}

func runSkinPack(args []string, stdout, stderr io.Writer) int {
	flagArgs, posArgs := splitFlags(args, map[string]bool{"-o": true, "--o": true})
	fs := flag.NewFlagSet("skin pack", flag.ContinueOnError)
	fs.SetOutput(stderr)
	out := fs.String("o", "", "output zip path")
	if err := fs.Parse(flagArgs); err != nil {
		return 2
	}
	if len(posArgs) != 1 {
		_, _ = fmt.Fprintln(stderr, "usage: picfast skin pack <dir> [-o output.zip]")
		return 2
	}
	dir := posArgs[0]
	r := skin.AuditDir(dir)
	if !r.OK {
		writeSkinReport(stderr, r, false)
		_, _ = fmt.Fprintln(stderr, "refusing to pack a skin with validation errors")
		return 1
	}
	target := *out
	if target == "" {
		target = r.SkinID + ".zip"
	}
	absTarget, err := filepath.Abs(target)
	if err != nil {
		_, _ = fmt.Fprintln(stderr, "resolve output path:", err)
		return 1
	}
	tmp, err := os.CreateTemp(filepath.Dir(absTarget), ".picfast-skin-pack-*.zip")
	if err != nil {
		_, _ = fmt.Fprintln(stderr, "create temp file:", err)
		return 1
	}
	tmpPath := tmp.Name()
	defer func() { _ = os.Remove(tmpPath) }()

	err = skin.PackDir(dir, tmp)
	closeErr := tmp.Close()
	if err != nil {
		_, _ = fmt.Fprintln(stderr, "pack failed:", err)
		return 1
	}
	if closeErr != nil {
		_, _ = fmt.Fprintln(stderr, "close failed:", closeErr)
		return 1
	}
	if err := os.Rename(tmpPath, absTarget); err != nil {
		_, _ = fmt.Fprintln(stderr, "write output:", err)
		return 1
	}
	info, _ := os.Stat(absTarget)
	var size int64
	if info != nil {
		size = info.Size()
	}
	_, _ = fmt.Fprintf(stdout, "Packed %s (%s) -> %s (%d bytes)\n", r.Name, r.SkinID, absTarget, size)
	return 0
}

func runSkinInit(args []string, stdout, stderr io.Writer) int {
	flagArgs, posArgs := splitFlags(args, map[string]bool{"--id": true})
	fs := flag.NewFlagSet("skin init", flag.ContinueOnError)
	fs.SetOutput(stderr)
	id := fs.String("id", "", "skin id (defaults to directory basename when valid)")
	if err := fs.Parse(flagArgs); err != nil {
		return 2
	}
	if len(posArgs) != 1 {
		_, _ = fmt.Fprintln(stderr, "usage: picfast skin init <dir> [--id skin-id]")
		return 2
	}
	dir := posArgs[0]
	chosen := *id
	if chosen == "" {
		base := strings.ToLower(filepath.Base(strings.TrimRight(dir, string(filepath.Separator))))
		if skin.IDPattern.MatchString(base) && base != skin.DefaultSkinID {
			chosen = base
		} else {
			chosen = "my-skin"
		}
	}
	if err := skin.ExtractStarter(dir, chosen); err != nil {
		_, _ = fmt.Fprintln(stderr, "init failed:", err)
		return 1
	}
	r := skin.AuditDir(dir)
	writeSkinReport(stdout, r, false)
	_, _ = fmt.Fprintf(stdout, "Next: edit %s to customize visuals and behavior, then run `picfast skin pack %s`.\n", dir, dir)
	return 0
}
