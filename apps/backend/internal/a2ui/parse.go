// Package a2ui turns model-written ```a2ui fences into ordered stream frames.
// The renderer receives JSONL/JSON-array messages verbatim; the backend does
// not invent UI components or data.
package a2ui

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

var fence = regexp.MustCompile("(?s)```a2ui(?:\\s*\\n)?(.*?)```")

// Frames extracts every A2UI fence and returns its messages as raw JSON.
// Each fence contributes frames in order; a JSON array is expanded, JSONL is
// split by lines. Invalid JSON is rejected for that fence only.
func Frames(reply string) ([]json.RawMessage, error) {
	matches := fence.FindAllStringSubmatch(reply, -1)
	out := []json.RawMessage{}
	for _, match := range matches {
		body := strings.TrimSpace(match[1])
		if body == "" {
			continue
		}
		frames, err := parseBlock(body)
		if err != nil {
			return nil, err
		}
		out = append(out, frames...)
	}
	return out, nil
}

func parseBlock(body string) ([]json.RawMessage, error) {
	if strings.HasPrefix(body, "[") {
		var array []json.RawMessage
		if err := json.Unmarshal([]byte(body), &array); err != nil {
			return nil, fmt.Errorf("A2UI JSON 数组非法：%w", err)
		}
		return array, nil
	}
	out := []json.RawMessage{}
	for _, line := range strings.Split(body, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var value json.RawMessage
		if err := json.Unmarshal([]byte(line), &value); err != nil {
			return nil, fmt.Errorf("A2UI JSONL 非法：%w", err)
		}
		out = append(out, value)
	}
	return out, nil
}
