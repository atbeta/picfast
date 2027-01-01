package metrics_test

import (
	"testing"

	"github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/internal/testutil"
	"github.com/prometheus/client_golang/prometheus"
)

func TestJobBacklog(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := t.Context()
	group := testutil.SeedDefaultGroup(t, q)
	strategy := testutil.SeedStrategy(t, q, group.ID)
	user := testutil.SeedUser(t, q, group.ID, "metrics@example.com", "password123", "user")
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	registry := prometheus.NewPedanticRegistry()
	registry.MustRegister(metrics.NewBacklogCollector(sqlc.New(tx)))
	gather := func() map[string]float64 {
		t.Helper()
		families, err := registry.Gather()
		if err != nil {
			t.Fatal(err)
		}
		values := make(map[string]float64)
		for _, family := range families {
			for _, metric := range family.Metric {
				key := family.GetName()
				if len(metric.Label) > 0 {
					key += "/" + metric.Label[0].GetValue()
				}
				values[key] = metric.GetGauge().GetValue()
			}
		}
		return values
	}
	const success = "picfast_job_backlog_scrape_success"
	values := gather()
	if len(values) != 15 || values[success] != 1 {
		t.Fatalf("initial gauges: %v", values)
	}
	for key, val := range values {
		if key != success && val != 0 {
			t.Errorf("unexpected %s = %v", key, val)
		}
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	// A protected upload is not a pending cleanup. Retry backoff and leases
	// affect eligibility but keep jobs visible in the overall backlog.
	exec(`WITH obj AS (
            INSERT INTO stored_objects(strategy_id,path,name,md5,sha1,size_bytes,target_digest,state)
            VALUES ($1,'.','writing','a','a',1,'x','writing') RETURNING id
        )
        INSERT INTO image_cleanup_jobs(image_id,strategy_id,target_digest,path,name,md5,stored_object_id,attempts,next_attempt_at,created_at,lease_until)
        SELECT 1,$1,'x','.','writing','a',id,0,now()+interval '1 hour',now()-interval '1 day',now() FROM obj`, strategy.ID)
	exec(`INSERT INTO image_cleanup_jobs(image_id,target_digest,path,name,md5,attempts,next_attempt_at,created_at,lease_until) VALUES
        (2,'x','.','due','b',0,now(),now(),now()),
        (3,'x','.','delayed','c',1,now()+interval '1 hour',now()-interval '5 minutes',now()),
        (4,'x','.','leased','d',0,now(),now(),now()+interval '1 minute')`)
	exec(`INSERT INTO webhooks(user_id,name,url,secret_hash) VALUES ($1,'test','https://example.invalid','a')`, user.ID)
	exec(`INSERT INTO outbox_events(type,version,idempotency_key,payload,created_at,status)
        SELECT 'test','1',state,'{}',now()-interval '2 minutes',CASE WHEN state='new' THEN 'pending' ELSE 'dispatched' END
        FROM unnest(ARRAY['new','pending','retrying','delivered','dead']) state`)
	exec(`INSERT INTO webhook_deliveries(webhook_id,outbox_event_id,status,next_retry_at,created_at)
        SELECT w.id,e.id,e.idempotency_key,CASE WHEN e.idempotency_key='retrying' THEN now()+interval '1 hour' ELSE now() END,now()-interval '1 minute'
        FROM webhooks w CROSS JOIN outbox_events e WHERE e.status='dispatched'`)
	exec(`INSERT INTO images(key,path,name,mimetype,extension,md5,sha1,expires_at)
        SELECT i::text,'.',i::text,'image/png','png','x','x',now()+i*interval '3 minutes' FROM unnest(ARRAY[-1,1]) i`)
	values = gather()
	want := map[string]float64{
		success:                             1,
		"picfast_job_pending/image_cleanup": 3, "picfast_job_due/image_cleanup": 1, "picfast_job_retrying/image_cleanup": 1, "picfast_job_oldest_pending_age_seconds/image_cleanup": 300,
		"picfast_job_pending/outbox": 1, "picfast_job_due/outbox": 1, "picfast_job_oldest_pending_age_seconds/outbox": 120,
		"picfast_job_pending/webhook": 2, "picfast_job_due/webhook": 1, "picfast_job_retrying/webhook": 1, "picfast_job_oldest_pending_age_seconds/webhook": 60,
		"picfast_job_pending/expired_images": 1, "picfast_job_due/expired_images": 1, "picfast_job_oldest_pending_age_seconds/expired_images": 180,
	}
	if len(values) != len(want) {
		t.Fatalf("unexpected series: %v", values)
	}
	for key, v := range want {
		if values[key] != v {
			t.Errorf("%s: got %v want %v", key, values[key], v)
		}
	}
	exec(`UPDATE outbox_events SET status='dispatched'`)
	if v := gather(); v[success] != 1 || v["picfast_job_pending/outbox"] != 0 || v["picfast_job_oldest_pending_age_seconds/outbox"] != 0 {
		t.Errorf("drained queue: %v", v)
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	// Query failure must never be reported as an empty queue.
	if v := gather(); len(v) != 1 || v[success] != 0 {
		t.Errorf("failed scrape: %v", v)
	}
}
