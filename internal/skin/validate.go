package skin

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

type Severity string

const (
	SeverityError   Severity = "error"
	SeverityWarning Severity = "warning"
)

type Finding struct {
	Severity Severity `json:"severity"`
	Rule     string   `json:"rule"`
	File     string   `json:"file,omitempty"`
	Line     int      `json:"line,omitempty"`
	Message  string   `json:"message"`
	Hint     string   `json:"hint,omitempty"`
}

type AuditReport struct {
	OK       bool      `json:"ok"`
	SkinID   string    `json:"skin_id,omitempty"`
	Name     string    `json:"name,omitempty"`
	Version  string    `json:"version,omitempty"`
	Routes   []string  `json:"routes,omitempty"`
	Files    int       `json:"files"`
	Findings []Finding `json:"findings"`
}

func (r *AuditReport) add(sev Severity, rule, file string, line int, msg, hint string) {
	r.Findings = append(r.Findings, Finding{
		Severity: sev, Rule: rule, File: file, Line: line, Message: msg, Hint: hint,
	})
}

func (r *AuditReport) ErrorCount() int {
	n := 0
	for _, f := range r.Findings {
		if f.Severity == SeverityError {
			n++
		}
	}
	return n
}

var (
	reExternalScript = regexp.MustCompile(`<script[^>]+src\s*=\s*["']https?://`)
	reLinkTag        = regexp.MustCompile(`<link\b[^>]*>`)
	reHrefHTTP       = regexp.MustCompile(`href\s*=\s*["']https?://`)
	reStylesheetRel  = regexp.MustCompile(`rel\s*=\s*["'][^"']*stylesheet`)
	reCSSImportHTTP  = regexp.MustCompile(`@import\s+(?:url\()?["']?https?://`)
	reCSSURLHTTP     = regexp.MustCompile(`url\(\s*["']?https?://[^)]+\)`)
	reFontExt        = regexp.MustCompile(`(?i)\.(woff2?|ttf|otf|eot)(\?|#|["']?\s*\)|$)`)
	reInlineHandler  = regexp.MustCompile(`\son[a-z]+\s*=\s*["']`)
	reRootAssets     = regexp.MustCompile(`(?:src|href)\s*=\s*["']/assets/`)
	reBaseTag        = regexp.MustCompile(`<base\b`)
	reKitScript      = regexp.MustCompile(`/_skin-kit/v1\.js`)
	reRelAnchor      = regexp.MustCompile(`<a\b[^>]*href\s*=\s*["']\./`)
	reExternalFetch  = regexp.MustCompile(`fetch\(\s*['"]https?://`)
	reExternalXHR    = regexp.MustCompile(`open\(\s*['"][A-Za-z]+['"]\s*,\s*['"]https?://`)
)

var (
	htmlCommentRe = regexp.MustCompile(`(?s)<!--.*?-->`)
	cssCommentRe  = regexp.MustCompile(`(?s)/\*.*?\*/`)
)

func maskMatches(s string, re *regexp.Regexp) string {
	return re.ReplaceAllStringFunc(s, func(m string) string {
		out := []byte(m)
		for i := range out {
			if out[i] != '\n' {
				out[i] = ' '
			}
		}
		return string(out)
	})
}

func hasDotSegment(rel string) bool {
	for _, part := range strings.Split(filepath.ToSlash(rel), "/") {
		if strings.HasPrefix(part, ".") {
			return true
		}
	}
	return false
}

