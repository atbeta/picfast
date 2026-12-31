package events

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"

	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5/pgtype"
)

// TransactionalEmitter can persist an event in the caller's transaction.
// Implementations must not perform external delivery here.
type TransactionalEmitter interface {
	Emitter
	EmitInTx(context.Context, *sqlc.Queries, Envelope) error
}

type OutboxEmitter struct {
	db *sqlc.Queries
}

func NewOutboxEmitter(db *sqlc.Queries) *OutboxEmitter {
	return &OutboxEmitter{db: db}
}

func (e *OutboxEmitter) Emit(ctx context.Context, event Envelope) error {
	return e.EmitInTx(ctx, e.db, event)
}

func (e *OutboxEmitter) EmitInTx(ctx context.Context, q *sqlc.Queries, event Envelope) error {
	payload, err := json.Marshal(event)
	if err != nil {
		return fmt.Errorf("marshal event: %w", err)
	}

	ownerUserID := extractOwnerUserID(event)

	_, err = q.InsertOutboxEvent(ctx, sqlc.InsertOutboxEventParams{
		Type:           event.Type,
		Version:        event.Version,
		IdempotencyKey: event.IdempotencyKey,
		Payload:        payload,
		OwnerUserID:    ownerUserID,
	})
	if err != nil {
		slog.Warn("outbox insert failed", "idempotency_key", event.IdempotencyKey, "error", err)
		return err
	}
	return nil
}

func extractOwnerUserID(event Envelope) pgtype.Int8 {
	switch d := event.Data.(type) {
	case ImageUploadedData:
		if d.UserID != nil {
			return pgtype.Int8{Int64: *d.UserID, Valid: true}
		}
	case ImageProcessedData:
		if d.UserID != nil {
			return pgtype.Int8{Int64: *d.UserID, Valid: true}
		}
	case ImageDeletedData:
		if d.UserID != nil {
			return pgtype.Int8{Int64: *d.UserID, Valid: true}
		}
	case ModerationReviewedData:
		if d.OwnerID != nil {
			return pgtype.Int8{Int64: *d.OwnerID, Valid: true}
		}
	case UserRegisteredData:
		return pgtype.Int8{Int64: d.UserID, Valid: true}
	}
	return pgtype.Int8{}
}

// Batch belongs to one business transaction. Record writes durable events
// immediately through its queries. Only non-transactional emitters (e.g. the
// in-memory collector) defer the actual emission until AfterCommit.
type Batch struct {
	emitter Emitter
	pending []Envelope
}

func NewBatch(emitter Emitter) *Batch { return &Batch{emitter: emitter} }

func (b *Batch) Record(ctx context.Context, q *sqlc.Queries, entries ...Envelope) error {
	if tx, ok := b.emitter.(TransactionalEmitter); ok {
		for _, entry := range entries {
			if err := tx.EmitInTx(ctx, q, entry); err != nil {
				return fmt.Errorf("record %s: %w", entry.Type, err)
			}
		}
	} else if b.emitter != nil {
		b.pending = append(b.pending, entries...)
	}
	return nil
}

func (b *Batch) AfterCommit(ctx context.Context) {
	if len(b.pending) != 0 {
		EmitBestEffort(ctx, b.emitter, b.pending...)
		b.pending = nil
	}
}
