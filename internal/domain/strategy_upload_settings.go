package domain

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
)

// StrategyUploadSettings overrides group upload behaviour for one storage
// strategy. The zero value inherits everything; existing rows hold '{}'.
type StrategyUploadSettings struct {
	PathNamingRule    string `json:"path_naming_rule,omitempty"`
	FileNamingRule    string `json:"file_naming_rule,omitempty"`
	DisableThumbnails bool   `json:"disable_thumbnails,omitempty"`
}

// ParseStrategyUploadSettings is a tolerant read path. Empty / null / {}
// input yields the zero value; invalid JSON yields the zero value plus a
// warning. It never fails: an upload must not break because of this blob.
func ParseStrategyUploadSettings(raw json.RawMessage) StrategyUploadSettings {
	var s StrategyUploadSettings
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" || trimmed == "{}" {
		return s
	}
	if err := json.Unmarshal(raw, &s); err != nil {
		slog.Warn("invalid strategy upload_settings, inheriting group rules", "error", err)
		return StrategyUploadSettings{}
	}
	return s
}

// Validate checks admin input for a strategy upload override. Naming rules
// are only expanded via string replace, but a ".." segment would escape the
// local storage root, and a leading slash or backslash breaks path joining.
func (s StrategyUploadSettings) Validate() error {
	for _, rule := range []string{s.PathNamingRule, s.FileNamingRule} {
		if len(rule) > 255 {
			return fmt.Errorf("naming rules must be at most 255 characters")
		}
		if strings.HasPrefix(rule, "/") {
			return fmt.Errorf("naming rules must not start with /")
		}
		if strings.Contains(rule, "\\") {
			return fmt.Errorf("naming rules must not contain backslashes")
		}
		for _, r := range rule {
			if r < 0x20 || r == 0x7f {
				return fmt.Errorf("naming rules must not contain control characters")
			}
		}
		for _, seg := range strings.Split(rule, "/") {
			if seg == ".." {
				return fmt.Errorf("naming rules must not contain .. path segments")
			}
		}
	}
	return nil
}
