package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"strings"
	"time"

	"github.com/aliyun/aliyun-oss-go-sdk/oss"
	"github.com/atbeta/picfast/internal/domain"
)

type OSSStorage struct {
	bucket     *oss.Bucket
	bucketName string
	endpoint   string
	url        string
}

func init() {
	Register(string(domain.StrategyTypeOSS), func(cfg json.RawMessage) (Storage, error) {
		return NewOSSStorage(cfg)
	})
	RegisterValidator(string(domain.StrategyTypeOSS), func(cfg json.RawMessage) error {
		var c domain.OSSStrategyConfig
		if err := json.Unmarshal(cfg, &c); err != nil {
			return err
		}
		if c.Endpoint == "" || c.Bucket == "" || c.AccessKey == "" || c.SecretKey == "" {
			return fmt.Errorf("endpoint, bucket, access_key, and secret_key are required for OSS storage")
		}
		return nil
	})
}

func NewOSSStorage(cfg json.RawMessage) (*OSSStorage, error) {
	var c domain.OSSStrategyConfig
	if err := json.Unmarshal(cfg, &c); err != nil {
		return nil, err
	}
	if err := ValidateConfig(string(domain.StrategyTypeOSS), cfg); err != nil {
		return nil, err
	}
	client, err := oss.New(c.Endpoint, c.AccessKey, c.SecretKey)
	if err != nil {
		return nil, err
	}
	bucket, err := client.Bucket(c.Bucket)
	if err != nil {
		return nil, err
	}
	return &OSSStorage{
		bucket:     bucket,
		bucketName: c.Bucket,
		endpoint:   c.Endpoint,
		url:        c.URL,
	}, nil
}

func (s *OSSStorage) Write(ctx context.Context, path string, data []byte, contentType string) error {
	return s.bucket.PutObject(path, bytes.NewReader(data), oss.ContentType(contentType), oss.WithContext(ctx))
}

func (s *OSSStorage) Read(ctx context.Context, path string) ([]byte, error) {
	return readAndClose(s.Open(ctx, path))
}

func (s *OSSStorage) Open(ctx context.Context, path string) (io.ReadCloser, error) {
	return s.bucket.GetObject(path, oss.WithContext(ctx))
}

func (s *OSSStorage) CheckObject(ctx context.Context, path string) error {
	_, err := s.bucket.GetObjectMeta(path, oss.WithContext(ctx))
	return err
}

func (s *OSSStorage) Delete(ctx context.Context, path string) error {
	return s.bucket.DeleteObject(path, oss.WithContext(ctx))
}

func (s *OSSStorage) URL(pathname string) string {
	if s.url != "" {
		return joinPublicURL(s.url, pathname)
	}
	u, err := url.Parse(s.endpoint)
	if err != nil || u.Host == "" {
		return joinPublicURL(s.endpoint, pathname)
	}
	return joinPublicURL(u.Scheme+"://"+s.bucketName+"."+u.Host, strings.TrimLeft(pathname, "/"))
}

func (s *OSSStorage) HealthCheck(ctx context.Context) HealthResult {
	key := fmt.Sprintf(".picfast-healthcheck/%d", time.Now().UnixNano())
	if err := s.bucket.PutObject(key, strings.NewReader("ok")); err != nil {
		return HealthResult{Healthy: false, Error: "bucket write failed: " + err.Error()}
	}
	if err := s.bucket.DeleteObject(key); err != nil {
		return HealthResult{Healthy: true, Warning: "bucket cleanup failed: " + err.Error()}
	}
	return HealthResult{Healthy: true}
}

func (s *OSSStorage) Close() error { return nil }
