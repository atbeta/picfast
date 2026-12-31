package storage

import (
	"errors"
	"os"

	"github.com/aliyun/aliyun-oss-go-sdk/oss"
	qiniustorage "github.com/qiniu/go-sdk/v7/storage"
	"github.com/tencentyun/cos-go-sdk-v5"
)

// IsMissingObject recognizes explicit missing-key errors when replaying a
// delete. A URL or filename containing "404" does not prove the object is gone.
func IsMissingObject(err error) bool {
	if errors.Is(err, os.ErrNotExist) || errors.Is(err, qiniustorage.ErrNoSuchFile) {
		return true
	}
	var s3Err interface{ ErrorCode() string }
	if errors.As(err, &s3Err) && s3Err.ErrorCode() == "NoSuchKey" {
		return true
	}
	var kodoErr interface{ HttpCode() int }
	if errors.As(err, &kodoErr) && kodoErr.HttpCode() == 612 {
		return true
	}
	var ossErr oss.ServiceError
	if errors.As(err, &ossErr) && ossErr.Code == "NoSuchKey" {
		return true
	}
	var cosErr *cos.ErrorResponse
	return errors.As(err, &cosErr) && cosErr.Code == "NoSuchKey"
}
