package handler

import "testing"

func TestIsSVGMime(t *testing.T) {
	cases := map[string]bool{
		"image/svg+xml":                true,
		"image/svg+xml; charset=utf-8": true,
		"IMAGE/SVG+XML":                true,
		"image/png":                    false,
		"image/jpeg":                   false,
		"image/webp":                   false,
		"text/html":                    false,
		"":                             false,
	}
	for mimetype, want := range cases {
		if got := isSVGMime(mimetype); got != want {
			t.Errorf("isSVGMime(%q) = %v, want %v", mimetype, got, want)
		}
	}
}
