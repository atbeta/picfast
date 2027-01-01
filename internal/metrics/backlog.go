package metrics

import (
	"context"
	"time"

	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/prometheus/client_golang/prometheus"
)

// Read the current database state even when work runs on another process.
// Only queue summaries are collected here, never the full consistency scan.
type backlogCollector struct {
	db                                      *sqlc.Queries
	success, pending, due, retrying, oldest *prometheus.Desc
}

func NewBacklogCollector(db *sqlc.Queries) prometheus.Collector {
	labels := []string{"queue"}
	return &backlogCollector{
		db:       db,
		success:  prometheus.NewDesc("picfast_job_backlog_scrape_success", "Whether the database backlog query succeeded.", nil, nil),
		pending:  prometheus.NewDesc("picfast_job_pending", "Pending items including retries and leased work.", labels, nil),
		due:      prometheus.NewDesc("picfast_job_due", "Items eligible to run now according to the database.", labels, nil),
		retrying: prometheus.NewDesc("picfast_job_retrying", "Pending items that previously failed.", labels, nil),
		oldest:   prometheus.NewDesc("picfast_job_oldest_pending_age_seconds", "Age of the oldest pending item since insertion or image expiration.", labels, nil),
	}
}

func (c *backlogCollector) Describe(ch chan<- *prometheus.Desc) {
	ch <- c.success
	ch <- c.pending
	ch <- c.due
	ch <- c.retrying
	ch <- c.oldest
}

func (c *backlogCollector) Collect(ch chan<- prometheus.Metric) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	rows, err := c.db.GetJobBacklog(ctx)
	if err != nil {
		// Omit unknown gauges. Zero would incorrectly signal recovery.
		ch <- prometheus.MustNewConstMetric(c.success, prometheus.GaugeValue, 0)
		return
	}
	ch <- prometheus.MustNewConstMetric(c.success, prometheus.GaugeValue, 1)
	for _, row := range rows {
		ch <- prometheus.MustNewConstMetric(c.pending, prometheus.GaugeValue, float64(row.Pending), row.Queue)
		ch <- prometheus.MustNewConstMetric(c.due, prometheus.GaugeValue, float64(row.Due), row.Queue)
		ch <- prometheus.MustNewConstMetric(c.oldest, prometheus.GaugeValue, float64(row.OldestSeconds), row.Queue)
		if row.Queue == "image_cleanup" || row.Queue == "webhook" {
			ch <- prometheus.MustNewConstMetric(c.retrying, prometheus.GaugeValue, float64(row.Retrying), row.Queue)
		}
	}
}
