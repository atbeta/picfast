package handler_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/internal/testutil"
)

func TestUpdateImageAlbumSemantics(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	token := env.generateToken(t, user.ID, domain.RoleUser, group.ID)

	doJSON := func(method, path string, body any) (int, map[string]any) {
		var raw bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&raw).Encode(body)
		}
		req, _ := http.NewRequest(method, path, &raw)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		rec := doReq(env.Router, req)
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}

	code, albResp := doJSON(http.MethodPost, "/api/v1/albums", map[string]any{"name": "My Album"})
	if code != http.StatusCreated && code != http.StatusOK {
		t.Fatalf("create album failed: %d %v", code, albResp)
	}
	albumID := int64(albResp["data"].(map[string]any)["id"].(float64))

	upReq := uploadReqWithFields(t, "/api/v1/images", "album-move.png", pngBytes(), map[string]string{"permission": "1"})
	upReq.Header.Set("Authorization", "Bearer "+token)
	upRec := doReq(env.Router, upReq)
	if upRec.Code != http.StatusCreated && upRec.Code != http.StatusOK {
		t.Fatalf("upload failed: %d %s", upRec.Code, upRec.Body.String())
	}
	var upBody struct {
		Data struct {
			Key string `json:"key"`
		} `json:"data"`
	}
	_ = json.Unmarshal(upRec.Body.Bytes(), &upBody)
	key := upBody.Data.Key

	// 1. Assign album -> image_num becomes 1
	code, body := doJSON(http.MethodPatch, "/api/v1/images/"+key, map[string]any{"album_id": albumID})
	if code != http.StatusOK || body["data"].(map[string]any)["album_id"] != float64(albumID) {
		t.Fatalf("assign album failed: code=%d body=%v", code, body)
	}
	_, albList := doJSON(http.MethodGet, "/api/v1/albums", nil)
	items := albList["data"].(map[string]any)["items"].([]any)
	if items[0].(map[string]any)["image_num"] != float64(1) {
		t.Fatalf("expected album image_num=1 after assign, got %v", items[0])
	}

	// 2. Omit album_id while changing permission -> album unchanged
	code, body = doJSON(http.MethodPatch, "/api/v1/images/"+key, map[string]any{"permission": 0})
	if code != http.StatusOK || body["data"].(map[string]any)["album_id"] != float64(albumID) {
		t.Fatalf("omitting album_id must preserve album: code=%d body=%v", code, body)
	}

	// 3. Explicit album_id: null -> removed from album and counter decremented
	code, body = doJSON(http.MethodPatch, "/api/v1/images/"+key, map[string]any{"album_id": nil})
	if code != http.StatusOK || body["data"].(map[string]any)["album_id"] != nil {
		t.Fatalf("album_id null must clear album: code=%d body=%v", code, body)
	}
	_, albList = doJSON(http.MethodGet, "/api/v1/albums", nil)
	items = albList["data"].(map[string]any)["items"].([]any)
	if items[0].(map[string]any)["image_num"] != float64(0) {
		t.Fatalf("expected album image_num=0 after clearing album, got %v", items[0])
	}

	// 4. Assigning to another user's album or invalid id is rejected
	otherUser := testutil.SeedUser(t, env.DB, group.ID, "other-album@example.com", "password123", string(domain.RoleUser))
	otherAlbum, err := env.DB.CreateAlbum(t.Context(), sqlc.CreateAlbumParams{UserID: otherUser.ID, Name: "Other Album"})
	if err != nil {
		t.Fatal(err)
	}
	code, _ = doJSON(http.MethodPatch, "/api/v1/images/"+key, map[string]any{"album_id": otherAlbum.ID})
	if code != http.StatusBadRequest {
		t.Fatalf("foreign album assignment must be 400, got %d", code)
	}
	code, _ = doJSON(http.MethodPatch, "/api/v1/images/"+key, map[string]any{"album_id": 0})
	if code != http.StatusBadRequest {
		t.Fatalf("album_id=0 must be 400, got %d", code)
	}
}

func TestListImagesPermissionFilter(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	token := env.generateToken(t, user.ID, domain.RoleUser, group.ID)

	for _, tc := range []struct {
		name string
		perm string
	}{{"pub-filter.png", "1"}, {"priv-filter.png", "0"}} {
		req := uploadReqWithFields(t, "/api/v1/images", tc.name, pngBytes(), map[string]string{"permission": tc.perm})
		req.Header.Set("Authorization", "Bearer "+token)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusCreated && rec.Code != http.StatusOK {
			t.Fatalf("upload %s failed: %d %s", tc.name, rec.Code, rec.Body.String())
		}
	}

	fetchCount := func(query string) (int, []string) {
		req, _ := http.NewRequest(http.MethodGet, "/api/v1/images"+query, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rec := doReq(env.Router, req)
		var body struct {
			Data struct {
				Total int64 `json:"total"`
				Items []struct {
					OriginName string `json:"origin_name"`
				} `json:"items"`
			} `json:"data"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		names := make([]string, 0, len(body.Data.Items))
		for _, it := range body.Data.Items {
			names = append(names, it.OriginName)
		}
		return int(body.Data.Total), names
	}

	totalPub, pubNames := fetchCount("?permission=1")
	if totalPub != 1 || len(pubNames) != 1 || pubNames[0] != "pub-filter.png" {
		t.Fatalf("permission=1 filter wrong: total=%d names=%v", totalPub, pubNames)
	}
	totalPriv, privNames := fetchCount("?permission=0")
	if totalPriv != 1 || len(privNames) != 1 || privNames[0] != "priv-filter.png" {
		t.Fatalf("permission=0 filter wrong: total=%d names=%v", totalPriv, privNames)
	}
	totalAll, _ := fetchCount("")
	if totalAll < 2 {
		t.Fatalf("expected at least 2 images without filter, got %d", totalAll)
	}
}
