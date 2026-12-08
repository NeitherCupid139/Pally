// [INPUT]: 依赖 zalando/go-keyring 的系统钥匙串
// [OUTPUT]: 提供模型 Key 与命名凭据的读写、状态查询与清除函数
// [POS]: apps/cli/internal/account 的唯一职责是本机密钥存取；不含账户服务与登录流程
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

// Package account stores model and connector credentials in the OS keychain.
// It never returns a secret to the UI and has no account service dependency.
package account

import (
	"fmt"
	"strings"

	"github.com/zalando/go-keyring"
)

const service = "dev.pally.runtime"

// SecretStatus reports whether the model API key is configured, without
// returning it.
func SecretStatus() map[string]any {
	out, err := keyring.Get(service, "model-api-key")
	if err != nil {
		return map[string]any{"configured": false, "length": nil, "backend": "keychain"}
	}
	length := len(strings.TrimSpace(out))
	return map[string]any{"configured": length > 0, "length": length, "backend": "keychain"}
}

// SetModelKey writes the model API key into the keychain.
func SetModelKey(value string) error {
	value = strings.TrimSpace(value)
	if value == "" {
		return fmt.Errorf("API Key 不能为空")
	}
	if err := keyring.Set(service, "model-api-key", value); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// SetNamedKey writes a named keychain entry (model profiles / connectors).
func SetNamedKey(name, value string) error {
	name = strings.TrimSpace(name)
	value = strings.TrimSpace(value)
	if name == "" || value == "" {
		return fmt.Errorf("key 名称与值不能为空")
	}
	if err := keyring.Set(service, name, value); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// GetNamedKey reads a named keychain entry.
func GetNamedKey(name string) (string, error) {
	out, err := keyring.Get(service, name)
	if err != nil {
		return "", fmt.Errorf("读取 Keychain 失败：%w", err)
	}
	return strings.TrimSpace(out), nil
}

// ClearNamedKey removes a named keychain entry.
func ClearNamedKey(name string) error {
	_ = keyring.Delete(service, name)
	return nil
}

// ClearModelKey removes the model API key from the keychain.
func ClearModelKey() error {
	_ = keyring.Delete(service, "model-api-key")
	return nil
}
