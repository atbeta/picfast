package skin

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
)

// GenerateBootTypeScript derives KitBoot TypeScript declarations from the Go
// Boot struct and boot_fields descriptions in contract/v1.json. Contract tests
// verify the checked-in generated file matches this output.
func GenerateBootTypeScript() (string, error) {
	var meta struct {
		BootFields map[string]string `json:"boot_fields"`
	}
	if err := json.Unmarshal(ContractV1JSON, &meta); err != nil {
		return "", err
	}

	t := reflect.TypeOf(Boot{})
	var b strings.Builder
	b.WriteString("// Code generated from internal/skin/boot.go. DO NOT EDIT.\n\n")
	b.WriteString("export interface KitBoot {\n")
	seen := map[string]bool{}
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		tag := strings.Split(f.Tag.Get("json"), ",")[0]
		if tag == "" || tag == "-" {
			continue
		}
		seen[tag] = true
		desc, ok := meta.BootFields[tag]
		if !ok {
			return "", fmt.Errorf("boot field %q missing from contract/v1.json boot_fields descriptions", tag)
		}
		b.WriteString("  /** " + strings.ReplaceAll(desc, "*/", "* /") + " */\n")
		typ := tsType(f.Type)
		if tag == "mode" {
			typ = "'light' | 'dark' | 'system'"
		}
		b.WriteString("  " + tag + "?: " + typ + "\n")
	}
	for tag := range meta.BootFields {
		if !seen[tag] {
			return "", fmt.Errorf("contract/v1.json boot_fields describes unknown boot field %q", tag)
		}
	}
	b.WriteString("}\n")
	return b.String(), nil
}

func tsType(rt reflect.Type) string {
	switch rt.Kind() {
	case reflect.String:
		return "string"
	case reflect.Bool:
		return "boolean"
	case reflect.Int, reflect.Int64, reflect.Int32:
		return "number"
	case reflect.Slice:
		if rt.Elem().Kind() == reflect.String {
			return "string[]"
		}
		if rt.Elem() == reflect.TypeOf(OAuthProvider{}) {
			return "Array<{ id: string; display_name: string }>"
		}
		if rt.Elem() == reflect.TypeOf(Link{}) {
			return "Array<{ label: string; url: string }>"
		}
	}
	if rt == reflect.TypeOf("") {
		return "string"
	}
	if rt.Kind() == reflect.Map {
		return "Record<string, unknown>"
	}
	return "unknown"
}
