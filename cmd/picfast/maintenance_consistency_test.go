package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/pglock"
	"github.com/atbeta/picfast/internal/service/maintenance"
	"github.com/atbeta/picfast/internal/testutil"
)

func TestMaintenanceConsistencyCLI(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	t.Setenv("PICFAST_DATABASE_URL", pool.Config().ConnString())
	group := testutil.SeedDefaultGroup(t, q)
	member := testutil.SeedUser(t, q, group.ID, "cli@example.com", "password123", "user")
	ctx := t.Context()
	run := func(status int, args ...string) string {
		t.Helper()
		var out, stderr bytes.Buffer
		got := runMaintenanceCommand(ctx, append([]string{"check-consistency"}, args...), &out, &stderr)
		if got != status || (status == 1 || status == 2) && stderr.Len() == 0 {
			t.Fatalf("exit %d want %d: stdout %s stderr %s", got, status, out.String(), stderr.String())
		}
		return out.String()
	}
	run(2, "unexpected")
	release, ok, err := pglock.Acquire(ctx, pool, pglock.KeyConsistencyCheck)
	if err != nil || !ok {
		t.Fatalf("lock: %v", err)
	}
	defer release()
	run(1, "--json")
	release()
	if _, err := pool.Exec(ctx, `INSERT INTO images(key,path,name,mimetype,extension,md5,sha1)
        VALUES('legacy','.','legacy','image/png','png','a','b')`); err != nil {
		t.Fatal(err)
	}
	if out := run(0); !strings.Contains(out, "legacy_image  count=1") {
		t.Fatalf("warning: %s", out)
	}
	if _, err := pool.Exec(ctx, "UPDATE users SET image_num=10 WHERE id=$1", member.ID); err != nil {
		t.Fatal(err)
	}
	var report maintenance.ConsistencyReport
	if err := json.Unmarshal([]byte(run(3, "--json")), &report); err != nil || report.Errors != 1 || report.Warnings != 1 {
		t.Fatalf("JSON: %+v, %v", report, err)
	}
}
