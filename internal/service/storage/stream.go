package storage

import (
	"bytes"
	"context"
	"io"
)

// Opener is optional. The caller must close the reader before closing the store.
type Opener interface {
	Open(context.Context, string) (io.ReadCloser, error)
}

// Open keeps older backends that only implement Read usable by the proxy.
func Open(ctx context.Context, store Storage, path string) (io.ReadCloser, error) {
	if s, ok := store.(Opener); ok {
		return s.Open(ctx, path)
	}
	data, err := store.Read(ctx, path)
	if err != nil {
		return nil, err
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}

// CheckObject verifies a conditional request against the backing store. A
// database record alone is not enough to confirm that a file still exists.
func CheckObject(ctx context.Context, store Storage, path string) error {
	if s, ok := store.(interface {
		CheckObject(context.Context, string) error
	}); ok {
		return s.CheckObject(ctx, path)
	}
	return checkByOpening(ctx, store, path)
}

func checkByOpening(ctx context.Context, store Storage, path string) error {
	body, err := Open(ctx, store, path)
	if err != nil {
		return err
	}
	return body.Close()
}

func readAndClose(body io.ReadCloser, err error) ([]byte, error) {
	if err != nil {
		return nil, err
	}
	defer func() { _ = body.Close() }()
	return io.ReadAll(body)
}
