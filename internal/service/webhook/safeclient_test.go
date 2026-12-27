package webhook

import (
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestIsBlockedIP(t *testing.T) {
	cases := []struct {
		ip   string
		want bool
		why  string
	}{
		{"127.0.0.1", true, "loopback"},
		{"::1", true, "ipv6 loopback"},
		{"10.0.0.5", true, "rfc1918"},
		{"172.16.3.4", true, "rfc1918"},
		{"192.168.1.10", true, "rfc1918"},
		{"169.254.169.254", true, "cloud metadata endpoint is link-local"},
		{"fe80::1", true, "ipv6 link-local"},
		{"fd00::1", true, "ipv6 unique local"},
		{"100.64.0.1", true, "cgnat"},
		{"0.0.0.0", true, "unspecified"},
		{"224.0.0.1", true, "multicast"},
		{"93.184.216.34", false, "public"},
		{"1.1.1.1", false, "public"},
		{"2606:4700:4700::1111", false, "public ipv6"},
	}
	for _, tc := range cases {
		ip := net.ParseIP(tc.ip)
		if ip == nil {
			t.Fatalf("could not parse %q", tc.ip)
		}
		if got := isBlockedIP(ip); got != tc.want {
			t.Errorf("isBlockedIP(%s) = %v, want %v (%s)", tc.ip, got, tc.want, tc.why)
		}
	}
}

func TestValidateTargetURL(t *testing.T) {
	cases := []struct {
		name           string
		raw            string
		allowHTTP      bool
		allowPrivateIP bool
		wantErr        string
	}{
		{name: "https public", raw: "https://93.184.216.34/hook"},
		{name: "http rejected by default", raw: "http://93.184.216.34/hook", wantErr: "only https"},
		{name: "http allowed when configured", raw: "http://93.184.216.34/hook", allowHTTP: true},
		{name: "loopback literal", raw: "https://127.0.0.1/hook", wantErr: "private IP not allowed"},
		{name: "metadata literal", raw: "https://169.254.169.254/latest/meta-data/", wantErr: "private IP not allowed"},
		{name: "cgnat literal", raw: "https://100.64.0.1/hook", wantErr: "private IP not allowed"},
		{name: "private allowed when configured", raw: "https://127.0.0.1/hook", allowPrivateIP: true},
		{name: "missing host", raw: "https:///hook", wantErr: "missing host"},
		{name: "file scheme", raw: "file:///etc/passwd", wantErr: "only https"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			u, err := url.Parse(tc.raw)
			if err != nil {
				t.Fatalf("parse %q: %v", tc.raw, err)
			}
			err = validateTargetURL(u, tc.allowHTTP, tc.allowPrivateIP)
			if tc.wantErr == "" {
				if err != nil {
					t.Fatalf("validateTargetURL(%q) = %v, want nil", tc.raw, err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("validateTargetURL(%q) = %v, want error containing %q", tc.raw, err, tc.wantErr)
			}
		})
	}
}

// The dial-time Control hook is what defeats DNS rebinding: a host that
// resolves to a public address during validation can answer with 127.0.0.1 at
// connect time, and only a check on the address actually dialled catches that.
func TestSafeClientRefusesPrivateDial(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	client := newSafeClient(2*time.Second, true, false)
	resp, err := client.Get(srv.URL)
	if err == nil {
		_ = resp.Body.Close()
		t.Fatal("expected dial to loopback to be refused, got a response")
	}
	if !strings.Contains(err.Error(), "refusing to dial private address") {
		t.Fatalf("error = %v, want it to mention the private-address refusal", err)
	}
}

func TestSafeClientAllowsPrivateWhenConfigured(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	client := newSafeClient(2*time.Second, true, true)
	resp, err := client.Get(srv.URL)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
}

// A public receiver must not be able to bounce the request into the private
// network. http.DefaultClient follows up to 10 redirects without re-checking.
func TestSafeClientRejectsRedirectToPrivate(t *testing.T) {
	client := newSafeClient(2*time.Second, true, false)

	target, err := url.Parse("http://169.254.169.254/latest/meta-data/")
	if err != nil {
		t.Fatalf("parse target: %v", err)
	}
	req := &http.Request{URL: target}

	err = client.CheckRedirect(req, []*http.Request{{}})
	if err == nil {
		t.Fatal("expected redirect to link-local address to be rejected")
	}
	if !strings.Contains(err.Error(), "redirect target rejected") {
		t.Fatalf("error = %v, want it to mention the redirect rejection", err)
	}
}

func TestSafeClientStopsAfterMaxRedirects(t *testing.T) {
	client := newSafeClient(2*time.Second, true, false)

	target, _ := url.Parse("https://93.184.216.34/hook")
	req := &http.Request{URL: target}

	via := make([]*http.Request, maxRedirects)
	err := client.CheckRedirect(req, via)
	if err == nil {
		t.Fatal("expected redirect chain to be capped")
	}
	if !strings.Contains(err.Error(), "stopped after") {
		t.Fatalf("error = %v, want it to mention the redirect cap", err)
	}
}

func TestSafeClientAllowsPublicRedirect(t *testing.T) {
	client := newSafeClient(2*time.Second, false, false)

	target, _ := url.Parse("https://93.184.216.34/hook")
	req := &http.Request{URL: target}

	if err := client.CheckRedirect(req, []*http.Request{{}}); err != nil {
		t.Fatalf("public https redirect should be allowed, got %v", err)
	}
}
