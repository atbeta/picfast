package skin

import (
	"embed"
	_ "embed"
)

//go:embed kit/v1.js
var KitV1JS []byte

//go:embed schema/skin.schema.json
var ManifestSchemaJSON []byte

//go:embed contract/v1.json
var ContractV1JSON []byte

//go:embed authoring/SKILL.md
var SkillMD []byte

//go:embed starter
var StarterFS embed.FS
