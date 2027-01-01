package skin

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

type SettingOption struct {
	Value string `yaml:"value" json:"value"`
	Label string `yaml:"label" json:"label"`
}

type SettingSchema struct {
	Key         string          `yaml:"key" json:"key"`
	Label       string          `yaml:"label" json:"label"`
	Description string          `yaml:"description" json:"description"`
	Type        string          `yaml:"type" json:"type"`
	Default     any             `yaml:"default" json:"default"`
	Options     []SettingOption `yaml:"options" json:"options"`
	Required    bool            `yaml:"required" json:"required"`
	Placeholder string          `yaml:"placeholder" json:"placeholder"`
	Min         *float64        `yaml:"min" json:"min"`
	Max         *float64        `yaml:"max" json:"max"`
}

var settingKeyPattern = regexp.MustCompile(`^[a-z][a-z0-9_]{0,63}$`)
var settingColorPattern = regexp.MustCompile(`^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`)

func ValidateSettingSchemas(settings []SettingSchema) error {
	if len(settings) > 20 {
		return fmt.Errorf("settings has too many fields")
	}
	seen := map[string]bool{}
	for _, setting := range settings {
		if !settingKeyPattern.MatchString(setting.Key) || seen[setting.Key] {
			return fmt.Errorf("invalid or duplicate setting key %q", setting.Key)
		}
		seen[setting.Key] = true
		if strings.TrimSpace(setting.Label) == "" || len(setting.Label) > 80 || len(setting.Description) > 300 || len(setting.Placeholder) > 120 {
			return fmt.Errorf("setting %q has invalid labels", setting.Key)
		}
		switch setting.Type {
		case "text", "textarea", "boolean", "color", "select", "number":
		default:
			return fmt.Errorf("setting %q has unsupported type %q", setting.Key, setting.Type)
		}
		if setting.Default != nil {
			if err := validateSettingValue(setting, setting.Default); err != nil {
				return fmt.Errorf("setting %q default: %w", setting.Key, err)
			}
		}
		if setting.Type == "select" {
			if len(setting.Options) == 0 || len(setting.Options) > 20 {
				return fmt.Errorf("setting %q select options are missing or too many", setting.Key)
			}
			values := map[string]bool{}
			for _, option := range setting.Options {
				if option.Value == "" || option.Label == "" || values[option.Value] {
					return fmt.Errorf("setting %q has invalid select options", setting.Key)
				}
				values[option.Value] = true
			}
		}
		if setting.Min != nil && setting.Max != nil && *setting.Min > *setting.Max {
			return fmt.Errorf("setting %q min is greater than max", setting.Key)
		}
	}
	return nil
}

func ValidateSettings(settings []SettingSchema, raw json.RawMessage) (map[string]any, error) {
	values := map[string]any{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &values); err != nil {
			return nil, fmt.Errorf("settings must be an object")
		}
	}
	known := map[string]SettingSchema{}
	for _, setting := range settings {
		known[setting.Key] = setting
	}
	for key := range values {
		if _, ok := known[key]; !ok {
			return nil, fmt.Errorf("unknown setting %q", key)
		}
	}
	for key, value := range values {
		setting := known[key]
		if err := validateSettingValue(setting, value); err != nil {
			return nil, fmt.Errorf("setting %q: %w", key, err)
		}
	}
	for _, setting := range settings {
		if setting.Required {
			value, ok := values[setting.Key]
			if !ok || value == nil || (fmt.Sprint(value) == "" && setting.Default == nil) {
				return nil, fmt.Errorf("setting %q is required", setting.Key)
			}
		}
	}
	return values, nil
}

func ResolveSettings(settings []SettingSchema, values map[string]any) map[string]any {
	out := map[string]any{}
	for _, setting := range settings {
		if setting.Default != nil {
			out[setting.Key] = setting.Default
		}
	}
	for key, value := range values {
		for _, setting := range settings {
			if setting.Key == key && validateSettingValue(setting, value) == nil {
				out[key] = value
				break
			}
		}
	}
	return out
}

func settingNumber(value any) (float64, bool) {
	switch number := value.(type) {
	case float64:
		return number, true
	case float32:
		return float64(number), true
	case int:
		return float64(number), true
	case int64:
		return float64(number), true
	default:
		return 0, false
	}
}

func validateSettingValue(setting SettingSchema, value any) error {
	switch setting.Type {
	case "text", "textarea":
		text, ok := value.(string)
		limit := 200
		if setting.Type == "textarea" {
			limit = 4000
		}
		if !ok || len(text) > limit || (setting.Required && strings.TrimSpace(text) == "") {
			return fmt.Errorf("expected text up to %d bytes", limit)
		}
	case "boolean":
		if _, ok := value.(bool); !ok {
			return fmt.Errorf("expected boolean")
		}
	case "color":
		text, ok := value.(string)
		if !ok || !settingColorPattern.MatchString(text) {
			return fmt.Errorf("expected hex color")
		}
	case "select":
		text, ok := value.(string)
		if !ok {
			return fmt.Errorf("expected option string")
		}
		for _, option := range setting.Options {
			if option.Value == text {
				return nil
			}
		}
		return fmt.Errorf("unknown option %q", text)
	case "number":
		number, ok := settingNumber(value)
		if !ok {
			return fmt.Errorf("expected number")
		}
		if setting.Min != nil && number < *setting.Min || setting.Max != nil && number > *setting.Max {
			return fmt.Errorf("number is outside the allowed range")
		}
	}
	return nil
}