// AuditDir validates a skin directory on disk and lints its source files for
// common runtime, CSP and packaging failures. Dotfiles (like .DS_Store) produce
// warnings because PackDir strips them, while server zip install rejects them.
func AuditDir(dir string) *AuditReport {
	report := &AuditReport{Findings: []Finding{}}
	m, err := LoadDir(dir)
	if err != nil {
		report.add(SeverityError, "manifest", "skin.yaml", 0, err.Error(), "对照 skin.schema.json 修正 skin.yaml，并确保 entry 与 preview 文件真实存在")
		return report
	}
	report.SkinID = m.ID
	report.Name = m.Name
	report.Version = m.Version
	report.Routes = m.Routes

	if strings.TrimSpace(m.Version) == "" {
		report.add(SeverityWarning, "manifest-version", "skin.yaml", 0, "version 未填写", "建议填写语义化版本号（如 1.0.0），便于官方包或 zip 升级时判断版本变化")
	}

	var totalSize uint64
	var fileCount int

	walkErr := filepath.WalkDir(dir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil || rel == "." {
			return err
		}
		relSlash := filepath.ToSlash(rel)
		if d.Type()&fs.ModeSymlink != 0 {
			report.add(SeverityError, "symlink", relSlash, 0, "皮肤目录中不允许软链接", "改为普通文件或普通目录；服务端 zip 安装会直接拒绝软链接")
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			if d.Name() == ".git" {
				report.add(SeverityWarning, "dotfile", relSlash, 0, "版本控制目录在打包时会被排除", "使用 picfast skin pack 打包会自动跳过 .git 等点文件目录")
				return filepath.SkipDir
			}
			return nil
		}
		if hasDotSegment(relSlash) {
			report.add(SeverityWarning, "dotfile", relSlash, 0, "点文件不会被打进 zip", "picfast skin pack 会自动跳过点文件；请勿手动打包含 .DS_Store 等文件的 zip 上传")
			return nil
		}

		info, err := d.Info()
		if err != nil || !info.Mode().IsRegular() {
			report.add(SeverityError, "non-regular-file", relSlash, 0, "只能包含普通文件", "移除非普通文件（如管道、设备文件）")
			return nil
		}
		fileCount++
		totalSize += uint64(info.Size())
		if info.Size() > MaxZipSingleBytes {
			report.add(SeverityError, "file-too-large", relSlash, 0, fmt.Sprintf("单文件 %.1f MB 超过 50 MB 上限", float64(info.Size())/(1<<20)), "压缩资源或拆分文件")
		}
		if fileCount > MaxZipEntries {
			report.add(SeverityError, "too-many-files", relSlash, 0, fmt.Sprintf("文件数超过 %d 个上限", MaxZipEntries), "精简皮肤内文件数量")
		}
		if totalSize > MaxZipTotalBytes {
			report.add(SeverityError, "zip-too-large", relSlash, 0, "解压后总大小超过 100 MB 上限", "精简图片/字体等静态资源")
		}

		ext := strings.ToLower(filepath.Ext(relSlash))
		if ext != ".html" && ext != ".css" && ext != ".js" && ext != ".mjs" || info.Size() > 8<<20 {
			return nil
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		text := string(raw)
		if ext == ".html" {
			text = maskMatches(text, htmlCommentRe)
		} else if ext == ".css" {
			text = maskMatches(text, cssCommentRe)
		}
		lines := strings.Split(text, "\n")
		for idx, line := range lines {
			ln := idx + 1
			switch ext {
			case ".html":
				if reExternalScript.MatchString(line) {
					report.add(SeverityError, "csp-external-script", relSlash, ln, "外链 <script src=\"http...\"> 会被 CSP 拦截", "把脚本下载打包进皮肤目录，用相对路径引用（如 assets/app.js）")
				}
				if reLinkTag.MatchString(line) {
					for _, tag := range reLinkTag.FindAllString(line, -1) {
						if reHrefHTTP.MatchString(tag) {
							if reStylesheetRel.MatchString(tag) {
								report.add(SeverityError, "csp-external-stylesheet", relSlash, ln, "外链样式表会被 CSP style-src 拦截", "下载 CSS 到本地并打包进皮肤目录")
							} else {
								report.add(SeverityWarning, "external-resource-link", relSlash, ln, "HTML 引用了外部链接资源，离线或严格 CSP 环境下可能失效", "建议将图标/字体等资源放入皮肤包本地引用")
							}
						}
					}
				}
				if reInlineHandler.MatchString(line) {
					report.add(SeverityError, "csp-inline-handler", relSlash, ln, "内联事件属性（如 onclick=\"...\"）会被 CSP script-src-attr 'none' 拦截", "改为在 JS 中使用 addEventListener 绑定事件")
				}
				if m.ID != DefaultSkinID && reRootAssets.MatchString(line) {
					report.add(SeverityError, "root-assets-path", relSlash, ln, "引用了根路径 /assets/...，该路径属于官方壳而非皮肤目录，部署后会 404", "第三方皮肤内资源用相对路径（如 src=\"assets/app.js\"）；若用 Vite 构建请设置 base: './'")
				}
				if reBaseTag.MatchString(line) {
					report.add(SeverityError, "custom-base-tag", relSlash, ln, "皮肤 HTML 不要自行声明 <base>：服务端已注入 <base href=\"/skins/<id>/\">，后者会被你的标签覆盖", "删除 <base> 标签；页面跳转统一用根绝对路径（href=\"/gallery\"），静态资源用相对路径")
				}
				if reKitScript.MatchString(line) {
					report.add(SeverityWarning, "duplicate-kit-script", relSlash, ln, "服务端已自动注入 /_skin-kit/v1.js，重复加载会重置 PicFastKit 状态与订阅", "删除手写的 kit <script> 标签，直接使用 window.PicFastKit")
				}
				if reRelAnchor.MatchString(line) {
					report.add(SeverityWarning, "relative-page-link", relSlash, ln, "相对页面链接（./xxx）会被 <base> 解析到 /skins/<id>/xxx", "页面间跳转使用根绝对路径，如 <a href=\"/gallery\">、<a href=\"/images/xxx\">")
				}
			case ".css":
				if reCSSImportHTTP.MatchString(line) {
					report.add(SeverityError, "csp-external-css-import", relSlash, ln, "CSS @import 外链样式会被 CSP 拦截", "将样式或字体文件放到皮肤目录内本地引入")
				}
				for _, u := range reCSSURLHTTP.FindAllString(line, -1) {
					if reFontExt.MatchString(u) {
						report.add(SeverityError, "csp-external-font", relSlash, ln, "外链字体 URL 会被 CSP font-src 'self' data: 拦截", "下载字体文件到皮肤目录用 @font-face 本地引用（例如 fonts/xxx.woff2）")
					} else {
						report.add(SeverityWarning, "external-css-image", relSlash, ln, "CSS 引用了外部图片 URL，外部图床失效会影响皮肤表现", "建议背景/装饰图打包在皮肤目录内")
					}
				}
			case ".js", ".mjs":
				if reExternalFetch.MatchString(line) || reExternalXHR.MatchString(line) {
					report.add(SeverityWarning, "external-api-call", relSlash, ln, "跨域请求外部 API 会被 CSP connect-src 'self' 拦截", "只调用本站接口；优先使用 pf.api / pf.images / pf.upload 等封装")
				}
			}
		}
		return nil
	})
	if walkErr != nil {
		report.add(SeverityError, "walk", "", 0, walkErr.Error(), "检查目录权限与文件可读性")
	}
	report.Files = fileCount
	report.OK = report.ErrorCount() == 0
	return report
}
