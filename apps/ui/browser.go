// [INPUT]: 依赖系统命令打开浏览器；URL 仅接受 http/https
// [OUTPUT]: 提供 openBrowser，供桌面壳发起 Slack PKCE 授权
// [POS]: apps/ui 的平台能力适配；不承载任何业务逻辑
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

package main

import (
	"fmt"
	"net/url"
	"os/exec"
	"runtime"
)

// openBrowser hands an authorization URL to the system browser.
func openBrowser(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return fmt.Errorf("只允许 http(s) 链接")
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", u.String())
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", u.String())
	default:
		cmd = exec.Command("xdg-open", u.String())
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("打开浏览器失败：%w", err)
	}
	return nil
}
