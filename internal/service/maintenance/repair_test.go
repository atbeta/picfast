package maintenance

import (
	"context"
	"testing"

	"github.com/atbeta/picfast/internal/service"

	"github.com/atbeta/picfast/internal/service/storage"
)

func TestVerifyThumbnailDisabledStrategy(t *testing.T) {
	const md5 = "0123456789abcdef0123456789abcdef"

	t.Run("missing plus disabled is skipped", func(t *testing.T) {
		item := thumbnailItem(md5, "png", "cat.png")
		item.ThumbnailsDisabled = true
		verifier := Verifier{
			ThumbnailDir:   t.TempDir(),
			StorageFactory: fakeStorageFactory{store: newFakeStoreFS()},
		}
		check := verifier.VerifyThumbnail(context.Background(), item)
		if check.Status != ThumbnailStatusSkipped {
			t.Fatalf("Status = %q, want %q", check.Status, ThumbnailStatusSkipped)
		}
	})

	t.Run("present plus disabled is ok", func(t *testing.T) {
		store := newFakeStoreFS()
		objPath := service.ThumbnailObjectPath(md5)
		store.files[objPath] = []byte("thumb")
		item := thumbnailItem(md5, "png", "cat.png")
		item.ThumbnailsDisabled = true
		verifier := Verifier{
			ThumbnailDir:   t.TempDir(),
			StorageFactory: fakeStorageFactory{store: store},
		}
		check := verifier.VerifyThumbnail(context.Background(), item)
		if check.Status != ThumbnailStatusOK {
			t.Fatalf("Status = %q, want %q", check.Status, ThumbnailStatusOK)
		}
	})
}

func TestRepairWritesNothingForDisabledStrategy(t *testing.T) {
	const md5 = "0123456789abcdef0123456789abcdef"
	store := newFakeStoreFS()
	store.files["cat.png"] = []byte("source")
	item := thumbnailItem(md5, "png", "cat.png")
	item.ThumbnailsDisabled = true

	repairer := ThumbnailRepairer{
		Verifier: Verifier{
			ThumbnailDir:   t.TempDir(),
			StorageFactory: fakeStorageFactory{store: store},
		},
		Generator: func(ctx context.Context, s storage.Storage, data []byte, extension, md5 string) error {
			return s.Write(ctx, "unused", data, "image/png")
		},
	}
	result := repairer.Repair(context.Background(), []InventoryItem{item}, RepairOptions{Apply: true})
	if result.Items[0].Status != RepairStatusSkippedType {
		t.Fatalf("Status = %q, want %q", result.Items[0].Status, RepairStatusSkippedType)
	}
	if len(store.written) != 0 {
		t.Fatalf("repair wrote %d objects, want none", len(store.written))
	}
}
