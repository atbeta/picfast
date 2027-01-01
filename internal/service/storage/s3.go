package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/url"
	"strings"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

type S3Storage struct {
	client       *s3.Client
	bucket       string
	url          string
	endpoint     string
	usePathStyle bool
}

func init() {
	registerS3Compatible(domain.StrategyTypeS3, true)
	registerS3Compatible(domain.StrategyTypeTOS, false)
	registerS3Compatible(domain.StrategyTypeOBS, false)
}

// registerS3Compatible wires a type to the S3-compatible client. defaultPathStyle
// selects the addressing style when the config does not set use_path_style
// explicitly: path-style for generic S3/MinIO, virtual-hosted for providers such
// as Volcengine TOS and Huawei Cloud OBS that require or prefer it.
func registerS3Compatible(typ domain.StrategyType, defaultPathStyle bool) {
	Register(string(typ), func(cfg json.RawMessage) (Storage, error) {
		return newS3Storage(typ, cfg, defaultPathStyle)
	})
	RegisterValidator(string(typ), func(cfg json.RawMessage) error {
		var c domain.S3StrategyConfig
		if err := json.Unmarshal(cfg, &c); err != nil {
			return err
		}
		if c.Endpoint == "" || c.Bucket == "" || c.AccessKeyID == "" || c.SecretAccessKey == "" {
			return fmt.Errorf("endpoint, bucket, access_key, and secret_key are required for %s storage", typ)
		}
		return nil
	})
}

// NewS3Storage builds a generic S3-compatible storage using path-style
// addressing by default, preserved for backward compatibility.
func NewS3Storage(cfg json.RawMessage) (*S3Storage, error) {
	return newS3Storage(domain.StrategyTypeS3, cfg, true)
}

func newS3Storage(typ domain.StrategyType, cfg json.RawMessage, defaultPathStyle bool) (*S3Storage, error) {
	var c domain.S3StrategyConfig
	if err := json.Unmarshal(cfg, &c); err != nil {
		return nil, err
	}

	creds := credentials.NewStaticCredentialsProvider(c.AccessKeyID, c.SecretAccessKey, "")

	region := c.Region
	if region == "" {
		region = "auto"
	}

	// Path-style addressing is the default for broad S3-compatible support.
	// Providers such as Volcengine TOS require virtual-hosted-style (false).
	usePathStyle := defaultPathStyle
	if c.UsePathStyle != nil {
		usePathStyle = *c.UsePathStyle
	}

	client := s3.New(s3.Options{
		Region:               region,
		Credentials:          creds,
		BaseEndpoint:         aws.String(c.Endpoint),
		UsePathStyle:         usePathStyle,
		AuthSchemePreference: []string{"sigv4"},
	})

	return &S3Storage{
		client:       client,
		bucket:       c.Bucket,
		url:          c.URL,
		endpoint:     c.Endpoint,
		usePathStyle: usePathStyle,
	}, nil
}

func (s *S3Storage) Write(ctx context.Context, path string, data []byte, contentType string) error {
	slog.Debug("s3 write starting", "bucket", s.bucket, "key", path, "size", len(data))
	_, err := s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:        aws.String(s.bucket),
		Key:           aws.String(path),
		Body:          bytes.NewReader(data),
		ContentLength: aws.Int64(int64(len(data))),
		ContentType:   aws.String(contentType),
	})
	if err != nil {
		slog.Error("s3 write failed", "bucket", s.bucket, "key", path, "error", err)
		return err
	}
	slog.Debug("s3 write completed", "bucket", s.bucket, "key", path)
	return nil
}

func (s *S3Storage) Read(ctx context.Context, path string) ([]byte, error) {
	return readAndClose(s.Open(ctx, path))
}

func (s *S3Storage) Open(ctx context.Context, path string) (io.ReadCloser, error) {
	resp, err := s.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(path),
	})
	if err != nil {
		slog.Error("s3 read failed", "bucket", s.bucket, "key", path, "error", err)
		return nil, err
	}
	return resp.Body, nil
}

func (s *S3Storage) CheckObject(ctx context.Context, path string) error {
	_, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(path)})
	return err
}

func (s *S3Storage) Delete(ctx context.Context, path string) error {
	_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(path),
	})
	return err
}

func (s *S3Storage) URL(pathname string) string {
	if s.url != "" {
		return joinPublicURL(s.url, pathname)
	}
	key := strings.TrimLeft(pathname, "/")

	// Fall back to deriving the public object URL from the configured endpoint
	// so custom S3-compatible providers (TOS, OBS, MinIO, ...) produce correct
	// links even when no explicit access URL is set.
	scheme := "https"
	host := ""
	if u, err := url.Parse(s.endpoint); err == nil && u.Host != "" {
		host = u.Host
		if u.Scheme != "" {
			scheme = u.Scheme
		}
	}
	if host == "" || strings.HasSuffix(host, ".amazonaws.com") {
		return fmt.Sprintf("https://%s.s3.%s.amazonaws.com/%s", s.bucket, s.client.Options().Region, key)
	}
	if s.usePathStyle {
		return fmt.Sprintf("%s://%s/%s/%s", scheme, host, s.bucket, key)
	}
	return fmt.Sprintf("%s://%s.%s/%s", scheme, s.bucket, host, key)
}

func (s *S3Storage) Close() error { return nil }

func (s *S3Storage) HealthCheck(ctx context.Context) HealthResult {
	_, err := s.client.HeadBucket(ctx, &s3.HeadBucketInput{
		Bucket: aws.String(s.bucket),
	})
	if err != nil {
		return HealthResult{Healthy: false, Error: "bucket unreachable: " + err.Error()}
	}
	return HealthResult{Healthy: true}
}
