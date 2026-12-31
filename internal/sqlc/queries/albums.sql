-- name: GetAlbumByID :one
SELECT * FROM albums WHERE id = $1;

-- name: CreateAlbum :one
INSERT INTO albums (user_id, name, intro)
VALUES ($1, $2, $3)
RETURNING *;

-- name: UpdateAlbum :one
UPDATE albums SET
    name = COALESCE($2, name),
    intro = COALESCE($3, intro),
    updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: DeleteAlbum :exec
DELETE FROM albums WHERE id = $1;

-- name: ListAlbumsByUser :many
SELECT a.*,
    COALESCE((SELECT md5 FROM images i WHERE i.album_id = a.id ORDER BY i.created_at DESC LIMIT 1), '') as cover_md5
FROM albums a
WHERE a.user_id = $1
AND ($2::text IS NULL OR a.name ILIKE '%' || $2 || '%')
ORDER BY
    CASE WHEN $3 = 'newest' THEN a.created_at END DESC,
    CASE WHEN $3 = 'earliest' THEN a.created_at END ASC,
    CASE WHEN $3 = 'most' THEN a.image_num END DESC,
    CASE WHEN $3 = 'least' THEN a.image_num END ASC,
    a.created_at DESC
LIMIT $4 OFFSET $5;

-- name: CountAlbumsByUser :one
SELECT COUNT(*) FROM albums
WHERE user_id = $1
AND ($2::text IS NULL OR name ILIKE '%' || $2 || '%');

-- name: IncrementAlbumImageNum :exec
UPDATE albums SET image_num = image_num + 1, updated_at = NOW() WHERE id = $1;

-- name: DecrementAlbumImageNum :exec
UPDATE albums SET image_num = image_num - 1, updated_at = NOW() WHERE id = $1 AND image_num > 0;

-- name: IncrementUserAlbumNum :exec
UPDATE users SET album_num = album_num + 1, updated_at = NOW() WHERE id = $1;

-- name: DecrementUserAlbumNum :exec
UPDATE users SET album_num = album_num - 1, updated_at = NOW() WHERE id = $1 AND album_num > 0;

-- name: LockOwnedAlbumsForMove :many
SELECT id FROM albums
WHERE user_id = $1 AND id = ANY(sqlc.arg(album_ids)::bigint[])
ORDER BY id FOR NO KEY UPDATE;

-- name: AdjustAlbumImageCounts :execrows
WITH changes AS (
    SELECT unnest(sqlc.arg(album_ids)::bigint[]) AS album_id,
           unnest(sqlc.arg(deltas)::bigint[]) AS delta
)
UPDATE albums a SET image_num = a.image_num + c.delta, updated_at = NOW()
FROM changes c
WHERE a.id = c.album_id AND a.image_num + c.delta >= 0;
