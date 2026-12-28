package skin

import (
	"bytes"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestManifestSchemaMatchesStructAndEnums(t *testing.T) {
	var schema struct {
		AdditionalProperties *bool                     `json:"additionalProperties"`
		Required             []string                  `json:"required"`
		Properties           map[string]map[string]any `json:"properties"`
	}
	if err := json.Unmarshal(ManifestSchemaJSON, &schema); err != nil {
		t.Fatalf("skin.schema.json invalid JSON: %v", err)
	}
	if schema.AdditionalProperties == nil || *schema.AdditionalProperties {
		t.Fatal("skin.schema.json must set additionalProperties: false to catch field typos")
	}
	wantRequired := []string{"id", "routes"}
	if !reflect.DeepEqual(schema.Required, wantRequired) {
		t.Fatalf("schema required = %v, want %v", schema.Required, wantRequired)
	}

	mt := reflect.TypeOf(Manifest{})
	expectedProps := map[string]bool{}
	for i := 0; i < mt.NumField(); i++ {
		tag := strings.Split(mt.Field(i).Tag.Get("yaml"), ",")[0]
		if tag != "" && tag != "-" {
			expectedProps[tag] = true
		}
	}
	if len(schema.Properties) != len(expectedProps) {
		t.Fatalf("schema properties count = %d, want %d", len(schema.Properties), len(expectedProps))
	}
	for tag := range expectedProps {
		if _, ok := schema.Properties[tag]; !ok {
			t.Errorf("schema missing property %q from Manifest", tag)
		}
	}

	routesEnum, _ := schema.Properties["routes"]["items"].(map[string]any)["enum"].([]any)
	if len(routesEnum) != len(RouteList) {
		t.Fatalf("schema route enum = %v, want %v", routesEnum, RouteList)
	}
	for i, r := range RouteList {
		if routesEnum[i] != r {
			t.Fatalf("schema route enum[%d] = %v, want %q", i, routesEnum[i], r)
		}
	}

	capsEnum, _ := schema.Properties["capabilities"]["items"].(map[string]any)["enum"].([]any)
	if len(capsEnum) != len(CapabilityList) {
		t.Fatalf("schema capability enum = %v, want %v", capsEnum, CapabilityList)
	}
	for i, c := range CapabilityList {
		if capsEnum[i] != c {
			t.Fatalf("schema capability enum[%d] = %v, want %q", i, capsEnum[i], c)
		}
	}
}

func TestContractV1AndGeneratedTypesFresh(t *testing.T) {
	var c struct {
		SkinAPI    int               `json:"skin_api"`
		BootFields map[string]string `json:"boot_fields"`
		KitMethods []struct {
			Name string `json:"name"`
		} `json:"kit_methods"`
	}
	if err := json.Unmarshal(ContractV1JSON, &c); err != nil {
		t.Fatalf("contract/v1.json invalid: %v", err)
	}
	if c.SkinAPI != CurrentAPIVersion {
		t.Fatalf("contract skin_api = %d, want CurrentAPIVersion %d", c.SkinAPI, CurrentAPIVersion)
	}
	kitSrc := string(KitV1JS)
	for _, m := range c.KitMethods {
		leaf := m.Name
		if idx := strings.LastIndex(m.Name, "."); idx >= 0 {
			leaf = m.Name[idx+1:]
		}
		if !strings.Contains(kitSrc, leaf+":") && !strings.Contains(kitSrc, "function "+leaf+"(") {
			t.Errorf("kit/v1.js does not define contract method %q", m.Name)
		}
	}

	wantTS, err := GenerateBootTypeScript()
	if err != nil {
		t.Fatalf("GenerateBootTypeScript: %v", err)
	}
	tsPath := filepath.Join("..", "..", "web", "skins", "default", "kit-boot.generated.ts")
	gotTS, err := os.ReadFile(tsPath)
	if err != nil {
		t.Fatalf("read generated TS %s: %v (run `go run ./scripts/gen-skin-contract`)", tsPath, err)
	}
	if string(gotTS) != wantTS {
		t.Fatalf("%s is stale relative to internal/skin/boot.go; run `go run ./scripts/gen-skin-contract`", tsPath)
	}
}

func TestAuditStarterAndOfficialSkins(t *testing.T) {
	r := AuditDir("starter")
	if !r.OK {
		t.Fatalf("starter template failed audit: %+v", r.Findings)
	}
	for _, id := range []string{"pop", "muse", "lumen", "tint", "editorial", "pixel", "bureau", "mono"} {
		dir := filepath.Join("..", "..", "web", "official-skins", id)
		r := AuditDir(dir)
		if !r.OK {
			t.Fatalf("official skin %s failed audit: %+v", id, r.Findings)
		}
		m, err := LoadDir(dir)
		if err != nil {
			t.Fatalf("LoadDir %s: %v", id, err)
		}
		if len(m.Capabilities) == 0 {
			t.Errorf("official skin %s should declare capabilities", id)
		}
	}
}

func TestManifestRejectsUnknownFieldsAndBadValues(t *testing.T) {
	dir := t.TempDir()
	write := func(name, content string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("index.html", "<!doctype html><html><head></head><body></body></html>")

	write("skin.yaml", "id: typo-skin\nroute: [home]\n")
	if _, err := LoadDir(dir); err == nil || !strings.Contains(err.Error(), "route") {
		t.Fatalf("expected unknown field error for 'route' typo, got %v", err)
	}

	write("skin.yaml", "id: bad-route\nroutes: [explore]\n")
	if _, err := LoadDir(dir); err == nil || !strings.Contains(err.Error(), "home") {
		t.Fatalf("expected route hint listing allowed values, got %v", err)
	}

	write("skin.yaml", "id: missing-preview\npreview: preview.jpg\nroutes: [home]\n")
	if _, err := LoadDir(dir); err == nil || !strings.Contains(err.Error(), "preview") {
		t.Fatalf("expected missing preview file error, got %v", err)
	}

	write("skin.yaml", "id: bad-cap\ncapabilities: [read-everything]\nroutes: [home]\n")
	if _, err := LoadDir(dir); err == nil || !strings.Contains(err.Error(), "capabilities") {
		t.Fatalf("expected unknown capability error, got %v", err)
	}
}

func TestAuditCatchesRuntimeFootgunsAndIgnoresComments(t *testing.T) {
	dir := t.TempDir()
	mustWrite := func(name, content string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	mustWrite("skin.yaml", "id: lint-demo\nversion: 1.0.0\nroutes: [home]\n")
	mustWrite("index.html", `<!doctype html>
<html><head>
<!-- a comment mentioning <base href="/"> should not trigger -->
<base href="https://evil.example/">
<script src="https://cdn.jsdelivr.net/npm/vue@3/dist/vue.global.js"></script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
<script src="/_skin-kit/v1.js"></script>
<link rel="stylesheet" href="style.css">
</head>
<body onclick="alert(1)">
<img src="/assets/logo.png">
<a href="./gallery">Gallery</a>
</body></html>`)
	mustWrite("style.css", `@font-face { font-family: X; src: url(https://fonts.gstatic.com/s/x.woff2); }`)
	mustWrite("app.js", `fetch("https://api.external.com/data");`)

	r := AuditDir(dir)
	if r.OK {
		t.Fatal("expected audit to fail on CSP/base/assets violations")
	}
	gotRules := map[string]Severity{}
	for _, f := range r.Findings {
		gotRules[f.Rule] = f.Severity
	}
	wantErrors := []string{
		"csp-external-script", "csp-external-stylesheet", "custom-base-tag",
		"csp-inline-handler", "root-assets-path", "csp-external-font",
	}
	for _, rule := range wantErrors {
		if gotRules[rule] != SeverityError {
			t.Errorf("expected error rule %q, got findings: %+v", rule, r.Findings)
		}
	}
	if gotRules["duplicate-kit-script"] != SeverityWarning || gotRules["relative-page-link"] != SeverityWarning || gotRules["external-api-call"] != SeverityWarning {
		t.Errorf("expected warnings for kit/relative-link/external-fetch, got %+v", gotRules)
	}
	for _, f := range r.Findings {
		if f.Rule == "custom-base-tag" && f.File == "index.html" && f.Line < 4 {
			t.Errorf("HTML comment triggered custom-base-tag: %+v", f)
		}
	}

	// Also verify the Node zero-dependency tool agrees on pass/fail and flags errors.
	nodeBin, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not installed; skipping skin-tool.mjs parity check")
	}
	out, _ := exec.Command(nodeBin, filepath.Join("..", "..", "scripts", "skin-tool.mjs"), "validate", dir, "--json").Output()
	// Exit code 1 makes .Output() return error with stdout intact.
	if len(out) == 0 {
		cmd := exec.Command(nodeBin, filepath.Join("..", "..", "scripts", "skin-tool.mjs"), "validate", dir, "--json")
		out, _ = cmd.CombinedOutput()
	}
	var nodeRep struct {
		OK       bool `json:"ok"`
		Findings []struct {
			Severity string `json:"severity"`
		} `json:"findings"`
	}
	if err := json.Unmarshal(out, &nodeRep); err != nil {
		t.Fatalf("skin-tool.mjs did not output JSON report: %v; raw: %s", err, out)
	}
	if nodeRep.OK {
		t.Fatal("skin-tool.mjs marked broken skin as OK")
	}
}

func TestStarterPackAndInstallRoundtrip(t *testing.T) {
	work := t.TempDir()
	src := filepath.Join(work, "src")
	if err := ExtractStarter(src, "roundtrip-skin"); err != nil {
		t.Fatalf("ExtractStarter: %v", err)
	}
	if err := os.WriteFile(filepath.Join(src, ".DS_Store"), []byte("junk"), 0o644); err != nil {
		t.Fatal(err)
	}

	zipPath := filepath.Join(work, "skin.zip")
	var buf bytes.Buffer
	if err := PackDir(src, &buf); err != nil {
		t.Fatalf("PackDir: %v", err)
	}
	if err := os.WriteFile(zipPath, buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}

	skinsDir := filepath.Join(work, "installed")
	m, err := InstallZip(zipPath, skinsDir)
	if err != nil {
		t.Fatalf("InstallZip on packed starter failed: %v", err)
	}
	if m.ID != "roundtrip-skin" || len(m.Routes) != 6 {
		t.Fatalf("unexpected installed manifest: %+v", m)
	}
	if _, err := os.Stat(filepath.Join(skinsDir, "roundtrip-skin", ".DS_Store")); !os.IsNotExist(err) {
		t.Fatal("PackDir must strip dotfiles like .DS_Store")
	}
}

func TestNodeSkinToolAndKitBehavior(t *testing.T) {
	nodeBin, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not installed; skipping Node-based kit tests")
	}
	t.Run("kit_behavior", func(t *testing.T) {
		out, err := exec.Command(nodeBin, "kit_test.mjs").CombinedOutput()
		if err != nil {
			t.Fatalf("kit_test.mjs failed: %v\n%s", err, out)
		}
	})
	t.Run("skin_tool_validates_starter_and_node_pack_installs", func(t *testing.T) {
		tool := filepath.Join("..", "..", "scripts", "skin-tool.mjs")
		if out, err := exec.Command(nodeBin, tool, "validate", "starter").CombinedOutput(); err != nil {
			t.Fatalf("skin-tool validate starter failed: %v\n%s", err, out)
		}
		work := t.TempDir()
		zipPath := filepath.Join(work, "node-skin.zip")
		if out, err := exec.Command(nodeBin, tool, "pack", "starter", "-o", zipPath).CombinedOutput(); err != nil {
			t.Fatalf("skin-tool pack failed: %v\n%s", err, out)
		}
		m, err := InstallZip(zipPath, filepath.Join(work, "skins"))
		if err != nil {
			t.Fatalf("server InstallZip rejected node-packed skin: %v", err)
		}
		if m.ID != "my-skin" {
			t.Fatalf("unexpected installed id %s", m.ID)
		}
	})
}
