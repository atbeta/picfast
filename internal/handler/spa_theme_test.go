package handler

import "testing"

func TestAccentForeground(t *testing.T) {
	cases := map[string]string{
		"#123abc": "#ffffff",
		"#f72585": "#000000",
		"#fff":    "#000000",
		"#000":    "#ffffff",
		"invalid": "#000000",
	}
	for color, want := range cases {
		if got := accentForeground(color); got != want {
			t.Errorf("accentForeground(%q) = %q, want %q", color, got, want)
		}
	}
}
