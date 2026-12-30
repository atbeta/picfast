package handler

import "testing"

func TestSkinPackageVersionStatus(t *testing.T) {
	for _, tc := range []struct {
		available, installed string
		update, newer        bool
	}{
		{"1.0.1", "1.0.2", false, true},
		{"1.10.0", "1.9.0", true, false},
		{"v1.0.2", "1.0.2", false, false},
		{"1.0.2-rc.1", "1.0.2", false, true},
		{"1.0.2", "1.0.2+custom", false, false},
		{"custom", "legacy", true, false},
	} {
		item := make(map[string]any)
		setInstalledVersion(item, tc.available, tc.installed)
		if item["update_available"] != tc.update || item["installed_newer"] != tc.newer {
			t.Errorf("available %s, installed %s: %+v", tc.available, tc.installed, item)
		}
	}
}
