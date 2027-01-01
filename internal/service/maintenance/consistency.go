package maintenance

import (
	"context"
	"errors"
	"time"

	"github.com/atbeta/picfast/internal/pglock"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrCheckInProgress = errors.New("a consistency check is already running")

type ConsistencyReport struct {
	CheckedAt time.Time                      `json:"checked_at"`
	Errors    int64                          `json:"errors"`
	Warnings  int64                          `json:"warnings"`
	Findings  []sqlc.CheckDataConsistencyRow `json:"findings"`
}

// CheckConsistency shares a transaction-scoped lock across CLI and admin
// callers. The lock and the read-only scan use just one pool connection.
func CheckConsistency(ctx context.Context, pool *pgxpool.Pool) (ConsistencyReport, error) {
	var report ConsistencyReport
	err := pgx.BeginTxFunc(ctx, pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var acquired bool
		if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock($1)", pglock.KeyConsistencyCheck).Scan(&acquired); err != nil {
			return err
		}
		if !acquired {
			return ErrCheckInProgress
		}
		report.CheckedAt = time.Now().UTC()
		rows, err := sqlc.New(tx).CheckDataConsistency(ctx)
		if err != nil {
			return err
		}
		report.Findings = rows
		for _, row := range rows {
			if row.Code == "legacy_image" {
				report.Warnings += row.Total
			} else {
				report.Errors += row.Total
			}
		}
		return nil
	})
	if err != nil {
		return ConsistencyReport{}, err
	}
	return report, nil
}
