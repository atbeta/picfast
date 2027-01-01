package storage

import (
	"context"
	"errors"
	"io"
	"time"

	picmetrics "github.com/atbeta/picfast/internal/metrics"
)

// metricsStorage 在存储后端边界记录操作次数与耗时。
// label 只含 operation/backend/result/枚举 reason，不含 key、bucket、错误原文。
type metricsStorage struct {
	backend string
	next    Storage
}

// WithMetrics wraps a Storage so every operation is observed in Prometheus.
func WithMetrics(backend string, s Storage) Storage {
	if s == nil {
		return nil
	}
	return &metricsStorage{backend: backend, next: s}
}

func (m *metricsStorage) observe(operation string, start time.Time, err error) {
	if err != nil {
		picmetrics.ObserveStorageOperation(operation, m.backend, "error", picmetrics.ClassifyStorageError(err), time.Since(start))
		return
	}
	picmetrics.ObserveStorageOperation(operation, m.backend, "success", picmetrics.ReasonNone, time.Since(start))
}

func (m *metricsStorage) Write(ctx context.Context, path string, data []byte, contentType string) error {
	start := time.Now()
	err := m.next.Write(ctx, path, data, contentType)
	m.observe("put", start, err)
	return err
}

func (m *metricsStorage) Read(ctx context.Context, path string) ([]byte, error) {
	start := time.Now()
	data, err := m.next.Read(ctx, path)
	m.observe("get", start, err)
	return data, err
}

func (m *metricsStorage) Delete(ctx context.Context, path string) error {
	start := time.Now()
	err := m.next.Delete(ctx, path)
	m.observe("delete", start, err)
	return err
}

func (m *metricsStorage) URL(pathname string) string {
	return m.next.URL(pathname)
}

func (m *metricsStorage) HealthCheck(ctx context.Context) HealthResult {
	start := time.Now()
	res := m.next.HealthCheck(ctx)
	var err error
	if !res.Healthy {
		err = errUnhealthy
	}
	m.observe("healthcheck", start, err)
	return res
}

func (m *metricsStorage) Probe(ctx context.Context) HealthResult {
	start := time.Now()
	res := Probe(ctx, m.next)
	var err error
	if !res.Healthy {
		err = errUnhealthy
	}
	m.observe("probe", start, err)
	return res
}

func (m *metricsStorage) Close() error {
	return m.next.Close()
}

type storageError string

func (e storageError) Error() string { return string(e) }

const errUnhealthy = storageError("health check failed")

// Preserve the WebDAV direct-link capability through the metrics wrapper.
func (m *metricsStorage) HasPublicURL() bool {
	s, ok := m.next.(interface{ HasPublicURL() bool })
	return ok && s.HasPublicURL()
}

func (m *metricsStorage) CheckObject(ctx context.Context, path string) error {
	start := time.Now()
	err := CheckObject(ctx, m.next, path)
	m.observe("stat", start, err)
	return err
}

func (m *metricsStorage) Open(ctx context.Context, path string) (io.ReadCloser, error) {
	start := time.Now()
	body, err := Open(ctx, m.next, path)
	if err != nil {
		m.observe("get", start, err)
		return nil, err
	}
	return &observedReader{ReadCloser: body, store: m, start: start}, nil
}

// Include the transfer in get latency and report errors after the headers.
type observedReader struct {
	io.ReadCloser
	store   *metricsStorage
	start   time.Time
	readErr error
}

func (r *observedReader) Read(p []byte) (int, error) {
	n, err := r.ReadCloser.Read(p)
	if err != nil && err != io.EOF {
		r.readErr = err
	}
	return n, err
}

func (r *observedReader) Close() error {
	err := r.ReadCloser.Close()
	r.store.observe("get", r.start, errors.Join(r.readErr, err))
	return err
}
