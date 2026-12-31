package storage

import (
	"errors"
	"fmt"
	"os"
	"testing"

	"github.com/aliyun/aliyun-oss-go-sdk/oss"
	"github.com/qiniu/go-sdk/v7/client"
	"github.com/tencentyun/cos-go-sdk-v5"
)

func TestMissingObjectForCleanup(t *testing.T) {
	for _, err := range []error{os.ErrNotExist, &client.ErrorInfo{Code: 612}, oss.ServiceError{Code: "NoSuchKey"}, &cos.ErrorResponse{Code: "NoSuchKey"}} {
		if !IsMissingObject(fmt.Errorf("delete: %w", err)) {
			t.Errorf("unrecognized missing object: %T", err)
		}
	}
	for _, err := range []error{os.ErrPermission, errors.New("remove image-404.png: permission denied"), oss.ServiceError{Code: "NoSuchBucket"}, &client.ErrorInfo{Code: 503}} {
		if IsMissingObject(err) {
			t.Errorf("unexpected acknowledgement: %T", err)
		}
	}
}
