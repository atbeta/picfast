package skin

import (
	"encoding/json"
	"testing"
)

func testSettingSchemas() []SettingSchema {
	min, max := 1.0, 5.0
	return []SettingSchema{
		{Key: "title", Label: "Title", Type: "text", Default: "Hello"},
		{Key: "enabled", Label: "Enabled", Type: "boolean", Default: true},
		{Key: "count", Label: "Count", Type: "number", Default: 3, Min: &min, Max: &max},
		{Key: "layout", Label: "Layout", Type: "select", Default: "grid", Options: []SettingOption{{Value: "grid", Label: "Grid"}, {Value: "list", Label: "List"}}},
		{Key: "color", Label: "Color", Type: "color", Default: "#112233"},
	}
}

func TestSettingsValidateAndResolve(t *testing.T) {
	schemas := testSettingSchemas()
	if err := ValidateSettingSchemas(schemas); err != nil {
		t.Fatalf("ValidateSettingSchemas: %v", err)
	}
	values, err := ValidateSettings(schemas, json.RawMessage(`{"title":"Custom","count":4,"layout":"list"}`))
	if err != nil {
		t.Fatalf("ValidateSettings: %v", err)
	}
	resolved := ResolveSettings(schemas, values)
	if resolved["title"] != "Custom" || resolved["enabled"] != true || resolved["count"] != 4.0 || resolved["layout"] != "list" || resolved["color"] != "#112233" {
		t.Fatalf("unexpected resolved settings: %#v", resolved)
	}
}

func TestSettingsRejectUnknownAndInvalidValues(t *testing.T) {
	schemas := testSettingSchemas()
	for _, raw := range []string{
		`{"unknown":true}`,
		`{"count":99}`,
		`{"layout":"invalid"}`,
		`{"color":"red"}`,
		`{"enabled":"yes"}`,
	} {
		if _, err := ValidateSettings(schemas, json.RawMessage(raw)); err == nil {
			t.Fatalf("expected %s to fail", raw)
		}
	}
}

func TestSettingSchemaRejectsDuplicateKeys(t *testing.T) {
	schemas := []SettingSchema{{Key: "same", Label: "One", Type: "text"}, {Key: "same", Label: "Two", Type: "text"}}
	if err := ValidateSettingSchemas(schemas); err == nil {
		t.Fatal("expected duplicate keys to fail")
	}
}
