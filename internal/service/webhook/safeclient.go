package webhook

import (
	"fmt"
	"net"
	"net/http"
	"net/url"
	"syscall"
	"time"
)

// maxRedirects caps how many hops a webhook delivery may follow. Webhook
// receivers rarely redirect more than once (http -> https, or a bare domain to
// a path); anything deeper is not worth the extra SSRF surface.
const maxRedirects = 3

// cgnatNet is the RFC 6598 carrier-grade NAT range. Go's net.IP.IsPrivate
// does not cover it, yet it is routinely used for internal services on cloud
// and ISP networks.
var cgnatNet = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

// isBlockedIP reports whether dialling this address could reach something
// other than a public internet host: loopback, RFC1918/ULA, link-local
// (which includes the 169.254.169.254 cloud metadata endpoint), CGNAT,
// multicast and the unspecified address.
func isBlockedIP(ip net.IP) bool {
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return true
	}
	if v4 := ip.To4(); v4 != nil && cgnatNet.Contains(v4) {
		return true
	}
	return false
}

// validateTargetURL is the pre-flight check: it rejects non-https schemes and
// any host that already resolves to a blocked address. It runs before a
// connection is opened so the failure is cheap and the error is readable.
//
// It is NOT sufficient on its own: DNS can change between this lookup and the
// actual dial, and redirects introduce URLs this never sees. newSafeClient
// closes both gaps.
func validateTargetURL(u *url.URL, allowHTTP, allowPrivateIP bool) error {
	if u.Scheme != "https" && (!allowHTTP || u.Scheme != "http") {
		return fmt.Errorf("only https URLs are allowed")
	}
	if allowPrivateIP {
		return nil
	}
	host := u.Hostname()
	if host == "" {
		return fmt.Errorf("missing host")
	}
	if ip := net.ParseIP(host); ip != nil {
		if isBlockedIP(ip) {
			return fmt.Errorf("private IP not allowed: %s", host)
		}
		return nil
	}
	ips, err := net.LookupIP(host)
	if err != nil {
		return fmt.Errorf("failed to resolve host: %w", err)
	}
	for _, resolved := range ips {
		if isBlockedIP(resolved) {
			return fmt.Errorf("resolved to private IP: %s", resolved.String())
		}
	}
	return nil
}

// newSafeClient builds the HTTP client used for every outbound webhook
// request. It closes the two holes that a pre-flight URL check leaves open:
//
//  1. DNS rebinding — the address is re-checked in the dialer's Control hook,
//     which runs after resolution, against the address actually being dialled.
//     A record that answers with a public IP during validation and 127.0.0.1
//     at connect time is caught here.
//  2. Redirects — every hop is re-validated, so a public URL cannot 302 into
//     the private network. The default client follows up to 10 redirects
//     without re-checking anything.
//
// http.DefaultClient is deliberately not used anywhere in this package.
func newSafeClient(timeout time.Duration, allowHTTP, allowPrivateIP bool) *http.Client {
	dialer := &net.Dialer{Timeout: timeout}
	if !allowPrivateIP {
		dialer.Control = func(_, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return fmt.Errorf("invalid dial address %q: %w", address, err)
			}
			ip := net.ParseIP(host)
			if ip == nil {
				return fmt.Errorf("cannot parse dial address %q", host)
			}
			if isBlockedIP(ip) {
				return fmt.Errorf("refusing to dial private address %s", ip)
			}
			return nil
		}
	}

	return &http.Client{
		Timeout: timeout,
		Transport: &http.Transport{
			DialContext:           dialer.DialContext,
			TLSHandshakeTimeout:   timeout,
			ResponseHeaderTimeout: timeout,
			// A webhook delivery is one request to one host; keeping idle
			// connections around only risks reusing a socket for a host whose
			// DNS has since moved.
			DisableKeepAlives: true,
		},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= maxRedirects {
				return fmt.Errorf("stopped after %d redirects", maxRedirects)
			}
			if err := validateTargetURL(req.URL, allowHTTP, allowPrivateIP); err != nil {
				return fmt.Errorf("redirect target rejected: %w", err)
			}
			return nil
		},
	}
}
