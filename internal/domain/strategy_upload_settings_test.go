package domain

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestParseStrategyUploadSettings(t *testing.T) {
	tests := []struct {
		name string
		raw  string
		want StrategyUploadSettings
	}{
		{name: "empty", raw: "", want: StrategyUploadSettings{}},
		{name: "null", raw: "null", want: StrategyUploadSettings{}},
		{name: "empty object", raw: "{}", want: StrategyUploadSettings{}},
		{name: "garbage", raw: "{not json", want: StrategyUploadSettings{}},
		{name: "valid full", raw: `{"path_naming_rule":"custom/{uid}","file_naming_rule":"{md5}","disable_thumbnails":true}`, want: StrategyUploadSettings{PathNamingRule: "custom/{uid}", FileNamingRule: "{md5}", DisableThumbnails: true}},
		{name: "valid partial", raw: `{"path_naming_rule":"a/b"}`, want: StrategyUploadSettings{PathNamingRule: "a/b"}},
		{name: "unknown keys tolerated on read", raw: `{"future_key":1}`, want: StrategyUploadSettings{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ParseStrategyUploadSettings(json.RawMessage(tt.raw)); got != tt.want {
				t.Errorf("Parse(%s) = %+v, want %+v", tt.raw, got, tt.want)
			}
		})
	}
}

func TestStrategyUploadSettingsValidate(t *testing.T) {
	tests := []struct {
		name    string
		s       StrategyUploadSettings
		wantErr bool
	}{
		{name: "zero ok", s: StrategyUploadSettings{}},
		{name: "normal rules", s: StrategyUploadSettings{PathNamingRule: "{Y}/{m}", FileNamingRule: "{uniqid}"}},
		{name: "unknown placeholders literal", s: StrategyUploadSettings{PathNamingRule: "photos/{future}", FileNamingRule: "x"}},
		{name: "leading slash rejected", s: StrategyUploadSettings{PathNamingRule: "/abs"}, wantErr: true},
		{name: "leading slash file rule rejected", s: StrategyUploadSettings{FileNamingRule: "/abs"}, wantErr: true},
		{name: "dotdot segment rejected", s: StrategyUploadSettings{PathNamingRule: "../x"}, wantErr: true},
		{name: "dotdot in middle rejected", s: StrategyUploadSettings{PathNamingRule: "a/../../b"}, wantErr: true},
		{name: "dotdot alone in file rule rejected", s: StrategyUploadSettings{FileNamingRule: ".."}, wantErr: true},
		{name: "dots inside name ok", s: StrategyUploadSettings{FileNamingRule: "..x"}, wantErr: false},
		{name: "backslash rejected", s: StrategyUploadSettings{PathNamingRule: `a\b`}, wantErr: true},
		{name: "control char rejected", s: StrategyUploadSettings{FileNamingRule: "a\x01b"}, wantErr: true},
		{name: "del rejected", s: StrategyUploadSettings{FileNamingRule: "a\x7fb"}, wantErr: true},
		{name: "too long rejected", s: StrategyUploadSettings{PathNamingRule: strings.Repeat("a", 256)}, wantErr: true},
		{name: "255 ok", s: StrategyUploadSettings{PathNamingRule: strings.Repeat("a", 255)}, wantErr: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.s.Validate(); (err != nil) != tt.wantErr {
				t.Errorf("Validate() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}
